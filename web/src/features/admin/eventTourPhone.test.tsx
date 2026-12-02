import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GuidedTour } from '../../design-system/components/GuidedTour'
import { fr } from '../../lib/i18n/fr'
import { renderWithProviders } from '../../testing/renderWithProviders'
import { eventTourSteps, type EventTourFacts } from './eventTour'

/** A phone: the side menu is `display: none` (no box), the tab bar and the card's tiles are shown. */
beforeEach(() => {
  vi.stubGlobal('innerWidth', 375)
  vi.stubGlobal('innerHeight', 800)
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    return (
      this.closest('[data-hidden]') !== null
        ? { top: 0, left: 0, width: 0, height: 0 }
        : { top: 100, left: 20, width: 100, height: 40 }
    ) as DOMRect
  })
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(300)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const facts = (status: EventTourFacts['status']): EventTourFacts => ({
  name: 'Camille & Sacha',
  status,
  role: 'owner',
  moderation: 'manual',
})

/** The titles a person reads, going through the tour of this page on a phone. */
const walk = async (status: EventTourFacts['status'], tilesInCard: boolean): Promise<string[]> => {
  renderWithProviders(
    <>
      <main>
        <section data-tour="now">Maintenant</section>
        <section data-tour="access">Accès</section>
        <div data-tour="lifecycle">
          <button type="button">Cycle</button>
        </div>
        {tilesInCard ? (
          <>
            <a data-tour="moderate" href="#m">
              Modération
            </a>
            <a data-tour="wall" href="#w">
              Écran
            </a>
          </>
        ) : null}
        <button type="button" data-tour="tourButton">
          Visite
        </button>
      </main>
      <aside data-hidden>
        <nav data-tour="overview">Menu</nav>
        <a data-tour="moderate" href="#m2">
          Modération
        </a>
        <a data-tour="wall" href="#w2">
          Écran
        </a>
      </aside>
      <nav>
        <a data-tour="tabMoments" href="#b">
          Préparer
        </a>
        <a data-tour="tabMoments tabDuring" href="#d">
          Soirée
        </a>
        <a data-tour="tabMoments" href="#a">
          Après
        </a>
      </nav>
      <GuidedTour
        open
        steps={eventTourSteps(facts(status), fr)}
        onFinish={() => undefined}
        onDismiss={() => undefined}
      />
    </>,
  )
  await screen.findByRole('dialog', { name: fr.admin.tourWelcomeTitle })
  await userEvent.click(await screen.findByRole('button', { name: fr.ui.tourStart }))
  const titles: string[] = []
  for (;;) {
    const dialog = await screen.findByRole('dialog', {
      name: (name) => !titles.includes(name) && name !== fr.admin.tourWelcomeTitle,
    })
    titles.push(dialog.querySelector('h2')?.textContent ?? '')
    const next = screen.queryByRole('button', { name: fr.ui.tourNext })
    if (next === null) return titles
    await userEvent.click(next)
  }
}

describe('the event page tour on a phone', () => {
  it('has one stop about the evening on a live event, whose card shows the tiles on a phone too', async () => {
    const titles = await walk('live', true)

    expect(titles.filter((title) => title === fr.admin.tourEveningTitle)).toHaveLength(1)
    expect(titles).not.toContain(fr.admin.tourEveningPhoneTitle)
    // The side menu is not there: the tab bar is the overview.
    expect(titles).toContain(fr.admin.tourOverviewTitle)
  })

  it('lights the Soirée tab on a draft, whose card has no tiles', async () => {
    const titles = await walk('draft', false)

    expect(titles).toContain(fr.admin.tourEveningPhoneTitle)
    expect(titles).not.toContain(fr.admin.tourEveningTitle)
  })
})
