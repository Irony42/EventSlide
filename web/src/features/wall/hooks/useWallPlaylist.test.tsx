import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { ApiError } from '../../../lib/http'
import type { WallItemDto, WallResponse } from '../../../lib/api/dto'
import {
  aWallItem,
  aWallResponse,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { useWallPlaylist } from './useWallPlaylist'
import { deferred } from '../../../testing/deferred'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { WALL_READ_DEBOUNCE_MS } from './useWallPlaylist'

/**
 * The playlist, kept current over an evening on a venue's network.
 *
 * Everything here is about what the wall does when a read does *not* come back the way
 * it was supposed to: the venue's Wi-Fi drops several times a night, the server gets
 * restarted between courses, and the room must never be shown a black screen or a
 * spinner that does not stop.
 */

interface ProbeProps {
  readonly slug: string
}

function Probe({ slug }: ProbeProps) {
  const { wall, loading, error, readFailing, refresh } = useWallPlaylist(slug)

  /**
   * How many distinct `items` arrays this probe has been handed.
   *
   * The slideshow's cursor, its clock and the Ken Burns animation all hang off that
   * array, so "the playlist did not move" has to mean the same array and not merely an
   * equal one — which is a property no rendered value can otherwise show.
   */
  const [seen, setSeen] = useState<readonly WallItemDto[] | null>(null)
  const [playlists, setPlaylists] = useState(0)
  // Adjusted during render against the value last seen, which is React's own shape for
  // "derive state from a prop that changed" and the one `EventSettingsPage` uses. A ref
  // would be the obvious reach and `react-hooks/refs` rejects it, rightly: a value read
  // during render is state.
  if (wall !== null && seen !== wall.items) {
    setSeen(wall.items)
    setPlaylists((count) => count + 1)
  }

  return (
    <div>
      <p>évènement {wall === null ? 'aucun' : wall.event.name}</p>
      <p>révision {wall === null ? 'aucune' : wall.revision}</p>
      <p>teinte {wall?.theme === undefined ? 'aucune' : String(wall.theme.accentHue)}</p>
      <p>listes {playlists}</p>
      <p>lecture {loading ? 'en cours' : 'terminée'}</p>
      <p>échec {error === null ? 'aucun' : error.message}</p>
      <p>lectures {readFailing ? 'en panne' : 'saines'}</p>
      <button onClick={refresh}>réessayer</button>
    </div>
  )
}

const aWall = (name: string, revision: string): WallResponse =>
  aWallResponse({ event: { slug: 'camille-et-sacha', name }, revision })

/** Answers with each outcome in turn, then repeats the last one. */
const reads = (...outcomes: readonly (WallResponse | (() => Promise<never>))[]) => {
  let call = -1
  return vi.fn(async (): Promise<WallResponse> => {
    call += 1
    const outcome = outcomes[Math.min(call, outcomes.length - 1)]
    if (outcome === undefined) throw new Error('reads needs at least one outcome')
    return typeof outcome === 'function' ? outcome() : outcome
  })
}

const rejectsWith = (cause: unknown) => () => Promise.reject(cause)

const retry = async (): Promise<void> => {
  await userEvent.click(screen.getByRole('button', { name: 'réessayer' }))
}

describe('useWallPlaylist', () => {
  it('says it is the room that reads: only a projector sees the rehearsal’s photograph (spec 38)', async () => {
    const api = fakeApi({ wall: reads(aWall('Camille', 'r1')) })

    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })
    await waitFor(() => expect(api.wall).toHaveBeenCalled())

    expect(api.wall).toHaveBeenCalledWith('camille-et-sacha', expect.any(AbortSignal), 'room')
  })

  it('asks for nothing at all when the route carries no event', async () => {
    const api = fakeApi()

    renderWithProviders(<Probe slug="" />, { api })

    // Reported as settled and not as loading: a slug-less route is broken, and the one
    // thing the room must never be left looking at is a spinner that never stops.
    expect(screen.getByText('lecture terminée')).toBeInTheDocument()
    expect(api.wall).not.toHaveBeenCalled()
    expect(api.streamUrl).not.toHaveBeenCalled()
  })

  it('treats an aborted read as no news rather than as a failure', async () => {
    // React mounts effects twice in development, so the first read is aborted by the
    // cleanup of the mount that set it going. The room must not be told about that.
    const api = fakeApi({
      wall: reads(rejectsWith(new DOMException('Aborted', 'AbortError'))),
    })

    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })
    await waitFor(() => expect(api.wall).toHaveBeenCalled())

    expect(screen.getByText('échec aucun')).toBeInTheDocument()
    expect(screen.getByText('lecture en cours')).toBeInTheDocument()
  })

  it('reports a DOMException that is not an abort as the failure it is', async () => {
    const api = fakeApi({
      wall: reads(rejectsWith(new DOMException('Trop de données', 'QuotaExceededError'))),
    })

    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })

    // A `DOMException` is not an `Error` subclass in any engine, so it arrives wrapped;
    // what matters is that it arrives rather than being swallowed with the aborts.
    expect(await screen.findByText(/^échec .*Trop de données/)).toBeInTheDocument()
  })

  it('reports a rejection that is not an Error at all', async () => {
    // Nothing in the transport throws a bare string today; if something ever does, the
    // wall has to end up on its failure screen rather than stuck on a spinner.
    const api = fakeApi({ wall: reads(rejectsWith('coupure réseau')) })

    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })

    expect(await screen.findByText('échec coupure réseau')).toBeInTheDocument()
  })

  it('ignores a slow read for an event the wall has already left', async () => {
    const late = deferred<WallResponse>()
    const api = fakeApi({
      wall: vi.fn(async (slug: string) =>
        slug === 'camille-et-sacha' ? late.promise : aWall('Gala Irony42', 'rev-gala'),
      ),
    })
    const { rerender } = renderWithProviders(<Probe slug="camille-et-sacha" />, { api })

    rerender(<Probe slug="gala-irony42" />)
    await screen.findByText('évènement Gala Irony42')
    await act(async () => {
      late.resolve(aWall('Camille & Sacha', 'rev-1'))
    })

    // A read still in flight when the wall moved on belongs to another event. Letting
    // it land would put one event's photos on the other event's screen.
    expect(screen.getByText('évènement Gala Irony42')).toBeInTheDocument()
  })

  it('ignores a failed read for an event the wall has already left', async () => {
    const late = deferred<WallResponse>()
    const api = fakeApi({
      wall: vi.fn(async (slug: string) =>
        slug === 'camille-et-sacha' ? late.promise : aWall('Gala Irony42', 'rev-gala'),
      ),
    })
    const { rerender } = renderWithProviders(<Probe slug="camille-et-sacha" />, { api })

    rerender(<Probe slug="gala-irony42" />)
    await screen.findByText('évènement Gala Irony42')
    await act(async () => {
      late.reject(new Error('Le réseau a lâché'))
    })

    // The event that failed is not the event on screen, so its failure is not news.
    expect(screen.getByText('échec aucun')).toBeInTheDocument()
  })

  it('clears the failure when a read comes back on the revision already on screen', async () => {
    const api = fakeApi({
      wall: reads(
        aWall('Camille & Sacha', 'rev-1'),
        rejectsWith(new Error('Le réseau a lâché')),
        aWall('Camille & Sacha', 'rev-1'),
      ),
    })
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })
    await screen.findByText('révision rev-1')

    await retry()
    await screen.findByText('échec Le réseau a lâché')
    await retry()

    // The playlist never moved, so nothing on the wall changes — but the wall is not in
    // a failed state any more, and a state that still says it is would keep the
    // recovery notice up for the rest of the evening.
    expect(await screen.findByText('échec aucun')).toBeInTheDocument()
    expect(screen.getByText('révision rev-1')).toBeInTheDocument()
  })

  it('keeps the playlist it already has when a refetch fails', async () => {
    const api = fakeApi({
      wall: reads(aWall('Camille & Sacha', 'rev-1'), rejectsWith(new Error('Le réseau a lâché'))),
    })
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })
    await screen.findByText('révision rev-1')

    await retry()

    // A venue's network drops for thirty seconds several times an evening. The correct
    // behaviour is to carry on showing the photos the projector already holds.
    expect(await screen.findByText('échec Le réseau a lâché')).toBeInTheDocument()
    expect(screen.getByText('évènement Camille & Sacha')).toBeInTheDocument()
  })

  it('says the reads are failing only while the last read failed, and not for a 404', async () => {
    const api = fakeApi({
      wall: reads(
        aWall('Camille & Sacha', 'rev-1'),
        rejectsWith(new Error('Le réseau a lâché')),
        aWall('Camille & Sacha', 'rev-1'),
        rejectsWith(new ApiError(404, 'event.notFound')),
      ),
    })
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })
    await screen.findByText('révision rev-1')
    expect(screen.getByText('lectures saines')).toBeInTheDocument()

    await retry()
    expect(await screen.findByText('lectures en panne')).toBeInTheDocument()

    await retry()
    expect(await screen.findByText('lectures saines')).toBeInTheDocument()

    // The server answering that the event is gone is an answer: the network is fine.
    await retry()
    await screen.findByText(/^échec /)
    expect(screen.getByText('lectures saines')).toBeInTheDocument()
  })

  /* ---- What the revision does not fingerprint (roadmap 2.2). ---- */

  it('takes a setting the host just changed, although the playlist did not move', async () => {
    // `event.settingsChanged` provokes a refetch that comes back on the same revision,
    // because `revision` fingerprints `items` and a colour is not a photo. Discarding it
    // is what left a host picking a colour looking at a projector that never changed —
    // and on the empty wall, the screen they are actually looking at while they choose,
    // the revision can never change at all.
    const api = fakeApi({
      wall: reads(
        aWallResponse({
          revision: 'rev-1',
          theme: {
            accentHue: 305,
            fonts: 'sans',
            frame: 'soft',
            ambiance: 'guinguette',
          },
        }),
        aWallResponse({
          revision: 'rev-1',
          theme: {
            accentHue: 345,
            fonts: 'sans',
            frame: 'soft',
            ambiance: 'guinguette',
          },
        }),
      ),
    })
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })
    await screen.findByText('teinte 305')

    await retry()

    expect(await screen.findByText('teinte 345')).toBeInTheDocument()
  })

  it('keeps the playlist itself untouched while it does so', async () => {
    // The other half, and the reason this is a merge rather than "take the new response".
    // The slideshow's cursor, its clock and the Ken Burns animation all hang off `items`;
    // handing it a fresh array because somebody changed a colour would restart the photo
    // on screen in front of the room. The server sends a new array every time, so the
    // second response carries one — equal, and not the same object.
    const items = [aWallItem()]
    const api = fakeApi({
      wall: reads(
        aWallResponse({
          revision: 'rev-1',
          items,
          theme: {
            accentHue: 305,
            fonts: 'sans',
            frame: 'soft',
            ambiance: 'guinguette',
          },
        }),
        aWallResponse({
          revision: 'rev-1',
          items: [...items],
          theme: {
            accentHue: 345,
            fonts: 'sans',
            frame: 'soft',
            ambiance: 'guinguette',
          },
        }),
      ),
    })
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api })
    await screen.findByText('teinte 305')

    await retry()
    await screen.findByText('teinte 345')

    expect(screen.getByText('listes 1')).toBeInTheDocument()
  })
})

