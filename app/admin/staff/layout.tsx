import { requireSuperAdminPage } from "@/lib/rbac/serverGuard"
import { ReactNode } from "react"

export default async function AdminStaffLayout({
  children,
}: {
  children: ReactNode
}) {
  await requireSuperAdminPage()
  return (
    <div className="max-h-[calc(100dvh-56px)] h-[calc(100dvh-56px)] overflow-y-auto p-body space-y-4">
      {children}
    </div>
  )
}
