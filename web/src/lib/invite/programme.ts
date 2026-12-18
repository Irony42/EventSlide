import type { RsvpMomentDto } from '../api/dto'
import type { Locale } from '../i18n/locale'
import { hourLabel, itineraryHref, withFrenchFirst, type InviteWhen } from './inviteTexts'

/**
 * The programme of an invitation (spec 33): its moments, in the host's order, with the day, the
 * hour and the place the host gave. **A pure function of the page**, like the rest of `inviteTexts`:
 * no React, no clock, so each line is tested without a screen.
 *
 * - Nothing to show (`[]`) unless at least one moment has an hour or a place: a list of bare names
 *   is already the reply form's.
 * - A household's link shows **only its own moments** (`invited`, the ids of those it is invited
 *   to); `null` is the common link, which shows them all.
 * - The day is said only when the programme spans more than one, and once, above the first moment
 *   of that day: "samedi 12 décembre".
 */

export interface ProgrammeLine {
  readonly id: string
  readonly label: string
  /** "samedi 12 décembre" above the first moment of a day, or `null` (the same day, or a one-day programme). */
  readonly day: string | null
  /** "16 h 30" in French, the platform's way elsewhere; `null` when the host gave none. */
  readonly time: string | null
  readonly place: string | null
  /** A search for the place on OpenStreetMap, or `null` without a place. */
  readonly directions: string | null
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The invitation's first day, as a UTC midnight: the day a moment's offset counts from. */
const firstDayOf = (when: InviteWhen): number => {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: when.timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date(when.startsAt))
  const part = (type: string): number => Number(parts.find((p) => p.type === type)?.value ?? '0')
  return Date.UTC(part('year'), part('month') - 1, part('day'))
}

/** The day of a moment, « 1er » for the first of a month in French like every other date of the invitation. */
const dayOf = (firstDay: number, offset: number, lang: Locale): string =>
  withFrenchFirst(
    new Intl.DateTimeFormat(lang, {
      timeZone: 'UTC',
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(new Date(firstDay + offset * DAY_MS + DAY_MS / 2)),
    lang,
  )

/** `HH:MM` said the way the invitation's language says an hour. */
const timeOf = (time: string, lang: Locale): string => {
  const [hour, minute] = time.split(':').map(Number) as [number, number]
  return hourLabel(new Date(Date.UTC(2000, 0, 1, hour, minute)), lang, 'UTC')
}

export const programmeOf = (
  moments: readonly RsvpMomentDto[],
  when: InviteWhen,
  lang: Locale,
  invited: readonly string[] | null,
): readonly ProgrammeLine[] => {
  const shown = invited === null ? moments : moments.filter((moment) => invited.includes(moment.id))
  if (!shown.some((moment) => moment.time !== undefined || moment.place !== undefined)) return []
  const severalDays = shown.some((moment) => (moment.day ?? 0) > 0)
  const firstDay = firstDayOf(when)
  return shown.map((moment, at) => ({
    id: moment.id,
    label: moment.label,
    day:
      severalDays && (at === 0 || (shown[at - 1]?.day ?? 0) !== (moment.day ?? 0))
        ? dayOf(firstDay, moment.day ?? 0, lang)
        : null,
    time: moment.time === undefined ? null : timeOf(moment.time, lang),
    place: moment.place ?? null,
    directions: moment.place === undefined ? null : itineraryHref(moment.place, null),
  }))
}

/** A moment as a card prints it: when (the hour, or the weekday when the programme spans days) and what. */
export interface CardMoment {
  readonly when: string
  readonly label: string
}

/** The most moments a card prints. */
export const CARD_MOMENTS_MAX = 4

/** "sam.": the weekday of a moment, short, for a programme that spans several days. */
const weekdayShort = (firstDay: number, offset: number, lang: Locale): string =>
  new Intl.DateTimeFormat(lang, { timeZone: 'UTC', weekday: 'short' }).format(
    new Date(firstDay + offset * DAY_MS + DAY_MS / 2),
  )

/**
 * The programme as a card prints it, **from** {@link programmeOf} (which decides the empty list, the
 * days and a household's own moments): four lines at most, each with its hour, or its weekday when
 * the programme spans days (« Sam. : Brunch »).
 */
export const cardMomentsOf = (
  moments: readonly RsvpMomentDto[],
  when: InviteWhen,
  lang: Locale,
  invited: readonly string[] | null,
): readonly CardMoment[] => {
  const lines = programmeOf(moments, when, lang, invited)
  if (lines.length === 0) return []
  const severalDays = lines.some((line) => line.day !== null)
  const firstDay = firstDayOf(when)
  const byId = new Map(moments.map((moment) => [moment.id, moment]))
  return lines.slice(0, CARD_MOMENTS_MAX).map((line) => {
    const moment = byId.get(line.id)
    const day = severalDays ? weekdayShort(firstDay, moment?.day ?? 0, lang) : null
    const capital = day === null ? null : day.charAt(0).toUpperCase() + day.slice(1)
    return { when: capital ?? line.time ?? '', label: line.label }
  })
}
