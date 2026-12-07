import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import { ensurePricingBreakdownColumns } from "../lib/shipments/breakdownDb"
import {
  buildCargoPricingConfig,
  buildShipmentPricingSnapshot,
  calculateCargoLineBreakdown,
  DEFAULT_CARGO_PRICING_CONFIG,
  inferSeaVariant,
  resolveCargoBreakdownDisplayLines,
} from "../lib/shipments/priceBreakdown"

function testPureBreakdownMath() {
  const config = buildCargoPricingConfig({
    airTemplates: [
      { name: "normal_goods", price: "11.50", clearance: "1200.00" },
      { name: "special_goods", price: "12.70", clearance: "1200.00" },
    ],
    seaTemplates: [
      { name: "normal_goods", price: "550000.00", clearance: "0.00" },
      { name: "special_goods", price: "600000.00", clearance: "0.00" },
    ],
    dollarRateNgn: "1500.00",
  })

  // Exact match to screenshot: Air HK 2.15 kg at 43537.50
  const hk = calculateCargoLineBreakdown({
    tier: "air_hk",
    weight: 2.15,
    pieces: 1,
    unit: "kg",
    enteredPrice: 43537.5,
    config,
  })
  assert.equal(hk.freightNgn, 40957.5)
  assert.equal(hk.clearanceNgn, 2580)
  assert.equal(hk.standardTotalNgn, 43537.5)
  assert.equal(hk.matchesStandardRate, true)
  assert.equal(hk.adjustmentNgn, 0)
  assert.equal(hk.effectiveAllInUnitNgn, 20250)

  // Implied weight when only price 43537.5 is typed
  const hkPriceOnly = calculateCargoLineBreakdown({
    tier: "air_hk",
    weight: 0,
    pieces: 1,
    unit: "kg",
    enteredPrice: 43537.5,
    config,
  })
  assert.equal(hkPriceOnly.impliedWeight, 2.15)
  assert.equal(hkPriceOnly.clearanceNgn, 2580)
  assert.equal(hkPriceOnly.freightNgn, 40957.5)

  // Custom override price preserves clearance & computes freight balance cleanly
  const hkCustom = calculateCargoLineBreakdown({
    tier: "air_hk",
    weight: 2.15,
    pieces: 1,
    unit: "kg",
    enteredPrice: 45000,
    config,
  })
  assert.equal(hkCustom.clearanceNgn, 2580)
  assert.equal(hkCustom.freightNgn, 42420)
  assert.equal(hkCustom.adjustmentNgn, 1462.5)
  assert.equal(hkCustom.matchesStandardRate, false)

  // Tiny price below clearance never yields negative freight
  const hkTiny = calculateCargoLineBreakdown({
    tier: "air_hk",
    weight: 2.15,
    pieces: 1,
    unit: "kg",
    enteredPrice: 1000,
    config,
  })
  assert.equal(hkTiny.clearanceNgn, 1000)
  assert.equal(hkTiny.freightNgn, 0)

  // Air GZ check
  const gz = calculateCargoLineBreakdown({
    tier: "air_gz",
    weight: 2.0,
    unit: "kg",
    enteredPrice: 0,
    config,
  })
  assert.equal(gz.standardFreightNgn, 34500)
  assert.equal(gz.standardClearanceNgn, 2400)
  assert.equal(gz.standardTotalNgn, 36900)

  // Sea variant inference & calculation
  assert.equal(inferSeaVariant(0.87, 478499.67, config), "normal_goods")
  assert.equal(inferSeaVariant(0.5, 300000, config), "special_goods")

  const sea = calculateCargoLineBreakdown({
    tier: "sea",
    weight: 0.14,
    unit: "cbm",
    enteredPrice: 77000,
    seaVariant: "normal_goods",
    config,
  })
  assert.equal(sea.freightNgn, 77000)
  assert.equal(sea.clearanceNgn, 0)
  assert.equal(sea.matchesStandardRate, true)

  // Combined snapshot & snake/camel fallback resolution
  const snap = buildShipmentPricingSnapshot({
    config,
    airHk: { weight: 2.15, pieces: 1, unit: "kg", cost: 43537.5, edd: "2027-01-01" },
    sea: { weight: 0.14, pieces: 1, unit: "cbm", cost: 77000, seaVariant: "normal_goods" },
  })
  assert.equal(snap.totalFreightNgn, 117957.5)
  assert.equal(snap.totalClearanceNgn, 2580)
  assert.equal(snap.grandTotalNgn, 120537.5)

  const fromSnake = resolveCargoBreakdownDisplayLines({
    pricing_breakdown: snap,
    air_hk_weight: 2.15,
    air_hk_cost: 43537.5,
  })
  assert.equal(fromSnake.lines.length, 2)
  assert.equal(fromSnake.totalFreightNgn, 117957.5)
  assert.equal(fromSnake.totalClearanceNgn, 2580)

  const fallbackCamel = resolveCargoBreakdownDisplayLines({
    airHkWeight: 2.15,
    airHkWeightUnit: "kg",
    airHkCost: 43537.5,
  })
  assert.equal(fallbackCamel.lines[0]?.freightNgn, 40957.5)
  assert.equal(fallbackCamel.lines[0]?.clearanceNgn, 2580)

  console.log("[PASS] Pure price breakdown math & fallback resolution")
}

