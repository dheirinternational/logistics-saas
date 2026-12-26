import { getSession } from "@/lib/db/session"
import { getCustomerLoyaltySummary } from "@/lib/loyalty/loyaltyEngine"
import { NextRequest, NextResponse } from "next/server"

export async function GET(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    }

    const yearRaw = req.nextUrl.searchParams.get("year")
    const year = yearRaw ? Number(yearRaw) : undefined
    const data = await getCustomerLoyaltySummary(session.user_id, year)

    return NextResponse.json(
      { success: true, data },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      },
    )
  } catch (err) {
    console.error("GET /api/customer/loyalty error:", err)
    return NextResponse.json(
      { success: false, message: "Could not load loyalty summary" },
      { status: 500 },
    )
  }
}
