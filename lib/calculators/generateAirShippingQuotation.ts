import type { MoneyExchangeRate, QuoteResult, QuoteResultLine } from "@/lib/portal/quote/types"
import type { AirPricingTemplate } from "@/types/entityTypeDef"
import { toast } from "@/lib/ui/toast"

type ItemCartType = {
  id: number
  name: string
  weight: number
  unit?: "kg" | "cbm"
  numberOfItems: number
}

export function computeAirShippingQuotation(
  itemCart: ItemCartType[],
  templates: AirPricingTemplate[],
  nairaPerUsd: number,
): QuoteResult {
  const byName = new Map<string, AirPricingTemplate>()
  for (const tpl of templates) {
    if (tpl?.name) {
      byName.set(String(tpl.name).trim().toLowerCase(), tpl)
    }
  }

  const orderedNames = Array.from(
    new Set([
      "normal_goods",
      "special_goods",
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
    const totalWeight = matched.reduce(
      (acc, item) =>
        acc +
        Math.max(0, Number(item.weight) || 0) *
          Math.max(0, Number(item.numberOfItems) || 0),
      0,
    )

    const shippingUsd = totalWeight * (Number(tpl.price) || 0)
    const clearanceNgn = totalWeight * (Number(tpl.clearance) || 0)
    const clearanceUsd = nairaPerUsd > 0 ? clearanceNgn / nairaPerUsd : 0
    totalUsd += shippingUsd + clearanceUsd

    goods.push({
      itemName: name,
      price: shippingUsd.toFixed(2),
      clearanceFee: clearanceNgn.toFixed(2),
      expectedDeliveryWindow: `${tpl.min_duration} - ${tpl.max_duration} ${tpl.duration_type}`,
      quantity,
      totalWeight: Number(totalWeight.toFixed(2)),
      unit: tpl.rate_unit === "cbm" ? "cbm" : "kg",
    })
  }

  return {
    goods,
    totalPrice: totalUsd.toFixed(2),
  }
}

export const generateAirShippingQuotation = async (itemCart: ItemCartType[]) => {
  try {
    const [res, moneyRatesRes] = await Promise.all([
      fetch(`/api/pricing_template/air`, { cache: "no-store" }),
      fetch(`/api/money-exchange-rate`, { cache: "no-store" }),
    ])

    const [result, moneyRatesResult] = await Promise.all([
      res.json(),
      moneyRatesRes.json(),
    ])

    if (!res.ok) {
      toast.error(result.message || "Could not load air rates")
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
    const templates: AirPricingTemplate[] = Array.isArray(result.data) ? result.data : []

    return computeAirShippingQuotation(itemCart, templates, nairaPerUsd)
  } catch (err) {
    toast.error("Error Getting Air shipping Quotation")
    console.error("Error Getting Air shipping Quotation", err)
  }
}
