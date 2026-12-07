"use client"

import { PortalPackagesPageHeader } from "@/components/portal/packages/PortalPackagesPageHeader"
import { PortalPackageStatusBadge } from "@/components/portal/packages/PortalPackageStatusBadge"
import { CargoPricingBreakdownCard } from "@/components/shipments/CargoPricingBreakdownCard"
import { formatShippingQuantity } from "@/lib/shipping/channelUnits"
import type { ShippingRequest } from "@/types/entityTypeDef"
import Link from "next/link"
import { useEffect, useState } from "react"
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { toast } from "@/lib/ui/toast"

export default function ShipmentRequestsPage() {
  const [requests, setRequests] = useState<ShippingRequest[]>([])
  const [loading, setLoading] = useState(true)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const loadRequests = () => {
    setLoading(true)
    fetch("/api/shipment-requests/user", { credentials: "include" })
      .then(async (res) => {
        const result = await res.json()
        if (!res.ok) {
          toast.error(result.message)
          return
        }
        setRequests(
          (result.data ?? []).filter(
            (x: ShippingRequest) =>
              x.status === "pending" ||
              x.status === "vetted" ||
              x.status === "rejected",
          ),
        )
      })
      .catch(() => toast.error("Could not load shipment requests"))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadRequests()
  }, [])

  const handleCancelRequest = async (id: string) => {
    setCancellingId(id)
    try {
      const res = await fetch(`/api/shipment-requests/${id}`, {
        method: "DELETE",
        credentials: "include",
      })
      const result = await res.json()
      if (!res.ok) throw new Error(result.message || "Failed to cancel request")
      toast.success("Shipment request cancelled. Packages returned to warehouse storage.")
      setRequests((prev) => prev.filter((r) => r.id !== id))
    } catch (err: any) {
      toast.error(err.message || "Could not cancel request")
    } finally {
      setCancellingId(null)
    }
  }

  return (
    <div className="portal-packages">
      <PortalPackagesPageHeader
        title="Shipment requests"
        description="Requests waiting for DHEIR to accept and release."
        action={
          <Link href="/customer/request_mail" className="portal-packages__btn-primary">
            New request
          </Link>
        }
      />

      <div className="portal-packages__list">
        {loading ? (
          <div className="portal-packages__loading">
            <DHEIRLoader color="var(--color-dheir-blue)" size={12} />
          </div>
        ) : requests.length === 0 ? (
          <div className="portal-packages__empty">
            <p>No active shipment requests.</p>
            <Link href="/customer/request_mail" className="portal-packages__text-link">
              Ship my packages
            </Link>
          </div>
        ) : (
          requests.map((req) => {
            let badgeLabel = "Pending Review"
            let badgeVariant: any = "orange"

            if (req.status === "vetted") {
              badgeLabel = "Vetted (Processing)"
              badgeVariant = "blue"
            } else if (req.status === "rejected") {
              badgeLabel = "Rejected"
              badgeVariant = "muted"
            }

            return (
              <article key={req.id} className="portal-packages__card">
                <div className="portal-packages__card-head">
                  <div className="portal-packages__card-title-block">
                    <h3 className="portal-packages__card-title">
                      {req.channel.toUpperCase()} shipment
                    </h3>
                    <p className="portal-packages__card-meta">
                      {req.package_ids?.length ?? 0} package(s) · Pay{" "}
                      {req.payment_time?.replaceAll("_", " ")}
                    </p>
                  </div>
                  <PortalPackageStatusBadge label={badgeLabel} variant={badgeVariant} />
                </div>

                {req.customer_note && (
                  <div style={{ marginTop: 8, fontSize: "12px", color: "var(--color-dheir-muted)" }}>
                    <strong style={{ color: "var(--color-dheir-ink)" }}>Customer Note:</strong> {req.customer_note}
                  </div>
                )}

                {req.admin_reply && (
                  <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 6, backgroundColor: "#f0fdf4", border: "1px solid #bbf7d0" }}>
                    <p style={{ fontSize: "12px", color: "#166534", margin: 0 }}>
                      <strong>Admin Reply:</strong> {req.admin_reply}
                    </p>
                  </div>
                )}

                <CargoPricingBreakdownCard
                  record={req}
                  title="Cargo & Price Breakdown:"
                  marginTop="8px"
                />

                {req.status === "rejected" && req.rejection_note && (
                  <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 6, backgroundColor: "#fef2f2", border: "1px solid #fee2e2" }}>
                    <p style={{ fontSize: "12px", color: "#b91c1c", fontWeight: 500, margin: 0 }}>
                      <strong>Rejection reason:</strong> {req.rejection_note}
                    </p>
                  </div>
                )}

                <div className="portal-packages__card-foot portal-packages__card-foot--split" style={{ marginTop: 12 }}>
                  <span className="portal-packages__card-meta">
                    {formatShippingQuantity(req.total_weight, req.channel)}
                  </span>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                    {req.status === "pending" && (
                      <button
                        type="button"
                        disabled={cancellingId === req.id}
                        onClick={() => handleCancelRequest(req.id)}
                        style={{
                          background: "none",
                          border: "none",
                          color: "var(--color-dheir-red)",
                          fontSize: "12px",
                          fontWeight: 600,
                          cursor: cancellingId === req.id ? "not-allowed" : "pointer",
                          opacity: cancellingId === req.id ? 0.5 : 1,
                        }}
                      >
                        {cancellingId === req.id ? "Cancelling..." : "Cancel request"}
                      </button>
                    )}
                    <time dateTime={req.created_at}>
                      {new Date(req.created_at).toLocaleDateString()}
                    </time>
                  </div>
                </div>
              </article>
            )
          })
        )}
      </div>
    </div>
  )
}
