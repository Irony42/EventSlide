import { REACTION_KINDS, type ReactionKind } from '../reactions/reactionKind'
import { PHOTO_STATUSES } from '../photos/photoStatus'
import { MS_PER_DAY } from '../shared/time'
import { SIGNUP_STATUSES, type SignupStatus } from '../signups/signupRequest'
import { GUEST_LOCALES, type GuestLocale } from '../stats/statsMetric'
import { ACTIVATION_PERIODS, type ActivationPeriod } from './activationFunnel'
import { field, type FieldShape } from './overviewShape'

/**
 * The operator's statistics of the instance (spec 44, section 4): what the box received, in which
 * language, how big its evenings were, how its albums and accounts stand.
 *
 * **Every figure is a count, a size or an instant.** The reader hands back raw aggregates
 * ({@link SiteStatsRaw}: numbers and dates, never a row, an id, a name or an address) and this
 * module turns them into the page's figures ({@link SiteStats}): the local day of an hour counted in UTC,
 * the histogram buckets, the median, the change against the previous period. Both shapes are declared
 * below with the closed vocabulary of `overviewShape.ts` and **neither has a `label`**: nothing a
 * person typed can reach the console through this response.
 *
 * What a figure includes is the reader's contract (`SiteStatsReader`): the operator's own accounts and
 * the events they own are in none of them, and a photograph of the rehearsal or one the operator took
 * down is not a photograph.
 */

export const STATS_PERIODS = ACTIVATION_PERIODS
export type StatsPeriod = ActivationPeriod
export const DEFAULT_STATS_PERIOD: StatsPeriod = '30d'

/** The window a count is taken over: `since` inclusive (`null`: from the start), `until` exclusive. */
export interface StatsWindow {
  readonly since: Date | null
  readonly until: Date
}

const PERIOD_DAYS: Readonly<Record<StatsPeriod, number | null>> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
  all: null,
}

/**
 * The period's window and the one of the same length right before it, which the change is read
 * against. All time has none: there is nothing before it to compare with.
 */
export const statsWindows = (
  period: StatsPeriod,
  now: Date,
): { readonly current: StatsWindow; readonly previous: StatsWindow | null } => {
  const days = PERIOD_DAYS[period]
  if (days === null) return { current: { since: null, until: now }, previous: null }
  const since = new Date(now.getTime() - days * MS_PER_DAY)
  return {
    current: { since, until: now },
    previous: { since: new Date(since.getTime() - days * MS_PER_DAY), until: since },
  }
}

// ------------------------------------------------------------------ the raw --

/** What the box received in a window. Photographs and clips are counted apart. */
export interface MediaTotals {
  readonly photos: number
  readonly clips: number
  /** Milliseconds of video, summed over the clips. */
  readonly clipMs: number
  readonly photoBytes: number
  readonly clipBytes: number
  /** Guests with at least one photograph or clip in the window. */
  readonly senders: number
  /** Photographs and clips the host or a moderator put forward on the wall. */
  readonly highlighted: number
  /** Guests who arrived in the window (the people who answered an invitation without coming are not). */
  readonly guestsArrived: number
  /** Of those, the ones who came through a messaging channel. */
  readonly guestsChannel: number
  readonly reactions: number
  /** Evenings that reached the finished-evening threshold in the window (the funnel's rule). */
  readonly eventsHeld: number
}

/** One evening of the window, as three sizes: no id, nothing that says which. */
export interface EventSizeRow {
  /** Photographs and clips a guest sent in the window. */
  readonly guestPhotos: number
  /** Guests the event holds (the rehearsal's and the ones who only replied to an invitation excluded). */
  readonly guests: number
  /** Bytes the evening received in the window. */
  readonly bytes: number
}

/** The media received in one UTC hour. `hour` is the start of the hour. */
export interface HourCount {
  readonly hour: Date
  readonly photos: number
  readonly clips: number
}

export type LocaleCounts = Readonly<Record<GuestLocale, number>>
export type ReactionCounts = Readonly<Record<ReactionKind, number>>
export type SignupCounts = Readonly<Record<SignupStatus, number>>

