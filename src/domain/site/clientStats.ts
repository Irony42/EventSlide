import { CLIENT_LOCALES, type ClientLocale } from '../clients/clientLocale'
import type { EventId } from '../shared/ids'
import { field, type FieldShape } from './overviewShape'

/**
 * The operator's figures for one client (spec 44, track C): what its guests did, as **counts**, and
 * nothing a guest or a host wrote. Same closed vocabulary as `siteOverviewRows.ts` (`count`,
 * `instant`, `oneOf`, `nullable`, `object`, `list`) and **no `label`**, which is what keeps the
 * free-text list of the console where it was.
 *
 * Every figure leaves out the rehearsal's photographs (`is_test`) and what the operator took down,
 * like the host's own statistics page.
 */

/** The seven languages of the interface, in the order the console shows them. */
export type GuestLocaleCounts = Readonly<Record<ClientLocale, number>>

/** One client, all its events, since it opened. */
export interface SiteClientTotals {
  /** Photographs received, the host's own included. */
  readonly photos: number
  /** Of those, the ones the host sent (`author_user_id`). */
  readonly hostPhotos: number
  readonly clips: number
  /** Of those, the ones the host sent: what a guest sent is `photos - hostPhotos + clips - hostClips`. */
  readonly hostClips: number
  /** The summed length of every clip, in milliseconds. */
  readonly clipDurationMs: number
  /** Guests who came by the link or a channel (not the ones an RSVP made). */
  readonly guests: number
  /** Of those, the ones who came through Telegram. */
  readonly telegramGuests: number
  /** Guests with at least one send, any status. */
  readonly senders: number
  readonly reactions: number
  /**
   * How many guests arrived in each language, from the counters `guestLocale:<code>` (spec 44, track
   * T). `null` while no event of the client has one: the counters exist from the release that adds
   * them, and a client whose evenings were before it has nothing to show, which is not the same as
   * zero guests speaking French.
   */
  readonly guestLocales: GuestLocaleCounts | null
}

/** One event of the page, as figures. */
export interface SiteEventStats {
  readonly eventId: EventId
  readonly clips: number
  readonly guests: number
  readonly senders: number
  readonly reactions: number
  /** The most sends in one minute, `0` for an evening with none. */
  readonly peakPerMinute: number
  /** The language of the event's invitation page; `null` when it has none. */
  readonly invitationLanguage: ClientLocale | null
  /** The start (UTC) of the first slot of {@link rhythm}; `null` when there is no send. */
  readonly rhythmStart: Date | null
  /** Sends per 15-minute slot from `rhythmStart`, zeros included, at most {@link RHYTHM_MAX_POINTS}. */
  readonly rhythm: readonly number[]
}

export interface SiteClientStats {
  readonly totals: SiteClientTotals
  /** Newest event first, the page the caller asked for. */
  readonly events: readonly SiteEventStats[]
}

/** A quarter of an hour: the unit every real time zone is a whole multiple of. */
export const RHYTHM_SLOT_MS = 15 * 60 * 1000

/** What a sparkline in a table cell can say: a day of 15-minute slots. */
export const RHYTHM_MAX_POINTS = 96

/** A non-empty slot of the event, as the host's statistics page reads it. */
export interface RhythmQuarter {
  readonly start: Date
  readonly count: number
}

export interface Rhythm {
  readonly start: Date | null
  readonly counts: readonly number[]
}

/**
 * The sparse slots of an evening as a dense list of at most {@link RHYTHM_MAX_POINTS} counts, empty
 * slots as zeros so the line has the shape of the evening. A longer evening is cut to the window
 * of that many slots centred on its busiest one (the first, on a tie), clamped to the evening's
 * own ends and then trimmed to its first and last busy slot: the operator reads the peak, and the
 * peak is always in.
 */
