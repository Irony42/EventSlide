import { useEffect, useRef } from 'react'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { useTranslations } from '../../../lib/i18n/useTranslations'

/**
 * The host's choice to mail the gallery link to the guests who gave an address (spec 45, G7), and what came of it.
 * Shared by the day-after card and the link panel. Numbers only: the host never sees an address.
 */

export interface AlbumMailTickProps {
  /** How many guests would be written to; the choice is not offered at 0. */
  readonly audience: number
  readonly checked: boolean
  readonly onChange: (checked: boolean) => void
}

export function AlbumMailTick({ audience, checked, onChange }: AlbumMailTickProps) {
  const t = useTranslations()
  if (audience <= 0) return null
  return (
    <CheckboxField
      label={t.albumCard.mailTick(audience)}
      hint={t.albumCard.mailHint}
      checked={checked}
      onChange={onChange}
    />
  )
}

/** The mails leave in the background: the page asks again this often, this many times, until the round is accounted for. */
const POLL_MS = 2000
const POLL_MAX = 8

export interface AlbumMailStatusProps {
  /** How many guests the mails were started for. */
  readonly sending: number
  /** What the server says of the round now (zero until the first answer). */
  readonly sent: number
  readonly unsent: number
  /** Reads the link again. */
  readonly reload: () => void
}

export function AlbumMailStatus({ sending, sent, unsent, reload }: AlbumMailStatusProps) {
  const t = useTranslations()
  const finished = sent + unsent >= sending
  const polls = useRef(0)

  useEffect(() => {
    polls.current = 0
  }, [sending])

  useEffect(() => {
    if (finished || polls.current >= POLL_MAX) return undefined
    const timer = setTimeout(() => {
      polls.current += 1
      reload()
    }, POLL_MS)
    return () => clearTimeout(timer)
  }, [finished, sent, unsent, reload])

  const text = !finished
    ? t.albumCard.mailSending(sending)
    : unsent === 0
      ? t.albumCard.mailDone(sent)
      : t.albumCard.mailPartial(sent, unsent)
  return (
    <p role="status" data-testid="album-mail-status">
      {text}
    </p>
  )
}
