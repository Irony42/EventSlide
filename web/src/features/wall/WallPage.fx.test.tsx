import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { drawnBoxes, type Reach } from '../../lib/particles/ambiances/confine'
import { fr } from '../../lib/i18n/fr'
import {
  aWallItem,
  aWallRemote,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { useFakeAnimate } from '../../testing/fakeAnimate'
import { WallPage } from './WallPage'
import {
  ROUTE,
  PATH,
  aPopulatedWall,
  prefersReducedMotion,
  streamSignals,
  theWall,
  useWallPageEnvironment,
  wallSequence,
} from './testing/wallPageHarness'

const themed = (ambiance: string) => ({ accentHue: 80, fonts: 'sans', frame: 'soft', ambiance })

const wallOf = (ambiance: string, extra = {}) =>
  aPopulatedWall({ theme: themed(ambiance) as never, ...extra })

const ambientLayer = (): HTMLElement | null => theWall().querySelector('[data-fx-layer="ambient"]')
const burstLayer = (): HTMLElement | null => theWall().querySelector('[data-fx-layer="burst"]')

const NINE = [
  'eventslide',
  'guinguette',
  'riviera',
  'champs',
  'bivouac',
  'cabaret',
  'noces',
  'billetdoux',
  'sortilege',
] as const

describe('WallPage, the wall effects (the festive four and the nine « wahou » ambiances)', () => {
  useWallPageEnvironment()
  const animations = useFakeAnimate()

  it.each(['veillee', 'flocons', 'minuit', 'champagne', ...NINE])(
    'draws the ambient layer of %s behind the photographs',
    async (ambiance) => {
      const api = fakeApi({ wall: wallSequence(wallOf(ambiance)) })
      renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
      await screen.findByTestId('wall-slide')

      const layer = ambientLayer()
      expect(layer).toHaveAttribute('data-fx-ambiance', ambiance)
      expect(layer).toHaveAttribute('data-fx-level', 'full')
      await waitFor(() => expect(ambientLayer()!.children.length).toBeGreaterThan(0))
      // It comes before the layouts in the DOM, so it paints under the photographs.
      const slide = screen.getByTestId('wall-slide')
      expect(layer!.compareDocumentPosition(slide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    },
  )

  it('draws nothing for a custom look; an unthemed event wears the EventSlide decor', async () => {
    const api = fakeApi({ wall: wallSequence(wallOf('custom')) })
    const { unmount } = renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')
    expect(ambientLayer()).toBeNull()
    expect(burstLayer()).toBeNull()
    unmount()

    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence(aPopulatedWall()) }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    expect(ambientLayer()).toHaveAttribute('data-fx-ambiance', 'eventslide')
  })

  it('draws nothing while the slideshow is frozen, so a still frame stays still', async () => {
    const api = fakeApi({ wall: wallSequence(wallOf('minuit', { slideIntervalMs: 0 })) })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')

    expect(ambientLayer()).toBeNull()
    expect(burstLayer()).toBeNull()
    expect(animations.started).toHaveLength(0)
  })

  it('draws nothing on a wall opened with ?e2e_fx=off, though it advances', async () => {
    const api = fakeApi({ wall: wallSequence(wallOf('minuit')) })
    renderWithProviders(<WallPage />, { api, route: `${ROUTE}?e2e_fx=off`, path: PATH })
    await screen.findByTestId('wall-slide')

    expect(ambientLayer()).toBeNull()
    expect(burstLayer()).toBeNull()
    expect(document.querySelector('[data-fx-ambient]')).toBeNull()
  })

  it('moves nothing under reduced motion: a still decor, no burst layer', async () => {
    prefersReducedMotion()
    const api = fakeApi({ wall: wallSequence(wallOf('flocons')) })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')

    expect(ambientLayer()).toHaveAttribute('data-fx-level', 'static')
    expect(burstLayer()).toBeNull()
    expect(animations.started).toHaveLength(0)
  })

  it('plays a burst in front when new photographs reach the wall, host switch or not', async () => {
    const first = aWallItem({ id: 'photo-1' })
    const second = aWallItem({ id: 'photo-2' })
    const api = fakeApi({
      wall: wallSequence(
        wallOf('minuit', { souvenirCount: 1, items: [first] }),
        wallOf('minuit', { revision: 'rev-2', souvenirCount: 2, items: [second, first] }),
      ),
    })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')
    expect(burstLayer()).not.toHaveAttribute('data-fx-bursts')

    await streamSignals('photo.moderated')

    await waitFor(() => expect(burstLayer()).toHaveAttribute('data-fx-bursts', '1'))
    expect(burstLayer()!.children.length).toBeGreaterThan(0)
  })

  it('aims the burst of a mosaic at the tile of the photograph that just arrived, not the first one', async () => {
    // Two tiles on a 1280 x 720 wall (jsdom lays out nothing: the rectangles are the stylesheet's job).
    const tiles: Record<string, Reach> = {
      'photo-1': { left: 40, top: 40, right: 420, bottom: 340 },
      'photo-2': { left: 450, top: 40, right: 830, bottom: 340 },
    }
    const rect = (r: Reach): DOMRect =>
      ({ ...r, x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top }) as DOMRect
    const layout = vi.spyOn(Element.prototype, 'getBoundingClientRect')
    layout.mockImplementation(function (this: Element) {
      if (this.matches('[data-fx-layer="burst"]'))
        return rect({ left: 0, top: 0, right: 1280, bottom: 720 })
      // A tile and its picture fill the tile’s place; anything else in it (a caption) is not laid out.
      const painted = this.matches('[data-photo-id], [data-photo-id] img, [data-photo-id] video')
      const id = this.closest<HTMLElement>('[data-photo-id]')?.dataset['photoId']
      const tile = !painted || id === undefined ? undefined : tiles[id]
      return rect(tile ?? { left: 0, top: 0, right: 0, bottom: 0 })
    })
    try {
      const first = aWallItem({ id: 'photo-1' })
      const second = aWallItem({ id: 'photo-2' })
      const mosaic = { layout: 'mosaic' as const, layoutChosen: true }
      const api = fakeApi({
        wall: wallSequence(
          wallOf('minuit', { ...mosaic, souvenirCount: 1, items: [first] }),
          // The newcomer is the second tile: the first one in the page is the photograph already there.
          wallOf('minuit', {
            ...mosaic,
            revision: 'rev-2',
            souvenirCount: 2,
            items: [first, second],
          }),
        ),
      })
      renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
      await screen.findByTestId('wall-slide')
      const animate = vi.spyOn(HTMLElement.prototype, 'animate')

      await streamSignals('photo.moderated')
      await waitFor(() => expect(burstLayer()).toHaveAttribute('data-fx-bursts', '1'))
      expect(document.querySelector('[data-photo-id="photo-2"]')).not.toBeNull()
      expect(document.querySelector('[data-wall-layout]')).toHaveAttribute(
        'data-wall-layout',
        'mosaic',
      )

      const drawn = animate.mock.calls.flatMap(([keyframes], i) => {
        const node = animate.mock.contexts[i] as HTMLElement
        if (!burstLayer()!.contains(node)) return []
        return [drawnBoxes(node, keyframes as Keyframe[]) ?? []]
      })
      const within = (box: Reach, tile: Reach): boolean =>
        box.left >= tile.left &&
        box.right <= tile.right &&
        box.top >= tile.top &&
        box.bottom <= tile.bottom
      const overlaps = (box: Reach, tile: Reach): boolean =>
        Math.min(box.right, tile.right) > Math.max(box.left, tile.left) &&
        Math.min(box.bottom, tile.bottom) > Math.max(box.top, tile.top)
      expect(drawn.length).toBeGreaterThan(0)
      expect(
        drawn.some((boxes) => boxes.length > 0 && boxes.every((b) => within(b, tiles['photo-2']!))),
      ).toBe(true)
      expect(drawn.flat().filter((b) => overlaps(b, tiles['photo-1']!))).toEqual([])
      animate.mockRestore()
    } finally {
      layout.mockRestore()
    }
  })
})

describe('WallPage, « never two garlands »', () => {
  useWallPageEnvironment()
  useFakeAnimate()

  const garland = (): string | null => theWall().getAttribute('data-fx-garland')

  it.each(['veillee', 'guinguette'])(
    'hides the static garland of %s while its animated string is mounted',
    async (ambiance) => {
      renderWithProviders(<WallPage />, {
        api: fakeApi({ wall: wallSequence(wallOf(ambiance)) }),
        route: ROUTE,
        path: PATH,
      })
      await screen.findByTestId('wall-slide')

      expect(theWall()).toHaveAttribute('data-fx-ambient', 'true')
      expect(garland()).toBe('hidden')
    },
  )

  it('brings it back when the wall is frozen (fx off), so the wall is never bare', async () => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence(wallOf('veillee', { slideIntervalMs: 0 })) }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')

    expect(theWall()).not.toHaveAttribute('data-fx-ambient')
    expect(garland()).toBeNull()
  })

  it.each(['flocons', 'minuit', 'champagne', ...NINE.filter((key) => key !== 'guinguette')])(
    'leaves the static garland of %s alone: it has not opted in',
    async (ambiance) => {
      renderWithProviders(<WallPage />, {
        api: fakeApi({ wall: wallSequence(wallOf(ambiance)) }),
        route: ROUTE,
        path: PATH,
      })
      await screen.findByTestId('wall-slide')

      expect(theWall()).toHaveAttribute('data-fx-ambient', 'true')
      expect(garland()).toBeNull()
    },
  )
})

