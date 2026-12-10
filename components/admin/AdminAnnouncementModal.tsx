"use client"

import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { toast } from "@/lib/ui/toast"
import { IconPhoto, IconTrash, IconUpload, IconX } from "@tabler/icons-react"
import { useEffect, useRef, useState } from "react"

export type AdminAnnouncement = {
  id: number
  title: string
  message: string
  image_url?: string | null
  highlight_text?: string | null
  is_popup?: boolean
  badge_label?: string | null
  created_at?: string
  updated_at?: string
}

const BADGE_OPTIONS = ["Notice", "Price Update", "Important"]

type AdminAnnouncementModalProps = {
  open: boolean
  mode: "create" | "edit"
  announcement?: AdminAnnouncement | null
  onClose: () => void
  onSaved: () => void
}

export function AdminAnnouncementModal({
  open,
  mode,
  announcement,
  onClose,
  onSaved,
}: AdminAnnouncementModalProps) {
  const [title, setTitle] = useState("")
  const [message, setMessage] = useState("")
  const [highlightText, setHighlightText] = useState("")
  const [badgeLabel, setBadgeLabel] = useState("Notice")
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [isPopup, setIsPopup] = useState(true)
  const [uploadingImage, setUploadingImage] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setSubmitting(false)
    setUploadingImage(false)
    if (mode === "edit" && announcement) {
      setTitle(announcement.title ?? "")
      setMessage(announcement.message ?? "")
      setHighlightText(announcement.highlight_text ?? "")
      setBadgeLabel(announcement.badge_label || "Notice")
      setImageUrl(announcement.image_url ?? null)
      setIsPopup(announcement.is_popup !== false)
    } else {
      setTitle("")
      setMessage("")
      setHighlightText("")
      setBadgeLabel("Price Update")
      setImageUrl(null)
      setIsPopup(true)
    }
  }, [open, mode, announcement])

  useEffect(() => {
    if (!open) return
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting && !uploadingImage) onClose()
    }
    document.addEventListener("keydown", onEscape)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onEscape)
      document.body.style.overflow = ""
    }
  }, [open, submitting, uploadingImage, onClose])

  if (!open) return null

  const hasContent = message.trim().length > 0 || Boolean(imageUrl)
  const canSubmit = title.trim().length > 0 && hasContent && !uploadingImage

  const handleImageUpload = async (file: File | null) => {
    if (!file) return
    setUploadingImage(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/announcements/upload", {
        method: "POST",
        credentials: "include",
        body: formData,
      })
      const result = await res.json()
      if (!res.ok || !result.imageUrl) {
        toast.error(result.message ?? "Could not upload image")
        return
      }
      setImageUrl(result.imageUrl)
      toast.success("Price sheet / notice image uploaded")
    } catch (err) {
      console.error(err)
      toast.error("Failed to upload notice image")
    } finally {
      setUploadingImage(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }

  const handleSubmit = async () => {
    if (!canSubmit) return
    setSubmitting(true)
    try {
      const payload = {
        ...(mode === "edit" ? { id: announcement?.id } : {}),
        title: title.trim(),
        message: message.trim(),
        highlight_text: highlightText.trim() || null,
        badge_label: badgeLabel,
        image_url: imageUrl,
        is_popup: isPopup,
      }

      const res = await fetch("/api/announcements", {
        method: mode === "create" ? "POST" : "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      const result = await res.json()
      if (!res.ok) {
        toast.error(result.message ?? "Something went wrong")
        return
      }

      toast.success(result.message ?? "Saved")
      onSaved()
      onClose()
    } catch (err) {
      console.error(err)
      toast.error("Something went wrong")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="dheir-dialog-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting && !uploadingImage) onClose()
      }}
    >
      <div
        className="dheir-dialog admin-announcement-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-announcement-modal-title"
        style={{ maxWidth: "560px", maxHeight: "90vh", overflowY: "auto" }}
      >
        <div className="dheir-dialog__head">
          <h2 id="admin-announcement-modal-title" className="dheir-dialog__title">
            {mode === "create" ? "Post Notice / Price Update" : "Edit Notice / Announcement"}
          </h2>
          <button
            type="button"
            className="dheir-dialog__close"
            onClick={onClose}
            disabled={submitting || uploadingImage}
            aria-label="Close"
          >
            <IconX size={20} stroke={1.5} />
          </button>
        </div>

        <div className="dheir-dialog__body admin-announcement-modal__body">
          <label className="portal-review-modal__field">
            <span className="portal-packages__field-label">Badge Category</span>
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              {BADGE_OPTIONS.map((opt) => {
                const active = badgeLabel === opt
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={submitting}
                    onClick={() => setBadgeLabel(opt)}
                    style={{
                      padding: "5px 12px",
                      borderRadius: "999px",
                      fontSize: "12px",
                      fontWeight: 600,
                      border: active ? "1.5px solid #1a5fff" : "1px solid #cbd5e1",
                      backgroundColor: active ? "#eff6ff" : "#ffffff",
                      color: active ? "#1d4ed8" : "#475569",
                      cursor: "pointer",
                    }}
                  >
                    {opt}
                  </button>
                )
              })}
            </div>
          </label>

          <label className="portal-review-modal__field">
            <span className="portal-packages__field-label">Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Air & Sea Shipping Price Rate Update"
              disabled={submitting}
              className="dheir-input"
            />
          </label>

          <label className="portal-review-modal__field">
            <span className="portal-packages__field-label">Message</span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write numbered updates, new dollar rate, or warehouse instructions…"
              rows={4}
              disabled={submitting}
              className="portal-packages__textarea"
            />
          </label>

          <label className="portal-review-modal__field">
            <span className="portal-packages__field-label">
              Highlighted Callout Line (optional)
            </span>
            <input
              value={highlightText}
              onChange={(e) => setHighlightText(e.target.value)}
              placeholder="e.g. New dollar rate: ₦1,500 | Customer Care: 080..."
              disabled={submitting}
              className="dheir-input"
            />
          </label>

          <div className="portal-review-modal__field">
            <span className="portal-packages__field-label">
              Price Sheet / Notice Image (optional)
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={submitting || uploadingImage}
              style={{ display: "none" }}
              onChange={(e) => void handleImageUpload(e.target.files?.[0] ?? null)}
            />
            {imageUrl ? (
              <div
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: "10px",
                  padding: "10px",
                  backgroundColor: "#f8fafc",
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imageUrl}
                  alt="Notice attachment preview"
                  style={{
                    width: "100%",
                    maxHeight: "220px",
                    objectFit: "contain",
                    borderRadius: "6px",
                    backgroundColor: "#ffffff",
                  }}
                />
                <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    disabled={submitting || uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "6px 10px",
                      borderRadius: "6px",
                      fontSize: "12px",
                      fontWeight: 600,
                      border: "1px solid #cbd5e1",
                      backgroundColor: "#ffffff",
                      cursor: "pointer",
                    }}
                  >
                    <IconPhoto size={14} /> Replace image
                  </button>
                  <button
                    type="button"
                    disabled={submitting || uploadingImage}
                    onClick={() => setImageUrl(null)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "4px",
                      padding: "6px 10px",
                      borderRadius: "6px",
                      fontSize: "12px",
                      fontWeight: 600,
                      border: "1px solid #fecaca",
                      backgroundColor: "#fef2f2",
                      color: "#b91c1c",
                      cursor: "pointer",
                    }}
                  >
                    <IconTrash size={14} /> Remove
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={submitting || uploadingImage}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                  width: "100%",
                  padding: "16px 12px",
                  borderRadius: "10px",
                  border: "1.5px dashed #94a3b8",
                  backgroundColor: "#f8fafc",
                  color: "#334155",
                  fontSize: "13px",
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                {uploadingImage ? (
                  <>
                    <DHEIRLoader size="sm" /> Uploading price sheet image…
                  </>
                ) : (
                  <>
                    <IconUpload size={16} /> Upload Price Rate Chart or Notice Image (JPG, PNG, WebP)
                  </>
                )}
              </button>
            )}
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "13px",
              color: "#334155",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={isPopup}
              onChange={(e) => setIsPopup(e.target.checked)}
              disabled={submitting}
            />
            <span>Show automatically in customer Notice Board popup</span>
          </label>
        </div>

        <div className="dheir-dialog__actions">
          <button
            type="button"
            className="dheir-dialog__btn-secondary"
            onClick={onClose}
            disabled={submitting || uploadingImage}
          >
            Cancel
          </button>
          <button
            type="button"
            className="dheir-dialog__btn-primary"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit || submitting}
          >
            {submitting ? <DHEIRLoader size="sm" variant="white" /> : "Publish Notice"}
          </button>
        </div>
      </div>
    </div>
  )
}
