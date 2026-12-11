import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { aWallItem, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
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

describe('WallPage, the festive effects (minuit, champagne, veillee, flocons)', () => {
  useWallPageEnvironment()
  const animations = useFakeAnimate()

  it.each(['veillee', 'flocons', 'minuit', 'champagne'])(
    'draws the ambient layer of %s behind the photographs',
    async (ambiance) => {
      const api = fakeApi({ wall: wallSequence(wallOf(ambiance)) })
      renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
      await screen.findByTestId('wall-slide')

      const layer = ambientLayer()
      expect(layer).toHaveAttribute('data-fx-ambiance', ambiance)
      expect(layer).toHaveAttribute('data-fx-level', 'full')
      expect(layer!.children.length).toBeGreaterThan(0)
      // It comes before the layouts in the DOM, so it paints under the photographs.
      const slide = screen.getByTestId('wall-slide')
      expect(layer!.compareDocumentPosition(slide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    },
  )

  it('draws nothing for the other ambiances, nor for an unthemed event', async () => {
    const api = fakeApi({ wall: wallSequence(wallOf('guinguette')) })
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
    expect(ambientLayer()).toBeNull()
  })

  it('draws nothing while the slideshow is frozen, so a still frame stays still', async () => {
    const api = fakeApi({ wall: wallSequence(wallOf('minuit', { slideIntervalMs: 0 })) })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
    await screen.findByTestId('wall-slide')

    expect(ambientLayer()).toBeNull()
    expect(burstLayer()).toBeNull()
    expect(animations.started).toHaveLength(0)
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
    const other = fakeApi({ wall: wallSequence(wallOf('guinguette')) })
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
