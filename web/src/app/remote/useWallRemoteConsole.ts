import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAnnouncements } from '../../features/admin/hooks/useEventData'
import type {
  AnnouncementResponse,
  HostChallengeResponse,
  ModerationQueueResponse,
  WallRemoteResponseDto,
} from '../../lib/api/dto'
import { messageForError } from '../../lib/i18n/translations'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { useEventStream, type StreamSignal } from '../../lib/realtime/useEventStream'
import { serverNowFrom, serverOffsetMs } from '../../lib/serverClock'
import { useLoader } from '../../lib/useLoader'
import { useApi } from '../../lib/useApi'
import { FEATURED_GRID_COUNT, type FeatureSeconds } from './remoteView'

/** This machine's clock, named so that a handler reads it and the render does not (`react-hooks/purity`). */
const localNow = (): number => Date.now()

/** How often the page reads the remote again for the count of open walls, which no signal announces. */
export const SCREENS_REFRESH_MS = 30_000

export interface WallRemoteConsole {
  /** `null` until the first answer. */
  readonly remote: WallRemoteResponseDto | null
  readonly photos: ModerationQueueResponse['items'] | null
  readonly announcements: ReturnType<typeof useAnnouncements>
  readonly challenge: HostChallengeResponse | null
  /** The first read's failure, said in words; the page keeps showing what it had after a later one. */
  readonly loadError: string | null
  /** The last command's refusal, until the next one starts. */
  readonly commandError: string | null
  /** A command is in flight: the buttons wait, so a double touch is one command. */
  readonly busy: boolean
  /** The server's clock now, from the last read of the remote; ticks every second. */
  readonly nowMs: number
  readonly retry: () => void
  readonly pause: () => void
  readonly resume: () => void
  readonly feature: (photoId: string, seconds: FeatureSeconds) => Promise<boolean>
  readonly clearFeatured: () => Promise<boolean>
  /** Forgets the last refusal (a sheet opening must not show an old one). */
  readonly clearError: () => void
  readonly hideQr: () => void
  readonly showQr: () => void
  /** Launches the ambiance's moment on every screen (its button exists only while the server offers it). */
  readonly launchMoment: () => void
  readonly endAnnouncement: (id: string) => void
  readonly launchAnnouncement: (id: string) => void
}

/**
 * The remote page's reads and commands (spec 40, §2.1). Surface: the host's and the moderator's phone.
 *
 * It holds view-state only: the server decides what is paused, featured and hidden, and every
 * command is answered with the state it left, which replaces what the page shows (so the button
 * says what the server holds, not what was pressed). The moderation stream keeps two phones in
 * step: `wall.remoteChanged` reads the remote again, `announcement.changed` the announcements,
 * `photo.*` the grid, `challenge.changed` the challenge that forces the join card back.
 */
