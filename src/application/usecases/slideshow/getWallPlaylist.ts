import type { Event } from '../../../domain/events/event'
import type { EventWallSettings } from '../../../domain/events/eventWallSettings'
import type { WallQrPlacement } from '../../../domain/events/wallJoinCard'
import type { Mission } from '../../../domain/missions/mission'
import { isAchieved, type MissionProgress } from '../../../domain/missions/missionProgress'
import type { Photo } from '../../../domain/photos/photo'
import { isRevealed, visibleStatuses } from '../../../domain/events/eventRevealSettings'
import type { PhotoStatus } from '../../../domain/photos/photoStatus'
import { firstStillsOfGuests } from '../../../domain/slideshow/firstPhotos'
import { kenBurnsDurationMs } from '../../../domain/slideshow/kenBurns'
import { buildPlaylist, type Playlist } from '../../../domain/slideshow/playlist'
import { SlideInterval } from '../../../domain/slideshow/slideInterval'
import {
  wallLayoutSpec,
  type WallLayout,
  type WallLayoutSpec,
} from '../../../domain/slideshow/wallLayout'
import {
  GUESTBOOK_WALL_EVERY_NTH,
  GUESTBOOK_WALL_MAX_MESSAGES,
  messageDisplayMs,
} from '../../../domain/guestbook/guestbookWall'
import { wallNeedsSouvenirCount } from '../../../domain/events/eventWallSettings'
import { DomainError } from '../../../domain/shared/errors'
import type { PhotoId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Slug } from '../../../domain/shared/slug'
import { mixedWallLayout } from '../../../domain/slideshow/wallPhase'
import type { Announcement } from '../../../domain/announcements/announcement'
import {
  nextReadAtMs,
  visibleAnnouncements,
  WALL_LOOKBACK_MS,
  WALL_READ_LIMIT,
} from '../../../domain/announcements/announcementSchedule'
import type { AnnouncementRepository } from '../../ports/announcementRepository'
import type { ChallengeRepository } from '../../ports/challengeRepository'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestbookRepository } from '../../ports/guestbookRepository'
import type { GuestRepository } from '../../ports/guestRepository'
import type { MissionRepository } from '../../ports/missionRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { WallRemoteRepository } from '../../ports/wallRemoteRepository'
import {
  EMPTY_WALL_REMOTE,
  momentShownFor,
  wallRemoteAt,
  type WallRemoteView,
} from '../../../domain/slideshow/wallRemote'
import type { PhotoPage, PhotoRepository } from '../../ports/photoRepository'
import { authorNamesOf } from '../guests/authorNamesOf'
import { readChallenge, type ChallengeReading } from '../challenges/readChallenge'

/**
 * What the projector shows. Public: there is no principal at a projector, and asking
 * one to sign in is asking the host to type a password on a machine in a corner of a
 * reception at 22:00.
 *
 * The read path is structurally incapable of returning a photo that has had no
 * decision. The statuses it reads are `visibleStatuses(reveal, now)`, asked of the domain and
 * never taken from a caller, so no caller — present or future, honest or not — can widen the
 * wall's query. That is the product's core promise: nothing appears in front of two hundred
 * people without a host saying so, and in 1.0 it was a `WHERE status = 'accepted'` string
 * repeated per handler.
 *
 * **And before the reveal of a disposable-camera evening (spec 23) that list is empty**: the
 * wall serves no photograph, no identifier and no count of what was taken — only how many are
 * ready (`readyCount`), an aggregate with no author, to be waited on.
 */

/**
 * How many photos stay in rotation by default. An eight-hour reception sends thousands;
 * the tail of an uncapped list would not come round again before the lights go up, and
 * the projector re-reads the whole list on every change.
 */
export const DEFAULT_WALL_WINDOW_SIZE = 200

/**
 * The ceiling on the read itself, independent of the window a caller asks for. It is a
 * public endpoint, so the query it can provoke has to be bounded here rather than by
 * whatever the client typed.
 */
const MAX_CANDIDATES = 500

/** A book holds 500 messages at most (the event ceiling), so this reads it whole. */
const MAX_BOOK_ROWS = 500

/** Letterboxed on black, one photo at a time: nobody's head is cropped by default. */
const DEFAULT_LAYOUT: WallLayout = 'spotlight'

/**
 * A live wall puts the newest photo first, so a guest looks up within a slide or two of
 * uploading. The chronological replay is an end-of-evening mode, not this read.
 */
const FRESH_FIRST = true

