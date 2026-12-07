export type SortableShipmentLike = {
  id?: number | string | null
  status?: string | null
  created_at?: string | null
  updated_at?: string | null
  status_updated_at?: string | null
  arrived_at?: string | null
}

function parseTimestampMs(raw: string | null | undefined): number {
  if (!raw) return 0
  const ms = Date.parse(raw)
  return Number.isFinite(ms) ? ms : 0
}

/**
 * Returns the timestamp (in ms) used to order a shipment by its most recent status update.
 */
export function getShipmentSortTimestampMs(
  shipment: SortableShipmentLike,
  activeStatusFilter?: string | null,
): number {
  const filterNorm = String(activeStatusFilter ?? "").trim().toLowerCase()
  if (filterNorm === "arrived" && shipment.arrived_at) {
    return parseTimestampMs(shipment.arrived_at)
  }
  return (
    parseTimestampMs(shipment.status_updated_at) ||
    parseTimestampMs(shipment.updated_at) ||
    parseTimestampMs(shipment.created_at)
  )
}

/**
 * Returns a human-friendly display date string for the latest status update.
 */
export function getShipmentDisplayUpdatedAt(
  shipment: SortableShipmentLike,
): string | null {
  return (
    shipment.status_updated_at ||
    shipment.updated_at ||
    shipment.created_at ||
    null
  )
}

/**
 * Sorts shipments with most recently updated / arrived records first.
 */
export function sortShipmentsByRecentUpdate<T extends SortableShipmentLike>(
  rows: readonly T[],
  activeStatusFilter?: string | null,
): T[] {
  return [...rows].sort((a, b) => {
    const diff =
      getShipmentSortTimestampMs(b, activeStatusFilter) -
      getShipmentSortTimestampMs(a, activeStatusFilter)
    if (diff !== 0) return diff
    return Number(b.id ?? 0) - Number(a.id ?? 0)
  })
}
