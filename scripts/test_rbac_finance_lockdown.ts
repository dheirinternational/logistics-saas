import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import {
  FINANCE_ADMIN_ROUTES,
  hasStaffPermission,
  isFinanceAdminRoute,
  isStaffAllowedRoute,
  isSuperAdmin,
} from "../lib/rbac/permissions"

function testPureRbacRules() {
  const superAdmin = { role: "admin", staff_role: "super_admin" }
  const marketing = { role: "staff", staff_role: "marketing" }
  const cs = { role: "staff", staff_role: "customer_service" }
  const china = { role: "staff", staff_role: "china_warehouse" }
  const misconfiguredAdmin = { role: "admin", staff_role: "marketing" }

  assert.equal(isSuperAdmin(superAdmin), true)
  assert.equal(isSuperAdmin({ role: "admin", staff_role: null }), true)
  assert.equal(isSuperAdmin(marketing), false)
  assert.equal(isSuperAdmin(cs), false)
  assert.equal(isSuperAdmin(china), false)
  assert.equal(isSuperAdmin(misconfiguredAdmin), false)

  for (const route of FINANCE_ADMIN_ROUTES) {
    assert.equal(isFinanceAdminRoute(route), true)
    assert.equal(isStaffAllowedRoute("super_admin", route), true, `super_admin must access ${route}`)
    assert.equal(isStaffAllowedRoute("marketing", route), false, `marketing must NOT access ${route}`)
    assert.equal(isStaffAllowedRoute("customer_service", route), false, `customer_service must NOT access ${route}`)
    assert.equal(isStaffAllowedRoute("china_warehouse", route), false, `china_warehouse must NOT access ${route}`)
    assert.equal(isStaffAllowedRoute(undefined, route), false, `undefined role must NOT access ${route}`)
  }

  // Non-finance routes still respect role boundaries (fixes old /admin/ prefix bypass bug)
  assert.equal(isStaffAllowedRoute("marketing", "/admin/packages"), false)
  assert.equal(isStaffAllowedRoute("marketing", "/admin/users"), true)
  assert.equal(isStaffAllowedRoute("marketing", "/admin/quote"), true)
  assert.equal(isStaffAllowedRoute("china_warehouse", "/admin/packages"), true)
  assert.equal(isStaffAllowedRoute("china_warehouse", "/admin/inventory"), true)
  assert.equal(isStaffAllowedRoute("china_warehouse", "/admin/shipments"), true)
  assert.equal(isStaffAllowedRoute("china_warehouse", "/admin/media"), true)
  assert.equal(isStaffAllowedRoute("china_warehouse", "/admin/users"), false)
  assert.equal(isStaffAllowedRoute("customer_service", "/admin/shipments"), true)
  assert.equal(isStaffAllowedRoute("customer_service", "/admin/packages"), false)

  assert.equal(hasStaffPermission(china, "packages:manage"), true)
  assert.equal(hasStaffPermission(china, "shipments:manage"), true)
  assert.equal(hasStaffPermission(china, "media:manage"), true)
  assert.equal(hasStaffPermission(china, "payments:manage"), false)
  assert.equal(hasStaffPermission(china, "pricing:manage"), false)
  assert.equal(hasStaffPermission(marketing, "payments:manage"), false)
  assert.equal(hasStaffPermission(cs, "payments:manage"), false)
  assert.equal(hasStaffPermission(superAdmin, "payments:manage"), true)

  console.log("[PASS] Pure RBAC super-admin finance lockdown & route prefix checks")
}

