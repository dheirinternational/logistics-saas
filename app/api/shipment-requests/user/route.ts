export const dynamic = "force-dynamic"
export const revalidate = 0

import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { ensurePricingBreakdownColumns } from "@/lib/shipments/breakdownDb"
import { NextResponse } from "next/server"

export async function GET(){
    try{
        const session = await getSession()
        
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        await ensurePricingBreakdownColumns()

        const res = await pool.query(`
            SELECT * FROM shipment_requests
                WHERE user_id = $1
            ORDER BY id DESC
        `, [session.user_id])

        return NextResponse.json(
            {
                success: true,
                data: res.rows
            },
            {
                headers: {
                    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
                },
            }
        )

    }
    catch(err){
        console.error("Error Fetching Shipment Requests", err)
        return NextResponse.json({
            success: false,
            message: "Something went wrong"
        }, {status: 500})
    }
}