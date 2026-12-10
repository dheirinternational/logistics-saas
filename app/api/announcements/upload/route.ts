import crypto from "node:crypto"
import { getSession } from "@/lib/db/session"
import { isAdminOrStaff } from "@/lib/rbac/permissions"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { NextResponse } from "next/server"

const BUCKET_NAME = "announcements"
const MAX_BYTES = 8 * 1024 * 1024
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
])

let bucketReady = false

async function ensurePublicBucket() {
  if (bucketReady) return
  const supabase = getSupabaseAdmin()
  const { error } = await supabase.storage.createBucket(BUCKET_NAME, {
    public: true,
    fileSizeLimit: MAX_BYTES,
  })
  // Ignore "already exists" error
  if (error && !String(error.message || "").toLowerCase().includes("already exists")) {
    console.warn("Could not auto-create announcements bucket:", error.message)
  }
  bucketReady = true
}

export async function POST(request: Request) {
  try {
    const session = await getSession()
    if (!session) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 })
    }
    if (!isAdminOrStaff(session)) {
      return NextResponse.json({ success: false, message: "Forbidden" }, { status: 403 })
    }

    const formData = await request.formData()
    const file = formData.get("file")

    if (!file || !(file instanceof File) || file.size === 0) {
      return NextResponse.json({ success: false, message: "Please select an image file" }, { status: 400 })
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json({ success: false, message: "Image must be 8MB or smaller" }, { status: 400 })
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { success: false, message: "Only JPG, PNG, WebP, and GIF images are supported" },
        { status: 400 }
      )
    }

    await ensurePublicBucket()
    const supabase = getSupabaseAdmin()

    const ext =
      file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : file.type === "image/gif"
            ? "gif"
            : "jpg"

    const filePath = `notices/${Date.now()}-${crypto.randomBytes(4).toString("hex")}.${ext}`
    const buffer = Buffer.from(await file.arrayBuffer())

    const { error: uploadError } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(filePath, buffer, {
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      console.error("Announcement image upload error:", uploadError)
      return NextResponse.json({ success: false, message: "Failed to upload notice image" }, { status: 500 })
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(BUCKET_NAME).getPublicUrl(filePath)

    return NextResponse.json({
      success: true,
      message: "Notice image uploaded",
      imageUrl: publicUrl,
    })
  } catch (err) {
    console.error("POST /api/announcements/upload error:", err)
    return NextResponse.json({ success: false, message: "Internal server error" }, { status: 500 })
  }
}
