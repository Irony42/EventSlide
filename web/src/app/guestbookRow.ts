import { useCallback, useMemo } from 'react'
import type { BadgeTone } from '../design-system/components/Badge'
import { useToast } from '../design-system/components/useToast'
import type { GuestbookQueueItemDto } from '../lib/api/dto'
import { copyToClipboard } from '../lib/clipboard'
import type { UiText } from '../lib/i18n/translations'
import { useLocale, useTranslations } from '../lib/i18n/useTranslations'

/**
 * What a guestbook message row needs beyond its text, shared by the host's guestbook panel
 * (`admin/`) and the moderation console's messages tab (`moderation/`), which used to carry a
 * copy each: the badge tone and word of a status, the date format, and the copy of a message's id. The
 * id itself is written on neither (spec 54, 1.12), it means nothing to a host; but the operator's
 * take-down asks for it, and a host's screen is the only place it can be read from.
 *
 * It lives in `app/` because it joins the design system (badge tone, toast) to the DTO; nothing here
 * is a rule that `lib/` has to guard.
 */
type Status = GuestbookQueueItemDto['status']

export const GUESTBOOK_STATUS_TONE: Readonly<Record<Status, BadgeTone>> = {
  pending: 'warning',
  published: 'success',
  rejected: 'danger',
  hidden: 'neutral',
}

/**
 * Where a message can be seen. A voice message is never on the wall (spec 25), and a written one
 * only where the event puts messages on it, so « À l'écran » is said of nothing else.
 */
export interface MessagePlace {
  readonly voice: boolean
  /** `guestbookOnWall`: the event shows written messages on the wall. */
  readonly onWall: boolean
}

export const guestbookStatusLabel = (
  status: Status,
  text: UiText,
  { voice, onWall }: MessagePlace,
): string => {
  if (status === 'published') {
    if (voice) return text.guestbookVoice.statusPublished
    return onWall ? text.guestbookHost.statusPublished : text.guestbook.statusPublishedNotOnWall
  }
  if (status === 'hidden') {
    return onWall ? text.guestbookHost.statusHidden : text.guestbookHost.statusRemoved
  }
  return status === 'pending' ? text.guestbookHost.statusPending : text.guestbookHost.statusRejected
}

/** A message's date and time, short, in the reader's language. */
export const guestbookDateFormat = (locale: string): ((iso: string) => string) => {
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' })
  return (iso) => formatter.format(new Date(iso))
}

export interface GuestbookRowFormat {
  readonly statusLabel: (status: Status, place: MessagePlace) => string
  readonly formatDate: (iso: string) => string
  /** Copies a message id and says whether it worked; the id is spelled out only when it did not. */
  readonly copyId: (id: string) => void
  /** The name shown for a message with no author. */
  readonly anonymous: string
}

export const useGuestbookRowFormat = (): GuestbookRowFormat => {
  const text = useTranslations()
  const { locale } = useLocale()
  const toast = useToast()
  const formatDate = useMemo(() => guestbookDateFormat(locale), [locale])
  const statusLabel = useCallback(
    (status: Status, place: MessagePlace) => guestbookStatusLabel(status, text, place),
    [text],
  )
  const copyId = useCallback(
    (id: string) => {
      void copyToClipboard(id).then((copied) =>
        copied
          ? toast.show(text.guestbookHost.idCopied, { tone: 'success' })
          : toast.show(text.guestbookHost.copyFailed(id), { tone: 'danger' }),
      )
    },
    [text, toast],
  )
  return { statusLabel, formatDate, copyId, anonymous: text.guestbookHost.anonymous }
}