describe('WallPage, the midnight moment rehearsal (?moment=essai)', () => {
  useWallPageEnvironment()
  useFakeAnimate()

  const moment = (): HTMLElement | null => theWall().querySelector('[data-wall-moment]')
  const rehearsal = `${ROUTE}?moment=essai`

  it.each([
    ['minuit', 'newYear'],
    ['champagne', 'newYear'],
    ['veillee', 'christmas'],
    ['flocons', 'christmas'],
  ])('plays the moment of %s at once', async (ambiance, kind) => {
    const api = fakeApi({ wall: wallSequence(wallOf(ambiance)) })
    renderWithProviders(<WallPage />, { api, route: rehearsal, path: PATH })
    await screen.findByTestId('wall-slide')

    await waitFor(() => expect(moment()).toHaveAttribute('data-wall-moment', kind))
  })

  it('plays nothing without the parameter, off the date', async () => {
    const api = fakeApi({ wall: wallSequence(wallOf('minuit')) })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')
    expect(moment()).toBeNull()
  })

  it('plays nothing for another ambiance, nor while the slideshow is frozen', async () => {
    const other = fakeApi({ wall: wallSequence(wallOf('champs')) })
    const first = renderWithProviders(<WallPage />, { api: other, route: rehearsal, path: PATH })
    await screen.findByTestId('wall-slide')
    expect(moment()).toBeNull()
    first.unmount()

    const frozen = fakeApi({ wall: wallSequence(wallOf('minuit', { slideIntervalMs: 0 })) })
    renderWithProviders(<WallPage />, { api: frozen, route: rehearsal, path: PATH })
    await screen.findByTestId('wall-slide')
    expect(moment()).toBeNull()
  })

  it('shows the words without moving anything under reduced motion', async () => {
    prefersReducedMotion()
    const api = fakeApi({ wall: wallSequence(wallOf('minuit')) })
    renderWithProviders(<WallPage />, { api, route: rehearsal, path: PATH })
    await screen.findByTestId('wall-slide')

    await waitFor(() => expect(moment()).toHaveAttribute('data-fx-level', 'static'))
    expect(moment()!.querySelector('[data-fx-layer="moment"]')!.children).toHaveLength(0)
  })
})

