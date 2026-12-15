import { pool } from "@/lib/db/db";
import { getSession } from "@/lib/db/session";
import { hasStaffPermission } from "@/lib/rbac/permissions";
import { sendPushToUsers } from "@/lib/notifications/push";
import { syncPackagesForShipmentStatus } from "@/lib/shipments/syncShipmentPackages";
import { ensureShipmentAutoStatusColumn } from "@/lib/shipments/autoStatus";
import { ensureShipmentTimestampColumns } from "@/lib/shipments/sortingDb";
import { getShipmentStatusLabel } from "@/lib/portal/packageStatus";
import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";

const resend = new Resend(process.env.RESEND_API_KEY)

export async function PUT(req: NextRequest){
    try{
        const session = await getSession()
        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        }

        if(!hasStaffPermission(session, "shipments:manage")){
            return NextResponse.json({
                success: false,
                message: "Forbidden"
            }, {status: 403})
        }

        const {status, id} = await req.json()

        if (!status || !id) {
            return NextResponse.json(
                {
                    success: false,
                    message: "Missing required fields",
                },
                { status: 400 }
            );
        }


        await ensureShipmentAutoStatusColumn();
        await ensureShipmentTimestampColumns();
        const client = await pool.connect();
        try {
            await client.query("BEGIN");
            const updateRes = await client.query(`
                UPDATE shipments
                    SET status = $1,
                        auto_status = FALSE
                    WHERE id = $2
                RETURNING status, package_ids
            `, [status, Number(id)]);
            if (updateRes.rows.length > 0) {
                await syncPackagesForShipmentStatus(
                    client,
                    updateRes.rows[0].package_ids,
                    updateRes.rows[0].status,
                );
            }
            await client.query("COMMIT");
        } catch (txErr) {
            await client.query("ROLLBACK").catch(() => undefined);
            throw txErr;
        } finally {
            client.release();
        }


         // Get shipment + customer info
        const shipmentResult = await pool.query(
            `
            SELECT 
                shipments.id,
                shipments.user_id,
                shipments.status,
                shipments.tracking_number,
                users.email
            FROM shipments
            JOIN users 
                ON shipments.user_id = users.id
            WHERE shipments.id = $1
        `,
            [Number(id)]
        );

        const shipment = shipmentResult.rows[0];

        const friendlyStatus = shipment?.status ? getShipmentStatusLabel(shipment.status) : status;

        if (shipment?.email) {
            await resend.emails.send({
                from: "DHEIRLogistics <no-reply@dheirinternational.com>",
                to: shipment.email,
                subject: `Shipment Status Updated`,
                html: `
                    <div style="font-family: sans-serif;">
                        <h2>Shipment Update</h2>

                        <p>Hello ${shipment.full_name || "Customer"},</p>

                        <p>
                            Your shipment status has been updated to:
                        </p>

                        <strong style="font-size: 18px;">
                            ${friendlyStatus}
                        </strong>

                        <p>
                            Shipment ID: #${shipment.tracking_number}
                        </p>

                        <p>
                            Thank you for choosing us.
                        </p>
                    </div>
                `,
            });
        }

        if (shipment?.user_id) {
            await sendPushToUsers([shipment.user_id], {
                title: `Shipment Status: ${friendlyStatus}`,
                body: `Shipment #${shipment.tracking_number} has been updated to ${friendlyStatus}.`,
                data: {
                    route: "/orders-shipped",
                    type: "shipment_status",
                    trackingNumber: String(shipment.tracking_number || ""),
                },
            });
        }

        return NextResponse.json({
            success: true,
            message: `Shipment status successfully updated`
        })
    }
    catch(err){
        console.error("Internal Server Error, could not update shipment status", err)
        return NextResponse.json({
            success: false,
            message: "Internal Server Error, could not update shipment status" 
        }, {status: 500})
    }
}