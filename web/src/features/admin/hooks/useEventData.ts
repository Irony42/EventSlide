import { useCallback, useState } from 'react'
import { ApiError } from '../../../lib/http'
import { useApi } from '../../../lib/useApi'
import { serverOffsetMs } from '../../../lib/serverClock'
import { useLoader, type LoaderState } from '../../../lib/useLoader'
import type {
  EventDto,
  EventSummaryDto,
  GuestListResponse,
  AnnouncementListResponse,
  ChannelsResponse,
  HostChallengeResponse,
  MissionDto,
  ModeratorDto,
  ModeratorInvitationDto,
  ShareLinkResponse,
} from '../../../lib/api/dto'

/**
 * The reads the admin surface needs.
 *
 * Each one is a thin `useLoader` over one typed API function, so a page never touches
 * the transport and a test hands the page a fake `Api` through `renderWithProviders`.
 */

export const useEventList = (): LoaderState<readonly EventSummaryDto[]> => {
  const api = useApi()
  const load = useCallback(
    async (signal: AbortSignal) => (await api.listEvents(signal)).items,
    [api],
  )
  return useLoader(load)
}

/**
 * One event, with the gap between this machine's clock and the server's, measured at each read (half
 * the round trip is taken off): the album's deletion date is counted down against the server's.
 */
export const useEvent = (
  slug: string,
): LoaderState<EventDto> & {
  readonly offsetMs: number
  /**
   * The read was answered `404 event.notFound`: the event is missing or out of this reader's
   * reach (the server says both alike), and asking again cannot change it.
   */
  readonly gone: boolean
} => {
  const api = useApi()
  const [offsetMs, setOffsetMs] = useState(0)
  const [goneSlug, setGoneSlug] = useState<string | null>(null)
  const load = useCallback(
    async (signal: AbortSignal) => {
      const sentAt = Date.now()
      let event: EventDto
      try {
        event = await api.getEvent(slug, signal)
      } catch (cause) {
        if (cause instanceof ApiError && cause.code === 'event.notFound') setGoneSlug(slug)
        throw cause
      }
      setGoneSlug(null)
      if (event.purge !== undefined) {
        setOffsetMs(serverOffsetMs(event.purge.serverNowMs, sentAt, Date.now()))
      }
      return event
    },
    [api, slug],
  )
  const loader = useLoader(load)
  const { replace: store } = loader
  // What a host's own action returns (closing the evening, a new date) is the whole event, with a
  // fresh server clock: the offset is measured again from it, or the new date is counted against a
  // reading taken before the action and the band appears up to a minute late.
  const replace = useCallback(
    (event: EventDto) => {
      if (event.purge !== undefined) {
        const now = Date.now()
        setOffsetMs(serverOffsetMs(event.purge.serverNowMs, now, now))
      }
      store(event)
    },
    [store],
  )
  return { ...loader, replace, offsetMs, gone: goneSlug === slug }
}

export const useGuests = (slug: string): LoaderState<GuestListResponse> => {
  const api = useApi()
  const load = useCallback((signal: AbortSignal) => api.listGuests(slug, signal), [api, slug])
  return useLoader(load)
}

/**
 * The album ZIP address.
 *
 * Not a read — the browser downloads it — but it still comes from the API client, so
 * the link and the endpoint in docs/API.md cannot drift apart.
 */
export const useAlbumUrl = (slug: string): string => useApi().albumUrl(slug)

export const useModerators = (slug: string): LoaderState<readonly ModeratorDto[]> => {
  const api = useApi()
  const load = useCallback(
    async (signal: AbortSignal) => (await api.listModerators(slug, signal)).items,
    [api, slug],
  )
  return useLoader(load)
}

/** The moderator invitations nobody has accepted yet: who, and until when. Never a link. */
export const useModeratorInvitations = (
  slug: string,
): LoaderState<readonly ModeratorInvitationDto[]> => {
  const api = useApi()
  const load = useCallback(
    async (signal: AbortSignal) => (await api.listModeratorInvitations(slug, signal)).items,
    [api, slug],
  )
  return useLoader(load)
}

/**
 * The host's prompt list, with how the room is answering it (roadmap §2.1).
 *
 * No paging: an event may hold at most twelve prompts, so the whole list is the page.
 * The counts come back with it — they are a query rather than a column, so reading the
 * list is reading them.
 */
export const useMissions = (slug: string): LoaderState<readonly MissionDto[]> => {
  const api = useApi()
  const load = useCallback(
    async (signal: AbortSignal) => (await api.listMissions(slug, signal)).items,
    [api, slug],
  )
  return useLoader(load)
}

/**
 * The event's timed photo challenge as the console reads it (spec 10), with the server's clock.
 * Re-read by the panel after every action and when the countdown reaches zero: the end of a
 * challenge is derived from the clock and announces nothing.
 */
export const useChallenge = (
  slug: string,
): LoaderState<HostChallengeResponse> & { readonly offsetMs: number } => {
  const api = useApi()
  // The gap between this machine's clock and the server's, measured at each read (half the round
  // trip is taken off), so the countdown here agrees with the wall's.
  const [offsetMs, setOffsetMs] = useState(0)
  const load = useCallback(
    async (signal: AbortSignal) => {
      const sentAt = Date.now()
      const response = await api.getChallenge(slug, signal)
      setOffsetMs(serverOffsetMs(response.serverNowMs, sentAt, Date.now()))
      return response
    },
    [api, slug],
  )
  return { ...useLoader(load), offsetMs }
}

/**
 * The event's scheduled announcements as the console reads them (spec 21), with the server's
 * clock. Re-read by the controls after every write and when an announcement changes phase: the
 * phases are derived from the clock and announce nothing.
 */
export const useAnnouncements = (
  slug: string,
): LoaderState<AnnouncementListResponse> & { readonly offsetMs: number } => {
  const api = useApi()
  // The same offset as `useChallenge`: measured at each read, half the round trip taken off.
  const [offsetMs, setOffsetMs] = useState(0)
  const load = useCallback(
    async (signal: AbortSignal) => {
      const sentAt = Date.now()
      const response = await api.listAnnouncements(slug, signal)
      setOffsetMs(serverOffsetMs(response.serverNowMs, sentAt, Date.now()))
      return response
    },
    [api, slug],
  )
  return { ...useLoader(load), offsetMs }
}

/**
 * The groups that send their photographs to the event, and whether this box has a bot (spec 27). A moderator may read it;
 * the unlink is the owner's.
 */
export const useChannels = (slug: string): LoaderState<ChannelsResponse> => {
  const api = useApi()
  const load = useCallback((signal: AbortSignal) => api.channels(slug, signal), [api, slug])
  return useLoader(load)
}

/**
 * The event's shared gallery link (roadmap §4.1): its status, never its address — only the
 * token's digest is stored, so the address exists once, in the answer to making it.
 */
export const useShareLink = (slug: string): LoaderState<ShareLinkResponse> => {
  const api = useApi()
  const load = useCallback((signal: AbortSignal) => api.shareLink(slug, signal), [api, slug])
  return useLoader(load)
}
