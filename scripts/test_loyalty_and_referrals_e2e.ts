import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import { DEFAULT_LOYALTY_SETTINGS, ensureLoyaltyTables } from "../lib/loyalty/loyaltyDb"
import {
  buildLoyaltyMilestones,
  computeLoyaltyTier,
  computeReferralBonuses,
} from "../lib/loyalty/loyaltyEngine"
import { isStaffAllowedRoute } from "../lib/rbac/permissions"

function testPureLoyaltyEngine() {
  const s = DEFAULT_LOYALTY_SETTINGS

  assert.equal(computeLoyaltyTier(0, 0, s).label, "Bronze Shipper")
  assert.equal(computeLoyaltyTier(25, 0, s).label, "Silver Shipper")
  assert.equal(computeLoyaltyTier(0, 0.5, s).label, "Silver Shipper")
  assert.equal(computeLoyaltyTier(75, 0, s).label, "Gold Shipper")
  assert.equal(computeLoyaltyTier(0, 1.5, s).label, "Gold Shipper")
  assert.equal(computeLoyaltyTier(150, 0, s).label, "VIP Ambassador")
  assert.equal(computeLoyaltyTier(0, 3.0, s).label, "VIP Ambassador")

  // 1 verified referral => ₦5,000 base bonus
  const oneRef = computeReferralBonuses({
    totalSignups: 2,
    referredShippers: [
      { seaCbm: 0.4, paidShipments: 1 },
      { seaCbm: 0, paidShipments: 0 }, // unverified signup should NOT pay
    ],
    alreadyPaidBonusNgn: 0,
    settings: s,
  })
  assert.equal(oneRef.verifiedReferrals, 1)
  assert.equal(oneRef.baseBonusNgn, 5000)
  assert.equal(oneRef.volumeBonusNgn, 0)
  assert.equal(oneRef.totalEarnedBonusNgn, 5000)

  // 20 verified referrals @ 1.5 CBM each => 20 * 5000 + ₦100,000 volume bonus
  const twentyTier1 = computeReferralBonuses({
    totalSignups: 20,
    referredShippers: Array.from({ length: 20 }, () => ({ seaCbm: 1.5, paidShipments: 1 })),
    alreadyPaidBonusNgn: 0,
    settings: s,
  })
  assert.equal(twentyTier1.baseBonusNgn, 100000)
  assert.equal(twentyTier1.volumeBonusTier, "tier1_100k")
  assert.equal(twentyTier1.volumeBonusNgn, 100000)
  assert.equal(twentyTier1.totalEarnedBonusNgn, 200000)

  // 20 verified referrals @ 6 CBM each => 20 * 5000 + ₦200,000 volume bonus
  const twentyTier2 = computeReferralBonuses({
    totalSignups: 20,
    referredShippers: Array.from({ length: 20 }, () => ({ seaCbm: 6, paidShipments: 1 })),
    alreadyPaidBonusNgn: 50000,
    settings: s,
  })
  assert.equal(twentyTier2.volumeBonusTier, "tier2_200k")
  assert.equal(twentyTier2.volumeBonusNgn, 200000)
  assert.equal(twentyTier2.totalEarnedBonusNgn, 300000)
  assert.equal(twentyTier2.pendingBonusNgn, 250000)

  const ms = buildLoyaltyMilestones(5, s)
  assert.equal(ms.find((m) => m.count === 1)?.unlocked, true)
  assert.equal(ms.find((m) => m.count === 3)?.unlocked, true)
  assert.equal(ms.find((m) => m.count === 5)?.unlocked, true)
  assert.equal(ms.find((m) => m.count === 10)?.unlocked, false)
  assert.equal(ms.find((m) => m.count === 20)?.unlocked, false)

  // RBAC: /admin/loyalty must be Super Admin only!
  assert.equal(isStaffAllowedRoute("super_admin", "/admin/loyalty"), true)
  assert.equal(isStaffAllowedRoute("marketing", "/admin/loyalty"), false)
  assert.equal(isStaffAllowedRoute("customer_service", "/admin/loyalty"), false)
  assert.equal(isStaffAllowedRoute("china_warehouse", "/admin/loyalty"), false)

  console.log("[PASS] Pure loyalty tier, ₦5,000/ref + 20-customer CBM bonus math, milestones, and RBAC checks")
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

async function testLoyaltyE2E() {
  await ensureLoyaltyTables()
  const PORT = Number(process.env.TEST_LOYALTY_PORT || "3204")
  const BASE = `http://127.0.0.1:${PORT}`
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase()
  const tracking = `TEST-LY-${suffix}`

  const createdUserIds: number[] = []
  const createdSessionTokens: string[] = []
  let createdShipmentId: number | null = null
  let srv: ReturnType<typeof spawn> | null = null

  try {
    const whRes = await pool.query<{ id: number }>(`SELECT id FROM warehouses ORDER BY id ASC LIMIT 2`)
    const originWhId = Number(whRes.rows[0].id)
    const destWhId = Number(whRes.rows[1].id)

    const superRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, staff_role, email_verified)
       VALUES ('Loy', 'Super', $1, 'x', 'x', $2, NOW(), 'admin', 'super_admin', true) RETURNING id`,
      [`test.ly.super.${suffix.toLowerCase()}@dheirinternational.com`, `0071${suffix}`],
    )
    const mktRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, staff_role, email_verified)
       VALUES ('Loy', 'Mkt', $1, 'x', 'x', $2, NOW(), 'staff', 'marketing', true) RETURNING id`,
      [`test.ly.mkt.${suffix.toLowerCase()}@dheirinternational.com`, `0072${suffix}`],
    )
    const referrerRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Loy', 'Referrer', $1, 'x', 'x', $2, NOW(), 'customer', true) RETURNING id`,
      [`test.ly.ref.${suffix.toLowerCase()}@dheirinternational.com`, `0073${suffix}`],
    )
    const referredRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Loy', 'Friend', $1, 'x', 'x', $2, NOW(), 'customer', true) RETURNING id`,
      [`test.ly.frd.${suffix.toLowerCase()}@dheirinternational.com`, `0074${suffix}`],
    )

    const superId = Number(superRes.rows[0].id)
    const mktId = Number(mktRes.rows[0].id)
    const refId = Number(referrerRes.rows[0].id)
    const frdId = Number(referredRes.rows[0].id)
    createdUserIds.push(superId, mktId, refId, frdId)

    const refCode = `TESTREF-${suffix}`
    const frdCode = `TESTFRD-${suffix}`
    await pool.query(
      `INSERT INTO customers (user_id, code) VALUES ($1, $2), ($3, $4)`,
      [refId, refCode, frdId, frdCode],
    )

    // Link referral + add a paid 1.6 CBM Sea shipment for the referred friend
    await pool.query(
      `INSERT INTO customer_referrals (referrer_user_id, referred_user_id, referral_code)
       VALUES ($1, $2, $3)`,
      [refId, frdId, refCode],
    )

    const shipInsert = await pool.query<{ id: number }>(
      `INSERT INTO shipments (
        tracking_number, user_id, customer_code,
        origin_warehouse_id, destination_warehouse_id, channel,
        total_cost, total_weight, total_weight_unit,
        sea_weight, sea_weight_unit, sea_cost,
        payment_time, paid_for, status, auto_status
      ) VALUES ($1, $2, $3, $4, $5, 'sea', 880000, 1.6, 'cbm', 1.6, 'cbm', 880000, 'after', true, 'delivered', false)
      RETURNING id`,
      [tracking, frdId, frdCode, originWhId, destWhId],
    )
    createdShipmentId = Number(shipInsert.rows[0].id)

    const superTok = crypto.randomUUID()
    const mktTok = crypto.randomUUID()
    const refTok = crypto.randomUUID()
    createdSessionTokens.push(superTok, mktTok, refTok)
    const exp = new Date(Date.now() + 10 * 60 * 1000)
    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role)
       VALUES ($1, $2, $7, 'admin'), ($3, $4, $7, 'staff'), ($5, $6, $7, 'customer')`,
      [superTok, superId, mktTok, mktId, refTok, refId, exp],
    )

    srv = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "production", PG_POOL_MAX: "4" },
      stdio: ["ignore", "pipe", "pipe"],
    })
    await waitForServer(BASE)

    // 1. Customer loyalty summary shows 1 verified referral & ₦5,000 bonus earned + 1 qualifying 1-2 CBM referral
    const custRes = await fetch(`${BASE}/api/customer/loyalty`, {
      headers: { Cookie: `session=${refTok}` },
    })
    const custJson = await custRes.json()
    assert.equal(custRes.status, 200)
    assert.equal(custJson.data.bonuses.verifiedReferrals, 1)
    assert.equal(custJson.data.bonuses.baseBonusNgn, 5000)
    assert.equal(custJson.data.bonuses.qualifying1to2CbmCount, 1)
    assert.equal(custJson.data.bonuses.pendingBonusNgn, 5000)
    assert.equal(custJson.data.milestones.find((m: { count: number }) => m.count === 1)?.unlocked, true)

    // 2. Customer saves Business Spotlight profile
    const spRes = await fetch(`${BASE}/api/customer/loyalty/spotlight`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `session=${refTok}` },
      body: JSON.stringify({ business_name: `Test Biz ${suffix}`, tagline: "Fast imports" }),
    })
    assert.equal(spRes.status, 200)

    // 3. RBAC: Marketing staff MUST be blocked from /admin/loyalty (307) and /api/admin/loyalty (403)
    const mktPage = await fetch(`${BASE}/admin/loyalty`, {
      headers: { Cookie: `session=${mktTok}` },
      redirect: "manual",
    })
    assert.equal(mktPage.status, 307)
    const mktApi = await fetch(`${BASE}/api/admin/loyalty`, {
      headers: { Cookie: `session=${mktTok}` },
    })
    assert.equal(mktApi.status, 403)

    // 4. Super Admin loads leaderboard, CSV export, features spotlight, and marks bonus paid
    const admRes = await fetch(`${BASE}/api/admin/loyalty?scope=year&sortBy=referrals`, {
      headers: { Cookie: `session=${superTok}` },
    })
    const admJson = await admRes.json()
    assert.equal(admRes.status, 200)
    const row = admJson.data.leaderboard.find((r: { userId: number }) => r.userId === refId)
    assert.ok(row, "Referrer must appear in admin leaderboard")
    assert.equal(row.earnedBonusNgn, 5000)

    const csvRes = await fetch(`${BASE}/api/admin/loyalty?scope=year&csv=1`, {
      headers: { Cookie: `session=${superTok}` },
    })
    assert.equal(csvRes.status, 200)
    const csvText = await csvRes.text()
    assert.ok(csvText.includes(refCode), "CSV export must include customer code")

    const featRes = await fetch(`${BASE}/api/admin/loyalty`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: `session=${superTok}` },
      body: JSON.stringify({ action: "toggle_spotlight", user_id: refId, featured: true }),
    })
    assert.equal(featRes.status, 200)

    const payRes = await fetch(`${BASE}/api/admin/loyalty`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: `session=${superTok}` },
      body: JSON.stringify({
        action: "record_payout",
        user_id: refId,
        period_key: "all",
        reward_type: "referral_base",
        amount_ngn: 5000,
        admin_note: "E2E test payout",
      }),
    })
    assert.equal(payRes.status, 200)

    // Confirm pending bonus dropped to 0
    const afterRes = await fetch(`${BASE}/api/customer/loyalty`, {
      headers: { Cookie: `session=${refTok}` },
    })
    const afterJson = await afterRes.json()
    assert.equal(afterJson.data.bonuses.pendingBonusNgn, 0)
    assert.equal(afterJson.data.bonuses.alreadyPaidBonusNgn, 5000)
    assert.ok(afterJson.data.spotlights.some((s: { userId: number }) => s.userId === refId))

    // Verify /customer/loyalty and /admin/loyalty pages return 200
    const custPage = await fetch(`${BASE}/customer/loyalty`, { headers: { Cookie: `session=${refTok}` } })
    const admPage = await fetch(`${BASE}/admin/loyalty`, { headers: { Cookie: `session=${superTok}` } })
    assert.equal(custPage.status, 200)
    assert.equal(admPage.status, 200)

    console.log("[PASS] Full Loyalty, Referral Bonus (₦5k + CBM volume), Spotlight Wall, CSV, Payout, and RBAC E2E verified")
  } finally {
    if (srv) srv.kill("SIGTERM")
    if (createdShipmentId) {
      await pool.query(`DELETE FROM shipments WHERE id = $1`, [createdShipmentId]).catch(() => {})
    }
    if (createdSessionTokens.length > 0) {
      await pool.query(`DELETE FROM sessions WHERE id = ANY($1::text[])`, [createdSessionTokens]).catch(() => {})
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM loyalty_reward_payouts WHERE user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
      await pool.query(`DELETE FROM loyalty_spotlights WHERE user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
      await pool.query(`DELETE FROM customer_referrals WHERE referrer_user_id = ANY($1::int[]) OR referred_user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
      await pool.query(`DELETE FROM customers WHERE user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
      await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
    }
    await pool.end()
  }
}

async function main() {
  testPureLoyaltyEngine()
  await testLoyaltyE2E()
  console.log("ALL LOYALTY & REFERRAL E2E TESTS PASSED!")
}

main().catch((err) => {
  console.error("Test failed:", err)
  process.exit(1)
})