describe('WallPage, the moments of the nine ambiances', () => {
  useWallPageEnvironment()
  useFakeAnimate()

  const moment = (): HTMLElement | null => theWall().querySelector('[data-wall-moment]')
  const rehearsal = `${ROUTE}?moment=essai`
  const playing = (kind: string, ambiance = 'noces') =>
    wallOf(ambiance, {
      momentEnabled: true,
      remote: aWallRemote({
        moment: {
          kind,
          startedAt: new Date(Date.now() - 1_000).toISOString(),
          until: new Date(Date.now() + 15_000).toISOString(),
        },
      }),
    })

  it.each([
    ['guinguette', 'tournee'],
    ['riviera', 'sante'],
    ['noces', 'maries'],
    ['cabaret', 'rideau'],
    ['bivouac', 'feu'],
    ['sortilege', 'halloween'],
    ['billetdoux', 'valentine'],
  ])('rehearses the moment of %s with ?moment=essai', async (ambiance, kind) => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence(wallOf(ambiance)) }),
      route: rehearsal,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(moment()).toHaveAttribute('data-wall-moment', kind))
  })

  it('rehearses even with the setting off, but plays nothing by itself', async () => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence(wallOf('noces', { momentEnabled: false })) }),
      route: rehearsal,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(moment()).toHaveAttribute('data-wall-moment', 'maries'))
  })

  it('plays what the remote launched, from its instant, with no parameter', async () => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence(playing('maries')) }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(moment()).toHaveAttribute('data-wall-moment', 'maries'))
  })

  it('plays nothing the remote launched when the setting is off', async () => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence({ ...playing('maries'), momentEnabled: false }) }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    expect(moment()).toBeNull()
  })

  it('ignores a moment of another ambiance than the wall’s', async () => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence(playing('feu', 'noces')) }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    expect(moment()).toBeNull()
  })

  it('plays nothing on a frozen wall, even one the remote launched', async () => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence({ ...playing('maries'), slideIntervalMs: 0 }) }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    expect(moment()).toBeNull()
  })

  it('plays the host’s moment on a wall the host paused, as he asked for it', async () => {
    renderWithProviders(<WallPage />, {
      api: fakeApi({
        wall: wallSequence(
          wallOf('noces', {
            remote: aWallRemote({
              paused: true,
              moment: {
                kind: 'maries',
                startedAt: new Date(Date.now() - 1_000).toISOString(),
                until: new Date(Date.now() + 15_000).toISOString(),
              },
            }),
          }),
        ),
      }),
      route: ROUTE,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(moment()).toHaveAttribute('data-wall-moment', 'maries'))
  })

  it('moves nothing under reduced motion: the words alone', async () => {
    prefersReducedMotion()
    renderWithProviders(<WallPage />, {
      api: fakeApi({ wall: wallSequence(wallOf('noces')) }),
      route: rehearsal,
      path: PATH,
    })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(moment()).toHaveAttribute('data-fx-level', 'static'))
    expect(moment()).toHaveTextContent(fr.wall.moments.title.maries)
  })
})