export interface GetWallPlaylistInput {
  readonly slug: Slug
  /**
   * Who reads: `guests` (the default: a phone's feed, **which never sees the rehearsal**, and for which a draft
   * is not served at all) or `room` (a projector, which asks for it by name: it shows the rehearsal's
   * photograph, and in a draft with a rehearsal open its preparation mode). The safe answer is the default,
   * so a reader that forgets to say who it is can never leak the rehearsal's photograph. Spec 38.
   */
  readonly audience?: 'room' | 'guests'
  /**
   * The projector's own settings. `null` on each takes the event's choice (spec 13), and the
   * default where the event made none.
   */
  readonly layout: WallLayout | null
  readonly slideIntervalMs: number | null
  readonly windowSize: number | null
}

export interface GetWallPlaylistDeps {
  readonly events: EventRepository
  readonly photos: PhotoRepository
  readonly guests: GuestRepository
  readonly missions: MissionRepository
  readonly guestbook: GuestbookRepository
  /** The timed challenge the wall counts down (spec 10). */
  readonly challenges: ChallengeRepository
  /** The scheduled announcements the wall shows (spec 21). */
  readonly announcements: AnnouncementRepository
  /** What the remote control holds of the wall (spec 40): a pause, a featured photograph, the QR card. */
  readonly wallRemote: WallRemoteRepository
  /** The one clock the countdown is anchored on: `serverNowMs` and the challenge state come from it. */
  readonly clock: Clock
  /**
   * The wall serving the rehearsal's photograph is a dated fact (spec 38): it ticks the checklist's
   * line. Absent in a composition with no checklist.
   */
  readonly preparation?: Pick<PreparationRepository, 'markTestWallServed' | 'findTestSession'>
}

/**
 * One prompt as the room sees it (roadmap §2.1).
 *
 * `achieved` is computed here rather than left to the presenter because it is a domain
 * rule, and it is the same rule for both scopes — see `isAchieved`. What differs between
 * a per-guest prompt and a once-for-the-evening one is what the wall *draws*: a tick for
 * the second, a count of guests for the first, which is `progress.completedByGuests` and
 * is why that number is on the wire at all.
 *
 * There is deliberately nothing here about *when* a mission was answered, and therefore
 * nothing a wall could use to celebrate a completion for a few seconds and then stop.
 * That was considered and declined: on an evening with two hundred guests a burst per
 * completion is between one and several hundred bursts on the one surface §11.3 gives a
 * measured frame budget, and §11.2's finding was that motion carries meaning only where
 * it is rare. The room sees the standing list instead — legible at any moment from ten
 * metres, rather than only to whoever happened to be looking three seconds ago.
 */
export interface WallMissionStanding {
  readonly mission: Mission
  readonly progress: MissionProgress
  readonly achieved: boolean
}

/** One guestbook message as the wall shows it: no guest id, only the name the guest gave. */
export interface WallGuestbookMessage {
  readonly id: string
  readonly text: string
  /** `null` for a guest who gave no name or whose row is gone: the client words that. */
  readonly authorName: string | null
  readonly displayMs: number
}

/** What the wall carries of the guestbook; absent when the room is not to show it. */
export interface WallGuestbook {
  readonly everyNth: number
  readonly messages: readonly WallGuestbookMessage[]
}

/** What the wall carries of the announcements: the rows it may read, and the next read. */
export interface WallAnnouncements {
  readonly items: readonly Announcement[]
  /** An instant on the server's clock; at most fifteen minutes from `serverNowMs`. */
  readonly nextReadAtMs: number
}

