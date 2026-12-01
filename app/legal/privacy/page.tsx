import { LegalDocument } from "@/components/marketing/LegalDocument"
import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "Privacy Policy | DHEIR International",
  description:
    "Privacy Policy for DHEIR International website, DHI Customer mobile app, and DHI Admin workspace.",
}

const PRIVACY_TEXT = String.raw`1 Preamble & Scope
DHEIR International ("DHEIR", "we", "us") provides China-to-Nigeria procurement, sourcing, air & sea freight forwarding, warehousing, package tracking, and delivery services through our website (https://www.dheirinternational.com) and mobile applications, including DHI Customer (com.dheirinternational.customer) and DHI Admin (com.dheirinternational.admin).
This Privacy Policy explains what information we collect, why we collect it, how it is protected, with whom it is shared, and how you can access or permanently delete your account and personal data.

2 Information We Collect
2.1 Account & Profile Details
• Name, email address, phone number, password hash, customer warehouse code, and optional profile photo when you register or update your profile.
2.2 Shipping, Package & Procurement Data
• Delivery addresses in Nigeria, incoming parcel tracking numbers, item descriptions, quantities, weights, warehouse notes, and procurement or sourcing links/requests you submit.
2.3 Photos & Camera Uploads
• In DHI Customer, you may choose photos from your device gallery to upload a profile picture or proof of manual bank transfer payment. DHI Customer does not access your camera or microphone.
• In DHI Admin, authorized staff may use the camera or photo library to scan parcel barcodes and record warehouse inspection images.
2.4 Payments & Financial Records
• Online card/bank payments are processed securely by Paystack. DHEIR stores transaction references, amounts, payment status, and manual bank transfer receipt submissions; we do not store full payment card numbers or CVV codes.
2.5 Notifications & Technical Data
• With your permission, DHI Customer and DHI Admin register an Expo / Firebase Cloud Messaging push notification token, device platform, and app version solely to send shipment status alerts, payment updates, announcements, and support replies.

3 How We Use Your Information
• Create and authenticate your DHEIR International customer or authorized staff account.
• Receive, identify, inspect, consolidate, clear through customs, and deliver your parcels from China to Nigeria.
• Provide live shipment tracking, shipping fee quotes, invoices, and customer support messages.
• Detect fraud, enforce security, comply with customs/tax laws, and improve service reliability.

4 Service Providers & Data Sharing
• We do not sell your personal information.
• We share only necessary data with vetted infrastructure providers powering our service: Supabase / PostgreSQL (database & file storage), Cloudinary (media optimization), Paystack (payment processing), Resend (transactional verification and password reset emails), and Expo / Google Firebase Cloud Messaging (delivery of mobile push notifications).
• Shipping identifiers may be shared with customs brokers and local courier dispatch partners solely to fulfill delivery.

5 Data Security & Retention
• All API and web traffic uses HTTPS/TLS encryption in transit. Passwords are salted and hashed using cryptographic scrypt key derivation.
• We retain your account and shipping data only for as long as your account remains active or as required to resolve active shipments, financial audits, or legal obligations.

6 Guest Mode Usage
• Guests using DHI Customer without signing in can browse company announcements, public Guangzhou warehouse hub details, and shipping rate estimates without transmitting personal account credentials.

7 Account Deletion & Your Rights
• You may permanently delete your DHI Customer account and personal data at any time:
• Inside the DHI Customer app: open Account -> Edit Profile -> Delete Account and confirm with your password.
• On the web (even after uninstalling the app): visit https://www.dheirinternational.com/legal/delete-account to delete your account directly, or email support@dheirinternational.com.
• Upon verified deletion, your profile, login credentials, sessions, push notification tokens, delivery addresses, packages, shipments, payment submissions, procurement requests, and support messages are permanently deleted from our active database.

8 Governing Law & Contact
• This Privacy Policy is governed by the laws of the Federal Republic of Nigeria.
• If you have privacy questions, data requests, or complaints, contact us at support@dheirinternational.com or +234 816 727 8847.`

export default function PrivacyPage() {
  return (
    <LegalDocument
      title="Privacy Policy"
      subtitle="Effective 2026 | Applies to dheirinternational.com, DHI Customer, and DHI Admin"
      text={PRIVACY_TEXT}
    />
  )
}
