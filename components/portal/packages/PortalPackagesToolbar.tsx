"use client"

import { DHEIRSelect } from "@/components/ui/DHEIRSelect"
import { IconSearch, IconX } from "@tabler/icons-react"

type PortalPackagesToolbarProps = {
  search: string
  onSearchChange: (value: string) => void
  status?: string
  onStatusChange?: (value: string) => void
  statusOptions?: readonly { value: string; label: string }[]
  searchPlaceholder?: string
  hideStatusFilter?: boolean
}

export function PortalPackagesToolbar({
  search,
  onSearchChange,
  status = "",
  onStatusChange,
  statusOptions = [],
  searchPlaceholder = "Search tracking or package name…",
  hideStatusFilter = false,
}: PortalPackagesToolbarProps) {
  return (
    <div className="portal-packages__toolbar">
      <div className="portal-packages__search">
        <IconSearch size={18} stroke={1.5} className="portal-packages__search-icon" aria-hidden />
        <input
          type="text"
          role="searchbox"
          aria-label={searchPlaceholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder={searchPlaceholder}
          className="portal-packages__search-input"
          style={search ? { paddingRight: "36px" } : undefined}
        />
        {search ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onSearchChange("")}
            style={{
              position: "absolute",
              right: "10px",
              top: "50%",
              transform: "translateY(-50%)",
              background: "transparent",
              border: "none",
              padding: "4px",
              cursor: "pointer",
              color: "var(--color-dheir-muted)",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <IconX size={16} stroke={1.75} aria-hidden />
          </button>
        ) : null}
      </div>
      {!hideStatusFilter && onStatusChange && statusOptions.length > 0 ? (
        <label className="portal-packages__filter-select">
          <span className="sr-only">Filter by status</span>
          <DHEIRSelect
            compact
            value={status}
            onChange={(e) => onStatusChange(e.target.value)}
          >
            {statusOptions.map((opt) => (
              <option key={opt.value || "all"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </DHEIRSelect>
        </label>
      ) : null}
    </div>
  )
}
