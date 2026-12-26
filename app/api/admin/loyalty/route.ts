import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { ensureLoyaltyTables } from "@/lib/loyalty/loyaltyDb"
import { getAdminLoyaltyLeaderboard } from "@/lib/loyalty/loyaltyEngine"
import { isSuperAdmin } from "@/lib/rbac/permissions"
import { NextRequest, NextResponse } from "next/server"

function csvEscape(value: string | number | null | undefined): string {
  const s = String(value ?? "")
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`
  }
  return s
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    }
    if (!isSuperAdmin(session)) {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    }

    const sp = req.nextUrl.searchParams
    const scopeRaw = sp.get("scope") || "year"
    const scope: "all" | "year" | "month" =
      scopeRaw === "all" || scopeRaw === "month" ? scopeRaw : "year"
    const period = sp.get("period")
    const sortRaw = sp.get("sortBy") || "cbm"
    const sortBy: "cbm" | "kg" | "shipments" | "spend" | "referrals" =
      sortRaw === "kg" || sortRaw === "shipments" || sortRaw === "spend" || sortRaw === "referrals"
        ? sortRaw
        : "cbm"

    const data = await getAdminLoyaltyLeaderboard({ scope, period, sortBy })

    if (sp.get("csv") === "1") {
      const headers = [
        "Customer Code",
        "Name",
        "Email",
        "Phone",
        "Tier",
        "Paid Shipments",
        "Sea CBM",
        "Air KG",
        "Total Spend (NGN)",
        "Verified Referrals",
        "Referrals >= 1 CBM",
        "Referrals >= 5 CBM",
        "Earned Bonus (NGN)",
        "Paid Bonus (NGN)",
        "Pending Bonus (NGN)",
      ]
      const lines = [
        headers.join(","),
        ...data.leaderboard.map((r) =>
          [
            r.code,
            r.name,
            r.email,
            r.phone,
            r.tier,
            r.paidShipments,
            r.seaCbm,
            r.airKg,
            r.totalSpendNgn,
            r.verifiedReferrals,
            r.qualifying1to2CbmCount,
            r.qualifying5to10CbmCount,
            r.earnedBonusNgn,
            r.paidBonusNgn,
            r.pendingBonusNgn,
          ]
            .map(csvEscape)
            .join(","),
        ),
      ]

      return new NextResponse(lines.join("\n"), {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="dheir-loyalty-${data.periodKey}.csv"`,
          "Cache-Control": "no-store",
        },
      })
    }

    return NextResponse.json(
      { success: true, data },
      { headers: { "Cache-Control": "no-store" } },
    )
  } catch (err) {
    console.error("GET /api/admin/loyalty error:", err)
    return NextResponse.json(
      { success: false, message: "Could not load loyalty leaderboard" },
      { status: 500 },
    )
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    }
    if (!isSuperAdmin(session)) {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    }

    await ensureLoyaltyTables()
    const body = await req.json()
    const action = String(body.action || "")

    if (action === "update_settings") {
      const s = body.settings ?? {}
      await pool.query(
        `
        UPDATE loyalty_settings
        SET
          base_referral_bonus_ngn = COALESCE($1, base_referral_bonus_ngn),
          volume_bonus_ref_count = COALESCE($2, volume_bonus_ref_count),
          volume_bonus_tier1_amount_ngn = COALESCE($3, volume_bonus_tier1_amount_ngn),
          volume_bonus_tier2_amount_ngn = COALESCE($4, volume_bonus_tier2_amount_ngn),
          silver_min_kg = COALESCE($5, silver_min_kg),
          silver_min_cbm = COALESCE($6, silver_min_cbm),
          gold_min_kg = COALESCE($7, gold_min_kg),
          gold_min_cbm = COALESCE($8, gold_min_cbm),
          vip_min_kg = COALESCE($9, vip_min_kg),
          vip_min_cbm = COALESCE($10, vip_min_cbm),
          milestone_1_label = COALESCE($11, milestone_1_label),
          milestone_3_label = COALESCE($12, milestone_3_label),
          milestone_5_label = COALESCE($13, milestone_5_label),
          milestone_10_label = COALESCE($14, milestone_10_label),
          milestone_20_label = COALESCE($15, milestone_20_label),
          updated_at = NOW()
        WHERE id = 1
        `,
        [
          s.base_referral_bonus_ngn != null ? Number(s.base_referral_bonus_ngn) : null,
          s.volume_bonus_ref_count != null ? Math.round(Number(s.volume_bonus_ref_count)) : null,
          s.volume_bonus_tier1_amount_ngn != null ? Number(s.volume_bonus_tier1_amount_ngn) : null,
          s.volume_bonus_tier2_amount_ngn != null ? Number(s.volume_bonus_tier2_amount_ngn) : null,
          s.silver_min_kg != null ? Number(s.silver_min_kg) : null,
          s.silver_min_cbm != null ? Number(s.silver_min_cbm) : null,
          s.gold_min_kg != null ? Number(s.gold_min_kg) : null,
          s.gold_min_cbm != null ? Number(s.gold_min_cbm) : null,
          s.vip_min_kg != null ? Number(s.vip_min_kg) : null,
          s.vip_min_cbm != null ? Number(s.vip_min_cbm) : null,
          s.milestone_1_label ? String(s.milestone_1_label).trim() : null,
          s.milestone_3_label ? String(s.milestone_3_label).trim() : null,
          s.milestone_5_label ? String(s.milestone_5_label).trim() : null,
          s.milestone_10_label ? String(s.milestone_10_label).trim() : null,
          s.milestone_20_label ? String(s.milestone_20_label).trim() : null,
        ],
      )
      return NextResponse.json({ success: true, message: "Loyalty settings updated" })
    }

    if (action === "record_payout") {
      const userId = Number(body.user_id)
      const amountNgn = Number(body.amount_ngn)
      const periodKey = String(body.period_key || "all").trim()
      const rewardType = String(body.reward_type || "referral_bonus").trim()
      const adminNote = String(body.admin_note || "").trim() || null

      if (!Number.isFinite(userId) || userId <= 0 || !Number.isFinite(amountNgn) || amountNgn < 0) {
        return NextResponse.json(
          { success: false, message: "Valid user_id and amount_ngn are required" },
          { status: 400 },
        )
      }

      await pool.query(
        `
        INSERT INTO loyalty_reward_payouts (
          user_id, period_key, reward_type, amount_ngn, status, admin_note, marked_by, marked_at
        )
        VALUES ($1, $2, $3, $4, 'paid', $5, $6, NOW())
        ON CONFLICT (user_id, period_key, reward_type) DO UPDATE
          SET amount_ngn = EXCLUDED.amount_ngn,
              status = 'paid',
              admin_note = COALESCE(EXCLUDED.admin_note, loyalty_reward_payouts.admin_note),
              marked_by = EXCLUDED.marked_by,
              marked_at = NOW()
        `,
        [userId, periodKey, rewardType, amountNgn, adminNote, session.user_id],
      )

      return NextResponse.json({ success: true, message: "Reward / bonus marked as paid" })
    }

    if (action === "toggle_spotlight") {
      const userId = Number(body.user_id)
      const featured = Boolean(body.featured)
      if (!Number.isFinite(userId) || userId <= 0) {
        return NextResponse.json({ success: false, message: "Invalid user_id" }, { status: 400 })
      }
      await pool.query(
        `UPDATE loyalty_spotlights SET featured = $1, updated_at = NOW() WHERE user_id = $2`,
        [featured, userId],
      )
      return NextResponse.json({
        success: true,
        message: featured ? "Featured on Business Spotlight Wall" : "Removed from Spotlight Wall",
      })
    }

    return NextResponse.json({ success: false, message: "Unsupported action" }, { status: 400 })
  } catch (err) {
    console.error("PATCH /api/admin/loyalty error:", err)
    return NextResponse.json(
      { success: false, message: "Could not update loyalty record" },
      { status: 500 },
    )
  }
}
