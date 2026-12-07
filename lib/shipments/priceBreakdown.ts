export type CargoTierKey = "air_gz" | "air_hk" | "sea"
export type SeaGoodsVariant = "normal_goods" | "special_goods"

export type CargoPricingRateConfig = {
  airGzRateUsd: number
  airGzClearanceNgn: number
  airHkRateUsd: number
  airHkClearanceNgn: number
  seaNormalRateNgn: number
  seaSpecialRateNgn: number
  seaClearanceNgn: number
  dollarRateNgn: number
}

export const DEFAULT_CARGO_PRICING_CONFIG: CargoPricingRateConfig = {
  airGzRateUsd: 11.5,
  airGzClearanceNgn: 1200,
  airHkRateUsd: 12.7,
  airHkClearanceNgn: 1200,
  seaNormalRateNgn: 550000,
  seaSpecialRateNgn: 600000,
  seaClearanceNgn: 0,
  dollarRateNgn: 1500,
}

export type CargoLineBreakdown = {
  tier: CargoTierKey
  label: string
  unit: "kg" | "cbm"
  weight: number
  pieces: number
  seaVariant?: SeaGoodsVariant
  rateLabel: string
  dollarRateNgn: number | null
  shippingUnitNgn: number
  clearanceUnitNgn: number
  allInUnitNgn: number
  effectiveAllInUnitNgn: number
  standardFreightUsd: number | null
  standardFreightNgn: number
  standardClearanceNgn: number
  standardTotalNgn: number
  enteredPriceNgn: number
  freightNgn: number
  clearanceNgn: number
  adjustmentNgn: number
  matchesStandardRate: boolean
  impliedWeight: number | null
  usdEquivalent: number | null
  edd?: string | null
}

