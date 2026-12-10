import { pool } from "@/lib/db/db"
import { fulfillShipmentPayment } from "@/lib/paystack/fulfillment"
import { isPaystackPaymentPaid, verifyPaystackTransaction } from "@/lib/paystack/verify"
import { NextRequest, NextResponse } from "next/server"

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ reference: string }> }
) {
  const client = await pool.connect()

  try {
    const { reference } = await params
    const transaction = await verifyPaystackTransaction(reference)

    if (!isPaystackPaymentPaid(transaction.status)) {
      return NextResponse.json(
        {
          message: "Payment not successful",
          redirect_to: "/customer/pending_payments?payment=failed",
        },
        { status: 400 }
      )
    }

    if (transaction.currency && transaction.currency.toUpperCase() !== "NGN") {
      return NextResponse.json(
        {
          message: "Unsupported payment currency",
          redirect_to: "/customer/pending_payments?payment=failed",
        },
        { status: 400 }
      )
    }

    const trackingFallback =
      typeof transaction.metadata?.shipment_tracking_number === "string"
        ? transaction.metadata.shipment_tracking_number
        : null

    await client.query("BEGIN")
    const result = await fulfillShipmentPayment(
      client,
      transaction.reference,
      "paystack",
      trackingFallback
    )
    await client.query("COMMIT")

    if (!result.ok) {
      return NextResponse.json({ message: result.reason }, { status: 404 })
    }

    return NextResponse.json({
      message: "Payment verified",
      redirect_to: "/customer/payment_receipts?payment=success",
    })
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined)
    console.error("Paystack shipment payment verification failed:", err)
    return NextResponse.json(
      {
        message: err instanceof Error ? err.message : "Verification failed",
        redirect_to: "/customer/pending_payments?payment=failed",
      },
      { status: 500 }
    )
  } finally {
    client.release()
  }
}

