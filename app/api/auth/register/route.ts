import { validateSignupFields } from "@/lib/auth/signupValidation"
import { consumeSignupEmailVerification } from "@/lib/auth/signupVerification"
import { pool } from "@/lib/db/db"
import { hashPassword } from "@/lib/db/password"
import { createSession } from "@/lib/db/session"
import { ensureLoyaltyTables } from "@/lib/loyalty/loyaltyDb"
import { resolveReferrerByCode } from "@/lib/loyalty/loyaltyEngine"
import { NextResponse } from "next/server"

export async function POST(request: Request) {
  try {
    const body = await request.json()

    const validation = validateSignupFields({
      email: body.email,
      password: body.password,
      first_name: body.first_name,
      last_name: body.last_name,
      phone: body.phone,
    })

    if (!validation.valid || !validation.normalized) {
      return NextResponse.json(
        {
          success: false,
          field: validation.field,
          message: validation.message ?? "Check your signup details and try again",
        },
        { status: 400 }
      )
    }

    const {
      email,
      password,
      first_name: firstName,
      last_name: lastName,
      phone,
    } = validation.normalized
    const rawReferralCode = String(body.referral_code || body.ref || "").trim()

    const verified = await consumeSignupEmailVerification(email)
    if (!verified) {
      return NextResponse.json(
        {
          success: false,
          message:
            "Verify your email with the code we sent before creating your account.",
        },
        { status: 403 }
      )
    }

    const existingUser = await pool.query(
      `SELECT id FROM users WHERE email = $1 LIMIT 1`,
      [email]
    )

    if ((existingUser.rowCount ?? 0) > 0) {
      return NextResponse.json(
        { success: false, message: "An account with this email already exists" },
        { status: 409 }
      )
    }

    const { hash, salt } = await hashPassword(password)

    const result = await pool.query(
      `
      INSERT INTO users (email, password, salt, first_name, last_name, phone, created_at, role, email_verified)
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), 'customer', TRUE)
      RETURNING id, email
      `,
      [email, hash, salt, firstName, lastName, phone]
    )

    const user = result.rows[0]

    await pool.query(
      `
      INSERT INTO customers (user_id, code)
      VALUES ($1, $2)
      `,
      [user.id, `${firstName}-DHI${String(user.id).padStart(4, "0")}`]
    )

    if (rawReferralCode) {
      try {
        await ensureLoyaltyTables()
        const referrer = await resolveReferrerByCode(rawReferralCode)
        if (referrer && referrer.userId !== Number(user.id)) {
          await pool.query(
            `
            INSERT INTO customer_referrals (referrer_user_id, referred_user_id, referral_code)
            VALUES ($1, $2, $3)
            ON CONFLICT (referred_user_id) DO NOTHING
            `,
            [referrer.userId, user.id, referrer.code]
          )
        }
      } catch (refErr) {
        console.error("Referral attribution failed (non-blocking):", refErr)
      }
    }

    const { sessionId, expiresAt } = await createSession(user.id, "customer")

    return NextResponse.json(
      {
        success: true,
        message: "Successfully created account",
        token: sessionId,
        expiresAt: expiresAt.toISOString(),
        data: {
          user: {
            id: user.id,
            email,
          },
        },
      },
      { status: 201 }
    )
  } catch (error) {
    console.error("register error", error)
    return NextResponse.json(
      { success: false, message: "Something went wrong" },
      { status: 500 }
    )
  }
}
