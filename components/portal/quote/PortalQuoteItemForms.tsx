"use client"

import type { QuoteChannel, QuoteItemCart } from "@/lib/portal/quote/types"
import { formatGoodLabel } from "@/lib/portal/quote/format"
import { isWeightBasedExpressCategory } from "@/lib/calculators/generateExpressShippingQuotation"
import {
  PortalFormField,
  PortalFormInput,
} from "@/components/portal/packages/PortalFormField"
import type {
  AirPricingTemplate,
  ExpressPricingTemplate,
  SeaPricingTemplate,
} from "@/types/entityTypeDef"
import { useEffect, useState } from "react"
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { toast } from "@/lib/ui/toast"

type AddToCart = (value: QuoteItemCart) => void

function TemplateChips<T extends { name: string }>({
  items,
  selected,
  onSelect,
}: {
  items: T[]
  selected: T | null
  onSelect: (item: T) => void
}) {
  return (
    <div className="portal-quote__chips">
      {items.map((type) => (
        <button
          key={type.name}
          type="button"
          className={`portal-quote__chip${selected?.name === type.name ? " is-active" : ""}`}
          onClick={() => onSelect(type)}
        >
          {formatGoodLabel(type.name)}
        </button>
      ))}
    </div>
  )
}

export function PortalQuoteAirForm({ addToCart }: { addToCart: AddToCart }) {
  const [templates, setTemplates] = useState<AirPricingTemplate[]>([])
  const [selected, setSelected] = useState<AirPricingTemplate | null>(null)
  const [loading, setLoading] = useState(true)
  const [weight, setWeight] = useState(1)
  const [numberOfItems, setNumberOfItems] = useState(1)
  const weightUnit = selected?.rate_unit === "cbm" ? "cbm" : "kg"

  useEffect(() => {
    fetch("/api/pricing_template/air", { cache: "no-store" })
      .then((r) => r.json())
      .then((result) => {
        if (!result.data) return
        setTemplates(result.data)
        setSelected(result.data[0] ?? null)
      })
      .catch(() => toast.error("Could not load air rates"))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="portal-quote__form-loading">
        <DHEIRLoader color="var(--color-dheir-blue)" size={10} />
      </div>
    )
  }

  return (
    <div className="portal-quote__form">
      <TemplateChips items={templates} selected={selected} onSelect={setSelected} />
      {selected ? (
        <p style={{ margin: 0, fontSize: "12px", color: "var(--color-dheir-muted)" }}>
          Rate: ${Number(selected.price).toFixed(2)}/{weightUnit} + ₦{Number(selected.clearance).toLocaleString("en-NG")}/{weightUnit} clearance
        </p>
      ) : null}
      <div className="portal-quote__form-grid">
        <PortalFormField label={weightUnit === "kg" ? "Weight (kg)" : "Volume (CBM)"}>
          <PortalFormInput
            type="number"
            min={0.1}
            step={0.1}
            value={weight || ""}
            onChange={(e) => setWeight(Number(e.target.value))}
          />
        </PortalFormField>
        <PortalFormField label="Quantity">
          <PortalFormInput
            type="number"
            min={1}
            value={numberOfItems || ""}
            onChange={(e) => setNumberOfItems(Number(e.target.value))}
          />
        </PortalFormField>
      </div>
      <button
        type="button"
        className="portal-quote__btn-primary portal-quote__btn-primary--block"
        onClick={() => {
          if (!selected) return
          if (!Number.isFinite(weight) || weight <= 0) {
            toast.error(`Please enter a valid ${weightUnit === "kg" ? "weight in kg" : "volume in CBM"}`)
            return
          }
          if (!Number.isFinite(numberOfItems) || numberOfItems < 1) {
            toast.error("Please enter a quantity of at least 1")
            return
          }
          addToCart({
            id: Date.now(),
            name: selected.name,
            weight,
            unit: weightUnit,
            numberOfItems,
          })
        }}
      >
        Add to quote
      </button>
    </div>
  )
}