export interface SiteStatsRaw {
  readonly totals: MediaTotals
  /** The same figures over the previous window; `null` for all time. */
  readonly previous: MediaTotals | null
  readonly events: readonly EventSizeRow[]
  /** Sparse, in time order. */
  readonly hourly: readonly HourCount[]
  readonly peak: {
    /** The most media received in one minute, and the minute it began; `at` is `null` with no media. */
    readonly perMinute: number
    readonly at: Date | null
  }
  /** Uploads the box turned away (`event_stats_counters`, spec 44 section 5.2). */
  readonly refusals: {
    readonly busy: number
    readonly tooLarge: number
    readonly quotaReached: number
  }
  /** Where the media came from. */
  readonly origin: { readonly app: number; readonly channel: number; readonly host: number }
  /** What became of them; `takenDown` is the operator's, and the only status that is not a moderation's. */
  readonly fate: {
    readonly published: number
    readonly pending: number
    readonly rejected: number
    readonly hidden: number
    readonly takenDown: number
  }
  /** Evenings created in the window, by the moderation their host chose. */
  readonly moderation: { readonly manual: number; readonly auto: number }
  readonly languages: {
    readonly hosts: LocaleCounts
    readonly invitations: LocaleCounts
    /** `null` while no arrival has been counted at all: the counter is recent. */
    readonly guests: LocaleCounts | null
    readonly signups: LocaleCounts
  }
  readonly evenings: {
    readonly reactionsByKind: ReactionCounts
    readonly withMissions: number
    readonly withoutMissions: number
    readonly missionPhotos: number
    readonly guestbookWords: number
    readonly guestbookVoices: number
    readonly eventsWithWords: number
    readonly invitationsOpen: number
    readonly rsvpYes: number
    readonly rsvpNo: number
    readonly households: number
    readonly announcements: number
    readonly remoteEvents: number
  }
  readonly albums: {
    readonly activeShareLinks: number
    readonly linkOpens: number
    readonly archiveDownloads: number
    readonly booksRequested: number
    readonly booksReady: number
    readonly reelsReady: number
    readonly purgeHeld: number
  }
  readonly accounts: {
    readonly clients: number
    readonly clientsCreated: number
    readonly clientsSuspended: number
    readonly accounts: number
    readonly accountsSeen: number
    readonly withSecondFactor: number
    readonly events: number
    readonly eventsCreated: number
    readonly eventsLive: number
    readonly ratings: number
    readonly ratingSum: number
    readonly feedbackNew: number
    /** The sum of the events' quotas: what the box has promised, not what it has. */
    readonly promisedBytes: number
    /** What the events hold now. */
    readonly usedBytes: number
    readonly signups: SignupCounts
  }
}

// ----------------------------------------------------------------- the shapes --

const perLocale = (of: FieldShape): FieldShape =>
  field.object(Object.fromEntries(GUEST_LOCALES.map((locale) => [locale, of])))

const localeCounts = perLocale(field.count)

const reactionCounts = field.object(
  Object.fromEntries(REACTION_KINDS.map((kind) => [kind, field.count])),
)

const signupCounts = field.object(
  Object.fromEntries(SIGNUP_STATUSES.map((status) => [status, field.count])),
)

const mediaTotalsShape = field.object({
  photos: field.count,
  clips: field.count,
  clipMs: field.count,
  photoBytes: field.count,
  clipBytes: field.count,
  senders: field.count,
  highlighted: field.count,
  guestsArrived: field.count,
  guestsChannel: field.count,
  reactions: field.count,
  eventsHeld: field.count,
})