async function waitForServer(baseUrl: string, timeoutMs = 45000) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/announcements`)
      if (res.ok) return
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error("Timed out waiting for Next.js server")
}

async function testLiveAccountsAndHttpRbac() {
  const PORT = Number(process.env.TEST_RBAC_PORT || "3201")
  const BASE_URL = `http://127.0.0.1:${PORT}`

  const createdSessionTokens: string[] = []
  let srv: ReturnType<typeof spawn> | null = null

  try {
    // Verify the 3 requested emails exist with exact roles in DB
    const accountsRes = await pool.query<{
      id: number
      email: string
      role: string
      staff_role: string | null
    }>(
      `SELECT id, LOWER(email) AS email, role, staff_role
       FROM users
       WHERE LOWER(email) IN (
         'dheirinternational.com@gmail.com',
         'hello.dheirinternational@gmail.com',
         'logistics.dheirintl@gmail.com',
         'customerservice@dheirinternational.com'
       )`,
    )
    const byEmail = new Map(accountsRes.rows.map((r) => [r.email, r]))

    const superUser = byEmail.get("dheirinternational.com@gmail.com")
    const mktUser = byEmail.get("hello.dheirinternational@gmail.com")
    const chinaUser = byEmail.get("logistics.dheirintl@gmail.com")
    const csUser = byEmail.get("customerservice@dheirinternational.com")

    assert.ok(superUser && superUser.role === "admin" && superUser.staff_role === "super_admin", "Super Admin account check failed")
    assert.ok(mktUser && mktUser.role === "staff" && mktUser.staff_role === "marketing", "Marketing account check failed")
    assert.ok(chinaUser && chinaUser.role === "staff" && chinaUser.staff_role === "china_warehouse", "China Logistics account check failed")
    assert.ok(csUser && csUser.role === "staff" && csUser.staff_role === "customer_service", "Customer Service account check failed")
    console.log("[PASS] All 4 real DB accounts verified with exact RBAC roles")

    const superToken = crypto.randomUUID()
    const mktToken = crypto.randomUUID()
    const chinaToken = crypto.randomUUID()
    const csToken = crypto.randomUUID()
    createdSessionTokens.push(superToken, mktToken, chinaToken, csToken)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role)
       VALUES ($1, $2, $9, 'admin'),
              ($3, $4, $9, 'staff'),
              ($5, $6, $9, 'staff'),
              ($7, $8, $9, 'staff')`,
      [
        superToken,
        superUser.id,
        mktToken,
        mktUser.id,
        chinaToken,
        chinaUser.id,
        csToken,
        csUser.id,
        expiresAt,
      ],
    )

    srv = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "production", PG_POOL_MAX: "4" },
      stdio: ["ignore", "pipe", "pipe"],
    })
    await waitForServer(BASE_URL)

    const nonSuperRoles = [
      { label: "marketing", token: mktToken },
      { label: "china_warehouse", token: chinaToken },
      { label: "customer_service", token: csToken },
    ]

    // 1. Every Finance UI page must redirect non-super-admins to /admin and allow super_admin (200)
    const financePages = [
      "/admin/payments/confirmations",
      "/admin/payments/summary",
      "/admin/pricing_list",
      "/admin/delivery_zones",
      "/admin/orders",
      "/admin/staff",
    ]

    for (const pagePath of financePages) {
      const superRes = await fetch(`${BASE_URL}${pagePath}`, {
        headers: { Cookie: `session=${superToken}` },
        redirect: "manual",
      })
      assert.equal(superRes.status, 200, `Super Admin should access ${pagePath} (got ${superRes.status})`)

      for (const staff of nonSuperRoles) {
        const res = await fetch(`${BASE_URL}${pagePath}`, {
          headers: { Cookie: `session=${staff.token}` },
          redirect: "manual",
        })
        assert.equal(res.status, 307, `${staff.label} must be redirected from ${pagePath} (got ${res.status})`)
        const loc = res.headers.get("location") || ""
        assert.ok(loc.endsWith("/admin"), `${staff.label} redirect location from ${pagePath} should end with /admin, got ${loc}`)
      }
    }
    console.log("[PASS] All 6 finance/staff UI pages enforce Super Admin only (307 redirect for all non-super-admin staff)")

    // 2. Every Finance API endpoint must return 403 for all non-super-admins
    const financeApiChecks: Array<{ method: string; path: string; body?: unknown }> = [
      { method: "GET", path: "/api/admin/payments/summary" },
      { method: "GET", path: "/api/manual-payments/admin" },
      { method: "GET", path: "/api/manual-payments/admin/count" },
      { method: "GET", path: "/api/orders" },
      { method: "GET", path: "/api/orders/count" },
      { method: "POST", path: "/api/money-exchange-rate", body: { rate: 1500 } },
      { method: "PATCH", path: "/api/pricing_template/air", body: { id: 1 } },
      { method: "PATCH", path: "/api/pricing_template/sea", body: { id: 1 } },
      { method: "PATCH", path: "/api/pricing_template/express", body: { id: 1 } },
      { method: "POST", path: "/api/payments/initialize", body: {} },
    ]

    for (const check of financeApiChecks) {
      for (const staff of nonSuperRoles) {
        const res = await fetch(`${BASE_URL}${check.path}`, {
          method: check.method,
          headers: {
            Cookie: `session=${staff.token}`,
            ...(check.body ? { "Content-Type": "application/json" } : {}),
          },
          ...(check.body ? { body: JSON.stringify(check.body) } : {}),
        })
        assert.equal(
          res.status,
          403,
          `${staff.label} must receive 403 on ${check.method} ${check.path} (got ${res.status})`,
        )
      }
    }

    // Super Admin can read finance APIs cleanly
    const superSummary = await fetch(`${BASE_URL}/api/admin/payments/summary`, {
      headers: { Cookie: `session=${superToken}` },
    })
    assert.equal(superSummary.status, 200, "Super Admin must get 200 on /api/admin/payments/summary")
    const superManual = await fetch(`${BASE_URL}/api/manual-payments/admin/count`, {
      headers: { Cookie: `session=${superToken}` },
    })
    assert.equal(superManual.status, 200, "Super Admin must get 200 on /api/manual-payments/admin/count")
    console.log("[PASS] All 10 finance API endpoints strictly enforce Super Admin only (403 for all staff roles)")

    // 3. China warehouse can access operations endpoints (/api/admin/inventory) but NOT mutate paid_for on shipments!
    const chinaInv = await fetch(`${BASE_URL}/api/admin/inventory`, {
      headers: { Cookie: `session=${chinaToken}` },
    })
    assert.equal(chinaInv.status, 200, "China warehouse must access /api/admin/inventory")
    const mktInv = await fetch(`${BASE_URL}/api/admin/inventory`, {
      headers: { Cookie: `session=${mktToken}` },
    })
    assert.equal(mktInv.status, 403, "Marketing must NOT access /api/admin/inventory")

    // Check /admin/quote renders for non-super-admins WITHOUT Pricing List link
    const chinaQuoteRes = await fetch(`${BASE_URL}/admin/quote`, {
      headers: { Cookie: `session=${chinaToken}` },
    })
    assert.equal(chinaQuoteRes.status, 200)
    const chinaQuoteHtml = await chinaQuoteRes.text()
    assert.ok(chinaQuoteHtml.includes("Shipping quote calculator"))
    assert.ok(!chinaQuoteHtml.includes("/admin/pricing_list"), "Non-super-admin /admin/quote must NOT link to /admin/pricing_list")

    // Pick an unpaid shipment and verify china_warehouse CANNOT flip paid_for=true
    const unpaidShip = await pool.query<{ id: number }>(
      `SELECT id FROM shipments WHERE paid_for = false LIMIT 1`,
    )
    if (unpaidShip.rows[0]) {
      const shipId = Number(unpaidShip.rows[0].id)
      const paidTamper = await fetch(`${BASE_URL}/api/shipments/${shipId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: `session=${chinaToken}`,
        },
        body: JSON.stringify({ paid_for: true }),
      })
      assert.equal(
        paidTamper.status,
        403,
        `China warehouse must receive 403 when attempting to change paid_for (got ${paidTamper.status})`,
      )
    }
    console.log("[PASS] China warehouse operational access works while payment status tampering & Pricing List link are blocked")
  } finally {
    if (srv) srv.kill("SIGTERM")
    if (createdSessionTokens.length > 0) {
      await pool.query(`DELETE FROM sessions WHERE id = ANY($1::text[])`, [createdSessionTokens]).catch(() => {})
    }
    await pool.end()
  }
}

async function main() {
  testPureRbacRules()
  await testLiveAccountsAndHttpRbac()
  console.log("ALL RBAC FINANCE LOCKDOWN E2E TESTS PASSED!")
}

main().catch((err) => {
  console.error("Test failed:", err)
  process.exit(1)
})
