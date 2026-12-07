import { pool } from "@/lib/db/db"
import { syncAutomaticShipmentStatuses } from "@/lib/shipments/autoStatus"
import { ensurePricingBreakdownColumns } from "@/lib/shipments/breakdownDb"
import { ensureShipmentTimestampColumns } from "@/lib/shipments/sortingDb"

export type PortalTrackingFilter = "active" | "delivered" | "all"

export type PortalTrackingSummary = {
  active: number
  delivered: number
  total: number
}

export type PortalTrackingShipment = {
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
  paidFor: boolean
  shippingNote: string
  adminReply?: string
  createdAt: string
  originLabel: string
  destinationLabel: string
  images?: { imageUrl: string; mediaType: string }[]
}

export type PortalTrackingData = {
  summary: PortalTrackingSummary
  shipments: PortalTrackingShipment[]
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

function mapShipmentRow(
  row: {
    id: number
    tracking_number: string
    status: string
    channel: string | null
    total_cost: string | number | null
    total_weight: string | number | null
    total_weight_unit: string | null
    air_gz_weight?: string | number | null
    air_gz_weight_unit?: string | null
    air_gz_cost?: string | number | null
    air_gz_pieces?: string | number | null
    air_gz_loading_date?: Date | string | null
    air_gz_expected_arrival_date?: Date | string | null
    air_hk_weight?: string | number | null
    air_hk_weight_unit?: string | null
    air_hk_cost?: string | number | null
    air_hk_pieces?: string | number | null
    air_hk_loading_date?: Date | string | null
    air_hk_expected_arrival_date?: Date | string | null
    sea_weight?: string | number | null
    sea_weight_unit?: string | null
    sea_cost?: string | number | null
    sea_pieces?: string | number | null
    sea_loading_date?: Date | string | null
    sea_expected_arrival_date?: Date | string | null
    pricing_breakdown?: unknown
    payment_time: string | null
    paid_for: boolean | null
    shipment_note: string | null
    admin_reply: string | null
    created_at: Date | string | null
    origin_city: string | null
    origin_country: string | null
    dest_city: string | null
    dest_country: string | null
  },
  imagesMap: Record<number, { imageUrl: string; mediaType: string }[]>
): PortalTrackingShipment {
  return {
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
    paidFor: Boolean(row.paid_for),
    shippingNote: row.shipment_note?.trim() ?? "",
    adminReply: row.admin_reply?.trim() ?? "",
    createdAt: safeIsoDate(row.created_at) || new Date().toISOString(),
    originLabel: warehouseLabel(row.origin_city, row.origin_country),
    destinationLabel: warehouseLabel(row.dest_city, row.dest_country),
    images: imagesMap[Number(row.id)] ?? []
  }
}

export async function getPortalTrackingData(
  userId: number,
  filter: PortalTrackingFilter = "active",
): Promise<PortalTrackingData> {
  await ensurePricingBreakdownColumns()
  await ensureShipmentTimestampColumns()
  await syncAutomaticShipmentStatuses()

  const statusClause =
    filter === "delivered"
      ? "AND s.status = 'delivered'"
      : filter === "active"
        ? "AND s.status != 'delivered'"
        : ""

  const [summaryRes, shipmentsRes] = await Promise.all([
    pool.query(
      `
      SELECT
        (SELECT COUNT(*)::int FROM shipments
          WHERE user_id = $1 AND status != 'delivered') AS active,
        (SELECT COUNT(*)::int FROM shipments
          WHERE user_id = $1 AND status = 'delivered') AS delivered,
        (SELECT COUNT(*)::int FROM shipments
          WHERE user_id = $1) AS total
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
        s.paid_for,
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
      WHERE s.user_id = $1
      ${statusClause}
      ORDER BY COALESCE(s.status_updated_at, s.updated_at, s.created_at) DESC, s.id DESC
      `,
      [userId],
    ),
  ])

  const summary = summaryRes.rows[0] ?? {}

  const shipmentIds = shipmentsRes.rows.map((row) => Number(row.id)).filter(Boolean)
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

  return {
    summary: {
      active: Number(summary.active ?? 0),
      delivered: Number(summary.delivered ?? 0),
      total: Number(summary.total ?? 0),
    },
    shipments: shipmentsRes.rows.map((r) => mapShipmentRow(r, imagesMap)),
  }
}
