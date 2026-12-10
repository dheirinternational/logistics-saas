import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import { getPortalAnnouncements } from "../lib/portal/announcements"
import { getPortalDashboardData } from "../lib/portal/dashboard"
import { getSupabaseAdmin } from "../lib/supabase/admin"
import {
  buildShipmentPricingSnapshot,
  DEFAULT_CARGO_PRICING_CONFIG,
  formatUsdAmount,
  resolveCargoBreakdownDisplayLines,
} from "../lib/shipments/priceBreakdown"

// Minimal valid 1x1 transparent PNG
const ONE_BY_ONE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="

function testPureBillingBreakdown() {
  const snapshot = buildShipmentPricingSnapshot({
    config: {
      ...DEFAULT_CARGO_PRICING_CONFIG,
      airGzRateUsd: 11.5,
      airGzClearanceNgn: 1200,
      dollarRateNgn: 1500,
    },
    airGz: {
      weight: 2,
      pieces: 1,
      unit: "kg",
      cost: 36900,
      edd: "2026-12-20",
    },
    packingFeeNgn: 950,
    additionalFeeNgn: 500,
    fuelSurchargePct: 0,
  })

  assert.equal(snapshot.dollarRateNgn, 1500)
  assert.equal(snapshot.totalFreightUsd, 23)
  assert.equal(snapshot.totalFreightNgn, 34500)
  assert.equal(snapshot.totalClearanceNgn, 2400)
  assert.equal(snapshot.packingFeeNgn, 950)
  assert.equal(snapshot.additionalFeeNgn, 500)
  assert.equal(snapshot.grandTotalNgn, 38350)
  assert.equal(formatUsdAmount(23), "$23.00")

  const display = resolveCargoBreakdownDisplayLines({ pricing_breakdown: snapshot })
  assert.equal(display.dollarRateNgn, 1500)
  assert.equal(display.lines.length, 1)
  assert.equal(display.lines[0].unitRateLabel, "$11.50/kg")
  assert.equal(display.lines[0].freightUsd, 23)
  assert.equal(display.lines[0].freightNgn, 34500)
  assert.equal(display.lines[0].clearanceNgn, 2400)
  assert.equal(display.packingFeeNgn, 950)
  assert.equal(display.additionalFeeNgn, 500)
  assert.equal(display.grandTotalNgn, 38350)

  // Legacy shipment fallback (no pricing_breakdown, no tier columns)
  const legacyDisplay = resolveCargoBreakdownDisplayLines({
    channel: "sea",
    total_weight: 0.24,
    total_weight_unit: "cbm",
    total_cost: 124800,
  })
  assert.equal(legacyDisplay.lines.length, 1)
  assert.equal(legacyDisplay.lines[0].label, "Sea Cargo")
  assert.equal(legacyDisplay.grandTotalNgn, 124800)

  console.log("[PASS] Pure billing breakdown (USD rate, shipping USD+NGN, clearance, packing & additional fees, legacy fallback)")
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

async function testNoticeBoardAndBillingE2E() {
  const PORT = Number(process.env.TEST_NOTICE_PORT || "3198")
  const BASE_URL = `http://127.0.0.1:${PORT}`
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase()
  const tracking = `TEST-NB-${suffix}`

  const createdUserIds: number[] = []
  const createdSessionTokens: string[] = []
  let createdAnnouncementId: number | null = null
  let uploadedImageUrl: string | null = null
  let createdShipmentId: number | null = null
  let srv: ReturnType<typeof spawn> | null = null

  try {
    const adminRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Notice', 'Admin', $1, 'x', 'x', $2, NOW(), 'admin', true)
       RETURNING id`,
      [`test.nb.admin.${suffix.toLowerCase()}@dheirinternational.com`, `0051${suffix}`]
    )
    const custRes = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Notice', 'Customer', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test.nb.cust.${suffix.toLowerCase()}@dheirinternational.com`, `0052${suffix}`]
    )
    const adminId = Number(adminRes.rows[0].id)
    const custId = Number(custRes.rows[0].id)
    createdUserIds.push(adminId, custId)

    const custCode = `TEST-NB-${suffix}`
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

    srv = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
      cwd: process.cwd(),
      env: { ...process.env, NODE_ENV: "production", PG_POOL_MAX: "4" },
      stdio: ["ignore", "pipe", "pipe"],
    })

    await waitForServer(BASE_URL)

    // 1. Customer upload to /api/announcements/upload must be rejected with 403
    const pngBuffer = Buffer.from(ONE_BY_ONE_PNG_BASE64, "base64")
    const custForm = new FormData()
    custForm.append("file", new Blob([pngBuffer], { type: "image/png" }), "rate-sheet.png")
    const custUploadRes = await fetch(`${BASE_URL}/api/announcements/upload`, {
      method: "POST",
      headers: { Cookie: `session=${custToken}` },
      body: custForm,
    })
    assert.equal(custUploadRes.status, 403, "Customer must not be allowed to upload notice images")

    // 2. Admin uploads a real price sheet PNG image
    const adminForm = new FormData()
    adminForm.append("file", new Blob([pngBuffer], { type: "image/png" }), "rate-sheet.png")
    const adminUploadRes = await fetch(`${BASE_URL}/api/announcements/upload`, {
      method: "POST",
      headers: { Cookie: `session=${adminToken}` },
      body: adminForm,
    })
    const adminUploadJson = await adminUploadRes.json()
    assert.equal(adminUploadRes.status, 200, `Admin upload failed: ${JSON.stringify(adminUploadJson)}`)
    assert.ok(adminUploadJson.imageUrl?.startsWith("http"), `Expected public imageUrl, got ${adminUploadJson.imageUrl}`)
    uploadedImageUrl = adminUploadJson.imageUrl
    console.log("[PASS] Admin notice price-sheet image uploaded to Supabase storage")

    // 3. Admin creates Notice Board announcement with image + highlight + popup flag
    const createRes = await fetch(`${BASE_URL}/api/announcements`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${adminToken}`,
      },
      body: JSON.stringify({
        title: `TEST Price Rate Update ${suffix}`,
        message: "1) New air cargo rate sheet effective today.\n2) Sea cargo departs weekly.",
        highlight_text: "New USD exchange rate: ₦1,500",
        badge_label: "Price Update",
        image_url: uploadedImageUrl,
        is_popup: true,
      }),
    })
    const createJson = await createRes.json()
    assert.equal(createRes.status, 200, `POST /api/announcements failed: ${JSON.stringify(createJson)}`)
    createdAnnouncementId = Number(createJson.data?.id)
    assert.ok(createdAnnouncementId > 0, "Created announcement must return numeric id")

    // 4. Verify GET /api/announcements and GET /api/announcements/[id] return full Notice Board fields
    const listRes = await fetch(`${BASE_URL}/api/announcements`)
    assert.equal(listRes.status, 200)
    assert.ok((listRes.headers.get("cache-control") || "").includes("no-store"))
    const listJson = await listRes.json()
    const createdRow = listJson.data.find((r: { id: number }) => Number(r.id) === createdAnnouncementId)
    assert.ok(createdRow, "Created notice must appear in GET /api/announcements")
    assert.equal(createdRow.image_url, uploadedImageUrl)
    assert.equal(createdRow.highlight_text, "New USD exchange rate: ₦1,500")
    assert.equal(createdRow.badge_label, "Price Update")
    assert.equal(createdRow.is_popup, true)

    const detailRes = await fetch(`${BASE_URL}/api/announcements/${createdAnnouncementId}`, {
      headers: { Cookie: `session=${custToken}` },
    })
    const detailJson = await detailRes.json()
    assert.equal(detailRes.status, 200)
    assert.equal(detailJson.data.image_url, uploadedImageUrl)

    // 5. Verify PUT /api/announcements updates badge + highlight + updated_at
    const editRes = await fetch(`${BASE_URL}/api/announcements`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${adminToken}`,
      },
      body: JSON.stringify({
        id: createdAnnouncementId,
        title: `TEST Price Rate Update ${suffix} (Revised)`,
        message: "Updated rate sheet attached below.",
        highlight_text: "Updated USD exchange rate: ₦1,520",
        badge_label: "Important",
        image_url: uploadedImageUrl,
        is_popup: true,
      }),
    })
    assert.equal(editRes.status, 200)

    // 6. Verify customer dashboard & portal announcements loader expose the notice
    const portalNotices = await getPortalAnnouncements()
    const matchedPortal = portalNotices.find((n) => Number(n.id) === createdAnnouncementId)
    assert.ok(matchedPortal, "getPortalAnnouncements must include the created notice")
    assert.equal(matchedPortal.badgeLabel, "Important")
    assert.equal(matchedPortal.highlightText, "Updated USD exchange rate: ₦1,520")
    assert.equal(matchedPortal.imageUrl, uploadedImageUrl)

    const dashboardData = await getPortalDashboardData(custId)
    assert.ok(
      dashboardData.announcements.some((a) => Number(a.id) === createdAnnouncementId),
      "Customer dashboard must include Notice Board announcements for popup display"
    )
    console.log("[PASS] Notice Board CRUD, image attachment, highlight callout, and customer dashboard integration verified")

    // 7. Verify upgraded shipment billing snapshot persistence through GET /api/shipments/user & GET /api/payments/user
    const whRes = await pool.query<{ id: number }>(`SELECT id FROM warehouses ORDER BY id ASC LIMIT 2`)
    const originWhId = Number(whRes.rows[0].id)
    const destWhId = Number(whRes.rows[1].id)

    const snapshot = buildShipmentPricingSnapshot({
      config: { ...DEFAULT_CARGO_PRICING_CONFIG, dollarRateNgn: 1500 },
      airGz: { weight: 2, pieces: 1, unit: "kg", cost: 36900, edd: "2026-12-20" },
      packingFeeNgn: 950,
      additionalFeeNgn: 500,
    })

    const shipInsert = await pool.query<{ id: number }>(
      `INSERT INTO shipments (
        tracking_number, user_id, customer_code,
        origin_warehouse_id, destination_warehouse_id, channel,
        total_cost, total_weight, total_weight_unit,
        air_gz_weight, air_gz_weight_unit, air_gz_cost,
        pricing_breakdown, payment_time, paid_for, status, auto_status
      )
      VALUES ($1, $2, $3, $4, $5, 'air', $6, 2.00, 'kg', 2.00, 'kg', 36900.00, $7::jsonb, 'before_delivery', false, 'waiting_for_payment', true)
      RETURNING id`,
      [tracking, custId, custCode, originWhId, destWhId, snapshot.grandTotalNgn, JSON.stringify(snapshot)]
    )
    createdShipmentId = Number(shipInsert.rows[0].id)

    await pool.query(
      `INSERT INTO payments (transaction_ref, shipment_tracking_number, user_id, customer_code, amount, status)
       VALUES ($1, $1, $2, $3, $4, 'pending')`,
      [tracking, custId, custCode, snapshot.grandTotalNgn]
    )

    const userShipsRes = await fetch(`${BASE_URL}/api/shipments/user`, {
      headers: { Cookie: `session=${custToken}` },
    })
    const userShipsJson = await userShipsRes.json()
    const shipRow = userShipsJson.data.find((s: { tracking_number: string }) => s.tracking_number === tracking)
    assert.ok(shipRow, "GET /api/shipments/user must return the shipment")
    const resolvedShipDisplay = resolveCargoBreakdownDisplayLines(shipRow)
    assert.equal(resolvedShipDisplay.dollarRateNgn, 1500)
    assert.equal(resolvedShipDisplay.totalFreightUsd, 23)
    assert.equal(resolvedShipDisplay.totalFreightNgn, 34500)
    assert.equal(resolvedShipDisplay.totalClearanceNgn, 2400)
    assert.equal(resolvedShipDisplay.packingFeeNgn, 950)
    assert.equal(resolvedShipDisplay.additionalFeeNgn, 500)
    assert.equal(resolvedShipDisplay.grandTotalNgn, 38350)

    const userPaysRes = await fetch(`${BASE_URL}/api/payments/user`, {
      headers: { Cookie: `session=${custToken}` },
    })
    const userPaysJson = await userPaysRes.json()
    const payRow = userPaysJson.data.find((p: { shipment_tracking_number: string }) => p.shipment_tracking_number === tracking)
    assert.ok(payRow, "GET /api/payments/user must return the payment with pricing_breakdown")
    const resolvedPayDisplay = resolveCargoBreakdownDisplayLines(payRow)
    assert.equal(resolvedPayDisplay.grandTotalNgn, 38350)
    assert.equal(resolvedPayDisplay.packingFeeNgn, 950)
    console.log("[PASS] Shipment billing breakdown (FX rate, USD+NGN shipping, clearance, packing & additional fees) verified via HTTP APIs")

    // 8. Delete test announcement via DELETE /api/announcements
    const delRes = await fetch(`${BASE_URL}/api/announcements`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        Cookie: `session=${adminToken}`,
      },
      body: JSON.stringify({ id: createdAnnouncementId }),
    })
    assert.equal(delRes.status, 200)
    createdAnnouncementId = null
  } finally {
    if (srv) srv.kill("SIGTERM")
    if (createdAnnouncementId) {
      await pool.query(`DELETE FROM announcements WHERE id = $1`, [createdAnnouncementId]).catch(() => {})
    }
    if (uploadedImageUrl) {
      try {
        const idx = uploadedImageUrl.indexOf("/announcements/")
        if (idx !== -1) {
          const objectPath = uploadedImageUrl.slice(idx + "/announcements/".length).split("?")[0]
          await getSupabaseAdmin().storage.from("announcements").remove([objectPath])
        }
      } catch {
        // best effort cleanup
      }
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
  testPureBillingBreakdown()
  await testNoticeBoardAndBillingE2E()
  console.log("ALL NOTICE BOARD & BILLING BREAKDOWN E2E TESTS PASSED!")
}

main().catch((err) => {
  console.error("Test failed:", err)
  process.exit(1)
})
