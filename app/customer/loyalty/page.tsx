"use client"

import { PortalPageBack } from "@/components/portal/PortalPageBack"
import { LoyaltyFlyerGenerator } from "@/components/portal/loyalty/LoyaltyFlyerGenerator"
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { toast } from "@/lib/ui/toast"
import {
  IconAward,
  IconBox,
  IconBrandWhatsapp,
  IconCheck,
  IconCopy,
  IconGift,
  IconLock,
  IconScale,
  IconSparkles,
  IconTruck,
} from "@tabler/icons-react"
import { useEffect, useMemo, useState } from "react"

type LoyaltyData = {
  memberCode: string
  displayName: string
  year: number
  tier: {
    key: string
    label: string
    badgeColor: string
    badgeBg: string
    nextTierLabel: string | null
    progressPct: number
    remainingHint: string
  }
  volume: {
    monthCbm: number
    monthKg: number
    monthShipments: number
    yearCbm: number
    yearKg: number
    yearShipments: number
    yearSpendNgn: number
    allCbm: number
    allKg: number
    allShipments: number
    allSpendNgn: number
  }
  bonuses: {
    totalSignups: number
    verifiedReferrals: number
    qualifying1to2CbmCount: number
    qualifying5to10CbmCount: number
    baseBonusNgn: number
    volumeBonusTier: "none" | "tier1_100k" | "tier2_200k"
    volumeBonusNgn: number
    totalEarnedBonusNgn: number
    alreadyPaidBonusNgn: number
    pendingBonusNgn: number
  }
  milestones: Array<{ count: number; label: string; unlocked: boolean; isVolumeTier?: boolean }>
  referrals: Array<{
    id: number
    displayName: string
    joinedAt: string
    verified: boolean
    paidShipments: number
    seaCbm: number
    airKg: number
    bonusEarnedNgn: number
  }>
  settings: {
    base_referral_bonus_ngn: number
    volume_bonus_ref_count: number
    volume_bonus_tier1_min_cbm: number
    volume_bonus_tier1_max_cbm: number
    volume_bonus_tier1_amount_ngn: number
    volume_bonus_tier2_min_cbm: number
    volume_bonus_tier2_max_cbm: number
    volume_bonus_tier2_amount_ngn: number
  }
  ownSpotlight: { businessName: string; tagline: string | null; featured: boolean } | null
  spotlights: Array<{
    userId: number
    businessName: string
    tagline: string | null
    memberCode: string
    tierLabel: string
  }>
}

function fmtNgn(value: number) {
  return `₦${Math.round(Number(value) || 0).toLocaleString("en-NG")}`
}

