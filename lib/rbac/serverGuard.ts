import { getSession } from "@/lib/db/session"
import { isSuperAdmin } from "@/lib/rbac/permissions"
import { redirect } from "next/navigation"

/**
 * Server-side layout guard for Super Admin only pages (all finance & staff management routes).
 * Redirects unauthenticated users to /auth/login and non-super-admin staff to /admin.
 */
export async function requireSuperAdminPage() {
  const session = await getSession()
  if (!session) {
    redirect("/auth/login")
  }
  if (!isSuperAdmin(session)) {
    redirect("/admin")
  }
  return session
}
