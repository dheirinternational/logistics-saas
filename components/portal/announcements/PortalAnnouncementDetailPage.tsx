"use client"

import { PortalPageBack } from "@/components/portal/PortalPageBack"
import type { PortalAnnouncement } from "@/lib/portal/announcements"
import { IconSpeakerphone, IconX, IconZoomIn } from "@tabler/icons-react"
import Link from "next/link"
import { useState } from "react"

type PortalAnnouncementDetailPageProps = {
  announcement: PortalAnnouncement
}

export function PortalAnnouncementDetailPage({
  announcement,
}: PortalAnnouncementDetailPageProps) {
  const [zoomed, setZoomed] = useState(false)

  const published = new Date(announcement.createdAt).toLocaleDateString(
    undefined,
    {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric",
    },
  )

  return (
    <div className="portal-account portal-announcements">
      <header className="portal-account__header">
        <PortalPageBack href="/customer/announcements" label="Announcements" />
        <h1 className="portal-account__title">{announcement.title}</h1>
        <p className="portal-account__subtitle">
          <time dateTime={announcement.createdAt}>{published}</time>
        </p>
      </header>

      <article className="portal-account__card portal-announcements__article">
        <div className="portal-announcements__article-label">
          <IconSpeakerphone size={18} stroke={1.5} aria-hidden />
          <span>{announcement.badgeLabel || "Announcement"}</span>
        </div>

        <div className="portal-announcements__article-body">
          {announcement.message.trim() ? (
            announcement.message.split("\n").map((paragraph, i) => (
              <p key={i}>{paragraph}</p>
            ))
          ) : !announcement.imageUrl ? (
            <p className="portal-announcements__empty-hint">No message content.</p>
          ) : null}
        </div>

        {announcement.highlightText ? (
          <div
            style={{
              marginTop: "12px",
              padding: "10px 14px",
              borderRadius: "8px",
              backgroundColor: "#fef08a",
              border: "1px solid #facc15",
              color: "#713f12",
              fontSize: "13px",
              fontWeight: 700,
              lineHeight: 1.5,
            }}
          >
            {announcement.highlightText}
          </div>
        ) : null}

        {announcement.imageUrl ? (
          <div
            style={{
              marginTop: "14px",
              borderRadius: "10px",
              overflow: "hidden",
              border: "1px solid #e2e8f0",
              backgroundColor: "#f8fafc",
            }}
          >
            <button
              type="button"
              onClick={() => setZoomed(true)}
              style={{
                display: "block",
                width: "100%",
                padding: 0,
                border: "none",
                background: "transparent",
                cursor: "zoom-in",
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={announcement.imageUrl}
                alt={announcement.title}
                style={{
                  width: "100%",
                  maxHeight: "480px",
                  objectFit: "contain",
                  display: "block",
                  backgroundColor: "#ffffff",
                }}
              />
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "5px",
                  padding: "8px 12px",
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "#1d4ed8",
                }}
              >
                <IconZoomIn size={15} /> Tap image to zoom full screen
              </span>
            </button>
          </div>
        ) : null}
      </article>

      <p className="portal-announcements__footer-link">
        <Link href="/customer/announcements" className="portal-cart__link">
          View all announcements
        </Link>
      </p>

      {zoomed && announcement.imageUrl ? (
        <div
          role="presentation"
          onClick={() => setZoomed(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 85,
            backgroundColor: "rgba(2, 6, 23, 0.88)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            cursor: "zoom-out",
          }}
        >
          <button
            type="button"
            onClick={() => setZoomed(false)}
            aria-label="Close zoomed image"
            style={{
              position: "fixed",
              top: "16px",
              right: "16px",
              width: "40px",
              height: "40px",
              borderRadius: "999px",
              border: "none",
              backgroundColor: "rgba(255,255,255,0.2)",
              color: "#ffffff",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            <IconX size={22} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={announcement.imageUrl}
            alt={announcement.title}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: "96vw",
              maxHeight: "90vh",
              objectFit: "contain",
              borderRadius: "10px",
              backgroundColor: "#ffffff",
            }}
          />
        </div>
      ) : null}
    </div>
  )
}