export function PortalQuoteSeaForm({ addToCart }: { addToCart: AddToCart }) {
  const [templates, setTemplates] = useState<SeaPricingTemplate[]>([])
  const [selected, setSelected] = useState<SeaPricingTemplate | null>(null)
  const [loading, setLoading] = useState(true)
  const [measure, setMeasure] = useState(0.1)
  const [numberOfItems, setNumberOfItems] = useState(1)
  const seaUnit = selected?.rate_unit === "kg" ? "kg" : "cbm"

  useEffect(() => {
    fetch("/api/pricing_template/sea", { cache: "no-store" })
      .then((r) => r.json())
      .then((result) => {
        if (!result.data) return
        setTemplates(result.data)
        setSelected(result.data[0] ?? null)
      })
      .catch(() => toast.error("Could not load sea rates"))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="portal-quote__form-loading">
        <DHEIRLoader color="var(--color-dheir-blue)" size={10} />
      </div>
    )
  }

  return (
    <div className="portal-quote__form">
      <TemplateChips items={templates} selected={selected} onSelect={setSelected} />
      {selected ? (
        <p style={{ margin: 0, fontSize: "12px", color: "var(--color-dheir-muted)" }}>
          Rate: ₦{Number(selected.price).toLocaleString("en-NG")}/{seaUnit}
          {Number(selected.clearance) > 0
            ? ` + ₦${Number(selected.clearance).toLocaleString("en-NG")}/${seaUnit} clearance`
            : " (clearance included)"}
        </p>
      ) : null}
      <div className="portal-quote__form-grid">
        <PortalFormField label={seaUnit === "kg" ? "Weight (kg)" : "Volume (CBM)"}>
          <PortalFormInput
            type="number"
            min={0.01}
            step={0.01}
            value={measure || ""}
            onChange={(e) => setMeasure(Number(e.target.value))}
          />
        </PortalFormField>
        <PortalFormField label="Quantity">
          <PortalFormInput
            type="number"
            min={1}
            value={numberOfItems || ""}
            onChange={(e) => setNumberOfItems(Number(e.target.value))}
          />
        </PortalFormField>
      </div>
      <button
        type="button"
        className="portal-quote__btn-primary portal-quote__btn-primary--block"
        onClick={() => {
          if (!selected) return
          if (!Number.isFinite(measure) || measure <= 0) {
            toast.error(`Please enter a valid ${seaUnit === "kg" ? "weight in kg" : "volume in CBM"}`)
            return
          }
          if (!Number.isFinite(numberOfItems) || numberOfItems < 1) {
            toast.error("Please enter a quantity of at least 1")
            return
          }
          addToCart({
            id: Date.now(),
            name: selected.name,
            weight: measure,
            unit: seaUnit,
            numberOfItems,
          })
        }}
      >
        Add to quote
      </button>
    </div>
  )
}

