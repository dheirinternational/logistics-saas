import { requireSuperAdminPage } from "@/lib/rbac/serverGuard"
import type { ReactNode } from "react"

export default async function AdminPricingListLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireSuperAdminPage()
  return <>{children}</>
}
