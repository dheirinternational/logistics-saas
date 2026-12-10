"use client"

import type { PortalAnnouncement } from "@/lib/portal/announcements"
import { IconSpeakerphone, IconChevronRight } from "@tabler/icons-react"
import Link from "next/link"

type PortalAnnouncementTickerProps = {
  latestNotice?: PortalAnnouncement | null
  noticeCount?: number
  onOpenNoticeBoard?: () => void
}

export function PortalAnnouncementTicker({
  latestNotice,
  noticeCount = 0,
  onOpenNoticeBoard,
}: PortalAnnouncementTickerProps) {
  const headline = latestNotice?.title
    ? latestNotice.title
    : "Direct air cargo departs Guangzhou every Tuesday & Friday. HK Express Air Cargo departs daily."
  const badge = latestNotice?.badgeLabel || "Flight Notice"

  if (onOpenNoticeBoard && noticeCount > 0) {
    return (
      <button
        type="button"
        onClick={onOpenNoticeBoard}
        className="flex w-full items-center gap-2.5 p-3 mb-4 rounded-xl bg-amber-50 text-amber-900 hover:bg-amber-100/80 transition-colors text-left cursor-pointer border border-amber-200/70"
      >
        <div className="w-6 h-6 rounded-lg bg-amber-200/80 flex items-center justify-center shrink-0 text-amber-800">
          <IconSpeakerphone size={14} stroke={2} />
        </div>
        <p className="text-xs font-medium truncate flex-1 leading-snug m-0">
          <strong className="font-semibold mr-1">{badge}:</strong>
          {headline}
        </p>
        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-200/90 text-amber-950 shrink-0">
          Notice Board ({noticeCount})
        </span>
        <IconChevronRight size={14} className="shrink-0 text-amber-600" />
      </button>
    )
  }

  return (
    <Link
      href="/customer/announcements"
      className="flex items-center gap-2.5 p-3 mb-4 rounded-xl bg-amber-50 text-amber-900 hover:bg-amber-100/80 transition-colors"
    >
      <div className="w-6 h-6 rounded-lg bg-amber-200/80 flex items-center justify-center shrink-0 text-amber-800">
        <IconSpeakerphone size={14} stroke={2} />
      </div>
      <p className="text-xs font-medium truncate flex-1 leading-snug">
        <strong className="font-semibold mr-1">{badge}:</strong>
        {headline}
      </p>
      <IconChevronRight size={14} className="shrink-0 text-amber-600" />
    </Link>
  )
}
