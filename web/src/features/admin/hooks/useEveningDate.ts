import { useCallback, useState } from 'react'
import type { EventDateInput } from '../../../lib/api/client'
import type { EventDateNoticeDto, EventDto, RsvpSettingsDto } from '../../../lib/api/dto'
import { ApiError } from '../../../lib/http'
import { messageForError } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { browserTimeZone } from '../../../lib/invite/timeZones'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import {
  draftDiffers,
  draftOfEvent,
  editDraft,
  inputOfDraft,
  proposalOfDraft,
  type DateDraft,
} from '../eveningDateDraft'

export type DateField = 'day' | 'time' | 'end' | null

export interface EveningDateState {
  readonly event: EventDto
  readonly draft: DateDraft
  readonly saved: DateDraft
  /** Something is typed that the server does not hold: the buttons and the leave warning. */
  readonly dirty: boolean
  readonly change: (patch: Partial<DateDraft>) => void
  readonly cancel: () => void
  readonly save: () => void
  readonly saving: boolean
  readonly justSaved: boolean
  readonly problem: { readonly field: DateField; readonly message: string } | null
  /** `null` while unknown: asked only once something is typed. */
  readonly notice: EventDateNoticeDto | null
  readonly noticeFailed: boolean
  readonly noticeLoading: boolean
  readonly replies: RsvpSettingsDto | null
  /** When the form was last typed in, for the sentences about a day already past. */
  readonly nowMs: number
}

const FIELD_OF_CODE: Readonly<Record<string, DateField>> = {
  'guestInvite.startsAtInvalid': 'day',
  'guestInvite.endsAtInvalid': 'end',
  'guestInvite.endBeforeStart': 'end',
  'guestInvite.tooLong': 'end',
  'guestInvite.endNeedsStart': 'end',
  'event.endNeedsTime': 'end',
}

const signatureOf = (event: EventDto): string =>
  `${event.startsAt}|${event.startTimeKnown}|${event.timeZone}|${event.endsAt}`

/**
 * The evening's date form (spec 54): **nothing is sent while the host types**, only on their press.
 * It lives above the form that draws it, so a panel that unmounts the form keeps what was typed.
 */
export function useEveningDate(
  event: EventDto,
  onSaved: (event: EventDto) => void,
  /** What of the invitation changes who would be told: switched on or off, cancelled, its mails. */
  invitation = '',
): EveningDateState {
  const t = useTranslations()
  const api = useApi()
  const [state, setState] = useState(() => {
    const saved = draftOfEvent(event, browserTimeZone())
    return { signature: signatureOf(event), saved, draft: saved }
  })
  const [saving, setSaving] = useState(false)
  const [justSaved, setJustSaved] = useState(false)
  const [problem, setProblem] = useState<EveningDateState['problem']>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // The date moved elsewhere (a save here, a re-read): the form follows unless the host is typing.
  if (signatureOf(event) !== state.signature) {
    const saved = draftOfEvent(event, browserTimeZone())
    const draft = draftDiffers(state.draft, state.saved) ? state.draft : saved
    setState({ signature: signatureOf(event), saved, draft })
  }

  const dirty = draftDiffers(state.draft, state.saved)
  const slug = event.slug

  // The question is about the date typed, so it is asked again when that date changes: by value.
  const proposal = dirty ? JSON.stringify(proposalOfDraft(state.draft)) : 'null'
  const loadNotice = useCallback(
    async (signal: AbortSignal) => {
      const date = JSON.parse(proposal) as EventDateInput | null
      // `invitation` is read so that a switch pressed with a date typed asks again.
      return date === null || invitation === null
        ? null
        : await api.eventDateNotice(slug, date, signal)
    },
    [api, slug, proposal, invitation],
  )
  const notice = useLoader(loadNotice)
  const loadReplies = useCallback(
    async (signal: AbortSignal) => (dirty ? (await api.rsvpForm(slug, signal)).rsvpForm : null),
    [api, slug, dirty],
  )
  const replies = useLoader(loadReplies)

  const change = (patch: Partial<DateDraft>) => {
    setState((current) => ({ ...current, draft: editDraft(current.draft, patch) }))
    setProblem(null)
    setJustSaved(false)
    setNowMs(Date.now())
  }

  const cancel = () => {
    setState((current) => ({ ...current, draft: current.saved }))
    setProblem(null)
  }

  const save = () => {
    // Held while "who will be told" is on its way, for the keyboard as for the button.
    if (saving || !dirty || notice.loading) return
    const built = inputOfDraft(state.draft)
    if (!built.ok) {
      setProblem({
        field: built.field,
        message:
          built.reason === 'nonexistent'
            ? t.guestInvite.host.nonexistentHour
            : t.errors['guestInvite.startsAtInvalid'],
      })
      return
    }
    setSaving(true)
    setProblem(null)
    const send = async () => {
      try {
        const answer = await api.setEventDate(slug, built.input)
        const saved = draftOfEvent(answer, browserTimeZone())
        setState({ signature: signatureOf(answer), saved, draft: saved })
        setJustSaved(true)
        onSaved(answer)
      } catch (cause) {
        const code = cause instanceof ApiError ? cause.code : ''
        setProblem({
          field: FIELD_OF_CODE[code] ?? null,
          // "Add the date before switching on" is not what a removal is refused for.
          message:
            code === 'guestInvite.needsDate'
              ? t.eveningDate.removeWhileOn
              : messageForError(cause, t),
        })
      } finally {
        setSaving(false)
      }
    }
    void send()
  }

  return {
    event,
    draft: state.draft,
    saved: state.saved,
    dirty,
    change,
    cancel,
    save,
    saving,
    justSaved,
    problem,
    // A failed read keeps the answer about an earlier date: that number says nothing of this one.
    notice: notice.loading || notice.error !== null ? null : notice.data,
    noticeFailed: !notice.loading && notice.error !== null,
    noticeLoading: notice.loading,
    replies: replies.loading ? null : replies.data,
    nowMs,
  }
}
