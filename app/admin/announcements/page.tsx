"use client"

import { AdminAnnouncementModal, type AdminAnnouncement } from "@/components/admin/AdminAnnouncementModal"
import { DHEIRConfirmDialog } from "@/components/ui/DHEIRConfirmDialog"
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { toast } from "@/lib/ui/toast"
import { IconPhoto, IconPlus, IconSpeakerphone } from "@tabler/icons-react"
import Link from "next/link"
import { useEffect, useState } from "react"

export default function AdminAnnouncementsPage() {
  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState<"create" | "edit">("create")
  const [selected, setSelected] = useState<AdminAnnouncement | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<AdminAnnouncement | null>(null)
  const [deleting, setDeleting] = useState(false)

  const fetchAnnouncements = async () => {
    try {
      const res = await fetch("/api/announcements", { credentials: "include", cache: "no-store" })
      const result = await res.json()
      if (res.ok && Array.isArray(result.data)) {
        setAnnouncements(result.data)
      }
    } catch (err) {
      console.error(err)
      toast.error("Failed to load announcements")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void fetchAnnouncements()
  }, [])

  const handleDelete = async (id: number) => {
    setDeleting(true)
    try {
      const res = await fetch("/api/announcements", {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      })
      const result = await res.json()
      if (!res.ok) {
        toast.error(result.message ?? "Could not delete notice")
        return
      }
      toast.success("Announcement deleted")
      await fetchAnnouncements()
    } catch (err) {
      console.error(err)
      toast.error("Could not delete notice")
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="portal-account" style={{ maxWidth: "960px", margin: "0 auto", padding: "20px 16px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px", marginBottom: "20px" }}>
        <div>
          <Link href="/admin" style={{ fontSize: "13px", color: "#1d4ed8", textDecoration: "none", fontWeight: 600 }}>
            Back to Admin Dashboard
          </Link>
          <h1 style={{ margin: "6px 0 4px", fontSize: "22px", fontWeight: 700, color: "#0f172a" }}>
            Notice Board &amp; Price Rate Announcements
          </h1>
          <p style={{ margin: 0, fontSize: "13px", color: "#64748b" }}>
            Post shipping price sheets, dollar rate updates, and urgent customer notices.
          </p>
        </div>
        <button
          type="button"
          className="dheir-btn-primary"
          onClick={() => {
            setSelected(null)
            setModalMode("create")
            setModalOpen(true)
          }}
          style={{ display: "inline-flex", alignItems: "center", gap: "6px", padding: "10px 16px" }}
        >
          <IconPlus size={16} /> Post Notice
        </button>
      </div>

      {loading ? (
        <div style={{ display: "flex", justifyContent: "center", padding: "48px 0" }}>
          <DHEIRLoader size={12} />
        </div>
      ) : announcements.length === 0 ? (
        <div className="portal-home__panel" style={{ textAlign: "center", padding: "40px 20px" }}>
          <IconSpeakerphone size={32} stroke={1.4} style={{ margin: "0 auto 10px", color: "#94a3b8" }} />
          <p style={{ margin: 0, fontWeight: 600, color: "#0f172a" }}>No notices posted yet</p>
          <p style={{ margin: "4px 0 0", fontSize: "13px", color: "#64748b" }}>
            Create your first price rate notice or announcement to show on the customer Notice Board.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          {announcements.map((a) => (
            <article
              key={a.id}
              className="portal-home__panel"
              style={{ display: "flex", flexDirection: "column", gap: "10px", padding: "16px" }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "10px", flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <span
                    style={{
                      padding: "2px 9px",
                      borderRadius: "999px",
                      fontSize: "11px",
                      fontWeight: 700,
                      backgroundColor: "#eff6ff",
                      color: "#1d4ed8",
                    }}
                  >
                    {a.badge_label || "Notice"}
                  </span>
                  {a.is_popup !== false ? (
                    <span
                      style={{
                        padding: "2px 8px",
                        borderRadius: "999px",
                        fontSize: "11px",
                        fontWeight: 600,
                        backgroundColor: "#ecfdf5",
                        color: "#047857",
                      }}
                    >
                      Popup Active
                    </span>
                  ) : null}
                  {a.image_url ? (
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "4px",
                        padding: "2px 8px",
                        borderRadius: "999px",
                        fontSize: "11px",
                        fontWeight: 600,
                        backgroundColor: "#fef3c7",
                        color: "#92400e",
                      }}
                    >
                      <IconPhoto size={12} /> Image attached
                    </span>
                  ) : null}
                </div>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="portal-home__btn portal-home__btn--secondary"
                    onClick={() => {
                      setSelected(a)
                      setModalMode("edit")
                      setModalOpen(true)
                    }}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="admin-dashboard__delete"
                    onClick={() => setDeleteTarget(a)}
                    disabled={deleting}
                  >
                    Delete
                  </button>
                </div>
              </div>

              <h2 style={{ margin: 0, fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                {a.title}
              </h2>

              {a.message ? (
                <p style={{ margin: 0, fontSize: "13px", color: "#334155", whiteSpace: "pre-line", lineHeight: 1.55 }}>
                  {a.message}
                </p>
              ) : null}

              {a.highlight_text ? (
                <div
                  style={{
                    padding: "8px 12px",
                    borderRadius: "8px",
                    backgroundColor: "#fef08a",
                    color: "#713f12",
                    fontSize: "13px",
                    fontWeight: 700,
                  }}
                >
                  {a.highlight_text}
                </div>
              ) : null}

              {a.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={a.image_url}
                  alt={a.title}
                  style={{
                    width: "100%",
                    maxHeight: "260px",
                    objectFit: "contain",
                    borderRadius: "8px",
                    border: "1px solid #e2e8f0",
                    backgroundColor: "#ffffff",
                  }}
                />
              ) : null}
            </article>
          ))}
        </div>
      )}

      <AdminAnnouncementModal
        open={modalOpen}
        mode={modalMode}
        announcement={selected}
        onClose={() => setModalOpen(false)}
        onSaved={() => void fetchAnnouncements()}
      />

      <DHEIRConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null)
        }}
        onConfirm={async () => {
          if (!deleteTarget) return
          await handleDelete(deleteTarget.id)
          setDeleteTarget(null)
        }}
        title="Delete announcement?"
        description={
          deleteTarget ? (
            <p className="dheir-dialog__text">
              Remove <strong>{deleteTarget.title}</strong> from the customer Notice Board?
            </p>
          ) : null
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        variant="danger"
        loading={deleting}
      />
    </div>
  )
}
