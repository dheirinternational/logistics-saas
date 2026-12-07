export const dynamic = "force-dynamic"
export const revalidate = 0

import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { notifyTelegramShipmentRequest } from "@/lib/notifications/telegram"
import { isAdminOrStaff } from "@/lib/rbac/permissions"
import { ensurePricingBreakdownColumns } from "@/lib/shipments/breakdownDb"
import { parseShipmentPackageIds } from "@/lib/shipments/syncShipmentPackages"
import { NextRequest, NextResponse } from "next/server"
import type { PoolClient } from "pg"
import { Resend } from "resend"

const resend = new Resend(process.env.RESEND_API_KEY)

export async function POST(req: NextRequest){
    let client: PoolClient | null = null
    try{
        const session = await getSession()
        
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        const body = await req.json()

        const {customer_code, package_ids, channel, wrapping, payment_time, customer_note, packaging, total_weight, total_weight_unit, admin_created_for_user_id} = body

        const normalizedPkgIds = Array.from(new Set(parseShipmentPackageIds(package_ids)))
        if (normalizedPkgIds.length === 0) {
            return NextResponse.json(
                { success: false, message: "At least one stored package must be selected." },
                { status: 400 }
            )
        }

        const effectivePaymentTime =
            channel === "air" || channel === "express" ? "pay_before_shipment" : payment_time

        const inferredUnit = channel === "sea" ? "cbm" : "kg"
        const unit = (total_weight_unit ?? inferredUnit) as string
        if (!["kg", "cbm"].includes(unit)) {
            return NextResponse.json({ success: false, message: "Invalid weight unit" }, { status: 400 })
        }

        const isAdmin = isAdminOrStaff(session)
        let user_id = Number(session.user_id)
        if (isAdmin && admin_created_for_user_id) {
            const targetUid = Number(admin_created_for_user_id)
            if (Number.isFinite(targetUid) && targetUid > 0) {
                user_id = targetUid
            }
        }

        client = await pool.connect()
        await client.query("BEGIN")

        const pkgCheckRes = await client.query<{ id: string; user_id: number; status: string }>(
            `
            SELECT id, user_id, status
            FROM packages
            WHERE id = ANY($1::bigint[])
            FOR UPDATE
            `,
            [normalizedPkgIds]
        )

        if (pkgCheckRes.rows.length !== normalizedPkgIds.length) {
            await client.query("ROLLBACK")
            client.release()
            client = null
            return NextResponse.json(
                { success: false, message: "One or more selected packages could not be found." },
                { status: 404 }
            )
        }

        const foreignPkg = pkgCheckRes.rows.find((row) => Number(row.user_id) !== user_id)
        if (foreignPkg) {
            await client.query("ROLLBACK")
            client.release()
            client = null
            return NextResponse.json(
                { success: false, message: "Forbidden: one or more packages belong to another account." },
                { status: 403 }
            )
        }

        const unavailablePkg = pkgCheckRes.rows.find((row) => row.status !== "stored")
        if (unavailablePkg) {
            await client.query("ROLLBACK")
            client.release()
            client = null
            return NextResponse.json(
                { success: false, message: "One or more selected packages are already requested or shipped." },
                { status: 409 }
            )
        }

        const existingReqRes = await client.query(
            `
            SELECT id
            FROM shipment_requests
            WHERE status IN ('pending', 'vetted')
              AND package_ids && $1::bigint[]
            LIMIT 1
            FOR UPDATE
            `,
            [normalizedPkgIds]
        )

        if (existingReqRes.rows.length > 0) {
            await client.query("ROLLBACK")
            client.release()
            client = null
            return NextResponse.json(
                { success: false, message: "A shipment request already exists for one or more selected packages." },
                { status: 409 }
            )
        }

        const res = await client.query(`
            INSERT INTO shipment_requests (
                user_id,
                customer_code,
                package_ids,
                channel,
                payment_time,
                customer_note,
                packaging,
                total_weight,
                total_weight_unit
            )
            VALUES (
                $1, $2, $3::bigint[], $4, $5, $6, $7, $8, $9
            )
            RETURNING *     
        `, [user_id, customer_code, normalizedPkgIds, channel, effectivePaymentTime, customer_note, packaging, total_weight ?? null, unit])

        const updateRes = await client.query(`
            UPDATE packages
                SET status = 'requested_for'
                WHERE id = ANY($1::bigint[])
                  AND user_id = $2
                  AND status = 'stored'
        `, [normalizedPkgIds, user_id])

        if (updateRes.rowCount !== normalizedPkgIds.length) {
            await client.query("ROLLBACK")
            client.release()
            client = null
            return NextResponse.json(
                { success: false, message: "Package availability changed. Please refresh and try again." },
                { status: 409 }
            )
        }

        await client.query("COMMIT")
        client.release()
        client = null

        const createdRequest = res.rows[0]


        const userRes = await pool.query(
            `
            SELECT email
            FROM users
            WHERE id = $1
        `,
            [user_id]
        );

        const userEmail = userRes.rows[0]?.email as string | undefined
        const isSyntheticTest =
            String(customer_code ?? "").startsWith("TEST-INV-") ||
            Boolean(userEmail && userEmail.toLowerCase().endsWith(".invalid"))

        if (userEmail && !isSyntheticTest) {
            try {
                await resend.emails.send({
                    from: "Logistics <no-reply@dheirinternational.com>",
                    to: [userEmail],
                    subject: "Shipment Request Submitted",
                    html: `
                        <div style="font-family: Arial, sans-serif; background:#f9fafb; padding:20px;">
                            <div style="max-width:600px;margin:auto;background:white;padding:24px;border-radius:10px;">

                                <h2 style="color:#111827;">
                                    Shipment Request Submitted
                                </h2>

                                <p>Hello,</p>

                                <p>
                                    Your shipment request has been successfully submitted.
                                </p>

                                <div style="background:#f3f4f6;padding:15px;border-radius:8px;">

                                    <p>
                                        <strong>Customer Code:</strong>
                                        ${customer_code}
                                    </p>

                                    <p>
                                        <strong>Packages Selected:</strong>
                                        ${normalizedPkgIds.length}
                                    </p>

                                    <p>
                                        <strong>Shipping Channel:</strong>
                                        ${channel}
                                    </p>

                                    <p>
                                        <strong>Payment Time:</strong>
                                        ${effectivePaymentTime}
                                    </p>

                                    ${
                                        wrapping
                                            ? `
                                            <p>
                                                <strong>Wrapping:</strong>
                                                Yes
                                            </p>
                                        `
                                            : ""
                                    }

                                </div>

                                <p style="margin-top:20px;">
                                    Our team will begin processing your shipment shortly.
                                </p>

                                <p style="color:#6b7280;font-size:13px;margin-top:30px;">
                                    Need help? Contact support anytime.
                                </p>

                                <p style="font-weight:bold;">
                                    Your Logistics Team
                                </p>

                            </div>
                        </div>
                    `,
                });
            } catch (emailErr) {
                console.error("EMAIL ERROR", emailErr);
            }
        }

        if (!isSyntheticTest) {
            notifyTelegramShipmentRequest({
                requestId: createdRequest?.id,
                customerCode: customer_code,
                channel,
                packageCount: normalizedPkgIds.length,
                paymentTiming: effectivePaymentTime,
            }).catch(() => undefined)
        }

        return NextResponse.json({
            success: true,
            data: createdRequest,
            message: createdRequest,
        })
    }
    catch(err){
        if (client) {
            await client.query("ROLLBACK").catch(() => undefined)
            client.release()
            client = null
        }
        console.error("Error Creating Shipment Requests", err)
        return NextResponse.json({
            success: false,
            message: "Something went wrong"
        }, {status: 500})
    }
}


export async function GET(){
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

        await ensurePricingBreakdownColumns()

        const res = await pool.query(`
            SELECT 
                sr.*,
                COALESCE(
                    (
                        SELECT json_agg(
                            json_build_object(
                                'id', p.id,
                                'incoming_package_id', p.incoming_package_id,
                                'package_name', p.package_name,
                                'weight', p.weight,
                                'weight_unit', p.weight_unit,
                                'status', p.status
                            )
                        )
                        FROM packages p
                        WHERE p.id = ANY(sr.package_ids)
                    ),
                    '[]'::json
                ) AS packages
            FROM shipment_requests sr 
            ORDER BY sr.id DESC
        `)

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
        console.error("Internal Server Error", err)
        return NextResponse.json({
            success: false,
            message: "Internal Server Error"
        }, {status: 500})
    }
}