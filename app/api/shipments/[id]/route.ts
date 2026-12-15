export const dynamic = "force-dynamic"
export const revalidate = 0

import { pool } from "@/lib/db/db"
import { getSession } from "@/lib/db/session"
import { hasStaffPermission, isSuperAdmin } from "@/lib/rbac/permissions"
import {
  deleteShipmentById,
  ShipmentDeleteError,
  shipmentDeleteErrorMessage,
} from "@/lib/shipments/deleteShipment"
import { linkMediaAssetsToShipment } from "@/lib/media/mediaAssets"
import { sendPushToUsers } from "@/lib/notifications/push"
import { syncPackagesForShipmentStatus } from "@/lib/shipments/syncShipmentPackages"
import {
  computeAutomaticShipmentStatus,
  ensureShipmentAutoStatusColumn,
  MANUAL_TERMINAL_SHIPMENT_STATUSES,
  normalizeDateString,
  pickEffectiveExpectedArrivalDate,
  pickEffectiveLoadingDate,
} from "@/lib/shipments/autoStatus"
import { ensureShipmentTimestampColumns } from "@/lib/shipments/sortingDb"
import { NextResponse } from "next/server"

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    }

    if (!isSuperAdmin(session)) {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    }

    const { id } = await params
    const shipmentId = Number(id)
    if (!Number.isFinite(shipmentId)) {
      return NextResponse.json({ success: false, message: "Invalid shipment id" }, { status: 400 })
    }

    const client = await pool.connect()
    try {
      await deleteShipmentById(client, shipmentId)
      return NextResponse.json({ success: true, message: "Shipment deleted" })
    } finally {
      client.release()
    }
  } catch (err) {
    if (err instanceof ShipmentDeleteError) {
      return NextResponse.json(
        { success: false, message: err.message },
        { status: err.status }
      )
    }

    const { message, status } = shipmentDeleteErrorMessage(err)
    if (status >= 500) {
      console.error("Error deleting shipment", err)
    }

    return NextResponse.json({ success: false, message }, { status })
  }
}

