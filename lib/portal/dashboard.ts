import { pool } from "@/lib/db/db"
import { ensureCustomerCode } from "@/lib/customer/customerCode"
import { formatWarehouseCopyText } from "@/lib/portal/warehouseAddress"
import { syncAutomaticShipmentStatuses } from "@/lib/shipments/autoStatus"
import { ensurePricingBreakdownColumns } from "@/lib/shipments/breakdownDb"
import { ensureShipmentTimestampColumns } from "@/lib/shipments/sortingDb"
import { getPortalAnnouncements, type PortalAnnouncement } from "@/lib/portal/announcements"

export type PortalDashboardCounts = {
  waiting_to_be_stored: number
  total_packages: number
  request_mail: number
  shipment: number
  pending_payments: number
  pending_payments_total: number
  delivered_shipments: number
  total_shipments: number
}

export type PortalDashboardWarehouse = {
  id: number
  name: string
  copyText: string
}

export type PortalDashboardShipment = {
  trackingNumber: string
  status: string
  channel: string
  totalCost: number
  totalWeight: number
  totalWeightUnit?: string
  airGzWeight?: number
  airGzWeightUnit?: string
  airGzCost?: number
  airGzPieces?: number
  airGzLoadingDate?: string
  airGzExpectedArrivalDate?: string
  airHkWeight?: number
  airHkWeightUnit?: string
  airHkCost?: number
  airHkPieces?: number
  airHkLoadingDate?: string
  airHkExpectedArrivalDate?: string
  seaWeight?: number
  seaWeightUnit?: string
  seaCost?: number
  seaPieces?: number
  seaLoadingDate?: string
  seaExpectedArrivalDate?: string
  pricingBreakdown?: unknown
  paymentTime: string
  shipmentNote?: string
  adminReply?: string
  createdAt: string
  originLabel: string
  destinationLabel: string
  images?: { imageUrl: string; mediaType: string }[]
}

export type PortalDashboardActivityRow = {
  id: string
  kind: "shipment" | "package" | "incoming"
  title: string
  status: string
  channel: string | null
  routeLabel: string
  weight: number | null
  fee: number | null
  createdAt: string
}

export type PortalDashboardData = {
  firstName: string
  lastName: string
  memberCode: string
  phone?: string
  profileImg?: string
  counts: PortalDashboardCounts
  activeShipments: PortalDashboardShipment[]
  recentActivity: PortalDashboardActivityRow[]
  warehouse?: PortalDashboardWarehouse | null
  announcements: PortalAnnouncement[]
}

function safeIsoDate(val: any): string | undefined {
  if (!val) return undefined
  try {
    const d = new Date(val)
    if (isNaN(d.getTime())) return undefined
    return d.toISOString()
  } catch {
    return undefined
  }
}

function warehouseLabel(
  city: string | null,
  country: string | null,
): string {
  const parts = [city, country].filter(Boolean)
  return parts.length > 0 ? parts.join(", ") : "Warehouse"
}

