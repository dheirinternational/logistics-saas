"use client"

import {
  formatNgnAmount,
  type CargoLineBreakdown,
} from "@/lib/shipments/priceBreakdown"

type VettedCargoBreakdownPreviewProps = {
  breakdown: CargoLineBreakdown
  accentColor: string
  borderColor: string
  onApplyCalculatedPrice?: (price: number) => void
  onApplyImpliedWeight?: (weight: number) => void
}

/**
 * Displays live Freight + Clearance + Rate breakdown inside a vetted cargo tier box.
 */
export function VettedCargoBreakdownPreview({
  breakdown,
  accentColor,
  borderColor,
  onApplyCalculatedPrice,
  onApplyImpliedWeight,
}: VettedCargoBreakdownPreviewProps) {
  const hasWeight = breakdown.weight > 0
  const hasEnteredPrice = breakdown.enteredPriceNgn > 0

  if (!hasWeight && !hasEnteredPrice) {
    return null
  }

  const unitUpper = breakdown.unit.toUpperCase()
  const fxNote = breakdown.dollarRateNgn
    ? `$1 = ₦${breakdown.dollarRateNgn.toLocaleString("en-NG")}`
    : null

  return (
    <div
      style={{
        marginTop: "10px",
        padding: "10px 12px",
        borderRadius: "6px",
        background: "#ffffff",
        border: `1px solid ${borderColor}`,
        display: "flex",
        flexDirection: "column",
        gap: "6px",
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
        <span style={{ fontWeight: 600, color: accentColor }}>
          Price breakdown ({breakdown.label})
        </span>
        <span style={{ fontSize: "11px", color: "var(--color-dheir-muted)" }}>
          Rate: {breakdown.rateLabel}
          {fxNote ? ` · ${fxNote}` : ""}
          {breakdown.clearanceUnitNgn > 0
            ? ` · Clearance ${formatNgnAmount(breakdown.clearanceUnitNgn)}/${unitUpper}`
            : breakdown.tier === "sea"
              ? " · Clearance included"
              : ""}
        </span>
      </div>

      {hasWeight ? (
        <>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
              gap: "6px 12px",
              color: "var(--color-dheir-ink)",
            }}
          >
            <div>
              <span style={{ color: "var(--color-dheir-muted)" }}>
                Shipping / Freight:{" "}
              </span>
              <strong>{formatNgnAmount(breakdown.freightNgn)}</strong>
              <div style={{ fontSize: "11px", color: "var(--color-dheir-muted)" }}>
                {breakdown.tier === "sea"
                  ? `${breakdown.weight} ${unitUpper} × ${formatNgnAmount(breakdown.shippingUnitNgn)}/${unitUpper}`
                  : `${breakdown.weight} ${unitUpper} × ${breakdown.rateLabel.split("/")[0]} × ₦${(breakdown.dollarRateNgn ?? 1500).toLocaleString("en-NG")}${breakdown.standardFreightUsd != null ? ` ($${breakdown.standardFreightUsd.toFixed(2)})` : ""}`}
              </div>
            </div>

            <div>
              <span style={{ color: "var(--color-dheir-muted)" }}>
                Clearance fee:{" "}
              </span>
              <strong>{formatNgnAmount(breakdown.clearanceNgn)}</strong>
              <div style={{ fontSize: "11px", color: "var(--color-dheir-muted)" }}>
                {breakdown.clearanceUnitNgn > 0
                  ? `${breakdown.weight} ${unitUpper} × ${formatNgnAmount(breakdown.clearanceUnitNgn)}/${unitUpper}`
                  : "Included in freight rate"}
              </div>
            </div>

            <div>
              <span style={{ color: "var(--color-dheir-muted)" }}>
                {hasEnteredPrice ? "Subtotal:" : "Calculated price:"}{" "}
              </span>
              <strong>
                {formatNgnAmount(
                  hasEnteredPrice
                    ? breakdown.enteredPriceNgn
                    : breakdown.standardTotalNgn,
                )}
              </strong>
              <div style={{ fontSize: "11px", color: "var(--color-dheir-muted)" }}>
                {formatNgnAmount(breakdown.effectiveAllInUnitNgn)}/{unitUpper}
                {breakdown.usdEquivalent != null
                  ? ` · $${breakdown.usdEquivalent.toFixed(2)} USD eq.`
                  : ""}
              </div>
            </div>
          </div>

          {hasEnteredPrice && !breakdown.matchesStandardRate && (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: "8px",
                paddingTop: "6px",
                borderTop: "1px dashed #cbd5e1",
                fontSize: "11px",
              }}
            >
              <span style={{ color: "var(--color-dheir-muted)" }}>
                Standard quote: <strong>{formatNgnAmount(breakdown.standardTotalNgn)}</strong>{" "}
                ({breakdown.adjustmentNgn >= 0 ? "+" : ""}
                {formatNgnAmount(breakdown.adjustmentNgn)} adjustment)
              </span>
              {onApplyCalculatedPrice && breakdown.standardTotalNgn > 0 && (
                <button
                  type="button"
                  onClick={() => onApplyCalculatedPrice(breakdown.standardTotalNgn)}
                  style={{
                    fontSize: "11px",
                    fontWeight: 600,
                    padding: "3px 8px",
                    borderRadius: "4px",
                    border: `1px solid ${borderColor}`,
                    background: "#f8fafc",
                    color: accentColor,
                    cursor: "pointer",
                  }}
                >
                  Use calculated ({formatNgnAmount(breakdown.standardTotalNgn)})
                </button>
              )}
            </div>
          )}

          {!hasEnteredPrice &&
            breakdown.standardTotalNgn > 0 &&
            onApplyCalculatedPrice && (
              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  paddingTop: "4px",
                }}
              >
                <button
                  type="button"
                  onClick={() => onApplyCalculatedPrice(breakdown.standardTotalNgn)}
                  style={{
                    fontSize: "11px",
                    fontWeight: 600,
                    padding: "3px 8px",
                    borderRadius: "4px",
                    border: `1px solid ${borderColor}`,
                    background: "#f8fafc",
                    color: accentColor,
                    cursor: "pointer",
                  }}
                >
                  Apply {formatNgnAmount(breakdown.standardTotalNgn)} to Price
                </button>
              </div>
            )}
        </>
      ) : (
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "8px",
          }}
        >
          <div style={{ color: "var(--color-dheir-ink)" }}>
            <span>
              Entered price: <strong>{formatNgnAmount(breakdown.enteredPriceNgn)}</strong>
              {breakdown.usdEquivalent != null
                ? ` ($${breakdown.usdEquivalent.toFixed(2)})`
                : ""}
            </span>
            {breakdown.impliedWeight != null && breakdown.impliedWeight > 0 && (
              <div style={{ fontSize: "11px", color: "var(--color-dheir-muted)", marginTop: "2px" }}>
                At {formatNgnAmount(breakdown.allInUnitNgn)}/{unitUpper} all in:{" "}
                <strong>~{breakdown.impliedWeight.toFixed(2)} {unitUpper}</strong>{" "}
                (Shipping {formatNgnAmount(breakdown.freightNgn)} + Clearance{" "}
                {formatNgnAmount(breakdown.clearanceNgn)})
              </div>
            )}
          </div>
          {breakdown.impliedWeight != null &&
            breakdown.impliedWeight > 0 &&
            onApplyImpliedWeight && (
              <button
                type="button"
                onClick={() => onApplyImpliedWeight(breakdown.impliedWeight!)}
                style={{
                  fontSize: "11px",
                  fontWeight: 600,
                  padding: "3px 8px",
                  borderRadius: "4px",
                  border: `1px solid ${borderColor}`,
                  background: "#f8fafc",
                  color: accentColor,
                  cursor: "pointer",
                }}
              >
                Fill {breakdown.impliedWeight.toFixed(2)} {unitUpper}
              </button>
            )}
        </div>
      )}
    </div>
  )
}