export interface WallPlaylistView {
  readonly event: Event
  /**
   * The wall of a draft, in preparation mode (spec 38): a banner, no real photograph (a draft takes
   * none), the rehearsal's alone, and none of the evening's other content.
   */
  readonly preparation: boolean
  readonly playlist: Playlist
  /** The published photos behind `playlist.items`, so the caller needs no second read. */
  readonly photos: readonly Photo[]
  /**
   * Who to credit, by photo id — the guest's own display name, resolved here so that no
   * controller has to read a repository to present a slide.
   *
   * A photo is **absent** when there is nobody to name: its sender stayed anonymous, the
   * host uploaded it from the venue's own camera, or the guest row is gone. The wall then
   * shows no credit rather than a fallback, because the fallback ("Invité") is French UI
   * copy and belongs in `web/src/lib/i18n/` — the same decision `Guest.label()` already
   * makes, and the reason this map holds no nulls.
   *
   * Names are resolved for the playlist window only. Reading the whole candidate list
   * would credit slides the room will never see.
   */
  readonly authorNames: ReadonlyMap<PhotoId, string>
  /**
   * The photos of the playlist that are the first photograph their named sender has on the
   * wall ("Première photo de Julie"). See `firstStillsOfGuests` for what "first" means.
   *
   * **Empty when the candidate read was cut short.** The read is capped at
   * {@link MAX_CANDIDATES}, newest first, so on a very big evening a guest's earlier photos
   * may simply not be in it, and their oldest photo *in the list* would be called their first
   * on no evidence. Saying nothing is the only answer that is never false.
   */
  readonly firstFromGuest: ReadonlySet<PhotoId>
  readonly slideIntervalMs: number
  /**
   * Derived from the interval, never configured beside it. 1.0 shipped a 20s zoom
   * against a 10s slide and every image visibly snapped back to its start scale.
   */
  readonly kenBurnsDurationMs: number
  readonly layout: WallLayout
  /** Whether the host chose a layout for the event (spec 13); `layout` is the default otherwise. */
  readonly layoutChosen: boolean
  /** The invitation card's settings, as the host chose them (spec 14). */
  readonly joinCard: {
    readonly visible: boolean
    readonly scale: number
    readonly placement: WallQrPlacement
    /** The QR alone, without the words beside it. */
    readonly qrOnly: boolean
  }
  readonly layoutSpec: WallLayoutSpec
  /** The mixed wall's schedule; `null` when the host has not turned it on. */
  readonly mixed: {
    readonly wallMs: number
    readonly slideshowMs: number
    readonly layout: WallLayout
    readonly anchorMs: number
  } | null
  /**
   * The host's prompts and how the room is answering them. Empty for the overwhelming
   * majority of events, which set none — and an empty list is what stops the wall
   * drawing a panel at all.
   */
  readonly missions: readonly WallMissionStanding[]
  /**
   * How many photographs and clips are visible on the wall (status `published`, operator take-downs
   * left out; guestbook messages and clips still being transcoded are not souvenirs). The server's
   * total, never the window's length: the window is capped at 200. `null` when no wall switch needs
   * it, so that the query is not paid for (spec 11).
   */
  readonly souvenirCount: number | null
  /**
   * How many published photographs are waiting for the reveal (spec 23): the `published` count
   * the souvenir counter already reads, with no author and no name. `null` once the evening is
   * revealed (or when the mode is off): there is nothing to wait for and the query is not paid
   * for. Never the souvenir count, so the counter and the new-photo signal stay silent before.
   */
  readonly readyCount: number | null
  /** The two host switches of spec 11, so the wall needs no second read of the settings. */
  readonly souvenirCounter: boolean
  readonly newPhotoSignal: boolean
  /** `null` unless the guestbook is open and its messages are for the wall, or there is none yet. */
  readonly guestbook: WallGuestbook | null
  /** The running challenge, or the one that just ended (twenty seconds), or `null` (spec 10). */
  readonly challenge: ChallengeReading | null
  /**
   * The announcements whose text the wall may be given now, and when to read again (spec 21).
   * `null` when the event is not `live` or has none left to come: a wall that does not use the
   * feature is exactly the wall it was. Before an announcement's window opens, **nothing** of it
   * is here, not even an identifier.
   */
  readonly announcements: WallAnnouncements | null
  /**
   * What the remote control says of this wall at this read (spec 40): paused or not, the featured
   * photograph and when it ends, and until when the QR card is hidden. **Empty unless the event is
   * `live`** (a closed wall ignores it), and `featured` is kept **only if the photograph is in the
   * playlist this very read returns**: the same filter as the wall's own (status, the reveal at this
   * instant, no rehearsal photograph), so a reveal moved back or a photograph that left by another path
   * puts it out with no further rule.
   */
  readonly remote: WallRemoteView
  /**
   * The server's clock at this read, in milliseconds: what a client anchors its countdown on, so
   * two projectors with different clocks show the same time. The same field spec 09 puts on the
   * wall's response.
   */
  readonly serverNowMs: number
}

export type GetWallPlaylist = (
  input: GetWallPlaylistInput,
) => Promise<Result<WallPlaylistView, DomainError>>

/**
 * The credit under each slide, resolved in **one** repository read.
 *
 * A playlist is many photos by few guests, so the shape that matters is batch-then-join:
 * collect the distinct senders of the photos actually on the wall, ask once, and map the
 * answer back onto photo ids. A `findById` inside the loop would be an N+1 on the one
 * surface that has to stay smooth for eight hours — and it is the wall, so the read is
 * scoped by `eventId` before anything else.
 *
 * Host-uploaded photos never enter the lookup: there is no guest behind them, and the
 * venue's own camera roll is not attributed to anyone on the screen.
 */
