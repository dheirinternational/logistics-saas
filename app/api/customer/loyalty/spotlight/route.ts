import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { ensureLoyaltyTables } from "@/lib/loyalty/loyaltyDb"
import { NextRequest, NextResponse } from "next/server"

export async function POST(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    }

    await ensureLoyaltyTables()
    const body = await req.json()
    const businessName = String(body.business_name ?? "").trim().slice(0, 80)
    const tagline = String(body.tagline ?? "").trim().slice(0, 140) || null

    if (!businessName) {
      return NextResponse.json(
        { success: false, message: "Business name is required" },
        { status: 400 },
      )
    }

    const res = await pool.query(
      `
      INSERT INTO loyalty_spotlights (user_id, business_name, tagline, updated_at)
      VALUES ($1, $2, $3, NOW())
      ON CONFLICT (user_id) DO UPDATE
        SET business_name = EXCLUDED.business_name,
            tagline = EXCLUDED.tagline,
            updated_at = NOW()
      RETURNING business_name, tagline, featured
      `,
      [session.user_id, businessName, tagline],
    )

    return NextResponse.json({
      success: true,
      message: "Spotlight profile saved. Admin will review and feature it.",
      data: {
        businessName: res.rows[0].business_name,
        tagline: res.rows[0].tagline,
        featured: Boolean(res.rows[0].featured),
      },
    })
  } catch (err) {
    console.error("POST /api/customer/loyalty/spotlight error:", err)
    return NextResponse.json(
      { success: false, message: "Could not save spotlight profile" },
      { status: 500 },
    )
  }
}