/** The reader's answer. */
export const SITE_STATS_RAW_SHAPE: FieldShape = field.object({
  totals: mediaTotalsShape,
  previous: field.nullable(mediaTotalsShape),
  events: field.list(
    field.object({ guestPhotos: field.count, guests: field.count, bytes: field.count }),
  ),
  hourly: field.list(
    field.object({ hour: field.instant, photos: field.count, clips: field.count }),
  ),
  peak: field.object({ perMinute: field.count, at: field.nullable(field.instant) }),
  refusals: field.object({
    busy: field.count,
    tooLarge: field.count,
    quotaReached: field.count,
  }),
  origin: field.object({ app: field.count, channel: field.count, host: field.count }),
  fate: field.object({
    published: field.count,
    pending: field.count,
    rejected: field.count,
    hidden: field.count,
    takenDown: field.count,
  }),
  moderation: field.object({ manual: field.count, auto: field.count }),
  languages: field.object({
    hosts: localeCounts,
    invitations: localeCounts,
    guests: field.nullable(localeCounts),
    signups: localeCounts,
  }),
  evenings: field.object({
    reactionsByKind: reactionCounts,
    withMissions: field.count,
    withoutMissions: field.count,
    missionPhotos: field.count,
    guestbookWords: field.count,
    guestbookVoices: field.count,
    eventsWithWords: field.count,
    invitationsOpen: field.count,
    rsvpYes: field.count,
    rsvpNo: field.count,
    households: field.count,
    announcements: field.count,
    remoteEvents: field.count,
  }),
  albums: field.object({
    activeShareLinks: field.count,
    linkOpens: field.count,
    archiveDownloads: field.count,
    booksRequested: field.count,
    booksReady: field.count,
    reelsReady: field.count,
    purgeHeld: field.count,
  }),
  accounts: field.object({
    clients: field.count,
    clientsCreated: field.count,
    clientsSuspended: field.count,
    accounts: field.count,
    accountsSeen: field.count,
    withSecondFactor: field.count,
    events: field.count,
    eventsCreated: field.count,
    eventsLive: field.count,
    ratings: field.count,
    ratingSum: field.count,
    feedbackNew: field.count,
    promisedBytes: field.count,
    usedBytes: field.count,
    signups: signupCounts,
  }),
})

// ------------------------------------------------------------ the page's figures --

export const PHOTO_SIZE_BUCKETS = ['1-49', '50-199', '200-499', '500-999', '1000+'] as const
export const GUEST_SIZE_BUCKETS = ['1-24', '25-74', '75-149', '150+'] as const
export type PhotoSizeBucket = (typeof PHOTO_SIZE_BUCKETS)[number]
export type GuestSizeBucket = (typeof GUEST_SIZE_BUCKETS)[number]

/** The lower bound of each bucket, in the order of the names above. */
const PHOTO_BUCKET_FLOORS = [1, 50, 200, 500, 1_000] as const
const GUEST_BUCKET_FLOORS = [1, 25, 75, 150] as const

/** An evening under this size is "small" for the part the operator reads off the histogram. */
export const SMALL_EVENING_BYTES = 10 * 1024 ** 3

/** How many local days the daily series goes back at most, whatever the period. */
export const DAILY_MAX_DAYS = 366

export type ChangeDirection = 'up' | 'down' | 'same'

/** How a figure moved against the previous period. `percent` is the size of the move, `null` from zero. */
export interface Change {
  readonly previous: number
  readonly percent: number | null
  readonly direction: ChangeDirection
}

export interface DayCount {
  /** The first instant of the local day this series covers (the window's start for its first day). */
  readonly day: Date
  readonly photos: number
  readonly clips: number
}

export interface HeatCell {
  /** 0 is Monday. */
  readonly weekday: number
  /** The local hour, 0 to 23. */
  readonly hour: number
  /** Media received per such weekday and hour, on average over the days of the series, times 100. */
  readonly average100: number
}

export interface SizeBucket<B extends string> {
  readonly bucket: B
  readonly events: number
}

export interface SiteStats {
  readonly period: StatsPeriod
  readonly since: Date | null
  readonly asOf: Date
  readonly finishedMinPhotos: number
  readonly activity: {
    readonly photos: number
    readonly clips: number
    readonly clipSeconds: number
    readonly guestsArrived: number
    readonly guestsChannel: number
    readonly senders: number
    readonly reactions: number
    readonly eventsHeld: number
    readonly medianPhotosPerEvent: number | null
    readonly bytesReceived: number
    readonly averagePhotoBytes: number | null
    readonly averageClipBytes: number | null
    readonly highlighted: number
    /** Against the previous period; `null` for all time. */
    readonly changes: {
      readonly photos: Change
      readonly clips: Change
      readonly guestsArrived: Change
      readonly senders: Change
      readonly reactions: Change
      readonly eventsHeld: Change
      readonly bytesReceived: Change
    } | null
  }
  readonly daily: readonly DayCount[]
  readonly heatmap: readonly HeatCell[]
  readonly load: {
    readonly peakPerMinute: number
    readonly peakAt: Date | null
    readonly busy: number
    readonly tooLarge: number
    readonly quotaReached: number
  }
  readonly origin: SiteStatsRaw['origin']
  readonly fate: SiteStatsRaw['fate']
  readonly moderation: SiteStatsRaw['moderation']
  readonly sizes: {
    readonly photos: readonly SizeBucket<PhotoSizeBucket>[]
    readonly guests: readonly SizeBucket<GuestSizeBucket>[]
    readonly smallEvenings: { readonly events: number; readonly of: number }
  }
  readonly languages: SiteStatsRaw['languages']
  readonly evenings: SiteStatsRaw['evenings']
  readonly albums: SiteStatsRaw['albums']
  readonly accounts: Omit<SiteStatsRaw['accounts'], 'ratings' | 'ratingSum'> & {
    readonly ratings: number
    /** The hosts' mean rating times ten (one decimal); `null` with no rating. */
    readonly averageRating10: number | null
  }
}

