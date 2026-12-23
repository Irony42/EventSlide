import { useCallback, useMemo } from 'react'
import type { BadgeTone } from '../design-system/components/Badge'
import type { GuestbookQueueItemDto } from '../lib/api/dto'
import type { UiText } from '../lib/i18n/translations'
import { useLocale, useTranslations } from '../lib/i18n/useTranslations'

/**
 * What a guestbook message row needs beyond its text, shared by the host's guestbook panel
 * (`admin/`) and the moderation console's messages tab (`moderation/`), which used to carry a
 * copy each: the badge tone and word of a status, and the date format. A message's id is shown on
 * neither (spec 54, 1.12): it means nothing to a host, and the operator's take-down works by id in
 * the operator's own console.
 *
 * It lives in `app/` because it joins the design system (badge tone) to the DTO; nothing here
 * is a rule that `lib/` has to guard.
 */
type Status = GuestbookQueueItemDto['status']

export const GUESTBOOK_STATUS_TONE: Readonly<Record<Status, BadgeTone>> = {
  pending: 'warning',
  published: 'success',
  rejected: 'danger',
  hidden: 'neutral',
}

export const guestbookStatusLabel = (status: Status, text: UiText): string =>
  ({
    pending: text.guestbookHost.statusPending,
    published: text.guestbookHost.statusPublished,
    rejected: text.guestbookHost.statusRejected,
    hidden: text.guestbookHost.statusHidden,
  })[status]

/** A message's date and time, short, in the reader's language. */
export const guestbookDateFormat = (locale: string): ((iso: string) => string) => {
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
  return (iso) => formatter.format(new Date(iso))
}

export interface GuestbookRowFormat {
  readonly statusLabel: (status: Status) => string
  readonly formatDate: (iso: string) => string
  /** The name shown for a message with no author. */
  readonly anonymous: string
}

export const useGuestbookRowFormat = (): GuestbookRowFormat => {
  const text = useTranslations()
  const { locale } = useLocale()
  const formatDate = useMemo(() => guestbookDateFormat(locale), [locale])
  const statusLabel = useCallback((status: Status) => guestbookStatusLabel(status, text), [text])
  return { statusLabel, formatDate, anonymous: text.guestbookHost.anonymous }
}
