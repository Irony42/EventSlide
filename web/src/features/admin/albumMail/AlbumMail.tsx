import { useEffect, useState } from 'react'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import type { AlbumMailRoundDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'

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

/** The mails leave in the background: the page asks after this, then a little less often, up to this. */
const POLL_FIRST_MS = 1000
const POLL_MAX_MS = 10_000
const POLL_GROWTH = 1.5

export interface AlbumMailStatusProps {
  readonly slug: string
  /** How many guests the mails were started for (what is said until the server has answered). */
  readonly sending: number
  /** What the server already said of the round (the link's read); polled again unless it is done. */
  readonly initial: AlbumMailRoundDto | null
}

/**
 * What came of the mail to the guests: it asks the server for the round of the current link until the server says it is
 * over (no fixed number of tries: a big list can take a while), a little less often each time, and stops when the page goes.
 * Once over, a round that left guests unsent stays said in the panel, after a reload too.
 */
export function AlbumMailStatus({ slug, sending, initial }: AlbumMailStatusProps) {
  const t = useTranslations()
  const api = useApi()
  const [round, setRound] = useState<AlbumMailRoundDto | null>(initial)
  const [answered, setAnswered] = useState(initial !== null)
  const finished = answered && (round === null || round.done)

  useEffect(() => {
    if (finished) return undefined
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let delay = POLL_FIRST_MS
    const ask = (): void => {
      const request = api.albumMailRound(slug, controller.signal)
      request
        .then((answer) => {
          if (controller.signal.aborted) return
          setRound(answer.round)
          setAnswered(true)
          if (answer.round === null || answer.round.done) return
          again()
        })
        .catch(() => {
          // A read that failed is no answer: ask again, no faster.
          if (!controller.signal.aborted) again()
        })
    }
    const again = (): void => {
      delay = Math.min(delay * POLL_GROWTH, POLL_MAX_MS)
      timer = setTimeout(ask, delay)
    }
    timer = setTimeout(ask, delay)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [api, slug, finished])

  if (answered && round === null) return null
  const text =
    round === null || !round.done
      ? t.albumCard.mailSending(round === null ? sending : round.planned)
      : round.unsent === 0
        ? t.albumCard.mailDone(round.sent)
        : t.albumCard.mailPartial(round.sent, round.unsent)
  return (
    <p role="status" data-testid="album-mail-status">
      {text}
    </p>
  )
}

/** The link was made, and the mails could not be set up: said without alarm, nobody was written to. */
export function AlbumMailDegraded() {
  const t = useTranslations()
  return (
    <p role="status" data-testid="album-mail-degraded">
      {t.albumCard.mailDegraded}
    </p>
  )
}
