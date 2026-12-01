"use client"

import { useState, type FormEvent } from "react"
import Link from "next/link"

export function DeleteAccountForm() {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [confirmText, setConfirmText] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deletedMessage, setDeletedMessage] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)

    const cleanEmail = email.trim().toLowerCase()
    if (!cleanEmail || !cleanEmail.includes("@")) {
      setError("Enter a valid account email address.")
      return
    }
    if (!password.trim()) {
      setError("Enter your account password to verify ownership.")
      return
    }
    if (confirmText.trim().toUpperCase() !== "DELETE") {
      setError('Type "DELETE" exactly in the confirmation box to proceed.')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          password: password.trim(),
          confirmText: confirmText.trim(),
        }),
      })
      const payload = (await res.json().catch(() => ({}))) as {
        success?: boolean
        message?: string
      }

      if (!res.ok || !payload.success) {
        setError(payload.message || "Could not delete account.")
        return
      }

      setDeletedMessage(
        payload.message ||
          "Your DHEIR International account and personal data have been permanently deleted.",
      )
      setEmail("")
      setPassword("")
      setConfirmText("")
    } catch {
      setError("Network error while contacting DHEIR servers. Please try again.")
    } finally {
      setSubmitting(false)
    }
  }

  if (deletedMessage) {
    return (
      <div className="mt-8 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-slate-900">
        <h2 className="font-display text-lg font-bold text-emerald-900">
          Account Deleted
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-emerald-800">
          {deletedMessage}
        </p>
        <div className="mt-5">
          <Link
            href="/"
            className="inline-flex items-center rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white no-underline hover:bg-emerald-800"
          >
            Return to DHEIR Home
          </Link>
        </div>
      </div>
    )
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 md:p-8"
    >
      <h2 className="font-display text-lg font-bold text-slate-900">
        Delete Your DHI Customer Account
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
        Verify your credentials below to permanently erase your customer account and
        associated data. This action cannot be undone.
      </p>

      {error ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          {error}
        </div>
      ) : null}

      <div className="mt-5 space-y-4">
        <div>
          <label
            htmlFor="delete-email"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Account Email
          </label>
          <input
            id="delete-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
          />
        </div>

        <div>
          <label
            htmlFor="delete-password"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Password
          </label>
          <input
            id="delete-password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter your password"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-blue-600 focus:bg-white"
          />
        </div>

        <div>
          <label
            htmlFor="delete-confirm"
            className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Type DELETE to Confirm
          </label>
          <input
            id="delete-confirm"
            type="text"
            required
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder="DELETE"
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-red-600 focus:bg-white"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="mt-6 w-full rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-60"
      >
        {submitting ? "Deleting account..." : "Permanently Delete My Account"}
      </button>
    </form>
  )
}
