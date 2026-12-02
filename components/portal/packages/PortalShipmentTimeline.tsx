"use client"

import { useState } from "react"
import { IconChevronDown, IconCircleCheck, IconCircleDot, IconClock } from "@tabler/icons-react"

type TimelineEvent = {
  timeLabel: string
  dateLabel: string
  text: string
  isCompleted: boolean
  isSigned?: boolean
}

type PortalShipmentTimelineProps = {
  shipment: {
    status: string
    created_at: string
    updated_at?: string
    channel?: string
  }
  defaultOpen?: boolean
}

export function PortalShipmentTimeline({ shipment, defaultOpen = false }: PortalShipmentTimelineProps) {
  const [isOpen, setIsOpen] = useState(defaultOpen)

  const status = shipment.status
  const createdAtStr = shipment.created_at

  const base = new Date(createdAtStr)
  const now = new Date()

  // Status rank mapping
  const statusRank: Record<string, number> = {
    "pending": 0,
    "pending_payment": 0,
    "waiting_for_payment": 0,
    "ready_to_load": 1,
    "processing": 1,
    "loading": 2,
    "shipped": 3,
    "in_transit": 4,
    "arrived": 5,
    "out_for_delivery": 6,
    "delivered": 7
  }

  const currentRank = statusRank[status] ?? 0
  const isSea = shipment.channel?.toLowerCase().includes("sea")

  // Clean milestones matching status progression 1-to-1
  const milestones = [
    {
      minRank: 1,
      text: "Ready to load & shipment registered",
      subtext: "Packages packed, verified & cleared for container loading",
      offsetMs: 0,
    },
    {
      minRank: 2,
      text: "Loading at origin warehouse",
      subtext: isSea ? "Cargo scheduled for sea container loading" : "Cargo scheduled for air freight loading",
      offsetMs: 2 * 60 * 60 * 1000,
    },
    {
      minRank: 3,
      text: "Shipment departed origin warehouse",
      subtext: isSea ? "Cargo dispatched to origin port" : "Cargo dispatched to origin airport",
      offsetMs: 4 * 60 * 60 * 1000,
    },
    {
      minRank: 4,
      text: "In transit to destination",
      subtext: isSea ? "Shipment in maritime transit to Nigeria" : "Shipment in air transit to Nigeria",
      offsetMs: 24 * 60 * 60 * 1000,
    },
    {
      minRank: 5,
      text: "Arrived destination port & under customs process",
      subtext: "Cargo arrived in Nigeria and undergoing customs clearance",
      offsetMs: 3 * 24 * 60 * 60 * 1000,
    },
    {
      minRank: 6,
      text: "Arrived at Nigeria warehouse",
      subtext: "Shipment received at Lagos warehouse & prepared for final delivery",
      offsetMs: (3 * 24 + 12) * 60 * 60 * 1000,
    },
    {
      minRank: 7,
      text: "Delivered & verified",
      subtext: "Shipment signed & received by customer",
      offsetMs: 4 * 24 * 60 * 60 * 1000,
      isSigned: true,
    },
  ]

  const events: TimelineEvent[] = milestones.map((m) => {
    const isCompleted = currentRank >= m.minRank

    if (isCompleted) {
      let mTime = new Date(base.getTime() + m.offsetMs)
      if (mTime > now) {
        mTime = new Date(now.getTime() - 5 * 60 * 1000)
      }
      return {
        dateLabel: mTime.toLocaleDateString("en-GB", { year: "numeric", month: "2-digit", day: "2-digit" }).replace(/\//g, "-"),
        timeLabel: mTime.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false }),
        text: m.text,
        isCompleted: true,
        isSigned: m.isSigned,
      }
    }

    return {
      dateLabel: "",
      timeLabel: "",
      text: m.text,
      isCompleted: false,
      isSigned: m.isSigned,
    }
  })

  return (
    <div style={{ padding: "4px 0" }}>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setIsOpen((prev) => !prev)
        }}
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          width: "100%",
          background: "var(--color-dheir-page)",
          border: "none",
          padding: "8px 12px",
          borderRadius: "8px",
          cursor: "pointer",
          textAlign: "left",
          outline: "none",
          userSelect: "none",
          marginBottom: isOpen ? 12 : 0,
          transition: "background-color 150ms ease",
        }}
      >
        <span style={{ fontSize: "11px", fontWeight: 700, textTransform: "uppercase", color: "var(--color-dheir-ink)", letterSpacing: "0.05em" }}>
          Delivery Progress
        </span>
        <IconChevronDown
          size={16}
          style={{
            color: "var(--color-dheir-ink)",
            transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
            transition: "transform 200ms ease-in-out",
            pointerEvents: "none",
          }}
        />
      </button>

      {isOpen && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 0,
            paddingLeft: 4,
            paddingTop: 4,
          }}
        >
          {events.map((event, idx) => {
            const isLast = idx === events.length - 1
            const isActive = event.isCompleted

            return (
              <div key={idx} style={{ display: "flex", gap: 16, position: "relative", minHeight: 56 }}>
                {/* Left Column: Date & Time */}
                <div style={{ width: 80, textAlign: "right", display: "flex", flexDirection: "column", gap: 2, paddingRight: 4 }}>
                  {isActive && (
                    <>
                      <span style={{ fontSize: "10px", color: "var(--color-dheir-muted)" }}>
                        {event.dateLabel}
                      </span>
                      <span style={{ fontSize: "13px", fontWeight: 700, color: "var(--color-dheir-ink)" }}>
                        {event.timeLabel}
                      </span>
                    </>
                  )}
                </div>

                {/* Connector line */}
                {!isLast && (
                  <div
                    style={{
                      position: "absolute",
                      left: 105,
                      top: 18,
                      bottom: -8,
                      width: 2,
                      borderLeft: isActive && events[idx + 1].isCompleted
                        ? "2px solid var(--color-dheir-blue)" 
                        : "2px dashed var(--color-dheir-border)",
                    }}
                  />
                )}

                {/* Step indicator circle */}
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", zIndex: 1 }}>
                  {event.isSigned && isActive ? (
                    <IconCircleCheck size={20} stroke={2} style={{ color: "#22c55e", background: "var(--color-dheir-surface)", borderRadius: "50%" }} />
                  ) : isActive ? (
                    <IconCircleDot size={20} stroke={2} style={{ color: "var(--color-dheir-blue)", background: "var(--color-dheir-surface)", borderRadius: "50%" }} />
                  ) : (
                    <IconClock size={20} stroke={1.5} style={{ color: "var(--color-dheir-muted)", background: "var(--color-dheir-surface)", borderRadius: "50%" }} />
                  )}
                </div>

                {/* Step text */}
                <div style={{ paddingBottom: 16, flex: 1 }}>
                  <p
                    style={{
                      margin: 0,
                      fontSize: "13px",
                      fontWeight: isActive ? 600 : 400,
                      color: isActive ? "var(--color-dheir-ink)" : "var(--color-dheir-muted)",
                      lineHeight: "1.4"
                    }}
                  >
                    {event.text}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
