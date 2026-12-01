import { NextResponse } from "next/server"
import type { DatabaseError, PoolClient } from "pg"
import { pool } from "@/lib/db/db"
import { deleteUserCascade, UserDeleteError } from "@/lib/db/deleteUserCascade"
import { verifyPassword } from "@/lib/db/password"
import { clearSession } from "@/lib/db/session"

/**
 * POST /api/auth/delete-account
 * Public web endpoint supporting Store account deletion links.
 * Verifies customer email, password, and explicit "DELETE" confirmation before cascading deletion.
 */
export async function POST(request: Request) {
  let client: PoolClient | null = null
  let began = false

  try {
    const body = (await request.json().catch(() => ({}))) as {
      email?: unknown
      password?: unknown
      confirmText?: unknown
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
    const password = typeof body.password === "string" ? body.password.trim() : ""
    const confirmText = typeof body.confirmText === "string" ? body.confirmText.trim().toUpperCase() : ""

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { success: false, message: "Enter a valid email address." },
        { status: 400 },
      )
    }

    if (!password) {
      return NextResponse.json(
        { success: false, message: "Enter your account password." },
        { status: 400 },
      )
    }

    if (confirmText !== "DELETE") {
      return NextResponse.json(
        { success: false, message: 'Type "DELETE" in the confirmation field to proceed.' },
        { status: 400 },
      )
    }

    const userRes = await pool.query<{
      id: number
      email: string
      password: string
      salt: string
      role: string
    }>(
      `SELECT id, email, password, salt, role FROM users WHERE LOWER(email) = $1 LIMIT 1`,
      [email],
    )

    const account = userRes.rows[0]
    if (!account) {
      return NextResponse.json(
        { success: false, message: "Invalid email or password." },
        { status: 401 },
      )
    }

    const passwordMatches = await verifyPassword(password, account.salt, account.password)
    if (!passwordMatches) {
      return NextResponse.json(
        { success: false, message: "Invalid email or password." },
        { status: 401 },
      )
    }

    if (String(account.role || "customer") !== "customer") {
      return NextResponse.json(
        {
          success: false,
          message: "Staff and admin accounts cannot be deleted via self-service. Contact management.",
        },
        { status: 403 },
      )
    }

    client = await pool.connect()
    await client.query("BEGIN")
    began = true

    await deleteUserCascade(client, account.id)
    await client.query("COMMIT")
    began = false

    await clearSession().catch(() => undefined)

    return NextResponse.json({
      success: true,
      message: "Your DHEIR International account and personal data have been permanently deleted.",
    })
  } catch (err) {
    if (client && began) {
      await client.query("ROLLBACK").catch(() => undefined)
    }

    if (err instanceof UserDeleteError) {
      const status = err.message === "User not found" ? 404 : 400
      return NextResponse.json({ success: false, message: err.message }, { status })
    }

    const dbError = err as DatabaseError
    console.error("POST /api/auth/delete-account error:", {
      code: dbError?.code,
      constraint: dbError?.constraint,
      message: dbError?.message,
    })

    return NextResponse.json(
      {
        success: false,
        message: "Unable to delete your account right now. Please email support@dheirinternational.com.",
      },
      { status: 500 },
    )
  } finally {
    client?.release()
  }
}
