import {
  getSuggestedEmailDomainFix,
  isValidEmail,
  normalizeEmail,
} from "@/lib/auth/email"

export const MIN_PASSWORD_LENGTH = 7
const MIN_NAME_LENGTH = 2
const MAX_NAME_LENGTH = 50
const NAME_ALLOWED_RE = /^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ'’\-\s]*$/
const PHONE_ALLOWED_RE = /^\+?[\d\s\-()]+$/
const URL_LIKE_RE = /(https?:\/\/|www\.|\.(com|net|org|ng|co|io|gmail|yahoo)\b)/i

export interface SignupInput {
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  phone?: string | null
  password?: string | null
}

export interface SignupValidationResult {
  valid: boolean
  field?: "first_name" | "last_name" | "email" | "phone" | "password"
  message?: string
  normalized?: {
    first_name: string
    last_name: string
    email: string
    phone: string
    password: string
  }
}

export function cleanPersonName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

export function validatePersonName(
  raw: string,
  label: "First name" | "Last name"
): string | null {
  const value = cleanPersonName(raw)
  if (!value) {
    return `${label} is required`
  }
  if (value.includes("@") || URL_LIKE_RE.test(value)) {
    return `${label} cannot be an email address or link`
  }
  if (/\d/.test(value)) {
    return `${label} cannot contain numbers`
  }
  if (value.length < MIN_NAME_LENGTH) {
    return `${label} must be at least ${MIN_NAME_LENGTH} letters`
  }
  if (value.length > MAX_NAME_LENGTH) {
    return `${label} must be ${MAX_NAME_LENGTH} characters or fewer`
  }
  if (!NAME_ALLOWED_RE.test(value)) {
    return `${label} can only contain letters, spaces, hyphens, or apostrophes`
  }
  return null
}

export function validateSignupEmail(raw: string): string | null {
  const email = normalizeEmail(raw)
  if (!email) {
    return "Email address is required"
  }
  if (!isValidEmail(email)) {
    return "Enter a valid email address"
  }
  const suggested = getSuggestedEmailDomainFix(email)
  if (suggested) {
    return `Check your email spelling. Did you mean ${suggested}?`
  }
  return null
}

export function validatePhoneNumber(raw: string): string | null {
  const phone = raw.trim()
  if (!phone) {
    return "Phone number is required"
  }
  if (!PHONE_ALLOWED_RE.test(phone)) {
    return "Enter a valid phone number (digits only, optional + prefix)"
  }
  const digits = phone.replace(/\D/g, "")
  if (digits.length < 10 || digits.length > 15) {
    return "Enter a valid phone number (10 to 15 digits)"
  }
  return null
}

export function validateSignupFields(
  input: SignupInput,
  options?: { requirePassword?: boolean }
): SignupValidationResult {
  const requirePassword = options?.requirePassword ?? true
  const firstName = cleanPersonName(String(input.first_name ?? ""))
  const lastName = cleanPersonName(String(input.last_name ?? ""))
  const email = normalizeEmail(String(input.email ?? ""))
  const phone = String(input.phone ?? "").trim()
  const password = String(input.password ?? "")

  const firstNameErr = validatePersonName(firstName, "First name")
  if (firstNameErr) {
    return { valid: false, field: "first_name", message: firstNameErr }
  }

  const lastNameErr = validatePersonName(lastName, "Last name")
  if (lastNameErr) {
    return { valid: false, field: "last_name", message: lastNameErr }
  }

  const emailErr = validateSignupEmail(email)
  if (emailErr) {
    return { valid: false, field: "email", message: emailErr }
  }

  if (
    firstName.toLowerCase() === email ||
    lastName.toLowerCase() === email
  ) {
    return {
      valid: false,
      field: "first_name",
      message: "Enter your real name, not your email address",
    }
  }

  const phoneErr = validatePhoneNumber(phone)
  if (phoneErr) {
    return { valid: false, field: "phone", message: phoneErr }
  }

  if (requirePassword && password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      field: "password",
      message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
    }
  }

  return {
    valid: true,
    normalized: {
      first_name: firstName,
      last_name: lastName,
      email,
      phone,
      password,
    },
  }
}
