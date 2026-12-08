import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { ensurePricingBreakdownColumns } from "@/lib/shipments/breakdownDb"
import { NextResponse } from "next/server"

export async function GET(req: Request){
    try{
        const session = await getSession()
    
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        const { user_id } = session

        await ensurePricingBreakdownColumns()

        const res = await pool.query(`
            SELECT 
              p.*,
              CASE
                WHEN p.status IN ('pending', 'awaiting_confirmation') AND s.total_cost IS NOT NULL AND s.total_cost > 0
                  THEN s.total_cost
                ELSE p.amount
              END as amount,
              CASE
                WHEN s.paid_for = true AND p.status = 'pending'
                  THEN 'paid'
                ELSE p.status
              END as status,
              s.channel as shipment_channel,
              s.total_weight as shipment_weight,
              s.total_weight_unit as shipment_weight_unit,
              s.shipment_note as shipment_note,
              s.admin_reply as admin_reply,
              s.air_gz_weight,
              s.air_gz_weight_unit,
              s.air_gz_cost,
              s.air_gz_pieces,
              s.air_gz_expected_arrival_date,
              s.air_hk_weight,
              s.air_hk_weight_unit,
              s.air_hk_cost,
              s.air_hk_pieces,
              s.air_hk_expected_arrival_date,
              s.sea_weight,
              s.sea_weight_unit,
              s.sea_cost,
              s.sea_pieces,
              s.sea_expected_arrival_date,
              s.pricing_breakdown,
              s.package_ids as shipment_package_ids,
              w_origin.name as origin_warehouse_name,
              w_dest.name as destination_warehouse_name
            FROM payments p
            LEFT JOIN shipments s ON p.shipment_tracking_number = s.tracking_number
            LEFT JOIN warehouses w_origin ON s.origin_warehouse_id = w_origin.id
            LEFT JOIN warehouses w_dest ON s.destination_warehouse_id = w_dest.id
            WHERE p.user_id = $1
            ORDER BY p.created_at DESC
        `, [user_id])   
        
        return NextResponse.json({
            success: true,
            data: res.rows
        }, {
            headers: {
                "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate"
            }
        })  
    }
    catch(err){
        console.error("Error Fetching Payments", err)
        return NextResponse.json({
            success: false,
            message: "Something went wrong"
        }, {status: 500})
    }
}