import type { ReactionKind } from './common'
import type { ActivationPeriod } from './site'

/**
 * The three shapes below are type aliases on purpose: the server side of `GET /api/site/stats` is
 * `Wire<SiteStats>` (an alias derived from the domain), and `dtoContract.test.ts` pairs interfaces only.
 */
/** The seven languages the app is written in, as the statistics count them. */
export type StatsLocale = 'fr' | 'en' | 'de' | 'es' | 'it' | 'nl' | 'pt'
export type StatsLocaleCounts = Readonly<Record<StatsLocale, number>>

export type StatsChangeDirection = 'up' | 'down' | 'same'
/** How a figure moved against the period of the same length before. `percent` is `null` from zero. */
export type StatsChangeDto = {
  readonly previous: number
  readonly percent: number | null
  readonly direction: StatsChangeDirection
}

export type StatsSignupStatus =
  'unconfirmed' | 'pending' | 'approving' | 'approved' | 'refused' | 'expired'

export type StatsSizeBucketDto = {
  readonly bucket: string
  readonly events: number
}

/**
 * `GET /api/site/stats` (spec 44, docs/API.md): the instance's figures over a period. Counts, sizes and
 * instants only, in a closed vocabulary: no name, no id, no free text. Instants are ISO text.
 */
export type SiteStatsDto = {
  readonly period: ActivationPeriod
  readonly since: string | null
  readonly asOf: string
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
    readonly changes: {
      readonly photos: StatsChangeDto
      readonly clips: StatsChangeDto
      readonly guestsArrived: StatsChangeDto
      readonly senders: StatsChangeDto
      readonly reactions: StatsChangeDto
      readonly eventsHeld: StatsChangeDto
      readonly bytesReceived: StatsChangeDto
    } | null
  }
  readonly daily: readonly {
    readonly day: string
    readonly photos: number
    readonly clips: number
  }[]
  /** 168 cells; `weekday` 0 is Monday, `hour` is the local hour, `average100` is the average times 100. */
  readonly heatmap: readonly {
    readonly weekday: number
    readonly hour: number
    readonly average100: number
  }[]
  readonly load: {
    readonly peakPerMinute: number
    readonly peakAt: string | null
    readonly busy: number
    readonly tooLarge: number
    readonly quotaReached: number
  }
  readonly origin: { readonly app: number; readonly channel: number; readonly host: number }
  readonly fate: {
    readonly published: number
    readonly pending: number
    readonly rejected: number
    readonly hidden: number
    readonly takenDown: number
  }
  readonly moderation: { readonly manual: number; readonly auto: number }
  readonly sizes: {
    readonly photos: readonly StatsSizeBucketDto[]
    readonly guests: readonly StatsSizeBucketDto[]
    readonly smallEvenings: { readonly events: number; readonly of: number }
  }
  readonly languages: {
    readonly hosts: StatsLocaleCounts
    readonly invitations: StatsLocaleCounts
    /** `null` while no arrival has ever been counted (the counter dates from 3.26). */
    readonly guests: StatsLocaleCounts | null
    readonly signups: StatsLocaleCounts
  }
  readonly evenings: {
    readonly reactionsByKind: Readonly<Record<ReactionKind, number>>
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
    /** The hosts' mean rating times ten; `null` with no rating. */
    readonly averageRating10: number | null
    readonly feedbackNew: number
    readonly promisedBytes: number
    readonly usedBytes: number
    readonly signups: Readonly<Record<StatsSignupStatus, number>>
  }
}