/**
 * PUT /api/shipments/[id]
 * Updates shipment details.
 * Editable fields: tracking_number, customer_code, origin_warehouse_id, destination_warehouse_id, channel, total_cost, total_weight, total_weight_unit, payment_time, paid_for, status.
 * Supports updating attached media as well.
 */
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    }

    if (!hasStaffPermission(session, "shipments:manage")) {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    }

    const { id } = await params
    const shipmentId = Number(id)
    if (!Number.isFinite(shipmentId)) {
      return NextResponse.json({ success: false, message: "Invalid shipment id" }, { status: 400 })
    }

    const body = await req.json()
    const {
      tracking_number,
      customer_code,
      origin_warehouse_id,
      destination_warehouse_id,
      channel,
      total_cost,
      total_weight,
      total_weight_unit,
      payment_time,
      paid_for,
      status,
      auto_status,
      loading_date,
      expected_arrival_date,
      shipment_note,
      admin_reply,
      media_asset_ids,
    } = body

    await ensureShipmentAutoStatusColumn()
    await ensureShipmentTimestampColumns()
    const client = await pool.connect()
    try {
      await client.query("BEGIN")

      // Fetch existing shipment state for notification & automatic status logic
      const existing = await client.query<{
        admin_reply: string | null
        tracking_number: string | null
        user_id: number | null
        status: string | null
        auto_status: boolean | null
        paid_for: boolean | null
        payment_time: string | null
        channel: string | null
        total_cost: string | number | null
        total_weight: string | number | null
        total_weight_unit: string | null
        air_gz_weight: string | number | null
        air_gz_cost: string | number | null
        air_hk_weight: string | number | null
        air_hk_cost: string | number | null
        sea_weight: string | number | null
        sea_cost: string | number | null
        loading_date_str: string | null
        expected_arrival_date_str: string | null
        air_gz_ld: string | null
        air_hk_ld: string | null
        sea_ld: string | null
        air_gz_edd: string | null
        air_hk_edd: string | null
        sea_edd: string | null
        today_lagos: string
      }>(
        `
        SELECT
          admin_reply,
          tracking_number,
          user_id,
          status,
          auto_status,
          paid_for,
          payment_time,
          channel,
          total_cost,
          total_weight,
          total_weight_unit,
          air_gz_weight,
          air_gz_cost,
          air_hk_weight,
          air_hk_cost,
          sea_weight,
          sea_cost,
          TO_CHAR(loading_date, 'YYYY-MM-DD') AS loading_date_str,
          TO_CHAR(expected_arrival_date, 'YYYY-MM-DD') AS expected_arrival_date_str,
          TO_CHAR(air_gz_loading_date, 'YYYY-MM-DD') AS air_gz_ld,
          TO_CHAR(air_hk_loading_date, 'YYYY-MM-DD') AS air_hk_ld,
          TO_CHAR(sea_loading_date, 'YYYY-MM-DD') AS sea_ld,
          TO_CHAR(air_gz_expected_arrival_date, 'YYYY-MM-DD') AS air_gz_edd,
          TO_CHAR(air_hk_expected_arrival_date, 'YYYY-MM-DD') AS air_hk_edd,
          TO_CHAR(sea_expected_arrival_date, 'YYYY-MM-DD') AS sea_edd,
          TO_CHAR(NOW() AT TIME ZONE 'Africa/Lagos', 'YYYY-MM-DD') AS today_lagos
        FROM shipments
        WHERE id = $1
        FOR UPDATE
        `,
        [shipmentId]
      )
      if (existing.rows.length === 0) {
        await client.query("ROLLBACK")
        return NextResponse.json({ success: false, message: "Shipment not found" }, { status: 404 })
      }
      const prev = existing.rows[0]
      const oldReply = prev.admin_reply || ""
      const trackingNo = prev.tracking_number
      const customerUserId = prev.user_id

      const hasLoadingDateField = loading_date !== undefined
      const parsedLoadingDate = hasLoadingDateField ? normalizeDateString(loading_date) : null
      const hasExpectedArrivalDateField = expected_arrival_date !== undefined
      const parsedExpectedArrivalDate = hasExpectedArrivalDateField
        ? normalizeDateString(expected_arrival_date)
        : null

      let hasConfirmedPayment = false
      if (trackingNo) {
        const confirmedPayRes = await client.query<{ ok: number }>(
          `SELECT 1 AS ok FROM payments WHERE shipment_tracking_number = $1 AND status = 'paid' LIMIT 1`,
          [trackingNo]
        )
        hasConfirmedPayment = (confirmedPayRes.rowCount ?? 0) > 0
      }

      const resolvedPaidForParam =
        paid_for !== undefined ? (hasConfirmedPayment ? true : Boolean(paid_for)) : null
      if (
        resolvedPaidForParam !== null &&
        resolvedPaidForParam !== Boolean(prev.paid_for) &&
        !isSuperAdmin(session)
      ) {
        await client.query("ROLLBACK")
        return NextResponse.json(
          { success: false, message: "Only Super Admin can change shipment payment status" },
          { status: 403 }
        )
      }
      const nextPaidFor =
        resolvedPaidForParam !== null ? resolvedPaidForParam : Boolean(prev.paid_for) || hasConfirmedPayment
      const nextPaymentTime = payment_time || prev.payment_time
      const nextChannel = channel || prev.channel

      const effectiveLoadingDate = hasLoadingDateField
        ? parsedLoadingDate
        : pickEffectiveLoadingDate({
            loading_date: prev.loading_date_str,
            air_gz_loading_date: prev.air_gz_ld,
            air_hk_loading_date: prev.air_hk_ld,
            sea_loading_date: prev.sea_ld,
          })
      const effectiveExpectedArrivalDate = hasExpectedArrivalDateField
        ? parsedExpectedArrivalDate
        : pickEffectiveExpectedArrivalDate({
            expected_arrival_date: prev.expected_arrival_date_str,
            air_gz_expected_arrival_date: prev.air_gz_edd,
            air_hk_expected_arrival_date: prev.air_hk_edd,
            sea_expected_arrival_date: prev.sea_edd,
          })

      const requestedStatus = typeof status === "string" && status.trim() ? status.trim() : null
      const prevStatusNorm = String(prev.status ?? "").trim().toLowerCase()
      const reqStatusNorm = requestedStatus ? requestedStatus.toLowerCase() : null
      const statusChangedExplicitly = Boolean(reqStatusNorm && reqStatusNorm !== prevStatusNorm)
      const isExplicitTerminalManual = Boolean(
        reqStatusNorm &&
          MANUAL_TERMINAL_SHIPMENT_STATUSES.has(reqStatusNorm) &&
          statusChangedExplicitly
      )

      let nextAutoStatus =
        typeof auto_status === "boolean" ? auto_status : prev.auto_status !== false

      if (isExplicitTerminalManual) {
        nextAutoStatus = false
      } else if (typeof auto_status !== "boolean" && statusChangedExplicitly) {
        nextAutoStatus = false
      }

      let resolvedStatus: string | null = requestedStatus
      if (nextAutoStatus) {
        const autoBaseStatus =
          auto_status === true &&
          statusChangedExplicitly &&
          reqStatusNorm &&
          !MANUAL_TERMINAL_SHIPMENT_STATUSES.has(reqStatusNorm)
            ? reqStatusNorm
            : prevStatusNorm

        resolvedStatus = computeAutomaticShipmentStatus({
          paidFor: nextPaidFor,
          paymentTime: nextPaymentTime,
          channel: nextChannel,
          loadingDate: effectiveLoadingDate,
          expectedArrivalDate: effectiveExpectedArrivalDate,
          currentStatus: autoBaseStatus,
          todayLagos: prev.today_lagos,
        })
      } else if (!resolvedStatus) {
        resolvedStatus = prev.status
      }

      const parsedOrigin = origin_warehouse_id ? Number(origin_warehouse_id) : null
      const parsedDest = destination_warehouse_id ? Number(destination_warehouse_id) : null
      const validOrigin = (parsedOrigin && Number.isFinite(parsedOrigin) && parsedOrigin >= 8) ? parsedOrigin : null
      const validDest = (parsedDest && Number.isFinite(parsedDest) && parsedDest >= 8) ? parsedDest : null
      const parsedTotalCost =
        total_cost !== undefined && total_cost !== null && String(total_cost).trim() !== "" && Number.isFinite(Number(total_cost))
          ? Number(total_cost)
          : null
      const parsedTotalWeight =
        total_weight !== undefined && total_weight !== null && String(total_weight).trim() !== "" && Number.isFinite(Number(total_weight))
          ? Number(total_weight)
          : null

      // Update basic fields
      const updatedRes = await client.query<{ status: string; auto_status: boolean; package_ids: number[] | string | null }>(
        `
        UPDATE shipments
        SET
          tracking_number = COALESCE($1, tracking_number),
          customer_code = COALESCE($2, customer_code),
          origin_warehouse_id = COALESCE($3, origin_warehouse_id),
          destination_warehouse_id = COALESCE($4, destination_warehouse_id),
          channel = COALESCE($5, channel),
          total_cost = COALESCE($6, total_cost),
          total_weight = COALESCE($7, total_weight),
          total_weight_unit = COALESCE($8, total_weight_unit),
          payment_time = COALESCE($9, payment_time),
          paid_for = COALESCE($10, paid_for),
          status = COALESCE($11, status),
          shipment_note = COALESCE($12, shipment_note),
          admin_reply = COALESCE($13, admin_reply),
          auto_status = $15,
          loading_date = CASE WHEN $16::boolean THEN $17::date ELSE loading_date END,
          expected_arrival_date = CASE WHEN $18::boolean THEN $19::date ELSE expected_arrival_date END
        WHERE id = $14
        RETURNING status, auto_status, package_ids
        `,
        [
          tracking_number || null,
          customer_code || null,
          validOrigin,
          validDest,
          channel || null,
          parsedTotalCost,
          parsedTotalWeight,
          total_weight_unit || null,
          payment_time || null,
          resolvedPaidForParam,
          resolvedStatus || null,
          shipment_note !== undefined ? shipment_note : null,
          admin_reply !== undefined ? admin_reply : null,
          shipmentId,
          nextAutoStatus,
          hasLoadingDateField,
          parsedLoadingDate,
          hasExpectedArrivalDateField,
          parsedExpectedArrivalDate,
        ]
      )

      // Keep single-tier cargo breakdown columns in sync when admin edits channel, cost, or weight
      const hasGzTier = Number(prev.air_gz_cost || 0) > 0 || Number(prev.air_gz_weight || 0) > 0
      const hasHkTier = Number(prev.air_hk_cost || 0) > 0 || Number(prev.air_hk_weight || 0) > 0
      const hasSeaTier = Number(prev.sea_cost || 0) > 0 || Number(prev.sea_weight || 0) > 0
      const activeTierCount = [hasGzTier, hasHkTier, hasSeaTier].filter(Boolean).length
      const prevChannelNorm = String(prev.channel || "").trim().toLowerCase()
      const nextChannelNorm = String(nextChannel || "").trim().toLowerCase()
      const channelChanged = Boolean(nextChannelNorm && nextChannelNorm !== prevChannelNorm)
      const costChanged =
        parsedTotalCost !== null &&
        Math.abs(parsedTotalCost - Number(prev.total_cost || 0)) > 0.005
      const weightChanged =
        parsedTotalWeight !== null &&
        Math.abs(parsedTotalWeight - Number(prev.total_weight || 0)) > 0.0005

      if (activeTierCount <= 1 && (channelChanged || (activeTierCount === 1 && (costChanged || weightChanged)))) {
        const finalCost = parsedTotalCost !== null ? parsedTotalCost : Number(prev.total_cost || 0)
        const finalWeight = parsedTotalWeight !== null ? parsedTotalWeight : Number(prev.total_weight || 0)
        const isSea = nextChannelNorm.includes("sea")
        const isHk = nextChannelNorm.includes("hk") || (!channelChanged && hasHkTier)
        const finalWeightUnit =
          (total_weight_unit && String(total_weight_unit).trim()) ||
          (channelChanged ? (isSea ? "cbm" : "kg") : prev.total_weight_unit || (isSea ? "cbm" : "kg"))

        if (isSea) {
          await client.query(
            `
            UPDATE shipments
            SET
              air_gz_weight = NULL,
              air_gz_weight_unit = NULL,
              air_gz_cost = NULL,
              air_gz_pieces = NULL,
              air_gz_loading_date = NULL,
              air_gz_expected_arrival_date = NULL,
              air_hk_weight = NULL,
              air_hk_weight_unit = NULL,
              air_hk_cost = NULL,
              air_hk_pieces = NULL,
              air_hk_loading_date = NULL,
              air_hk_expected_arrival_date = NULL,
              sea_weight = $1,
              sea_weight_unit = $2,
              sea_cost = $3,
              pricing_breakdown = NULL
            WHERE id = $4
            `,
            [finalWeight > 0 ? finalWeight : null, finalWeightUnit, finalCost > 0 ? finalCost : null, shipmentId]
          )
        } else if (isHk) {
          await client.query(
            `
            UPDATE shipments
            SET
              air_gz_weight = NULL,
              air_gz_weight_unit = NULL,
              air_gz_cost = NULL,
              air_gz_pieces = NULL,
              air_gz_loading_date = NULL,
              air_gz_expected_arrival_date = NULL,
              sea_weight = NULL,
              sea_weight_unit = NULL,
              sea_cost = NULL,
              sea_pieces = NULL,
              sea_loading_date = NULL,
              sea_expected_arrival_date = NULL,
              air_hk_weight = $1,
              air_hk_weight_unit = $2,
              air_hk_cost = $3,
              pricing_breakdown = NULL
            WHERE id = $4
            `,
            [finalWeight > 0 ? finalWeight : null, finalWeightUnit, finalCost > 0 ? finalCost : null, shipmentId]
          )
        } else if (nextChannelNorm) {
          await client.query(
            `
            UPDATE shipments
            SET
              air_hk_weight = NULL,
              air_hk_weight_unit = NULL,
              air_hk_cost = NULL,
              air_hk_pieces = NULL,
              air_hk_loading_date = NULL,
              air_hk_expected_arrival_date = NULL,
              sea_weight = NULL,
              sea_weight_unit = NULL,
              sea_cost = NULL,
              sea_pieces = NULL,
              sea_loading_date = NULL,
              sea_expected_arrival_date = NULL,
              air_gz_weight = $1,
              air_gz_weight_unit = $2,
              air_gz_cost = $3,
              pricing_breakdown = NULL
            WHERE id = $4
            `,
            [finalWeight > 0 ? finalWeight : null, finalWeightUnit, finalCost > 0 ? finalCost : null, shipmentId]
          )
        }
      }

      const trackingRefs = [trackingNo, tracking_number].filter(
        (val): val is string => typeof val === "string" && Boolean(val.trim())
      )

      // Keep unpaid payment records synced with the updated shipment total_cost
      if (parsedTotalCost !== null && parsedTotalCost > 0 && trackingRefs.length > 0) {
        await client.query(
          `
          UPDATE payments
          SET amount = $1
          WHERE shipment_tracking_number = ANY($2::text[])
            AND status IN ('pending', 'awaiting_confirmation')
          `,
          [parsedTotalCost, trackingRefs]
        )
      }

      if (!prev.paid_for && nextPaidFor && trackingRefs.length > 0) {
        await client.query(
          `
          UPDATE payments
          SET status = 'paid',
              channel = COALESCE(channel, 'manual'),
              paid_at = COALESCE(paid_at, NOW())
          WHERE shipment_tracking_number = ANY($1::text[])
            AND status IN ('pending', 'awaiting_confirmation')
          `,
          [trackingRefs]
        )
      }

      if (updatedRes.rows.length > 0) {
        await syncPackagesForShipmentStatus(
          client,
          updatedRes.rows[0].package_ids,
          updatedRes.rows[0].status,
        )
      }

      // Notify customer if admin reply changed
      let pendingNotePush: { userId: number; title: string; body: string } | null = null
      if (admin_reply !== undefined && admin_reply.trim() !== oldReply.trim() && customerUserId) {
        try {
          const userCheck = await client.query("SELECT id FROM users WHERE id = $1", [customerUserId])
          if (userCheck.rows.length > 0) {
            const noteTitle = `Shipment Note Update (${trackingNo || tracking_number})`
            const noteBody = admin_reply.trim()
            await client.query(
              `
              INSERT INTO inbox_messages (sender_id, recipient_id, title, body, is_broadcast)
              VALUES ($1, $2, $3, $4, false)
              `,
              [
                session.user_id,
                customerUserId,
                noteTitle,
                noteBody,
              ]
            )
            pendingNotePush = {
              userId: customerUserId,
              title: noteTitle,
              body: noteBody,
            }
          }
        } catch (inboxErr) {
          console.warn("Failed to send inbox notification for shipment note update:", inboxErr)
        }
      }

      // Also update media links if array is provided (supports images array or media_asset_ids)
      if (Array.isArray(body.images)) {
        await client.query(
          `DELETE FROM shipment_images WHERE shipment_id = $1`,
          [shipmentId]
        )
        for (let i = 0; i < body.images.length; i++) {
          const img = body.images[i]
          const url = (typeof img === "string" ? img : img.image_url || img.imageUrl || "").trim()
          if (!url) continue
          const isPrimary = i === 0
          const rawType = (typeof img === "object" && (img.media_type || img.mediaType)) || ""
          // Constraint requires media_type to be 'image' or 'video' (never 'photo')
          const mediaType = (rawType === "video" || /\.(mp4|webm|mov)$/i.test(url)) ? "video" : "image"
          const rawAssetId = (typeof img === "object" && Number(img.media_asset_id || img.mediaAssetId)) || null
          let validAssetId: number | null = null
          if (rawAssetId && rawAssetId > 0) {
            const assetCheck = await client.query("SELECT id FROM media_assets WHERE id = $1", [rawAssetId])
            if (assetCheck.rows.length > 0) {
              validAssetId = rawAssetId
            }
          }
          await client.query(
            `INSERT INTO shipment_images (shipment_id, image_url, is_primary, media_type, media_asset_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [shipmentId, url, isPrimary, mediaType, validAssetId]
          )
        }
      } else if (Array.isArray(media_asset_ids)) {
        // Clear previous associations first to support replacing
        await client.query(
          `DELETE FROM shipment_images WHERE shipment_id = $1`,
          [shipmentId]
        )
        const validIds = media_asset_ids.map(Number).filter((x) => x > 0)
        if (validIds.length > 0) {
          await linkMediaAssetsToShipment(client, shipmentId, validIds)
        }
      }

      await client.query("COMMIT")

      if (pendingNotePush) {
        await sendPushToUsers([pendingNotePush.userId], {
          title: pendingNotePush.title,
          body: pendingNotePush.body,
          data: {
            route: "/notifications",
            type: "shipment_note",
            shipmentId: String(shipmentId),
          },
        })
      }

      return NextResponse.json({
        success: true,
        message: "Shipment updated successfully",
        data: updatedRes.rows[0] ?? null,
      })
    } catch (err) {
      await client.query("ROLLBACK")
      throw err
    } finally {
      client.release()
    }
  } catch (err: any) {
    console.error("Error updating shipment:", err)
    return NextResponse.json(
      { success: false, message: err?.message || "Internal server error" },
      { status: 500 }
    )
  }
}
