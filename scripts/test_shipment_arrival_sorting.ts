import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import crypto from "node:crypto"
import { pool } from "../lib/db/db"
import { ensureShipmentTimestampColumns } from "../lib/shipments/sortingDb"
import {
  getShipmentDisplayUpdatedAt,
  sortShipmentsByRecentUpdate,
} from "../lib/shipments/sortingRules"

function testPureSortingRules() {
  const olderCreatedJustArrived = {
    id: 78,
    status: "arrived",
    created_at: "2026-08-21T11:59:25.719Z",
    updated_at: "2026-12-07T14:00:00.000Z",
    status_updated_at: "2026-12-07T14:00:00.000Z",
    arrived_at: "2026-12-07T14:00:00.000Z",
  }
  const newerCreatedOldArrived = {
    id: 99,
    status: "arrived",
    created_at: "2026-10-10T04:03:35.254Z",
    updated_at: "2026-10-10T04:03:35.254Z",
    status_updated_at: "2026-10-10T04:03:35.254Z",
    arrived_at: "2026-10-10T04:03:35.254Z",
  }
  const noteEditedOldArrived = {
    id: 94,
    status: "arrived",
    created_at: "2026-09-16T05:26:52.011Z",
    updated_at: "2026-12-07T15:00:00.000Z",
    status_updated_at: "2026-09-28T10:00:00.000Z",
    arrived_at: "2026-09-28T10:00:00.000Z",
  }

  const sortedAll = sortShipmentsByRecentUpdate(
    [newerCreatedOldArrived, noteEditedOldArrived, olderCreatedJustArrived],
    "",
  )
  assert.equal(sortedAll[0].id, 78, "Most recently status-updated shipment is first")
  assert.equal(sortedAll[1].id, 99)
  assert.equal(sortedAll[2].id, 94)

  const sortedArrived = sortShipmentsByRecentUpdate(
    [newerCreatedOldArrived, noteEditedOldArrived, olderCreatedJustArrived],
    "arrived",
  )
  assert.equal(
    sortedArrived[0].id,
    78,
    "Just-arrived shipment ranks above old arrived shipments even when note-edited",
  )
  assert.equal(
    getShipmentDisplayUpdatedAt(olderCreatedJustArrived),
    "2026-12-07T14:00:00.000Z",
  )

  console.log("[PASS] Pure arrival sorting rules verified")
}

