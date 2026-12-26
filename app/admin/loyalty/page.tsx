"use client"

import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { toast } from "@/lib/ui/toast"
import {
  IconBox,
  IconDownload,
  IconGift,
  IconScale,
  IconSparkles,
  IconUsers,
} from "@tabler/icons-react"
import { useCallback, useEffect, useState } from "react"

type LeaderboardRow = {
  userId: number
  name: string
  email: string
  phone: string
  code: string
  tier: string
  tierKey: string
  tierColor: string
  tierBg: string
  paidShipments: number
  seaCbm: number
  airKg: number
  totalSpendNgn: number
  totalSignups: number
  verifiedReferrals: number
  qualifying1to2CbmCount: number
  qualifying5to10CbmCount: number
  baseBonusNgn: number
  volumeBonusNgn: number
  earnedBonusNgn: number
  paidBonusNgn: number
  pendingBonusNgn: number
  latestPayoutNote: string | null
  latestPayoutAt: string | null
}

type SpotlightRow = {
  userId: number
  customerName: string
  memberCode: string
  businessName: string
  tagline: string | null
  featured: boolean
  updatedAt: string
}

type LoyaltySettings = {
  base_referral_bonus_ngn: number
  volume_bonus_ref_count: number
  volume_bonus_tier1_amount_ngn: number
  volume_bonus_tier2_amount_ngn: number
  silver_min_kg: number
  silver_min_cbm: number
  gold_min_kg: number
  gold_min_cbm: number
  vip_min_kg: number
  vip_min_cbm: number
  milestone_1_label: string
  milestone_3_label: string
  milestone_5_label: string
  milestone_10_label: string
  milestone_20_label: string
}

type AdminLoyaltyData = {
  scope: "all" | "year" | "month"
  periodKey: string
  settings: LoyaltySettings
  summary: {
    totalActiveCustomers: number
    totalSeaCbm: number
    totalAirKg: number
    totalVerifiedReferrals: number
    totalPendingBonusNgn: number
    totalPaidBonusNgn: number
  }
  leaderboard: LeaderboardRow[]
  spotlights: SpotlightRow[]
}

function fmtNgn(value: number) {
  return `₦${Math.round(Number(value) || 0).toLocaleString("en-NG")}`
}

