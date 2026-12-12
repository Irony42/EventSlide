import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '../../lib/i18n/fr'
import type { WallLayout, WallRemoteDto, WallResponse } from '../../lib/api/dto'
import {
  aWallAnnouncement,
  aWallClip,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { WallPage } from './WallPage'
import {
  ROUTE,
  PATH,
  theWall,
  aPopulatedWall,
  somePhotos,
  streamOpens,
  streamSignals,
  prefersReducedMotion,
  useWallPageEnvironment,
} from './testing/wallPageHarness'

/**
 * The wall and the wall remote control (spec 40, ring 5).
 *
 * Time is the test's: the remote's deadlines are judged on the server's clock, so a fake clock that
 * moves only through `advance` is the whole story, and a "projector" is a fake clock `skewMs` away
 * from the server's (the helpers are those of `WallPage.announcements.test.tsx`).
 */
describe('WallPage', () => {
  useWallPageEnvironment()

  describe('WallPage and the wall remote control (spec 40)', () => {
    const SERVER_START = 1_790_000_000_000
    const INTERVAL_MS = 8_000

    const advance = (ms: number) =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(ms)
      })

    const remoteOf = (overrides: Partial<WallRemoteDto> = {}): WallRemoteDto => ({
      paused: false,
      featured: null,
      qrHiddenUntil: null,
      moment: null,
      ...overrides,
    })

    const featuring = (photoId: string, untilMs: number): WallRemoteDto['featured'] => ({
      photoId,
      until: new Date(untilMs).toISOString(),
    })

    const hiddenUntil = (untilMs: number): string => new Date(untilMs).toISOString()

    const wallWith = (
      remote: WallRemoteDto | undefined,
      overrides: Partial<WallResponse> = {},
    ): WallResponse =>
      aPopulatedWall({
        items: somePhotos(8),
        serverNowMs: SERVER_START,
        ...(remote === undefined ? {} : { remote }),
        ...overrides,
      })

    /** The server answers with its own clock at every read; the last response repeats. */
    const serving = (skewMs: number, ...responses: readonly WallResponse[]) => {
      let call = -1
      return vi.fn(async (): Promise<WallResponse> => {
        call += 1
        const response = responses[Math.min(call, responses.length - 1)]
        if (response === undefined) throw new Error('serving needs a response')
        return { ...response, serverNowMs: Date.now() - skewMs }
      })
    }

    const open = async (
      skewMs: number,
      route: string,
      ...responses: readonly WallResponse[]
    ): Promise<void> => {
      vi.setSystemTime(SERVER_START + skewMs)
      const api = fakeApi({ wall: serving(skewMs, ...responses) })
      renderWithProviders(<WallPage />, { api, route, path: PATH })
      await advance(0)
      expect(screen.getAllByTestId('wall-slide').length).toBeGreaterThan(0)
      await streamOpens()
    }

    const shownPhoto = (): string | null =>
      screen.getAllByTestId('wall-slide')[0]?.getAttribute('data-photo-id') ?? null
    const featured = (): Element | null => document.querySelector('[data-wall-featured]')
    const card = (): Element | null => document.querySelector('[data-wall-announcement-card]')
    const space = () =>
      act(async () => {
        fireEvent.keyDown(window, { key: ' ' })
      })

    beforeEach(() => vi.useFakeTimers())
    afterEach(() => vi.useRealTimers())

    describe('the pause', () => {
      it('freezes the screen, holds an hour later, and says so in the pause notice', async () => {
        await open(0, ROUTE, wallWith(remoteOf({ paused: true })))
        const before = shownPhoto()

        expect(screen.getByText(fr.wall.paused)).toBeVisible()
        await advance(60 * 60_000)

        expect(shownPhoto()).toBe(before)
        expect(screen.getByText(fr.wall.paused)).toBeVisible()
      })

      it('runs again when the host resumes, on the signal', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ paused: true })),
          wallWith(remoteOf({ paused: false })),
        )
        const before = shownPhoto()
        await advance(30_000)
        expect(shownPhoto()).toBe(before)

        await streamSignals('wall.remoteChanged')
        await advance(300)
        expect(screen.queryByText(fr.wall.paused)).not.toBeInTheDocument()
        await advance(INTERVAL_MS)

        expect(shownPhoto()).not.toBe(before)
      })

      it('freezes on the signal a host sends while the wall is running', async () => {
        await open(0, ROUTE, wallWith(remoteOf()), wallWith(remoteOf({ paused: true })))
        await streamSignals('wall.remoteChanged')
        await advance(300)
        const before = shownPhoto()

        await advance(5 * INTERVAL_MS)

        expect(shownPhoto()).toBe(before)
      })

      it('is not lifted by Space, which only writes this screen’s own pause', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ paused: true })),
          wallWith(remoteOf({ paused: false })),
        )
        const before = shownPhoto()

        await space()
        await advance(5 * INTERVAL_MS)
        expect(shownPhoto()).toBe(before)
        expect(screen.getByText(fr.wall.paused)).toBeVisible()

        // The host resumes everywhere: this screen is still paused by its own Space.
        await streamSignals('wall.remoteChanged')
        await advance(300)
        await advance(5 * INTERVAL_MS)
        expect(shownPhoto()).toBe(before)
        expect(screen.getByText(fr.wall.paused)).toBeVisible()

        await space()
        await advance(INTERVAL_MS)
        expect(screen.queryByText(fr.wall.paused)).not.toBeInTheDocument()
        expect(shownPhoto()).not.toBe(before)
      })

      it('says nothing of a remote it was not sent (an older server)', async () => {
        await open(0, ROUTE, wallWith(undefined))
        const before = shownPhoto()

        await advance(INTERVAL_MS)

        expect(shownPhoto()).not.toBe(before)
        expect(screen.queryByText(fr.wall.paused)).not.toBeInTheDocument()
      })
    })

    describe('the featured photograph', () => {
      it('covers the wall, with its caption and author, then lets it go on at the deadline', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 30_000) })),
        )
        expect(featured()).not.toBeNull()
        expect(featured()?.getAttribute('data-wall-featured')).toBe('photo-3')
        expect(featured()).toHaveTextContent('Photo 3')
        expect(featured()).toHaveTextContent('Léa')

        await advance(29_999)
        expect(featured()).not.toBeNull()

        await advance(1)
        expect(featured()).toBeNull()
        expect(screen.getAllByTestId('wall-slide').length).toBeGreaterThan(0)
      })

      it('ends at the server’s second on a projector whose clock is three minutes ahead', async () => {
        await open(
          180_000,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 30_000) })),
        )
        expect(featured()).not.toBeNull()

        await advance(29_999)
        expect(featured()).not.toBeNull()
        await advance(1)

        expect(featured()).toBeNull()
      })

      it('ends at the same second on a projector three minutes behind', async () => {
        await open(
          -180_000,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 30_000) })),
        )

        await advance(29_999)
        expect(featured()).not.toBeNull()
        await advance(1)

        expect(featured()).toBeNull()
      })

      it('shows nothing of a featuring whose deadline is the instant the wall is read', async () => {
        await open(0, ROUTE, wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START) })))

        expect(featured()).toBeNull()
      })

      it('shows nothing when the photograph is not in the playlist it was sent', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-99', SERVER_START + 30_000) })),
        )

        expect(featured()).toBeNull()
      })

      it.each<WallLayout>([
        'spotlight',
        'mosaic',
        'polaroid',
        'filmstrip',
        'collage',
        'split',
        'clothesline',
      ])('goes over the %s layout, and the layout is where it was after', async (layout) => {
        await open(
          0,
          `${ROUTE}?layout=${layout}`,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 20_000) })),
        )
        const before = shownPhoto()
        expect(theWall()).toHaveAttribute('data-wall-layout', layout)
        expect(featured()).not.toBeNull()

        await advance(20_000)

        expect(featured()).toBeNull()
        expect(theWall()).toHaveAttribute('data-wall-layout', layout)
        expect(shownPhoto()).toBe(before)
      })

      it('holds the slideshow behind it: the wall returns to the photograph it was on', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 60_000) })),
        )
        const before = shownPhoto()

        await advance(60_000)

        expect(shownPhoto()).toBe(before)
      })

      it('stays frozen where it was when the remote pause is on at the end', async () => {
        await open(
          0,
          ROUTE,
          wallWith(
            remoteOf({ paused: true, featured: featuring('photo-3', SERVER_START + 20_000) }),
          ),
        )
        const before = shownPhoto()

        await advance(20_000 + 5 * INTERVAL_MS)

        expect(featured()).toBeNull()
        expect(shownPhoto()).toBe(before)
      })

      it('is replaced when the host features another photograph', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 60_000) })),
          wallWith(remoteOf({ featured: featuring('photo-5', SERVER_START + 60_000) })),
        )
        expect(featured()?.getAttribute('data-wall-featured')).toBe('photo-3')

        await streamSignals('wall.remoteChanged')
        await advance(300)

        expect(featured()?.getAttribute('data-wall-featured')).toBe('photo-5')
      })

      it('goes when the host takes it away, on the signal', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 60_000) })),
          wallWith(remoteOf()),
        )

        await streamSignals('wall.remoteChanged')
        await advance(300)

        expect(featured()).toBeNull()
      })

      it('plays a clip from its start, in a loop, and cuts it at the end of the window', async () => {
        const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
        const clip = aWallClip({ id: 'clip-9', caption: 'La danse', durationMs: 4_000 })
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('clip-9', SERVER_START + 30_000) }), {
            items: [...somePhotos(7), clip],
          }),
        )

        const video = featured()?.querySelector('video')
        expect(video).not.toBeNull()
        expect(video?.getAttribute('src')).toBe(clip.videoUrl)
        expect(video?.loop).toBe(true)
        // Sound follows the wall's rule for every clip: this screen plays it muted.
        expect(video?.muted).toBe(true)
        expect(play).toHaveBeenCalled()

        // Much longer than the clip itself (4 s): it is still there, looping.
        await advance(29_999)
        expect(featured()?.querySelector('video')).not.toBeNull()

        await advance(1)
        expect(featured()).toBeNull()
        expect(document.querySelector('[data-wall-featured] video')).toBeNull()
      })

      it('has no entrance under prefers-reduced-motion', async () => {
        prefersReducedMotion()
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 30_000) })),
        )

        expect(featured()?.className).not.toContain('enters')
      })

      it('has the entrance when motion is allowed', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 30_000) })),
        )

        expect(featured()?.className).toContain('enters')
      })

      it('goes under the full-screen announcement card, whose time goes on behind it', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 120_000) }), {
            announcements: {
              items: [aWallAnnouncement(SERVER_START + 10_000, { countdownSeconds: 0 })],
              nextReadAtMs: SERVER_START + 15 * 60_000,
            },
          }),
        )
        expect(featured()).not.toBeNull()
        expect(card()).toBeNull()

        await advance(10_000)

        expect(card()).not.toBeNull()
        expect(featured()).not.toBeNull()
        // Drawn after it, so it covers it (the stylesheet orders them: 16 against 18).
        expect(featured()?.compareDocumentPosition(card() as Node)).toBe(
          Node.DOCUMENT_POSITION_FOLLOWING,
        )

        await advance(30_000)
        expect(card()).toBeNull()
        expect(featured()).not.toBeNull()
      })
    })

    describe('the join card', () => {
      const code = () => screen.queryByText('H7K2QM')

      it('is put away until the server’s deadline, then comes back', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ qrHiddenUntil: hiddenUntil(SERVER_START + 60_000) })),
        )
        expect(code()).not.toBeInTheDocument()

        await advance(59_999)
        expect(code()).not.toBeInTheDocument()

        await advance(1)
        expect(code()).toBeVisible()
      })

      it('comes back at the server’s second on a projector whose clock is three minutes ahead', async () => {
        await open(
          180_000,
          ROUTE,
          wallWith(remoteOf({ qrHiddenUntil: hiddenUntil(SERVER_START + 60_000) })),
        )

        await advance(59_999)
        expect(code()).not.toBeInTheDocument()
        await advance(1)

        expect(code()).toBeVisible()
      })

      it('goes away on the signal and comes back when the host shows it again', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf()),
          wallWith(remoteOf({ qrHiddenUntil: hiddenUntil(SERVER_START + 600_000) })),
          wallWith(remoteOf()),
        )
        expect(code()).toBeVisible()

        await streamSignals('wall.remoteChanged')
        await advance(300)
        expect(code()).not.toBeInTheDocument()

        await streamSignals('wall.remoteChanged')
        await advance(300)
        expect(code()).toBeVisible()
      })

      it('is not brought back by this screen’s own Q: the remote’s hiding is not that one', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ qrHiddenUntil: hiddenUntil(SERVER_START + 600_000) })),
        )

        await act(async () => {
          fireEvent.keyDown(window, { key: 'q' })
        })
        await act(async () => {
          fireEvent.keyDown(window, { key: 'q' })
        })

        expect(code()).not.toBeInTheDocument()
      })

      it('leaves this screen’s own Q with nothing to flip while the remote hides the card', async () => {
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ qrHiddenUntil: hiddenUntil(SERVER_START + 60_000) })),
        )

        await act(async () => {
          fireEvent.keyDown(window, { key: 'q' })
        })
        // The remote's deadline passes: a single Q must not have armed a second hiding behind it.
        await advance(60_000)

        expect(code()).toBeVisible()
      })

      it('is shown by a challenge that starts, whatever the remote says', async () => {
        const running: Partial<WallResponse> = {
          challenge: {
            id: 'c1',
            prompt: 'un selfie avec votre voisin',
            startedAt: new Date(SERVER_START).toISOString(),
            endsAt: new Date(SERVER_START + 120_000).toISOString(),
            state: 'running',
            answers: null,
          },
        }
        await open(
          0,
          ROUTE,
          wallWith(remoteOf({ qrHiddenUntil: hiddenUntil(SERVER_START + 600_000) })),
          wallWith(remoteOf({ qrHiddenUntil: hiddenUntil(SERVER_START + 600_000) }), running),
        )
        expect(code()).not.toBeInTheDocument()

        await streamSignals('challenge.changed')
        await advance(300)

        expect(code()).toBeVisible()
      })
    })

    describe('the key that takes the photograph off the wall', () => {
      it('is aimed at the featured photograph, the one the room sees, not the one held under it', async () => {
        vi.useRealTimers()
        const api = fakeApi({
          wall: vi.fn(async () =>
            wallWith(remoteOf({ featured: featuring('photo-3', Date.now() + 60_000) }), {
              serverNowMs: Date.now(),
            }),
          ),
          getEvent: vi.fn(async () => anEventDto({ role: 'owner' })),
        })
        renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
        await waitFor(() => expect(featured()).not.toBeNull())
        await waitFor(() => expect(api.getEvent).toHaveBeenCalled())
        await screen.findByRole('button', { name: fr.wall.panel.open })

        fireEvent.keyDown(document.body, { key: 'x' })

        await waitFor(() =>
          expect(api.moderate).toHaveBeenCalledExactlyOnceWith(
            'camille-et-sacha',
            'photo-3',
            'hide',
          ),
        )
      })
    })

    it('mounts a fresh layer for each featured photograph, so a clip starts from its first frame', async () => {
      await open(
        0,
        ROUTE,
        wallWith(remoteOf({ featured: featuring('photo-3', SERVER_START + 60_000) })),
        wallWith(remoteOf({ featured: featuring('photo-5', SERVER_START + 60_000) })),
      )
      const first = featured()

      await streamSignals('wall.remoteChanged')
      await advance(300)

      expect(featured()).not.toBe(first)
    })

    describe('a cut announcement', () => {
      it('leaves the screen at its cut, whatever time it had left', async () => {
        const cut = aWallAnnouncement(SERVER_START - 5_000, {
          countdownSeconds: 0,
          durationSeconds: 120,
          endedAt: new Date(SERVER_START + 4_000).toISOString(),
        })
        await open(
          0,
          ROUTE,
          wallWith(remoteOf(), {
            announcements: { items: [cut], nextReadAtMs: SERVER_START + 15 * 60_000 },
          }),
        )
        expect(card()).not.toBeNull()

        await advance(3_999)
        expect(card()).not.toBeNull()
        await advance(1)

        expect(card()).toBeNull()
      })

      it('is gone on the read that follows the cut', async () => {
        const showing = aWallAnnouncement(SERVER_START - 5_000, {
          countdownSeconds: 0,
          durationSeconds: 120,
        })
        await open(
          0,
          ROUTE,
          wallWith(remoteOf(), {
            announcements: { items: [showing], nextReadAtMs: SERVER_START + 15 * 60_000 },
          }),
          wallWith(remoteOf(), {
            announcements: {
              items: [{ ...showing, endedAt: new Date(SERVER_START).toISOString() }],
              nextReadAtMs: SERVER_START + 15 * 60_000,
            },
          }),
        )
        expect(card()).not.toBeNull()

        await streamSignals('announcement.changed')
        await advance(300)

        expect(card()).toBeNull()
      })
    })
  })
})
