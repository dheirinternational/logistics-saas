import { ensureAnnouncementColumns } from "@/lib/announcements/announcementDb"
import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { sendPushToAllCustomers } from "@/lib/notifications/push"
import { isAdminOrStaff } from "@/lib/rbac/permissions"
import { NextRequest, NextResponse } from "next/server"


export async function GET(){
    try{
        await ensureAnnouncementColumns()

        const res = await pool.query(`
          SELECT
            id,
            title,
            message,
            image_url,
            highlight_text,
            is_popup,
            badge_label,
            created_at,
            updated_at
          FROM announcements
          ORDER BY created_at DESC, id DESC
        `)

        return NextResponse.json({
            success: true,
            message: "Announcements successfully retrieved from database",
            data: res.rows
        }, {
            headers: {
                "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate"
            }
        })
    }
    catch(err){
        console.error("Internal Server Error, Retrieving Announcements", err)
        return NextResponse.json({
            success: false,
            message: "Internal Server Error, Retrieving Announcements"
        }, { status: 500 })
    }
}


export async function POST(req: NextRequest){
    try{

        const session = await getSession()
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        if(!isAdminOrStaff(session)){
            return NextResponse.json({
                success: false,
                message: "Forbidden"
            }, {status: 403})
        }

        await ensureAnnouncementColumns()

        const {
            title,
            message,
            image_url,
            highlight_text,
            is_popup,
            badge_label,
        } = await req.json()

        const cleanTitle = String(title ?? "").trim()
        const cleanMessage = String(message ?? "").trim()
        const cleanImageUrl = typeof image_url === "string" && image_url.trim() ? image_url.trim() : null
        const cleanHighlight = typeof highlight_text === "string" && highlight_text.trim() ? highlight_text.trim() : null
        const popupFlag = is_popup === undefined ? true : Boolean(is_popup)
        const cleanBadge =
            typeof badge_label === "string" && badge_label.trim()
                ? badge_label.trim().slice(0, 40)
                : "Notice"

        if (!cleanTitle || (!cleanMessage && !cleanImageUrl)) {
            return NextResponse.json({
                success: false,
                message: "Title and a message or price sheet image are required"
            }, { status: 400 })
        }

        const inserted = await pool.query<{ id: number; created_at: string; updated_at: string }>(`
            INSERT INTO announcements (title, message, image_url, highlight_text, is_popup, badge_label, updated_at)
            VALUES ($1, $2, $3, $4, $5, $6, NOW())
            RETURNING id, created_at, updated_at
        `, [cleanTitle, cleanMessage, cleanImageUrl, cleanHighlight, popupFlag, cleanBadge])

        await sendPushToAllCustomers({
            title: cleanTitle || "New Announcement",
            body: cleanMessage || cleanHighlight || "New notice posted on the DHEIR Notice Board.",
            data: {
                route: "/notifications",
                type: "announcement",
                announcementId: inserted.rows[0]?.id ? String(inserted.rows[0].id) : undefined,
            },
        })

        return NextResponse.json({
            success: true,
            message: "Announcement Successfully Added to Database",
            data: {
                id: inserted.rows[0]?.id,
                title: cleanTitle,
                message: cleanMessage,
                image_url: cleanImageUrl,
                highlight_text: cleanHighlight,
                is_popup: popupFlag,
                badge_label: cleanBadge,
                created_at: inserted.rows[0]?.created_at,
                updated_at: inserted.rows[0]?.updated_at,
            }
        })

    }
    catch(err){
        console.error("Internal Server Error, Creating Announcements", err)
        return NextResponse.json({
            success: false,
            message: "Internal Server Error, Creating Announcements"
        }, { status: 500 })
    }

}


export async function PUT(req: NextRequest){
    try{

        const session = await getSession()
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        if(!isAdminOrStaff(session)){
            return NextResponse.json({
                success: false,
                message: "Forbidden"
            }, {status: 403})
        }

        await ensureAnnouncementColumns()

        const {
            id,
            title,
            message,
            image_url,
            highlight_text,
            is_popup,
            badge_label,
        } = await req.json()

        const cleanTitle = String(title ?? "").trim()
        const cleanMessage = String(message ?? "").trim()
        const cleanImageUrl = typeof image_url === "string" && image_url.trim() ? image_url.trim() : null
        const cleanHighlight = typeof highlight_text === "string" && highlight_text.trim() ? highlight_text.trim() : null
        const popupFlag = is_popup === undefined ? true : Boolean(is_popup)
        const cleanBadge =
            typeof badge_label === "string" && badge_label.trim()
                ? badge_label.trim().slice(0, 40)
                : "Notice"

        if (!id || !cleanTitle || (!cleanMessage && !cleanImageUrl)) {
            return NextResponse.json({
                success: false,
                message: "ID, title, and message or image are required"
            }, { status: 400 })
        }

        await pool.query(`
          UPDATE announcements 
            SET 
                title = $1,
                message = $2,
                image_url = $3,
                highlight_text = $4,
                is_popup = $5,
                badge_label = $6,
                updated_at = NOW()
            WHERE id = $7
        `, [cleanTitle, cleanMessage, cleanImageUrl, cleanHighlight, popupFlag, cleanBadge, id])

        return NextResponse.json({
            success: true,
            message: "Successfully edited Announcement data"
        })

    }
    catch(err){
        console.error("Internal Server Error, Creating Announcement", err)
        return NextResponse.json({
            success: false,
            message: "Internal Server Error, Creating Announcement"
        }, { status: 500 })
    }
}




export async function DELETE(req: NextRequest){
    try{
        const session = await getSession()
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        if(!isAdminOrStaff(session)){
            return NextResponse.json({
                success: false,
                message: "Forbidden"
            }, {status: 403})
        }


        const {id} = await req.json()

        await pool.query(`
            DELETE FROM announcements 
            WHERE id = $1
        `, [id])

        return NextResponse.json({
            success: true,
            message: "Successfully Deleted announcement"
        })

    }
    catch(err){
        console.error("Internal Server Error, Deleting Announcement", err)
        return NextResponse.json({
            success: false,
            message: "Internal Server Error, Deleting Announcements"
        })
    }
}