import type { Metadata } from "next"
import Link from "next/link"
import { DeleteAccountForm } from "@/components/marketing/DeleteAccountForm"

export const metadata: Metadata = {
  title: "Delete Account | DHEIR International",
  description:
    "Permanently delete your DHI Customer account and associated personal data.",
}

export default function DeleteAccountPage() {
  return (
    <main className="bg-dheir-page text-dheir-ink">
      <div className="marketing-container py-16 md:py-24">
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/"
            className="text-sm font-semibold text-dheir-blue no-underline hover:underline"
          >
            Back to home
          </Link>
          <span className="text-slate-300">|</span>
          <Link
            href="/legal/privacy"
            className="text-sm font-semibold text-dheir-muted no-underline hover:underline"
          >
            Privacy Policy
          </Link>
        </div>

        <h1 className="font-display mt-4 text-2xl font-bold tracking-tight md:text-3xl">
          Account &amp; Data Deletion
        </h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-dheir-muted">
          You can permanently delete your <strong>DHI Customer</strong> account directly
          inside the mobile app or right here using the form below.
        </p>

        <div className="mt-8 grid max-w-3xl gap-6">
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="font-display text-base font-bold text-slate-900">
              Option 1: Delete inside the DHI Customer app
            </h2>
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
              <li>Open the DHI Customer app and sign in to your account.</li>
              <li>
                Tap the <strong>Account</strong> tab, then select{" "}
                <strong>Edit Profile</strong>.
              </li>
              <li>
                Scroll to the bottom, tap <strong>Delete Account</strong>, and enter your
                password to confirm.
              </li>
            </ol>

            <h2 className="font-display mt-6 text-base font-bold text-slate-900">
              What data is deleted
            </h2>
            <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
              <li>
                Account credentials, active sessions, customer code, name, phone number,
                and profile picture.
              </li>
              <li>Saved delivery addresses and registered mobile push notification tokens.</li>
              <li>
                Associated packages, shipment records, manual payment submissions,
                procurement requests, reviews, and support messages linked to your account.
              </li>
            </ul>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Need manual assistance or have an active disputed parcel? Email{" "}
              <a
                href="mailto:support@dheirinternational.com"
                className="font-semibold text-dheir-blue underline"
              >
                support@dheirinternational.com
              </a>{" "}
              from your registered email address.
            </p>
          </section>

          <section className="max-w-3xl">
            <DeleteAccountForm />
          </section>
        </div>
      </div>
    </main>
  )
}
