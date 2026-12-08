import type { PoolClient } from "pg"
import {
  computeAutomaticShipmentStatus,
  ensureShipmentAutoStatusColumn,
} from "@/lib/shipments/autoStatus"
import { stripPaystackAttemptSuffix } from "@/lib/paystack/resolvePaymentType"

export async function fulfillShipmentPayment(
  client: PoolClient,
  paymentReference: string,
  paymentChannel: "paystack" | "bank_transfer" = "paystack",
  shipmentTrackingFallback?: string | null
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const baseRef = stripPaystackAttemptSuffix(paymentReference)
  const fallbackTracking =
    typeof shipmentTrackingFallback === "string" && shipmentTrackingFallback.trim()
      ? shipmentTrackingFallback.trim()
      : null

  const paymentRes = await client.query(
    `
    SELECT *
    FROM payments
    WHERE transaction_ref = $1
       OR shipment_tracking_number = $1
       OR shipment_tracking_number = $2
       OR ($3::text IS NOT NULL AND shipment_tracking_number = $3)
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE
    `,
    [paymentReference, baseRef, fallbackTracking]
  )

  if (paymentRes.rowCount === 0) {
    return { ok: false, reason: "Payment not found" }
  }

  const payment = paymentRes.rows[0]

  if (payment.status === "paid") {
    if (!payment.channel) {
      await client.query(
        `
        UPDATE payments
        SET channel = $2
        WHERE id = $1 AND channel IS NULL
        `,
        [payment.id, paymentChannel]
      )
    }
    return { ok: true }
  }

  await client.query(
    `
    UPDATE payments
    SET status = 'paid',
        channel = $2,
        paid_at = COALESCE(paid_at, NOW()),
        transaction_ref = CASE
          WHEN $3::text IS NOT NULL AND $2 = 'paystack' THEN $3
          ELSE transaction_ref
        END
    WHERE id = $1
    `,
    [payment.id, paymentChannel, paymentReference]
  )

  await ensureShipmentAutoStatusColumn(client)

  const shipRes = await client.query<{
    id: number
    status: string | null
    auto_status: boolean | null
    payment_time: string | null
    channel: string | null
    ld: string | null
    edd: string | null
    today_lagos: string
  }>(
    `
    SELECT
      id,
      status,
      auto_status,
      payment_time,
      channel,
      TO_CHAR(
        COALESCE(loading_date, LEAST(air_gz_loading_date, air_hk_loading_date, sea_loading_date)),
        'YYYY-MM-DD'
      ) AS ld,
      TO_CHAR(
        COALESCE(expected_arrival_date, GREATEST(air_gz_expected_arrival_date, air_hk_expected_arrival_date, sea_expected_arrival_date)),
        'YYYY-MM-DD'
      ) AS edd,
      TO_CHAR(NOW() AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS today_lagos
    FROM shipments
    WHERE tracking_number = $1
    FOR UPDATE
    `,
    [payment.shipment_tracking_number],
  )

  if ((shipRes.rowCount ?? 0) > 0) {
    const ship = shipRes.rows[0]
    const cur = String(ship.status ?? "").trim().toLowerCase()
    const preserveManualStage =
      cur === "shipped" || cur === "out_for_delivery" || cur === "delivered"
    const shouldRecompute =
      !preserveManualStage &&
      (ship.auto_status !== false ||
        !cur ||
        cur === "pending" ||
        cur === "pending_payment" ||
        cur === "waiting_for_payment" ||
        cur === "processing")

    const nextStatus = shouldRecompute
      ? computeAutomaticShipmentStatus({
          paidFor: true,
          paymentTime: ship.payment_time,
          channel: ship.channel,
          loadingDate: ship.ld,
          expectedArrivalDate: ship.edd,
          currentStatus: ship.status,
          todayLagos: ship.today_lagos,
        })
      : ship.status

    await client.query(
      `
      UPDATE shipments
      SET paid_for = true,
          status = COALESCE($2, status)
      WHERE id = $1
      `,
      [ship.id, nextStatus],
    )
  }

  return { ok: true }
}

export async function fulfillOrderPayment(
  client: PoolClient,
  paymentReference: string,
  paymentChannel: "paystack" | "bank_transfer" = "paystack"
): Promise<{ ok: true; orderId?: string } | { ok: false; reason: string }> {
  const orderRes = await client.query(
    `
    SELECT order_id, payment_status
    FROM orders
    WHERE paystack_reference = $1 OR order_id = $1
    FOR UPDATE
    `,
    [paymentReference]
  )

  if (orderRes.rowCount === 0) {
    return { ok: false, reason: "Order not found" }
  }

  const order = orderRes.rows[0]

  if (order.payment_status === "paid") {
    return { ok: true, orderId: order.order_id }
  }

  const itemsRes = await client.query(
    `
    SELECT product_id, quantity
    FROM order_items
    WHERE order_id = $1
    `,
    [order.order_id]
  )

  const productIds = itemsRes.rows.map((i) => i.product_id)

  const productsRes = await client.query(
    `
    SELECT id, stock_quantity
    FROM products
    WHERE id = ANY($1)
    FOR UPDATE
    `,
    [productIds]
  )

  const productMap = new Map(productsRes.rows.map((p) => [Number(p.id), p]))

  for (const item of itemsRes.rows) {
    const product = productMap.get(Number(item.product_id))

    if (!product || Number(product.stock_quantity) < Number(item.quantity)) {
      throw new Error("Stock inconsistency detected")
    }

    await client.query(
      `
      UPDATE products
      SET stock_quantity = stock_quantity - $1
      WHERE id = $2
      `,
      [item.quantity, item.product_id]
    )
  }

  await client.query(
    `
    UPDATE orders
    SET payment_status = 'paid',
        payment_type = COALESCE(NULLIF(payment_type, ''), $2),
        paid_at = COALESCE(paid_at, NOW()),
        updated_at = NOW()
    WHERE order_id = $1
    `,
    [order.order_id, paymentChannel]
  )

  return { ok: true, orderId: order.order_id }
}

export async function markOrderPaymentFailed(
  client: PoolClient,
  paymentReference: string
) {
  await client.query(
    `
    UPDATE orders
    SET payment_status = 'failed',
        updated_at = NOW()
    WHERE paystack_reference = $1 OR order_id = $1
    `,
    [paymentReference]
  )
}

