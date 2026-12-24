import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { AlbumBookDto, BookDraftDto, BookPreviewDto } from '../../../lib/api/dto'
import { installDialogStub } from '../../../testing/dialogStub'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBookDraft,
  aBookPreview,
  aNoBook,
  aPreviewPage,
  aPreviewPhoto,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookPage } from './BookPage'
import { BOOK_PHONE_QUERY } from './useBookPhone'

installDialogStub()

const SLUG = 'camille-et-sacha'
const e = fr.bookEditor
const original = window.matchMedia

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
  window.matchMedia = ((query: string) => ({
    matches: query === BOOK_PHONE_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  window.matchMedia = original
})

const slot = {
  x: 10,
  y: 10,
  w: 80,
  h: 60,
  hero: false,
  contain: false,
  caption: { room: 0, box: null, credit: null },
}

const plan = (): BookPreviewDto => {
  const base = aBookPreview()
  return {
    ...base,
    pages: [
      aPreviewPage('single', [aPreviewPhoto('p1', { author: 'Léa' })], [], [slot], { id: 'a' }),
      { ...base.pages.at(-1)!, id: 'c' },
    ],
  }
}

const render = (draft: boolean, overrides: Partial<Api> = {}) => {
  const api = fakeApi({
    getEvent: vi.fn(async () => anEventDto()),
    albumBook: vi.fn(
      async () =>
        ({
          ...aNoBook(),
          draft: draft ? { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' } : null,
        }) as AlbumBookDto,
    ),
    albumBookPreview: vi.fn(async () => plan()),
    createBookDraft: vi.fn(async (): Promise<BookDraftDto> => aBookDraft()),
    bookDraft: vi.fn(async () => aBookDraft()),
    bookDraftPreview: vi.fn(async () => plan()),
    ...overrides,
  })
  renderWithProviders(<BookPage />, {
    api,
    route: `/admin/events/${SLUG}/book`,
    path: '/admin/events/:slug/book',
  })
  return { api, user: userEvent.setup() }
}

const tabs = () => screen.findByRole('navigation', { name: e.settingsHeading })
const openTab = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(within(await tabs()).getByRole('button', { name }))
  return screen.findByRole('dialog', { name })
}

describe('the book on a phone (spec 53, P17)', () => {
  it('shows four tabs and the main button, and no setting before a tab is touched', async () => {
    render(false)
    const names = within(await tabs())
      .getAllByRole('button')
      .map((button) => button.textContent)
    expect(names).toEqual([
      fr.admin.bookStyleLegend,
      fr.bookPage.coverLegend,
      fr.admin.bookOptionsLegend,
      fr.bookPage.groupTexts,
    ])
    expect(screen.getByRole('button', { name: fr.admin.bookCreate })).toBeVisible()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('textbox', { name: fr.admin.bookTitle })).toBeNull()
  })

  it('opens a sheet holding that tab’s settings alone, and gives the focus back on Escape', async () => {
    const { user } = render(false)
    const sheet = await openTab(user, fr.bookPage.coverLegend)
    expect(within(sheet).getByRole('textbox', { name: fr.admin.bookTitle })).toBeVisible()
    expect(
      within(sheet).queryByRole('radio', { name: fr.admin.bookStyleNames.magazine }),
    ).toBeNull()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(
      within(await tabs()).getByRole('button', { name: fr.bookPage.coverLegend }),
    ).toHaveFocus()
  })

  it('closes the sheet on the browser’s back gesture, and stays on the page', async () => {
    const { user } = render(false)
    await openTab(user, fr.admin.bookStyleLegend)
    const before = window.location.pathname

    await act(async () => {
      window.history.back()
      await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    })

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(window.location.pathname).toBe(before)
    expect(screen.getByRole('button', { name: fr.admin.bookCreate })).toBeVisible()
  })

  it('keeps printing in the « … » menu', async () => {
    const { user } = render(false)
    await tabs()
    await user.click(screen.getByRole('button', { name: fr.admin.bookMore }))
    await user.click(screen.getByRole('button', { name: fr.bookPage.groupPrint }))
    const sheet = await screen.findByRole('dialog', { name: fr.bookPage.groupPrint })
    expect(within(sheet).getByRole('checkbox', { name: fr.admin.bookRetouch })).toBeVisible()
  })

  it('names the page it shows and goes to the one chosen in the list', async () => {
    const { user } = render(false)
    await tabs()
    const list = await screen.findByRole('combobox', { name: fr.bookPage.pageList })
    const last = within(list).getByRole('option', { name: fr.bookPage.pageOf(2, 2) })
    await user.selectOptions(list, last)
    expect(
      screen.getByText(fr.bookPage.pageOf(2, 2), { selector: '[role="status"]' }),
    ).toBeVisible()
  })

  it('brings up a photograph’s sheet when it is touched in the editor, and puts it down', async () => {
    const { user } = render(true)
    await tabs()
    await user.click(await screen.findByRole('button', { name: /Léa/ }))

    const sheet = await screen.findByRole('dialog', { name: e.photoOf('Léa') })
    expect(within(sheet).getByRole('button', { name: e.crop })).toBeVisible()

    await user.click(within(sheet).getByRole('button', { name: e.closeSheet }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('keeps the settings chosen in a sheet that is closed before they are applied', async () => {
    const { user } = render(true)
    await tabs()
    const first = await openTab(user, fr.admin.bookStyleLegend)
    await user.click(
      within(first).getByRole('radio', { name: fr.admin.bookStyleNames.magazine, exact: true }),
    )
    await user.keyboard('{Escape}')

    const again = await openTab(user, fr.admin.bookStyleLegend)
    expect(
      within(again).getByRole('radio', { name: fr.admin.bookStyleNames.magazine }),
    ).toBeChecked()
    expect(within(again).getByRole('button', { name: e.settingsApply })).toBeEnabled()
  })

  it('has nothing to apply under the texts, which are written as they are typed', async () => {
    const { user } = render(true)
    const sheet = await openTab(user, fr.bookPage.groupTexts)
    expect(within(sheet).queryByRole('button', { name: e.settingsApply })).toBeNull()
  })

  it('says a refused gesture inside the sheet, which covers the toasts', async () => {
    const { user } = render(true, {
      editBookDraft: vi.fn(async () => {
        throw new Error('boom')
      }),
    })
    await tabs()
    await user.click(await screen.findByRole('button', { name: /Léa/ }))
    const sheet = await screen.findByRole('dialog', { name: e.photoOf('Léa') })
    await user.click(within(sheet).getByRole('button', { name: e.remove }))
    expect(await within(sheet).findByRole('alert')).toBeVisible()
  })
})