export function PortalQuoteExpressForm({ addToCart }: { addToCart: AddToCart }) {
  const [templates, setTemplates] = useState<ExpressPricingTemplate[]>([])
  const [selected, setSelected] = useState<ExpressPricingTemplate | null>(null)
  const [loading, setLoading] = useState(true)
  const [weight, setWeight] = useState(1)
  const [numberOfItems, setNumberOfItems] = useState(1)

  const isWeightBased = isWeightBasedExpressCategory(selected?.name)
  const isAbove20 = selected?.name === "items_above_20kg"
  const isBelow20 = selected?.name === "items_below_20kg"

  useEffect(() => {
    fetch("/api/pricing_template/express", { cache: "no-store" })
      .then((r) => r.json())
      .then((result) => {
        if (!result.data) return
        setTemplates(result.data)
        const first: ExpressPricingTemplate | null = result.data[0] ?? null
        setSelected(first)
        if (first?.name === "items_above_20kg") {
          setWeight(20)
        } else {
          setWeight(1)
        }
      })
      .catch(() => toast.error("Could not load express rates"))
      .finally(() => setLoading(false))
  }, [])

  const handleSelectTemplate = (tpl: ExpressPricingTemplate) => {
    setSelected(tpl)
    if (tpl.name === "items_above_20kg" && weight < 20) {
      setWeight(20)
    } else if (tpl.name === "items_below_20kg" && (weight <= 0 || weight >= 20)) {
      setWeight(1)
    }
  }

  if (loading) {
    return (
      <div className="portal-quote__form-loading">
        <DHEIRLoader color="var(--color-dheir-blue)" size={10} />
      </div>
    )
  }

  return (
    <div className="portal-quote__form">
      <TemplateChips
        items={templates}
        selected={selected}
        onSelect={handleSelectTemplate}
      />

      {selected ? (
        <p style={{ margin: 0, fontSize: "12px", color: "var(--color-dheir-muted)" }}>
          {isWeightBased
            ? `Charged per kg: $${Number(selected.price).toFixed(2)}/kg + ₦${Number(selected.clearance).toLocaleString("en-NG")}/kg clearance`
            : `Charged per item: $${Number(selected.price).toFixed(2)}/item + ₦${Number(selected.clearance).toLocaleString("en-NG")}/item clearance`}
        </p>
      ) : null}

      {isWeightBased ? (
        <div className="portal-quote__form-grid">
          <PortalFormField label="Weight (kg)">
            <PortalFormInput
              type="number"
              min={isAbove20 ? 20 : 0.1}
              step={0.1}
              placeholder={isAbove20 ? "e.g. 25" : "e.g. 5.5"}
              value={weight || ""}
              onChange={(e) => setWeight(Number(e.target.value))}
            />
          </PortalFormField>
          <PortalFormField label="Quantity">
            <PortalFormInput
              type="number"
              min={1}
              value={numberOfItems || ""}
              onChange={(e) => setNumberOfItems(Number(e.target.value))}
            />
          </PortalFormField>
        </div>
      ) : (
        <PortalFormField label="Quantity">
          <PortalFormInput
            type="number"
            min={1}
            value={numberOfItems || ""}
            onChange={(e) => setNumberOfItems(Number(e.target.value))}
          />
        </PortalFormField>
      )}

      {isBelow20 && weight >= 20 ? (
        <p style={{ margin: 0, fontSize: "12px", color: "#b45309", fontWeight: 600 }}>
          For goods 20kg and above, switch to Items Above 20kg for the lower per-kg rate.
        </p>
      ) : null}
      {isAbove20 && weight > 0 && weight < 20 ? (
        <p style={{ margin: 0, fontSize: "12px", color: "#b45309", fontWeight: 600 }}>
          Items Above 20kg applies to shipments of 20kg or more. Use Items Below 20kg for lighter cargo.
        </p>
      ) : null}

      <button
        type="button"
        className="portal-quote__btn-primary portal-quote__btn-primary--block"
        onClick={() => {
          if (!selected) return
          if (!Number.isFinite(numberOfItems) || numberOfItems < 1) {
            toast.error("Please enter a quantity of at least 1")
            return
          }
          if (isWeightBased) {
            if (!Number.isFinite(weight) || weight <= 0) {
              toast.error("Please enter the exact weight in kg")
              return
            }
          }
          addToCart({
            id: Date.now(),
            name: selected.name,
            weight: isWeightBased ? weight : 0,
            unit: "kg",
            numberOfItems,
          })
        }}
      >
        Add to quote
      </button>
    </div>
  )
}

export function PortalQuoteItemForm({
  channel,
  addToCart,
}: {
  channel: QuoteChannel
  addToCart: AddToCart
}) {
  switch (channel) {
    case "sea":
      return <PortalQuoteSeaForm addToCart={addToCart} />
    case "express":
      return <PortalQuoteExpressForm addToCart={addToCart} />
    default:
      return <PortalQuoteAirForm addToCart={addToCart} />
  }
}
