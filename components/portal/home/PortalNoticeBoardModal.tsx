"use client"

import type { PortalAnnouncement } from "@/lib/portal/announcements"
import { IconSpeakerphone, IconX, IconZoomIn } from "@tabler/icons-react"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"

const SEEN_STORAGE_KEY = "dheir_notice_board_seen_v1"

function formatNoticeDate(iso: string) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function badgeStyle(label: string): { bg: string; color: string } {
  const norm = label.toLowerCase()
  if (norm.includes("important") || norm.includes("urgent")) {
    return { bg: "#dc2626", color: "#ffffff" }
  }
  if (norm.includes("price")) {
    return { bg: "#1a5fff", color: "#ffffff" }
  }
  return { bg: "#e11d48", color: "#ffffff" }
}

export function buildNoticeFingerprint(items: PortalAnnouncement[]): string {
  const newest = items[0]
  if (!newest) return ""
  return `${newest.id}:${newest.updatedAt || newest.createdAt}`
}

type PortalNoticeBoardModalProps = {
  announcements: PortalAnnouncement[]
  open: boolean
  onClose: () => void
  onAutoOpen?: () => void
}

export function PortalNoticeBoardModal({
  announcements,
  open,
  onClose,
  onAutoOpen,
}: PortalNoticeBoardModalProps) {
  const [zoomedImageUrl, setZoomedImageUrl] = useState<string | null>(null)

  const popupNotices = useMemo(
    () => announcements.filter((a) => a.isPopup !== false),
    [announcements]
  )

  const latestFingerprint = useMemo(
    () => buildNoticeFingerprint(popupNotices),
    [popupNotices]
  )

  useEffect(() => {
    if (!latestFingerprint || !onAutoOpen) return
    try {
      const seen = window.localStorage.getItem(SEEN_STORAGE_KEY)
      if (seen !== latestFingerprint) {
        onAutoOpen()
      }
    } catch {
      // ignore storage errors
    }
  }, [latestFingerprint, onAutoOpen])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (zoomedImageUrl) {
          setZoomedImageUrl(null)
        } else {
          handleDismiss()
        }
      }
    }
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, zoomedImageUrl, latestFingerprint])

  const handleDismiss = () => {
    if (latestFingerprint) {
      try {
        window.localStorage.setItem(SEEN_STORAGE_KEY, latestFingerprint)
      } catch {
        // ignore storage errors
      }
    }
    setZoomedImageUrl(null)
    onClose()
  }

  if (!open || popupNotices.length === 0) return null

  return (
    <>
      <div
        role="presentation"
        onClick={(e) => {
          if (e.target === e.currentTarget) handleDismiss()
        }}
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 70,
          backgroundColor: "rgba(15, 23, 42, 0.58)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "16px",
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="dheir-notice-board-title"
          style={{
            width: "100%",
            maxWidth: "680px",
            maxHeight: "86vh",
            backgroundColor: "#ffffff",
            borderRadius: "16px",
            boxShadow: "0 24px 60px rgba(15, 23, 42, 0.28)",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 18px",
              background: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 100%)",
              color: "#ffffff",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
              <span
                style={{
                  width: "32px",
                  height: "32px",
                  borderRadius: "10px",
                  backgroundColor: "rgba(255,255,255,0.16)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <IconSpeakerphone size={18} stroke={1.8} />
              </span>
              <div>
                <h2
                  id="dheir-notice-board-title"
                  style={{ margin: 0, fontSize: "16px", fontWeight: 700 }}
                >
                  Notice Board &amp; Price Rates
                </h2>
                <p style={{ margin: 0, fontSize: "11px", opacity: 0.85 }}>
                  Latest shipping rates, schedules, and warehouse updates from DHEIR
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close Notice Board"
              style={{
                width: "32px",
                height: "32px",
                borderRadius: "8px",
                border: "none",
                backgroundColor: "rgba(255,255,255,0.15)",
                color: "#ffffff",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
            >
              <IconX size={18} stroke={2} />
            </button>
          </div>

          {/* Scrollable notice feed */}
          <div
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "16px 18px",
              display: "flex",
              flexDirection: "column",
              gap: "18px",
              backgroundColor: "#f8fafc",
            }}
          >
            {popupNotices.map((notice) => {
              const badge = badgeStyle(notice.badgeLabel || "Notice")
              return (
                <article
                  key={notice.id}
                  style={{
                    backgroundColor: "#ffffff",
                    borderRadius: "12px",
                    border: "1px solid #e2e8f0",
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: "8px",
                    }}
                  >
                    <span
                      style={{
                        display: "inline-block",
                        padding: "3px 10px",
                        borderRadius: "999px",
                        fontSize: "11px",
                        fontWeight: 700,
                        backgroundColor: badge.bg,
                        color: badge.color,
                        letterSpacing: "0.02em",
                      }}
                    >
                      {notice.badgeLabel || "Notice"}
                    </span>
                    <time
                      dateTime={notice.createdAt}
                      style={{ fontSize: "12px", color: "#64748b", fontWeight: 500 }}
                    >
                      {formatNoticeDate(notice.createdAt)}
                    </time>
                  </div>

                  <h3
                    style={{
                      margin: 0,
                      fontSize: "15px",
                      fontWeight: 700,
                      color: "#0f172a",
                      lineHeight: 1.35,
                    }}
                  >
                    {notice.title}
                  </h3>

                  {notice.message.trim() ? (
                    <div
                      style={{
                        fontSize: "13px",
                        lineHeight: 1.6,
                        color: "#334155",
                        whiteSpace: "pre-line",
                      }}
                    >
                      {notice.message}
                    </div>
                  ) : null}

                  {notice.highlightText ? (
                    <div
                      style={{
                        padding: "9px 12px",
                        borderRadius: "8px",
                        backgroundColor: "#fef08a",
                        border: "1px solid #facc15",
                        color: "#713f12",
                        fontSize: "13px",
                        fontWeight: 700,
                        lineHeight: 1.45,
                      }}
                    >
                      {notice.highlightText}
                    </div>
                  ) : null}

                  {notice.imageUrl ? (
                    <div
                      style={{
                        position: "relative",
                        borderRadius: "10px",
                        overflow: "hidden",
                        border: "1px solid #e2e8f0",
                        backgroundColor: "#f8fafc",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setZoomedImageUrl(notice.imageUrl)}
                        style={{
                          display: "block",
                          width: "100%",
                          border: "none",
                          padding: 0,
                          background: "transparent",
                          cursor: "zoom-in",
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={notice.imageUrl}
                          alt={notice.title}
                          style={{
                            width: "100%",
                            maxHeight: "340px",
                            objectFit: "contain",
                            display: "block",
                            backgroundColor: "#ffffff",
                          }}
                        />
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            padding: "5px 10px",
                            fontSize: "11px",
                            fontWeight: 600,
                            color: "#1d4ed8",
                          }}
                        >
                          <IconZoomIn size={14} /> Tap image to zoom full screen
                        </span>
                      </button>
                    </div>
                  ) : null}

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      paddingTop: "6px",
                      borderTop: "1px solid #f1f5f9",
                      fontSize: "11px",
                      color: "#64748b",
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>D_HEIR International</span>
                    <Link
                      href={`/customer/announcements/${notice.id}`}
                      onClick={handleDismiss}
                      style={{ color: "#1d4ed8", fontWeight: 600, textDecoration: "none" }}
                    >
                      Open full notice
                    </Link>
                  </div>
                </article>
              )
            })}
          </div>

          {/* Footer */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 18px",
              borderTop: "1px solid #e2e8f0",
              backgroundColor: "#ffffff",
              gap: "10px",
            }}
          >
            <Link
              href="/customer/announcements"
              onClick={handleDismiss}
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#1d4ed8",
                textDecoration: "none",
              }}
            >
              View all announcements
            </Link>
            <button
              type="button"
              onClick={handleDismiss}
              style={{
                padding: "8px 18px",
                borderRadius: "10px",
                border: "none",
                backgroundColor: "#1a5fff",
                color: "#ffffff",
                fontSize: "13px",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Got it
            </button>
          </div>
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {zoomedImageUrl ? (
        <div
          role="presentation"
          onClick={() => setZoomedImageUrl(null)}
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
            onClick={() => setZoomedImageUrl(null)}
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
            src={zoomedImageUrl}
            alt="Zoomed notice chart"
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
    </>
  )
}