const change = field.object({
  previous: field.count,
  percent: field.nullable(field.count),
  direction: field.oneOf(['up', 'down', 'same']),
})

const sizeBuckets = (names: readonly string[]): FieldShape =>
  field.list(field.object({ bucket: field.oneOf(names), events: field.count }))

/** The response of `GET /api/site/stats`, as the use case hands it to the presenter. */
export const SITE_STATS_SHAPE: FieldShape = field.object({
  period: field.oneOf(STATS_PERIODS),
  since: field.nullable(field.instant),
  asOf: field.instant,
  finishedMinPhotos: field.count,
  activity: field.object({
    photos: field.count,
    clips: field.count,
    clipSeconds: field.count,
    guestsArrived: field.count,
    guestsChannel: field.count,
    senders: field.count,
    reactions: field.count,
    eventsHeld: field.count,
    medianPhotosPerEvent: field.nullable(field.count),
    bytesReceived: field.count,
    averagePhotoBytes: field.nullable(field.count),
    averageClipBytes: field.nullable(field.count),
    highlighted: field.count,
    changes: field.nullable(
      field.object({
        photos: change,
        clips: change,
        guestsArrived: change,
        senders: change,
        reactions: change,
        eventsHeld: change,
        bytesReceived: change,
      }),
    ),
  }),
  daily: field.list(field.object({ day: field.instant, photos: field.count, clips: field.count })),
  heatmap: field.list(
    field.object({ weekday: field.count, hour: field.count, average100: field.count }),
  ),
  load: field.object({
    peakPerMinute: field.count,
    peakAt: field.nullable(field.instant),
    busy: field.count,
    tooLarge: field.count,
    quotaReached: field.count,
  }),
  origin: field.object({ app: field.count, channel: field.count, host: field.count }),
  fate: field.object({
    published: field.count,
    pending: field.count,
    rejected: field.count,
    hidden: field.count,
    takenDown: field.count,
  }),
  moderation: field.object({ manual: field.count, auto: field.count }),
  sizes: field.object({
    photos: sizeBuckets(PHOTO_SIZE_BUCKETS),
    guests: sizeBuckets(GUEST_SIZE_BUCKETS),
    smallEvenings: field.object({ events: field.count, of: field.count }),
  }),
  languages: field.object({
    hosts: localeCounts,
    invitations: localeCounts,
    guests: field.nullable(localeCounts),
    signups: localeCounts,
  }),
  evenings: (SITE_STATS_RAW_SHAPE as Extract<FieldShape, { kind: 'object' }>).fields[
    'evenings'
  ] as FieldShape,
  albums: (SITE_STATS_RAW_SHAPE as Extract<FieldShape, { kind: 'object' }>).fields[
    'albums'
  ] as FieldShape,
  accounts: field.object({
    clients: field.count,
    clientsCreated: field.count,
    clientsSuspended: field.count,
    accounts: field.count,
    accountsSeen: field.count,
    withSecondFactor: field.count,
    events: field.count,
    eventsCreated: field.count,
    eventsLive: field.count,
    ratings: field.count,
    averageRating10: field.nullable(field.count),
    feedbackNew: field.count,
    promisedBytes: field.count,
    usedBytes: field.count,
    signups: signupCounts,
  }),
})

// -------------------------------------------------------------------- helpers --

/** The middle value; the mean of the two middle ones, rounded, for an even count; `null` for none. */
export const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const upper = Number(sorted[middle])
  if (sorted.length % 2 === 1) return upper
  return Math.round((Number(sorted[middle - 1]) + upper) / 2)
}