export type ShipmentPricingSnapshot = {
  dollarRateNgn: number
  lines: CargoLineBreakdown[]
  totalFreightNgn: number
  totalClearanceNgn: number
  grandTotalNgn: number
  computedAt: string
}

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function formatNgnAmount(value: number): string {
  return `₦${roundCurrency(value).toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function inferSeaVariant(
  weight: number,
  enteredPrice: number,
  config: CargoPricingRateConfig,
): SeaGoodsVariant {
  if (weight <= 0 || enteredPrice <= 0) return "normal_goods"
  const effectivePerUnit = enteredPrice / weight
  const diffNormal = Math.abs(effectivePerUnit - config.seaNormalRateNgn)
  const diffSpecial = Math.abs(effectivePerUnit - config.seaSpecialRateNgn)
  return diffSpecial < diffNormal ? "special_goods" : "normal_goods"
}

export function buildCargoPricingConfig(params: {
  airTemplates?: Array<{ name?: string; price?: number | string; clearance?: number | string }>
  seaTemplates?: Array<{ name?: string; price?: number | string; clearance?: number | string }>
  dollarRateNgn?: number | string | null
}): CargoPricingRateConfig {
  const next: CargoPricingRateConfig = { ...DEFAULT_CARGO_PRICING_CONFIG }

  const fx = Number(params.dollarRateNgn)
  if (Number.isFinite(fx) && fx > 0) {
    next.dollarRateNgn = fx
  }

  for (const row of params.airTemplates ?? []) {
    const name = String(row.name ?? "").toLowerCase()
    const price = Number(row.price)
    const clearance = Number(row.clearance)
    if (name === "normal_goods") {
      if (Number.isFinite(price) && price > 0) next.airGzRateUsd = price
      if (Number.isFinite(clearance) && clearance >= 0) next.airGzClearanceNgn = clearance
    } else if (name === "special_goods") {
      if (Number.isFinite(price) && price > 0) next.airHkRateUsd = price
      if (Number.isFinite(clearance) && clearance >= 0) next.airHkClearanceNgn = clearance
    }
  }

  for (const row of params.seaTemplates ?? []) {
    const name = String(row.name ?? "").toLowerCase()
    const price = Number(row.price)
    const clearance = Number(row.clearance)
    if (name === "normal_goods") {
      if (Number.isFinite(price) && price > 0) next.seaNormalRateNgn = price
      if (Number.isFinite(clearance) && clearance >= 0) next.seaClearanceNgn = clearance
    } else if (name === "special_goods") {
      if (Number.isFinite(price) && price > 0) next.seaSpecialRateNgn = price
    }
  }

  return next
}

export function calculateCargoLineBreakdown(input: {
  tier: CargoTierKey
  weight: number
  pieces?: number
  unit?: "kg" | "cbm"
  enteredPrice: number
  edd?: string | null
  seaVariant?: SeaGoodsVariant
  config?: CargoPricingRateConfig
}): CargoLineBreakdown {
  const config = input.config ?? DEFAULT_CARGO_PRICING_CONFIG
  const weight = Number.isFinite(input.weight) && input.weight > 0 ? input.weight : 0
  const enteredPriceNgn =
    Number.isFinite(input.enteredPrice) && input.enteredPrice > 0
      ? roundCurrency(input.enteredPrice)
      : 0
  const pieces =
    Number.isFinite(input.pieces) && (input.pieces ?? 0) > 0
      ? Math.round(input.pieces!)
      : 1

  const unit: "kg" | "cbm" =
    input.unit === "cbm" || input.unit === "kg"
      ? input.unit
      : input.tier === "sea"
        ? "cbm"
        : "kg"

  let label = "Air GZ (Normal)"
  let rateLabel = `$${config.airGzRateUsd.toFixed(2)}/${unit}`
  let dollarRateNgn: number | null = config.dollarRateNgn
  let shippingUnitNgn = roundCurrency(config.airGzRateUsd * config.dollarRateNgn)
  let clearanceUnitNgn = roundCurrency(config.airGzClearanceNgn)
  let seaVariant: SeaGoodsVariant | undefined

  if (input.tier === "air_hk") {
    label = "Air HK (Sensitive)"
    rateLabel = `$${config.airHkRateUsd.toFixed(2)}/${unit}`
    dollarRateNgn = config.dollarRateNgn
    shippingUnitNgn = roundCurrency(config.airHkRateUsd * config.dollarRateNgn)
    clearanceUnitNgn = roundCurrency(config.airHkClearanceNgn)
  } else if (input.tier === "sea") {
    seaVariant =
      input.seaVariant ?? inferSeaVariant(weight, enteredPriceNgn, config)
    const seaRate =
      seaVariant === "special_goods"
        ? config.seaSpecialRateNgn
        : config.seaNormalRateNgn
    label = seaVariant === "special_goods" ? "Sea Cargo (Special)" : "Sea Cargo"
    rateLabel = `${formatNgnAmount(seaRate)}/${unit}`
    dollarRateNgn = null
    shippingUnitNgn = roundCurrency(seaRate)
    clearanceUnitNgn = roundCurrency(config.seaClearanceNgn)
  }

  const allInUnitNgn = roundCurrency(shippingUnitNgn + clearanceUnitNgn)
  const standardFreightUsd =
    input.tier === "sea"
      ? null
      : roundCurrency(
          weight *
            (input.tier === "air_hk" ? config.airHkRateUsd : config.airGzRateUsd),
        )
  const standardFreightNgn = roundCurrency(weight * shippingUnitNgn)
  const standardClearanceNgn = roundCurrency(weight * clearanceUnitNgn)
  const standardTotalNgn = roundCurrency(standardFreightNgn + standardClearanceNgn)

  const impliedWeight =
    enteredPriceNgn > 0 && allInUnitNgn > 0
      ? roundCurrency(enteredPriceNgn / allInUnitNgn)
      : null

  const effectiveWeight = weight > 0 ? weight : (impliedWeight ?? 0)
  const targetPrice = enteredPriceNgn > 0 ? enteredPriceNgn : standardTotalNgn

  const rawClearance =
    weight > 0
      ? standardClearanceNgn
      : roundCurrency(effectiveWeight * clearanceUnitNgn)
  const clearanceNgn =
    targetPrice > 0
      ? roundCurrency(Math.min(rawClearance, targetPrice))
      : rawClearance
  const freightNgn =
    targetPrice > 0
      ? roundCurrency(Math.max(0, targetPrice - clearanceNgn))
      : standardFreightNgn

  const adjustmentNgn =
    weight > 0 && enteredPriceNgn > 0
      ? roundCurrency(enteredPriceNgn - standardTotalNgn)
      : 0
  const matchesStandardRate =
    weight > 0 && enteredPriceNgn > 0 && Math.abs(adjustmentNgn) < 1

  const effectiveAllInUnitNgn =
    weight > 0 && enteredPriceNgn > 0
      ? roundCurrency(enteredPriceNgn / weight)
      : allInUnitNgn

  const usdEquivalent =
    config.dollarRateNgn > 0 && targetPrice > 0
      ? roundCurrency(targetPrice / config.dollarRateNgn)
      : null

  return {
    tier: input.tier,
    label,
    unit,
    weight,
    pieces,
    seaVariant,
    rateLabel,
    dollarRateNgn,
    shippingUnitNgn,
    clearanceUnitNgn,
    allInUnitNgn,
    effectiveAllInUnitNgn,
    standardFreightUsd,
    standardFreightNgn,
    standardClearanceNgn,
    standardTotalNgn,
    enteredPriceNgn,
    freightNgn,
    clearanceNgn,
    adjustmentNgn,
    matchesStandardRate,
    impliedWeight,
    usdEquivalent,
    edd: input.edd ?? null,
  }
}

export function buildShipmentPricingSnapshot(params: {
  config: CargoPricingRateConfig
  airGz?: { weight: number; pieces?: number; unit?: "kg" | "cbm"; cost: number; edd?: string | null }
  airHk?: { weight: number; pieces?: number; unit?: "kg" | "cbm"; cost: number; edd?: string | null }
  sea?: {
    weight: number
    pieces?: number
    unit?: "kg" | "cbm"
    cost: number
    edd?: string | null
    seaVariant?: SeaGoodsVariant
  }
}): ShipmentPricingSnapshot {
  const lines: CargoLineBreakdown[] = []

  if (params.airGz && (params.airGz.weight > 0 || params.airGz.cost > 0)) {
    lines.push(
      calculateCargoLineBreakdown({
        tier: "air_gz",
        weight: params.airGz.weight,
        pieces: params.airGz.pieces,
        unit: params.airGz.unit,
        enteredPrice: params.airGz.cost,
        edd: params.airGz.edd,
        config: params.config,
      }),
    )
  }

  if (params.airHk && (params.airHk.weight > 0 || params.airHk.cost > 0)) {
    lines.push(
      calculateCargoLineBreakdown({
        tier: "air_hk",
        weight: params.airHk.weight,
        pieces: params.airHk.pieces,
        unit: params.airHk.unit,
        enteredPrice: params.airHk.cost,
        edd: params.airHk.edd,
        config: params.config,
      }),
    )
  }

  if (params.sea && (params.sea.weight > 0 || params.sea.cost > 0)) {
    lines.push(
      calculateCargoLineBreakdown({
        tier: "sea",
        weight: params.sea.weight,
        pieces: params.sea.pieces,
        unit: params.sea.unit,
        enteredPrice: params.sea.cost,
        edd: params.sea.edd,
        seaVariant: params.sea.seaVariant,
        config: params.config,
      }),
    )
  }

  const totalFreightNgn = roundCurrency(
    lines.reduce((acc, line) => acc + line.freightNgn, 0),
  )
  const totalClearanceNgn = roundCurrency(
    lines.reduce((acc, line) => acc + line.clearanceNgn, 0),
  )
  const grandTotalNgn = roundCurrency(
    lines.reduce(
      (acc, line) =>
        acc + (line.enteredPriceNgn > 0 ? line.enteredPriceNgn : line.standardTotalNgn),
      0,
    ),
  )

  return {
    dollarRateNgn: params.config.dollarRateNgn,
    lines,
    totalFreightNgn,
    totalClearanceNgn,
    grandTotalNgn,
    computedAt: new Date().toISOString(),
  }
}

export function parseShipmentPricingSnapshot(
  raw: unknown,
): ShipmentPricingSnapshot | null {
  if (!raw) return null
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw
    if (
      parsed &&
      typeof parsed === "object" &&
      Array.isArray((parsed as ShipmentPricingSnapshot).lines) &&
      (parsed as ShipmentPricingSnapshot).lines.length > 0
    ) {
      return parsed as ShipmentPricingSnapshot
    }
  } catch {
    return null
  }
  return null
}

/**
 * Produces displayable cargo lines from either a saved snapshot or raw shipment/request columns.
 */
export function resolveCargoBreakdownDisplayLines(row: {
  pricing_breakdown?: unknown
  pricingBreakdown?: unknown
  air_gz_weight?: number | string | null
  airGzWeight?: number | string | null
  air_gz_weight_unit?: string | null
  airGzWeightUnit?: string | null
  air_gz_cost?: number | string | null
  airGzCost?: number | string | null
  air_gz_pieces?: number | string | null
  airGzPieces?: number | string | null
  air_gz_expected_arrival_date?: string | null
  airGzExpectedArrivalDate?: string | null
  air_hk_weight?: number | string | null
  airHkWeight?: number | string | null
  air_hk_weight_unit?: string | null
  airHkWeightUnit?: string | null
  air_hk_cost?: number | string | null
  airHkCost?: number | string | null
  air_hk_pieces?: number | string | null
  airHkPieces?: number | string | null
  air_hk_expected_arrival_date?: string | null
  airHkExpectedArrivalDate?: string | null
  sea_weight?: number | string | null
  seaWeight?: number | string | null
  sea_weight_unit?: string | null
  seaWeightUnit?: string | null
  sea_cost?: number | string | null
  seaCost?: number | string | null
  sea_pieces?: number | string | null
  seaPieces?: number | string | null
  sea_expected_arrival_date?: string | null
  seaExpectedArrivalDate?: string | null
}): {
  lines: Array<{
    key: string
    label: string
    color: string
    weight: number
    unit: string
    cost: number
    freightNgn: number | null
    clearanceNgn: number | null
    rateDetail: string | null
    edd: string | null
  }>
  dollarRateNgn: number | null
  totalFreightNgn: number | null
  totalClearanceNgn: number | null
} {
  const snapshot = parseShipmentPricingSnapshot(
    row.pricing_breakdown ?? row.pricingBreakdown,
  )
  if (snapshot) {
    const lines = snapshot.lines.map((line) => {
      const color =
        line.tier === "air_gz"
          ? "var(--color-dheir-blue)"
          : line.tier === "air_hk"
            ? "var(--color-dheir-orange)"
            : "var(--color-dheir-navy, #1e3a8a)"
      const rateDetail =
        line.matchesStandardRate && line.dollarRateNgn
          ? `${line.rateLabel} × ₦${line.dollarRateNgn.toLocaleString("en-NG")} + ₦${line.clearanceUnitNgn.toLocaleString("en-NG")}/${line.unit}`
          : line.matchesStandardRate
            ? `${line.rateLabel}${line.clearanceUnitNgn > 0 ? ` + ₦${line.clearanceUnitNgn.toLocaleString("en-NG")}/${line.unit}` : ""}`
            : line.weight > 0
              ? `₦${line.effectiveAllInUnitNgn.toLocaleString("en-NG", { maximumFractionDigits: 2 })}/${line.unit}`
              : null

      return {
        key: line.tier,
        label: line.label,
        color,
        weight: line.weight,
        unit: line.unit.toUpperCase(),
        cost: line.enteredPriceNgn > 0 ? line.enteredPriceNgn : line.standardTotalNgn,
        freightNgn: line.freightNgn,
        clearanceNgn: line.clearanceNgn,
        rateDetail,
        edd: line.edd ? String(line.edd).split("T")[0] : null,
      }
    })

    return {
      lines,
      dollarRateNgn: snapshot.dollarRateNgn,
      totalFreightNgn: snapshot.totalFreightNgn,
      totalClearanceNgn: snapshot.totalClearanceNgn,
    }
  }

  // Fallback for historical records without saved snapshot
  const lines: Array<{
    key: string
    label: string
    color: string
    weight: number
    unit: string
    cost: number
    freightNgn: number | null
    clearanceNgn: number | null
    rateDetail: string | null
    edd: string | null
  }> = []

  const addFallback = (params: {
    key: CargoTierKey
    label: string
    color: string
    weightRaw: unknown
    unitRaw: unknown
    defaultUnit: string
    costRaw: unknown
    eddRaw: unknown
    defaultClearancePerUnit: number
  }) => {
    const w = Number(params.weightRaw ?? 0)
    const c = Number(params.costRaw ?? 0)
    if (w <= 0 && c <= 0) return

    const canDeriveClearance =
      w > 0 && c > 0 && c >= w * params.defaultClearancePerUnit
    const derivedClearance =
      canDeriveClearance && params.defaultClearancePerUnit > 0
        ? roundCurrency(w * params.defaultClearancePerUnit)
        : canDeriveClearance
          ? 0
          : null
    const derivedFreight =
      derivedClearance !== null ? roundCurrency(c - derivedClearance) : null

    lines.push({
      key: params.key,
      label: params.label,
      color: params.color,
      weight: w,
      unit: String(params.unitRaw || params.defaultUnit).toUpperCase(),
      cost: c,
      freightNgn: derivedFreight,
      clearanceNgn: derivedClearance,
      rateDetail:
        w > 0 && c > 0
          ? `₦${roundCurrency(c / w).toLocaleString("en-NG", { maximumFractionDigits: 2 })}/${String(params.unitRaw || params.defaultUnit).toLowerCase()}`
          : null,
      edd: params.eddRaw ? String(params.eddRaw).split("T")[0] : null,
    })
  }

  addFallback({
    key: "air_gz",
    label: "Air GZ (Normal)",
    color: "var(--color-dheir-blue)",
    weightRaw: row.air_gz_weight ?? row.airGzWeight,
    unitRaw: row.air_gz_weight_unit ?? row.airGzWeightUnit,
    defaultUnit: "kg",
    costRaw: row.air_gz_cost ?? row.airGzCost,
    eddRaw: row.air_gz_expected_arrival_date ?? row.airGzExpectedArrivalDate,
    defaultClearancePerUnit: DEFAULT_CARGO_PRICING_CONFIG.airGzClearanceNgn,
  })
  addFallback({
    key: "air_hk",
    label: "Air HK (Sensitive)",
    color: "var(--color-dheir-orange)",
    weightRaw: row.air_hk_weight ?? row.airHkWeight,
    unitRaw: row.air_hk_weight_unit ?? row.airHkWeightUnit,
    defaultUnit: "kg",
    costRaw: row.air_hk_cost ?? row.airHkCost,
    eddRaw: row.air_hk_expected_arrival_date ?? row.airHkExpectedArrivalDate,
    defaultClearancePerUnit: DEFAULT_CARGO_PRICING_CONFIG.airHkClearanceNgn,
  })
  addFallback({
    key: "sea",
    label: "Sea Cargo",
    color: "var(--color-dheir-navy, #1e3a8a)",
    weightRaw: row.sea_weight ?? row.seaWeight,
    unitRaw: row.sea_weight_unit ?? row.seaWeightUnit,
    defaultUnit: "cbm",
    costRaw: row.sea_cost ?? row.seaCost,
    eddRaw: row.sea_expected_arrival_date ?? row.seaExpectedArrivalDate,
    defaultClearancePerUnit: 0,
  })

  const allHaveSplit =
    lines.length > 0 && lines.every((l) => l.freightNgn !== null && l.clearanceNgn !== null)

  return {
    lines,
    dollarRateNgn: null,
    totalFreightNgn: allHaveSplit
      ? roundCurrency(lines.reduce((s, l) => s + (l.freightNgn ?? 0), 0))
      : null,
    totalClearanceNgn: allHaveSplit
      ? roundCurrency(lines.reduce((s, l) => s + (l.clearanceNgn ?? 0), 0))
      : null,
  }
}