describe('useWallPlaylist and the event stream', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const settle = (ms: number) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms))
    })

  const signal = (type: string) => act(() => FakeEventSource.latest('the wall').emitSignal(type))

  it('keeps the answer of a read that was still in flight when another signal arrived', async () => {
    const slow = deferred<WallResponse>()
    const wall = vi
      .fn<(slug: string, signal?: AbortSignal) => Promise<WallResponse>>()
      .mockResolvedValueOnce(aWall('Camille & Sacha', 'rev-1'))
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValue(aWall('Camille & Sacha', 'rev-3'))
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await screen.findByText('révision rev-1')

    signal('photo.moderated')
    await settle(WALL_READ_DEBOUNCE_MS + 50)
    expect(wall).toHaveBeenCalledTimes(2)
    signal('guest.joined')
    await settle(WALL_READ_DEBOUNCE_MS + 50)
    const inFlight = wall.mock.calls[1]?.[1]
    // The read that was running is left to finish, not aborted by the next signal.
    expect(inFlight?.aborted).toBe(false)
    await act(async () => {
      slow.resolve(aWall('Camille & Sacha', 'rev-2'))
    })

    expect(await screen.findByText('révision rev-3')).toBeInTheDocument()
    // One read for the burst, one replay for the signal that arrived meanwhile: no more.
    expect(wall).toHaveBeenCalledTimes(3)
  })

  it('applies the answer when signals keep arriving faster than a read completes', async () => {
    const reads: ReturnType<typeof deferred<WallResponse>>[] = []
    const wall = vi.fn((_slug: string, abort?: AbortSignal) => {
      const read = deferred<WallResponse>()
      reads.push(read)
      abort?.addEventListener('abort', () => read.reject(new DOMException('x', 'AbortError')))
      return read.promise
    })
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await waitFor(() => expect(reads).toHaveLength(1))
    await act(async () => {
      reads[0]?.resolve(aWall('Camille & Sacha', 'rev-1'))
    })
    await screen.findByText('révision rev-1')

    signal('photo.moderated')
    await settle(WALL_READ_DEBOUNCE_MS + 50)
    for (let i = 0; i < 5; i += 1) {
      signal('guest.joined')
      await settle(WALL_READ_DEBOUNCE_MS + 50)
    }
    await act(async () => {
      reads[1]?.resolve(aWall('Camille & Sacha', 'rev-2'))
    })

    expect(await screen.findByText('révision rev-2')).toBeInTheDocument()
  })

  it('leaves the first read of the page running when a signal arrives during it', async () => {
    const first = deferred<WallResponse>()
    const wall = vi
      .fn<(slug: string, signal?: AbortSignal) => Promise<WallResponse>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(aWall('Camille & Sacha', 'rev-2'))
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await waitFor(() => expect(wall).toHaveBeenCalledTimes(1))

    signal('photo.moderated')
    await settle(WALL_READ_DEBOUNCE_MS + 50)

    expect(wall).toHaveBeenCalledTimes(1)
    expect(wall.mock.calls[0]?.[1]?.aborted).toBe(false)
    await act(async () => {
      first.resolve(aWall('Camille & Sacha', 'rev-1'))
    })
    expect(await screen.findByText('révision rev-2')).toBeInTheDocument()
    expect(wall).toHaveBeenCalledTimes(2)
  })

  it('provokes no playlist read for a reaction', async () => {
    const wall = reads(aWall('Camille & Sacha', 'rev-1'))
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await screen.findByText('révision rev-1')

    signal('reaction.added')
    await settle(WALL_READ_DEBOUNCE_MS + 50)

    expect(wall).toHaveBeenCalledTimes(1)
  })

  it('coalesces a burst of signals into one read', async () => {
    const wall = reads(aWall('Camille & Sacha', 'rev-1'))
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await screen.findByText('révision rev-1')

    for (let i = 0; i < 10; i += 1) signal('photo.uploaded')
    await settle(WALL_READ_DEBOUNCE_MS + 50)

    expect(wall).toHaveBeenCalledTimes(2)
  })

  it('shows a change published between its first read and its stream opening', async () => {
    // The stream opens a moment after the first read, and a fresh connection replays nothing: the
    // change (CI flake of the announcements countdown banner, 04/12) was signalled to nobody.
    const wall = reads(aWall('Camille & Sacha', 'rev-1'), aWall('Camille & Sacha', 'rev-2'))
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await screen.findByText('révision rev-1')
    expect(wall).toHaveBeenCalledTimes(1)

    act(() => FakeEventSource.latest('the wall').emitOpen())
    await settle(WALL_READ_DEBOUNCE_MS + 50)

    expect(await screen.findByText('révision rev-2')).toBeInTheDocument()
    expect(wall).toHaveBeenCalledTimes(2)
  })

  it('folds the read of the stream opening into a first read still in flight', async () => {
    const first = deferred<WallResponse>()
    const wall = vi
      .fn<(slug: string, signal?: AbortSignal) => Promise<WallResponse>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue(aWall('Camille & Sacha', 'rev-2'))
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await waitFor(() => expect(wall).toHaveBeenCalledTimes(1))

    act(() => FakeEventSource.latest('the wall').emitOpen())
    await settle(WALL_READ_DEBOUNCE_MS + 50)

    // Never two reads at once, and the first one is not aborted.
    expect(wall).toHaveBeenCalledTimes(1)
    expect(wall.mock.calls[0]?.[1]?.aborted).toBe(false)
    await act(async () => {
      first.resolve(aWall('Camille & Sacha', 'rev-1'))
    })
    expect(await screen.findByText('révision rev-2')).toBeInTheDocument()
    expect(wall).toHaveBeenCalledTimes(2)
  })

  it('reads the wall again when the stream reopens after a drop', async () => {
    const wall = reads(aWall('Camille & Sacha', 'rev-1'), aWall('Camille & Sacha', 'rev-2'))
    renderWithProviders(<Probe slug="camille-et-sacha" />, { api: fakeApi({ wall }) })
    await screen.findByText('révision rev-1')
    act(() => FakeEventSource.latest('the wall').emitOpen())
    act(() => FakeEventSource.latest('the wall').emitDrop())
    await settle(WALL_READ_DEBOUNCE_MS + 50)
    const afterDrop = wall.mock.calls.length

    act(() => FakeEventSource.latest('the wall').emitOpen())
    await settle(WALL_READ_DEBOUNCE_MS + 50)

    expect(wall.mock.calls.length).toBeGreaterThan(afterDrop)
  })
})
