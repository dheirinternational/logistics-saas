import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { generateOrderTrackingNumber } from "@/lib/generators/generateTrackingNumber"
import { CartProduct } from "@/types/entityTypeDef"
import { getUnitPriceForQuantity } from "@/lib/shop/pricing"
import type { PoolClient } from "pg"
import {
  assertOrderPayable,
  assertShipmentPayable,
  getActiveSubmissionForReference,
  markOrderAwaitingConfirmation,
  markShipmentAwaitingConfirmation,
  writeManualPaymentAudit,
} from "./service"
import { uploadPaymentReceipt } from "./storage"
import { stripPaystackAttemptSuffix } from "@/lib/paystack/resolvePaymentType"
import { isSuperAdmin } from "@/lib/rbac/permissions"

export async function createOrderForBankTransfer(params: {
  userId: number
  email: string
  amount: number
  deliveryFee: number
  extraCharges: number
  destinationAddress: string
  customerCode: string
  cartItems: CartProduct[]
}) {
  const client = await pool.connect()
  const orderId = generateOrderTrackingNumber()

  try {
    await client.query("BEGIN")

    const productIds = params.cartItems.map((item) => item.id)

    const productsRes = await client.query(
      `
      SELECT id, stock_quantity, name
      FROM products
      WHERE id = ANY($1)
      FOR UPDATE
      `,
      [productIds]
    )

    const productMap = new Map(productsRes.rows.map((p) => [p.id, p]))

    for (const item of params.cartItems) {
      const product = productMap.get(item.id)

      if (!product) {
        throw new Error("Product not found")
      }

      if (item.amount_to_be_ordered > product.stock_quantity) {
        throw new Error(`${product.name} is out of stock`)
      }
    }

    await client.query(
      `
      INSERT INTO orders (
        order_id,
        user_id,
        total_price,
        delivery_fee,
        extra_charges,
        payment_status,
        payment_type,
        status,
        destination_address,
        customer_code,
        paystack_reference
      )
      VALUES ($1, $2, $3, $4, $5, 'pending', 'transfer', 'Confirmed', $6, $7, $8)
      `,
      [
        orderId,
        params.userId,
        params.amount,
        params.deliveryFee,
        params.extraCharges,
        params.destinationAddress,
        params.customerCode,
        orderId,
      ]
    )

    for (const item of params.cartItems) {
      const price = getUnitPriceForQuantity({
        price: Number(item.price),
        discount_price: Number(item.discount_price ?? 0),
        discount_min_qty: Number(item.discount_min_qty ?? 0),
        quantity: Number(item.amount_to_be_ordered),
      })

      await client.query(
        `
        INSERT INTO order_items (
          order_id, product_id, quantity, unit_price, product_image, product_name
        )
        VALUES ($1,$2,$3,$4,$5,$6)
        `,
        [
          orderId,
          item.id,
          Number(item.amount_to_be_ordered),
          price,
          item.image,
          item.name,
        ]
      )
    }

    await client.query("COMMIT")

    return { orderId, amount: params.amount }
  } catch (err) {
    await client.query("ROLLBACK")
    throw err
  } finally {
    client.release()
  }
}

export async function submitManualPaymentProof(params: {
  paymentType: "shipment" | "order" | "procurement_commitment" | "procurement_quote"
  reference: string
  userId: number
  amount: number
  transferReference?: string
  customerNote?: string
  receiptFile: File
}) {
  const client = await pool.connect()

  try {
    await client.query("BEGIN")
    const result = await submitManualPaymentProofTx(client, params)
    await client.query("COMMIT")
    return result
  } catch (err) {
    await client.query("ROLLBACK")
    throw err
  } finally {
    client.release()
  }
}

/**
 * Transactional variant used when the caller needs atomicity across multiple writes
 * (e.g. create order + attach manual payment submission).
 * The caller must manage BEGIN/COMMIT/ROLLBACK.
 */
export async function submitManualPaymentProofTx(
  client: PoolClient,
  params: {
    paymentType: "shipment" | "order" | "procurement_commitment" | "procurement_quote"
    reference: string
    userId: number
    amount: number
    transferReference?: string
    customerNote?: string
    receiptFile: File
  }
) {
  if (params.paymentType === "shipment") {
    await assertShipmentPayable(client, params.reference, params.userId)
  } else if (params.paymentType === "order") {
    await assertOrderPayable(client, params.reference, params.userId)
  }

  const existing = await getActiveSubmissionForReference(
    client,
    params.paymentType,
    params.reference
  )

  if (existing) {
    throw new Error("A transfer proof is already awaiting confirmation")
  }

  const upload = await uploadPaymentReceipt({
    file: params.receiptFile,
    userId: params.userId,
    paymentType: params.paymentType,
    reference: params.reference,
  })

  const insertRes = await client.query<{ id: number }>(
    `
    INSERT INTO manual_payment_submissions (
      payment_type,
      reference,
      user_id,
      amount,
      transfer_reference,
      customer_note,
      receipt_storage_path,
      receipt_mime_type,
      status
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'awaiting_confirmation')
    RETURNING id
    `,
    [
      params.paymentType,
      params.reference,
      params.userId,
      params.amount,
      params.transferReference?.trim() || null,
      params.customerNote?.trim() || null,
      upload.storagePath,
      upload.mimeType,
    ]
  )

  const submissionId = insertRes.rows[0].id

  if (params.paymentType === "shipment") {
    await markShipmentAwaitingConfirmation(client, params.reference)
  } else if (params.paymentType === "order") {
    await markOrderAwaitingConfirmation(client, params.reference)
  }

  await writeManualPaymentAudit(client, {
    submissionId,
    actorUserId: params.userId,
    action: "submitted",
    details: {
      payment_type: params.paymentType,
      reference: params.reference,
      amount: params.amount,
      transfer_reference: params.transferReference?.trim() || null,
    },
  })

  return { submissionId }
}

