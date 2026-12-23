import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { AlbumBookDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBookDraft,
  aBookDraftPreview,
  aNoBook,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookPage } from './BookPage'

const SLUG = 'camille-et-sacha'

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

/** « Modifier page par page » is in the head's « … » menu (and in the « Textes » group). */
const openPageByPage = async () => {
  const more = await screen.findByRole('button', { name: fr.admin.bookMore })
  if (more.getAttribute('aria-expanded') !== 'true') fireEvent.click(more)
  return screen.findByRole('button', { name: fr.bookEditor.open })
}

describe('BookPage, the draft', () => {
  it('makes the draft from the settings and opens the editor on « Relire et modifier »', async () => {
    let draft: AlbumBookDto['draft'] = null
    const createBookDraft = vi.fn(async () => {
      draft = { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' }
      return aBookDraft()
    })
    const api = fakeApi({
      getEvent: vi.fn(async () => anEventDto()),
      albumBook: vi.fn(async () => ({ ...aNoBook(), draft })),
      createBookDraft,
      bookDraft: vi.fn(async () => aBookDraft()),
      bookDraftPreview: vi.fn(async () => aBookDraftPreview()),
    })
    const user = userEvent.setup()
    renderWithProviders(<BookPage />, {
      api,
      route: `/admin/events/${SLUG}/book`,
      path: '/admin/events/:slug/book',
    })

    const open = await openPageByPage()
    await waitFor(() => expect(open).toBeEnabled())
    await user.click(open)

    await waitFor(() =>
      expect(createBookDraft).toHaveBeenCalledWith(
        SLUG,
        expect.objectContaining({ style: expect.any(String), selection: { kind: 'all' } }),
      ),
    )
    expect(await screen.findByRole('heading', { name: fr.bookEditor.proofTitle })).toBeVisible()
  })

  it('opens the editor straight away when a draft exists, and asks for no preview of the settings', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () => anEventDto()),
      albumBook: vi.fn(async () => ({
        ...aNoBook(),
        draft: { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' },
      })),
      bookDraft: vi.fn(async () => aBookDraft()),
      bookDraftPreview: vi.fn(async () => aBookDraftPreview()),
    })
    renderWithProviders(<BookPage />, {
      api,
      route: `/admin/events/${SLUG}/book`,
      path: '/admin/events/:slug/book',
    })
    expect(await screen.findByRole('heading', { name: fr.bookEditor.proofTitle })).toBeVisible()
    expect(api.albumBookPreview).not.toHaveBeenCalled()
  })

  it('goes back to the automatic book: the draft is dropped and the settings come back', async () => {
    let draft: AlbumBookDto['draft'] = { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' }
    const deleteBookDraft = vi.fn(async () => {
      draft = null
    })
    const api = fakeApi({
      getEvent: vi.fn(async () => anEventDto()),
      albumBook: vi.fn(async () => ({ ...aNoBook(), draft })),
      bookDraft: vi.fn(async () => aBookDraft()),
      bookDraftPreview: vi.fn(async () => aBookDraftPreview()),
      deleteBookDraft,
    })
    const user = userEvent.setup()
    renderWithProviders(<BookPage />, {
      api,
      route: `/admin/events/${SLUG}/book`,
      path: '/admin/events/:slug/book',
    })
    // The bar under the book is drawn again once the preview is in: the menu is opened after that.
    await screen.findByLabelText(fr.bookPage.next)
    await user.click(await screen.findByLabelText(fr.admin.bookMore))
    await user.click(screen.getByText(fr.bookEditor.revert))
    const buttons = await screen.findAllByRole('button', { name: fr.bookEditor.revert })
    await user.click(buttons[buttons.length - 1]!)
    await waitFor(() => expect(deleteBookDraft).toHaveBeenCalledWith(SLUG))
    expect(await openPageByPage()).toBeVisible()
  })
})
