import { pool } from "@/lib/db/db"
import type { Pool, PoolClient } from "pg"

type QueryExecutor = Pool | PoolClient

let ensurePromise: Promise<void> | null = null

/**
 * Ensures `pricing_breakdown` JSONB columns exist on `shipments` and `shipment_requests`.
 */
export async function ensurePricingBreakdownColumns(
  executor?: QueryExecutor,
): Promise<void> {
  if (!executor && ensurePromise) {
    return ensurePromise
  }

  const run = async (db: QueryExecutor) => {
    const check = await db.query<{ count: number }>(
      `
      SELECT COUNT(*)::int AS count
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND column_name = 'pricing_breakdown'
        AND table_name IN ('shipments', 'shipment_requests')
      `,
    )
    if ((check.rows[0]?.count ?? 0) >= 2) {
      return
    }

    await db.query(
      `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS pricing_breakdown JSONB`,
    )
    await db.query(
      `ALTER TABLE shipment_requests ADD COLUMN IF NOT EXISTS pricing_breakdown JSONB`,
    )
  }

  if (executor) {
    await run(executor)
    return
  }

  ensurePromise = run(pool).catch((err) => {
    ensurePromise = null
    throw err
  })
  return ensurePromise
}