export async function getManualPaymentContextForUser(
  paymentType: "shipment" | "order",
  reference: string,
  userId: number
) {
  if (paymentType === "shipment") {
    const baseReference = stripPaystackAttemptSuffix(reference)
    const res = await pool.query(
      `
      SELECT
        p.id,
        p.transaction_ref,
        p.amount,
        p.status,
        p.shipment_tracking_number,
        s.total_cost AS shipment_total_cost,
        s.paid_for AS shipment_paid_for
      FROM payments p
      LEFT JOIN shipments s ON s.tracking_number = p.shipment_tracking_number
      WHERE (
        p.transaction_ref = $1
        OR p.shipment_tracking_number = $1
        OR p.shipment_tracking_number = $3
      )
        AND p.user_id = $2
      ORDER BY p.created_at DESC
      LIMIT 1
      `,
      [reference, userId, baseReference]
    )

    let payment = res.rows[0]

    if (!payment) {
      const shipRes = await pool.query(
        `
        SELECT tracking_number, total_cost, paid_for, customer_code
        FROM shipments
        WHERE (tracking_number = $1 OR tracking_number = $3) AND user_id = $2
        LIMIT 1
        `,
        [reference, userId, baseReference]
      )

      if (shipRes.rowCount === 0) return null

      const shipment = shipRes.rows[0]
      const amount = Number(shipment.total_cost || 0)
      const newRef = shipment.tracking_number.startsWith("TRK-")
        ? `SHIP-${shipment.tracking_number}`
        : shipment.tracking_number

      await pool.query(
        `
        INSERT INTO payments (transaction_ref, shipment_tracking_number, user_id, customer_code, amount, channel, status)
        VALUES ($1, $2, $3, $4, $5, 'bank_transfer', $6)
        ON CONFLICT (transaction_ref) DO UPDATE SET amount = EXCLUDED.amount
        `,
        [newRef, shipment.tracking_number, userId, shipment.customer_code, amount, shipment.paid_for ? 'paid' : 'pending']
      )

      payment = {
        id: null,
        transaction_ref: newRef,
        amount,
        status: shipment.paid_for ? 'paid' : 'pending',
        shipment_tracking_number: shipment.tracking_number,
        shipment_total_cost: amount,
        shipment_paid_for: Boolean(shipment.paid_for),
      }
    }

    const shipmentCost = Number(payment.shipment_total_cost || 0)
    const liveStatus =
      payment.shipment_paid_for === true && payment.status !== "paid"
        ? "paid"
        : payment.status
    const liveAmount =
      liveStatus !== "paid" && shipmentCost > 0
        ? shipmentCost
        : Number(payment.amount)

    if (
      payment.id &&
      liveStatus !== "paid" &&
      shipmentCost > 0 &&
      Math.abs(shipmentCost - Number(payment.amount || 0)) > 0.005
    ) {
      await pool.query(
        `UPDATE payments SET amount = $1 WHERE id = $2 AND status IN ('pending', 'awaiting_confirmation')`,
        [shipmentCost, payment.id]
      )
    }

    const submission = await pool.query(
      `
      SELECT id, status, created_at, admin_note
      FROM manual_payment_submissions
      WHERE payment_type = 'shipment'
        AND (reference = $1 OR reference = $2 OR reference = $3)
      ORDER BY created_at DESC
      LIMIT 1
      `,
      [payment.transaction_ref, reference, payment.shipment_tracking_number]
    )

    return {
      paymentType,
      reference: payment.shipment_tracking_number || payment.transaction_ref,
      amount: liveAmount,
      label: payment.shipment_tracking_number || payment.transaction_ref,
      status: liveStatus,
      latestSubmission: submission.rows[0] ?? null,
    }
  }

  const res = await pool.query(
    `
    SELECT order_id, total_price, payment_status
    FROM orders
    WHERE (order_id = $1 OR paystack_reference = $1) AND user_id = $2
    LIMIT 1
    `,
    [reference, userId]
  )

  if (res.rowCount === 0) return null

  const order = res.rows[0]
  const submission = await pool.query(
    `
    SELECT id, status, created_at, admin_note
    FROM manual_payment_submissions
    WHERE payment_type = 'order'
      AND reference = $1
    ORDER BY created_at DESC
    LIMIT 1
    `,
    [order.order_id]
  )

  return {
    paymentType,
    reference: order.order_id,
    amount: Number(order.total_price),
    label: order.order_id,
    status: order.payment_status,
    latestSubmission: submission.rows[0] ?? null,
  }
}

export async function requireCustomerSession() {
  const session = await getSession()
  if (!session) {
    throw new Error("Unauthorized")
  }
  return session
}

export async function requireAdminSession() {
  const session = await getSession()
  if (!session || !isSuperAdmin(session)) {
    throw new Error("Forbidden")
  }
  return session
}
