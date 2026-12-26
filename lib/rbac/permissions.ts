export type StaffSubRole =
  | "super_admin"
  | "customer_service"
  | "marketing"
  | "china_warehouse"

export type StaffPermission =
  | "announcements:write"
  | "shipments:read"
  | "shipments:manage"
  | "packages:read"
  | "packages:manage"
  | "media:manage"
  | "procurement:manage"
  | "inbox:write"
  | "users:manage"
  | "pricing:manage"
  | "payments:manage"
  | "warehouses:manage"
  | "marketplace:manage"
  | "full_admin"

export type SessionLike =
  | { role?: string | null; staff_role?: string | null }
  | null
  | undefined

/**
 * Finance routes strictly restricted to Super Admin only.
 * No staff role (marketing, customer_service, china_warehouse) may ever access these.
 */
export const FINANCE_ADMIN_ROUTES = [
  "/admin/payments",
  "/admin/payments/confirmations",
  "/admin/payments/summary",
  "/admin/loyalty",
  "/admin/pricing_list",
  "/admin/delivery_zones",
  "/admin/orders",
] as const

export const STAFF_PERMISSIONS: Record<StaffSubRole, readonly StaffPermission[]> = {
  super_admin: ["full_admin"],
  customer_service: [
    "announcements:write",
    "shipments:read",
    "procurement:manage",
    "inbox:write",
  ],
  marketing: [
    "announcements:write",
    "users:manage",
    "procurement:manage",
    "inbox:write",
  ],
  china_warehouse: [
    "announcements:write",
    "packages:read",
    "packages:manage",
    "shipments:read",
    "shipments:manage",
    "media:manage",
    "procurement:manage",
    "inbox:write",
  ],
}

export function isSuperAdmin(session: SessionLike): boolean {
  if (!session) return false
  if (session.staff_role) {
    return session.staff_role === "super_admin"
  }
  return session.role === "admin"
}

export function resolveStaffSubRole(session: SessionLike): StaffSubRole | undefined {
  if (!session) return undefined
  if (session.staff_role) {
    const raw = String(session.staff_role).trim()
    if (
      raw === "super_admin" ||
      raw === "customer_service" ||
      raw === "marketing" ||
      raw === "china_warehouse"
    ) {
      return raw
    }
    return undefined
  }
  if (session.role === "admin") {
    return "super_admin"
  }
  return undefined
}

export function isFinanceAdminRoute(pathname: string): boolean {
  return FINANCE_ADMIN_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`),
  )
}

/**
 * Determines which sidebar routes a specific staff role is allowed to access.
 */
export function getStaffAllowedRoutes(subRole: StaffSubRole): string[] {
  if (subRole === "super_admin") {
    return [
      "/admin",
      "/admin/announcements",
      "/admin/shipments",
      "/admin/packages",
      "/admin/inventory",
      "/admin/procurement",
      "/admin/users",
      "/admin/warehouses",
      "/admin/marketplace",
      "/admin/shop_catalog",
      "/admin/media",
      "/admin/orders",
      "/admin/payments/confirmations",
      "/admin/payments/summary",
      "/admin/loyalty",
      "/admin/delivery_zones",
      "/admin/quote",
      "/admin/pricing_list",
      "/admin/inbox",
      "/admin/staff",
      "/admin/profile",
    ]
  }

  if (subRole === "china_warehouse") {
    return [
      "/admin",
      "/admin/announcements",
      "/admin/shipments",
      "/admin/packages",
      "/admin/inventory",
      "/admin/media",
      "/admin/procurement",
      "/admin/quote",
      "/admin/inbox",
      "/admin/profile",
    ]
  }

  if (subRole === "customer_service") {
    return [
      "/admin",
      "/admin/announcements",
      "/admin/shipments",
      "/admin/procurement",
      "/admin/quote",
      "/admin/inbox",
      "/admin/profile",
    ]
  }

  if (subRole === "marketing") {
    return [
      "/admin",
      "/admin/announcements",
      "/admin/users",
      "/admin/procurement",
      "/admin/quote",
      "/admin/inbox",
      "/admin/profile",
    ]
  }

  return ["/admin"]
}

export function isStaffAllowedRoute(
  subRole: StaffSubRole | undefined,
  pathname: string,
): boolean {
  if (!subRole) return false
  if (subRole === "super_admin") return true
  if (isFinanceAdminRoute(pathname)) return false

  const allowed = getStaffAllowedRoutes(subRole)
  return allowed.some((route) => {
    if (route === "/admin") {
      return pathname === "/admin"
    }
    return pathname === route || pathname.startsWith(`${route}/`)
  })
}

export function isAdminOrStaff(session: SessionLike): boolean {
  if (!session) return false
  return (
    session.role === "admin" ||
    session.role === "staff" ||
    Boolean(session.staff_role)
  )
}

export function hasStaffPermission(
  session: SessionLike,
  permission: StaffPermission,
): boolean {
  if (!session) return false
  if (isSuperAdmin(session)) return true
  const subRole = resolveStaffSubRole(session)
  if (!subRole) return false
  const perms = STAFF_PERMISSIONS[subRole]
  return Boolean(perms && perms.includes(permission))
}
