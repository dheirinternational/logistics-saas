"use client"

import { PortalQuoteInfoPanel } from "@/components/portal/quote/PortalQuoteInfoPanel"
import { PortalQuoteItemForm } from "@/components/portal/quote/PortalQuoteItemForms"
import { PortalQuotePageHeader } from "@/components/portal/quote/PortalQuotePageHeader"
import { PortalPolicyInfoButton } from "@/components/portal/PortalPolicyInfoButton"
import { LOGISTICS_SHIPPING_POLICY } from "@/lib/portal/customerPolicies"
import { formatGoodLabel, formatMoney } from "@/lib/portal/quote/format"
import type {
  MoneyExchangeRate,
  QuoteChannel,
  QuoteCurrency,
  QuoteItemCart,
  QuoteResult,
} from "@/lib/portal/quote/types"
import { generateAirShippingQuotation } from "@/lib/calculators/generateAirShippingQuotation"
import { generateExpressShippingQuotation } from "@/lib/calculators/generateExpressShippingQuotation"
import { generateSeaShippingQuotation } from "@/lib/calculators/generateSeaShippingQuotation"
import { IconCopy, IconPlane, IconSettings, IconShip, IconTruck } from "@tabler/icons-react"
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { toast } from "@/lib/ui/toast"

const CHANNELS: {
  id: QuoteChannel
  label: string
  icon: typeof IconPlane
}[] = [
  { id: "air_gz", label: "Air Gz", icon: IconPlane },
  { id: "air_hk", label: "Air HK", icon: IconPlane },
  { id: "sea", label: "Sea", icon: IconShip },
  { id: "express", label: "Express", icon: IconTruck },
]

function formatChannelLabel(channel: QuoteChannel): string {
  switch (channel) {
    case "air_gz":
      return "Air GZ"
    case "air_hk":
      return "Air HK"
    case "sea":
      return "Sea"
    case "express":
      return "Express"
  }
}

type PortalQuotePageProps = {
  mode?: "customer" | "admin"
  canManagePricing?: boolean
}

