"use client"

import {
  formatNgnAmount,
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
 * Shared read-only price & cargo breakdown panel for admin and customer views.
 */
export function CargoPricingBreakdownCard({
  record,
  title = "Cargo & Price Breakdown:",
  showTotalsRow = true,
  marginTop = "0",
  marginBottom = "0",
}: CargoPricingBreakdownCardProps) {
  const { lines, dollarRateNgn, totalFreightNgn, totalClearanceNgn } =
    resolveCargoBreakdownDisplayLines(record)

  if (lines.length === 0) {
    return null
  }

  const grandTotal = lines.reduce((sum, l) => sum + (l.cost || 0), 0)

  return (
    <div
      style={{
        marginTop,
        marginBottom,
        padding: "10px 12px",
        borderRadius: "8px",
        backgroundColor: "#f8fafc",
        border: "1px solid #e2e8f0",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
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
        <span
          style={{
            fontSize: "12px",
            fontWeight: 600,
            color: "var(--color-dheir-ink)",
          }}
        >
          {title}
        </span>
        {dollarRateNgn ? (
          <span style={{ fontSize: "11px", color: "var(--color-dheir-muted)" }}>
            FX: $1 = ₦{dollarRateNgn.toLocaleString("en-NG")}
          </span>
        ) : null}
      </div>

      {lines.map((line) => (
        <div
          key={line.key}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "2px",
            paddingBottom: "6px",
            borderBottom: "1px solid #e2e8f0",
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
            <span style={{ color: line.color, fontWeight: 600 }}>
              {line.label}
            </span>
            <span style={{ fontWeight: 600, color: "var(--color-dheir-ink)" }}>
              {line.weight > 0 ? `${line.weight.toFixed(2)} ${line.unit}` : ""}
              {line.weight > 0 && line.cost > 0 ? " · " : ""}
              {line.cost > 0 ? formatNgnAmount(line.cost) : ""}
              {line.edd ? ` · EDD: ${line.edd}` : ""}
            </span>
          </div>

          {(line.freightNgn !== null || line.rateDetail) && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "8px",
                fontSize: "11px",
                color: "var(--color-dheir-muted)",
              }}
            >
              <span>
                {line.freightNgn !== null && line.clearanceNgn !== null
                  ? `Shipping: ${formatNgnAmount(line.freightNgn)} + Clearance: ${formatNgnAmount(line.clearanceNgn)}`
                  : ""}
              </span>
              {line.rateDetail ? <span>{line.rateDetail}</span> : null}
            </div>
          )}
        </div>
      ))}

      {showTotalsRow && totalFreightNgn !== null && totalClearanceNgn !== null && (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "8px",
            fontSize: "11px",
            color: "var(--color-dheir-ink)",
          }}
        >
          <span>
            <strong>Shipping Total:</strong> {formatNgnAmount(totalFreightNgn)}
          </span>
          <span>
            <strong>Clearance Total:</strong> {formatNgnAmount(totalClearanceNgn)}
          </span>
          {grandTotal > 0 && (
            <span>
              <strong>Total:</strong> {formatNgnAmount(grandTotal)}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
