import { useCallback, useEffect, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import { ApiError, asError, isAbortError } from '../../../lib/http'
import type { WallResponse } from '../../../lib/api/dto'
import { serverNowFrom, serverOffsetMs } from '../../../lib/serverClock'
import { useReadScheduler } from '../../../lib/realtime/useReadScheduler'
import { useEventStream, type StreamSignal } from '../../../lib/realtime/useEventStream'

export interface WallPlaylistState {
  /** `null` only until the first answer arrives. */
  readonly wall: WallResponse | null
  readonly loading: boolean
  readonly error: Error | null
  /**
   * The server answered that the event is not served to the room: not open, archived, or its
   * client suspended. There is no playlist then, whatever the page held before, and the
   * network is fine.
   */
  readonly notServed: boolean
  /**
   * The stream is not delivering, and the server has not said why. The photos already loaded
   * keep playing. Never true while `notServed` is: the venue's network is not the problem
   * then, and a notice that says it is sends a host to look at the wrong thing.
   */
  readonly offline: boolean
  /**
   * The last read of the playlist failed, for a reason that is not the server saying the event
   * is gone. Alone it means little; with `offline` it is the proof that the network really is
   * down. A stream that is refused for good (a proxy that buffers event streams, a per-client
   * cap) leaves `offline` true all night while the thirty-second read keeps working, and the
   * room must not be told its photos are waiting for the network then.
   */
  readonly readFailing: boolean
  /**
   * How many `reaction.added` signals have arrived on this connection. A counter
   * rather than a list because the frame is an invalidation signal and carries no
   * reaction — the wall knows that something was felt, not by whom.
   */
  readonly reactionPulse: number
  /**
   * The gap between this machine's clock and the server's, measured at the last read (spec 10):
   * what a countdown adds to its own clock so two projectors in one room agree.
   */
  readonly serverOffsetMs: number
  readonly refresh: () => void
}

/** While the mixed wall is on, the wall is read again at least this often, to recalibrate the clock. */
export const CLOCK_RECALIBRATE_MS = 10 * 60 * 1000

interface Fetched {
  readonly wall: WallResponse | null
  readonly loading: boolean
  readonly error: Error | null
}

const INITIAL: Fetched = { wall: null, loading: true, error: null }

/**
 * How long the wall waits before asking again after a failed read.
 *
 * Nobody is going to press anything: the projector is in a corner and the host is at
 * the reception. A wall that fails its first read while the server is restarting has to
 * come back by itself, and ten seconds is short enough that the room barely sees it and
 * long enough not to hammer a server that is the thing which is down.
 */
const RETRY_DELAY_MS = 10_000

/**
 * How long a wall the server says it does not serve waits before asking again (UX pass 07/12, G7).
 *
 * That answer is final for a mistyped address or an archive, and only a draft that opens later makes it
 * temporary, so the wall keeps asking, but slowly: every ten seconds filled the console with 404s for a
 * screen that is never going to light up. Half a minute is still prompt for a draft that opens.
 */
export const NOT_SERVED_RETRY_MS = 30_000

/**
 * The code the server answers the wall with when the event is not served to the room
 * (`resolvePublicEvent`): an unknown slug, a draft, an archived event, a suspended client. It is
 * one answer on purpose, so nobody outside learns which of them it was (docs/API.md, "What a
 * suspended client is told").
 */
const NOT_SERVED_CODE = 'event.notFound'

/**
 * How often a wall whose stream is down reads the playlist anyway.
 *
 * The safety net under the stream's own report of a loss. That report is one shot per outage,
 * and there are ways to be down without making it: a stream refused for good (the per-client cap,
 * a proxy that blocks event streams) never delivered, and one that reconnects into a 404 after the
 * wall was read a moment earlier has no second drop to report. Without this the room would keep an
 * archived album, and never see a new photograph, until somebody reloaded the page. Half a
 * minute: a wall that has lost its stream is already a degraded room, and this is one small read
 * per projector, not one per signal.
 */
const STREAM_DOWN_REFRESH_MS = 30_000

/** The longest a `setTimeout` can wait: a signed 32-bit number of milliseconds. */
const MAX_TIMEOUT_MS = 2_147_483_647

/** The burst window of the wall's reads: signals inside it are one read (see `readScheduler`). */
export const WALL_READ_DEBOUNCE_MS = 250

/**
 * Whether a failed read is the server saying the event is no longer served — and nothing else.
 *
 * The code decides, not the status. A reverse proxy in the middle of a deploy also answers 404,
 * with a page the transport turns into `unknown`, and blanking a live party's projector for that
 * would be the opposite mistake to the one this exists for: no answer, a refusal that is not
 * about the event, and a transport failure all leave the room its photos.
 */
const isNotServed = (cause: Error | null): boolean =>
  cause instanceof ApiError && cause.code === NOT_SERVED_CODE

/**
 * The keys of a wall response that {@link sameSettings} deliberately does not compare: the
 * playlist, whose changes `revision` decides.
 *
 * Exported for the test that enumerates the response rather than trusting this list.
 *
 * Hand-written comparisons are complete today and silently incomplete the day another
 * field is added — which is exactly the defect `sameSettings` exists to prevent, reappearing
 * one field later. `useWallPlaylist.settings.test.ts` walks `WallResponse` and fails naming
 * any key that is neither compared here nor deliberately exempted.
 *
 * **It walks the theme's own keys as well, and that is roadmap 11.5's correction rather
 * than a tidy-up.** The enumeration only ever saw the response's top level, and the theme
 * arrives as one object there — so `material` was added to the wire, compared nowhere, and
 * the guard written to catch exactly this stayed green. The symptom would have been a host
 * changing only the material while a projector was already running and the wall keeping the
 * stale answer until the next photograph moved `revision`.
 */
export const SETTINGS_EXEMPT: readonly string[] = ['items', 'revision', 'serverNowMs']

/** The mixed wall's schedule, field by field; "off" on both sides is the same. */
const sameMixed = (kept: WallResponse, fresh: WallResponse): boolean => {
  const before = kept.mixed ?? null
  const after = fresh.mixed ?? null
  if (before === null || after === null) return before === after
  return (
    before.wallMs === after.wallMs &&
    before.slideshowMs === after.slideshowMs &&
    before.layout === after.layout &&
    before.anchorMs === after.anchorMs
  )
}

/**
 * The mission panel, compared row by row.
 *
 * It cannot ride on `revision`, which fingerprints `items` and nothing else: a mission
 * becomes answered when a photograph is **published**, and on a wall that is already
 * playing that photograph the playlist does not move at all. The panel would then stay
 * wrong until the next upload — which on a quiet stretch of an evening is the whole
 * stretch.
 *
 * Every field the wall draws is compared, because each of them is a pixel: the prompt is
 * the sentence, `achieved` is the tick, `completedByGuests` is the number beside a
 * per-guest row, and `scope` decides which of the last two is drawn at all.
 */
const sameMissions = (kept: WallResponse, fresh: WallResponse): boolean => {
  const before = kept.missions ?? []
  const after = fresh.missions ?? []
  if (before.length !== after.length) return false

  return before.every((mission, index) => {
    const now = after[index]
    return (
      now !== undefined &&
      mission.id === now.id &&
      mission.prompt === now.prompt &&
      mission.scope === now.scope &&
      mission.achieved === now.achieved &&
      mission.completedByGuests === now.completedByGuests
    )
  })
}

/**
 * The timed challenge, compared field by field (spec 10).
 *
 * A challenge starts, ends or is stopped without moving a photograph, so `revision` never sees
 * it. Every field the wall draws is compared: the prompt is the sentence, `endsAt` is the
 * countdown, `state` is "Défi photo" against "Défi terminé" and `answers` is the number after
 * it. `serverNowMs` is **not** compared: it moves at every read by design, and the offset it
 * gives is kept apart (`useWallPlaylist` returns it), so comparing it would re-render a running
 * projector for nothing at every signal.
 */
const sameChallenge = (kept: WallResponse, fresh: WallResponse): boolean => {
  const before = kept.challenge ?? null
  const after = fresh.challenge ?? null
  if (before === null || after === null) return before === after

  return (
    before.id === after.id &&
    before.prompt === after.prompt &&
    before.startedAt === after.startedAt &&
    before.endsAt === after.endsAt &&
    before.state === after.state &&
    before.answers === after.answers
  )
}

/**
 * The scheduled announcements, compared field by field (spec 21).
 *
 * One appears, moves or is deleted without moving a photograph, so `revision` never sees it. Every
 * field the wall derives from is compared: the text is the sentence, `kind` the layer, `at` and the
 * two durations the clock. `nextReadAtMs` is compared too, **unlike** `serverNowMs`: it is what the
 * read timer below is armed to, so a stale one would leave the wall reading at an old moment. It
 * moves at every read while an announcement is pending, and that is a re-render of the page with
 * the same photographs, not a restart of anything.
 */
const sameAnnouncements = (kept: WallResponse, fresh: WallResponse): boolean => {
  const before = kept.announcements
  const after = fresh.announcements
  if (before === undefined || after === undefined) return before === after
  if (before.nextReadAtMs !== after.nextReadAtMs) return false
  if (before.items.length !== after.items.length) return false

  return before.items.every((item, index) => {
    const now = after.items[index]
    return (
      now !== undefined &&
      item.id === now.id &&
      item.text === now.text &&
      item.kind === now.kind &&
      item.at === now.at &&
      item.durationSeconds === now.durationSeconds &&
      item.countdownSeconds === now.countdownSeconds &&
      // A cut moves the phase to `over` at its instant, and nothing else on the item (spec 40).
      (item.endedAt ?? null) === (now.endedAt ?? null)
    )
  })
}

/**
 * What the wall remote control says (spec 40): the pause, the featured photograph and the hidden card.
 *
 * A host pressing a button moves no photograph, so `revision` never sees it. Each field is a pixel:
 * `paused` holds the slideshow, `featured` is the layer over the layouts and `qrHiddenUntil` is the
 * card. `serverNowMs` is not compared, for the reason the other readers above are not.
 */
const sameRemote = (kept: WallResponse, fresh: WallResponse): boolean => {
  const before = kept.remote ?? null
  const after = fresh.remote ?? null
  if (before === null || after === null) return before === after
  return (
    before.paused === after.paused &&
    before.featured?.photoId === after.featured?.photoId &&
    before.featured?.until === after.featured?.until &&
    before.qrHiddenUntil === after.qrHiddenUntil &&
    // The host's moment (kind and both instants): a launch or a cut moves no photograph either.
    before.moment?.kind === after.moment?.kind &&
    before.moment?.startedAt === after.moment?.startedAt &&
    before.moment?.until === after.moment?.until
  )
}

/**
 * The reveal gate of a disposable-camera evening (spec 23), compared field by field.
 *
 * The hour passing moves no photograph until the wall reads again, and the host's "Révéler
 * maintenant" or a moved hour moves none either while the playlist is still empty, so `revision`
 * never sees it. `readyCount` is compared too: it is the number on the waiting screen.
 * `serverNowMs` is **not**: it moves at every read, and the reveal timer is armed from the first
 * reading of an unchanged hour, so comparing it would restart the wait at every signal.
 */
const sameReveal = (kept: WallResponse, fresh: WallResponse): boolean => {
  const before = kept.reveal ?? null
  const after = fresh.reveal ?? null
  if (before === null || after === null) return before === after
  return (
    before.enabled === after.enabled &&
    before.revealed === after.revealed &&
    before.atMs === after.atMs &&
    before.film === after.film &&
    before.readyCount === after.readyCount
  )
}

/**
 * The guestbook cards, compared message by message (spec 01).
 *
 * Like the missions, and for the same reason: `revision` fingerprints the photographs' ids, so
 * a message published or removed moves nothing it can see. Folding messages into `revision` was
 * rejected because it would restart the order of the slides at every message. The text and the
 * signature are what the room reads, `displayMs` is how long, and `everyNth` is how often.
 */
const sameGuestbook = (kept: WallResponse, fresh: WallResponse): boolean => {
  if (kept.guestbook?.everyNth !== fresh.guestbook?.everyNth) return false
  const before = kept.guestbook?.messages ?? []
  const after = fresh.guestbook?.messages ?? []
  if (before.length !== after.length) return false

  return before.every((message, index) => {
    const now = after[index]
    return (
      now !== undefined &&
      message.id === now.id &&
      message.text === now.text &&
      message.authorName === now.authorName &&
      message.displayMs === now.displayMs
    )
  })
}

/**
 * Everything on a wall response that is **not** the playlist, compared.
 *
 * `revision` fingerprints `items` and nothing else, which is exactly right for deciding
 * whether the room's photos moved — and exactly wrong for deciding whether the response
 * is worth keeping. A host who changes a setting produces `event.settingsChanged`, the
 * wall refetches, and every field below comes back different while `revision` does not.
 *
 * That was a real defect in per-event theming (roadmap 2.2): a host picking a colour saw
 * nothing happen on the projector until somebody reloaded it — and on the empty wall,
 * which is the screen they are looking at while they choose, `revision` never changes at
 * all, so it would never have arrived. The same staleness applied to the slide interval
 * and to `reactionsEnabled` before that; it is fixed here for all of them rather than for
 * the field that happened to expose it.
 */
export const sameSettings = (kept: WallResponse, fresh: WallResponse): boolean =>
  kept.joinCode === fresh.joinCode &&
  // Compared rather than inferred from `joinCode`. The two do move together when a host
  // rotates the code, but the link also carries `PUBLIC_URL` — so a box that came back on
  // a corrected public address would otherwise leave the projector drawing yesterday's
  // QR for the rest of the evening, with the right six characters underneath it.
  kept.joinUrl === fresh.joinUrl &&
  // Whether the room may still be invited (MUR-3). The host closing the evening moves no
  // photograph, so `revision` stays put — and without this line the projector would go on
  // printing a QR that leads to "not open" until somebody reloaded it.
  kept.acceptsGuests === fresh.acceptsGuests &&
  kept.slideIntervalMs === fresh.slideIntervalMs &&
  kept.kenBurnsDurationMs === fresh.kenBurnsDurationMs &&
  kept.layout === fresh.layout &&
  // Whether that layout is the host's choice (spec 13): it decides who wins against the ambiance.
  kept.layoutChosen === fresh.layoutChosen &&
  // The mixed wall's schedule (spec 09): turned on, retimed or restarted mid-evening, it moves
  // no photograph, so `revision` would never tell a running projector.
  sameMixed(kept, fresh) &&
  // Spec 11: a souvenir published beyond the window, or one taken down, moves no `revision`, so
  // without these lines the counter would stay wrong until the next photograph.
  kept.souvenirCount === fresh.souvenirCount &&
  kept.souvenirCounter === fresh.souvenirCounter &&
  kept.newPhotoSignal === fresh.newPhotoSignal &&
  // Fresh photos first and tilted prints (spec 13): display choices that move no photograph.
  kept.freshLane === fresh.freshLane &&
  kept.tilt === fresh.tilt &&
  kept.showTime === fresh.showTime &&
  // The invitation card (spec 14): a size or a corner changed mid-evening moves no photograph.
  kept.joinCard?.visible === fresh.joinCard?.visible &&
  kept.joinCard?.scale === fresh.joinCard?.scale &&
  kept.joinCard?.placement === fresh.joinCard?.placement &&
  kept.joinCard?.qrOnly === fresh.joinCard?.qrOnly &&
  // The sound (spec 12): the host switching it off must silence every wall without a reload.
  kept.sound?.enabled === fresh.sound?.enabled &&
  kept.sound?.tone === fresh.sound?.tone &&
  kept.sound?.volume === fresh.sound?.volume &&
  // The moment's switch (the Appearance page): off, the wall plays none by itself and none from the remote.
  kept.momentEnabled === fresh.momentEnabled &&
  kept.reactionsEnabled === fresh.reactionsEnabled &&
  kept.guestSaveEnabled === fresh.guestSaveEnabled &&
  // The host's "Create your wall" switch: read by the guest's feed from this same payload, and it moves no photograph.
  kept.signupInvite === fresh.signupInvite &&
  kept.event.name === fresh.event.name &&
  kept.theme?.accentHue === fresh.theme?.accentHue &&
  kept.theme?.fonts === fresh.theme?.fonts &&
  kept.theme?.frame === fresh.theme?.frame &&
  kept.theme?.ambiance === fresh.theme?.ambiance &&
  // The host's own ambiance (ADR 0011): re-tinting the wall mid-evening moves no photograph.
  kept.theme?.custom?.ground === fresh.theme?.custom?.ground &&
  kept.theme?.custom?.groundHue === fresh.theme?.custom?.groundHue &&
  kept.theme?.custom?.faces === fresh.theme?.custom?.faces &&
  // The host's venue photo: replaced or taken down mid-evening, the wall must follow.
  kept.theme?.groundUrl === fresh.theme?.groundUrl &&
  // The language the room's screen speaks (roadmap 1.5). Compared for the reason the
  // theme is, and with a sharper failure: a host who realises mid-reception that the wall
  // is in the wrong language changes it on the settings page, which moves no photograph —
  // so `revision` does not change, and on the empty wall they are standing in front of
  // while they fix it, nothing else ever will either. Without this line the correction
  // would land on the projector at the next upload, or never.
  kept.wallLanguage === fresh.wallLanguage &&
  // The host's welcome message, shown on the empty wall they are looking at while they write
  // it: changing it moves no photograph, so without this line it would never appear (spec 03).
  kept.brand?.welcomeMessage === fresh.brand?.welcomeMessage &&
  // Same for the logo: it is drawn on that empty wall and moves no photograph either.
  kept.brand?.logoUrl === fresh.brand?.logoUrl &&
  sameMissions(kept, fresh) &&
  sameChallenge(kept, fresh) &&
  sameAnnouncements(kept, fresh) &&
  sameRemote(kept, fresh) &&
  sameReveal(kept, fresh) &&
  sameGuestbook(kept, fresh)

/**
 * The wall's playlist, kept current over SSE.
 *
 * Two rules make this survive an eight-hour evening:
 *
 * 1. **The revision decides where the photos are.** A signal is an invalidation, not
 *    data, so every signal on the event's channel — a guest joining, a photo submitted
 *    for moderation, a settings change — provokes one refetch (coalesced and never aborted by a later signal: see `readScheduler`). Most come back with the
 *    same `revision`, and an unchanged revision leaves the playlist untouched, so React
 *    bails out and the room sees nothing at all. Without that check the wall would jump
 *    every time anything happened at the event.
 *
 *    It decides the *playlist* and nothing else, though: `revision` fingerprints `items`,
 *    so everything else on the response is compared separately by `sameSettings` and
 *    taken fresh when it moved. A wall that discarded those would never learn that the
 *    host had just changed the event's colour.
 * 2. **A failure never blanks the screen — except one the server explains.** A refetch that
 *    fails keeps the playlist it already has and reports the error alongside it. A venue's
 *    network drops for thirty seconds several times an evening, and the correct behaviour is
 *    to carry on showing the photos the projector already holds.
 *
 *    The exception is the server answering that the event is no longer served: the host
 *    archived it, or the operator suspended its client. Then the room must stop showing the
 *    album — that was the whole point of the button — so the playlist is dropped, `notServed`
 *    is raised, and the page says so in words that do not blame the network.
 * 3. **A dropped stream asks the question.** An `EventSource` reports no status, so a feed the
 *    server ended because the event is gone looks exactly like a network that dropped, and
 *    nothing else would ever re-read the wall of a projector whose feed has gone quiet. When a
 *    stream that was delivering is lost, the wall is read once: a 404 settles it, anything
 *    else is the outage it looks like, and the read's own failure re-arms the retry below. A
 *    wall that holds photos and has no stream also re-reads on a slow timer, for the outages the
 *    stream cannot report (see `STREAM_DOWN_REFRESH_MS`).
 */
export const useWallPlaylist = (
  slug: string,
  /** Told of every successful read, changed or not (the new-photo signal of spec 11 needs both). */
  onRead?: (response: WallResponse) => void,
): WallPlaylistState => {
  const api = useApi()
  const onReadRef = useRef(onRead)
  useEffect(() => {
    onReadRef.current = onRead
  })
  const [state, setState] = useState<Fetched>(INITIAL)
  // Bumped by the scheduler, and only when no read is running: the effect below never has a
  // read in flight to abort when it re-runs for this reason.
  const [readNonce, setReadNonce] = useState(0)
  const [reactionPulse, setReactionPulse] = useState(0)
  const [offsetMs, setOffsetMs] = useState(0)

  /**
   * A refresh does not raise `loading`.
   *
   * `loading` is what the page uses to decide whether it has anything to show; raising
   * it on a refetch would replace a wall full of photos with a spinner every time a
   * guest joined.
   */
  const scheduler = useReadScheduler(() => setReadNonce((current) => current + 1), {
    debounceMs: WALL_READ_DEBOUNCE_MS,
  })
  /** Stream-driven: coalesced with its neighbours. */
  const requestRead = useCallback(() => scheduler.request(), [scheduler])
  /** Already paced by a timer or a person: no burst window, still never overlapping a read. */
  const refresh = useCallback(() => scheduler.request({ immediate: true }), [scheduler])

  const onSignal = useCallback(
    (signal: StreamSignal) => {
      // A reaction changes no photo, so it must not provoke a playlist read: during a
      // first dance the hearts arrive faster than the wall endpoint should be asked.
      if (signal.type === 'reaction.added') {
        setReactionPulse((pulse) => pulse + 1)
        return
      }
      requestRead()
    },
    [requestRead],
  )

  // A wall the server does not serve has no stream to listen to: the browser would knock on a 404
  // every few seconds for as long as the page stays open. The slow read below is what wakes it.
  const notServed = isNotServed(state.error)

  const { connected } = useEventStream({
    url: slug === '' ? null : api.streamUrl(slug),
    enabled: !notServed,
    onSignal,
    onDrop: requestRead,
    // The server drops an event's replay log when its last connection leaves, so what was
    // published during the gap may never come as a signal: read the playlist in full.
    onReconnect: requestRead,
    // The stream opens a moment after the first read and a fresh connection replays nothing: a
    // change published in between (an announcement armed as the wall loads) would reach a wall
    // that nobody reloads only at its next signal, or never. Paced by the read scheduler, and
    // folded into a read still in flight.
    onFirstOpen: requestRead,
  })

  useEffect(() => {
    if (slug === '') {
      scheduler.cancel()
      return
    }

    const controller = new AbortController()
    let live = true
    scheduler.began()

    const sentAt = Date.now()
    // The projector says who reads: only the room sees the rehearsal's photograph (spec 38).
    api.wall(slug, controller.signal, 'room').then(
      (response) => {
        if (!live) return
        scheduler.settled()
        // Measured at every read, so it follows this machine's clock if somebody corrects it. Kept
        // to the nearest 100 ms so a read that differs by round-trip jitter alone re-renders nothing.
        if (response.serverNowMs !== undefined) {
          const measured = serverOffsetMs(response.serverNowMs, sentAt, Date.now())
          setOffsetMs((kept) => (Math.abs(kept - measured) < 100 ? kept : measured))
        }
        onReadRef.current?.(response)
        setState((previous) => {
          const kept = previous.wall
          if (kept !== null && kept.revision === response.revision) {
            // Same playlist. Returning the identical object is what makes this a
            // non-event for React — and what keeps the cursor, the slide clock and the
            // Ken Burns animation exactly where they were.
            if (sameSettings(kept, response)) {
              if (!previous.loading && previous.error === null) return previous
              return { wall: kept, loading: false, error: null }
            }
            // The photos did not move but something the room reads did. The fresh
            // response is taken whole **except** for `items`, which keeps its identity
            // so the slideshow does not restart under a host who only changed a colour.
            return { wall: { ...response, items: kept.items }, loading: false, error: null }
          }
          return { wall: response, loading: false, error: null }
        })
      },
      (cause: unknown) => {
        if (!live) return
        scheduler.settled()
        // The abort came from this effect's own cleanup — StrictMode mounts twice — and
        // is not a failure the room needs to hear about.
        if (isAbortError(cause)) return
        const error = asError(cause)
        setState((previous) => ({
          // The one failure that takes the photos away: the server saying the event is gone.
          wall: isNotServed(error) ? null : previous.wall,
          loading: false,
          error,
        }))
      },
    )

    return () => {
      live = false
      controller.abort()
    }
  }, [api, slug, readNonce, scheduler])

  // The offset is read at every response; this only guarantees one when the room is quiet.
  const alternates = state.wall?.mixed != null
  useEffect(() => {
    if (!alternates) return
    const timer = window.setInterval(refresh, CLOCK_RECALIBRATE_MS)
    return () => window.clearInterval(timer)
  }, [alternates, refresh])

  useEffect(() => {
    if (state.error === null) return
    // Each failure is a new Error, so this re-arms once per failed attempt and the
    // timer is cleared on unmount — an eight-hour run accumulates nothing.
    const timer = window.setTimeout(refresh, notServed ? NOT_SERVED_RETRY_MS : RETRY_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [state.error, notServed, refresh])

  const holdsPlaylist = state.wall !== null

  useEffect(() => {
    if (slug === '' || connected || !holdsPlaylist) return
    const timer = window.setInterval(refresh, STREAM_DOWN_REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [slug, connected, holdsPlaylist, refresh])

  // Spec 21, §5: the server says when to read again while an announcement is pending, as an
  // instant of **its** clock. One `setTimeout`, replaced at each read and cleared on unmount, and
  // converted with the offset of the last read. It never reads in a loop: the instant the server
  // names is always at least half a minute ahead.
  const nextReadAtMs = state.wall?.announcements?.nextReadAtMs ?? null
  useEffect(() => {
    if (nextReadAtMs === null) return
    const delay = Math.max(0, nextReadAtMs - serverNowFrom(Date.now(), offsetMs))
    const timer = window.setTimeout(refresh, Math.min(delay, MAX_TIMEOUT_MS))
    return () => window.clearTimeout(timer)
  }, [nextReadAtMs, offsetMs, refresh])

  // A hidden tab throttles timers, so the instant above may have gone by unseen: read when it is back.
  const announcementsPending = nextReadAtMs !== null
  useEffect(() => {
    if (!announcementsPending) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [announcementsPending, refresh])

  return {
    wall: state.wall,
    // A slug-less route is not loading, it is broken: the page then shows its error
    // state rather than a spinner that never stops, which is the one thing the room
    // must never be left looking at.
    loading: slug !== '' && state.loading,
    error: state.error,
    notServed,
    offline: !connected && !notServed,
    readFailing: state.error !== null && !notServed,
    reactionPulse,
    serverOffsetMs: offsetMs,
    refresh,
  }
}