const resolveAuthorNames = async (
  guests: GuestRepository,
  eventId: Event['id'],
  onWall: readonly Photo[],
): Promise<ReadonlyMap<PhotoId, string>> => {
  const names = await authorNamesOf(guests, eventId, onWall)

  const byPhoto = new Map<PhotoId, string>()
  for (const photo of onWall) {
    if (photo.author.kind !== 'guest') continue
    const name = names.get(photo.author.guestId)
    // Absent means "nobody to name" — anonymous, unknown, or another event's row. The
    // slide simply carries no credit; see `WallPlaylistView.authorNames`.
    if (name !== undefined) byPhoto.set(photo.id, name)
  }

  return byPhoto
}

/**
 * The published messages the room may show: only when the host switched the guestbook on **and**
 * its messages for the wall (a closed book is not read out loud), the newest 100, oldest
 * first among them. `published` is the only status the wall ever reads; the repository leaves
 * out what the operator took down.
 */
const readGuestbook = async (
  guestbook: GuestbookRepository,
  guests: GuestRepository,
  event: Event,
): Promise<WallGuestbook | null> => {
  if (!event.settings.allowGuestbook || !event.settings.guestbookOnWall) return null

  const published = await guestbook.listWrittenByStatuses(event.id, ['published'], MAX_BOOK_ROWS)
  if (published.length === 0) return null

  const shown = published.slice(-GUESTBOOK_WALL_MAX_MESSAGES)
  const names = await guests.findNamesByIds(event.id, [
    ...new Set(shown.map((entry) => entry.guestId)),
  ])

  return {
    everyNth: GUESTBOOK_WALL_EVERY_NTH,
    messages: shown.map((entry) => ({
      id: entry.id,
      text: entry.text.value,
      authorName: names.get(entry.guestId) ?? null,
      displayMs: messageDisplayMs(entry.text.length),
    })),
  }
}

/**
 * The announcements of a `live` event, bounded in the repository by a window around now and a
 * row count, then narrowed by the domain to what a stranger may read at `nowMs` (rule 6). A `closed`
 * wall is a keepsake: it shows none, and a draft is not served at all.
 */
const readAnnouncements = async (
  announcements: AnnouncementRepository,
  event: Event,
  now: Date,
): Promise<WallAnnouncements | null> => {
  if (!event.showsAnnouncements()) return null

  const rows = await announcements.listAround(
    event.id,
    new Date(now.getTime() - WALL_LOOKBACK_MS),
    WALL_READ_LIMIT,
  )
  const nextRead = nextReadAtMs(rows, now.getTime())
  if (nextRead === null) return null

  return { items: visibleAnnouncements(rows, now.getTime()), nextReadAtMs: nextRead }
}

/**
 * The remote control's state for one read (spec 40). Nothing for an event that is not `live` and for the
 * rehearsal's wall; otherwise the state at `now`, with the featured photograph dropped unless it is in the
 * playlist this read returns, and the host's moment only while moments are on and it is the ambiance's own.
 */
const readRemote = async (
  wallRemote: WallRemoteRepository,
  event: Event,
  rehearsalWall: boolean,
  inPlaylist: ReadonlySet<PhotoId>,
  now: Date,
): Promise<WallRemoteView> => {
  const state =
    event.allowsWallRemote() && !rehearsalWall ? await wallRemote.find(event.id) : EMPTY_WALL_REMOTE
  const view = wallRemoteAt(state, now.getTime())
  const moment = momentShownFor(
    view.moment,
    event.settings.theme.ambiance,
    event.settings.wall.momentEnabled,
  )
  return view.featured !== null && !inPlaylist.has(view.featured.photoId)
    ? { ...view, featured: null, moment }
    : { ...view, moment }
}

/**
 * The mixed wall's schedule as the wall reads it. `null` when it is off; an enabled wall whose
 * anchor was never written (hand-edited settings) is read as off too: there is no phase to
 * derive, and the wall is exactly the one it was.
 */
const mixedScheduleOf = (
  wall: EventWallSettings,
  eventLayout: WallLayout | null,
): WallPlaylistView['mixed'] =>
  !wall.mixedEnabled || wall.mixedAnchorMs === null
    ? null
    : {
        wallMs: wall.mixedWallSeconds * 1000,
        slideshowMs: wall.mixedSlideshowSeconds * 1000,
        layout: mixedWallLayout(eventLayout),
        anchorMs: wall.mixedAnchorMs,
      }

