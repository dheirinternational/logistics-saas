export const dynamic = "force-dynamic"
export const revalidate = 0

import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { hasStaffPermission, isAdminOrStaff } from "@/lib/rbac/permissions"
import { NextRequest, NextResponse } from "next/server"

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
}

let didEnsureColumn = false
async function ensureManualColumn() {
  if (didEnsureColumn) return
  await pool.query(
    `ALTER TABLE money_rates ADD COLUMN IF NOT EXISTS is_manual BOOLEAN NOT NULL DEFAULT FALSE`,
  )
  didEnsureColumn = true
}

async function fetchAndApplyLiveRates(): Promise<boolean> {
  const apiRes = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store" })
  if (!apiRes.ok) return false
  const data = await apiRes.json()
  const ngnRate = data?.rates?.NGN
  const cnyRate = data?.rates?.CNY

  if (typeof ngnRate !== "number" || !Number.isFinite(ngnRate) || ngnRate <= 0) {
    return false
  }

  const roundedNgn = Number(ngnRate.toFixed(2))
  const updateRes = await pool.query(
    `UPDATE money_rates SET currency_two = $1, is_manual = FALSE, created_at = NOW() WHERE name = 'dollar_to_naira'`,
    [roundedNgn],
  )
  if ((updateRes.rowCount ?? 0) === 0) {
    await pool.query(
      `INSERT INTO money_rates (name, currency_one, currency_two, is_manual, created_at)
       VALUES ('dollar_to_naira', 1, $1, FALSE, NOW())`,
      [roundedNgn],
    )
  }

  if (typeof cnyRate === "number" && Number.isFinite(cnyRate) && cnyRate > 0) {
    const rmbToNgn = Number((ngnRate / cnyRate).toFixed(2))
    await pool.query(
      `UPDATE money_rates SET currency_two = $1, created_at = NOW() WHERE name = 'rmb_to_naira' OR name = 'yen_to_naira'`,
      [rmbToNgn],
    )
  }

  return true
}

/**
 * Automatically sync exchange rate from free open API every 7 days unless manually overridden by admin.
 */
async function syncExchangeRatesIfNeeded() {
  try {
    await ensureManualColumn()
    const res = await pool.query(
      `SELECT currency_two, is_manual, created_at FROM money_rates WHERE name = 'dollar_to_naira' LIMIT 1`,
    )
    const rateRow = res.rows[0]
    if (rateRow?.is_manual) return

    const lastUpdate = rateRow?.created_at ? new Date(rateRow.created_at).getTime() : 0
    if (!rateRow || Date.now() - lastUpdate > SEVEN_DAYS_MS) {
      await fetchAndApplyLiveRates()
    }
  } catch (err) {
    console.error("Failed to auto-sync exchange rates:", err)
  }
}

export const GET = async () => {
  try {
    await ensureManualColumn()
    await syncExchangeRatesIfNeeded()

    const moneyRate = await pool.query(`
      SELECT * FROM money_rates ORDER BY id ASC
    `)

    return NextResponse.json(
      {
        success: true,
        message: "Money Rates Fetched",
        data: moneyRate.rows,
      },
      { headers: NO_STORE_HEADERS },
    )
  } catch (err: any) {
    console.error("GET /api/money-exchange-rate error:", err)
    return NextResponse.json(
      {
        success: false,
        message: "Internal server error",
      },
      { status: 500 },
    )
  }
}

export const POST = async (req: NextRequest) => {
  try {
    const session = await getSession()
    if (!session || !isAdminOrStaff(session) || !hasStaffPermission(session, "pricing:manage")) {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    }

    await ensureManualColumn()

    const body = await req.json().catch(() => ({}))
    const { rate, force_sync } = body

    if (force_sync) {
      const synced = await fetchAndApplyLiveRates()
      if (!synced) {
        return NextResponse.json(
          { success: false, message: "Could not fetch live exchange rate from provider" },
          { status: 502 },
        )
      }
    } else {
      const parsedRate = Number(rate)
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        return NextResponse.json(
          { success: false, message: "Enter a valid dollar exchange rate greater than 0" },
          { status: 400 },
        )
      }
      const roundedRate = Number(parsedRate.toFixed(2))
      const updateRes = await pool.query(
        `UPDATE money_rates SET currency_two = $1, is_manual = TRUE, created_at = NOW() WHERE name = 'dollar_to_naira'`,
        [roundedRate],
      )
      if ((updateRes.rowCount ?? 0) === 0) {
        await pool.query(
          `INSERT INTO money_rates (name, currency_one, currency_two, is_manual, created_at)
           VALUES ('dollar_to_naira', 1, $1, TRUE, NOW())`,
          [roundedRate],
        )
      }
    }

    const updated = await pool.query(`SELECT * FROM money_rates ORDER BY id ASC`)
    return NextResponse.json(
      { success: true, message: "Exchange rates updated", data: updated.rows },
      { headers: NO_STORE_HEADERS },
    )
  } catch (err: any) {
    console.error("POST /api/money-exchange-rate error:", err)
    return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 })
  }
}
