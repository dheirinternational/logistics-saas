import { pool } from "@/lib/db/db"
import { fulfillShipmentPayment } from "@/lib/paystack/fulfillment"
import { isPaystackPaymentPaid, verifyPaystackTransaction } from "@/lib/paystack/verify"
import { redirect } from "next/navigation"

export const dynamic = "force-dynamic"

export default async function VerifyPayment({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams
  const reference =
    (typeof params.reference === "string" && params.reference) ||
    (typeof params.trxref === "string" && params.trxref) ||
    (typeof params.paymentReference === "string" && params.paymentReference) ||
    (typeof params.transactionReference === "string" && params.transactionReference) ||
    ""

  if (!reference.trim()) {
    redirect("/customer/pending_payments")
  }

  let redirectTarget = "/customer/pending_payments?payment=failed"
  const client = await pool.connect()

  try {
    const transaction = await verifyPaystackTransaction(reference.trim())

    if (isPaystackPaymentPaid(transaction.status)) {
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

      if (result.ok) {
        redirectTarget = "/customer/payment_receipts?payment=success"
      }
    }
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined)
    console.error("VerifyPayment callback error:", err)
  } finally {
    client.release()
  }

  redirect(redirectTarget)
}