async function testDbTriggerAndHttpSorting() {
  await ensureShipmentTimestampColumns()

  const topArrived = await pool.query<{ id: string; tracking_number: string }>(
    `
    SELECT id, tracking_number
    FROM shipments
    WHERE status = 'arrived'
    ORDER BY COALESCE(status_updated_at, updated_at, created_at) DESC, id DESC
    LIMIT 3
    `,
  )
  const topIds = topArrived.rows.map((r) => Number(r.id))
  for (const expectedId of [78, 71, 69]) {
    assert.ok(
      topIds.includes(expectedId),
      `Recently arrived shipment ${expectedId} should rank in top 3 arrived rows (got ${topIds.join(", ")})`,
    )
  }
  console.log("[PASS] Backfilled arrived shipments (78, 71, 69) sit at top:", topIds)

  const PORT = Number(process.env.TEST_SORT_PORT || "3196")
  const BASE_URL = `http://127.0.0.1:${PORT}`
  const suffix = crypto.randomBytes(4).toString("hex")

  const createdUserIds: number[] = []
  const createdSessionTokens: string[] = []
  const createdShipmentIds: number[] = []
  let srv: ReturnType<typeof spawn> | null = null

  try {
    const adminInsert = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Sort', 'Admin', $1, 'x', 'x', $2, NOW(), 'admin', true)
       RETURNING id`,
      [`test_sort_admin_${suffix}@example.invalid`, `0031${suffix}`],
    )
    const custInsert = await pool.query<{ id: number }>(
      `INSERT INTO users (first_name, last_name, email, password, salt, phone, created_at, role, email_verified)
       VALUES ('Sort', 'Cust', $1, 'x', 'x', $2, NOW(), 'customer', true)
       RETURNING id`,
      [`test_sort_cust_${suffix}@example.invalid`, `0032${suffix}`],
    )
    const adminId = Number(adminInsert.rows[0].id)
    const custId = Number(custInsert.rows[0].id)
    createdUserIds.push(adminId, custId)

    const custCode = `TEST-SRT-${suffix}`
    await pool.query(`INSERT INTO customers (user_id, code) VALUES ($1, $2)`, [
      custId,
      custCode,
    ])

    const adminToken = crypto.randomUUID()
    const custToken = crypto.randomUUID()
    createdSessionTokens.push(adminToken, custToken)
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000)
    await pool.query(
      `INSERT INTO sessions (id, user_id, expires_at, user_role)
       VALUES ($1, $2, $3, 'admin'), ($4, $5, $3, 'customer')`,
      [adminToken, adminId, expiresAt, custToken, custId],
    )

    // Create two in_transit shipments: older (lower id/created_at) and newer (higher id/created_at)
    const olderRes = await pool.query<{ id: number }>(
      `
      INSERT INTO shipments (
        tracking_number, customer_code, origin_warehouse_id, destination_warehouse_id,
        channel, total_cost, user_id, payment_time, paid_for, status,
        auto_status, total_weight, total_weight_unit, created_at
      ) VALUES ($1,$2,8,10,'sea',5000,$3,'after',false,'in_transit',false,1,'cbm', NOW() - INTERVAL '30 days')
      RETURNING id
      `,
      [`TEST-SRT-OLD-${suffix}`, custCode, custId],
    )
    const newerRes = await pool.query<{ id: number }>(
      `
      INSERT INTO shipments (
        tracking_number, customer_code, origin_warehouse_id, destination_warehouse_id,
        channel, total_cost, user_id, payment_time, paid_for, status,
        auto_status, total_weight, total_weight_unit, created_at
      ) VALUES ($1,$2,8,10,'sea',5000,$3,'after',false,'in_transit',false,1,'cbm', NOW() - INTERVAL '5 days')
      RETURNING id
      `,
      [`TEST-SRT-NEW-${suffix}`, custCode, custId],
    )
    const olderId = Number(olderRes.rows[0].id)
    const newerId = Number(newerRes.rows[0].id)
    createdShipmentIds.push(olderId, newerId)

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

    // 1. Mark newerId as arrived first
    const r1 = await fetch(`${BASE_URL}/api/shipments/${newerId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: `session=${adminToken}` },
      body: JSON.stringify({ status: "arrived" }),
    })
    assert.equal(r1.status, 200)

    await new Promise((r) => setTimeout(r, 60))

    // 2. Mark olderId (created 30 days ago!) as arrived AFTER newerId
    const r2 = await fetch(`${BASE_URL}/api/shipments/${olderId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: `session=${adminToken}` },
      body: JSON.stringify({ status: "arrived" }),
    })
    assert.equal(r2.status, 200)

    await new Promise((r) => setTimeout(r, 60))

    // 3. Edit ONLY admin_reply on newerId without changing status -> status_updated_at & arrived_at must NOT jump ahead of olderId
    const r3 = await fetch(`${BASE_URL}/api/shipments/${newerId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Cookie: `session=${adminToken}` },
      body: JSON.stringify({ admin_reply: "Note edit without status change" }),
    })
    assert.equal(r3.status, 200)

    // Verify GET /api/shipments returns olderId BEFORE newerId
    const adminListRes = await fetch(`${BASE_URL}/api/shipments`, {
      headers: { Cookie: `session=${adminToken}` },
    })
    const adminListJson = await adminListRes.json()
    assert.equal(adminListRes.status, 200)
    const adminIds = (adminListJson.data || []).map((s: any) => Number(s.id))
    const olderAdminIdx = adminIds.indexOf(olderId)
    const newerAdminIdx = adminIds.indexOf(newerId)
    assert.ok(olderAdminIdx >= 0 && newerAdminIdx >= 0)
    assert.ok(
      olderAdminIdx < newerAdminIdx,
      `Admin list must place just-arrived olderId (${olderId} at idx ${olderAdminIdx}) before newerId (${newerId} at idx ${newerAdminIdx})`,
    )

    // Verify GET /api/shipments/user returns olderId BEFORE newerId
    const custListRes = await fetch(`${BASE_URL}/api/shipments/user`, {
      headers: { Cookie: `session=${custToken}` },
    })
    const custListJson = await custListRes.json()
    assert.equal(custListRes.status, 200)
    const custIds = (custListJson.data || []).map((s: any) => Number(s.id))
    assert.equal(custIds[0], olderId, "Customer endpoint returns just-arrived shipment first")
    assert.equal(custIds[1], newerId)

    console.log("[PASS] HTTP trigger & arrival-order sorting verified end to end")
  } finally {
    if (srv) srv.kill("SIGTERM")
    if (createdShipmentIds.length > 0) {
      await pool.query(`DELETE FROM shipments WHERE id = ANY($1::bigint[])`, [
        createdShipmentIds,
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
  testPureSortingRules()
  await testDbTriggerAndHttpSorting()
  await pool.end()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
