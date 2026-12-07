import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import { getShipmentStatusLabel, getShipmentStatusVariant } from "../lib/portal/packageStatus"
import { fulfillShipmentPayment } from "../lib/paystack/fulfillment"
import {
  computeAutomaticShipmentStatus,
  ensureShipmentAutoStatusColumn,
  getTodayLagosDateString,
  isPrepaidPaymentTime,
  normalizeDateString,
  syncAutomaticShipmentStatuses,
} from "../lib/shipments/autoStatus"

function addDays(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + delta))
  return dt.toISOString().slice(0, 10)
}

function testPureStatusRules() {
  const today = "2026-12-02"
  const tomorrow = "2026-12-03"
  const yesterday = "2026-12-01"
  const nextWeek = "2026-12-09"

  assert.equal(getShipmentStatusLabel("pending_payment"), "Waiting for payment")
  assert.equal(getShipmentStatusLabel("waiting_for_payment"), "Waiting for payment")
  assert.equal(getShipmentStatusLabel("ready_to_load"), "Ready to load")
  assert.equal(getShipmentStatusLabel("loading"), "Loading")
  assert.equal(getShipmentStatusVariant("ready_to_load"), "blue")
  assert.equal(getShipmentStatusVariant("loading"), "blue")
  assert.equal(getShipmentStatusVariant("pending_payment"), "orange")

  assert.equal(isPrepaidPaymentTime("before", "air"), true)
  assert.equal(isPrepaidPaymentTime("pay_before_shipment", "sea"), true)
  assert.equal(isPrepaidPaymentTime("after", "sea"), false)
  assert.equal(isPrepaidPaymentTime("pay_after_shipment", "sea"), false)

  assert.equal(normalizeDateString("2026-12-04"), "2026-12-04")
  assert.equal(normalizeDateString("2026-12-03T23:00:00.000Z"), "2026-12-04")

  // Unpaid prepaid always stays at pending_payment ("Waiting for payment")
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: false,
      paymentTime: "before",
      channel: "air_gz",
      loadingDate: yesterday,
      expectedArrivalDate: tomorrow,
      todayLagos: today,
    }),
    "pending_payment",
  )

  // Unpaid pay-after-shipment progresses automatically by dates
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: false,
      paymentTime: "after",
      channel: "sea",
      loadingDate: tomorrow,
      expectedArrivalDate: nextWeek,
      todayLagos: today,
    }),
    "ready_to_load",
  )
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: false,
      paymentTime: "after",
      channel: "sea",
      loadingDate: today,
      expectedArrivalDate: nextWeek,
      todayLagos: today,
    }),
    "loading",
  )
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: false,
      paymentTime: "after",
      channel: "sea",
      loadingDate: yesterday,
      expectedArrivalDate: nextWeek,
      todayLagos: today,
    }),
    "in_transit",
  )
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: false,
      paymentTime: "after",
      channel: "sea",
      loadingDate: yesterday,
      expectedArrivalDate: today,
      todayLagos: today,
    }),
    "arrived",
  )

  // Paid shipment follows schedule cleanly
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      loadingDate: tomorrow,
      expectedArrivalDate: nextWeek,
      currentStatus: "pending_payment",
      todayLagos: today,
    }),
    "ready_to_load",
  )

  // Manual terminal states are preserved
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      loadingDate: yesterday,
      expectedArrivalDate: tomorrow,
      currentStatus: "out_for_delivery",
      todayLagos: today,
    }),
    "out_for_delivery",
  )
  assert.equal(
    computeAutomaticShipmentStatus({
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      loadingDate: yesterday,
      expectedArrivalDate: yesterday,
      currentStatus: "delivered",
      todayLagos: today,
    }),
    "delivered",
  )

  console.log("[PASS] Pure automatic shipment status rules")
}

