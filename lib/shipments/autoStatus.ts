import { pool } from "@/lib/db/db"
import type { Pool, PoolClient } from "pg"
import { ensureShipmentTimestampColumns } from "./sortingDb"
import { computeAutomaticShipmentStatus } from "./statusRules"

export {
  ALL_SHIPMENT_STATUS_VALUES,
  MANUAL_TERMINAL_SHIPMENT_STATUSES,
  computeAutomaticShipmentStatus,
  getTodayLagosDateString,
  isPrepaidPaymentTime,
  normalizeDateString,
  normalizeShipmentStatusValue,
  pickEffectiveExpectedArrivalDate,
  pickEffectiveLoadingDate,
} from "./statusRules"
export type { AutoStatusInput } from "./statusRules"

type QueryExecutor = Pool | PoolClient

let ensureColumnPromise: Promise<void> | null = null

/**
 * Ensures `shipments.auto_status` exists, backfilling legacy manual shipments once on creation.
 */
export async function ensureShipmentAutoStatusColumn(
  executor?: QueryExecutor,
): Promise<void> {
  if (!executor && ensureColumnPromise) {
    return ensureColumnPromise
  }

  const run = async (db: QueryExecutor) => {
    const colRes = await db.query<{ exists: boolean }>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'shipments'
          AND column_name = 'auto_status'
      ) AS exists
      `,
    )
    if (colRes.rows[0]?.exists) {
      return
    }

    await db.query(
      `
      ALTER TABLE shipments
      ADD COLUMN IF NOT EXISTS auto_status BOOLEAN NOT NULL DEFAULT TRUE
      `,
    )

    await db.query(
      `
      UPDATE shipments
      SET auto_status = FALSE
      WHERE id < 130
        AND status IN ('shipped', 'in_transit', 'arrived', 'out_for_delivery', 'delivered')
      `,
    )
  }

  if (executor) {
    await run(executor)
    return
  }

  ensureColumnPromise = run(pool).catch((err) => {
    ensureColumnPromise = null
    throw err
  })
  return ensureColumnPromise
}

const SYNC_TTL_MS = 45_000
let lastSyncedAt = 0
let inFlightSync: Promise<number> | null = null

type SyncRow = {
  id: number
  status: string | null
  paid_for: boolean | null
  payment_time: string | null
  channel: string | null
  ld: string | null
  edd: string | null
  today_lagos: string
}

async function runAutoStatusSync(db: QueryExecutor): Promise<number> {
  await ensureShipmentAutoStatusColumn(db)
  await ensureShipmentTimestampColumns(db)

  const res = await db.query<SyncRow>(
    `
    SELECT
      id,
      status,
      paid_for,
      payment_time,
      channel,
      TO_CHAR(
        COALESCE(loading_date, LEAST(air_gz_loading_date, air_hk_loading_date, sea_loading_date)),
        'YYYY-MM-DD'
      ) AS ld,
      TO_CHAR(
        COALESCE(expected_arrival_date, GREATEST(air_gz_expected_arrival_date, air_hk_expected_arrival_date, sea_expected_arrival_date)),
        'YYYY-MM-DD'
      ) AS edd,
      TO_CHAR(NOW() AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS today_lagos
    FROM shipments
    WHERE auto_status = TRUE
      AND COALESCE(status, '') NOT IN ('out_for_delivery', 'delivered')
    `,
  )

  let updatedCount = 0
  for (const row of res.rows) {
    const nextStatus = computeAutomaticShipmentStatus({
      paidFor: Boolean(row.paid_for),
      paymentTime: row.payment_time,
      channel: row.channel,
      loadingDate: row.ld,
      expectedArrivalDate: row.edd,
      currentStatus: row.status,
      todayLagos: row.today_lagos,
    })

    const currentNormalized = String(row.status ?? "").trim()
    if (nextStatus !== currentNormalized) {
      const upd = await db.query(
        `
        UPDATE shipments
        SET status = $1
        WHERE id = $2
          AND auto_status = TRUE
          AND COALESCE(status, '') IS DISTINCT FROM $1
          AND COALESCE(status, '') NOT IN ('out_for_delivery', 'delivered')
        `,
        [nextStatus, row.id],
      )
      updatedCount += upd.rowCount ?? 0
    }
  }

  return updatedCount
}

/**
 * Advances eligible `auto_status = TRUE` shipments along payment and date milestones.
 * Throttled in-memory for 45 seconds unless `force: true` or a transaction `client` is passed.
 */
export async function syncAutomaticShipmentStatuses(options?: {
  force?: boolean
  client?: PoolClient
}): Promise<number> {
  if (options?.client) {
    return runAutoStatusSync(options.client)
  }

  const now = Date.now()
  if (!options?.force && now - lastSyncedAt < SYNC_TTL_MS && !inFlightSync) {
    return 0
  }

  if (inFlightSync) {
    return inFlightSync
  }

  inFlightSync = runAutoStatusSync(pool)
    .then((count) => {
      lastSyncedAt = Date.now()
      return count
    })
    .finally(() => {
      inFlightSync = null
    })

  return inFlightSync
}
