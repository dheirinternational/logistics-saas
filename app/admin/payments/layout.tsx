import { requireSuperAdminPage } from "@/lib/rbac/serverGuard"
import type { ReactNode } from "react"

export default async function AdminPaymentsLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireSuperAdminPage()
  return <>{children}</>
}
