export const dynamic = "force-dynamic"
export const revalidate = 0

import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { syncAutomaticShipmentStatuses } from "@/lib/shipments/autoStatus"
import { ensurePricingBreakdownColumns } from "@/lib/shipments/breakdownDb"
import { ensureShipmentTimestampColumns } from "@/lib/shipments/sortingDb"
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
        await ensureShipmentTimestampColumns()
        await syncAutomaticShipmentStatuses()

        const res = await pool.query(`
            SELECT 
              s.*,
              w_origin.name as origin_warehouse_name,
              w_dest.name as destination_warehouse_name,
              p.status as payment_status
            FROM shipments s
            LEFT JOIN warehouses w_origin ON s.origin_warehouse_id = w_origin.id
            LEFT JOIN warehouses w_dest ON s.destination_warehouse_id = w_dest.id
            LEFT JOIN LATERAL (
              SELECT status
              FROM payments
              WHERE shipment_tracking_number = s.tracking_number
              ORDER BY (status = 'paid') DESC, (status = 'awaiting_confirmation') DESC, created_at DESC
              LIMIT 1
            ) p ON true
            WHERE s.user_id = $1
            ORDER BY COALESCE(s.status_updated_at, s.updated_at, s.created_at) DESC, s.id DESC
        `, [session.user_id])

        const shipmentIds = res.rows.map(r => Number(r.id))
        const imagesMap: Record<number, { id?: number; image_url: string; imageUrl: string; media_type: string; mediaType: string; media_asset_id?: number | null }[]> = {}
        
        if (shipmentIds.length > 0) {
            const imagesRes = await pool.query(
                `SELECT id, shipment_id, image_url, media_type, media_asset_id 
                 FROM shipment_images 
                 WHERE shipment_id = ANY($1)
                 ORDER BY id ASC`,
                [shipmentIds]
            )
            for (const r of imagesRes.rows) {
                const sid = Number(r.shipment_id)
                if (!imagesMap[sid]) {
                    imagesMap[sid] = []
                }
                const mType = r.media_type || (/\.(mp4|webm|mov)$/i.test(r.image_url) ? "video" : "photo")
                imagesMap[sid].push({
                    id: Number(r.id),
                    image_url: r.image_url,
                    imageUrl: r.image_url,
                    media_type: mType,
                    mediaType: mType,
                    media_asset_id: r.media_asset_id ? Number(r.media_asset_id) : null,
                })
            }
        }

        const data = res.rows.map(row => ({
            ...row,
            images: imagesMap[Number(row.id)] ?? []
        }))

        return NextResponse.json(
            {
                success: true,
                data
            },
            {
                headers: {
                    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
                },
            }
        )

    }

    catch(err){
        console.error("Error Fetching User Shipments", err)
        return NextResponse.json({
            success: false,
            message: "Something went wrong"
        }, {status: 500})
    }
}