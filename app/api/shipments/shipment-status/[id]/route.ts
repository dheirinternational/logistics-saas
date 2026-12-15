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

const resend = new Resend(process.env.RESEND_API_KEY);

export async function PUT(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const session = await getSession();

        if (!session) {
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, { status: 401 });
        }

        if (!hasStaffPermission(session, "shipments:manage")) {
            return NextResponse.json({
                success: false,
                message: "Forbidden"
            }, { status: 403 });
        }

        const body = await req.json();
        const { id } = await params;

        await ensureShipmentAutoStatusColumn();
        await ensureShipmentTimestampColumns();
        const client = await pool.connect();
        let shipment: any;
        try {
            await client.query("BEGIN");
            const updateRes = await client.query(`
                UPDATE shipments
                SET status = $1,
                    auto_status = FALSE
                WHERE id = $2
                RETURNING *
            `, [body.status, id]);

            if (updateRes.rows.length < 1) {
                await client.query("ROLLBACK");
                return NextResponse.json({
                    success: false,
                    message: "Shipment not found"
                }, { status: 404 });
            }

            shipment = updateRes.rows[0];
            await syncPackagesForShipmentStatus(client, shipment.package_ids, shipment.status);
            await client.query("COMMIT");
        } catch (txErr) {
            await client.query("ROLLBACK").catch(() => undefined);
            throw txErr;
        } finally {
            client.release();
        }

        // ✅ Get user email
        const userRes = await pool.query(`
            SELECT email
            FROM users
            WHERE id = $1
        `, [shipment.user_id]);

        const userEmail = userRes.rows[0]?.email;

        const friendlyStatus = getShipmentStatusLabel(shipment.status || body.status);

        // Send email
        if (userEmail) {
            resend.emails.send({
                from: "Logistics <no-reply@dheirinternational.com>",
                to: [userEmail],
                subject: `Shipment Status Updated: ${friendlyStatus}`,
                html: `
                    <div style="font-family: Arial, sans-serif; line-height: 1.6;">
                        <h2>Shipment Status Updated</h2>

                        <p>Hello,</p>

                        <p>
                            Your shipment status has been updated successfully.
                        </p>

                        <p>
                            <strong>Tracking Number:</strong>
                            ${shipment.tracking_number}
                        </p>

                        <p>
                            <strong>New Status:</strong>
                            ${friendlyStatus}
                        </p>

                        <br />

                        <p>
                            Thank you for choosing our logistics service.
                        </p>
                    </div>
                `
            }).catch(err => {
                console.error("Email failed:", err);
            });
        }

        if (shipment?.user_id) {
            await sendPushToUsers([shipment.user_id], {
                title: `Shipment Status: ${friendlyStatus}`,
                body: `Tracking #${shipment.tracking_number} is now ${friendlyStatus}.`,
                data: {
                    route: "/orders-shipped",
                    type: "shipment_status",
                    trackingNumber: String(shipment.tracking_number || ""),
                },
            });
        }

        return NextResponse.json({
            success: true,
            message: "Status successfully updated"
        }, { status: 200 });

    } catch (err) {

        console.error("Internal server error", err);
        return NextResponse.json({
            success: false,
            message: "Internal server error"
        }, { status: 500 });
    }
}