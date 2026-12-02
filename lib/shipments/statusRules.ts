import type { ShipmentStatus } from "@/types/statusTypes"

export const MANUAL_TERMINAL_SHIPMENT_STATUSES = new Set([
  "out_for_delivery",
  "delivered",
])

export const ALL_SHIPMENT_STATUS_VALUES: ShipmentStatus[] = [
  "pending_payment",
  "ready_to_load",
  "loading",
  "processing",
  "shipped",
  "in_transit",
  "arrived",
  "out_for_delivery",
  "delivered",
]

export interface AutoStatusInput {
  paidFor: boolean
  paymentTime?: string | null
  channel?: string | null
  loadingDate?: string | Date | null
  expectedArrivalDate?: string | Date | null
  currentStatus?: string | null
  todayLagos?: string | null
}

/**
 * Normalizes synonymous shipment status values (e.g., `waiting_for_payment` -> `pending_payment`).
 */
export function normalizeShipmentStatusValue(
  status: string | null | undefined,
): ShipmentStatus {
  const norm = String(status ?? "").trim().toLowerCase()
  if (norm === "waiting_for_payment" || norm === "pending") {
    return "pending_payment"
  }
  return (norm || "pending_payment") as ShipmentStatus
}

/**
 * Returns today's calendar date (`YYYY-MM-DD`) in `Africa/Lagos` (UTC+1).
 */
export function getTodayLagosDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now)
}

/**
 * Normalizes a date value (`YYYY-MM-DD`, ISO string, or Date) to `YYYY-MM-DD`.
 */
export function normalizeDateString(val: unknown): string | null {
  if (val == null || val === "") return null
  if (typeof val === "string") {
    const trimmed = val.trim()
    if (!trimmed) return null
    const dateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed)
    if (dateMatch && !trimmed.includes("T")) {
      return dateMatch[1]
    }
    const parsed = new Date(trimmed)
    if (!Number.isNaN(parsed.getTime())) {
      return getTodayLagosDateString(parsed)
    }
    return dateMatch ? dateMatch[1] : null
  }
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    return getTodayLagosDateString(val)
  }
  return null
}

/**
 * Picks the earliest valid loading date string (`YYYY-MM-DD`) across shipment date fields.
 */
export function pickEffectiveLoadingDate(row: {
  loading_date?: string | Date | null
  air_gz_loading_date?: string | Date | null
  air_hk_loading_date?: string | Date | null
  sea_loading_date?: string | Date | null
}): string | null {
  const primary = normalizeDateString(row.loading_date)
  if (primary) return primary
  const candidates = [
    normalizeDateString(row.air_gz_loading_date),
    normalizeDateString(row.air_hk_loading_date),
    normalizeDateString(row.sea_loading_date),
  ].filter((d): d is string => Boolean(d))
  if (candidates.length === 0) return null
  candidates.sort()
  return candidates[0]
}

/**
 * Picks the effective expected arrival date (`YYYY-MM-DD`) across shipment date fields.
 */
export function pickEffectiveExpectedArrivalDate(row: {
  expected_arrival_date?: string | Date | null
  air_gz_expected_arrival_date?: string | Date | null
  air_hk_expected_arrival_date?: string | Date | null
  sea_expected_arrival_date?: string | Date | null
}): string | null {
  const primary = normalizeDateString(row.expected_arrival_date)
  if (primary) return primary
  const candidates = [
    normalizeDateString(row.air_gz_expected_arrival_date),
    normalizeDateString(row.air_hk_expected_arrival_date),
    normalizeDateString(row.sea_expected_arrival_date),
  ].filter((d): d is string => Boolean(d))
  if (candidates.length === 0) return null
  candidates.sort()
  return candidates[candidates.length - 1]
}

/**
 * Determines whether a shipment requires payment before loading.
 */
export function isPrepaidPaymentTime(
  paymentTime?: string | null,
  channel?: string | null,
): boolean {
  const pt = String(paymentTime ?? "").trim().toLowerCase()
  const ch = String(channel ?? "").trim().toLowerCase()

  if (pt === "after" || pt === "pay_after_shipment" || pt === "pay_after") {
    return false
  }
  if (pt === "before" || pt === "pay_before_shipment" || pt === "pay_before") {
    return true
  }
  return ch !== "sea"
}

/**
 * Computes the automatic shipment status from payment state and schedule dates.
 */
export function computeAutomaticShipmentStatus(input: AutoStatusInput): ShipmentStatus {
  const current = String(input.currentStatus ?? "").trim().toLowerCase()
  if (MANUAL_TERMINAL_SHIPMENT_STATUSES.has(current)) {
    return current as ShipmentStatus
  }

  const prepaid = isPrepaidPaymentTime(input.paymentTime, input.channel)
  if (!input.paidFor && prepaid) {
    return "pending_payment"
  }

  const today = normalizeDateString(input.todayLagos) ?? getTodayLagosDateString()
  const ld = normalizeDateString(input.loadingDate)
  const edd = normalizeDateString(input.expectedArrivalDate)

  if (edd && today >= edd) {
    return "arrived"
  }
  if (ld && today > ld) {
    return "in_transit"
  }
  if (ld && today === ld) {
    return "loading"
  }
  return "ready_to_load"
}
