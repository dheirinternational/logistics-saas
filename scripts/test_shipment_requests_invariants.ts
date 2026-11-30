import { spawn } from "child_process"
import crypto from "crypto"
import { pool } from "@/lib/db/db"
import { getPortalDashboardData } from "@/lib/portal/dashboard"

const AUDIT_ONLY = process.argv.includes("--audit-only")
const PORT = Number(process.env.TEST_PORT || "3198")
const BASE_URL = `http://127.0.0.1:${PORT}`

function assert(name: string, cond: boolean, detail?: string) {
  if (!cond) {
    throw new Error(`FAIL [${name}]${detail ? `: ${detail}` : ""}`)
  }
  console.log(`PASS [${name}]${detail ? ` (${detail})` : ""}`)
}

async function main() {
  let srv: ReturnType<typeof spawn> | null = null
  const createdSessionIds: string[] = []
  const createdUserIds: number[] = []
  let tempPkgId: number | null = null
  let tempRequestId: number | null = null

  try {
    // 1. Audit dashboard count & package/request consistency in database
    const orphanedRes = await pool.query<{
      id: string
      user_id: number
      customer_code: string | null
      incoming_package_id: string
      created_at: string
    }>(`
      SELECT p.id, p.user_id, p.customer_code, p.incoming_package_id, p.created_at
      FROM packages p
      WHERE p.status = 'requested_for'
        AND NOT EXISTS (
          SELECT 1 FROM shipment_requests sr
          WHERE sr.status IN ('pending', 'vetted')
            AND p.id = ANY(sr.package_ids)
        )
      ORDER BY p.created_at DESC
    `)
    console.log(
      `INFO [DB audit] orphaned 'requested_for' packages without pending/vetted request: ${orphanedRes.rows.length}`,
    )
    if (orphanedRes.rows.length > 0) {
      console.log(
        "INFO [DB audit] sample:",
        orphanedRes.rows.slice(0, 5).map((r) => `${r.id} (user=${r.user_id}, code=${r.customer_code})`),
      )
    }

    const driftRes = await pool.query<{ id: string; user_id: number; status: string }>(`
      SELECT sr.id, sr.user_id, sr.status
      FROM shipment_requests sr
      WHERE sr.status IN ('pending', 'vetted')
        AND EXISTS (
          SELECT 1 FROM packages p
          WHERE p.id = ANY(sr.package_ids)
            AND p.status <> 'requested_for'
        )
    `)
    assert(
      "Active pending/vetted requests have packages in requested_for status",
      driftRes.rows.length === 0,
      `${driftRes.rows.length} drifting requests`,
    )

    if (AUDIT_ONLY) return

    // 2. Verify dashboard vs request_mail invariants & transactional POST/DELETE checks against running server
    const whRes = await pool.query<{ id: number }>(`SELECT id FROM warehouses ORDER BY id ASC LIMIT 1`)
    assert("At least 1 warehouse exists for verification", whRes.rows.length > 0)
    const warehouseId = Number(whRes.rows[0].id)

    const suffix = crypto.randomBytes(4).toString("hex")
    const ownerInsert = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Test', 'Owner', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test_inv_owner_${suffix}@example.invalid`, `0001${suffix}`],
    )
    const otherInsert = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Test', 'Other', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test_inv_other_${suffix}@example.invalid`, `0002${suffix}`],
    )
    const ownerUserId = Number(ownerInsert.rows[0].id)
    const otherUserId = Number(otherInsert.rows[0].id)
    createdUserIds.push(ownerUserId, otherUserId)

    const ownerCode = `TEST-INV-A-${suffix}`
    const otherCode = `TEST-INV-B-${suffix}`
    await pool.query(
      `INSERT INTO customers (user_id, code) VALUES ($1, $2), ($3, $4)`,
      [ownerUserId, ownerCode, otherUserId, otherCode],
    )
    const owner = { user_id: ownerUserId, code: ownerCode, warehouse_id: warehouseId }
    const otherCustomer = { user_id: otherUserId, code: otherCode }

    const ownerToken = crypto.randomUUID()
    const otherToken = crypto.randomUUID()
    createdSessionIds.push(ownerToken, otherToken)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)

    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role) VALUES ($1, $2, $3, 'customer'), ($4, $5, $6, 'customer')`,
      [ownerToken, owner.user_id, expiresAt, otherToken, otherCustomer.user_id, expiresAt],
    )

    const tracking = `VERIFY-INV-${crypto.randomBytes(4).toString("hex")}`
    const pkgInsert = await pool.query<{ id: string }>(
      `
      INSERT INTO packages (
        incoming_package_id, package_name, user_id, customer_code, warehouse_id,
        weight, weight_unit, condition, status, received_at, stored_at, created_at, amount
      ) VALUES ($1, 'Verification Package', $2, $3, $4, 1.50, 'kg', 'good', 'stored', NOW(), NOW(), NOW(), 1)
      RETURNING id
      `,
      [tracking, owner.user_id, owner.code, owner.warehouse_id],
    )
    tempPkgId = Number(pkgInsert.rows[0].id)

    srv = spawn("npx", ["next", "start", "-p", String(PORT)], {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PORT: String(PORT) },
    })

    for (let i = 0; i < 40; i++) {
      try {
        const probe = await fetch(`${BASE_URL}/api/auth/me`, {
          headers: { Cookie: `session=${ownerToken}` },
        })
        if (probe.status === 200) break
      } catch {
        // wait for next start
      }
      await new Promise((r) => setTimeout(r, 300))
    }

    // Verify In warehouse count matches stored + requested_for packages returned to customer
    const dashboardBefore = await getPortalDashboardData(owner.user_id)
    const pkgListRes = await fetch(`${BASE_URL}/api/packages/user`, {
      headers: { Cookie: `session=${ownerToken}` },
    })
    const pkgListJson = await pkgListRes.json()
    assert("GET /api/packages/user returns 200", pkgListRes.status === 200)
    const availablePackages = (pkgListJson.data || []).filter((p: any) =>
      ["stored", "requested_for"].includes(p.status),
    )
    assert(
      "Dashboard In warehouse count matches stored + requested_for packages",
      dashboardBefore.counts.total_packages === availablePackages.length,
      `dashboard=${dashboardBefore.counts.total_packages}, list=${availablePackages.length}`,
    )

    // Verify cache-control header on /api/shipment-requests/user
    const reqListRes = await fetch(`${BASE_URL}/api/shipment-requests/user`, {
      headers: { Cookie: `session=${ownerToken}` },
    })
    assert(
      "GET /api/shipment-requests/user disables HTTP caching",
      (reqListRes.headers.get("cache-control") || "").includes("no-store"),
      reqListRes.headers.get("cache-control") || "",
    )

    // Cross-account request must fail with 403
    const crossAccountRes = await fetch(`${BASE_URL}/api/shipment-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `session=${otherToken}` },
      body: JSON.stringify({
        customer_code: otherCustomer.code,
        package_ids: [tempPkgId],
        channel: "air",
        payment_time: "pay_before_shipment",
        total_weight: 1.5,
        total_weight_unit: "kg",
        customer_note: "Should fail 403",
        packaging: "Easy Packaging Paper",
      }),
    })
    assert("Cross-account package request rejected with 403", crossAccountRes.status === 403)

    // Empty package selection must fail with 400
    const emptyPkgRes = await fetch(`${BASE_URL}/api/shipment-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `session=${ownerToken}` },
      body: JSON.stringify({
        customer_code: owner.code,
        package_ids: [],
        channel: "air",
        payment_time: "pay_before_shipment",
        total_weight: 0,
        total_weight_unit: "kg",
        customer_note: "Should fail 400",
        packaging: "Easy Packaging Paper",
      }),
    })
    assert("Empty package selection rejected with 400", emptyPkgRes.status === 400)

    // Valid shipment request succeeds cleanly
    const validReqRes = await fetch(`${BASE_URL}/api/shipment-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `session=${ownerToken}` },
      body: JSON.stringify({
        customer_code: owner.code,
        package_ids: [tempPkgId],
        channel: "express",
        payment_time: "pay_before_shipment",
        total_weight: 1.5,
        total_weight_unit: "kg",
        customer_note: "Test invariant request",
        packaging: "Easy Packaging Paper",
      }),
    })
    const validReqJson = await validReqRes.json()
    assert("Valid shipment request returns 200", validReqRes.status === 200 && validReqJson.success)
    tempRequestId = Number(validReqJson.data?.id)

    // Duplicate double-submit must fail with 409 Conflict instead of creating second request
    const dupReqRes = await fetch(`${BASE_URL}/api/shipment-requests`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `session=${ownerToken}` },
      body: JSON.stringify({
        customer_code: owner.code,
        package_ids: [tempPkgId],
        channel: "express",
        payment_time: "pay_before_shipment",
        total_weight: 1.5,
        total_weight_unit: "kg",
        customer_note: "Duplicate request should conflict",
        packaging: "Easy Packaging Paper",
      }),
    })
    assert("Duplicate shipment request blocked with 409 Conflict", dupReqRes.status === 409)

    // Cancelling request restores package back to stored
    const cancelRes = await fetch(`${BASE_URL}/api/shipment-requests/${tempRequestId}`, {
      method: "DELETE",
      headers: { Cookie: `session=${ownerToken}` },
    })
    assert("DELETE /api/shipment-requests/[id] returns 200", cancelRes.status === 200)
    tempRequestId = null

    const restoredRes = await pool.query<{ status: string }>(
      `SELECT status FROM packages WHERE id = $1`,
      [tempPkgId],
    )
    assert("Cancelled request restored package to stored", restoredRes.rows[0]?.status === "stored")

    console.log("ALL SHIPMENT REQUEST INVARIANTS PASSED")
  } finally {
    if (tempRequestId) {
      await pool.query(`DELETE FROM shipment_requests WHERE id = $1`, [tempRequestId]).catch(() => {})
    }
    if (tempPkgId) {
      await pool.query(`DELETE FROM packages WHERE id = $1`, [tempPkgId]).catch(() => {})
    }
    if (createdSessionIds.length > 0) {
      await pool.query(`DELETE FROM sessions WHERE id = ANY($1::uuid[])`, [createdSessionIds]).catch(() => {})
    }
    if (createdUserIds.length > 0) {
      await pool.query(`DELETE FROM customers WHERE user_id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
      await pool.query(`DELETE FROM users WHERE id = ANY($1::int[])`, [createdUserIds]).catch(() => {})
    }
    srv?.kill("SIGTERM")
    await pool.end()
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
