import { dbQuery } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { isAdminOrStaff } from "@/lib/rbac/permissions"
import { NextRequest, NextResponse } from "next/server"

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

const CBM_EXPR = `
  COALESCE(
    NULLIF(sea_weight, 0),
    CASE WHEN LOWER(COALESCE(total_weight_unit, '')) = 'cbm' THEN COALESCE(total_weight, 0) ELSE 0 END,
    0
  )
`

const KG_EXPR = `
  CASE
    WHEN COALESCE(air_gz_weight, 0) > 0 OR COALESCE(air_hk_weight, 0) > 0
      THEN COALESCE(air_gz_weight, 0) + COALESCE(air_hk_weight, 0)
    WHEN LOWER(COALESCE(total_weight_unit, '')) = 'kg'
      THEN COALESCE(total_weight, 0)
    ELSE 0
  END
`

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()

    if (!session) {
      return NextResponse.json({ message: "Unauthorized", success: false }, { status: 401 })
    }

    if (!isAdminOrStaff(session)) {
      return NextResponse.json({ message: "Forbidden", success: false }, { status: 403 })
    }

    const { searchParams } = new URL(req.url)
    const mode = searchParams.get("mode") || "range"
    const monthParam = searchParams.get("month") || ""
    const daysRaw = parseInt(searchParams.get("days") || "30", 10)
    const days = Number.isFinite(daysRaw) && daysRaw > 0 ? Math.min(daysRaw, 3650) : 30

    const [usersCountRes, monthsRes] = await Promise.all([
      dbQuery<{ count: number }>(`SELECT COUNT(*)::int AS count FROM users`),
      dbQuery<{ month: string; shipments_count: number; cbm_sum: number; kg_sum: number }>(`
        SELECT
          TO_CHAR(DATE_TRUNC('month', created_at), 'YYYY-MM') AS month,
          COUNT(*)::int AS shipments_count,
          COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS cbm_sum,
          COALESCE(SUM(${KG_EXPR}), 0)::numeric AS kg_sum
        FROM shipments
        GROUP BY DATE_TRUNC('month', created_at)
        ORDER BY month ASC
      `),
    ])

    const totalUsers = usersCountRes.rows[0]?.count || 0
    const availableMonths = monthsRes.rows.map((r) => ({
      month: r.month,
      shipments_count: Number(r.shipments_count),
      cbm_sum: Number(r.cbm_sum),
      kg_sum: Number(r.kg_sum),
    }))

    // Ensure current month is always present in selector
    const nowMonth = new Date().toISOString().slice(0, 7)
    if (!availableMonths.some((m) => m.month === nowMonth)) {
      availableMonths.push({ month: nowMonth, shipments_count: 0, cbm_sum: 0, kg_sum: 0 })
    }

    if (mode === "month" && MONTH_RE.test(monthParam)) {
      const monthStart = `${monthParam}-01`
      const [totalsRes, timeseriesRes] = await Promise.all([
        dbQuery<{ shipments_count: number; total_cbm: number; total_kg: number }>(
          `
          SELECT
            COUNT(*)::int AS shipments_count,
            COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS total_cbm,
            COALESCE(SUM(${KG_EXPR}), 0)::numeric AS total_kg
          FROM shipments
          WHERE created_at >= $1::date
            AND created_at < ($1::date + INTERVAL '1 month')
          `,
          [monthStart],
        ),
        dbQuery<{ period: string; shipments_count: number; cbm_sum: number; kg_sum: number }>(
          `
          SELECT
            TO_CHAR(created_at, 'YYYY-MM-DD') AS period,
            COUNT(*)::int AS shipments_count,
            COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS cbm_sum,
            COALESCE(SUM(${KG_EXPR}), 0)::numeric AS kg_sum
          FROM shipments
          WHERE created_at >= $1::date
            AND created_at < ($1::date + INTERVAL '1 month')
          GROUP BY TO_CHAR(created_at, 'YYYY-MM-DD')
          ORDER BY period ASC
          `,
          [monthStart],
        ),
      ])

      const totals = totalsRes.rows[0]
      return NextResponse.json({
        success: true,
        data: {
          mode: "month",
          month: monthParam,
          totalUsers,
          totalShipments: Number(totals?.shipments_count ?? 0),
          totalCbm: Number(totals?.total_cbm ?? 0),
          totalKg: Number(totals?.total_kg ?? 0),
          timeseries: timeseriesRes.rows.map((r) => ({
            period: r.period,
            shipments_count: Number(r.shipments_count),
            cbm_sum: Number(r.cbm_sum),
            kg_sum: Number(r.kg_sum),
          })),
          availableMonths,
        },
      })
    }

    if (mode === "all") {
      const totalsRes = await dbQuery<{ shipments_count: number; total_cbm: number; total_kg: number }>(`
        SELECT
          COUNT(*)::int AS shipments_count,
          COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS total_cbm,
          COALESCE(SUM(${KG_EXPR}), 0)::numeric AS total_kg
        FROM shipments
      `)
      const totals = totalsRes.rows[0]
      return NextResponse.json({
        success: true,
        data: {
          mode: "all",
          month: null,
          totalUsers,
          totalShipments: Number(totals?.shipments_count ?? 0),
          totalCbm: Number(totals?.total_cbm ?? 0),
          totalKg: Number(totals?.total_kg ?? 0),
          timeseries: availableMonths.map((m) => ({
            period: m.month,
            shipments_count: m.shipments_count,
            cbm_sum: m.cbm_sum,
            kg_sum: m.kg_sum,
          })),
          availableMonths,
        },
      })
    }

    // Default rolling day range view
    const groupMonthly = days >= 90
    const [totalsRes, timeseriesRes] = await Promise.all([
      dbQuery<{ shipments_count: number; total_cbm: number; total_kg: number }>(
        `
        SELECT
          COUNT(*)::int AS shipments_count,
          COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS total_cbm,
          COALESCE(SUM(${KG_EXPR}), 0)::numeric AS total_kg
        FROM shipments
        WHERE created_at >= NOW() - make_interval(days => $1::int)
        `,
        [days],
      ),
      dbQuery<{ period: string; shipments_count: number; cbm_sum: number; kg_sum: number }>(
        `
        SELECT
          TO_CHAR(created_at, $2) AS period,
          COUNT(*)::int AS shipments_count,
          COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS cbm_sum,
          COALESCE(SUM(${KG_EXPR}), 0)::numeric AS kg_sum
        FROM shipments
        WHERE created_at >= NOW() - make_interval(days => $1::int)
        GROUP BY TO_CHAR(created_at, $2)
        ORDER BY period ASC
        `,
        [days, groupMonthly ? "YYYY-MM" : "MM-DD"],
      ),
    ])

    const totals = totalsRes.rows[0]
    return NextResponse.json({
      success: true,
      data: {
        mode: "range",
        month: null,
        totalUsers,
        totalShipments: Number(totals?.shipments_count ?? 0),
        totalCbm: Number(totals?.total_cbm ?? 0),
        totalKg: Number(totals?.total_kg ?? 0),
        timeseries: timeseriesRes.rows.map((r) => ({
          period: r.period,
          shipments_count: Number(r.shipments_count),
          cbm_sum: Number(r.cbm_sum),
          kg_sum: Number(r.kg_sum),
        })),
        availableMonths,
      },
    })
  } catch (err) {
    console.error("Internal Server Error in analytics route", err)
    return NextResponse.json({ success: false, message: "Internal Server Error" }, { status: 500 })
  }
}
