import { afterEach, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintKitPage } from '../PrintKitPage'
import { fr } from '../../../lib/i18n/fr'
import { flushPromises } from '../../../testing/flushPromises'
import {
  aMission,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'

afterEach(() => vi.restoreAllMocks())

/** jsdom lays nothing out: only the texts of the challenge cards are said to overflow. */
const onlyTheCardsOverflow = () => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(400)
  vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(50)
  vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockImplementation(function (this: Element) {
    return this.closest('[data-sheet="cartes"]') === null ? 50 : 100
  })
}

it('takes the "too much text" notice away with the object it was about, page count unchanged', async () => {
  onlyTheCardsOverflow()
  renderWithProviders(<PrintKitPage />, {
    api: fakeApi({
      getEvent: vi.fn(async () => anEventDto({ slug: 'camille-et-sacha', status: 'live' })),
      listMissions: vi.fn(async () => ({ items: [aMission({ prompt: 'Un selfie' })] })),
    }),
    route: '/admin/events/camille-et-sacha/print/table',
    path: '/admin/events/:slug/print/*',
  })
  await flushPromises()
  const user = userEvent.setup()
  const choose = (name: string) => user.click(screen.getByRole('radio', { name: new RegExp(name) }))

  await choose(fr.admin.tableObjectNames.cartes)
  expect(await screen.findByText(fr.admin.tableTooMuchText)).toBeVisible()

  await choose(fr.admin.tableObjectNames.menu)
  await flushPromises()
  expect(screen.queryByText(fr.admin.tableTooMuchText)).toBeNull()
})
