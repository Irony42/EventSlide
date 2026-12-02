import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useRef, useState } from 'react'
import { fr } from '../../lib/i18n/fr'
import { renderWithProviders } from '../../testing/renderWithProviders'
import { GuidedTour, type TourStep } from './GuidedTour'

const STEPS: readonly TourStep[] = [
  { id: 'welcome', targets: [], title: 'Bienvenue', body: 'Un tour ?' },
  { id: 'card', targets: ['card'], title: 'La carte', body: 'Ce qui compte.' },
  { id: 'gone', targets: ['nowhere'], title: 'Absente', body: 'Pas sur cette page.' },
  { id: 'tiles', targets: ['a', 'b'], title: 'Les tuiles', body: 'Deux gestes.' },
]

function Page({
  steps = STEPS,
  onFinish = () => undefined,
  onDismiss = () => undefined,
}: {
  readonly steps?: readonly TourStep[]
  readonly onFinish?: () => void
  readonly onDismiss?: () => void
}) {
  const [open, setOpen] = useState(false)
  const back = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={back} type="button" onClick={() => setOpen(true)}>
        Visite
      </button>
      <section data-tour="card">Carte</section>
      <a data-tour="a" href="#a">
        A
      </a>
      <a data-tour="b" href="#b">
        B
      </a>
      <GuidedTour
        open={open}
        steps={steps}
        onFinish={() => {
          onFinish()
          setOpen(false)
        }}
        onDismiss={() => {
          onDismiss()
          setOpen(false)
        }}
        returnFocusRef={back}
      />
    </>
  )
}

/** The tour shows a step once it has been measured, on the next frame. */
const shown = (name: string) => screen.findByRole('dialog', { name })

const press = async (name: string) => {
  await userEvent.click(await screen.findByRole('button', { name }))
}

const start = async () => {
  await press('Visite')
  return shown('Bienvenue')
}

/**
 * jsdom lays nothing out, so every box is empty and no step would have a visible region. A box is
 * given to each element that is not `display: none`, at the height `data-y` says (200 by default).
 */
const layOut = (viewport: { width: number; height: number }) => {
  vi.stubGlobal('innerWidth', viewport.width)
  vi.stubGlobal('innerHeight', viewport.height)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const hidden = this.closest<HTMLElement>('[data-hidden]') !== null
    const top = Number(this.dataset['y'] ?? 200)
    return (
      hidden ? { top: 0, left: 0, width: 0, height: 0 } : { top, left: 20, width: 100, height: 40 }
    ) as DOMRect
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
}

