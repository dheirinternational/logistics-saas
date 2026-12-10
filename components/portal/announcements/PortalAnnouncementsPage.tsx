import { PortalPageBack } from "@/components/portal/PortalPageBack"
import type { PortalAnnouncement } from "@/lib/portal/announcements"
import { IconChevronRight, IconPhoto, IconSpeakerphone } from "@tabler/icons-react"
import Link from "next/link"

type PortalAnnouncementsPageProps = {
  announcements: PortalAnnouncement[]
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  })
}

function previewText(message: string, max = 140) {
  const trimmed = message.trim()
  if (trimmed.length <= max) return trimmed
  return `${trimmed.slice(0, max).trim()}…`
}

export function PortalAnnouncementsPage({
  announcements,
}: PortalAnnouncementsPageProps) {
  return (
    <div className="portal-account portal-announcements">
      <header className="portal-account__header">
        <PortalPageBack href="/customer" label="Home" />
        <h1 className="portal-account__title">Notice Board &amp; Announcements</h1>
        <p className="portal-account__subtitle">
          Latest shipping price rates, schedules, and warehouse updates from DHEIR.
        </p>
      </header>

      {announcements.length === 0 ? (
        <div className="portal-packages__empty portal-announcements__empty">
          <IconSpeakerphone size={32} stroke={1.25} className="portal-announcements__empty-icon" aria-hidden />
          <p>No announcements right now.</p>
          <p className="portal-announcements__empty-hint">
            Check back later for service updates and news.
          </p>
        </div>
      ) : (
        <ul className="portal-announcements__list">
          {announcements.map((item) => (
            <li key={item.id}>
              <Link
                href={`/customer/announcements/${item.id}`}
                className="portal-announcements__card"
              >
                <span className="portal-announcements__card-icon" aria-hidden>
                  <IconSpeakerphone size={20} stroke={1.5} />
                </span>
                <span className="portal-announcements__card-body">
                  <span className="portal-announcements__card-head">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: "999px",
                          fontSize: "10px",
                          fontWeight: 700,
                          backgroundColor: "#eff6ff",
                          color: "#1d4ed8",
                        }}
                      >
                        {item.badgeLabel || "Notice"}
                      </span>
                      <span className="portal-announcements__card-title">
                        {item.title}
                      </span>
                    </span>
                    <time
                      className="portal-announcements__card-date"
                      dateTime={item.createdAt}
                    >
                      {formatDate(item.createdAt)}
                    </time>
                  </span>
                  {item.message ? (
                    <span className="portal-announcements__card-preview">
                      {previewText(item.message)}
                    </span>
                  ) : null}
                  {item.highlightText ? (
                    <span
                      style={{
                        display: "inline-block",
                        marginTop: "6px",
                        padding: "4px 8px",
                        borderRadius: "6px",
                        backgroundColor: "#fef08a",
                        color: "#713f12",
                        fontSize: "12px",
                        fontWeight: 700,
                      }}
                    >
                      {item.highlightText}
                    </span>
                  ) : null}
                  {item.imageUrl ? (
                    <span
                      style={{
                        display: "block",
                        marginTop: "8px",
                      }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        style={{
                          width: "100%",
                          maxHeight: "180px",
                          objectFit: "contain",
                          borderRadius: "8px",
                          border: "1px solid #e2e8f0",
                          backgroundColor: "#ffffff",
                        }}
                      />
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          marginTop: "4px",
                          fontSize: "11px",
                          fontWeight: 600,
                          color: "#1d4ed8",
                        }}
                      >
                        <IconPhoto size={13} /> Open notice to view full size image
                      </span>
                    </span>
                  ) : null}
                </span>
                <IconChevronRight
                  size={18}
                  stroke={1.5}
                  className="portal-announcements__card-chevron"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