/** Which bucket a value falls in, by the lower bounds; `null` below the first one. */
const bucketIndex = (value: number, floors: readonly number[]): number | null => {
  let found: number | null = null
  floors.forEach((floor, index) => {
    if (value >= floor) found = index
  })
  return found
}

/** One entry per bucket, in order, zero ones included, so the chart never skips a bar. */
export const histogram = <B extends string>(
  values: readonly number[],
  names: readonly B[],
  floors: readonly number[],
): readonly SizeBucket<B>[] => {
  const events = names.map(() => 0)
  for (const value of values) {
    const index = bucketIndex(value, floors)
    if (index !== null) events[index] = Number(events[index]) + 1
  }
  return names.map((bucket, index) => ({ bucket, events: Number(events[index]) }))
}

/** How a figure moved against the previous period (see {@link Change}). */
export const changeOf = (current: number, previous: number): Change => ({
  previous,
  percent: previous === 0 ? null : Math.round((Math.abs(current - previous) * 100) / previous),
  direction: current > previous ? 'up' : current < previous ? 'down' : 'same',
})

const WEEKDAYS: Readonly<Record<string, number>> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
}

const MS_PER_HOUR = 60 * 60 * 1000

const floorToHour = (at: Date): number => Math.floor(at.getTime() / MS_PER_HOUR) * MS_PER_HOUR

interface LocalHour {
  readonly day: string
  readonly weekday: number
  readonly hour: number
}

/** Reads the local calendar day, weekday and hour of an instant in a time zone (daylight saving included). */
interface DayBucket {
  day: Date
  weekday: number
  photos: number
  clips: number
}

const localReader = (timeZone: string): ((at: number) => LocalHour) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
  })
  return (at) => {
    const read: Record<string, string> = {}
    for (const part of parts.formatToParts(new Date(at))) read[part.type] = part.value
    return {
      day: `${read['year']}-${read['month']}-${read['day']}`,
      weekday: Number(WEEKDAYS[String(read['weekday'])]),
      hour: Number(read['hour']),
    }
  }
}

/**
 * The daily series and the weekday-by-hour heat map, from media counted by **UTC** hour.
 *
 * The box counts in UTC; the operator reads in the instance's own time zone, so the day and the
 * hour are worked out here, hour by hour, which keeps a daylight-saving change right (the repeated
 * hour adds to one cell, the skipped one has none). A time zone with a half-hour offset places the
 * whole UTC hour in the local hour it starts in: a figure per hour is the finest the box keeps.
 * The series goes back to the window's start, to the first media for all time, and never past
 * {@link DAILY_MAX_DAYS} days; the heat map averages over the same days.
 */
export const localSeries = (
  hourly: readonly HourCount[],
  window: StatsWindow,
  timeZone: string,
): { readonly daily: readonly DayCount[]; readonly heatmap: readonly HeatCell[] } => {
  const first = hourly[0]
  const capped = floorToHour(window.until) - DAILY_MAX_DAYS * MS_PER_DAY
  const wanted =
    window.since !== null
      ? floorToHour(window.since)
      : first !== undefined
        ? floorToHour(first.hour)
        : null
  const end = floorToHour(window.until)
  const empty = (): readonly HeatCell[] =>
    Array.from({ length: 7 * 24 }, (_, index) => ({
      weekday: Math.floor(index / 24),
      hour: index % 24,
      average100: 0,
    }))
  if (wanted === null) return { daily: [], heatmap: empty() }
  const start = Math.max(wanted, capped)

  const localOf = localReader(timeZone)
  const days = new Map<string, DayBucket>()
  const hours = new Map<number, { local: LocalHour; bucket: DayBucket }>()
  for (let at = start; at <= end; at += MS_PER_HOUR) {
    const local = localOf(at)
    const bucket = days.get(local.day) ?? {
      day: new Date(at),
      weekday: local.weekday,
      photos: 0,
      clips: 0,
    }
    days.set(local.day, bucket)
    hours.set(at, { local, bucket })
  }

  const heat = new Map<number, number>()
  for (const entry of hourly) {
    const found = hours.get(floorToHour(entry.hour))
    if (found === undefined) continue
    const { local, bucket: day } = found
    day.photos += entry.photos
    day.clips += entry.clips
    const cell = local.weekday * 24 + local.hour
    heat.set(cell, (heat.get(cell) ?? 0) + entry.photos + entry.clips)
  }

  const occurrences = new Array<number>(7).fill(0)
  for (const day of days.values()) occurrences[day.weekday] = Number(occurrences[day.weekday]) + 1

  const heatmap = empty().map((cell) => {
    const seen = Number(occurrences[cell.weekday])
    const total = heat.get(cell.weekday * 24 + cell.hour) ?? 0
    return { ...cell, average100: seen === 0 ? 0 : Math.round((total * 100) / seen) }
  })
  return {
    daily: [...days.values()].map(({ day, photos, clips }) => ({ day, photos, clips })),
    heatmap,
  }
}