beforeEach(() => layOut({ width: 375, height: 800 }))
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('GuidedTour', () => {
  it('opens on a welcome that offers the tour or later, with no step count', async () => {
    renderWithProviders(<Page />)

    const tour = await start()

    expect(tour).toHaveAccessibleDescription('Un tour ?')
    expect(within(tour).getByRole('button', { name: fr.ui.tourLater })).toBeVisible()
    await waitFor(() =>
      expect(within(tour).getByRole('button', { name: fr.ui.tourStart })).toHaveFocus(),
    )
    expect(within(tour).queryByText(/Étape/)).toBeNull()
  })

  it('counts the steps that light something, and leaves out one whose region is not on the page', async () => {
    renderWithProviders(<Page />)
    await start()

    await press(fr.ui.tourStart)
    await shown('La carte')
    expect(screen.getByText(fr.ui.tourStep(1, 2))).toBeVisible()

    await press(fr.ui.tourNext)
    // "Absente" names no element on this page, so the next stop is the tiles.
    await shown('Les tuiles')
    expect(screen.getByText(fr.ui.tourStep(2, 2))).toBeVisible()
  })

  it('goes back a step', async () => {
    renderWithProviders(<Page />)
    await start()
    await press(fr.ui.tourStart)
    await shown('La carte')

    await press(fr.ui.tourPrevious)

    expect(await shown('Bienvenue')).toBeVisible()
  })

  it('finishes on the last step, with no way to skip what is already over', async () => {
    const onFinish = vi.fn()
    const onDismiss = vi.fn()
    renderWithProviders(<Page onFinish={onFinish} onDismiss={onDismiss} />)
    await start()
    await press(fr.ui.tourStart)
    await shown('La carte')
    await press(fr.ui.tourNext)
    await shown('Les tuiles')

    expect(screen.queryByRole('button', { name: fr.ui.tourSkip })).toBeNull()
    await press(fr.ui.tourFinish)

    expect(onFinish).toHaveBeenCalledOnce()
    expect(onDismiss).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('is left by "Plus tard", by "Passer" and by Escape, and gives focus back', async () => {
    const onDismiss = vi.fn()
    renderWithProviders(<Page onDismiss={onDismiss} />)

    await start()
    await press(fr.ui.tourLater)
    expect(screen.getByRole('button', { name: 'Visite' })).toHaveFocus()

    await start()
    await press(fr.ui.tourStart)
    await shown('La carte')
    await press(fr.ui.tourSkip)

    await start()
    await userEvent.keyboard('{Escape}')

    expect(onDismiss).toHaveBeenCalledTimes(3)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('moves with the arrow keys', async () => {
    renderWithProviders(<Page />)
    await start()

    await userEvent.keyboard('{ArrowRight}')
    expect(await shown('La carte')).toBeVisible()

    await userEvent.keyboard('{ArrowLeft}')
    expect(await shown('Bienvenue')).toBeVisible()
  })

  it('keeps Tab inside the bubble', async () => {
    renderWithProviders(<Page />)
    await start()
    await press(fr.ui.tourStart)
    const tour = await shown('La carte')

    for (let pressed = 0; pressed < 5; pressed += 1) {
      await userEvent.tab()
      expect(tour).toContainElement(document.activeElement as HTMLElement)
    }
  })

  it('lays the tour over the whole page, outside the page’s own tree', async () => {
    renderWithProviders(
      <>
        <button type="button" data-tour="card">
          Ouvrir aux invités
        </button>
        <GuidedTour open steps={STEPS} onFinish={() => undefined} onDismiss={() => undefined} />
      </>,
    )

    await shown('Bienvenue')

    // A child of the document's body, so no transform or overflow of the page clips or moves it,
    // and its layer (`position: fixed; inset: 0`) is what a click on the page lands on.
    expect(screen.getByTestId('guided-tour').parentElement).toBe(document.body)
  })

  it('leaves out a step whose region is in the page but has no box, as a menu hidden at this width', async () => {
    renderWithProviders(
      <>
        <aside data-hidden>
          <a data-tour="side" href="#side">
            Menu latéral
          </a>
        </aside>
        <nav data-tour="tabs">Onglets</nav>
        <GuidedTour
          open
          steps={[
            { id: 'welcome', targets: [], title: 'Bienvenue', body: 'Un tour ?' },
            { id: 'side', targets: ['side'], title: 'Le menu', body: 'Sur laptop.' },
            { id: 'tabs', targets: ['tabs'], title: 'Les onglets', body: 'Sur téléphone.' },
          ]}
          onFinish={() => undefined}
          onDismiss={() => undefined}
        />
      </>,
    )
    await shown('Bienvenue')

    await press(fr.ui.tourStart)

    // The menu is skipped, not shown on a dimmed screen with nothing lit; and the count agrees.
    await shown('Les onglets')
    expect(screen.getByText(fr.ui.tourStep(1, 1))).toBeVisible()
    expect(screen.queryByRole('dialog', { name: 'Le menu' })).toBeNull()
  })

  it('finds an element by any of the names it carries', async () => {
    renderWithProviders(
      <>
        <a data-tour="moments during" href="#x">
          Soirée
        </a>
        <GuidedTour
          open
          steps={[{ id: 'during', targets: ['during'], title: 'Soirée', body: 'Ici.' }]}
          onFinish={() => undefined}
          onDismiss={() => undefined}
        />
      </>,
    )

    expect(await shown('Soirée')).toBeVisible()
  })

  it.each([
    ['in the lower half of the screen', 740, 'top', 'top'],
    ['in the upper half of the screen', 120, 'bottom', 'bottom'],
  ] as const)(
    'on a phone, puts the sheet on the side away from a region %s, pointing at it',
    async (_where, y, sheet, side) => {
      renderWithProviders(
        <>
          <nav data-tour="tabs" data-y={y}>
            Onglets
          </nav>
          <GuidedTour
            open
            steps={[{ id: 'tabs', targets: ['tabs'], title: 'Les onglets', body: 'Ici.' }]}
            onFinish={() => undefined}
            onDismiss={() => undefined}
          />
        </>,
      )

      const tour = await shown('Les onglets')

      expect(tour).toHaveAttribute('data-sheet', sheet)
      expect(tour).toHaveAttribute('data-side', side)
    },
  )
})