export default function AdminLoyaltyPage() {
  const currentYear = String(new Date().getUTCFullYear())
  const currentMonth = new Date().toISOString().slice(0, 7)

  const [scope, setScope] = useState<"all" | "year" | "month">("year")
  const [period, setPeriod] = useState<string>(currentYear)
  const [sortBy, setSortBy] = useState<"cbm" | "kg" | "shipments" | "spend" | "referrals">("cbm")
  const [data, setData] = useState<AdminLoyaltyData | null>(null)
  const [loading, setLoading] = useState(true)
  const [settingsDraft, setSettingsDraft] = useState<LoyaltySettings | null>(null)
  const [savingSettings, setSavingSettings] = useState(false)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams({ scope, sortBy })
      if (scope !== "all") qs.set("period", period)
      const res = await fetch(`/api/admin/loyalty?${qs.toString()}`, {
        credentials: "include",
        cache: "no-store",
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        toast.error(json.message || "Could not load loyalty leaderboard")
        return
      }
      setData(json.data)
      setSettingsDraft(json.data.settings)
    } catch {
      toast.error("Could not load loyalty leaderboard")
    } finally {
      setLoading(false)
    }
  }, [scope, period, sortBy])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const handleExportCsv = () => {
    const qs = new URLSearchParams({ scope, sortBy, csv: "1" })
    if (scope !== "all") qs.set("period", period)
    window.location.href = `/api/admin/loyalty?${qs.toString()}`
  }

  const handleMarkPaid = async (row: LeaderboardRow) => {
    if (row.pendingBonusNgn <= 0) return
    const note = window.prompt(
      `Mark ${fmtNgn(row.pendingBonusNgn)} paid for ${row.name}. Optional transfer note:`,
      `Bonus settled (${data?.periodKey || "all"})`,
    )
    if (note === null) return

    try {
      const res = await fetch("/api/admin/loyalty", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "record_payout",
          user_id: row.userId,
          period_key: data?.periodKey || "all",
          reward_type: row.volumeBonusNgn > 0 ? "referral_and_volume_bonus" : "referral_base",
          amount_ngn: row.earnedBonusNgn,
          admin_note: note,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.message || "Could not record payout")
        return
      }
      toast.success(json.message || "Marked as paid")
      void fetchData()
    } catch {
      toast.error("Could not record payout")
    }
  }

  const handleToggleSpotlight = async (userId: number, featured: boolean) => {
    try {
      const res = await fetch("/api/admin/loyalty", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "toggle_spotlight", user_id: userId, featured }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.message || "Could not update spotlight")
        return
      }
      toast.success(json.message || "Updated")
      void fetchData()
    } catch {
      toast.error("Could not update spotlight")
    }
  }

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!settingsDraft) return
    setSavingSettings(true)
    try {
      const res = await fetch("/api/admin/loyalty", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_settings", settings: settingsDraft }),
      })
      const json = await res.json()
      if (!res.ok) {
        toast.error(json.message || "Could not save settings")
        return
      }
      toast.success("Loyalty & referral bonus settings saved")
      void fetchData()
    } catch {
      toast.error("Could not save settings")
    } finally {
      setSavingSettings(false)
    }
  }

  return (
    <div className="portal-home" style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <header className="portal-home__greeting" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <p className="portal-home__greeting-label">Super Admin · Finance</p>
          <h1 className="portal-home__greeting-title">Loyalty &amp; Referral Rewards</h1>
          <p className="portal-home__greeting-sub">
            Automatic CBM / KG volume leaderboard, ₦5,000+ referral bonuses, 20-customer volume bonuses, and Business Spotlight approvals.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="portal-home__btn portal-home__btn--secondary"
          style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
        >
          <IconDownload size={16} /> Export CSV
        </button>
      </header>

      {/* Filters */}
      <section className="portal-home__panel" style={{ padding: "14px 18px", display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" }}>
          {(["year", "month", "all"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setScope(s)
                if (s === "year") setPeriod(currentYear)
                if (s === "month") setPeriod(currentMonth)
              }}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                border: scope === s ? "1.5px solid #1a5fff" : "1px solid #cbd5e1",
                background: scope === s ? "#eff6ff" : "#ffffff",
                color: scope === s ? "#1d4ed8" : "#334155",
              }}
            >
              {s === "year" ? "Yearly" : s === "month" ? "Monthly" : "All Time"}
            </button>
          ))}

          {scope === "year" ? (
            <input
              type="number"
              className="dheir-input"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              style={{ width: "100px", padding: "6px 10px", fontSize: "13px" }}
            />
          ) : null}

          {scope === "month" ? (
            <input
              type="month"
              className="dheir-input"
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              style={{ width: "160px", padding: "6px 10px", fontSize: "13px" }}
            />
          ) : null}
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <span style={{ fontSize: "12px", fontWeight: 600, color: "#64748b" }}>Sort by:</span>
          <select
            className="dheir-input"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            style={{ width: "auto", padding: "6px 10px", fontSize: "13px" }}
          >
            <option value="cbm">Highest Sea CBM</option>
            <option value="kg">Highest Air KG</option>
            <option value="shipments">Most Paid Shipments</option>
            <option value="spend">Highest Spend (₦)</option>
            <option value="referrals">Most Verified Referrals</option>
          </select>
        </div>
      </section>

      {loading && !data ? (
        <div className="portal-home__panel portal-home__loader">
          <DHEIRLoader color="var(--color-dheir-blue)" size={12} />
        </div>
      ) : data ? (
        <>
          {/* Summary cards */}
          <div className="portal-home__stats" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
            <div className="portal-home__stat-card">
              <span className="portal-home__stat-card-icon" aria-hidden>
                <IconUsers size={20} stroke={1.5} />
              </span>
              <span className="portal-home__stat-card-body">
                <span className="portal-home__stat-card-label">Active Shippers</span>
                <span className="portal-home__stat-card-value">{data.summary.totalActiveCustomers}</span>
              </span>
            </div>
            <div className="portal-home__stat-card">
              <span className="portal-home__stat-card-icon" aria-hidden>
                <IconBox size={20} stroke={1.5} />
              </span>
              <span className="portal-home__stat-card-body">
                <span className="portal-home__stat-card-label">Total Sea CBM</span>
                <span className="portal-home__stat-card-value">{data.summary.totalSeaCbm.toFixed(2)}</span>
              </span>
            </div>
            <div className="portal-home__stat-card">
              <span className="portal-home__stat-card-icon" aria-hidden>
                <IconScale size={20} stroke={1.5} />
              </span>
              <span className="portal-home__stat-card-body">
                <span className="portal-home__stat-card-label">Total Air KG</span>
                <span className="portal-home__stat-card-value">{data.summary.totalAirKg.toFixed(1)}</span>
              </span>
            </div>
            <div className="portal-home__stat-card">
              <span className="portal-home__stat-card-icon" aria-hidden>
                <IconGift size={20} stroke={1.5} />
              </span>
              <span className="portal-home__stat-card-body">
                <span className="portal-home__stat-card-label">Pending Bonuses</span>
                <span className="portal-home__stat-card-value">{fmtNgn(data.summary.totalPendingBonusNgn)}</span>
                <span className="portal-home__stat-card-hint">
                  Paid: {fmtNgn(data.summary.totalPaidBonusNgn)}
                </span>
              </span>
            </div>
          </div>

          {/* Leaderboard Table */}
          <section className="portal-home__panel" style={{ padding: "20px" }}>
            <h2 className="portal-home__section-title" style={{ marginBottom: "12px" }}>
              Customer Leaderboard ({data.periodKey})
            </h2>
            {data.leaderboard.length === 0 ? (
              <p className="portal-home__section-sub">No paid shipments or referrals recorded for this period yet.</p>
            ) : (
              <div className="portal-home__table-wrap">
                <table className="portal-home__table" style={{ minWidth: 920 }}>
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Customer</th>
                      <th scope="col">Tier</th>
                      <th scope="col">Sea CBM</th>
                      <th scope="col">Air KG</th>
                      <th scope="col">Shipments</th>
                      <th scope="col">Spend (₦)</th>
                      <th scope="col">Referrals</th>
                      <th scope="col">Earned Bonus</th>
                      <th scope="col">Pending</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.leaderboard.map((row, idx) => (
                      <tr key={row.userId}>
                        <td>{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{row.name}</div>
                          <div style={{ fontSize: "11px", color: "#64748b" }}>
                            {row.code} · {row.email}
                          </div>
                        </td>
                        <td>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "999px",
                              fontSize: "11px",
                              fontWeight: 700,
                              background: row.tierBg,
                              color: row.tierColor,
                              whiteSpace: "nowrap",
                            }}
                          >
                            {row.tier}
                          </span>
                        </td>
                        <td style={{ fontWeight: 600 }}>{row.seaCbm.toFixed(2)}</td>
                        <td style={{ fontWeight: 600 }}>{row.airKg.toFixed(1)}</td>
                        <td>{row.paidShipments}</td>
                        <td>{fmtNgn(row.totalSpendNgn)}</td>
                        <td>
                          {row.verifiedReferrals} verified
                          {row.totalSignups > row.verifiedReferrals ? (
                            <span style={{ fontSize: "11px", color: "#64748b" }}>
                              {" "}({row.totalSignups} total)
                            </span>
                          ) : null}
                        </td>
                        <td style={{ fontWeight: 700 }}>{fmtNgn(row.earnedBonusNgn)}</td>
                        <td style={{ fontWeight: 700, color: row.pendingBonusNgn > 0 ? "#b45309" : "#047857" }}>
                          {fmtNgn(row.pendingBonusNgn)}
                        </td>
                        <td>
                          {row.pendingBonusNgn > 0 ? (
                            <button
                              type="button"
                              onClick={() => void handleMarkPaid(row)}
                              className="portal-home__btn portal-home__btn--secondary"
                              style={{ fontSize: "11px", padding: "5px 10px", whiteSpace: "nowrap" }}
                            >
                              Mark Paid
                            </button>
                          ) : (
                            <span style={{ fontSize: "11px", color: "#64748b" }}>
                              {row.paidBonusNgn > 0 ? "Settled" : "—"}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Business Spotlight Wall Approvals */}
          <section className="portal-home__panel" style={{ padding: "20px" }}>
            <h2 className="portal-home__section-title" style={{ display: "inline-flex", alignItems: "center", gap: "6px", marginBottom: "12px" }}>
              <IconSparkles size={18} color="#1a5fff" /> Business Spotlight Wall Submissions
            </h2>
            {data.spotlights.length === 0 ? (
              <p className="portal-home__section-sub">No businesses have applied for the Spotlight Wall yet.</p>
            ) : (
              <div className="portal-home__table-wrap">
                <table className="portal-home__table" style={{ minWidth: 0 }}>
                  <thead>
                    <tr>
                      <th scope="col">Business</th>
                      <th scope="col">Owner</th>
                      <th scope="col">Status</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.spotlights.map((s) => (
                      <tr key={s.userId}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{s.businessName}</div>
                          {s.tagline ? <div style={{ fontSize: "11px", color: "#64748b" }}>{s.tagline}</div> : null}
                        </td>
                        <td>{s.customerName} ({s.memberCode})</td>
                        <td>
                          <span
                            style={{
                              padding: "2px 8px",
                              borderRadius: "999px",
                              fontSize: "11px",
                              fontWeight: 600,
                              background: s.featured ? "#ecfdf5" : "#f1f5f9",
                              color: s.featured ? "#047857" : "#475569",
                            }}
                          >
                            {s.featured ? "Featured" : "Pending"}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="portal-home__btn portal-home__btn--secondary"
                            style={{ fontSize: "11px", padding: "5px 10px" }}
                            onClick={() => void handleToggleSpotlight(s.userId, !s.featured)}
                          >
                            {s.featured ? "Unfeature" : "Feature"}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Settings */}
          {settingsDraft ? (
            <section className="portal-home__panel" style={{ padding: "20px" }}>
              <h2 className="portal-home__section-title" style={{ marginBottom: "12px" }}>
                Bonus Rules &amp; Tier Thresholds
              </h2>
              <form onSubmit={handleSaveSettings} style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "12px" }}>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">Per Referral Bonus (₦)</span>
                    <input
                      type="number"
                      className="dheir-input"
                      value={settingsDraft.base_referral_bonus_ngn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, base_referral_bonus_ngn: Number(e.target.value) })}
                    />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">Volume Bonus Target Count</span>
                    <input
                      type="number"
                      className="dheir-input"
                      value={settingsDraft.volume_bonus_ref_count}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, volume_bonus_ref_count: Number(e.target.value) })}
                    />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">1–2 CBM Bonus (₦)</span>
                    <input
                      type="number"
                      className="dheir-input"
                      value={settingsDraft.volume_bonus_tier1_amount_ngn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, volume_bonus_tier1_amount_ngn: Number(e.target.value) })}
                    />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">5–10 CBM Bonus (₦)</span>
                    <input
                      type="number"
                      className="dheir-input"
                      value={settingsDraft.volume_bonus_tier2_amount_ngn}
                      onChange={(e) => setSettingsDraft({ ...settingsDraft, volume_bonus_tier2_amount_ngn: Number(e.target.value) })}
                    />
                  </label>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: "12px" }}>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">Silver min KG</span>
                    <input type="number" className="dheir-input" value={settingsDraft.silver_min_kg} onChange={(e) => setSettingsDraft({ ...settingsDraft, silver_min_kg: Number(e.target.value) })} />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">Silver min CBM</span>
                    <input type="number" step="0.1" className="dheir-input" value={settingsDraft.silver_min_cbm} onChange={(e) => setSettingsDraft({ ...settingsDraft, silver_min_cbm: Number(e.target.value) })} />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">Gold min KG</span>
                    <input type="number" className="dheir-input" value={settingsDraft.gold_min_kg} onChange={(e) => setSettingsDraft({ ...settingsDraft, gold_min_kg: Number(e.target.value) })} />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">Gold min CBM</span>
                    <input type="number" step="0.1" className="dheir-input" value={settingsDraft.gold_min_cbm} onChange={(e) => setSettingsDraft({ ...settingsDraft, gold_min_cbm: Number(e.target.value) })} />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">VIP min KG</span>
                    <input type="number" className="dheir-input" value={settingsDraft.vip_min_kg} onChange={(e) => setSettingsDraft({ ...settingsDraft, vip_min_kg: Number(e.target.value) })} />
                  </label>
                  <label className="portal-packages__field" style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                    <span className="portal-packages__field-label">VIP min CBM</span>
                    <input type="number" step="0.1" className="dheir-input" value={settingsDraft.vip_min_cbm} onChange={(e) => setSettingsDraft({ ...settingsDraft, vip_min_cbm: Number(e.target.value) })} />
                  </label>
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={savingSettings}
                    className="dheir-btn-primary"
                    style={{ width: "auto" }}
                  >
                    {savingSettings ? "Saving..." : "Save bonus rules"}
                  </button>
                </div>
              </form>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
