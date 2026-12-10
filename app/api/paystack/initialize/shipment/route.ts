import crypto from "node:crypto"
import { pool } from "@/lib/db/db"
import { getHost } from "@/lib/db/getHost"
import { getSession } from "@/lib/db/session"
import { initializePaystackPayment } from "@/lib/paystack/initialize"
import { stripPaystackAttemptSuffix } from "@/lib/paystack/resolvePaymentType"
import { isPaystackCheckoutEnabled } from "@/lib/bankTransfer/config"
import { NextRequest, NextResponse } from "next/server"

export async function POST(req: NextRequest) {
  try {
    if (!isPaystackCheckoutEnabled()) {
      return NextResponse.json(
        { message: "Card payment is temporarily unavailable" },
        { status: 503 }
      )
    }

    const session = await getSession()
    if (!session) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 })
    }

    const { transaction_ref } = await req.json()

    if (!transaction_ref) {
      return NextResponse.json(
        { message: "transaction_ref is required" },
        { status: 400 }
      )
    }

    const trimmedRef = String(transaction_ref).trim()
    const baseLookupRef = stripPaystackAttemptSuffix(trimmedRef)

    let paymentRes = await pool.query(
      `
      SELECT
        p.*,
        u.email,
        u.first_name,
        u.last_name,
        s.total_cost AS shipment_total_cost,
        s.paid_for AS shipment_paid_for
      FROM payments p
      JOIN users u ON u.id = p.user_id
      LEFT JOIN shipments s ON s.tracking_number = p.shipment_tracking_number
      WHERE (
        p.transaction_ref = $1
        OR p.shipment_tracking_number = $1
        OR p.shipment_tracking_number = $2
      ) AND p.user_id = $3
      ORDER BY p.created_at DESC
      LIMIT 1
      `,
      [trimmedRef, baseLookupRef, session.user_id]
    )

    if (paymentRes.rowCount === 0) {
      const shipRes = await pool.query(
        `
        SELECT s.*, u.email, u.first_name, u.last_name
        FROM shipments s
        JOIN users u ON u.id = s.user_id
        WHERE (s.tracking_number = $1 OR s.tracking_number = $2) AND s.user_id = $3
        LIMIT 1
        `,
        [trimmedRef, baseLookupRef, session.user_id]
      )

      if (shipRes.rowCount === 0) {
        return NextResponse.json({ message: "Payment not found" }, { status: 404 })
      }

      const shipment = shipRes.rows[0]
      const amount = Number(shipment.total_cost || 0)
      const newRef = shipment.tracking_number.startsWith("TRK-")
        ? `SHIP-${shipment.tracking_number}`
        : shipment.tracking_number

      await pool.query(
        `
        INSERT INTO payments (transaction_ref, shipment_tracking_number, user_id, customer_code, amount, channel, status)
        VALUES ($1, $2, $3, $4, $5, 'paystack', $6)
        ON CONFLICT (transaction_ref) DO UPDATE SET amount = EXCLUDED.amount
        `,
        [newRef, shipment.tracking_number, session.user_id, shipment.customer_code, amount, shipment.paid_for ? 'paid' : 'pending']
      )

      paymentRes = await pool.query(
        `
        SELECT
          p.*,
          u.email,
          u.first_name,
          u.last_name,
          s.total_cost AS shipment_total_cost,
          s.paid_for AS shipment_paid_for
        FROM payments p
        JOIN users u ON u.id = p.user_id
        LEFT JOIN shipments s ON s.tracking_number = p.shipment_tracking_number
        WHERE p.transaction_ref = $1 AND p.user_id = $2
        LIMIT 1
        `,
        [newRef, session.user_id]
      )
    }

    const payment = paymentRes.rows[0]

    if (payment.status === "paid" || payment.shipment_paid_for === true) {
      if (payment.status !== "paid" && payment.shipment_paid_for === true) {
        await pool.query(
          `UPDATE payments SET status = 'paid', paid_at = COALESCE(paid_at, NOW()) WHERE id = $1`,
          [payment.id]
        )
      }
      return NextResponse.json({ message: "Payment already completed" }, { status: 400 })
    }

    if (payment.status === "awaiting_confirmation") {
      return NextResponse.json(
        {
          message:
            "A bank transfer receipt is already awaiting confirmation for this shipment. Please wait for admin review.",
        },
        { status: 400 }
      )
    }

    const liveAmount =
      payment.shipment_total_cost != null && Number(payment.shipment_total_cost) > 0
        ? Number(payment.shipment_total_cost)
        : Number(payment.amount)

    if (!Number.isFinite(liveAmount) || liveAmount <= 0) {
      return NextResponse.json({ message: "Invalid payment amount" }, { status: 400 })
    }

    const baseTracking = stripPaystackAttemptSuffix(
      String(payment.shipment_tracking_number || payment.transaction_ref).trim()
    )
    const attemptToken = crypto.randomBytes(3).toString("hex").toUpperCase()
    const freshPaystackRef = `${baseTracking}-PS${attemptToken}`

    const origin = getHost(req)
    const customerName =
      `${payment.first_name ?? ""} ${payment.last_name ?? ""}`.trim() || payment.email

    const checkout = await initializePaystackPayment({
      amount: liveAmount,
      customerName,
      customerEmail: payment.email,
      paymentReference: freshPaystackRef,
      redirectUrl: `${origin}/customer/verify_payment?reference=${encodeURIComponent(freshPaystackRef)}`,
      metaData: {
        type: "shipment",
        shipment_tracking_number: payment.shipment_tracking_number,
        payment_id: payment.id,
      },
    })

    await pool.query(
      `
      UPDATE payments
      SET transaction_ref = $1,
          amount = $2
      WHERE id = $3
        AND status = 'pending'
      `,
      [checkout.reference || freshPaystackRef, liveAmount, payment.id]
    )

    return NextResponse.json({
      message: "Payment initialized",
      data: checkout,
    })
  } catch (err) {
    console.error("Paystack shipment payment initialization failed:", err)
    return NextResponse.json(
      { message: err instanceof Error ? err.message : "Error initializing payment" },
      { status: 500 }
    )
  }
}

