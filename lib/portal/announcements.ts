import { ensureAnnouncementColumns } from "@/lib/announcements/announcementDb"
import { pool } from "@/lib/db/db"

export type PortalAnnouncement = {
  id: string
  title: string
  message: string
  imageUrl: string | null
  highlightText: string | null
  isPopup: boolean
  badgeLabel: string
  createdAt: string
  updatedAt: string
}

function mapRow(row: Record<string, any>): PortalAnnouncement {
  const createdAt = row.created_at
    ? new Date(row.created_at).toISOString()
    : new Date().toISOString()
  const updatedAt = row.updated_at
    ? new Date(row.updated_at).toISOString()
    : createdAt
  return {
    id: String(row.id),
    title: String(row.title ?? ""),
    message: String(row.message ?? ""),
    imageUrl: typeof row.image_url === "string" && row.image_url.trim() ? row.image_url.trim() : null,
    highlightText:
      typeof row.highlight_text === "string" && row.highlight_text.trim()
        ? row.highlight_text.trim()
        : null,
    isPopup: row.is_popup !== false,
    badgeLabel:
      typeof row.badge_label === "string" && row.badge_label.trim()
        ? row.badge_label.trim()
        : "Notice",
    createdAt,
    updatedAt,
  }
}

export async function getPortalAnnouncements(): Promise<PortalAnnouncement[]> {
  await ensureAnnouncementColumns()

  const res = await pool.query(`
    SELECT id, title, message, image_url, highlight_text, is_popup, badge_label, created_at, updated_at
    FROM announcements
    ORDER BY created_at DESC, id DESC
  `)

  return res.rows.map(mapRow)
}

export async function getPortalAnnouncementById(
  id: string,
): Promise<PortalAnnouncement | null> {
  await ensureAnnouncementColumns()

  const res = await pool.query(
    `
    SELECT id, title, message, image_url, highlight_text, is_popup, badge_label, created_at, updated_at
    FROM announcements
    WHERE id = $1
    LIMIT 1
  `,
    [id],
  )

  const row = res.rows[0]
  if (!row) return null

  return mapRow(row)
}
