import { ensureCustomerCode } from "@/lib/customer/customerCode"
import { pool } from "@/lib/db/db"
import { ensureLoyaltyTables, getLoyaltySettings, type LoyaltySettings } from "./loyaltyDb"

export type LoyaltyTierKey = "bronze" | "silver" | "gold" | "vip"

export type LoyaltyTierInfo = {
  key: LoyaltyTierKey
  label: string
  badgeColor: string
  badgeBg: string
  nextTierLabel: string | null
  progressPct: number
  remainingHint: string
}

export type LoyaltyMilestone = {
  count: number
  label: string
  unlocked: boolean
  isVolumeTier?: boolean
}

export type ReferralBonusBreakdown = {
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

export type SpotlightItem = {
  userId: number
  businessName: string
  tagline: string | null
  memberCode: string
  tierLabel: string
  featured: boolean
  updatedAt: string
}

export function computeLoyaltyTier(
  totalKg: number,
  totalCbm: number,
  settings: LoyaltySettings,
): LoyaltyTierInfo {
  const kg = Math.max(0, Number(totalKg) || 0)
  const cbm = Math.max(0, Number(totalCbm) || 0)

  if (kg >= settings.vip_min_kg || cbm >= settings.vip_min_cbm) {
    return {
      key: "vip",
      label: "VIP Ambassador",
      badgeColor: "#7c2d12",
      badgeBg: "#fef3c7",
      nextTierLabel: null,
      progressPct: 100,
      remainingHint: "Highest tier unlocked",
    }
  }

  if (kg >= settings.gold_min_kg || cbm >= settings.gold_min_cbm) {
    const pct = Math.min(
      99,
      Math.round(
        Math.max(
          (kg / Math.max(1, settings.vip_min_kg)) * 100,
          (cbm / Math.max(0.1, settings.vip_min_cbm)) * 100,
        ),
      ),
    )
    const needKg = Math.max(0, settings.vip_min_kg - kg).toFixed(1)
    const needCbm = Math.max(0, settings.vip_min_cbm - cbm).toFixed(2)
    return {
      key: "gold",
      label: "Gold Shipper",
      badgeColor: "#854d0e",
      badgeBg: "#fef9c3",
      nextTierLabel: "VIP Ambassador",
      progressPct: pct,
      remainingHint: `${needKg} KG or ${needCbm} CBM more for VIP`,
    }
  }

  if (kg >= settings.silver_min_kg || cbm >= settings.silver_min_cbm) {
    const pct = Math.min(
      99,
      Math.round(
        Math.max(
          (kg / Math.max(1, settings.gold_min_kg)) * 100,
          (cbm / Math.max(0.1, settings.gold_min_cbm)) * 100,
        ),
      ),
    )
    const needKg = Math.max(0, settings.gold_min_kg - kg).toFixed(1)
    const needCbm = Math.max(0, settings.gold_min_cbm - cbm).toFixed(2)
    return {
      key: "silver",
      label: "Silver Shipper",
      badgeColor: "#334155",
      badgeBg: "#e2e8f0",
      nextTierLabel: "Gold Shipper",
      progressPct: pct,
      remainingHint: `${needKg} KG or ${needCbm} CBM more for Gold`,
    }
  }

  const pct = Math.min(
    99,
    Math.round(
      Math.max(
        (kg / Math.max(1, settings.silver_min_kg)) * 100,
        (cbm / Math.max(0.1, settings.silver_min_cbm)) * 100,
      ),
    ),
  )
  const needKg = Math.max(0, settings.silver_min_kg - kg).toFixed(1)
  const needCbm = Math.max(0, settings.silver_min_cbm - cbm).toFixed(2)
  return {
    key: "bronze",
    label: "Bronze Shipper",
    badgeColor: "#9a3412",
    badgeBg: "#ffedd5",
    nextTierLabel: "Silver Shipper",
    progressPct: pct,
    remainingHint: `${needKg} KG or ${needCbm} CBM more for Silver`,
  }
}

export function computeReferralBonuses(params: {
  totalSignups: number
  referredShippers: Array<{ seaCbm: number; paidShipments: number }>
  alreadyPaidBonusNgn: number
  settings: LoyaltySettings
}): ReferralBonusBreakdown {
  const { settings } = params
  const verifiedList = params.referredShippers.filter((r) => r.paidShipments > 0)
  const verifiedReferrals = verifiedList.length
  const qualifying1to2CbmCount = verifiedList.filter(
    (r) => r.seaCbm >= settings.volume_bonus_tier1_min_cbm,
  ).length
  const qualifying5to10CbmCount = verifiedList.filter(
    (r) => r.seaCbm >= settings.volume_bonus_tier2_min_cbm,
  ).length

  const baseBonusNgn = verifiedReferrals * settings.base_referral_bonus_ngn

  let volumeBonusTier: "none" | "tier1_100k" | "tier2_200k" = "none"
  let volumeBonusNgn = 0
  if (qualifying5to10CbmCount >= settings.volume_bonus_ref_count) {
    volumeBonusTier = "tier2_200k"
    volumeBonusNgn = settings.volume_bonus_tier2_amount_ngn
  } else if (qualifying1to2CbmCount >= settings.volume_bonus_ref_count) {
    volumeBonusTier = "tier1_100k"
    volumeBonusNgn = settings.volume_bonus_tier1_amount_ngn
  }

  const totalEarnedBonusNgn = baseBonusNgn + volumeBonusNgn
  const alreadyPaidBonusNgn = Math.max(0, Number(params.alreadyPaidBonusNgn) || 0)
  const pendingBonusNgn = Math.max(0, totalEarnedBonusNgn - alreadyPaidBonusNgn)

  return {
    totalSignups: params.totalSignups,
    verifiedReferrals,
    qualifying1to2CbmCount,
    qualifying5to10CbmCount,
    baseBonusNgn,
    volumeBonusTier,
    volumeBonusNgn,
    totalEarnedBonusNgn,
    alreadyPaidBonusNgn,
    pendingBonusNgn,
  }
}

export function buildLoyaltyMilestones(
  verifiedReferrals: number,
  settings: LoyaltySettings,
): LoyaltyMilestone[] {
  return [
    { count: 1, label: settings.milestone_1_label, unlocked: verifiedReferrals >= 1 },
    { count: 3, label: settings.milestone_3_label, unlocked: verifiedReferrals >= 3 },
    { count: 5, label: settings.milestone_5_label, unlocked: verifiedReferrals >= 5 },
    { count: 10, label: settings.milestone_10_label, unlocked: verifiedReferrals >= 10 },
    {
      count: settings.volume_bonus_ref_count,
      label: settings.milestone_20_label,
      unlocked: verifiedReferrals >= settings.volume_bonus_ref_count,
      isVolumeTier: true,
    },
  ]
}

const CBM_EXPR = `
  COALESCE(
    NULLIF(s.sea_weight, 0),
    CASE WHEN LOWER(COALESCE(s.total_weight_unit, '')) = 'cbm' THEN COALESCE(s.total_weight, 0) ELSE 0 END,
    0
  )
`

const KG_EXPR = `
  CASE
    WHEN COALESCE(s.air_gz_weight, 0) > 0 OR COALESCE(s.air_hk_weight, 0) > 0
      THEN COALESCE(s.air_gz_weight, 0) + COALESCE(s.air_hk_weight, 0)
    WHEN LOWER(COALESCE(s.total_weight_unit, '')) = 'kg'
      THEN COALESCE(s.total_weight, 0)
    ELSE 0
  END
`

const PAID_SHIPMENT_EXPR = `
  (s.paid_for = true OR EXISTS (
    SELECT 1 FROM payments p
    WHERE p.shipment_tracking_number = s.tracking_number
      AND p.status = 'paid'
  ))
`

export async function resolveReferrerByCode(rawCode: string): Promise<{
  userId: number
  code: string
} | null> {
  const cleaned = rawCode.trim()
  if (!cleaned) return null

  const res = await pool.query<{ user_id: number; code: string }>(
    `
    SELECT user_id, code
    FROM customers
    WHERE LOWER(code) = LOWER($1)
    LIMIT 1
    `,
    [cleaned],
  )
  if (res.rowCount && res.rows[0]) {
    return {
      userId: Number(res.rows[0].user_id),
      code: res.rows[0].code,
    }
  }
  return null
}

function maskCustomerName(firstName: string | null, lastName: string | null): string {
  const f = (firstName || "").trim()
  const l = (lastName || "").trim()
  if (!f && !l) return "Customer"
  if (!l) return f
  return `${f} ${l.charAt(0).toUpperCase()}.`
}

export async function getCustomerLoyaltySummary(userId: number, year?: number) {
  await ensureLoyaltyTables()
  const settings = await getLoyaltySettings()
  const targetYear = year && Number.isFinite(year) ? year : new Date().getUTCFullYear()

  const userRes = await pool.query<{
    first_name: string | null
    last_name: string | null
    code: string | null
  }>(
    `
    SELECT u.first_name, u.last_name, c.code
    FROM users u
    LEFT JOIN customers c ON c.user_id = u.id
    WHERE u.id = $1
    LIMIT 1
    `,
    [userId],
  )
  const userRow = userRes.rows[0]
  let memberCode = userRow?.code?.trim() || ""
  if (!memberCode) {
    memberCode = await ensureCustomerCode(userId, userRow?.first_name || "USER")
  }

  const [volumeRes, referralsRes, payoutsRes, spotlightsRes, ownSpotlightRes] =
    await Promise.all([
      pool.query<{
        year_cbm: string
        year_kg: string
        year_shipments: string
        year_spend: string
        month_cbm: string
        month_kg: string
        month_shipments: string
        all_cbm: string
        all_kg: string
        all_shipments: string
        all_spend: string
      }>(
        `
        SELECT
          COALESCE(SUM(${CBM_EXPR}) FILTER (WHERE EXTRACT(YEAR FROM s.created_at) = $2), 0)::numeric AS year_cbm,
          COALESCE(SUM(${KG_EXPR}) FILTER (WHERE EXTRACT(YEAR FROM s.created_at) = $2), 0)::numeric AS year_kg,
          COUNT(*) FILTER (WHERE EXTRACT(YEAR FROM s.created_at) = $2)::int AS year_shipments,
          COALESCE(SUM(COALESCE(s.total_cost, 0)) FILTER (WHERE EXTRACT(YEAR FROM s.created_at) = $2), 0)::numeric AS year_spend,
          COALESCE(SUM(${CBM_EXPR}) FILTER (WHERE DATE_TRUNC('month', s.created_at) = DATE_TRUNC('month', NOW())), 0)::numeric AS month_cbm,
          COALESCE(SUM(${KG_EXPR}) FILTER (WHERE DATE_TRUNC('month', s.created_at) = DATE_TRUNC('month', NOW())), 0)::numeric AS month_kg,
          COUNT(*) FILTER (WHERE DATE_TRUNC('month', s.created_at) = DATE_TRUNC('month', NOW()))::int AS month_shipments,
          COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS all_cbm,
          COALESCE(SUM(${KG_EXPR}), 0)::numeric AS all_kg,
          COUNT(*)::int AS all_shipments,
          COALESCE(SUM(COALESCE(s.total_cost, 0)), 0)::numeric AS all_spend
        FROM shipments s
        WHERE s.user_id = $1
          AND ${PAID_SHIPMENT_EXPR}
        `,
        [userId, targetYear],
      ),
      pool.query<{
        referred_user_id: number
        first_name: string | null
        last_name: string | null
        created_at: string
        paid_shipments: string
        sea_cbm: string
        air_kg: string
      }>(
        `
        SELECT
          r.referred_user_id,
          u.first_name,
          u.last_name,
          r.created_at,
          COALESCE(sh.paid_shipments, 0)::int AS paid_shipments,
          COALESCE(sh.sea_cbm, 0)::numeric AS sea_cbm,
          COALESCE(sh.air_kg, 0)::numeric AS air_kg
        FROM customer_referrals r
        JOIN users u ON u.id = r.referred_user_id
        LEFT JOIN (
          SELECT
            s.user_id,
            COUNT(*)::int AS paid_shipments,
            COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS sea_cbm,
            COALESCE(SUM(${KG_EXPR}), 0)::numeric AS air_kg
          FROM shipments s
          WHERE ${PAID_SHIPMENT_EXPR}
          GROUP BY s.user_id
        ) sh ON sh.user_id = r.referred_user_id
        WHERE r.referrer_user_id = $1
        ORDER BY r.created_at DESC
        `,
        [userId],
      ),
      pool.query<{ total_paid: string }>(
        `
        SELECT COALESCE(SUM(amount_ngn), 0)::numeric AS total_paid
        FROM loyalty_reward_payouts
        WHERE user_id = $1 AND status IN ('paid', 'claimed')
        `,
        [userId],
      ),
      pool.query<{
        user_id: number
        business_name: string
        tagline: string | null
        updated_at: string
        code: string | null
        all_kg: string
        all_cbm: string
      }>(
        `
        SELECT
          sp.user_id,
          sp.business_name,
          sp.tagline,
          sp.updated_at,
          c.code,
          COALESCE(sh.all_kg, 0)::numeric AS all_kg,
          COALESCE(sh.all_cbm, 0)::numeric AS all_cbm
        FROM loyalty_spotlights sp
        LEFT JOIN customers c ON c.user_id = sp.user_id
        LEFT JOIN (
          SELECT s.user_id, COALESCE(SUM(${KG_EXPR}), 0)::numeric AS all_kg, COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS all_cbm
          FROM shipments s
          WHERE ${PAID_SHIPMENT_EXPR}
          GROUP BY s.user_id
        ) sh ON sh.user_id = sp.user_id
        WHERE sp.featured = true
        ORDER BY sp.updated_at DESC
        LIMIT 12
        `,
      ),
      pool.query<{ business_name: string; tagline: string | null; featured: boolean }>(
        `SELECT business_name, tagline, featured FROM loyalty_spotlights WHERE user_id = $1 LIMIT 1`,
        [userId],
      ),
    ])

  const v = volumeRes.rows[0]
  const yearKg = Number(v?.year_kg ?? 0)
  const yearCbm = Number(v?.year_cbm ?? 0)
  const tier = computeLoyaltyTier(yearKg, yearCbm, settings)

  const referrals = referralsRes.rows.map((r) => {
    const paidShipments = Number(r.paid_shipments || 0)
    const seaCbm = Number(r.sea_cbm || 0)
    const airKg = Number(r.air_kg || 0)
    const verified = paidShipments > 0
    return {
      id: Number(r.referred_user_id),
      displayName: maskCustomerName(r.first_name, r.last_name),
      joinedAt: new Date(r.created_at).toISOString(),
      verified,
      paidShipments,
      seaCbm: Number(seaCbm.toFixed(2)),
      airKg: Number(airKg.toFixed(1)),
      bonusEarnedNgn: verified ? settings.base_referral_bonus_ngn : 0,
    }
  })

  const bonuses = computeReferralBonuses({
    totalSignups: referrals.length,
    referredShippers: referrals.map((r) => ({ seaCbm: r.seaCbm, paidShipments: r.paidShipments })),
    alreadyPaidBonusNgn: Number(payoutsRes.rows[0]?.total_paid ?? 0),
    settings,
  })

  const milestones = buildLoyaltyMilestones(bonuses.verifiedReferrals, settings)

  const spotlights: SpotlightItem[] = spotlightsRes.rows.map((s) => ({
    userId: Number(s.user_id),
    businessName: s.business_name,
    tagline: s.tagline,
    memberCode: s.code || "",
    tierLabel: computeLoyaltyTier(Number(s.all_kg), Number(s.all_cbm), settings).label,
    featured: true,
    updatedAt: new Date(s.updated_at).toISOString(),
  }))

  return {
    memberCode,
    displayName: `${userRow?.first_name ?? ""} ${userRow?.last_name ?? ""}`.trim() || "Customer",
    year: targetYear,
    tier,
    volume: {
      monthCbm: Number(Number(v?.month_cbm ?? 0).toFixed(2)),
      monthKg: Number(Number(v?.month_kg ?? 0).toFixed(1)),
      monthShipments: Number(v?.month_shipments ?? 0),
      yearCbm: Number(yearCbm.toFixed(2)),
      yearKg: Number(yearKg.toFixed(1)),
      yearShipments: Number(v?.year_shipments ?? 0),
      yearSpendNgn: Number(v?.year_spend ?? 0),
      allCbm: Number(Number(v?.all_cbm ?? 0).toFixed(2)),
      allKg: Number(Number(v?.all_kg ?? 0).toFixed(1)),
      allShipments: Number(v?.all_shipments ?? 0),
      allSpendNgn: Number(v?.all_spend ?? 0),
    },
    bonuses,
    milestones,
    referrals,
    settings,
    ownSpotlight: ownSpotlightRes.rows[0]
      ? {
          businessName: ownSpotlightRes.rows[0].business_name,
          tagline: ownSpotlightRes.rows[0].tagline,
          featured: Boolean(ownSpotlightRes.rows[0].featured),
        }
      : null,
    spotlights,
  }
}

export async function getAdminLoyaltyLeaderboard(params: {
  scope?: "all" | "year" | "month"
  period?: string | null
  sortBy?: "cbm" | "kg" | "shipments" | "spend" | "referrals"
}) {
  await ensureLoyaltyTables()
  const settings = await getLoyaltySettings()
  const scope = params.scope || "year"
  const now = new Date()
  const currentYear = String(now.getUTCFullYear())
  const currentMonth = now.toISOString().slice(0, 7)

  let periodKey = "all"
  let shipmentDateFilter = ""
  const queryParams: unknown[] = []

  if (scope === "year") {
    const yearStr = params.period && /^\d{4}$/.test(params.period) ? params.period : currentYear
    periodKey = yearStr
    queryParams.push(Number(yearStr))
    shipmentDateFilter = `AND EXTRACT(YEAR FROM s.created_at) = $${queryParams.length}`
  } else if (scope === "month") {
    const monthStr =
      params.period && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.period)
        ? params.period
        : currentMonth
    periodKey = monthStr
    queryParams.push(`${monthStr}-01`)
    shipmentDateFilter = `AND s.created_at >= $${queryParams.length}::date AND s.created_at < ($${queryParams.length}::date + INTERVAL '1 month')`
  }

  const [rowsRes, payoutsRes, spotlightsRes] = await Promise.all([
    pool.query<{
      user_id: number
      first_name: string | null
      last_name: string | null
      email: string
      phone: string | null
      code: string | null
      paid_shipments: string
      sea_cbm: string
      air_kg: string
      total_spend: string
      total_signups: string
      verified_referrals: string
      qualifying_1_2_cbm: string
      qualifying_5_10_cbm: string
    }>(
      `
      WITH shipment_stats AS (
        SELECT
          s.user_id,
          COUNT(*)::int AS paid_shipments,
          COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS sea_cbm,
          COALESCE(SUM(${KG_EXPR}), 0)::numeric AS air_kg,
          COALESCE(SUM(COALESCE(s.total_cost, 0)), 0)::numeric AS total_spend
        FROM shipments s
        WHERE ${PAID_SHIPMENT_EXPR}
          ${shipmentDateFilter}
        GROUP BY s.user_id
      ),
      ref_ship AS (
        SELECT
          s.user_id,
          COUNT(*)::int AS paid_shipments,
          COALESCE(SUM(${CBM_EXPR}), 0)::numeric AS sea_cbm
        FROM shipments s
        WHERE ${PAID_SHIPMENT_EXPR}
        GROUP BY s.user_id
      ),
      ref_stats AS (
        SELECT
          r.referrer_user_id AS user_id,
          COUNT(*)::int AS total_signups,
          COUNT(*) FILTER (WHERE COALESCE(rs.paid_shipments, 0) > 0)::int AS verified_referrals,
          COUNT(*) FILTER (WHERE COALESCE(rs.sea_cbm, 0) >= ${Number(settings.volume_bonus_tier1_min_cbm)})::int AS qualifying_1_2_cbm,
          COUNT(*) FILTER (WHERE COALESCE(rs.sea_cbm, 0) >= ${Number(settings.volume_bonus_tier2_min_cbm)})::int AS qualifying_5_10_cbm
        FROM customer_referrals r
        LEFT JOIN ref_ship rs ON rs.user_id = r.referred_user_id
        GROUP BY r.referrer_user_id
      )
      SELECT
        u.id AS user_id,
        u.first_name,
        u.last_name,
        u.email,
        u.phone,
        c.code,
        COALESCE(ss.paid_shipments, 0)::int AS paid_shipments,
        COALESCE(ss.sea_cbm, 0)::numeric AS sea_cbm,
        COALESCE(ss.air_kg, 0)::numeric AS air_kg,
        COALESCE(ss.total_spend, 0)::numeric AS total_spend,
        COALESCE(rs.total_signups, 0)::int AS total_signups,
        COALESCE(rs.verified_referrals, 0)::int AS verified_referrals,
        COALESCE(rs.qualifying_1_2_cbm, 0)::int AS qualifying_1_2_cbm,
        COALESCE(rs.qualifying_5_10_cbm, 0)::int AS qualifying_5_10_cbm
      FROM users u
      LEFT JOIN customers c ON c.user_id = u.id
      LEFT JOIN shipment_stats ss ON ss.user_id = u.id
      LEFT JOIN ref_stats rs ON rs.user_id = u.id
      WHERE u.role = 'customer'
        AND (COALESCE(ss.paid_shipments, 0) > 0 OR COALESCE(rs.total_signups, 0) > 0)
      `,
      queryParams,
    ),
    pool.query<{
      user_id: number
      total_paid: string
      latest_note: string | null
      latest_marked_at: string | null
    }>(
      `
      SELECT
        user_id,
        COALESCE(SUM(amount_ngn), 0)::numeric AS total_paid,
        (ARRAY_AGG(admin_note ORDER BY marked_at DESC))[1] AS latest_note,
        MAX(marked_at) AS latest_marked_at
      FROM loyalty_reward_payouts
      WHERE status IN ('paid', 'claimed')
      GROUP BY user_id
      `,
    ),
    pool.query<{
      user_id: number
      business_name: string
      tagline: string | null
      featured: boolean
      updated_at: string
      code: string | null
      first_name: string | null
      last_name: string | null
    }>(
      `
      SELECT sp.user_id, sp.business_name, sp.tagline, sp.featured, sp.updated_at, c.code, u.first_name, u.last_name
      FROM loyalty_spotlights sp
      JOIN users u ON u.id = sp.user_id
      LEFT JOIN customers c ON c.user_id = sp.user_id
      ORDER BY sp.featured DESC, sp.updated_at DESC
      `,
    ),
  ])

  const paidMap = new Map(
    payoutsRes.rows.map((p) => [
      Number(p.user_id),
      {
        totalPaid: Number(p.total_paid || 0),
        latestNote: p.latest_note,
        latestMarkedAt: p.latest_marked_at ? new Date(p.latest_marked_at).toISOString() : null,
      },
    ]),
  )

  const leaderboard = rowsRes.rows.map((r) => {
    const seaCbm = Number(r.sea_cbm || 0)
    const airKg = Number(r.air_kg || 0)
    const paidShipments = Number(r.paid_shipments || 0)
    const totalSpendNgn = Number(r.total_spend || 0)
    const verifiedReferrals = Number(r.verified_referrals || 0)
    const q1 = Number(r.qualifying_1_2_cbm || 0)
    const q2 = Number(r.qualifying_5_10_cbm || 0)

    const baseBonusNgn = verifiedReferrals * settings.base_referral_bonus_ngn
    let volumeBonusNgn = 0
    if (q2 >= settings.volume_bonus_ref_count) {
      volumeBonusNgn = settings.volume_bonus_tier2_amount_ngn
    } else if (q1 >= settings.volume_bonus_ref_count) {
      volumeBonusNgn = settings.volume_bonus_tier1_amount_ngn
    }
    const earnedBonusNgn = baseBonusNgn + volumeBonusNgn
    const payout = paidMap.get(Number(r.user_id))
    const paidBonusNgn = payout?.totalPaid ?? 0
    const pendingBonusNgn = Math.max(0, earnedBonusNgn - paidBonusNgn)
    const tier = computeLoyaltyTier(airKg, seaCbm, settings)

    return {
      userId: Number(r.user_id),
      name: `${r.first_name ?? ""} ${r.last_name ?? ""}`.trim() || r.email,
      email: r.email,
      phone: r.phone || "",
      code: r.code || "",
      tier: tier.label,
      tierKey: tier.key,
      tierColor: tier.badgeColor,
      tierBg: tier.badgeBg,
      paidShipments,
      seaCbm: Number(seaCbm.toFixed(2)),
      airKg: Number(airKg.toFixed(1)),
      totalSpendNgn: Number(totalSpendNgn.toFixed(2)),
      totalSignups: Number(r.total_signups || 0),
      verifiedReferrals,
      qualifying1to2CbmCount: q1,
      qualifying5to10CbmCount: q2,
      baseBonusNgn,
      volumeBonusNgn,
      earnedBonusNgn,
      paidBonusNgn,
      pendingBonusNgn,
      latestPayoutNote: payout?.latestNote ?? null,
      latestPayoutAt: payout?.latestMarkedAt ?? null,
    }
  })

  const sortBy = params.sortBy || "cbm"
  leaderboard.sort((a, b) => {
    if (sortBy === "kg") return b.airKg - a.airKg || b.seaCbm - a.seaCbm
    if (sortBy === "shipments") return b.paidShipments - a.paidShipments || b.totalSpendNgn - a.totalSpendNgn
    if (sortBy === "spend") return b.totalSpendNgn - a.totalSpendNgn
    if (sortBy === "referrals") return b.verifiedReferrals - a.verifiedReferrals || b.earnedBonusNgn - a.earnedBonusNgn
    return b.seaCbm - a.seaCbm || b.airKg - a.airKg
  })

  const summary = {
    totalActiveCustomers: leaderboard.length,
    totalSeaCbm: Number(leaderboard.reduce((s, r) => s + r.seaCbm, 0).toFixed(2)),
    totalAirKg: Number(leaderboard.reduce((s, r) => s + r.airKg, 0).toFixed(1)),
    totalVerifiedReferrals: leaderboard.reduce((s, r) => s + r.verifiedReferrals, 0),
    totalPendingBonusNgn: leaderboard.reduce((s, r) => s + r.pendingBonusNgn, 0),
    totalPaidBonusNgn: leaderboard.reduce((s, r) => s + r.paidBonusNgn, 0),
  }

  return {
    scope,
    periodKey,
    settings,
    summary,
    leaderboard,
    spotlights: spotlightsRes.rows.map((s) => ({
      userId: Number(s.user_id),
      customerName: `${s.first_name ?? ""} ${s.last_name ?? ""}`.trim(),
      memberCode: s.code || "",
      businessName: s.business_name,
      tagline: s.tagline,
      featured: Boolean(s.featured),
      updatedAt: new Date(s.updated_at).toISOString(),
    })),
  }
}