async function testDbAndFulfillmentSync() {
  await ensureShipmentAutoStatusColumn()

  const today = getTodayLagosDateString()
  const yesterday = addDays(today, -1)
  const tomorrow = addDays(today, 1)
  const inFiveDays = addDays(today, 5)

  const customerRes = await pool.query<{
    user_id: number
    code: string
  }>(
    `SELECT c.user_id, c.code
     FROM customers c
     JOIN users u ON u.id = c.user_id
     LIMIT 1`,
  )
  assert.ok(customerRes.rows.length > 0, "Need at least 1 customer for integration check")
  const { user_id: userId, code: customerCode } = customerRes.rows[0]

  const legacyRes = await pool.query<{
    id: number
    status: string
    auto_status: boolean
  }>(`SELECT id, status, auto_status FROM shipments WHERE id IN (78, 95) ORDER BY id`)
  const legacyStatusBefore = new Map<number, string>()
  for (const leg of legacyRes.rows) {
    assert.equal(
      leg.auto_status,
      false,
      `Legacy shipment ${leg.id} must have auto_status = false so historical statuses do not jump`,
    )
    legacyStatusBefore.set(Number(leg.id), leg.status)
  }
  console.log("[PASS] Legacy shipment protection verified (rows 78, 95 kept manual)")

  const insertedShipmentIds: number[] = []
  const insertedPaymentRefs: string[] = []

  try {
    const suffix = Date.now()
    const makeRow = async (opts: {
      tag: string
      status: string
      paidFor: boolean
      paymentTime: string
      channel: string
      ld: string | null
      edd: string | null
      autoStatus: boolean
    }) => {
      const trk = `TEST-AUTO-${suffix}-${opts.tag}`
      const res = await pool.query<{ id: number }>(
        `
        INSERT INTO shipments (
          tracking_number, customer_code, origin_warehouse_id, destination_warehouse_id,
          channel, total_cost, user_id, payment_time, paid_for, status,
          loading_date, expected_arrival_date, auto_status, total_weight, total_weight_unit
        ) VALUES ($1,$2,8,10,$3,1000,$4,$5,$6,$7,$8,$9,$10,1,'kg')
        RETURNING id
        `,
        [
          trk,
          customerCode,
          opts.channel,
          userId,
          opts.paymentTime,
          opts.paidFor,
          opts.status,
          opts.ld,
          opts.edd,
          opts.autoStatus,
        ],
      )
      const newId = Number(res.rows[0].id)
      insertedShipmentIds.push(newId)
      return { id: newId, trk }
    }

    const rReady = await makeRow({
      tag: "READY",
      status: "processing",
      paidFor: false,
      paymentTime: "after",
      channel: "sea",
      ld: tomorrow,
      edd: inFiveDays,
      autoStatus: true,
    })
    const rLoading = await makeRow({
      tag: "LOAD",
      status: "ready_to_load",
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      ld: today,
      edd: inFiveDays,
      autoStatus: true,
    })
    const rTransit = await makeRow({
      tag: "TRNS",
      status: "loading",
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      ld: yesterday,
      edd: inFiveDays,
      autoStatus: true,
    })
    const rArrived = await makeRow({
      tag: "ARRV",
      status: "in_transit",
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      ld: yesterday,
      edd: today,
      autoStatus: true,
    })
    const rManual = await makeRow({
      tag: "MANL",
      status: "processing",
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      ld: today,
      edd: inFiveDays,
      autoStatus: false,
    })
    const rOutForDelivery = await makeRow({
      tag: "OFD",
      status: "out_for_delivery",
      paidFor: true,
      paymentTime: "before",
      channel: "air_gz",
      ld: yesterday,
      edd: today,
      autoStatus: true,
    })

    await syncAutomaticShipmentStatuses({ force: true })

    const legacyAfterRes = await pool.query<{ id: number; status: string }>(
      `SELECT id, status FROM shipments WHERE id IN (78, 95)`,
    )
    for (const row of legacyAfterRes.rows) {
      assert.equal(
        row.status,
        legacyStatusBefore.get(Number(row.id)),
        `Legacy manual shipment ${row.id} must remain unchanged after auto-sync`,
      )
    }

    const checkRes = await pool.query<{ id: number; status: string }>(
      `SELECT id, status FROM shipments WHERE id = ANY($1::bigint[])`,
      [insertedShipmentIds],
    )
    const statusById = new Map(checkRes.rows.map((r) => [Number(r.id), r.status]))

    assert.equal(statusById.get(rReady.id), "ready_to_load")
    assert.equal(statusById.get(rLoading.id), "loading")
    assert.equal(statusById.get(rTransit.id), "in_transit")
    assert.equal(statusById.get(rArrived.id), "arrived")
    assert.equal(statusById.get(rManual.id), "processing")
    assert.equal(statusById.get(rOutForDelivery.id), "out_for_delivery")
    console.log("[PASS] syncAutomaticShipmentStatuses date transitions verified")

    // Test payment fulfillment transition: pending_payment -> loading (since LD = today)
    const rPay = await makeRow({
      tag: "PAY",
      status: "pending_payment",
      paidFor: false,
      paymentTime: "before",
      channel: "air_gz",
      ld: today,
      edd: inFiveDays,
      autoStatus: true,
    })
    const payRef = `PAY-REF-${suffix}`
    insertedPaymentRefs.push(payRef)
    await pool.query(
      `INSERT INTO payments (user_id, customer_code, shipment_tracking_number, amount, status, transaction_ref)
       VALUES ($1, $2, $3, 1000, 'pending', $4)`,
      [userId, customerCode, rPay.trk, payRef],
    )

    const client = await pool.connect()
    try {
      await client.query("BEGIN")
      const res = await fulfillShipmentPayment(client, payRef, "paystack")
      assert.equal(res.ok, true)
      await client.query("COMMIT")
    } finally {
      client.release()
    }

    const paidCheck = await pool.query<{ status: string; paid_for: boolean }>(
      `SELECT status, paid_for FROM shipments WHERE id = $1`,
      [rPay.id],
    )
    assert.equal(paidCheck.rows[0]?.paid_for, true)
    assert.equal(paidCheck.rows[0]?.status, "loading")
    console.log("[PASS] fulfillShipmentPayment automatic transition verified (pending_payment -> loading)")
  } finally {
    if (insertedPaymentRefs.length > 0) {
      await pool.query(`DELETE FROM payments WHERE transaction_ref = ANY($1::text[])`, [
        insertedPaymentRefs,
      ])
    }
    if (insertedShipmentIds.length > 0) {
      await pool.query(`DELETE FROM shipments WHERE id = ANY($1::bigint[])`, [
        insertedShipmentIds,
      ])
    }
  }
}

