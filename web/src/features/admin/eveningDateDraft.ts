import type { EventDateInput } from '../../lib/api/client'
import type { EventDto, RsvpSettingsDto } from '../../lib/api/dto'
import { instantToLocalInput, localInputToInstant } from '../../lib/invite/inviteTexts'
import { eveningZone } from '../../lib/invite/timeZones'

/**
 * The evening's date as the host types it (spec 54), and what it becomes on the wire. No rule lives
 * here (the bounds, the end after the start are the server's); this reads the typed wall clock in the
 * **venue's** zone and works out what the screen has to say before the press.
 */
export interface DateDraft {
  /** `YYYY-MM-DD`, or `''` for no date. */
  readonly day: string
  /** `HH:mm`, or `''` while no hour is known. */
  readonly time: string
  /** `YYYY-MM-DDTHH:mm`, or `''`. */
  readonly end: string
  readonly timeZone: string
  /** The last whole start the end was measured from: moving the start moves the end by as much. */
  readonly anchor: string
}

type Dated = Pick<EventDto, 'startsAt' | 'startTimeKnown' | 'timeZone' | 'endsAt'>

export const draftOfEvent = (event: Dated, browserZone: string): DateDraft => {
  // No zone yet: the host's own, to start typing with.
  const timeZone = event.timeZone === null ? browserZone : eveningZone(event.timeZone)
  if (event.startsAt === null) return { day: '', time: '', end: '', timeZone, anchor: '' }
  const local = instantToLocalInput(event.startsAt, timeZone)
  const time = event.startTimeKnown ? local.slice(11) : ''
  return {
    day: local.slice(0, 10),
    time,
    end: event.endsAt === null ? '' : instantToLocalInput(event.endsAt, timeZone),
    timeZone,
    anchor: time === '' ? '' : local,
  }
}

const WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

/** A wall clock as a number, for arithmetic only: `setUTCFullYear` so a year being typed is not remapped. */
const wallMs = (value: string): number | null => {
  const parts = WALL.exec(value)
  if (parts === null) return null
  const [year, month, day, hour, minute] = parts.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ]
  const at = new Date(Date.UTC(2000, 0, 1, hour, minute))
  at.setUTCFullYear(year, month - 1, day)
  return at.getTime()
}

/** A year the server takes: a date input hands over `0002-…` while the year is being typed. */
const wholeYear = (day: string): boolean => /^(20\d\d|2100)-/.test(day)

/** The draft with what the host just changed, the end following the start (spec 54, 4.A). */
export const editDraft = (draft: DateDraft, patch: Partial<DateDraft>): DateDraft => {
  const next = { ...draft, ...patch }
  if (patch.day === undefined && patch.time === undefined) return next
  if (next.day === '' || next.time === '' || !wholeYear(next.day)) return next
  const start = `${next.day}T${next.time}`
  const from = wallMs(next.anchor)
  const to = wallMs(start)
  const end = wallMs(next.end)
  if (from === null || to === null || end === null) return { ...next, anchor: start }
  return {
    ...next,
    end: new Date(end + (to - from)).toISOString().slice(0, 16),
    anchor: start,
  }
}

/** Whether the host typed something the event does not hold. The zone says nothing without a day. */
export const draftDiffers = (draft: DateDraft, saved: DateDraft): boolean =>
  draft.day !== saved.day ||
  draft.time !== saved.time ||
  (draft.time !== '' && draft.end !== saved.end) ||
  (draft.day !== '' && draft.timeZone !== saved.timeZone)

export type DateInput =
  | { readonly ok: true; readonly input: EventDateInput }
  | {
      readonly ok: false
      readonly field: 'day' | 'time' | 'end'
      readonly reason: 'nonexistent' | 'invalid'
    }

export const inputOfDraft = (draft: DateDraft): DateInput => {
  if (draft.day === '') {
    return {
      ok: true,
      input: { startsAt: null, startTimeKnown: false, timeZone: null, endsAt: null },
    }
  }
  const known = draft.time !== ''
  const start = localInputToInstant(`${draft.day}T${known ? draft.time : '12:00'}`, draft.timeZone)
  if (!start.ok) return { ok: false, field: known ? 'time' : 'day', reason: start.reason }
  let endsAt: string | null = null
  if (known && draft.end !== '') {
    const end = localInputToInstant(draft.end, draft.timeZone)
    if (!end.ok) return { ok: false, field: 'end', reason: end.reason }
    endsAt = end.instant
  }
  return {
    ok: true,
    input: {
      startsAt: start.instant,
      startTimeKnown: known,
      timeZone: draft.timeZone,
      endsAt,
    },
  }
}

/**
 * The date the server is asked about, "who would be told?": `null` while what is typed is not a date yet
 * (a year half typed, an hour the clock skips), which there is nothing to say about.
 */
export const proposalOfDraft = (draft: DateDraft): EventDateInput | null => {
  if (draft.day !== '' && !wholeYear(draft.day)) return null
  const built = inputOfDraft(draft)
  return built.ok ? built.input : null
}

/** What the screen says of the replies' last day, which never follows the date (spec 54, 4.A). */
export type DeadlineNote = 'closed' | 'after' | 'stays'

export const deadlineNote = (
  replies: Pick<RsvpSettingsDto, 'enabled' | 'deadline'>,
  draft: DateDraft,
  saved: DateDraft,
  nowMs: number,
): DeadlineNote | null => {
  const { enabled, deadline } = replies
  if (!enabled || deadline === null || draft.day === saved.day) return null
  const today = instantToLocalInput(new Date(nowMs).toISOString(), draft.timeZone).slice(0, 10)
  if (deadline < today) return 'closed'
  return draft.day !== '' && deadline >= draft.day ? 'after' : 'stays'
}
