import { ensureAnnouncementColumns } from "@/lib/announcements/announcementDb"
import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { NextRequest, NextResponse } from "next/server"


export async function GET(req: NextRequest, {params}: {params: Promise<{id: string}>}){

    try{
        const session = await getSession()
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        await ensureAnnouncementColumns()
        const {id} = await params

        const res = await pool.query(`
          SELECT id, title, message, image_url, highlight_text, is_popup, badge_label, created_at, updated_at
          FROM announcements 
          WHERE id = $1
        `, [id])

        return NextResponse.json({
            success: true,
            message: "Announcement successfully retrieved from Database",
            data: res.rows[0]
        })
    }
    catch(err){
        console.error("Internal Server Error, Retrieving Announcements", err)
        return NextResponse.json({
            success: false,
            message: "Internal Server Error, Retrieving Announcements"
        })
    }
}