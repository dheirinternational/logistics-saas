import type { QuoteResult, QuoteResultLine } from "@/lib/portal/quote/types"
import type { SeaPricingTemplate } from "@/types/entityTypeDef"
import { toast } from "@/lib/ui/toast"

type ItemCartType = {
  id: number
  name: string
  weight: number
  unit?: "kg" | "cbm"
  numberOfItems: number
}

export function computeSeaShippingQuotation(
  itemCart: ItemCartType[],
  templates: SeaPricingTemplate[],
): QuoteResult {
  const byName = new Map<string, SeaPricingTemplate>()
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
  let totalNgn = 0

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
    const totalMeasure = matched.reduce(
      (acc, item) =>
        acc +
        Math.max(0, Number(item.weight) || 0) *
          Math.max(0, Number(item.numberOfItems) || 0),
      0,
    )

    const shippingNgn = totalMeasure * (Number(tpl.price) || 0)
    const clearanceNgn = totalMeasure * (Number(tpl.clearance) || 0)
    totalNgn += shippingNgn + clearanceNgn

    goods.push({
      itemName: name,
      price: shippingNgn.toFixed(2),
      clearanceFee: clearanceNgn.toFixed(2),
      expectedDeliveryWindow: `${tpl.min_duration} - ${tpl.max_duration} ${tpl.duration_type}`,
      quantity,
      totalWeight: Number(totalMeasure.toFixed(2)),
      unit: tpl.rate_unit === "kg" ? "kg" : "cbm",
    })
  }

  return {
    goods,
    totalPrice: totalNgn.toFixed(2),
  }
}

export const generateSeaShippingQuotation = async (itemCart: ItemCartType[]) => {
  try {
    const res = await fetch(`/api/pricing_template/sea`, { cache: "no-store" })
    const result = await res.json()

    if (!res.ok) {
      toast.error(result.message || "Could not load sea rates")
      return
    }

    const templates: SeaPricingTemplate[] = Array.isArray(result.data) ? result.data : []
    return computeSeaShippingQuotation(itemCart, templates)
  } catch (err) {
    toast.error("Error Getting Sea shipping Quotation")
    console.error("Error Getting Sea shipping Quotation", err)
  }
}
