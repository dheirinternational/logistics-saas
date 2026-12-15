import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import {
  computeExpressShippingQuotation,
  isWeightBasedExpressCategory,
} from "../lib/calculators/generateExpressShippingQuotation"
import { computeAirShippingQuotation } from "../lib/calculators/generateAirShippingQuotation"
import { computeSeaShippingQuotation } from "../lib/calculators/generateSeaShippingQuotation"
import { isStaffAllowedRoute } from "../lib/rbac/permissions"

function testPureQuoteCalculators() {
  assert.equal(isWeightBasedExpressCategory("items_below_20kg"), true)
  assert.equal(isWeightBasedExpressCategory("items_above_20kg"), true)
  assert.equal(isWeightBasedExpressCategory("phone"), false)
  assert.equal(isWeightBasedExpressCategory("laptop"), false)
  assert.equal(isWeightBasedExpressCategory("tablet_below_1kg"), false)
  assert.equal(isWeightBasedExpressCategory("tablet_above_1kg"), false)

  // Templates in exact alphabetical ORDER BY name (which previously broke hardcoded indices!)
  const expressTemplates = [
    { id: 5, name: "items_above_20kg", price: 15, clearance: 1600, min_duration: 3, max_duration: 5, duration_type: "days" as const, rate_unit: "kg" as const },
    { id: 6, name: "items_below_20kg", price: 17, clearance: 1600, min_duration: 3, max_duration: 5, duration_type: "days" as const, rate_unit: "kg" as const },
    { id: 2, name: "laptop", price: 40.8, clearance: 1600, min_duration: 3, max_duration: 5, duration_type: "days" as const, rate_unit: "kg" as const },
    { id: 1, name: "phone", price: 26, clearance: 1600, min_duration: 3, max_duration: 5, duration_type: "days" as const, rate_unit: "kg" as const },
    { id: 4, name: "tablet_above_1kg", price: 25.5, clearance: 1600, min_duration: 3, max_duration: 5, duration_type: "days" as const, rate_unit: "kg" as const },
    { id: 3, name: "tablet_below_1kg", price: 25.5, clearance: 1600, min_duration: 3, max_duration: 5, duration_type: "days" as const, rate_unit: "kg" as const },
  ]

  // 1. Items Below 20kg: 16kg x 1 item at $17/kg + ₦1,600/kg clearance, FX ₦1,500/$
  const below20 = computeExpressShippingQuotation(
    [{ id: 1, name: "items_below_20kg", weight: 16, unit: "kg", numberOfItems: 1 }],
    expressTemplates,
    1500,
  )
  const below20Line = below20.goods.find((g) => g.itemName === "items_below_20kg")!
  assert.equal(below20Line.totalWeight, 16)
  assert.equal(below20Line.price, "272.00")
  assert.equal(below20Line.clearanceFee, "25600.00")
  assert.equal(below20.totalPrice, (272 + 25600 / 1500).toFixed(2))

  // 2. Decimal weight x multiple cartons: 3.5kg x 2 = 7kg
  const decimalBelow = computeExpressShippingQuotation(
    [{ id: 2, name: "items_below_20kg", weight: 3.5, unit: "kg", numberOfItems: 2 }],
    expressTemplates,
    1500,
  )
  const decLine = decimalBelow.goods.find((g) => g.itemName === "items_below_20kg")!
  assert.equal(decLine.totalWeight, 7)
  assert.equal(decLine.price, "119.00")
  assert.equal(decLine.clearanceFee, "11200.00")

  // 3. Items Above 20kg: 25kg x 1 at $15/kg + ₦1,600/kg
  const above20 = computeExpressShippingQuotation(
    [{ id: 3, name: "items_above_20kg", weight: 25, unit: "kg", numberOfItems: 1 }],
    expressTemplates,
    1500,
  )
  const aboveLine = above20.goods.find((g) => g.itemName === "items_above_20kg")!
  assert.equal(aboveLine.totalWeight, 25)
  assert.equal(aboveLine.price, "375.00")
  assert.equal(aboveLine.clearanceFee, "40000.00")

  // 4. Per-piece items: 2 phones ($26 each) + 1 laptop ($40.80)
  const devices = computeExpressShippingQuotation(
    [
      { id: 4, name: "phone", weight: 0, unit: "kg", numberOfItems: 2 },
      { id: 5, name: "laptop", weight: 0, unit: "kg", numberOfItems: 1 },
    ],
    expressTemplates,
    1500,
  )
  assert.equal(devices.goods.find((g) => g.itemName === "phone")?.price, "52.00")
  assert.equal(devices.goods.find((g) => g.itemName === "phone")?.clearanceFee, "3200.00")
  assert.equal(devices.goods.find((g) => g.itemName === "laptop")?.price, "40.80")
  assert.equal(devices.goods.find((g) => g.itemName === "laptop")?.clearanceFee, "1600.00")

  // 5. Reversed Air templates still resolve accurately by name
  const airReversed = computeAirShippingQuotation(
    [{ id: 6, name: "normal_goods", weight: 2, unit: "kg", numberOfItems: 1 }],
    [
      { id: 2, name: "special_goods", price: 12.7, clearance: 1200, min_duration: 2, max_duration: 3, duration_type: "weeks", rate_unit: "kg" },
      { id: 1, name: "normal_goods", price: 11.5, clearance: 1200, min_duration: 7, max_duration: 10, duration_type: "days", rate_unit: "kg" },
    ],
    1500,
  )
  assert.equal(airReversed.goods.find((g) => g.itemName === "normal_goods")?.price, "23.00")
  assert.equal(airReversed.goods.find((g) => g.itemName === "normal_goods")?.clearanceFee, "2400.00")

  // 6. Sea special_goods no longer applies stray 1.5x multiplier
  const seaSpecial = computeSeaShippingQuotation(
    [{ id: 7, name: "special_goods", weight: 0.5, unit: "cbm", numberOfItems: 1 }],
    [
      { id: 2, name: "special_goods", price: 600000, clearance: 0, min_duration: 2, max_duration: 3, duration_type: "months", rate_unit: "cbm" },
      { id: 1, name: "normal_goods", price: 550000, clearance: 0, min_duration: 2, max_duration: 3, duration_type: "months", rate_unit: "cbm" },
    ],
  )
  assert.equal(seaSpecial.goods.find((g) => g.itemName === "special_goods")?.price, "300000.00")
  assert.equal(seaSpecial.totalPrice, "300000.00")

  // 7. RBAC permissions allow /admin/quote for all admin & staff sub-roles
  assert.equal(isStaffAllowedRoute("super_admin", "/admin/quote"), true)
  assert.equal(isStaffAllowedRoute("customer_service", "/admin/quote"), true)
  assert.equal(isStaffAllowedRoute("marketing", "/admin/quote"), true)

  console.log("[PASS] Pure Express weight/item, Air, Sea, and Admin Quote RBAC unit tests")
}

