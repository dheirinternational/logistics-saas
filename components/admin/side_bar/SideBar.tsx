"use client"

import { AdminSidebarLogout } from "@/components/admin/AdminSidebarLogout"
import { PortalViewSwitch } from "@/components/PortalViewSwitch"
import { navLinks } from "@/components_map_definitions/NavigationLinks"
import { isStaffAllowedRoute, StaffSubRole } from "@/lib/rbac/permissions"
import { useNavbarStore } from "@/store/navBarStore"
import { IconX } from "@tabler/icons-react"
import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import NavLink from "../NavLink"

type SideBarProps = {
  staffRole?: StaffSubRole
}

export const SideBar = ({ staffRole }: SideBarProps) => {
  const pathname = usePathname()
  const { isSideBarActive, setIsSideBarActive, closeSideBar } = useNavbarStore()
  const [badges, setBadges] = useState<Record<string, number>>({})

  useEffect(() => {
    closeSideBar()
  }, [pathname, closeSideBar])

  useEffect(() => {
    let isMounted = true

    const isSuper = staffRole === "super_admin"

    const fetchBadges = async () => {
      try {
        const [ordersRes, shipmentsRes, manualPaymentsRes, inboxRes, procurementRes] = await Promise.all([
          isSuper ? fetch("/api/orders/count", { credentials: "include" }) : Promise.resolve(null),
          fetch("/api/shipments/count", { credentials: "include" }),
          isSuper ? fetch("/api/manual-payments/admin/count", { credentials: "include" }) : Promise.resolve(null),
          fetch("/api/inbox/unread-count?scope=admin", {
            credentials: "include",
            cache: "no-store",
          }),
          fetch("/api/admin/procurement/count", { credentials: "include" }),
        ])

        const nextBadges: Record<string, number> = {}

        if (ordersRes?.ok) {
          const ordersJson = await ordersRes.json()
          const open = Number(ordersJson?.data?.open ?? 0)
          nextBadges["/admin/orders"] = open
        }

        if (procurementRes.ok) {
          const procurementJson = await procurementRes.json()
          const procCount = Number(procurementJson?.data?.count ?? 0)
          nextBadges["/admin/procurement"] = procCount
        }

        if (shipmentsRes.ok) {
          const shipmentsJson = await shipmentsRes.json()
          const active = Number(shipmentsJson?.data?.total_active_count ?? 0)
          nextBadges["/admin/shipments"] = active
        }

        if (manualPaymentsRes?.ok) {
          const manualJson = await manualPaymentsRes.json()
          const awaiting = Number(manualJson?.data?.count ?? 0)
          nextBadges["/admin/payments/confirmations"] = awaiting
        }

        if (inboxRes.ok) {
          const inboxJson = await inboxRes.json()
          const count = Number(inboxJson?.data?.count ?? 0)
          nextBadges["/admin/inbox"] = count
        }

        if (isMounted) setBadges(nextBadges)
      } catch {
        // badges are best-effort; ignore failures
      }
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") fetchBadges()
    }

    fetchBadges()
    const interval = window.setInterval(fetchBadges, 15_000)
    window.addEventListener("focus", fetchBadges)
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("dheir-inbox-updated", fetchBadges)
    window.addEventListener("dheir-admin-sidebar-refresh", fetchBadges)
    return () => {
      isMounted = false
      window.clearInterval(interval)
      window.removeEventListener("focus", fetchBadges)
      document.removeEventListener("visibilitychange", onVisible)
      window.removeEventListener("dheir-inbox-updated", fetchBadges)
      window.removeEventListener("dheir-admin-sidebar-refresh", fetchBadges)
    }
  }, [])

  const navLinksWithBadges = useMemo(() => {
    return navLinks
      .filter((link) => isStaffAllowedRoute(staffRole, link.path))
      .map((link) => ({
        ...link,
        badgeCount: badges[link.path],
      }))
  }, [badges, staffRole])

  useEffect(() => {
    if (!isSideBarActive) return
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeSideBar()
    }
    document.addEventListener("keydown", onEscape)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onEscape)
      document.body.style.overflow = ""
    }
  }, [isSideBarActive, closeSideBar])

  return (
    <>
      {isSideBarActive ? (
        <button
          type="button"
          className="admin-sidebar-backdrop"
          aria-label="Close menu"
          onClick={closeSideBar}
        />
      ) : null}

      <aside
        id="admin-sidebar"
        className={`admin-sidebar${isSideBarActive ? " is-open" : ""}`}
        aria-label="Admin navigation"
      >
        <div className="admin-sidebar__head">
          <Link href="/admin" className="admin-sidebar__brand" onClick={closeSideBar}>
            <Image
              src="/DHEIR colored.png"
              alt=""
              width={36}
              height={36}
              className="h-9 w-9 object-contain dheir-logo-img"
              priority
            />
            <span className="admin-sidebar__brand-text">
              <span className="font-display text-lg font-bold tracking-tight text-dheir-ink">
                DHEIR
              </span>
              <span className="admin-sidebar__brand-sub">Admin</span>
            </span>
          </Link>
          <button
            type="button"
            className="admin-sidebar__close"
            onClick={closeSideBar}
            aria-label="Close menu"
          >
            <IconX size={20} stroke={1.5} />
          </button>
        </div>

        <nav className="admin-sidebar__nav">
          {navLinksWithBadges.map((link) => (
            <NavLink key={link.path} {...link} badgeCount={link.badgeCount} />
          ))}
        </nav>

        <div className="admin-sidebar__footer">
          <PortalViewSwitch userRole="admin" variant="admin" />
          <AdminSidebarLogout />
        </div>
      </aside>
    </>
  )
}
