"use client"

import { useEffect, useMemo, useState } from "react"
import {
  ComposedChart,
  Area,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts"
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import {
  IconUsers,
  IconScale,
  IconBox,
  IconChevronLeft,
  IconChevronRight,
  IconTruck,
} from "@tabler/icons-react"
import { toast } from "@/lib/ui/toast"

type AnalyticsPoint = {
  period: string
  shipments_count: number
  cbm_sum: number
  kg_sum: number
}

type MonthSummary = {
  month: string
  shipments_count: number
  cbm_sum: number
  kg_sum: number
}

type AnalyticsData = {
  mode: "month" | "range" | "all"
  month: string | null
  totalUsers: number
  totalShipments: number
  totalCbm: number
  totalKg: number
  timeseries: AnalyticsPoint[]
  availableMonths: MonthSummary[]
}

type FilterSelection =
  | { kind: "month"; month: string }
  | { kind: "range"; days: number }
  | { kind: "all" }

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number)
  if (!y || !m) return ym
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  })
}

function shiftMonth(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`
}

function formatPeriodLabel(period: string): string {
  if (/^\d{4}-\d{2}$/.test(period)) {
    return formatMonthLabel(period)
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    const [y, m, d] = period.split("-").map(Number)
    return new Date(y, m - 1, d).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    })
  }
  return period
}

export function DashboardAnalytics() {
  const currentMonth = useMemo(() => new Date().toISOString().slice(0, 7), [])
  const [selection, setSelection] = useState<FilterSelection>({ kind: "all" })
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState<boolean>(true)

  useEffect(() => {
    let cancelled = false
    const fetchAnalytics = async () => {
      setLoading(true)
      try {
        const params = new URLSearchParams()
        if (selection.kind === "month") {
          params.set("mode", "month")
          params.set("month", selection.month)
        } else if (selection.kind === "all") {
          params.set("mode", "all")
        } else {
          params.set("mode", "range")
          params.set("days", String(selection.days))
        }

        const res = await fetch(`/api/admin/analytics?${params.toString()}`, {
          cache: "no-store",
        })
        const result = await res.json()
        if (!cancelled) {
          if (res.ok && result.success) {
            setData(result.data)
          } else {
            toast.error(result.message || "Failed to load analytics data")
          }
        }
      } catch (err) {
        console.error("Error fetching analytics", err)
        if (!cancelled) toast.error("Error loading dashboard metrics")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    fetchAnalytics()
    return () => {
      cancelled = true
    }
  }, [selection])

  const monthOptions = useMemo(() => {
    const list = data?.availableMonths ?? []
    return [...list].sort((a, b) => b.month.localeCompare(a.month))
  }, [data?.availableMonths])

  const chartData = useMemo(
    () =>
      (data?.timeseries ?? []).map((t) => ({
        rawPeriod: t.period,
        name: /^\d{4}-\d{2}$/.test(t.period)
          ? new Date(
              Number(t.period.slice(0, 4)),
              Number(t.period.slice(5, 7)) - 1,
              1,
            ).toLocaleDateString("en-US", { month: "short", year: "2-digit" })
          : /^\d{4}-\d{2}-\d{2}$/.test(t.period)
            ? t.period.slice(5)
            : t.period,
        Shipments: Number(t.shipments_count),
        CBM: parseFloat(Number(t.cbm_sum).toFixed(2)),
        KG: parseFloat(Number(t.kg_sum).toFixed(1)),
      })),
    [data?.timeseries],
  )

  const periodHint =
    selection.kind === "month"
      ? formatMonthLabel(selection.month)
      : selection.kind === "all"
        ? "All months"
        : `Last ${selection.days} days`

  const activeMonth = selection.kind === "month" ? selection.month : currentMonth
  const earliestMonth = monthOptions[monthOptions.length - 1]?.month ?? currentMonth
  const canGoPrev = activeMonth > earliestMonth
  const canGoNext = activeMonth < currentMonth

  if (loading && !data) {
    return (
      <div style={{ display: "flex", justifyContent: "center", padding: "40px 0" }}>
        <DHEIRLoader color="var(--color-dheir-blue)" size={12} />
      </div>
    )
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px", marginTop: "24px" }}>
      {/* Header + Filter Controls */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "12px" }}>
        <div>
          <h2 className="portal-home__section-title" style={{ margin: 0 }}>Business Analytics</h2>
          <p className="portal-home__section-sub" style={{ margin: "2px 0 0 0" }}>
            Track shipments, Sea CBM, and Air KG by month and revisit previous periods.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
          {/* Quick range pills */}
          <div style={{ display: "flex", gap: "4px", background: "#f1f5f9", padding: "4px", borderRadius: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => setSelection({ kind: "all" })}
              style={{
                border: "none",
                padding: "6px 10px",
                borderRadius: "6px",
                fontSize: "12px",
                fontWeight: 600,
                cursor: "pointer",
                background: selection.kind === "all" ? "#ffffff" : "transparent",
                color: selection.kind === "all" ? "var(--color-dheir-blue)" : "#475569",
                boxShadow: selection.kind === "all" ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
              }}
            >
              Monthly Overview
            </button>
            {[
              { label: "7 Days", days: 7 },
              { label: "30 Days", days: 30 },
              { label: "90 Days", days: 90 },
              { label: "1 Year", days: 365 },
            ].map((item) => {
              const active = selection.kind === "range" && selection.days === item.days
              return (
                <button
                  key={item.days}
                  type="button"
                  onClick={() => setSelection({ kind: "range", days: item.days })}
                  style={{
                    border: "none",
                    padding: "6px 10px",
                    borderRadius: "6px",
                    fontSize: "12px",
                    fontWeight: 600,
                    cursor: "pointer",
                    background: active ? "#ffffff" : "transparent",
                    color: active ? "var(--color-dheir-blue)" : "#475569",
                    boxShadow: active ? "0 1px 2px rgba(0,0,0,0.08)" : "none",
                  }}
                >
                  {item.label}
                </button>
              )
            })}
          </div>

          {/* Month Prev / Select / Next */}
          <div style={{ display: "flex", alignItems: "center", gap: "4px", background: "#f1f5f9", padding: "4px", borderRadius: "8px" }}>
            <button
              type="button"
              aria-label="Previous month"
              disabled={!canGoPrev}
              onClick={() =>
                setSelection({ kind: "month", month: shiftMonth(activeMonth, -1) })
              }
              style={{
                border: "none",
                padding: "5px 6px",
                borderRadius: "6px",
                background: "#ffffff",
                color: canGoPrev ? "#0f172a" : "#94a3b8",
                cursor: canGoPrev ? "pointer" : "not-allowed",
                display: "inline-flex",
              }}
            >
              <IconChevronLeft size={16} />
            </button>
            <select
              aria-label="Select month"
              value={selection.kind === "month" ? selection.month : ""}
              onChange={(e) => {
                if (!e.target.value) {
                  setSelection({ kind: "all" })
                } else {
                  setSelection({ kind: "month", month: e.target.value })
                }
              }}
              style={{
                border: "none",
                background: "#ffffff",
                borderRadius: "6px",
                padding: "5px 8px",
                fontSize: "12px",
                fontWeight: 600,
                color: "#0f172a",
                cursor: "pointer",
              }}
            >
              <option value="">All months</option>
              {monthOptions.map((m) => (
                <option key={m.month} value={m.month}>
                  {formatMonthLabel(m.month)} ({m.shipments_count})
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Next month"
              disabled={!canGoNext && selection.kind === "month"}
              onClick={() =>
                setSelection({
                  kind: "month",
                  month:
                    selection.kind === "month"
                      ? shiftMonth(selection.month, 1)
                      : currentMonth,
                })
              }
              style={{
                border: "none",
                padding: "5px 6px",
                borderRadius: "6px",
                background: "#ffffff",
                color: selection.kind !== "month" || canGoNext ? "#0f172a" : "#94a3b8",
                cursor: selection.kind !== "month" || canGoNext ? "pointer" : "not-allowed",
                display: "inline-flex",
              }}
            >
              <IconChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Stat Cards */}
      <div className="portal-home__stats" role="list" aria-label="Business Metrics" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
        <div className="portal-home__stat-card" role="listitem" style={{ cursor: "default" }}>
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconUsers size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Total Registered Users</span>
            <span className="portal-home__stat-card-value">{data?.totalUsers || 0}</span>
            <span className="portal-home__stat-card-hint">All time</span>
          </span>
        </div>

        <div className="portal-home__stat-card" role="listitem" style={{ cursor: "default" }}>
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconTruck size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Shipments</span>
            <span className="portal-home__stat-card-value">{data?.totalShipments || 0}</span>
            <span className="portal-home__stat-card-hint">{periodHint}</span>
          </span>
        </div>

        <div className="portal-home__stat-card" role="listitem" style={{ cursor: "default" }}>
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconBox size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Processed Volume</span>
            <span className="portal-home__stat-card-value">
              {parseFloat(Number(data?.totalCbm || 0).toFixed(2))} CBM
            </span>
            <span className="portal-home__stat-card-hint">{periodHint}</span>
          </span>
        </div>

        <div className="portal-home__stat-card" role="listitem" style={{ cursor: "default" }}>
          <span className="portal-home__stat-card-icon" aria-hidden>
            <IconScale size={22} stroke={1.5} />
          </span>
          <span className="portal-home__stat-card-body">
            <span className="portal-home__stat-card-label">Processed Weight</span>
            <span className="portal-home__stat-card-value">
              {parseFloat(Number(data?.totalKg || 0).toFixed(1))} KG
            </span>
            <span className="portal-home__stat-card-hint">{periodHint}</span>
          </span>
        </div>
      </div>

      {/* Chart Visualization */}
      <div className="portal-home__panel" style={{ padding: "20px" }}>
        <div style={{ marginBottom: "16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
          <div>
            <h3 style={{ fontSize: "16px", fontWeight: 600, margin: 0, color: "var(--color-dheir-ink, #111)" }}>
              Processed volume &amp; shipments ({periodHint})
            </h3>
            <p className="admin-uploader__help" style={{ margin: "4px 0 0 0" }}>
              {selection.kind === "all"
                ? "Month-by-month shipment counts, Sea CBM, and Air KG. Click any month row below to inspect daily breakdown."
                : `Breakdown of shipment counts, Sea CBM, and Air KG for ${periodHint}.`}
            </p>
          </div>
          {loading ? <DHEIRLoader color="var(--color-dheir-blue)" size={8} /> : null}
        </div>

        {chartData.length === 0 ? (
          <div style={{ height: "240px", display: "flex", alignItems: "center", justifyContent: "center", color: "#64748b", fontSize: "14px" }}>
            No shipments recorded for {periodHint}. Use the month arrows to check previous months.
          </div>
        ) : (
          <div style={{ width: "100%", height: 340 }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 10, right: 12, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorShipments" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1a5fff" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#1a5fff" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  yAxisId="left"
                  stroke="#1a5fff"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  allowDecimals={false}
                  label={{ value: "Shipments", angle: -90, position: "insideLeft", style: { textAnchor: "middle", fontSize: "10px", fill: "#1a5fff" } }}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#10b981"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  label={{ value: "CBM / KG", angle: 90, position: "insideRight", style: { textAnchor: "middle", fontSize: "10px", fill: "#10b981" } }}
                />
                <Tooltip
                  contentStyle={{
                    background: "#ffffff",
                    border: "1px solid #e2e8f0",
                    borderRadius: "8px",
                    fontSize: "12px",
                  }}
                />
                <Legend iconType="circle" wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }} />
                <Bar yAxisId="right" dataKey="CBM" name="Sea CBM" fill="#10b981" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Bar yAxisId="right" dataKey="KG" name="Air KG" fill="#f59e0b" radius={[4, 4, 0, 0]} maxBarSize={24} />
                <Area
                  yAxisId="left"
                  type="monotone"
                  dataKey="Shipments"
                  name="Shipments"
                  stroke="#1a5fff"
                  fillOpacity={1}
                  fill="url(#colorShipments)"
                  strokeWidth={2}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Clear Tabular Breakdown */}
        {chartData.length > 0 ? (
          <div className="portal-home__table-wrap" style={{ marginTop: "20px" }}>
            <table className="portal-home__table" style={{ minWidth: 0 }}>
              <thead>
                <tr>
                  <th scope="col">{selection.kind === "all" ? "Month" : "Date"}</th>
                  <th scope="col">Shipments</th>
                  <th scope="col">Sea CBM</th>
                  <th scope="col">Air KG</th>
                  {selection.kind === "all" ? <th scope="col" style={{ width: 110 }}>Action</th> : null}
                </tr>
              </thead>
              <tbody>
                {[...chartData].reverse().map((row) => (
                  <tr key={row.rawPeriod}>
                    <td style={{ fontWeight: 600 }}>{formatPeriodLabel(row.rawPeriod)}</td>
                    <td>{row.Shipments}</td>
                    <td>{row.CBM.toFixed(2)} CBM</td>
                    <td>{row.KG.toFixed(1)} KG</td>
                    {selection.kind === "all" ? (
                      <td>
                        <button
                          type="button"
                          className="portal-home__text-link"
                          style={{ background: "transparent", border: 0, padding: 0, cursor: "pointer" }}
                          onClick={() =>
                            setSelection({ kind: "month", month: row.rawPeriod })
                          }
                        >
                          View month
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  )
}