async function waitForServer(baseUrl: string, timeoutMs = 45000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/pricing_template/express`)
      if (res.ok) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error("Timed out waiting for Next.js server")
}

async function testAdminAndCustomerQuoteHttp() {
  const PORT = Number(process.env.TEST_QUOTE_PORT || "3199")
  const BASE_URL = `http://127.0.0.1:${PORT}`
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase()

  const createdUserIds: number[] = []
  const createdSessionTokens: string[] = []
  let srv: ReturnType<typeof spawn> | null = null

  try {
    const adminRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Quote', 'Admin', $1, 'x', 'x', $2, NOW(), 'admin', true)
       RETURNING id`,
      [`test.qt.admin.${suffix.toLowerCase()}@dheirinternational.com`, `0061${suffix}`],
    )
    const custRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Quote', 'Customer', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test.qt.cust.${suffix.toLowerCase()}@dheirinternational.com`, `0062${suffix}`],
    )
    const adminId = Number(adminRes.rows[0].id)
    const custId = Number(custRes.rows[0].id)
    createdUserIds.push(adminId, custId)

    const adminToken = crypto.randomUUID()
    const custToken = crypto.randomUUID()
    createdSessionTokens.push(adminToken, custToken)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role)
       VALUES ($1, $2, $3, 'admin'), ($4, $5, $3, 'customer')`,
      [adminToken, adminId, expiresAt, custToken, custId],
    )

    srv = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "production", PG_POOL_MAX: "4" },
      stdio: ["ignore", "pipe", "pipe"],
    })

    await waitForServer(BASE_URL)

    // 1. Live templates + FX endpoint integration check
    const [expRes, fxRes] = await Promise.all([
      fetch(`${BASE_URL}/api/pricing_template/express`),
      fetch(`${BASE_URL}/api/money-exchange-rate`),
    ])
    assert.equal(expRes.status, 200)
    assert.equal(fxRes.status, 200)
    const expJson = await expRes.json()
    const fxJson = await fxRes.json()
    const fxRow = fxJson.data?.find((r: { name: string }) => r.name === "dollar_to_naira") ?? fxJson.data?.[0]
    const nairaPerUsd = Number(fxRow?.currency_two)
    assert.ok(nairaPerUsd > 0, `Expected positive FX rate, got ${nairaPerUsd}`)

    const liveExpress = computeExpressShippingQuotation(
      [{ id: 1, name: "items_below_20kg", weight: 16, unit: "kg", numberOfItems: 1 }],
      expJson.data,
      nairaPerUsd,
    )
    const liveBelow = liveExpress.goods.find((g) => g.itemName === "items_below_20kg")!
    assert.equal(liveBelow.totalWeight, 16)
    const liveTpl = expJson.data.find((t: { name: string }) => t.name === "items_below_20kg")
    assert.equal(liveBelow.price, (16 * Number(liveTpl.price)).toFixed(2))
    assert.equal(liveBelow.clearanceFee, (16 * Number(liveTpl.clearance)).toFixed(2))
    console.log(`[PASS] Live DB Express quote verified for 16kg: $${liveBelow.price} + ₦${liveBelow.clearanceFee} clearance`)

    // 2. Unauthenticated /admin/quote redirects to /auth/login
    const unauthAdmin = await fetch(`${BASE_URL}/admin/quote`, { redirect: "manual" })
    assert.equal(unauthAdmin.status, 307)
    assert.ok((unauthAdmin.headers.get("location") || "").includes("/auth/login"))

    // 3. Authenticated /admin/quote returns 200 with admin quote calculator
    const authAdmin = await fetch(`${BASE_URL}/admin/quote`, {
      headers: { Cookie: `session=${adminToken}` },
    })
    assert.equal(authAdmin.status, 200)
    const adminHtml = await authAdmin.text()
    assert.ok(adminHtml.includes("Shipping quote calculator"), "Admin quote page should render admin calculator title")
    assert.ok(adminHtml.includes("/admin/pricing_list"), "Admin quote page should include quick link to Pricing List")

    // 4. Customer /customer/estimate returns 200
    const authCust = await fetch(`${BASE_URL}/customer/estimate`, {
      headers: { Cookie: `session=${custToken}` },
    })
    assert.equal(authCust.status, 200)
    const custHtml = await authCust.text()
    assert.ok(custHtml.includes("Get a quote"), "Customer estimate page should render customer quote title")
    console.log("[PASS] /admin/quote (auth + unauth redirect) and /customer/estimate HTTP routes verified")
  } finally {
    if (srv) srv.kill("SIGTERM")
    if (createdSessionTokens.length > 0) {
      await pool.query(`DELETE FROM sessions WHERE id = ANY($1::text[])`, [createdSessionTokens]).catch(() => {})
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
    }
    await pool.end()
  }
}

async function main() {
  testPureQuoteCalculators()
  await testAdminAndCustomerQuoteHttp()
  console.log("ALL EXPRESS & ADMIN QUOTE E2E TESTS PASSED!")
}

main().catch((err) => {
  console.error("Test failed:", err)
  process.exit(1)
})
