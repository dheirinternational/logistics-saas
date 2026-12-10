import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import { stripPaystackAttemptSuffix, resolvePaymentType } from "../lib/paystack/resolvePaymentType"
import { fulfillShipmentPayment } from "../lib/paystack/fulfillment"
import { getManualPaymentContextForUser } from "../lib/manualPayments/actions"
import { confirmManualPaymentSubmission } from "../lib/manualPayments/service"

function testPureAttemptRefStripping() {
  assert.equal(stripPaystackAttemptSuffix("DHI-20260821-J76Z07"), "DHI-20260821-J76Z07")
  assert.equal(stripPaystackAttemptSuffix("DHI-20260821-J76Z07-PSA1B2C3"), "DHI-20260821-J76Z07")
  assert.equal(stripPaystackAttemptSuffix("DHI-20260821-J76Z07-psdeadbeef"), "DHI-20260821-J76Z07")
  assert.equal(stripPaystackAttemptSuffix("TRK-123456-PS9F00AA"), "TRK-123456")
  console.log("[PASS] stripPaystackAttemptSuffix pure unit checks")
}

async function waitForServer(baseUrl: string, timeoutMs = 45000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/payments/user`)
      if (res.status === 401 || res.ok) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error("Timed out waiting for Next.js server")
}

async function testPaystackRetryAndAmountSync() {
  const PORT = Number(process.env.TEST_PAYSTACK_PORT || "3197")
  const BASE_URL = `http://127.0.0.1:${PORT}`
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase()
  const tracking = `TEST-PS-${suffix}`

  const createdUserIds: number[] = []
  const createdSessionTokens: string[] = []
  let createdShipmentId: number | null = null
  let createdTransferShipmentId: number | null = null
  const transferTracking = `TEST-TR-${suffix}`
  let createdSubmissionId: number | null = null
  let srv: ReturnType<typeof spawn> | null = null

  try {
    const adminRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Paystack', 'Admin', $1, 'x', 'x', $2, NOW(), 'admin', true)
       RETURNING id`,
      [`test.ps.admin.${suffix.toLowerCase()}@dheirinternational.com`, `0041${suffix}`]
    )
    const custRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Paystack', 'Customer', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test.ps.cust.${suffix.toLowerCase()}@dheirinternational.com`, `0042${suffix}`]
    )
    const adminId = Number(adminRes.rows[0].id)
    const custId = Number(custRes.rows[0].id)
    createdUserIds.push(adminId, custId)

    const custCode = `TEST-PS-${suffix}`
    await pool.query(`INSERT INTO customers (user_id, code) VALUES ($1, $2)`, [custId, custCode])

    const adminToken = crypto.randomUUID()
    const custToken = crypto.randomUUID()
    createdSessionTokens.push(adminToken, custToken)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role)
       VALUES ($1, $2, $3, 'admin'), ($4, $5, $3, 'customer')`,
      [adminToken, adminId, expiresAt, custToken, custId]
    )

    const whRes = await pool.query<{ id: number }>(`SELECT id FROM warehouses ORDER BY id ASC LIMIT 2`)
    assert.ok(whRes.rows.length >= 2, "Need at least 2 warehouses in DB")
    const originWhId = Number(whRes.rows[0].id)
    const destWhId = Number(whRes.rows[1].id)

    // Seed an Air GZ shipment at ₦463,320 with matching pending payment
    const shipInsert = await pool.query<{ id: number }>(
      `INSERT INTO shipments (
        tracking_number, user_id, customer_code,
        origin_warehouse_id, destination_warehouse_id, channel,
        total_cost, total_weight, total_weight_unit,
        air_gz_weight, air_gz_weight_unit, air_gz_cost,
        payment_time, paid_for, status, auto_status
      )
      VALUES ($1, $2, $3, $4, $5, 'air', 463320.00, 26.40, 'kg', 26.40, 'kg', 463320.00, 'before_delivery', false, 'waiting_for_payment', true)
      RETURNING id`,
      [tracking, custId, custCode, originWhId, destWhId]
    )
    createdShipmentId = Number(shipInsert.rows[0].id)

    await pool.query(
      `INSERT INTO payments (transaction_ref, shipment_tracking_number, user_id, customer_code, amount, channel, status)
       VALUES ($1, $1, $2, $3, 463320.00, 'paystack', 'pending')`,
      [tracking, custId, custCode]
    )

    srv = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "production", PG_POOL_MAX: "4" },
      stdio: ["ignore", "pipe", "pipe"],
    })

    await waitForServer(BASE_URL)

    // 1. Admin edits shipment from Air 26.40 kg (463320) -> Sea 0.24 cbm (124800)
    const editRes = await fetch(`${BASE_URL}/api/shipments/${createdShipmentId}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${adminToken}`,
      },
      body: JSON.stringify({
        channel: "sea",
        total_cost: 124800,
        total_weight: 0.24,
        total_weight_unit: "cbm",
      }),
    })
    assert.equal(editRes.status, 200, `PUT /api/shipments/${createdShipmentId} failed: ${await editRes.clone().text()}`)

    // Verify DB sync on both shipments breakdown columns and payments.amount
    const shipAfter = await pool.query(
      `SELECT channel, total_cost, total_weight, total_weight_unit, air_gz_cost, air_gz_weight, sea_cost, sea_weight, sea_weight_unit
       FROM shipments WHERE id = $1`,
      [createdShipmentId]
    )
    assert.equal(shipAfter.rows[0].channel, "sea")
    assert.equal(Number(shipAfter.rows[0].total_cost), 124800)
    assert.equal(shipAfter.rows[0].air_gz_cost, null, "Stale air_gz_cost must be cleared on channel switch")
    assert.equal(shipAfter.rows[0].air_gz_weight, null, "Stale air_gz_weight must be cleared on channel switch")
    assert.equal(Number(shipAfter.rows[0].sea_cost), 124800, "sea_cost must sync to 124800")
    assert.equal(Number(shipAfter.rows[0].sea_weight), 0.24, "sea_weight must sync to 0.24")
    assert.equal(shipAfter.rows[0].sea_weight_unit, "cbm")

    const payAfterEdit = await pool.query(
      `SELECT amount, status FROM payments WHERE shipment_tracking_number = $1`,
      [tracking]
    )
    assert.equal(Number(payAfterEdit.rows[0].amount), 124800, "payments.amount must sync to 124800")

    // Verify GET /api/payments/user returns 124800
    const userPaymentsRes = await fetch(`${BASE_URL}/api/payments/user`, {
      headers: { Cookie: `session=${custToken}` },
    })
    assert.equal(userPaymentsRes.status, 200)
    const userPaymentsJson = await userPaymentsRes.json()
    const matchingRow = userPaymentsJson.data.find(
      (row: { shipment_tracking_number: string }) => row.shipment_tracking_number === tracking
    )
    assert.ok(matchingRow, "GET /api/payments/user must include the shipment payment")
    assert.equal(Number(matchingRow.amount), 124800, "GET /api/payments/user amount must be 124800")
    assert.equal(matchingRow.air_gz_cost, null)
    assert.equal(Number(matchingRow.sea_cost), 124800)
    console.log("[PASS] Admin shipment edit syncs payments.amount, cargo breakdown, and GET /api/payments/user")

    // 2. Initialize Paystack TWICE in a row on the same shipment (reproducing Josphine's Duplicate Transaction Reference bug)
    const init1Res = await fetch(`${BASE_URL}/api/paystack/initialize/shipment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${custToken}`,
      },
      body: JSON.stringify({ transaction_ref: tracking }),
    })
    const init1Body = await init1Res.json()
    assert.equal(init1Res.status, 200, `First Paystack init failed: ${JSON.stringify(init1Body)}`)
    const ref1 = init1Body.data?.reference
    assert.ok(init1Body.data?.checkoutUrl, `First Paystack init must return checkoutUrl: ${JSON.stringify(init1Body)}`)
    assert.ok(ref1?.startsWith(`${tracking}-PS`), `Unexpected ref1: ${ref1}`)

    const init2Res = await fetch(`${BASE_URL}/api/paystack/initialize/shipment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${custToken}`,
      },
      body: JSON.stringify({ transaction_ref: tracking }),
    })
    const init2Body = await init2Res.json()
    assert.equal(init2Res.status, 200, `Second Paystack retry init failed (Duplicate ref?): ${JSON.stringify(init2Body)}`)
    const ref2 = init2Body.data?.reference
    assert.ok(init2Body.data?.checkoutUrl, `Second Paystack init must return checkoutUrl: ${JSON.stringify(init2Body)}`)
    assert.ok(ref2?.startsWith(`${tracking}-PS`), `Unexpected ref2: ${ref2}`)
    assert.notEqual(ref1, ref2, "Retry must generate a distinct Paystack reference")
    console.log(`[PASS] Paystack retry initialization succeeded with distinct references: ${ref1} -> ${ref2}`)

    // 3. Verify bank transfer context still works seamlessly after Paystack attempts rotated transaction_ref
    const manualCtx = await getManualPaymentContextForUser("shipment", tracking, custId)
    assert.ok(manualCtx, "getManualPaymentContextForUser must still resolve after Paystack retries")
    assert.equal(manualCtx.amount, 124800)
    assert.equal(manualCtx.status, "pending")
    console.log("[PASS] Bank transfer context stays synced after Paystack retries")

    // 4. Verify resolvePaymentType and fulfillShipmentPayment work even if customer completes payment in the FIRST (older) tab
    const resolvedType = await resolvePaymentType(ref1)
    assert.equal(resolvedType, "shipment", "resolvePaymentType must resolve earlier Paystack attempt reference")

    const fulfillClient = await pool.connect()
    try {
      await fulfillClient.query("BEGIN")
      const fulfillRes = await fulfillShipmentPayment(fulfillClient, ref1, "paystack", tracking)
      assert.equal(fulfillRes.ok, true, `fulfillShipmentPayment failed: ${JSON.stringify(fulfillRes)}`)
      await fulfillClient.query("COMMIT")
    } finally {
      fulfillClient.release()
    }

    const finalPay = await pool.query(
      `SELECT status, amount, transaction_ref, channel FROM payments WHERE shipment_tracking_number = $1`,
      [tracking]
    )
    const finalShip = await pool.query(
      `SELECT paid_for, status FROM shipments WHERE id = $1`,
      [createdShipmentId]
    )
    assert.equal(finalPay.rows[0].status, "paid")
    assert.equal(Number(finalPay.rows[0].amount), 124800)
    assert.equal(finalPay.rows[0].transaction_ref, ref1)
    assert.equal(finalShip.rows[0].paid_for, true)
    console.log("[PASS] Earlier-tab Paystack callback/webhook fulfills cleanly and updates shipment + payment")

    // 5. Reproduce My Pearly Wears flow: Paystack attempt rotates transaction_ref -> customer submits Bank Transfer -> Paystack blocked while awaiting -> Admin confirms cleanly!
    const ship2Insert = await pool.query<{ id: number }>(
      `INSERT INTO shipments (
        tracking_number, user_id, customer_code,
        origin_warehouse_id, destination_warehouse_id, channel,
        total_cost, total_weight, total_weight_unit,
        sea_weight, sea_weight_unit, sea_cost,
        payment_time, paid_for, status, auto_status
      )
      VALUES ($1, $2, $3, $4, $5, 'sea', 540800.00, 1.04, 'cbm', 1.04, 'cbm', 540800.00, 'before_delivery', false, 'arrived', false)
      RETURNING id`,
      [transferTracking, custId, custCode, originWhId, destWhId]
    )
    createdTransferShipmentId = Number(ship2Insert.rows[0].id)

    await pool.query(
      `INSERT INTO payments (transaction_ref, shipment_tracking_number, user_id, customer_code, amount, channel, status)
       VALUES ($1, $2, $3, $4, 540800.00, 'paystack', 'pending')`,
      [`${transferTracking}-PSABCDEF`, transferTracking, custId, custCode]
    )

    // Customer submits bank transfer proof (simulated DB insert matching submitManualPaymentProofTx)
    const subInsert = await pool.query<{ id: number }>(
      `INSERT INTO manual_payment_submissions (
        payment_type, reference, user_id, amount, transfer_reference,
        receipt_storage_path, receipt_mime_type, status
      ) VALUES ('shipment', $1, $2, 540800.00, 'TEST-TX-REF', 'test/path.png', 'image/png', 'awaiting_confirmation')
      RETURNING id`,
      [transferTracking, custId]
    )
    createdSubmissionId = Number(subInsert.rows[0].id)

    await pool.query(
      `UPDATE payments SET status = 'awaiting_confirmation', channel = 'bank_transfer' WHERE shipment_tracking_number = $1`,
      [transferTracking]
    )

    // Verify GET /api/shipments/user exposes payment_status = 'awaiting_confirmation'
    const userShipsRes = await fetch(`${BASE_URL}/api/shipments/user`, {
      headers: { Cookie: `session=${custToken}` },
    })
    assert.equal(userShipsRes.status, 200)
    const userShipsJson = await userShipsRes.json()
    const transferShipRow = userShipsJson.data.find(
      (row: { tracking_number: string }) => row.tracking_number === transferTracking
    )
    assert.equal(transferShipRow?.payment_status, "awaiting_confirmation")

    // Verify Paystack init is blocked while bank transfer proof is awaiting confirmation
    const blockedPsRes = await fetch(`${BASE_URL}/api/paystack/initialize/shipment`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${custToken}`,
      },
      body: JSON.stringify({ transaction_ref: transferTracking }),
    })
    assert.equal(blockedPsRes.status, 400, "Paystack init must be blocked while bank transfer awaits confirmation")

    // Admin confirms bank transfer submission via HTTP endpoint (despite payments.transaction_ref having -PSABCDEF suffix!)
    const confirmRes = await fetch(`${BASE_URL}/api/manual-payments/admin/${createdSubmissionId}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${adminToken}`,
      },
      body: JSON.stringify({ action: "confirm" }),
    })
    const confirmBody = await confirmRes.json()
    assert.equal(confirmRes.status, 200, `Admin confirm failed: ${JSON.stringify(confirmBody)}`)

    const confirmedPay = await pool.query(
      `SELECT status, channel FROM payments WHERE shipment_tracking_number = $1`,
      [transferTracking]
    )
    const confirmedShip = await pool.query(
      `SELECT paid_for, status FROM shipments WHERE id = $1`,
      [createdTransferShipmentId]
    )
    const confirmedSub = await pool.query(
      `SELECT status FROM manual_payment_submissions WHERE id = $1`,
      [createdSubmissionId]
    )
    assert.equal(confirmedPay.rows[0].status, "paid")
    assert.equal(confirmedPay.rows[0].channel, "bank_transfer")
    assert.equal(confirmedShip.rows[0].paid_for, true)
    assert.equal(confirmedShip.rows[0].status, "arrived")
    assert.equal(confirmedSub.rows[0].status, "confirmed")
    assert.ok(confirmManualPaymentSubmission)
    console.log("[PASS] Bank transfer confirmation succeeds after Paystack -PS suffix rotation and blocks double-pay while awaiting")
  } finally {
    if (srv) {
      srv.kill("SIGTERM")
    }
    if (createdSubmissionId) {
      await pool.query(`DELETE FROM manual_payment_audit_log WHERE submission_id = $1`, [createdSubmissionId]).catch(() => {})
      await pool.query(`DELETE FROM manual_payment_submissions WHERE id = $1`, [createdSubmissionId]).catch(() => {})
    }
    if (createdTransferShipmentId) {
      await pool.query(`DELETE FROM payments WHERE shipment_tracking_number = $1`, [transferTracking]).catch(() => {})
      await pool.query(`DELETE FROM shipments WHERE id = $1`, [createdTransferShipmentId]).catch(() => {})
    }
    if (createdShipmentId) {
      await pool.query(`DELETE FROM payments WHERE shipment_tracking_number = $1`, [tracking]).catch(() => {})
      await pool.query(`DELETE FROM shipments WHERE id = $1`, [createdShipmentId]).catch(() => {})
    }
    if (createdSessionTokens.length > 0) {
      await pool.query(`DELETE FROM sessions WHERE id = ANY($1::text[])`, [createdSessionTokens]).catch(() => {})
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM customers WHERE user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
      await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
    }
    await pool.end()
  }
}

async function main() {
  testPureAttemptRefStripping()
  await testPaystackRetryAndAmountSync()
  console.log("ALL PAYSTACK RETRY & AMOUNT SYNC TESTS PASSED!")
}

main().catch((err) => {
  console.error("Test failed:", err)
  process.exit(1)
})
