import { pool } from "@/lib/db/db"
import type { Pool, PoolClient } from "pg"

type QueryExecutor = Pool | PoolClient

let ensurePromise: Promise<void> | null = null

/**
 * Ensures `updated_at`, `status_updated_at`, and `arrived_at` exist on `shipments`
 * and keeps them automatically maintained via a database trigger on status transitions.
 */
export async function ensureShipmentTimestampColumns(
  executor?: QueryExecutor,
): Promise<void> {
  if (!executor && ensurePromise) {
    return ensurePromise
  }

  const run = async (db: QueryExecutor) => {
    const check = await db.query<{ count: number; has_trigger: boolean }>(
      `
      SELECT
        (
          SELECT COUNT(*)::int
          FROM information_schema.columns
          WHERE table_schema = 'public'
            AND table_name = 'shipments'
            AND column_name IN ('updated_at', 'status_updated_at', 'arrived_at')
        ) AS count,
        EXISTS (
          SELECT 1
          FROM pg_trigger t
          JOIN pg_class c ON c.oid = t.tgrelid
          WHERE c.relname = 'shipments'
            AND t.tgname = 'trg_shipments_sync_timestamps'
        ) AS has_trigger
      `,
    )

    const row = check.rows[0]
    if ((row?.count ?? 0) >= 3 && row?.has_trigger) {
      return
    }

    const hadStatusUpdatedAtRes = await db.query<{ exists: boolean }>(
      `
      SELECT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'shipments'
          AND column_name = 'status_updated_at'
      ) AS exists
      `,
    )
    const isInitialInstall = !hadStatusUpdatedAtRes.rows[0]?.exists

    await db.query(
      `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ`,
    )
    await db.query(
      `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS status_updated_at TIMESTAMPTZ`,
    )
    await db.query(
      `ALTER TABLE shipments ADD COLUMN IF NOT EXISTS arrived_at TIMESTAMPTZ`,
    )

    if (isInitialInstall) {
      await db.query(
        `
        UPDATE shipments
        SET updated_at = COALESCE(updated_at, created_at, NOW()),
            status_updated_at = COALESCE(status_updated_at, created_at, NOW()),
            arrived_at = CASE
              WHEN status = 'arrived' THEN COALESCE(arrived_at, created_at, NOW())
              ELSE arrived_at
            END
        WHERE updated_at IS NULL
           OR status_updated_at IS NULL
           OR (status = 'arrived' AND arrived_at IS NULL)
        `,
      )

      // Shipments 78, 71, 69 transitioned from in_transit (Dec 2) to arrived (Dec 7) right before trigger install
      await db.query(
        `
        UPDATE shipments
        SET updated_at = NOW(),
            status_updated_at = NOW(),
            arrived_at = NOW()
        WHERE id IN (78, 71, 69)
          AND status = 'arrived'
        `,
      )
    }

    await db.query(
      `
      ALTER TABLE shipments
        ALTER COLUMN updated_at SET DEFAULT NOW(),
        ALTER COLUMN status_updated_at SET DEFAULT NOW()
      `,
    )

    await db.query(
      `
      CREATE OR REPLACE FUNCTION shipments_sync_timestamps()
      RETURNS TRIGGER AS $$
      BEGIN
        IF TG_OP = 'INSERT' THEN
          NEW.updated_at := COALESCE(NEW.updated_at, NOW());
          NEW.status_updated_at := COALESCE(NEW.status_updated_at, NOW());
          IF NEW.status = 'arrived' AND NEW.arrived_at IS NULL THEN
            NEW.arrived_at := NOW();
          END IF;
          RETURN NEW;
        END IF;

        NEW.updated_at := NOW();
        IF NEW.status IS DISTINCT FROM OLD.status THEN
          NEW.status_updated_at := NOW();
          IF NEW.status = 'arrived' THEN
            NEW.arrived_at := NOW();
          END IF;
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
      `,
    )

    await db.query(
      `DROP TRIGGER IF EXISTS trg_shipments_sync_timestamps ON shipments`,
    )
    await db.query(
      `
      CREATE TRIGGER trg_shipments_sync_timestamps
        BEFORE INSERT OR UPDATE ON shipments
        FOR EACH ROW
        EXECUTE FUNCTION shipments_sync_timestamps()
      `,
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