export async function getPortalDashboardData(
  userId: number,
): Promise<PortalDashboardData> {
  await ensurePricingBreakdownColumns()
  await ensureShipmentTimestampColumns()
  await syncAutomaticShipmentStatuses()

  const [userRes, countsRes, shipmentsRes, activityRes, warehouseRes, announcements] = await Promise.all([
    pool.query(
      `
      SELECT u.first_name, u.last_name, u.phone, u.profile_img, c.code
      FROM users u
      LEFT JOIN customers c ON u.id = c.user_id
      WHERE u.id = $1
      `,
      [userId],
    ),
    pool.query(

      `
      SELECT
        (SELECT COUNT(*)::int FROM incoming_packages
          WHERE status = 'expected' AND user_id = $1) AS waiting_to_be_stored,
        (SELECT COUNT(*)::int FROM packages
          WHERE status IN ('stored', 'requested_for') AND user_id = $1) AS total_packages,
        (SELECT COUNT(*)::int FROM shipment_requests
          WHERE status IN ('pending', 'vetted') AND user_id = $1) AS request_mail,
        (SELECT COUNT(*)::int FROM shipments
          WHERE status != 'delivered' AND user_id = $1) AS shipment,
        (SELECT COUNT(*)::int FROM payments
          WHERE status IN ('pending', 'awaiting_confirmation') AND user_id = $1) AS pending_payments,
        (SELECT COALESCE(SUM(amount), 0)::float FROM payments
          WHERE status IN ('pending', 'awaiting_confirmation') AND user_id = $1) AS pending_payments_total,
        (SELECT COUNT(*)::int FROM shipments
          WHERE status = 'delivered' AND user_id = $1) AS delivered_shipments,
        (SELECT COUNT(*)::int FROM shipments
          WHERE user_id = $1) AS total_shipments
      `,
      [userId],
    ),
    pool.query(
      `
      SELECT
        s.id,
        s.tracking_number,
        s.status,
        s.channel,
        s.total_cost,
        s.total_weight,
        s.total_weight_unit,
        s.payment_time,
        s.shipment_note,
        s.admin_reply,
        s.air_gz_weight,
        s.air_gz_weight_unit,
        s.air_gz_cost,
        s.air_gz_pieces,
        s.air_gz_loading_date,
        s.air_gz_expected_arrival_date,
        s.air_hk_weight,
        s.air_hk_weight_unit,
        s.air_hk_cost,
        s.air_hk_pieces,
        s.air_hk_loading_date,
        s.air_hk_expected_arrival_date,
        s.sea_weight,
        s.sea_weight_unit,
        s.sea_cost,
        s.sea_pieces,
        s.sea_loading_date,
        s.sea_expected_arrival_date,
        s.pricing_breakdown,
        s.created_at,
        ow.city AS origin_city,
        ow.country AS origin_country,
        dw.city AS dest_city,
        dw.country AS dest_country
      FROM shipments s
      LEFT JOIN warehouses ow ON ow.id = s.origin_warehouse_id
      LEFT JOIN warehouses dw ON dw.id = s.destination_warehouse_id
      WHERE s.user_id = $1 AND s.status != 'delivered'
      ORDER BY COALESCE(s.status_updated_at, s.updated_at, s.created_at) DESC, s.id DESC
      LIMIT 8
      `,
      [userId],
    ),
    pool.query(
      `
      (
        SELECT
          s.tracking_number AS id,
          'shipment' AS kind,
          s.tracking_number AS title,
          s.status::text AS status,
          s.channel,
          s.total_weight,
          s.total_cost,
          s.created_at,
          ow.city AS origin_city,
          ow.country AS origin_country,
          dw.city AS dest_city,
          dw.country AS dest_country
        FROM shipments s
        LEFT JOIN warehouses ow ON ow.id = s.origin_warehouse_id
        LEFT JOIN warehouses dw ON dw.id = s.destination_warehouse_id
        WHERE s.user_id = $1
      )
      UNION ALL
      (
        SELECT
          p.incoming_package_id AS id,
          'package' AS kind,
          p.package_name AS title,
          p.status::text AS status,
          NULL AS channel,
          p.weight AS total_weight,
          NULL::numeric AS total_cost,
          p.created_at,
          NULL, NULL, NULL, NULL
        FROM packages p
        WHERE p.user_id = $1
      )
      UNION ALL
      (
        SELECT
          ip.incoming_tracking_number AS id,
          'incoming' AS kind,
          ip.declared_item_name AS title,
          ip.status::text AS status,
          NULL AS channel,
          ip.declared_item_weight AS total_weight,
          NULL::numeric AS total_cost,
          ip.created_at,
          NULL, NULL, NULL, NULL
        FROM incoming_packages ip
        WHERE ip.user_id = $1 AND ip.status = 'expected'
      )
      ORDER BY created_at DESC
      LIMIT 10
      `,
      [userId],
    ),
    pool.query(
      `
      SELECT id, name, country, province, city, district, street, building, phone, postal_code
      FROM warehouses
      WHERE country = 'CN' AND name NOT ILIKE '%foshan%'
      ORDER BY
        CASE WHEN name ILIKE '%air%' THEN 0 ELSE 1 END,
        id ASC
      LIMIT 1
      `,
    ),
    getPortalAnnouncements(),
  ])

  const user = userRes.rows[0] ?? {}
  let memberCode = user?.code?.trim() || ""
  if (!memberCode && userId) {
    memberCode = await ensureCustomerCode(userId, user?.first_name)
  }
  const counts = countsRes.rows[0] ?? {}
  const warehouseRow = warehouseRes.rows[0]
  const warehouse: PortalDashboardWarehouse | null = warehouseRow && memberCode
    ? {
        id: Number(warehouseRow.id),
        name: warehouseRow.name,
        copyText: formatWarehouseCopyText(warehouseRow, memberCode),
      }
    : null

  const shipmentIds = shipmentsRes.rows.map((r) => Number(r.id)).filter(Boolean)
  let imagesMap: Record<number, { imageUrl: string; mediaType: string }[]> = {}
  if (shipmentIds.length > 0) {
    const imagesRes = await pool.query(
      `SELECT shipment_id, image_url, media_type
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
      imagesMap[sid].push({
        imageUrl: r.image_url,
        mediaType: r.media_type || "photo"
      })
    }
  }

  const activeShipments: PortalDashboardShipment[] = shipmentsRes.rows.map(
    (row) => ({
      trackingNumber: row.tracking_number,
      status: row.status,
      channel: row.channel ?? "",
      totalCost: Number(row.total_cost ?? 0),
      totalWeight: Number(row.total_weight ?? 0),
      totalWeightUnit: row.total_weight_unit ?? "kg",
      airGzWeight: row.air_gz_weight != null ? Number(row.air_gz_weight) : undefined,
      airGzWeightUnit: row.air_gz_weight_unit ?? "kg",
      airGzCost: row.air_gz_cost != null ? Number(row.air_gz_cost) : undefined,
      airGzPieces: row.air_gz_pieces != null ? Number(row.air_gz_pieces) : undefined,
      airGzLoadingDate: safeIsoDate(row.air_gz_loading_date),
      airGzExpectedArrivalDate: safeIsoDate(row.air_gz_expected_arrival_date),
      airHkWeight: row.air_hk_weight != null ? Number(row.air_hk_weight) : undefined,
      airHkWeightUnit: row.air_hk_weight_unit ?? "kg",
      airHkCost: row.air_hk_cost != null ? Number(row.air_hk_cost) : undefined,
      airHkPieces: row.air_hk_pieces != null ? Number(row.air_hk_pieces) : undefined,
      airHkLoadingDate: safeIsoDate(row.air_hk_loading_date),
      airHkExpectedArrivalDate: safeIsoDate(row.air_hk_expected_arrival_date),
      seaWeight: row.sea_weight != null ? Number(row.sea_weight) : undefined,
      seaWeightUnit: row.sea_weight_unit ?? "cbm",
      seaCost: row.sea_cost != null ? Number(row.sea_cost) : undefined,
      seaPieces: row.sea_pieces != null ? Number(row.sea_pieces) : undefined,
      seaLoadingDate: safeIsoDate(row.sea_loading_date),
      seaExpectedArrivalDate: safeIsoDate(row.sea_expected_arrival_date),
      pricingBreakdown: row.pricing_breakdown ?? null,
      paymentTime: row.payment_time ?? "",
      shipmentNote: row.shipment_note?.trim() || undefined,
      adminReply: row.admin_reply?.trim() || undefined,
      createdAt: safeIsoDate(row.created_at) || new Date().toISOString(),
      originLabel: warehouseLabel(row.origin_city, row.origin_country),
      destinationLabel: warehouseLabel(row.dest_city, row.dest_country),
      images: imagesMap[Number(row.id)] ?? []
    }),
  )

  const recentActivity: PortalDashboardActivityRow[] = activityRes.rows.map(
    (row) => {
      const origin = warehouseLabel(row.origin_city, row.origin_country)
      const dest = warehouseLabel(row.dest_city, row.dest_country)
      const routeLabel =
        row.kind === "shipment" && row.origin_city
          ? `${origin} → ${dest}`
          : row.status === "delivered"
            ? "Delivered"
            : row.kind === "incoming" && row.status === "expected"
              ? "Not received"
              : "At warehouse"

      return {
        id: String(row.id),
        kind: row.kind as PortalDashboardActivityRow["kind"],
        title: row.title ?? row.id,
        status: row.status,
        channel: row.channel ?? null,
        routeLabel,
        weight: row.total_weight != null ? Number(row.total_weight) : null,
        fee: row.total_cost != null ? Number(row.total_cost) : null,
        createdAt: row.created_at
          ? new Date(row.created_at).toISOString()
          : new Date().toISOString(),
      }
    },
  )

  return {
    firstName: user?.first_name?.trim() || "",
    lastName: user?.last_name?.trim() || "",
    memberCode,
    phone: user?.phone?.trim() || undefined,
    profileImg: user?.profile_img || undefined,
    counts: {
      waiting_to_be_stored: Number(counts?.waiting_to_be_stored ?? 0),
      total_packages: Number(counts?.total_packages ?? 0),
      request_mail: Number(counts?.request_mail ?? 0),
      shipment: Number(counts?.shipment ?? 0),
      pending_payments: Number(counts?.pending_payments ?? 0),
      pending_payments_total: Number(counts?.pending_payments_total ?? 0),
      delivered_shipments: Number(counts?.delivered_shipments ?? 0),
      total_shipments: Number(counts?.total_shipments ?? 0),
    },
    activeShipments,
    recentActivity,
    warehouse,
    announcements,
  }
}
