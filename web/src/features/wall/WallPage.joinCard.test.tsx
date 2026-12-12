import { act, render, screen } from '@testing-library/react'
import { QRCodeSVG } from 'qrcode.react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fr } from '../../lib/i18n/fr'
import type { WallResponse } from '../../lib/api/dto'
import {
  aWallItem,
  aWallMission,
  aWallResponse,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { qrPatternOf } from '../../testing/qrPattern'
import { WallPage } from './WallPage'

/**
 * The invitation card's three host settings on the wall (spec 14): shown or not, how big, which
 * corner. The geometry itself is CSS (`WallPage.module.css`); what is pinned here is the decision
 * that drives it and the structure that keeps two corner occupants from ever overlapping.
 */
const ROUTE = '/e/camille-et-sacha/display'
const PATH = '/e/:slug/display'
type Card = NonNullable<WallResponse['joinCard']>

const wallWith = (card: Partial<Card>, overrides: Partial<WallResponse> = {}): WallResponse =>
  aWallResponse({
    items: [aWallItem()],
    joinCard: { visible: true, scale: 1, placement: 'bottom-end', qrOnly: false, ...card },
    ...overrides,
  })

const show = async (wall: WallResponse): Promise<HTMLElement> => {
  const api = fakeApi({ wall: vi.fn(async () => wall) })
  renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
  await screen.findByTestId('wall-slide')
  const wallElement = document.querySelector('[data-wall-layout]')
  if (!(wallElement instanceof HTMLElement)) throw new Error('no wall')
  return wallElement
}

const theCard = (): HTMLElement => {
  const card = screen.getByText('H7K2QM').closest('section, div[class*="overlay"], article')
  if (!(card instanceof HTMLElement)) throw new Error('no card')
  return card
}

const theMissions = (): HTMLElement | null =>
  screen.getByRole('heading', { name: fr.wall.missionsTitle }).closest('[class*="panel"]')

const theNotices = (): HTMLElement => {
  const region = document.querySelector(
    '[aria-live="polite"]:not([data-testid="new-photo-signal-region"])',
  )
  if (!(region instanceof HTMLElement)) throw new Error('no notices region')
  return region
}

describe('the invitation card settings on the wall (spec 14)', () => {
  it('is the card it always was when nothing is chosen, and when the server sends nothing', async () => {
    const wall = await show(wallWith({}))

    expect(wall).toHaveAttribute('data-wall-chrome', 'corner')
    expect(wall).not.toHaveAttribute('data-wall-join-corner')
    expect(wall.style.getPropertyValue('--wall-join-scale')).toBe('')
    expect(theCard()).not.toHaveAttribute('data-placement')
  })

  it('takes the defaults from an older server that sends no joinCard', async () => {
    const { joinCard: _omitted, ...older } = wallWith({})
    const wall = await show(older)

    expect(screen.getByText('H7K2QM')).toBeVisible()
    expect(wall).toHaveAttribute('data-wall-chrome', 'corner')
    expect(wall).not.toHaveAttribute('data-wall-join-corner')
    expect(theCard().parentElement).toBe(wall)
  })

  it('draws no card on a populated wall when the host switched it off, and Q has nothing to flip', async () => {
    const wall = await show(wallWith({ visible: false }))

    expect(screen.queryByText('H7K2QM')).not.toBeInTheDocument()
    expect(wall).not.toHaveAttribute('data-wall-chrome')

    await userEvent.keyboard('q')
    await userEvent.keyboard('q')
    expect(screen.queryByText('H7K2QM')).not.toBeInTheDocument()
  })

  it('keeps the large invitation of the empty wall whatever the switch says', async () => {
    const api = fakeApi({
      wall: vi.fn(async () => wallWith({ visible: false }, { items: [] })),
    })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })

    expect(await screen.findByTitle(fr.wall.qrTitle)).toBeInTheDocument()
    expect(screen.getByText('H7K2QM')).toBeVisible()
  })

  it('draws the corner card as the QR alone when the host asks for it', async () => {
    await show(wallWith({ qrOnly: true }))

    const invite = screen.getByTestId('wall-invite')
    expect(invite).toHaveAttribute('data-slot', 'corner')
    expect(invite).toHaveAttribute('data-qr-only')
    expect(screen.getByTitle(fr.wall.qrTitle)).toBeInTheDocument()
    expect(screen.queryByText('H7K2QM')).toBeNull()
  })

  it('keeps the words of the empty wall’s invitation, the QR alone or not', async () => {
    const api = fakeApi({
      wall: vi.fn(async () => wallWith({ qrOnly: true }, { items: [] })),
    })
    renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })

    expect(await screen.findByTitle(fr.wall.qrTitle)).toBeInTheDocument()
    expect(screen.getByText('H7K2QM')).toBeVisible()
  })

  it('draws neither card nor code once the evening is closed, whatever the switch says', async () => {
    await show(wallWith({ visible: true }, { acceptsGuests: false }))

    expect(screen.queryByText('H7K2QM')).not.toBeInTheDocument()
  })

  it.each([0.8, 1.15, 1.5])(
    'spreads the scale %s as the variable the card is sized from',
    async (scale) => {
      const wall = await show(wallWith({ scale }))

      // The fixture's link is short, so the floor (0.8) never lifts the host's choice here.
      expect(Number(wall.style.getPropertyValue('--wall-join-scale'))).toBe(scale === 1 ? 0 : scale)
    },
  )

  it('lifts a small scale to the readability floor of a long link, and only then', async () => {
    const longUrl = `https://app.eventslide.fr/join/${'x'.repeat(70)}`
    const wall = await show(wallWith({ scale: 0.8 }, { joinUrl: longUrl }))

    expect(Number(wall.style.getPropertyValue('--wall-join-scale') || '1')).toBe(1)
  })

  it.each(['bottom-start', 'top-start', 'top-end'] as const)(
    'names the corner %s so the reservation follows its side',
    async (placement) => {
      const wall = await show(wallWith({ placement }))

      expect(wall).toHaveAttribute('data-wall-join-corner', placement)
      expect(theCard()).toHaveAttribute('data-placement', placement)
    },
  )

  it('encodes the server link, level M, with a quiet zone of 4, whatever the size or the corner', async () => {
    const url = aWallResponse().joinUrl as string
    const reference = (value: string) => {
      const { container, unmount } = render(<QRCodeSVG value={value} level="M" marginSize={4} />)
      const pattern = qrPatternOf(container)
      const viewBox = container.querySelector('svg')?.getAttribute('viewBox')
      unmount()
      return { pattern, viewBox }
    }
    const wanted = reference(url)

    for (const card of [
      { scale: 1.5, placement: 'top-start' },
      { scale: 0.8, placement: 'bottom-start' },
    ] as const) {
      const { unmount } = renderWithProviders(<WallPage />, {
        api: fakeApi({ wall: vi.fn(async () => wallWith(card)) }),
        route: ROUTE,
        path: PATH,
      })
      await screen.findByTestId('wall-slide')
      const qr = screen.getByTitle(fr.wall.qrTitle).closest('svg') as SVGElement

      expect(qrPatternOf(qr.parentElement as HTMLElement)).toBe(wanted.pattern)
      expect(qr.getAttribute('viewBox')).toBe(wanted.viewBox)
      expect(wanted.pattern).not.toBe(reference(window.location.origin + '/join/H7K2QM').pattern)
      unmount()
    }
  })

  describe('the top corners are columns, the card first (rule 8)', () => {
    it('stacks the missions under a top-start card, in the same column', async () => {
      await show(wallWith({ placement: 'top-start' }, { missions: [aWallMission()] }))

      const column = theCard().parentElement
      const missions = theMissions()

      expect(column).toContainElement(missions)
      expect(column?.firstElementChild).toBe(theCard())
    })

    it('stacks the notices under a top-end card, in the same column', async () => {
      await show(wallWith({ placement: 'top-end' }))

      const column = theCard().parentElement

      expect(theNotices().parentElement).toBe(column)
      expect(column?.firstElementChild).toBe(theCard())
    })

    it('leaves the card and the notices where they always were for the other corners', async () => {
      for (const placement of ['bottom-end', 'bottom-start'] as const) {
        const { unmount } = renderWithProviders(<WallPage />, {
          api: fakeApi({
            wall: vi.fn(async () => wallWith({ placement }, { missions: [aWallMission()] })),
          }),
          route: ROUTE,
          path: PATH,
        })
        await screen.findByTestId('wall-slide')

        // No corner column was made for them; the missions have the spotlight's own column, and a
        // bottom-start card goes to its foot (the missions' place, 03/12).
        const root = document.querySelector('[data-wall-layout]')
        const missionColumn = screen.getByTestId('wall-mission-column')
        expect(theNotices().parentElement).toBe(root)
        expect(missionColumn).toContainElement(theMissions())
        if (placement === 'bottom-end') expect(theCard().parentElement).toBe(root)
        else expect(missionColumn.lastElementChild).toContainElement(theCard())
        unmount()
      }
    })

    it('keeps the missions and the notices on a wall with its card switched off, in either corner', async () => {
      await show(
        wallWith({ visible: false, placement: 'top-start' }, { missions: [aWallMission()] }),
      )

      expect(screen.getByTestId('wall-mission-column')).toContainElement(theMissions())
      expect(theNotices().parentElement).toBe(document.querySelector('[data-wall-layout]'))
    })
  })

  describe('the spotlight’s mission column (the missions’ place, 03/12)', () => {
    it('gives the prompts the start side of the screen, and draws no panel over the photograph', async () => {
      const wall = await show(wallWith({}, { missions: [aWallMission()] }))

      // The attribute is what moves the caption and the controls past the column; nothing is measured
      // here, and an unmeasured wall keeps the whole list (`missionPlace.ts`).
      expect(wall).toHaveAttribute('data-wall-missions', 'wings')
      expect(screen.getByTestId('wall-mission-column')).toContainElement(theMissions())
      expect(screen.getAllByRole('heading', { name: fr.wall.missionsTitle })).toHaveLength(1)
    })

    it('reserves nothing on a wall whose host set no prompts', async () => {
      const wall = await show(wallWith({}))

      expect(wall).not.toHaveAttribute('data-wall-missions')
      expect(screen.queryByTestId('wall-mission-column')).not.toBeInTheDocument()
    })

    it('keeps the column when the host puts the join reminder away', async () => {
      const wall = await show(wallWith({}, { missions: [aWallMission({ prompt: 'un selfie' })] }))

      await userEvent.keyboard('q')

      expect(wall).toHaveAttribute('data-wall-missions', 'wings')
      expect(screen.getByTestId('wall-mission-column')).toHaveTextContent('un selfie')
    })

    describe('the photograph stays centred, and the column changes shape around it (08/12)', () => {
      const screenSize = { width: window.innerWidth, height: window.innerHeight }
      const setScreen = (width: number, height: number): void => {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: height })
      }

      beforeEach(() => {
        // A 1920x1080 wall whose column reaches 525 px from the start edge (4 %, 26rem, 2rem): what a
        // browser lays out, and what jsdom cannot.
        setScreen(1920, 1080)
        const real = HTMLElement.prototype.getBoundingClientRect
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
          this: HTMLElement,
        ) {
          if (!this.matches('[class*="probe"]')) return real.call(this)
          return {
            x: 77,
            y: 0,
            left: 77,
            top: 0,
            right: 525,
            bottom: 0,
            width: 448,
            height: 0,
            toJSON: () => ({}),
          }
        })
      })

      afterEach(() => {
        vi.restoreAllMocks()
        setScreen(screenSize.width, screenSize.height)
      })

      const missionsOn = (item: ReturnType<typeof aWallItem>): WallResponse =>
        wallWith({}, { items: [item], missions: [aWallMission({ prompt: 'un selfie' })] })

      it('stands the whole list beside a portrait photograph, in its letterbox', async () => {
        const wall = await show(missionsOn(aWallItem({ width: 3000, height: 4000 })))

        expect(wall).toHaveAttribute('data-wall-missions', 'wings')
        expect(screen.getByTestId('wall-mission-fold')).toHaveAttribute(
          'data-mission-place',
          'wings',
        )
      })

      it('folds the list into the corner over a landscape photograph, which keeps its full size', async () => {
        const wall = await show(missionsOn(aWallItem({ width: 1600, height: 1067 })))

        expect(wall).toHaveAttribute('data-wall-missions', 'folded')
        expect(screen.getByTestId('wall-mission-fold')).toHaveAttribute(
          'data-mission-place',
          'folded',
        )
        // One prompt in the folded card, hidden from the accessibility tree: the list, still mounted for
        // the movement back, stays the one statement of the prompts.
        expect(screen.getByTestId('wall-mission-folded')).toHaveAttribute('aria-hidden', 'true')
        expect(screen.getByTestId('wall-mission-folded')).toHaveTextContent('un selfie')
        expect(screen.getAllByRole('heading', { name: fr.wall.missionsTitle })).toHaveLength(1)
      })

      it('unfolds again when the screen grows wide enough beside the same photograph', async () => {
        setScreen(1440, 1080)
        const wall = await show(missionsOn(aWallItem({ width: 1000, height: 1000 })))
        expect(wall).toHaveAttribute('data-wall-missions', 'folded')

        // A square photograph on 2560x1080 leaves 740 px each side: room for the 525 px column.
        act(() => {
          setScreen(2560, 1080)
          window.dispatchEvent(new Event('resize'))
        })

        expect(wall).toHaveAttribute('data-wall-missions', 'wings')
      })
    })
  })

  describe('a layout that gives the invitation a place of its own (joinSlot.ts)', () => {
    const showOn = async (layout: string, wall: WallResponse): Promise<HTMLElement> => {
      const api = fakeApi({ wall: vi.fn(async () => wall) })
      renderWithProviders(<WallPage />, { api, route: `${ROUTE}?layout=${layout}`, path: PATH })
      await screen.findAllByTestId('wall-slide')
      const wallElement = document.querySelector('[data-wall-layout]')
      if (!(wallElement instanceof HTMLElement)) throw new Error('no wall')
      return wallElement
    }

    it('draws it inside the layout, and reserves no corner around it', async () => {
      const wall = await showOn('polaroid', wallWith({}))

      const invite = screen.getByTestId('wall-invite')
      expect(invite).toHaveAttribute('data-slot', 'print')
      expect(invite.parentElement).not.toBe(wall)
      expect(wall).not.toHaveAttribute('data-wall-chrome')
      expect(screen.getAllByText('H7K2QM')).toHaveLength(1)
    })

    it('ignores a top corner: nothing is stacked over the notices, and the missions ride in the slot', async () => {
      const wall = await showOn(
        'mosaic',
        wallWith({ placement: 'top-end' }, { missions: [aWallMission()] }),
      )

      expect(wall).not.toHaveAttribute('data-wall-join-corner')
      expect(theNotices().parentElement).toBe(wall)
      // The missions' place (03/12): inside the invitation, so there is no panel to stack anything over.
      expect(screen.queryByRole('heading', { name: fr.wall.missionsTitle })).toBeNull()
      expect(screen.getByTestId('wall-invite')).toHaveAttribute('data-slot', 'tile')
      expect(screen.getByTestId('wall-invite')).toContainElement(
        screen.getByTestId('wall-mission-turn'),
      )
    })

    it('spreads the host’s scale, so the QR is the same size there as in the corner', async () => {
      const wall = await showOn('split', wallWith({ scale: 1.3 }))

      expect(Number(wall.style.getPropertyValue('--wall-join-scale'))).toBe(1.3)
    })

    it.each(['mosaic', 'collage', 'polaroid', 'clothesline', 'filmstrip', 'split'])(
      'keeps the words in the %s’s own place, the QR alone being the spotlight’s',
      async (layout) => {
        await showOn(layout, wallWith({ qrOnly: true }))

        const invite = screen.getByTestId('wall-invite')
        expect(invite).not.toHaveAttribute('data-qr-only')
        expect(invite).toContainElement(screen.getByTitle(fr.wall.qrTitle))
        expect(screen.getByText('H7K2QM')).toBeVisible()
      },
    )

    it('is put away by Q like the corner card', async () => {
      await showOn('clothesline', wallWith({}))

      await userEvent.keyboard('q')

      expect(screen.queryByTestId('wall-invite')).not.toBeInTheDocument()
    })

    it('draws nothing in the layout when the host switched the card off', async () => {
      await showOn('filmstrip', wallWith({ visible: false }))

      expect(screen.queryByTestId('wall-invite')).not.toBeInTheDocument()
    })

    describe('with the invitation away, the prompts still ride in the layout’s place (front audit, leftovers)', () => {
      // The corner panel was the fallback here and lay over the photographs of all six layouts at
      // 1280×720: the place the layout made for the invitation is kept, and carries the prompt alone.
      const LAYOUTS = [
        'mosaic',
        'collage',
        'polaroid',
        'clothesline',
        'filmstrip',
        'split',
      ] as const

      const expectPromptInPlace = (): void => {
        expect(screen.queryByRole('heading', { name: fr.wall.missionsTitle })).toBeNull()
        const place = screen.getByTestId('wall-invite')
        expect(place).toContainElement(screen.getByTestId('wall-mission-turn'))
        expect(screen.queryByText('H7K2QM')).toBeNull()
        expect(screen.queryByTitle(fr.wall.qrTitle)).toBeNull()
        expect(screen.queryByRole('button', { name: fr.wall.dismissJoinCard })).toBeNull()
      }

      it.each(LAYOUTS)('keeps it in the %s after Q', async (layout) => {
        await showOn(layout, wallWith({}, { missions: [aWallMission()] }))
        expect(screen.getByTestId('wall-invite')).toBeInTheDocument()

        await userEvent.keyboard('q')

        expectPromptInPlace()
      })

      it.each(LAYOUTS)('keeps it in the %s when the host switched the card off', async (layout) => {
        await showOn(layout, wallWith({ visible: false }, { missions: [aWallMission()] }))

        expectPromptInPlace()
      })

      it('draws no place at all when there is no prompt to carry', async () => {
        await showOn('polaroid', wallWith({ visible: false }))

        expect(screen.queryByTestId('wall-invite')).not.toBeInTheDocument()
      })
    })
  })
})