/**
 * The photos on the wall and the playlist built from them, with the interval it runs at — or
 * the first reason the request cannot be answered. The read is bounded by {@link MAX_CANDIDATES}
 * and by nothing a caller typed.
 *
 * Last of the refusals, and before any credit is looked up: a refused interval or an impossible
 * window must not have cost a second query first.
 */
const readPlaylist = async (
  photos: PhotoRepository,
  event: Event,
  statuses: readonly PhotoStatus[],
  windowSize: number | null,
  slideIntervalMs: number | null,
  tests: 'exclude' | 'include' | 'only',
): Promise<
  Result<{ page: PhotoPage; playlist: Playlist; interval: SlideInterval }, DomainError>
> => {
  // **The rehearsal's photograph bypasses the reveal gate, and it alone** (spec 38 and 23): a disposable-camera
  // evening before its reveal shows no real photograph, yet its host must still see the rehearsal's. A
  // published rehearsal photograph is read with its own status list; every other photograph keeps the gate.
  const none: PhotoPage = { items: [], nextCursor: null }
  const realPage: PhotoPage =
    statuses.length === 0 || tests === 'only'
      ? none
      : await photos.list(event.id, { statuses, limit: MAX_CANDIDATES, tests: 'exclude' })
  const rehearsalPage: PhotoPage =
    tests === 'exclude'
      ? none
      : await photos.list(event.id, {
          statuses: ['published'],
          limit: MAX_CANDIDATES,
          tests: 'only',
        })
  const page: PhotoPage = {
    items: [...realPage.items, ...rehearsalPage.items],
    nextCursor: realPage.nextCursor,
  }
  const candidates = page.items.map((photo) => ({ id: photo.id, createdAt: photo.createdAt }))

  const playlist = buildPlaylist(candidates, {
    windowSize: windowSize ?? DEFAULT_WALL_WINDOW_SIZE,
    freshFirst: FRESH_FIRST,
  })
  if (!playlist.ok) return playlist

  const wantedMs = slideIntervalMs ?? event.settings.wall.slideIntervalMs
  const interval = wantedMs === null ? ok(SlideInterval.default()) : SlideInterval.create(wantedMs)
  if (!interval.ok) return interval

  return ok({ page, playlist: playlist.value, interval: interval.value })
}

/**
 * A moment for the guest and a cue for their table, so only for a sender the room can name — an
 * anonymous photograph gets no line — and only on a complete read (see
 * {@link WallPlaylistView.firstFromGuest}).
 */
const firstFromGuestOf = (
  page: PhotoPage,
  authorNames: ReadonlyMap<PhotoId, string>,
): ReadonlySet<PhotoId> =>
  page.nextCursor !== null
    ? new Set<PhotoId>()
    : new Set(
        [
          ...firstStillsOfGuests(
            page.items.map((photo) => ({
              id: photo.id,
              guestId: photo.author.kind === 'guest' ? photo.author.guestId : null,
              createdAt: photo.createdAt,
              kind: photo.facet.kind,
            })),
          ),
        ].filter((id) => authorNames.has(id)),
      )

const joinCardOf = (wall: EventWallSettings): WallPlaylistView['joinCard'] => ({
  visible: wall.qrVisible,
  scale: wall.qrScale,
  placement: wall.qrPlacement,
  qrOnly: wall.qrOnly,
})

