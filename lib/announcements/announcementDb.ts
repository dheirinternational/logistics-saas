import { pool } from "@/lib/db/db"

let ensurePromise: Promise<void> | null = null

export async function ensureAnnouncementColumns(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await pool.query(`
        ALTER TABLE announcements
          ADD COLUMN IF NOT EXISTS image_url TEXT,
          ADD COLUMN IF NOT EXISTS highlight_text TEXT,
          ADD COLUMN IF NOT EXISTS is_popup BOOLEAN NOT NULL DEFAULT true,
          ADD COLUMN IF NOT EXISTS badge_label TEXT NOT NULL DEFAULT 'Notice',
          ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      `)
    })().catch((err) => {
      ensurePromise = null
      throw err
    })
  }

  return ensurePromise
}
