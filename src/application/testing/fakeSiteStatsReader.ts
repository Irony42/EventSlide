import type { SiteStatsRaw } from '../../domain/site/instanceStats'
import type { SiteStatsQuery, SiteStatsReader } from '../ports/siteStatsReader'

const zero = { fr: 0, en: 0, de: 0, es: 0, it: 0, nl: 0, pt: 0 }
const totals = {
  photos: 2,
  clips: 0,
  clipMs: 0,
  photoBytes: 10,
  clipBytes: 0,
  senders: 1,
  highlighted: 0,
  guestsArrived: 1,
  guestsChannel: 0,
  reactions: 0,
  eventsHeld: 0,
}
export const EMPTY_SITE_STATS_RAW: SiteStatsRaw = {
  totals,
  previous: totals,
  events: [],
  hourly: [],
  peak: { perMinute: 0, at: null },
  refusals: { busy: 0, tooLarge: 0, quotaReached: 0 },
  origin: { app: 0, channel: 0, host: 0 },
  fate: { published: 0, pending: 0, rejected: 0, hidden: 0, takenDown: 0 },
  moderation: { manual: 0, auto: 0 },
  languages: { hosts: zero, invitations: zero, guests: null, signups: zero },
  evenings: {
    reactionsByKind: { love: 0, laugh: 0, wow: 0, cheers: 0, clap: 0 },
    withMissions: 0,
    withoutMissions: 0,
    missionPhotos: 0,
    guestbookWords: 0,
    guestbookVoices: 0,
    eventsWithWords: 0,
    invitationsOpen: 0,
    rsvpYes: 0,
    rsvpNo: 0,
    households: 0,
    announcements: 0,
    remoteEvents: 0,
  },
  albums: {
    activeShareLinks: 0,
    linkOpens: 0,
    archiveDownloads: 0,
    booksRequested: 0,
    booksReady: 0,
    reelsReady: 0,
    purgeHeld: 0,
  },
  accounts: {
    clients: 0,
    clientsCreated: 0,
    clientsSuspended: 0,
    accounts: 0,
    accountsSeen: 0,
    withSecondFactor: 0,
    events: 0,
    eventsCreated: 0,
    eventsLive: 0,
    ratings: 0,
    ratingSum: 0,
    feedbackNew: 0,
    promisedBytes: 0,
    usedBytes: 0,
    signups: { unconfirmed: 0, pending: 0, approving: 0, approved: 0, refused: 0, expired: 0 },
  },
}

/**
 * A canned `SiteStatsReader`: it answers what it was given and remembers what it was asked.
 *
 * Unlike `FakeSiteOverview` it does **not** recompute anything from a world: the figures come from
 * nine tables and a faithful in-memory copy of that SQL would be a second implementation to keep
 * in step. What the real adapter counts is held by `siteStatsContract` against SQLite; this double
 * is for the use case and the route, which only care what is done with the answer.
 */
export class FakeSiteStatsReader implements SiteStatsReader {
  readonly asked: SiteStatsQuery[] = []

  constructor(private readonly raw: SiteStatsRaw) {}

  async read(query: SiteStatsQuery): Promise<SiteStatsRaw> {
    this.asked.push(query)
    return this.raw
  }
}