const totalBytes = (totals: MediaTotals): number => totals.photoBytes + totals.clipBytes

export interface BuildSiteStatsInput {
  readonly raw: SiteStatsRaw
  readonly period: StatsPeriod
  readonly window: StatsWindow
  readonly timeZone: string
  readonly finishedMinPhotos: number
}

/** The page's figures, from the reader's raw aggregates. */
export const buildSiteStats = ({
  raw,
  period,
  window,
  timeZone,
  finishedMinPhotos,
}: BuildSiteStatsInput): SiteStats => {
  const { totals, previous } = raw
  const held = raw.events.filter((event) => event.guestPhotos >= finishedMinPhotos)
  const { daily, heatmap } = localSeries(raw.hourly, window, timeZone)
  const { ratings, ratingSum, ...accounts } = raw.accounts

  return {
    period,
    since: window.since,
    asOf: window.until,
    finishedMinPhotos,
    activity: {
      photos: totals.photos,
      clips: totals.clips,
      clipSeconds: Math.round(totals.clipMs / 1000),
      guestsArrived: totals.guestsArrived,
      guestsChannel: totals.guestsChannel,
      senders: totals.senders,
      reactions: totals.reactions,
      eventsHeld: totals.eventsHeld,
      medianPhotosPerEvent: median(held.map((event) => event.guestPhotos)),
      bytesReceived: totalBytes(totals),
      averagePhotoBytes: totals.photos === 0 ? null : Math.round(totals.photoBytes / totals.photos),
      averageClipBytes: totals.clips === 0 ? null : Math.round(totals.clipBytes / totals.clips),
      highlighted: totals.highlighted,
      changes:
        previous === null
          ? null
          : {
              photos: changeOf(totals.photos, previous.photos),
              clips: changeOf(totals.clips, previous.clips),
              guestsArrived: changeOf(totals.guestsArrived, previous.guestsArrived),
              senders: changeOf(totals.senders, previous.senders),
              reactions: changeOf(totals.reactions, previous.reactions),
              eventsHeld: changeOf(totals.eventsHeld, previous.eventsHeld),
              bytesReceived: changeOf(totalBytes(totals), totalBytes(previous)),
            },
    },
    daily,
    heatmap,
    load: {
      peakPerMinute: raw.peak.perMinute,
      peakAt: raw.peak.at,
      busy: raw.refusals.busy,
      tooLarge: raw.refusals.tooLarge,
      quotaReached: raw.refusals.quotaReached,
    },
    origin: raw.origin,
    fate: raw.fate,
    moderation: raw.moderation,
    sizes: {
      photos: histogram(
        raw.events.map((event) => event.guestPhotos),
        PHOTO_SIZE_BUCKETS,
        PHOTO_BUCKET_FLOORS,
      ),
      guests: histogram(
        raw.events.map((event) => event.guests),
        GUEST_SIZE_BUCKETS,
        GUEST_BUCKET_FLOORS,
      ),
      smallEvenings: {
        events: raw.events.filter((event) => event.bytes < SMALL_EVENING_BYTES).length,
        of: raw.events.length,
      },
    },
    languages: raw.languages,
    evenings: raw.evenings,
    albums: raw.albums,
    accounts: {
      ...accounts,
      ratings,
      averageRating10: ratings === 0 ? null : Math.round((ratingSum * 10) / ratings),
    },
  }
}

/** Kept in step with the moderation statuses of a photograph: the fate lists all of them, and one more. */
export const FATE_STATUSES = [...PHOTO_STATUSES, 'takenDown'] as const
