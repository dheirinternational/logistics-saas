"use client"

import { toast } from "@/lib/ui/toast"
import { IconBrandWhatsapp, IconCopy, IconDownload, IconPhoto, IconTrash } from "@tabler/icons-react"
import { useCallback, useEffect, useRef, useState } from "react"

type FlyerTemplate = "partner" | "badge" | "business"

type LoyaltyFlyerGeneratorProps = {
  initialName: string
  tierLabel: string
  memberCode: string
  referralLink: string
  baseBonusNgn: number
}

const TEMPLATE_OPTIONS: { id: FlyerTemplate; label: string; headline: string }[] = [
  { id: "partner", label: "Referral Partner", headline: "SHIP WITH DHEIR" },
  { id: "badge", label: "Loyalty Badge", headline: "VERIFIED SHIPPER" },
  { id: "business", label: "Business Owner", headline: "IMPORT SMART" },
]

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

export function LoyaltyFlyerGenerator({
  initialName,
  tierLabel,
  memberCode,
  referralLink,
  baseBonusNgn,
}: LoyaltyFlyerGeneratorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [template, setTemplate] = useState<FlyerTemplate>("partner")
  const [displayName, setDisplayName] = useState(initialName || "DHEIR Customer")
  const [businessName, setBusinessName] = useState("")
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [photoImg, setPhotoImg] = useState<HTMLImageElement | null>(null)

  useEffect(() => {
    if (!photoUrl) return
    const img = new Image()
    img.onload = () => setPhotoImg(img)
    img.src = photoUrl
  }, [photoUrl])

  const drawFlyer = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const W = 1080
    const H = 1350
    canvas.width = W
    canvas.height = H

    // Background gradient per template (DHEIR brand palette)
    const grad = ctx.createLinearGradient(0, 0, W, H)
    if (template === "badge") {
      grad.addColorStop(0, "#0f172a")
      grad.addColorStop(0.55, "#1e3a8a")
      grad.addColorStop(1, "#0f172a")
    } else if (template === "business") {
      grad.addColorStop(0, "#0b1120")
      grad.addColorStop(1, "#1e293b")
    } else {
      grad.addColorStop(0, "#1a5fff")
      grad.addColorStop(0.55, "#0f2f8f")
      grad.addColorStop(1, "#0f172a")
    }
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, W, H)

    // Subtle accent shapes
    ctx.fillStyle = "rgba(255,255,255,0.06)"
    ctx.beginPath()
    ctx.arc(960, 120, 260, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(100, 1240, 220, 0, Math.PI * 2)
    ctx.fill()

    // Outer white card
    ctx.fillStyle = "#ffffff"
    roundRect(ctx, 72, 110, W - 144, H - 220, 40)
    ctx.fill()

    // Top brand header strip
    const tplMeta = TEMPLATE_OPTIONS.find((t) => t.id === template) ?? TEMPLATE_OPTIONS[0]
    ctx.fillStyle = template === "business" ? "#0f172a" : "#1a5fff"
    roundRect(ctx, 72, 110, W - 144, 150, 40)
    ctx.fill()
    ctx.fillRect(72, 190, W - 144, 70)

    ctx.fillStyle = "#ffffff"
    ctx.textAlign = "center"
    ctx.font = "800 38px sans-serif"
    ctx.fillText("DHEIR INTERNATIONAL", W / 2, 178)
    ctx.font = "600 24px sans-serif"
    ctx.fillStyle = "rgba(255,255,255,0.88)"
    ctx.fillText("CHINA TO NIGERIA · AIR, SEA & EXPRESS", W / 2, 222)

    // Headline pill
    ctx.fillStyle = "#fef08a"
    roundRect(ctx, W / 2 - 230, 305, 460, 62, 31)
    ctx.fill()
    ctx.fillStyle = "#713f12"
    ctx.font = "800 28px sans-serif"
    ctx.fillText(tplMeta.headline, W / 2, 346)

    // Avatar / Photo circle or initials
    const cx = W / 2
    const cy = 540
    const cr = 138
    ctx.save()
    ctx.beginPath()
    ctx.arc(cx, cy, cr, 0, Math.PI * 2)
    ctx.closePath()
    ctx.clip()
    if (photoImg) {
      const ratio = Math.max((cr * 2) / photoImg.width, (cr * 2) / photoImg.height)
      const dw = photoImg.width * ratio
      const dh = photoImg.height * ratio
      ctx.drawImage(photoImg, cx - dw / 2, cy - dh / 2, dw, dh)
    } else {
      ctx.fillStyle = "#eff6ff"
      ctx.fillRect(cx - cr, cy - cr, cr * 2, cr * 2)
      const initials = (displayName || "DI")
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase() || "")
        .join("")
      ctx.fillStyle = "#1d4ed8"
      ctx.font = "800 96px sans-serif"
      ctx.fillText(initials || "DI", cx, cy + 32)
    }
    ctx.restore()

    ctx.strokeStyle = "#1a5fff"
    ctx.lineWidth = 8
    ctx.beginPath()
    ctx.arc(cx, cy, cr + 4, 0, Math.PI * 2)
    ctx.stroke()

    // Display name & business name
    ctx.fillStyle = "#0f172a"
    ctx.font = "800 54px sans-serif"
    ctx.fillText((displayName || "DHEIR Customer").slice(0, 26), W / 2, 760)

    if (businessName.trim()) {
      ctx.fillStyle = "#475569"
      ctx.font = "600 32px sans-serif"
      ctx.fillText(businessName.trim().slice(0, 34), W / 2, 814)
    }

    // Tier badge
    const badgeY = businessName.trim() ? 855 : 815
    ctx.fillStyle = "#eff6ff"
    roundRect(ctx, W / 2 - 200, badgeY, 400, 62, 31)
    ctx.fill()
    ctx.strokeStyle = "#bfdbfe"
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = "#1d4ed8"
    ctx.font = "700 28px sans-serif"
    ctx.fillText(tierLabel.toUpperCase(), W / 2, badgeY + 41)

    // Value prop callout
    const propY = badgeY + 115
    ctx.fillStyle = "#334155"
    ctx.font = "600 30px sans-serif"
    ctx.fillText("Ship smoothly from China to Nigeria with me!", W / 2, propY)
    ctx.fillStyle = "#0f172a"
    ctx.font = "700 26px sans-serif"
    ctx.fillText(
      `Earn ₦${baseBonusNgn.toLocaleString("en-NG")} per referral · Bonus tiers up to ₦200,000`,
      W / 2,
      propY + 46,
    )

    // Referral code box
    const boxY = 1090
    ctx.fillStyle = "#f8fafc"
    roundRect(ctx, 136, boxY, W - 272, 118, 22)
    ctx.fill()
    ctx.strokeStyle = "#cbd5e1"
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.fillStyle = "#64748b"
    ctx.font = "700 22px sans-serif"
    ctx.fillText("SIGN UP WITH MY REFERRAL CODE", W / 2, boxY + 42)
    ctx.fillStyle = "#1d4ed8"
    ctx.font = "800 40px monospace"
    ctx.fillText(memberCode || "DHEIR", W / 2, boxY + 92)

    // Footer domain
    ctx.fillStyle = "rgba(255,255,255,0.9)"
    ctx.font = "600 26px sans-serif"
    ctx.fillText("www.dheirinternational.com", W / 2, H - 56)
  }, [template, displayName, businessName, tierLabel, memberCode, baseBonusNgn, photoImg])

  useEffect(() => {
    drawFlyer()
  }, [drawFlyer])

  const handlePhotoUpload = (file: File | null) => {
    if (!file) return
    if (photoUrl) URL.revokeObjectURL(photoUrl)
    setPhotoUrl(URL.createObjectURL(file))
  }

  const handleDownload = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const link = document.createElement("a")
    link.download = `dheir-flyer-${memberCode || "loyalty"}.png`
    link.href = canvas.toDataURL("image/png")
    link.click()
    toast.success("Flyer downloaded")
  }

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(referralLink)
      toast.success("Referral link copied")
    } catch {
      toast.error("Could not copy link")
    }
  }

  const whatsappText = encodeURIComponent(
    `Ship from China to Nigeria with DHEIR International using my referral link: ${referralLink} (Code: ${memberCode})`,
  )

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: "20px", alignItems: "start" }}>
      {/* Preview */}
      <div style={{ display: "flex", flexDirection: "column", gap: "12px", alignItems: "center" }}>
        <canvas
          ref={canvasRef}
          style={{
            width: "100%",
            maxWidth: "340px",
            height: "auto",
            borderRadius: "14px",
            border: "1px solid var(--color-dheir-border, #e2e8f0)",
            boxShadow: "0 12px 30px rgba(15, 23, 42, 0.08)",
          }}
        />
        <button
          type="button"
          onClick={handleDownload}
          className="dheir-btn-primary"
          style={{ width: "100%", maxWidth: "340px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px" }}
        >
          <IconDownload size={18} stroke={1.8} />
          Download flyer (PNG)
        </button>
      </div>

      {/* Controls */}
      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        <div>
          <p className="portal-packages__field-label" style={{ marginBottom: "8px" }}>
            Flyer style
          </p>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            {TEMPLATE_OPTIONS.map((opt) => {
              const active = template === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTemplate(opt.id)}
                  style={{
                    padding: "7px 14px",
                    borderRadius: "999px",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    border: active ? "1.5px solid var(--color-dheir-blue, #1a5fff)" : "1px solid #cbd5e1",
                    background: active ? "#eff6ff" : "#ffffff",
                    color: active ? "#1d4ed8" : "#334155",
                  }}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>

        <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <span className="portal-packages__field-label">Display name</span>
          <input
            className="dheir-input"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Your full name"
          />
        </label>

        <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <span className="portal-packages__field-label">Business name (optional)</span>
          <input
            className="dheir-input"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            placeholder="e.g. Ronke Global Imports"
          />
        </label>

        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            style={{ display: "none" }}
            onChange={(e) => handlePhotoUpload(e.target.files?.[0] ?? null)}
          />
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="portal-home__btn portal-home__btn--secondary"
              onClick={() => fileInputRef.current?.click()}
              style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
            >
              <IconPhoto size={16} />
              {photoUrl ? "Change photo or logo" : "Upload photo or logo"}
            </button>
            {photoUrl ? (
              <button
                type="button"
                className="portal-home__btn portal-home__btn--secondary"
                onClick={() => {
                  URL.revokeObjectURL(photoUrl)
                  setPhotoUrl(null)
                  setPhotoImg(null)
                }}
                style={{ display: "inline-flex", alignItems: "center", gap: "6px", color: "#b91c1c" }}
              >
                <IconTrash size={16} /> Remove
              </button>
            ) : null}
          </div>
          <p style={{ margin: "6px 0 0", fontSize: "12px", color: "var(--color-dheir-muted)" }}>
            Without a photo, your initials are used automatically. Uploads stay on your device.
          </p>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", paddingTop: "8px", borderTop: "1px solid #e2e8f0" }}>
          <a
            href={`https://wa.me/?text=${whatsappText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="portal-home__btn portal-home__btn--secondary"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px", textDecoration: "none", color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
          >
            <IconBrandWhatsapp size={17} /> Share on WhatsApp
          </a>
          <button
            type="button"
            className="portal-home__btn portal-home__btn--secondary"
            onClick={() => void handleCopyLink()}
            style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <IconCopy size={16} /> Copy referral link
          </button>
        </div>
      </div>
    </div>
  )
}
