import { useCallback, useEffect, useMemo, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import { readEventTheme } from '../../../design-system/eventTheme'
import { rememberEventTheme } from '../../../lib/guestSession'
import { ApiError } from '../../../lib/http'
import { useLoader } from '../../../lib/useLoader'
import type {
  EventThemeDto,
  GuestPhotoDto,
  RevealDto,
  WallItemDto,
  WallResponse,
} from '../../../lib/api/dto'
import { serverOffsetMs } from '../../../lib/serverClock'

/**
 * What a guest's phone shows of the evening: the published photographs, as the wall has
 * them, and which of them are the guest's own.
 *
 * **The wall's own read, not a second one.** `GET /api/events/:slug/wall` is public and
 * answers with exactly the photographs the room can see, newest first, so the phone shows
 * what the projector shows and cannot show anything else: the read path is structurally
 * incapable of returning a pending photo. It also says, live, whether the host has
 * reactions on — a better answer than the join's, which a guest holds for the whole
 * evening.
 *
 * **Which photographs are the guest's own** comes from the guest's own list, because the
 * wall names an author's display name and never an identity. It only decides what is drawn
 * (no reaction buttons on one's own photograph); the server is what refuses
 * (`403 reaction.ownPhoto`), so a list that failed to load costs a refusal in words and
 * nothing else.
 */

/**
 * What the wall read answered: the photographs, or "this gallery is not served".
 *
 * `404 event.notFound` is the server saying the event is archived, not open or its account
 * suspended (docs/API.md, the wall's errors). Retrying cannot change that, so it is an
 * **answer** here and not a failure: the screen says so once and offers no "Réessayer".
 * A closed event still serves its wall, so a closed evening is an ordinary feed.
 */
type WallAnswer =
  | { readonly gone: false; readonly wall: WallResponse; readonly offsetMs: number | null }
  | { readonly gone: true }

export interface PhotoFeedState {
  /** `null` until the wall has answered once. Absence is not emptiness. */
  readonly items: readonly WallItemDto[] | null
  /** The server no longer recognises this guest (`401` on their own list). */
  readonly signedOut: boolean
  /**
   * The gallery is no longer served (archived, not open, suspended): nothing to retry.
   * Read from the **wall**, which is public, so a guest's cookie cannot make it say so; the
   * upload screen's own-photos read cannot claim the same (see `useMyPhotos`).
   */
  readonly unavailable: boolean
  /**
   * The host removed this guest's access (`403 guest.revoked` on their own list). Like
   * `signedOut`, an answer and not a failure: the feed stays readable and only what needs the
   * guest's identity (here, saving a photograph) is withdrawn.
   */
  readonly revoked: boolean
  /** The host's switch, as the wall says it now. */
  readonly reactionsEnabled: boolean
  /**
   * The reveal gate as the wall says it now (spec 23): while it holds the evening the list is empty
   * by the server's rule, and the screen says when it opens instead of "nothing yet". `null` for a
   * server that predates it.
   */
  readonly reveal: RevealDto | null
  /** The server's clock less this phone's, as of the wall's last read: what the countdown uses. */
  readonly offsetMs: number
  /**
   * Whether guests may save a photograph, as the wall says it now (spec 24). Read with the wall,
   * so a feed that stays open keeps the answer it had until the next refresh: the route is the
   * door, and its `403 save.disabled` is how a switch thrown meanwhile is found.
   */
  readonly guestSaveEnabled: boolean
  /** The host's `guestSignupInvite`, as the wall says it now: whether the page may carry the "Create your wall" line. */
  readonly signupInvite: boolean
  /** The evening still takes photographs (live); false once the host ended it. Reads as open when unsaid. */
  readonly acceptsGuests: boolean
  /**
   * The event's look as the wall says it now, or `null` until it has answered (or when it
   * carries none this build can read). It is the answer the screen prefers to the join's
   * stored copy, which a host's later change leaves behind. The wall's read is the feed's own,
   * so this costs no request.
   */
  readonly theme: EventThemeDto | null
  /** Ids of the guest's own photographs. Empty while unknown or when that read failed. */
  readonly ownIds: ReadonlySet<string>
  /** True until both reads have answered once: drawing bars before then would flash them. */
  readonly settling: boolean
  /** A refresh is in the air: the screen shows the previous answer meanwhile. */
  readonly refreshing: boolean
  /**
   * A sentence in the guest's language when the last read of the wall failed. With `items`
   * still set, what is on screen is older than the guest asked for.
   */
  readonly error: string | null
  readonly refresh: () => void
  /**
   * Reads the wall alone, not the guest's own list: what a signal of the live feed asks for
   * (ADR 0026). The list of one's own photographs does not change under a signal.
   */
  readonly refreshWall: () => void
}

export const usePhotoFeed = (slug: string): PhotoFeedState => {
  const api = useApi()
  const loadWall = useCallback(
    async (signal: AbortSignal): Promise<WallAnswer> => {
      try {
        const sentAt = Date.now()
        const wall = await api.wall(slug, signal)
        const offsetMs =
          wall.reveal === undefined
            ? null
            : serverOffsetMs(wall.reveal.serverNowMs, sentAt, Date.now())
        return { gone: false, wall, offsetMs }
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 404 && cause.code === 'event.notFound') {
          return { gone: true }
        }
        throw cause
      }
    },
    [api, slug],
  )
  const loadMine = useCallback(
    async (
      signal: AbortSignal,
    ): Promise<{
      readonly items: readonly GuestPhotoDto[]
      readonly signedOut: boolean
      readonly revoked: boolean
    }> => {
      try {
        const answer = await api.myPhotos(slug, signal)
        return { items: answer.items, signedOut: false, revoked: false }
      } catch (cause) {
        // The guest's access is gone (no cookie, or one past its 36 hours). The feed is public and
        // still reads, so this is an answer, not a failure: the screen reports it to the device.
        if (cause instanceof ApiError && cause.status === 401) {
          return { items: [], signedOut: true, revoked: false }
        }
        // Access the host withdrew: also an answer, so that the screen can say so instead of
        // offering what the server would refuse.
        if (cause instanceof ApiError && cause.status === 403 && cause.code === 'guest.revoked') {
          return { items: [], signedOut: false, revoked: true }
        }
        throw cause
      }
    },
    [api, slug],
  )
  const wall = useLoader(loadWall)
  const mine = useLoader(loadMine)

  const ownIds = useMemo<ReadonlySet<string>>(
    () => new Set((mine.data?.items ?? []).map((photo) => photo.id)),
    [mine.data],
  )

  const reloadWall = wall.reload
  const reloadMine = mine.reload
  const refresh = useCallback(() => {
    reloadWall()
    reloadMine()
  }, [reloadWall, reloadMine])

  const served = wall.data === null || wall.data.gone ? null : wall.data.wall
  const offsetMs = wall.data === null || wall.data.gone ? null : wall.data.offsetMs
  const answered = useMemo(() => readEventTheme(served?.theme ?? null), [served])
  // What was learned stands: a later answer with no theme this build can read (a server rolled
  // back mid-evening) must not drop the page back to the join's older copy. Adjusted during
  // render rather than in an effect, which is the supported way to derive state from a prop.
  const [learned, setLearned] = useState<EventThemeDto | null>(null)
  if (answered !== null && answered !== learned) setLearned(answered)
  const theme = answered ?? learned
  // Written back so the next open — this screen's or the upload screen's — paints it first.
  useEffect(() => {
    if (theme !== null) rememberEventTheme(slug, theme)
  }, [slug, theme])

  return {
    items: served === null ? null : served.items,
    unavailable: wall.data?.gone === true,
    signedOut: mine.data?.signedOut === true,
    revoked: mine.data?.revoked === true,
    reactionsEnabled: served?.reactionsEnabled ?? false,
    reveal: served?.reveal ?? null,
    offsetMs: offsetMs ?? 0,
    guestSaveEnabled: served?.guestSaveEnabled ?? false,
    signupInvite: served?.signupInvite ?? false,
    acceptsGuests: served?.acceptsGuests ?? true,
    theme,
    ownIds,
    settling: (wall.data === null && wall.loading) || (mine.data === null && mine.loading),
    refreshing: wall.data !== null && wall.loading,
    error: wall.error,
    refresh,
    refreshWall: reloadWall,
  }
}