async function testDbAndHttpBreakdownPersistence() {
  await ensurePricingBreakdownColumns()

  const PORT = Number(process.env.TEST_BREAKDOWN_PORT || "3197")
  const BASE_URL = `http://127.0.0.1:${PORT}`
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
       VALUES ('Brk', 'Admin', $1, 'x', 'x', $2, NOW(), 'admin', true)
       RETURNING id`,
      [`test_brk_admin_${suffix}@example.invalid`, `0021${suffix}`],
    )
    const customerInsert = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Brk', 'Cust', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test_brk_cust_${suffix}@example.invalid`, `0022${suffix}`],
    )
    const adminId = Number(adminInsert.rows[0].id)
    const customerId = Number(customerInsert.rows[0].id)
    createdUserIds.push(adminId, customerId)

    const custCode = `TEST-BRK-${suffix}`
    await pool.query(`INSERT INTO customers (user_id, code) VALUES ($1, $2)`, [
      customerId,
      custCode,
    ])

    const adminToken = crypto.randomUUID()
    const custToken = crypto.randomUUID()
    createdSessionTokens.push(adminToken, custToken)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)
    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role)
       VALUES ($1, $2, $3, 'admin'), ($4, $5, $3, 'customer')`,
      [adminToken, adminId, expiresAt, custToken, customerId],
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
        // wait
      }
      await new Promise((r) => setTimeout(r, 300))
    }
    assert.ok(ready, "Timed out waiting for Next.js production server")

    const snapshot = buildShipmentPricingSnapshot({
      config: DEFAULT_CARGO_PRICING_CONFIG,
      airHk: {
        weight: 2.15,
        pieces: 1,
        unit: "kg",
        cost: 43537.5,
        edd: "2027-01-01",
      },
    })

    const fd = new FormData()
    fd.set("customer_code", custCode)
    fd.set("channel", "air")
    fd.set("shipment_request_id", String(reqId))
    fd.set("user_id", String(customerId))
    fd.set("payment_time", "before")
    fd.set("package_ids", "")
    fd.set("total_weight", "2.15")
    fd.set("total_weight_unit", "kg")
    fd.set("total_pieces", "1")
    fd.set("loading_date", "2026-12-04")
    fd.set("expected_arrival_date", "2027-01-01")
    fd.set("total_price", "43537.5")
    fd.set("air_hk_weight", "2.15")
    fd.set("air_hk_weight_unit", "kg")
    fd.set("air_hk_cost", "43537.5")
    fd.set("air_hk_pieces", "1")
    fd.set("air_hk_loading_date", "2026-12-04")
    fd.set("air_hk_expected_arrival_date", "2027-01-01")
    fd.set("pricing_breakdown", JSON.stringify(snapshot))

    const createRes = await fetch(`${BASE_URL}/api/shipments`, {
      method: "POST",
      headers: { Cookie: `session=${adminToken}` },
      body: fd,
    })
    const createJson = await createRes.json()
    assert.equal(createRes.status, 200, `POST failed: ${JSON.stringify(createJson)}`)
    const created = createJson.data
    createdShipmentIds.push(Number(created.id))
    createdTrackingNumbers.push(created.tracking_number)

    assert.equal(created.pricing_breakdown?.totalFreightNgn, 40957.5)
    assert.equal(created.pricing_breakdown?.totalClearanceNgn, 2580)

    const payRes = await fetch(`${BASE_URL}/api/payments/user`, {
      headers: { Cookie: `session=${custToken}` },
    })
    const payJson = await payRes.json()
    assert.equal(payRes.status, 200)
    const payRow = (payJson.data || []).find(
      (p: any) => p.shipment_tracking_number === created.tracking_number,
    )
    assert.ok(payRow, "Payment row returned with shipment breakdown")
    assert.equal(payRow.pricing_breakdown?.totalFreightNgn, 40957.5)
    assert.equal(payRow.pricing_breakdown?.totalClearanceNgn, 2580)

    const reqDb = await pool.query<{ pricing_breakdown: any }>(
      `SELECT pricing_breakdown FROM shipment_requests WHERE id = $1`,
      [reqId],
    )
    assert.equal(reqDb.rows[0]?.pricing_breakdown?.grandTotalNgn, 43537.5)

    console.log("[PASS] DB & HTTP pricing_breakdown persistence verified")
  } finally {
    if (srv) srv.kill("SIGTERM")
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
  testPureBreakdownMath()
  await testDbAndHttpBreakdownPersistence()
  await pool.end()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