export const useWallRemoteConsole = (slug: string): WallRemoteConsole => {
  const api = useApi()
  const text = useTranslations()
  const [offsetMs, setOffsetMs] = useState(0)
  const [commandError, setCommandError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // Read at the touch, before any render: two taps in one task are one command.
  const inFlight = useRef(false)
  const [, setTick] = useState(0)

  const loadRemote = useCallback(
    async (signal: AbortSignal) => {
      const sentAt = localNow()
      const response = await api.wallRemote(slug, signal)
      setOffsetMs(serverOffsetMs(response.serverNowMs, sentAt, localNow()))
      return response
    },
    [api, slug],
  )
  const remote = useLoader(loadRemote)
  const loadPhotos = useCallback(
    async (signal: AbortSignal) =>
      (
        await api.moderationQueue(
          slug,
          { status: 'published', limit: FEATURED_GRID_COUNT, by: 'published' },
          signal,
        )
      ).items,
    [api, slug],
  )
  const photos = useLoader(loadPhotos)
  const loadChallenge = useCallback(
    (signal: AbortSignal) => api.getChallenge(slug, signal),
    [api, slug],
  )
  const challenge = useLoader(loadChallenge)
  const announcements = useAnnouncements(slug)

  const reloadRemote = remote.reload
  const reloadPhotos = photos.reload
  const reloadChallenge = challenge.reload
  const reloadAnnouncements = announcements.reload

  const onSignal = useCallback(
    (signal: StreamSignal) => {
      if (signal.type === 'wall.remoteChanged') reloadRemote()
      else if (signal.type === 'announcement.changed') reloadAnnouncements()
      else if (signal.type === 'challenge.changed') reloadChallenge()
      else if (signal.type.startsWith('photo.')) reloadPhotos()
    },
    [reloadRemote, reloadAnnouncements, reloadChallenge, reloadPhotos],
  )
  const onReconnect = useCallback(() => {
    reloadRemote()
    reloadAnnouncements()
    reloadChallenge()
    reloadPhotos()
  }, [reloadRemote, reloadAnnouncements, reloadChallenge, reloadPhotos])
  const streamUrl = useMemo(() => api.moderationStreamUrl(slug), [api, slug])
  useEventStream({
    url: streamUrl,
    onSignal,
    onReconnect,
    // A fresh stream replays nothing: what changed since the first read is read here, by the same path as a reconnection.
    onFirstOpen: onReconnect,
  })

  // The countdowns and the "encore 24 s" are read off the server's clock at every render: one
  // tick a second asks for that render, and nothing runs once the page is left.
  useEffect(() => {
    const timer = setInterval(() => setTick((count) => count + 1), 1_000)
    return () => clearInterval(timer)
  }, [])

  // A wall opened later has no signal (the count is not announced): read the remote again every
  // thirty seconds while the page is on screen, and as soon as it comes back to it.
  useEffect(() => {
    const refresh = (): void => {
      if (document.visibilityState === 'visible') reloadRemote()
    }
    const timer = setInterval(refresh, SCREENS_REFRESH_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [reloadRemote])

  const { replace } = remote
  const command = useCallback(
    async <T>(run: () => Promise<T>, adopt: (answer: T) => void): Promise<boolean> => {
      if (inFlight.current) return false
      inFlight.current = true
      setBusy(true)
      setCommandError(null)
      try {
        adopt(await run())
        return true
      } catch (cause) {
        setCommandError(messageForError(cause, text))
        // What the page believed may be stale (another phone acted): ask again.
        reloadRemote()
        return false
      } finally {
        inFlight.current = false
        setBusy(false)
      }
    },
    [text, reloadRemote],
  )

  const adoptRemote = useCallback(
    (answer: WallRemoteResponseDto) => {
      const now = localNow()
      setOffsetMs(serverOffsetMs(answer.serverNowMs, now, now))
      replace(answer)
    },
    [replace],
  )
  const wallCommand = useCallback(
    (run: () => Promise<WallRemoteResponseDto>) => command(run, adoptRemote),
    [command, adoptRemote],
  )
  const announcementCommand = useCallback(
    (run: () => Promise<AnnouncementResponse>) =>
      command(run, (answer) => {
        // The row the server answered replaces the one on screen at once: a cut announcement must
        // not stay cuttable until the next read lands.
        const list = announcements.data
        if (list !== null) {
          announcements.replace({
            ...list,
            announcements: list.announcements.map((row) =>
              row.id === answer.announcement.id ? answer.announcement : row,
            ),
          })
        }
        reloadAnnouncements()
      }),
    [command, announcements, reloadAnnouncements],
  )

  return {
    remote: remote.data,
    photos: photos.data,
    announcements,
    challenge: challenge.data,
    loadError: remote.data === null ? remote.error : null,
    commandError,
    busy,
    nowMs: serverNowFrom(localNow(), offsetMs),
    retry: reloadRemote,
    pause: () => void wallCommand(() => api.pauseWallRemote(slug)),
    resume: () => void wallCommand(() => api.resumeWallRemote(slug)),
    feature: (photoId, seconds) =>
      wallCommand(() => api.featureWallPhoto(slug, { photoId, seconds })),
    clearFeatured: () => wallCommand(() => api.clearWallFeatured(slug)),
    clearError: () => setCommandError(null),
    hideQr: () => void wallCommand(() => api.hideWallQr(slug)),
    showQr: () => void wallCommand(() => api.showWallQr(slug)),
    launchMoment: () => void wallCommand(() => api.launchWallMoment(slug)),
    endAnnouncement: (id) => void announcementCommand(() => api.endAnnouncement(slug, id)),
    launchAnnouncement: (id) => void announcementCommand(() => api.launchAnnouncement(slug, id)),
  }
}
