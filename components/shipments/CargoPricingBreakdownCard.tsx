"use client"

import {
  formatNgnAmount,
  formatUsdAmount,
  resolveCargoBreakdownDisplayLines,
} from "@/lib/shipments/priceBreakdown"

type CargoPricingBreakdownCardProps = {
  record: Record<string, any>
  title?: string
  showTotalsRow?: boolean
  marginTop?: string
  marginBottom?: string
}

/**
 * Shared read-only Total Shipping Cost & Cargo Breakdown card for admin and customer views.
 * Structured to clearly display FX rate, weight/volume, unit rate, USD + Naira shipping subtotal,
 * customs clearance fee, packing fee, additional fees, and Naira grand total.
 */
export function CargoPricingBreakdownCard({
  record,
  title = "Total shipping cost",
  showTotalsRow = true,
  marginTop = "0",
  marginBottom = "0",
}: CargoPricingBreakdownCardProps) {
  const {
    lines,
    dollarRateNgn,
    totalFreightNgn,
    totalFreightUsd,
    totalClearanceNgn,
    packingFeeNgn,
    additionalFeeNgn,
    fuelSurchargePct,
    grandTotalNgn,
  } = resolveCargoBreakdownDisplayLines(record)

  if (lines.length === 0) {
    return null
  }

  return (
    <div
      style={{
        marginTop,
        marginBottom,
        padding: "12px 14px",
        borderRadius: "10px",
        backgroundColor: "#f8fafc",
        border: "1px solid #cbd5e1",
        display: "flex",
        flexDirection: "column",
        gap: "10px",
      }}
    >
      {/* Header row with FX rate callout */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "8px",
          paddingBottom: "8px",
          borderBottom: "1px solid #e2e8f0",
        }}
      >
        <span
          style={{
            fontSize: "13px",
            fontWeight: 700,
            color: "var(--color-dheir-ink, #0f172a)",
          }}
        >
          {title}
        </span>
        {dollarRateNgn ? (
          <span
            style={{
              fontSize: "11px",
              fontWeight: 700,
              color: "#b91c1c",
              backgroundColor: "#fef2f2",
              border: "1px solid #fecaca",
              padding: "2px 8px",
              borderRadius: "999px",
            }}
          >
            USD to Naira exchange rate: ₦{dollarRateNgn.toLocaleString("en-NG")}
          </span>
        ) : null}
      </div>

      {/* Per-tier itemized breakdown */}
      {lines.map((line) => (
        <div
          key={line.key}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            paddingBottom: "8px",
            borderBottom: "1px dashed #cbd5e1",
            fontSize: "12px",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "6px",
            }}
          >
            <span style={{ color: line.color, fontWeight: 700 }}>
              {line.label}
            </span>
            {line.edd ? (
              <span style={{ fontSize: "11px", color: "#64748b", fontWeight: 600 }}>
                EDD: {line.edd}
              </span>
            ) : null}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "6px 14px",
              fontSize: "12px",
              color: "#334155",
            }}
          >
            <div>
              <span style={{ color: "#64748b" }}>Weight: </span>
              <strong style={{ color: "#0f172a" }}>
                {line.weight > 0 ? `${line.weight.toFixed(2)} ${line.unit}` : "N/A"}
              </strong>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Fuel: </span>
              <strong style={{ color: "#0f172a" }}>
                {fuelSurchargePct.toFixed(2)}%
              </strong>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Unit rate: </span>
              <strong style={{ color: "#0f172a" }}>
                {line.unitRateLabel || line.rateDetail || "Standard"}
              </strong>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Shipping total: </span>
              <strong style={{ color: "#0f172a" }}>
                {line.freightUsd != null ? `${formatUsdAmount(line.freightUsd)} · ` : ""}
                {line.freightNgn != null
                  ? formatNgnAmount(line.freightNgn)
                  : formatNgnAmount(line.cost)}
              </strong>
            </div>
            <div>
              <span style={{ color: "#64748b" }}>Customs clearance fee: </span>
              <strong style={{ color: "#0f172a" }}>
                {line.clearanceNgn != null ? formatNgnAmount(line.clearanceNgn) : "₦0.00"}
              </strong>
            </div>
            {lines.length === 1 ? (
              <div>
                <span style={{ color: "#64748b" }}>Packing fee: </span>
                <strong style={{ color: "#0f172a" }}>
                  {formatNgnAmount(packingFeeNgn)}
                </strong>
              </div>
            ) : null}
          </div>
        </div>
      ))}

      {/* Shipment-level fees & Naira Grand Total */}
      {showTotalsRow && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "6px",
            fontSize: "12px",
            color: "#334155",
          }}
        >
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
              gap: "4px 14px",
              fontSize: "11.5px",
            }}
          >
            {lines.length > 1 && totalFreightNgn !== null ? (
              <div>
                <span style={{ color: "#64748b" }}>Shipping Total: </span>
                <strong style={{ color: "#0f172a" }}>
                  {totalFreightUsd != null ? `${formatUsdAmount(totalFreightUsd)} · ` : ""}
                  {formatNgnAmount(totalFreightNgn)}
                </strong>
              </div>
            ) : null}
            {lines.length > 1 && totalClearanceNgn !== null ? (
              <div>
                <span style={{ color: "#64748b" }}>Clearance Total: </span>
                <strong style={{ color: "#0f172a" }}>
                  {formatNgnAmount(totalClearanceNgn)}
                </strong>
              </div>
            ) : null}
            {lines.length > 1 ? (
              <div>
                <span style={{ color: "#64748b" }}>Packing fee: </span>
                <strong style={{ color: "#0f172a" }}>
                  {formatNgnAmount(packingFeeNgn)}
                </strong>
              </div>
            ) : null}
            <div>
              <span style={{ color: "#64748b" }}>Additional fees: </span>
              <strong style={{ color: "#0f172a" }}>
                {formatNgnAmount(additionalFeeNgn)}
              </strong>
            </div>
          </div>

          {grandTotalNgn > 0 && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                paddingTop: "6px",
                borderTop: "1px solid #cbd5e1",
                fontSize: "13px",
              }}
            >
              <span style={{ fontWeight: 700, color: "#0f172a" }}>
                Naira&apos;s total cost:
              </span>
              <span style={{ fontWeight: 800, fontSize: "14px", color: "#1d4ed8" }}>
                {formatNgnAmount(grandTotalNgn)}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