export const makeGetWallPlaylist =
  ({
    events,
    photos,
    guests,
    missions,
    guestbook,
    challenges,
    announcements,
    wallRemote,
    clock,
    preparation,
  }: GetWallPlaylistDeps): GetWallPlaylist =>
  async ({ slug, layout, slideIntervalMs, windowSize, audience = 'guests' }) => {
    const event = await events.findBySlug(slug)
    // An event that does not serve its wall is answered exactly as one that does not
    // exist: a distinguishable "not open yet" would let anyone enumerate which slugs
    // are real. A `closed` event still serves — the projector is usually still on while
    // people say goodbye.
    // A suspended client's wall is the same answer as an event that does not exist (G2-14).
    // `servesPublicWall` is the one definition the middleware and the stream's beat ask as well.
    // A draft is served to the room in preparation mode (spec 38), never to a guest's feed.
    // Taken once and first: the reveal, the challenge's state and `serverNowMs` cannot disagree.
    const now = clock.now()
    // Only while a rehearsal is open: a draft's wall is otherwise the same 404 as an event that does not exist,
    // so the slug of a draft cannot be told from an unknown one.
    const session =
      audience === 'room' && event !== null && event.servesWallPreparation()
        ? await preparation?.findTestSession(event.id)
        : null
    const rehearsalWall = session != null && session.expiresAt.getTime() > now.getTime()
    if (event === null || !(event.servesPublicWall() || rehearsalWall)) {
      return err(DomainError.notFound('event.notFound'))
    }
    const revealed = isRevealed(event.settings.reveal, now)

    const read = await readPlaylist(
      photos,
      event,
      visibleStatuses(event.settings.reveal, now),
      windowSize,
      slideIntervalMs,
      // The room shows the rehearsal's photograph (the closed list's reader (a)); a draft shows it alone,
      // and a guest's feed never does.
      audience === 'guests' ? 'exclude' : rehearsalWall ? 'only' : 'include',
    )
    if (!read.ok) return read
    const { page, playlist, interval } = read.value

    const eventLayout = event.settings.wall.layout
    const chosenLayout = layout ?? eventLayout ?? DEFAULT_LAYOUT

    // Last, and only once the request is known to be answerable: a refused interval or
    // an impossible window must not have cost a second query first.
    const inPlaylist = new Set<PhotoId>(playlist.items)
    const authorNames = await resolveAuthorNames(
      guests,
      event.id,
      page.items.filter((photo) => inPlaylist.has(photo.id)),
    )

    const firstFromGuest = firstFromGuestOf(page, authorNames)

    // Beside the credits and for the same reason: only once the request is known to be
    // answerable. The whole list, with its counts, in one read — the wall re-reads this
    // response on every signal for eight hours, so a query per prompt would be a query
    // per prompt per guest who joins.
    // A draft shows nothing of the evening but the banner and the rehearsal's photograph.
    const standings = rehearsalWall ? [] : await missions.listWithProgress(event.id)

    const book = rehearsalWall ? null : await readGuestbook(guestbook, guests, event)

    // One indexed read of the last challenge; the count of answers only inside the short window
    // after it ends.
    const challenge = rehearsalWall ? null : await readChallenge(challenges, event.id, now)
    const announcement = rehearsalWall ? null : await readAnnouncements(announcements, event, now)
    // The same definition as the moderation counters and the album: published, not taken down.
    const wallSettings = event.settings.wall
    // Before the reveal there is no souvenir to count: the total would tell the room how much was
    // taken, and the counter and the new-photo signal (spec 11, 12) must stay silent. `null` is
    // "no switch needs it", which is exactly how they already read it.
    const needsSouvenirs = !rehearsalWall && revealed && wallNeedsSouvenirCount(wallSettings)
    const waiting = !rehearsalWall && !revealed
    const published =
      needsSouvenirs || waiting ? (await photos.countsByStatus(event.id)).published : null
    const souvenirCount = needsSouvenirs ? published : null
    const readyCount = waiting ? published : null

    // The remote control rules a `live` wall only; the featured photograph must be one the wall is about
    // to show in this very answer (spec 40, 2.3).
    const remote = await readRemote(wallRemote, event, rehearsalWall, inPlaylist, now)

    // The wall served the rehearsal's photograph: the checklist's line, and "you see it on the wall". A guest's
    // feed is never handed one (its page excludes the rehearsal), so only a room can ever be here.
    const shown = page.items.find((photo) => photo.isTest && inPlaylist.has(photo.id))
    if (shown !== undefined) await preparation?.markTestWallServed(event.id, now, shown.createdAt)

    return ok({
      event,
      preparation: rehearsalWall,
      playlist,
      photos: page.items,
      authorNames,
      firstFromGuest,
      slideIntervalMs: interval.ms,
      kenBurnsDurationMs: kenBurnsDurationMs(interval),
      layout: chosenLayout,
      layoutChosen: eventLayout !== null,
      joinCard: joinCardOf(event.settings.wall),
      layoutSpec: wallLayoutSpec(chosenLayout),
      mixed: mixedScheduleOf(event.settings.wall, eventLayout),
      missions: standings.map((row) => ({ ...row, achieved: isAchieved(row.progress) })),
      guestbook: book,
      challenge,
      announcements: announcement,
      remote,
      serverNowMs: now.getTime(),
      souvenirCount,
      readyCount,
      souvenirCounter: wallSettings.souvenirCounter,
      newPhotoSignal: wallSettings.newPhotoSignal,
    })
  }
