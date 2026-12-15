import { PortalQuotePage } from "@/components/portal/quote/PortalQuotePage"
import { getSession } from "@/lib/db/session"
import { isSuperAdmin } from "@/lib/rbac/permissions"

export default async function AdminQuotePage() {
  const session = await getSession()
  return <PortalQuotePage mode="admin" canManagePricing={isSuperAdmin(session)} />
}