export default function CustomerLoyaltyPage() {
  const [data, setData] = useState<LoyaltyData | null>(null)
  const [loading, setLoading] = useState(true)
  const [bizName, setBizName] = useState("")
  const [tagline, setTagline] = useState("")
  const [savingSpotlight, setSavingSpotlight] = useState(false)

  useEffect(() => {
    fetch("/api/customer/loyalty", { credentials: "include", cache: "no-store" })
      .then((r) => r.json())
      .then((res) => {
        if (res.success && res.data) {
          setData(res.data)
          if (res.data.ownSpotlight) {
            setBizName(res.data.ownSpotlight.businessName || "")
            setTagline(res.data.ownSpotlight.tagline || "")
          }
        } else {
          toast.error(res.message || "Could not load loyalty dashboard")
        }
      })
      .catch(() => toast.error("Could not load loyalty dashboard"))
      .finally(() => setLoading(false))
  }, [])

  const referralLink = useMemo(() => {
    const code = data?.memberCode || ""
    if (!code) return ""
    const origin =
      typeof window !== "undefined" ? window.location.origin : "https://www.dheirinternational.com"
    return `${origin}/auth/signup?ref=${encodeURIComponent(code)}`
  }, [data?.memberCode])

  const copyReferralLink = async () => {
    if (!referralLink) return
    try {
      await navigator.clipboard.writeText(referralLink)
      toast.success("Personal referral link copied")
    } catch {
      toast.error("Could not copy referral link")
    }
  }

  const saveSpotlight = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!bizName.trim()) {
      toast.error("Enter your business name")
      return
    }
    setSavingSpotlight(true)
    try {
      const res = await fetch("/api/customer/loyalty/spotlight", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business_name: bizName.trim(), tagline: tagline.trim() }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.message || "Could not save spotlight profile")
        return
      }
      toast.success(json.message || "Spotlight profile saved")
      setData((prev) => (prev ? { ...prev, ownSpotlight: json.data } : prev))
    } catch {
      toast.error("Could not save spotlight profile")
    } finally {
      setSavingSpotlight(false)
    }
  }

  if (loading) {
    return (
      <div className="portal-account flex justify-center py-20">
        <DHEIRLoader color="var(--color-dheir-blue)" size={12} />
      </div>
    )
  }

  if (!data) {
    return (
      <div className="portal-account">
        <PortalPageBack href="/customer" label="Home" />
        <p className="portal-home__section-sub">Could not load your loyalty and referral details.</p>
      </div>
    )
  }

  const whatsappShare = `https://wa.me/?text=${encodeURIComponent(
    `I ship smoothly from China to Nigeria with DHEIR International! Sign up with my referral link: ${referralLink} (Code: ${data.memberCode})`,
  )}`

  return (
    <div className="portal-account" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <header className="portal-account__header">
        <PortalPageBack href="/customer" label="Home" />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
          <div>
            <h1 className="portal-account__title">Loyalty &amp; Referral Rewards</h1>
            <p className="portal-account__subtitle">
              Track your {data.year} shipping volume, earn {fmtNgn(data.settings.base_referral_bonus_ngn)} per verified referral, and unlock volume bonuses up to {fmtNgn(data.settings.volume_bonus_tier2_amount_ngn)}.
            </p>
          </div>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
              padding: "6px 14px",
              borderRadius: "999px",
              background: data.tier.badgeBg,
              color: data.tier.badgeColor,
              fontSize: "13px",
              fontWeight: 700,
            }}
          >
            <IconAward size={17} stroke={1.8} />
            {data.tier.label}
          </span>
        </div>
      </header>

      {/* Tier Progress Bar */}
      <section className="portal-home__panel" style={{ padding: "18px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "8px" }}>
          <strong style={{ fontSize: "14px", color: "var(--color-dheir-ink)" }}>
            {data.year} Loyalty Tier: {data.tier.label}
          </strong>
          <span style={{ fontSize: "12px", fontWeight: 600, color: "var(--color-dheir-muted)" }}>
            {data.tier.remainingHint}
          </span>
        </div>
        <div style={{ width: "100%", height: "10px", borderRadius: "999px", background: "#e2e8f0", overflow: "hidden" }}>
          <div
            style={{
              width: `${Math.max(4, data.tier.progressPct)}%`,
              height: "100%",
              borderRadius: "999px",
              background: "var(--color-dheir-blue, #1a5fff)",
              transition: "width 250ms ease",
            }}
          />
        </div>
      </section>

      {/* 4 Key Stats */}
      <div className="portal-home__stats" role="list" aria-label="Loyalty metrics" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <div className="portal-home__stat-card" role="listitem">
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconBox size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Sea Volume ({data.year})</span>
            <span className="portal-home__stat-card-value">{data.volume.yearCbm.toFixed(2)} CBM</span>
            <span className="portal-home__stat-card-hint">All time: {data.volume.allCbm.toFixed(2)} CBM</span>
          </span>
        </div>

        <div className="portal-home__stat-card" role="listitem">
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconScale size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Air Weight ({data.year})</span>
            <span className="portal-home__stat-card-value">{data.volume.yearKg.toFixed(1)} KG</span>
            <span className="portal-home__stat-card-hint">All time: {data.volume.allKg.toFixed(1)} KG</span>
          </span>
        </div>

        <div className="portal-home__stat-card" role="listitem">
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconTruck size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Paid Shipments ({data.year})</span>
            <span className="portal-home__stat-card-value">{data.volume.yearShipments}</span>
            <span className="portal-home__stat-card-hint">This month: {data.volume.monthShipments}</span>
          </span>
        </div>

        <div className="portal-home__stat-card" role="listitem">
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconGift size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Referral Earnings</span>
            <span className="portal-home__stat-card-value">{fmtNgn(data.bonuses.totalEarnedBonusNgn)}</span>
            <span className="portal-home__stat-card-hint">
              Pending: {fmtNgn(data.bonuses.pendingBonusNgn)}
            </span>
          </span>
        </div>
      </div>

      {/* Personal Referral Link & Bonus Structure */}
      <section className="portal-home__panel" style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "14px" }}>
        <div className="portal-home__panel-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="portal-home__section-title">Earn Referral Bonuses</h2>
            <p className="portal-home__section-sub">
              Share your personal referral link. Every friend who signs up and completes a paid shipment counts as a verified referral.
            </p>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: "10px" }}>
          <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
            <p style={{ margin: 0, fontSize: "12px", color: "#64748b", fontWeight: 600 }}>Per Verified Referral</p>
            <p style={{ margin: "4px 0 0", fontSize: "20px", fontWeight: 800, color: "#1d4ed8" }}>
              {fmtNgn(data.settings.base_referral_bonus_ngn)}
            </p>
          </div>
          <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#f8fafc", border: "1px solid #e2e8f0" }}>
            <p style={{ margin: 0, fontSize: "12px", color: "#64748b", fontWeight: 600 }}>
              {data.settings.volume_bonus_ref_count} Customers ({data.settings.volume_bonus_tier1_min_cbm}–{data.settings.volume_bonus_tier1_max_cbm} CBM each)
            </p>
            <p style={{ margin: "4px 0 0", fontSize: "20px", fontWeight: 800, color: "#0f172a" }}>
              {fmtNgn(data.settings.volume_bonus_tier1_amount_ngn)}
            </p>
            <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#64748b" }}>
              Progress: {data.bonuses.qualifying1to2CbmCount} / {data.settings.volume_bonus_ref_count} qualifying
            </p>
          </div>
          <div style={{ padding: "12px 14px", borderRadius: "10px", background: "#fefce8", border: "1px solid #fde047" }}>
            <p style={{ margin: 0, fontSize: "12px", color: "#854d0e", fontWeight: 600 }}>
              {data.settings.volume_bonus_ref_count} Customers ({data.settings.volume_bonus_tier2_min_cbm}–{data.settings.volume_bonus_tier2_max_cbm} CBM each)
            </p>
            <p style={{ margin: "4px 0 0", fontSize: "20px", fontWeight: 800, color: "#854d0e" }}>
              {fmtNgn(data.settings.volume_bonus_tier2_amount_ngn)}
            </p>
            <p style={{ margin: "2px 0 0", fontSize: "11px", color: "#a16207" }}>
              Progress: {data.bonuses.qualifying5to10CbmCount} / {data.settings.volume_bonus_ref_count} qualifying
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <input
            readOnly
            value={referralLink}
            aria-label="Personal referral link"
            className="dheir-input"
            style={{ flex: "1 1 260px", fontFamily: "monospace", fontSize: "13px" }}
          />
          <button
            type="button"
            onClick={() => void copyReferralLink()}
            className="dheir-btn-primary"
            style={{ width: "auto", display: "inline-flex", alignItems: "center", gap: "6px" }}
          >
            <IconCopy size={16} /> Copy link
          </button>
          <a
            href={whatsappShare}
            target="_blank"
            rel="noopener noreferrer"
            className="portal-home__btn portal-home__btn--secondary"
            style={{ display: "inline-flex", alignItems: "center", gap: "6px", textDecoration: "none", color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
          >
            <IconBrandWhatsapp size={17} /> Share on WhatsApp
          </a>
        </div>
      </section>

      {/* Reward Milestone Bar */}
      <section className="portal-home__panel" style={{ padding: "20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "14px" }}>
          <h2 className="portal-home__section-title" style={{ margin: 0 }}>My Rewards Milestones</h2>
          <span style={{ fontSize: "12px", fontWeight: 700, color: "#1d4ed8" }}>
            {data.bonuses.verifiedReferrals} verified referral{data.bonuses.verifiedReferrals === 1 ? "" : "s"}
          </span>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: "10px" }}>
          {data.milestones.map((m) => (
            <div
              key={m.count}
              style={{
                padding: "12px",
                borderRadius: "10px",
                border: m.unlocked ? "1.5px solid #1a5fff" : "1px solid #e2e8f0",
                background: m.unlocked ? "#eff6ff" : "#f8fafc",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: "12px", fontWeight: 800, color: m.unlocked ? "#1d4ed8" : "#475569" }}>
                  {m.count} {m.count === 1 ? "referral" : "referrals"}
                </span>
                {m.unlocked ? (
                  <IconCheck size={16} stroke={2.5} color="#16a34a" />
                ) : (
                  <IconLock size={15} stroke={1.8} color="#94a3b8" />
                )}
              </div>
              <p style={{ margin: 0, fontSize: "12px", lineHeight: 1.4, color: "#334155" }}>
                {m.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Make My Flyer */}
      <section className="portal-home__panel" style={{ padding: "20px" }}>
        <div className="portal-home__panel-head">
          <div>
            <h2 className="portal-home__section-title">Make My Flyer</h2>
            <p className="portal-home__section-sub">
              Create a DHEIR-branded flyer with your name, loyalty badge, and referral code to share on WhatsApp status or Instagram.
            </p>
          </div>
        </div>
        <LoyaltyFlyerGenerator
          initialName={data.displayName}
          tierLabel={data.tier.label}
          memberCode={data.memberCode}
          referralLink={referralLink}
          baseBonusNgn={data.settings.base_referral_bonus_ngn}
        />
      </section>

      {/* Referrals List */}
      <section className="portal-home__panel" style={{ padding: "20px" }}>
        <div className="portal-home__panel-head">
          <div>
            <h2 className="portal-home__section-title">Your Referrals ({data.referrals.length})</h2>
            <p className="portal-home__section-sub">
              Bonuses unlock automatically once a referred customer completes their first paid shipment.
            </p>
          </div>
        </div>

        {data.referrals.length === 0 ? (
          <p className="portal-home__section-sub" style={{ margin: 0 }}>
            No referrals yet. Share your link or flyer above to start earning {fmtNgn(data.settings.base_referral_bonus_ngn)} per customer.
          </p>
        ) : (
          <div className="portal-home__table-wrap">
            <table className="portal-home__table" style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col">Joined</th>
                  <th scope="col">Status</th>
                  <th scope="col">Sea CBM</th>
                  <th scope="col">Air KG</th>
                  <th scope="col">Bonus</th>
                </tr>
              </thead>
              <tbody>
                {data.referrals.map((r) => (
                  <tr key={r.id}>
                    <td style={{ fontWeight: 600 }}>{r.displayName}</td>
                    <td>{new Date(r.joinedAt).toLocaleDateString()}</td>
                    <td>
                      <span
                        style={{
                          padding: "2px 8px",
                          borderRadius: "999px",
                          fontSize: "11px",
                          fontWeight: 600,
                          background: r.verified ? "#ecfdf5" : "#fef3c7",
                          color: r.verified ? "#047857" : "#92400e",
                        }}
                      >
                        {r.verified ? "Verified" : "Pending shipment"}
                      </span>
                    </td>
                    <td>{r.seaCbm.toFixed(2)} CBM</td>
                    <td>{r.airKg.toFixed(1)} KG</td>
                    <td style={{ fontWeight: 700 }}>{fmtNgn(r.bonusEarnedNgn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* DHEIR Business Spotlight Wall */}
      <section className="portal-home__panel" style={{ padding: "20px", display: "flex", flexDirection: "column", gap: "16px" }}>
        <div className="portal-home__panel-head" style={{ marginBottom: 0 }}>
          <div>
            <h2 className="portal-home__section-title" style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
              <IconSparkles size={18} color="#1a5fff" /> DHEIR Business Spotlight Wall
            </h2>
            <p className="portal-home__section-sub">
              Submit your business to be spotlighted by DHEIR as a top shipper and referral partner.
            </p>
          </div>
        </div>

        <form onSubmit={saveSpotlight} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "10px", alignItems: "end" }}>
          <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <span className="portal-packages__field-label">Your business name</span>
            <input
              className="dheir-input"
              value={bizName}
              onChange={(e) => setBizName(e.target.value)}
              placeholder="e.g. Pearl Luxury Wears"
            />
          </label>
          <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <span className="portal-packages__field-label">Short tagline (optional)</span>
            <input
              className="dheir-input"
              value={tagline}
              onChange={(e) => setTagline(e.target.value)}
              placeholder="e.g. Affordable wholesale fashion shipped from China"
            />
          </label>
          <button
            type="submit"
            disabled={savingSpotlight}
            className="portal-home__btn portal-home__btn--secondary"
            style={{ height: "42px" }}
          >
            {savingSpotlight ? "Saving..." : data.ownSpotlight ? "Update spotlight" : "Apply for spotlight"}
          </button>
        </form>

        {data.spotlights.length > 0 ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "12px" }}>
            {data.spotlights.map((s) => (
              <article
                key={s.userId}
                style={{
                  padding: "14px",
                  borderRadius: "12px",
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                }}
              >
                <span style={{ fontSize: "10px", fontWeight: 700, textTransform: "uppercase", color: "#1d4ed8" }}>
                  {s.tierLabel}
                </span>
                <h3 style={{ margin: "4px 0 4px", fontSize: "15px", fontWeight: 700, color: "#0f172a" }}>
                  {s.businessName}
                </h3>
                {s.tagline ? (
                  <p style={{ margin: 0, fontSize: "12px", color: "#475569", lineHeight: 1.45 }}>
                    {s.tagline}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  )
}
