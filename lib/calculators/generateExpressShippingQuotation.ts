import type { MoneyExchangeRate, QuoteResult, QuoteResultLine } from "@/lib/portal/quote/types"
import type { ExpressPricingTemplate } from "@/types/entityTypeDef"
import { toast } from "@/lib/ui/toast"

type ItemCartType = {
  id: number
  name: string
  weight: number
  unit?: "kg" | "cbm"
  numberOfItems: number
}

const EXPRESS_WEIGHT_BASED_NAMES = new Set([
  "items_above_20kg",
  "items_below_20kg",
])

const EXPRESS_DISPLAY_ORDER = [
  "items_below_20kg",
  "items_above_20kg",
  "phone",
  "laptop",
  "tablet_below_1kg",
  "tablet_above_1kg",
] as const

export function isWeightBasedExpressCategory(name: string | undefined | null): boolean {
  if (!name) return false
  return EXPRESS_WEIGHT_BASED_NAMES.has(name.trim().toLowerCase())
}

export function computeExpressShippingQuotation(
  itemCart: ItemCartType[],
  templates: ExpressPricingTemplate[],
  nairaPerUsd: number,
): QuoteResult {
  const byName = new Map<string, ExpressPricingTemplate>()
  for (const tpl of templates) {
    if (tpl?.name) {
      byName.set(String(tpl.name).trim().toLowerCase(), tpl)
    }
  }

  const orderedNames = Array.from(
    new Set([
      ...EXPRESS_DISPLAY_ORDER,
      ...templates.map((t) => String(t.name).trim().toLowerCase()),
    ]),
  )

  const goods: QuoteResultLine[] = []
  let totalUsd = 0

  for (const name of orderedNames) {
    const tpl = byName.get(name)
    if (!tpl) continue

    const matched = itemCart.filter(
      (item) => String(item.name || "").trim().toLowerCase() === name,
    )
    const quantity = matched.reduce(
      (acc, item) => acc + Math.max(0, Number(item.numberOfItems) || 0),
      0,
    )

    const isWeightBased = isWeightBasedExpressCategory(name)
    const totalWeight = isWeightBased
      ? matched.reduce(
          (acc, item) =>
            acc +
            Math.max(0, Number(item.weight) || 0) *
              Math.max(0, Number(item.numberOfItems) || 0),
          0,
        )
      : 0

    const billableUnits = isWeightBased ? totalWeight : quantity
    const unitPriceUsd = Number(tpl.price) || 0
    const unitClearanceNgn = Number(tpl.clearance) || 0

    const shippingUsd = billableUnits * unitPriceUsd
    const clearanceNgn = billableUnits * unitClearanceNgn
    const clearanceUsd = nairaPerUsd > 0 ? clearanceNgn / nairaPerUsd : 0

    totalUsd += shippingUsd + clearanceUsd

    goods.push({
      itemName: name,
      price: shippingUsd.toFixed(2),
      clearanceFee: clearanceNgn.toFixed(2),
      expectedDeliveryWindow: `${tpl.min_duration} - ${tpl.max_duration} ${tpl.duration_type}`,
      quantity,
      ...(isWeightBased ? { totalWeight: Number(totalWeight.toFixed(2)), unit: "kg" as const } : {}),
    })
  }

  return {
    goods,
    totalPrice: totalUsd.toFixed(2),
  }
}

export const generateExpressShippingQuotation = async (itemCart: ItemCartType[]) => {
  try {
    const [res, moneyRatesRes] = await Promise.all([
      fetch(`/api/pricing_template/express`, { cache: "no-store" }),
      fetch(`/api/money-exchange-rate`, { cache: "no-store" }),
    ])

    const [result, moneyRatesResult] = await Promise.all([
      res.json(),
      moneyRatesRes.json(),
    ])

    if (!res.ok) {
      toast.error(result.message || "Could not load express rates")
      return
    }

    if (!moneyRatesRes.ok) {
      toast.error(moneyRatesResult.message || "Could not load exchange rates")
      return
    }

    const moneyRatesData: MoneyExchangeRate | undefined =
      moneyRatesResult.data?.find((r: MoneyExchangeRate) => r.name === "dollar_to_naira") ??
      moneyRatesResult.data?.[0]

    const nairaPerUsd = Number(moneyRatesData?.currency_two) || 1500
    const templates: ExpressPricingTemplate[] = Array.isArray(result.data) ? result.data : []

    return computeExpressShippingQuotation(itemCart, templates, nairaPerUsd)
  } catch (err) {
    toast.error("Error Getting Express shipping Quotation")
    console.error("Error Getting Express shipping Quotation", err)
  }
}