async function testHttpLifecycleEndpoints() {
  const PORT = Number(process.env.TEST_AUTO_PORT || "3199")
  const BASE_URL = `http://127.0.0.1:${PORT}`
  const today = getTodayLagosDateString()
  const tomorrow = addDays(today, 1)
  const inFiveDays = addDays(today, 5)
  const suffix = crypto.randomBytes(4).toString("hex")

  const createdUserIds: number[] = []
  const createdSessionTokens: string[] = []
  const createdRequestIds: number[] = []
  const createdShipmentIds: number[] = []
  const createdTrackingNumbers: string[] = []
  let srv: ReturnType<typeof spawn> | null = null

  try {
    const adminInsert = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Auto', 'Admin', $1, 'x', 'x', $2, NOW(), 'admin', true)
       RETURNING id`,
      [`test_auto_admin_${suffix}@example.invalid`, `0011${suffix}`],
    )
    const customerInsert = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Auto', 'Cust', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test_auto_cust_${suffix}@example.invalid`, `0012${suffix}`],
    )
    const adminId = Number(adminInsert.rows[0].id)
    const customerId = Number(customerInsert.rows[0].id)
    createdUserIds.push(adminId, customerId)

    const custCode = `TEST-HTTP-${suffix}`
    await pool.query(`INSERT INTO customers (user_id, code) VALUES ($1, $2)`, [
      customerId,
      custCode,
    ])

    const adminToken = crypto.randomUUID()
    createdSessionTokens.push(adminToken)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)
    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role) VALUES ($1, $2, $3, 'admin')`,
      [adminToken, adminId, expiresAt],
    )

    const reqInsert = await pool.query<{ id: number }>(
      `INSERT INTO shipment_requests (user_id, customer_code, package_ids, channel, status, packaging, created_at)
       VALUES ($1, $2, '{}'::bigint[], 'air', 'vetted', 'standard', NOW())
       RETURNING id`,
      [customerId, custCode],
    )
    const reqId = Number(reqInsert.rows[0].id)
    createdRequestIds.push(reqId)

    srv = spawn("npx", ["next", "start", "-p", String(PORT)], {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PORT: String(PORT) },
    })

    let ready = false
    for (let i = 0; i < 40; i++) {
      try {
        const probe = await fetch(`${BASE_URL}/api/auth/me`, {
          headers: { Cookie: `session=${adminToken}` },
        })
        if (probe.status === 200) {
          ready = true
          break
        }
      } catch {
        // server warming up
      }
      await new Promise((r) => setTimeout(r, 300))
    }
    assert.ok(ready, "Timed out waiting for Next.js production server")

    const fd = new FormData()
    fd.set("customer_code", custCode)
    fd.set("channel", "air")
    fd.set("shipment_request_id", String(reqId))
    fd.set("user_id", String(customerId))
    fd.set("payment_time", "before")
    fd.set("package_ids", "")
    fd.set("total_weight", "2.5")
    fd.set("total_weight_unit", "kg")
    fd.set("total_pieces", "1")
    fd.set("loading_date", tomorrow)
    fd.set("expected_arrival_date", inFiveDays)
    fd.set("total_price", "25000")

    const createRes = await fetch(`${BASE_URL}/api/shipments`, {
      method: "POST",
      headers: { Cookie: `session=${adminToken}` },
      body: fd,
    })
    const createJson = await createRes.json()
    assert.equal(createRes.status, 200, `POST /api/shipments failed: ${JSON.stringify(createJson)}`)
    const created = createJson.data
    const shipmentId = Number(created.id)
    createdShipmentIds.push(shipmentId)
    createdTrackingNumbers.push(created.tracking_number)

    assert.equal(created.status, "pending_payment", "Prepaid creation initializes to Waiting for payment")
    assert.equal(created.auto_status, true)

    // GET /api/shipments exposes effective YYYY-MM-DD dates cleanly
    const listRes = await fetch(`${BASE_URL}/api/shipments`, {
      headers: { Cookie: `session=${adminToken}` },
    })
    const listJson = await listRes.json()
    assert.equal(listRes.status, 200)
    const found = (listJson.data || []).find((s: any) => Number(s.id) === shipmentId)
    assert.ok(found, "Created shipment returned in GET /api/shipments")
    assert.equal(found.effective_loading_date, tomorrow)
    assert.equal(found.effective_expected_arrival_date, inFiveDays)

    // Mark Paid + set Loading Date to today via PUT -> should automatically move to 'loading' and mark payment paid
    const payPutRes = await fetch(`${BASE_URL}/api/shipments/${shipmentId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: `session=${adminToken}` },
      body: JSON.stringify({
        paid_for: true,
        loading_date: today,
        expected_arrival_date: inFiveDays,
        auto_status: true,
      }),
    })
    const payPutJson = await payPutRes.json()
    assert.equal(payPutRes.status, 200)
    assert.equal(payPutJson.data?.status, "loading", "Marking paid on loading date advances to loading")
    assert.equal(payPutJson.data?.auto_status, true)

    const paymentRow = await pool.query<{ status: string }>(
      `SELECT status FROM payments WHERE shipment_tracking_number = $1`,
      [created.tracking_number],
    )
    assert.equal(paymentRow.rows[0]?.status, "paid", "Payments row synced to paid when admin marks Paid")

    // Manually override to delivered -> switches auto_status = false
    const deliveredRes = await fetch(`${BASE_URL}/api/shipments/${shipmentId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: `session=${adminToken}` },
      body: JSON.stringify({ status: "delivered" }),
    })
    const deliveredJson = await deliveredRes.json()
    assert.equal(deliveredRes.status, 200)
    assert.equal(deliveredJson.data?.status, "delivered")
    assert.equal(deliveredJson.data?.auto_status, false)

    // GET /api/shipments/count succeeds and includes new breakdown fields
    const countRes = await fetch(`${BASE_URL}/api/shipments/count`, {
      headers: { Cookie: `session=${adminToken}` },
    })
    const countJson = await countRes.json()
    assert.equal(countRes.status, 200)
    assert.equal(typeof countJson.data?.waiting_for_payment, "number")
    assert.equal(typeof countJson.data?.ready_to_load, "number")
    assert.equal(typeof countJson.data?.loading, "number")

    console.log("[PASS] HTTP lifecycle integration endpoints verified")
  } finally {
    if (srv) {
      srv.kill("SIGTERM")
    }
    if (createdTrackingNumbers.length > 0) {
      await pool.query(`DELETE FROM payments WHERE shipment_tracking_number = ANY($1::text[])`, [
        createdTrackingNumbers,
      ])
    }
    if (createdShipmentIds.length > 0) {
      await pool.query(`DELETE FROM shipments WHERE id = ANY($1::bigint[])`, [
        createdShipmentIds,
      ])
    }
    if (createdRequestIds.length > 0) {
      await pool.query(`DELETE FROM shipment_requests WHERE id = ANY($1::bigint[])`, [
        createdRequestIds,
      ])
    }
    if (createdSessionTokens.length > 0) {
      await pool.query(`DELETE FROM sessions WHERE id = ANY($1::uuid[])`, [createdSessionTokens])
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM customers WHERE user_id = ANY($1::bigint[])`, [createdUserIds])
      await pool.query(`DELETE FROM users WHERE id = ANY($1::bigint[])`, [createdUserIds])
    }
  }
}

async function main() {
  testPureStatusRules()
  await testDbAndFulfillmentSync()
  await testHttpLifecycleEndpoints()
  await pool.end()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