export function PortalQuotePage({
  mode = "customer",
  canManagePricing = false,
}: PortalQuotePageProps) {
  const isAdmin = mode === "admin"
  const [channel, setChannel] = useState<QuoteChannel>("air_gz")
  const [itemCart, setItemCart] = useState<QuoteItemCart[]>([])
  const [quotation, setQuotation] = useState<QuoteResult | null>(null)
  const [rates, setRates] = useState<MoneyExchangeRate[]>([])
  const [currency, setCurrency] = useState<QuoteCurrency>(isAdmin ? "Naira" : "Dollar")
  const [loadingQuote, setLoadingQuote] = useState(false)
  const [loadingRates, setLoadingRates] = useState(true)

  const dollarRateRow = rates.find((r) => r.name === "dollar_to_naira") ?? rates[0]
  const nairaRate = Number(dollarRateRow?.currency_two) || 0

  useEffect(() => {
    fetch("/api/money-exchange-rate", { cache: "no-store" })
      .then((r) => r.json())
      .then((result) => {
        if (result.data) setRates(result.data)
      })
      .catch(() => toast.error("Could not load exchange rates"))
      .finally(() => setLoadingRates(false))
  }, [])

  useEffect(() => {
    if (channel === "sea") setCurrency("Naira")
  }, [channel])

  useEffect(() => {
    if (itemCart.length === 0) {
      setQuotation(null)
      return
    }

    let cancelled = false
    setLoadingQuote(true)

    const run = async () => {
      try {
        let result: QuoteResult | undefined
        switch (channel) {
          case "sea":
            result = await generateSeaShippingQuotation(itemCart)
            break
          case "express":
            result = await generateExpressShippingQuotation(itemCart)
            break
          default:
            result = await generateAirShippingQuotation(itemCart)
        }
        if (!cancelled) setQuotation(result ?? null)
      } catch (err) {
        console.error(err)
        if (!cancelled) toast.error("Could not generate quotation")
      } finally {
        if (!cancelled) setLoadingQuote(false)
      }
    }

    run()
    return () => {
      cancelled = true
    }
  }, [itemCart, channel])

  const addToCart = (item: QuoteItemCart) => {
    setItemCart((prev) => [...prev, item])
  }

  const removeFromCart = (id: number) => {
    setItemCart((prev) => prev.filter((item) => item.id !== id))
  }

  const switchChannel = (next: QuoteChannel) => {
    setChannel(next)
    setItemCart([])
    setQuotation(null)
  }

  const convertToNaira = currency === "Naira" && channel !== "sea"

  const totalDisplay = useMemo(() => {
    if (!quotation) return "-"
    return formatMoney(
      quotation.totalPrice,
      currency,
      nairaRate,
      convertToNaira,
    )
  }, [quotation, currency, nairaRate, convertToNaira])

  const activeGoods = useMemo(
    () => (quotation ? quotation.goods.filter((g) => g.quantity > 0) : []),
    [quotation],
  )

  const handleCopyEstimate = async () => {
    if (!quotation || activeGoods.length === 0) return
    const lines: string[] = [
      `D_HEIR International Shipping Estimate (${formatChannelLabel(channel)})`,
      ...(channel !== "sea" && nairaRate > 0 ? [`Exchange rate: $1 = ₦${nairaRate.toLocaleString("en-NG")}`] : []),
      "",
    ]

    for (const good of activeGoods) {
      const unitLabel =
        good.totalWeight && good.totalWeight > 0
          ? `${good.totalWeight} ${good.unit === "cbm" ? "CBM" : "kg"}`
          : `${good.quantity} ${good.quantity === 1 ? "item" : "items"}`
      const priceText = formatMoney(good.price, currency, nairaRate, convertToNaira)
      const clearanceText =
        Number(good.clearanceFee) === 0
          ? "Clearance included"
          : `Clearance: ₦${Number(good.clearanceFee).toLocaleString("en-NG")}`
      lines.push(
        `${formatGoodLabel(good.itemName)} (${unitLabel}): ${priceText} | ${clearanceText} | Est. delivery: ${good.expectedDeliveryWindow}`,
      )
    }

    lines.push("")
    lines.push(`Estimated Total: ${totalDisplay}`)
    if (channel !== "sea" && nairaRate > 0) {
      const otherCurrency: QuoteCurrency = currency === "Naira" ? "Dollar" : "Naira"
      const otherText = formatMoney(
        quotation.totalPrice,
        otherCurrency,
        nairaRate,
        otherCurrency === "Naira",
      )
      lines.push(`Equivalent (${otherCurrency === "Naira" ? "NGN" : "USD"}): ${otherText}`)
    }

    try {
      await navigator.clipboard.writeText(lines.join("\n"))
      toast.success("Shipping quote copied to clipboard")
    } catch {
      toast.error("Could not copy estimate")
    }
  }

  return (
    <div className="portal-quote">
      <PortalQuotePageHeader
        title={isAdmin ? "Shipping quote calculator" : "Get a quote"}
        description={
          isAdmin
            ? "Calculate instant Air, Sea, and Express shipping estimates for customers using live pricing rates."
            : "Estimate shipping from China to Nigeria before you buy. Add items, pick air, sea, or express, and see a live total."
        }
        action={
          <div className="portal-quote__header-actions">
            {isAdmin ? (
              canManagePricing ? (
                <Link
                  href="/admin/pricing_list"
                  className="portal-home__btn portal-home__btn--secondary"
                  style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}
                >
                  <IconSettings size={16} stroke={1.6} />
                  Pricing list
                </Link>
              ) : null
            ) : (
              <PortalPolicyInfoButton
                policy={LOGISTICS_SHIPPING_POLICY}
                label="Shipping and waybill policy"
              />
            )}
            <PortalQuoteInfoPanel />
          </div>
        }
      />

      <div className="portal-quote__rates-card">
        {loadingRates ? (
          <DHEIRLoader size={8} color="var(--color-dheir-blue)" />
        ) : (
          <>
            <p className="portal-quote__rates-line">
              <span>Exchange rate</span>
              <strong>
                $1 = ₦{nairaRate.toLocaleString()}
              </strong>
            </p>
            <div className="portal-quote__currency">
              <button
                type="button"
                className={`portal-quote__currency-btn${currency === "Dollar" ? " is-active" : ""}`}
                disabled={channel === "sea"}
                onClick={() => setCurrency("Dollar")}
              >
                USD
              </button>
              <button
                type="button"
                className={`portal-quote__currency-btn${currency === "Naira" ? " is-active" : ""}`}
                onClick={() => setCurrency("Naira")}
              >
                NGN
              </button>
            </div>
          </>
        )}
      </div>

      <div className="portal-quote__layout">
        <section className="portal-quote__panel">
          <h2 className="portal-quote__panel-title">Build your quote</h2>

          <div className="portal-quote__channels" role="tablist">
            {CHANNELS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={channel === id}
                className={`portal-quote__channel${channel === id ? " is-active" : ""}`}
                onClick={() => switchChannel(id)}
              >
                <Icon size={18} stroke={1.5} aria-hidden />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <PortalQuoteItemForm channel={channel} addToCart={addToCart} />
        </section>

        <section className="portal-quote__panel portal-quote__panel--summary">
          <h2 className="portal-quote__panel-title">Summary</h2>

          <div className="portal-quote__cart">
            {itemCart.length === 0 ? (
              <p className="portal-quote__empty">Add items to see your estimate.</p>
            ) : (
              itemCart.map((item) => (
                <div key={item.id} className="portal-quote__cart-row">
                  <div>
                    <p className="portal-quote__cart-name">
                      {formatGoodLabel(item.name)}
                    </p>
                    <p className="portal-quote__cart-meta">
                      {item.weight > 0 ? (
                        <>
                          {item.weight}
                          {item.unit === "cbm" ? " CBM" : " kg"}
                          {" · "}
                        </>
                      ) : null}
                      {item.numberOfItems}{" "}
                      {item.numberOfItems === 1 ? "item" : "items"}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="portal-quote__cart-remove"
                    onClick={() => removeFromCart(item.id)}
                  >
                    Remove
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="portal-quote__receipt">
            <div className="portal-quote__receipt-head">
              <span className="portal-quote__brand">DHEIR International</span>
              {loadingQuote ? (
                <DHEIRLoader size={8} color="var(--color-dheir-blue)" />
              ) : null}
            </div>
            <p className="portal-quote__receipt-channel">
              Channel: {formatChannelLabel(channel)}
            </p>

            <div className="portal-quote__receipt-lines">
              {!quotation || activeGoods.length === 0 ? (
                <p className="portal-quote__empty">No quotation yet.</p>
              ) : (
                activeGoods.map((good) => (
                  <article key={good.itemName} className="portal-quote__line">
                    <p className="portal-quote__line-name">
                      {formatGoodLabel(good.itemName)}
                      {good.totalWeight && good.totalWeight > 0
                        ? ` · ${good.totalWeight} ${good.unit === "cbm" ? "CBM" : "kg"}`
                        : ` × ${good.quantity}`}
                    </p>
                    <p>
                      Price:{" "}
                      {formatMoney(
                        good.price,
                        currency,
                        nairaRate,
                        convertToNaira,
                      )}
                    </p>
                    <p>
                      {Number(good.clearanceFee) === 0
                        ? "Clearance included in price"
                        : `Clearance: ₦${Number(good.clearanceFee).toLocaleString()}`}
                    </p>
                    <p className="portal-quote__line-delivery">
                      {good.expectedDeliveryWindow}
                    </p>
                  </article>
                ))
              )}
            </div>

            <div className="portal-quote__total">
              <span>Estimated total</span>
              <strong>{totalDisplay}</strong>
            </div>

            {isAdmin && quotation && activeGoods.length > 0 ? (
              <button
                type="button"
                onClick={() => void handleCopyEstimate()}
                className="portal-quote__btn-primary portal-quote__btn-primary--block"
                style={{
                  marginTop: "12px",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "6px",
                }}
              >
                <IconCopy size={16} stroke={1.8} />
                Copy quote for customer
              </button>
            ) : null}

            <p className="portal-quote__disclaimer">
              {isAdmin
                ? "Live estimate calculated from current Pricing List rates and exchange rate."
                : "Estimate only. Final cost is confirmed when you register packages and request shipment in your account."}
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}