export const rhythmWindow = (
  quarters: readonly RhythmQuarter[],
  maxPoints: number = RHYTHM_MAX_POINTS,
): Rhythm => {
  if (quarters.length === 0) return { start: null, counts: [] }

  const bySlot = new Map<number, number>()
  for (const quarter of quarters) {
    const slot = Math.floor(quarter.start.getTime() / RHYTHM_SLOT_MS)
    bySlot.set(slot, (bySlot.get(slot) ?? 0) + quarter.count)
  }
  const slots = [...bySlot.keys()].sort((a, b) => a - b)
  const first = slots[0] ?? 0
  const last = slots[slots.length - 1] ?? first
  const span = last - first + 1

  let from = first
  let length = span
  if (span > maxPoints) {
    let peak = first
    let peakCount = -1
    for (const slot of slots) {
      const count = bySlot.get(slot) ?? 0
      if (count > peakCount) {
        peak = slot
        peakCount = count
      }
    }
    from = Math.min(Math.max(peak - Math.floor(maxPoints / 2), first), last - maxPoints + 1)
    length = maxPoints
  }

  // A window cut around the peak can still hold empty quarters at either end (a stray late photo
  // far from the evening leaves them): the curve starts at the first busy quarter and ends at the last.
  let head = from
  let tail = from + length - 1
  while (head < tail && (bySlot.get(head) ?? 0) === 0) head += 1
  while (tail > head && (bySlot.get(tail) ?? 0) === 0) tail -= 1

  const counts = Array.from(
    { length: tail - head + 1 },
    (_, index) => bySlot.get(head + index) ?? 0,
  )
  return { start: new Date(head * RHYTHM_SLOT_MS), counts }
}

/** The metric a guest's arrival is counted under, per language: `guestLocale:fr`. */
export const guestLocaleMetric = (locale: ClientLocale): string => `guestLocale:${locale}`

/** Every language's metric name, for the reader's `IN (...)`. */
export const GUEST_LOCALE_METRICS: readonly string[] = CLIENT_LOCALES.map(guestLocaleMetric)

/**
 * The summed counters as one figure per language, or `null` when the client has none at all.
 * `counted` maps a metric name to its sum; a language with no counter is `0` once any other has one.
 */
export const guestLocaleCounts = (
  counted: ReadonlyMap<string, number>,
): GuestLocaleCounts | null => {
  if (counted.size === 0) return null
  const counts = {} as Record<ClientLocale, number>
  for (const locale of CLIENT_LOCALES) counts[locale] = counted.get(guestLocaleMetric(locale)) ?? 0
  return counts
}

// ------------------------------------------------------------------ the shape --

type ShapeOf<T> = { readonly [K in keyof T]-?: FieldShape }

const GUEST_LOCALE_FIELDS = Object.fromEntries(
  CLIENT_LOCALES.map((locale) => [locale, field.count]),
) as ShapeOf<GuestLocaleCounts>

const TOTALS_FIELDS = {
  photos: field.count,
  hostPhotos: field.count,
  clips: field.count,
  hostClips: field.count,
  clipDurationMs: field.count,
  guests: field.count,
  telegramGuests: field.count,
  senders: field.count,
  reactions: field.count,
  guestLocales: field.nullable(field.object(GUEST_LOCALE_FIELDS)),
} satisfies ShapeOf<SiteClientTotals>

const EVENT_STATS_FIELDS = {
  eventId: field.id,
  clips: field.count,
  guests: field.count,
  senders: field.count,
  reactions: field.count,
  peakPerMinute: field.count,
  invitationLanguage: field.nullable(field.oneOf(CLIENT_LOCALES)),
  rhythmStart: field.nullable(field.instant),
  rhythm: field.list(field.count),
} satisfies ShapeOf<SiteEventStats>

export const SITE_CLIENT_TOTALS_SHAPE: FieldShape = field.object(TOTALS_FIELDS)
export const SITE_EVENT_STATS_SHAPE: FieldShape = field.object(EVENT_STATS_FIELDS)

/** The whole answer: totals and one entry per event of the page. No `label` anywhere in it. */
export const SITE_CLIENT_STATS_SHAPE: FieldShape = field.object({
  totals: SITE_CLIENT_TOTALS_SHAPE,
  events: field.list(SITE_EVENT_STATS_SHAPE),
} satisfies ShapeOf<SiteClientStats>)
