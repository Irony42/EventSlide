import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { AlbumBookDto, BookDraftDto, BookDraftEditDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBookDraft,
  aBookDraftPreview,
  aNoBook,
  aPreviewPhoto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookEditor } from './BookEditor'

/**
 * The editor lays the book first: no panel takes room until a photograph is touched, the hint says what to do
 * meanwhile, the photographs left out are a drawer, and the same keys shut what is open (the drawer, then the
 * photograph). The sizes are CSS and are looked at in the captures; what is asserted here is what is on the page.
 */
const SLUG = 'camille-et-sacha'
const e = fr.bookEditor

const preview = () => {
  const base = aBookDraftPreview()
  return {
    ...base,
    pages: base.pages.map((page) => ({
      ...page,
      photos: page.photos.map((photo) => aPreviewPhoto(photo.id, { author: `Auteur ${photo.id}` })),
    })),
  }
}

const open = (overrides: Partial<Api> = {}, draft: BookDraftDto = aBookDraft()) => {
  let revision = draft.revision
  const api = fakeApi({
    bookDraft: vi.fn(async () => ({ ...draft, revision })),
    bookDraftPreview: vi.fn(async () => preview()),
    editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
      revision += 1
      return { ...draft, revision, inverse: { op: 'restorePhoto', photoId: 'p1' } }
    }),
    ...overrides,
  })
  const book: AlbumBookDto = {
    ...aNoBook(),
    draft: { revision: draft.revision, updatedAt: '2026-12-19T10:00:00.000Z' },
  }
  renderWithProviders(<BookEditor slug={SLUG} book={book} reloadBook={vi.fn()} />, { api })
  return { api, user: userEvent.setup() }
}

// The bar under the book is drawn again once the pages are in: a button taken before would be a dead one.
const trayButton = async () => {
  await screen.findByRole('group', { name: fr.bookPage.previewLabel })
  return screen.findByRole('button', { name: new RegExp('^' + e.trayTitle) })
}
const trayHeading = () => screen.queryByRole('heading', { name: e.trayTitle })

/** Page 3, the first photograph's page, with its sheet open. */
const select = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: fr.bookPage.next }))
  await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
  await screen.findByRole('heading', { name: e.photoHeading })
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

describe('BookEditor, the book first', () => {
  it('says what to do on the book when nothing is touched, and takes the hint away once a photograph is', async () => {
    const { user } = open()
    await screen.findByRole('group', { name: fr.bookPage.previewLabel })
    await user.click(await screen.findByRole('tab', { name: e.tabEdit }))
    await screen.findByLabelText(fr.bookPage.next)
    expect(await screen.findByText(e.editHint)).toBeVisible()
    await select(user)
    expect(screen.queryByText(e.editHint)).toBeNull()
  })

  it('keeps no panel out on the Modifier tab until a photograph is touched, then the sheet is that panel', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: e.tabEdit }))
    await screen.findByText(e.editHint)
    expect(screen.queryByRole('tabpanel')).toBeNull()
    expect(document.querySelector('[data-panel]')).toHaveAttribute('data-panel', 'inspector')
    await select(user)
    expect(screen.getByRole('tabpanel')).toContainElement(
      screen.getByRole('heading', { name: e.photoHeading }),
    )
  })

  it('puts the other tabs in a column of their own, always out', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('tab', { name: e.tabSettings }))
    expect(await screen.findByRole('tabpanel')).toBeVisible()
    expect(document.querySelector('[data-panel]')).toHaveAttribute('data-panel', 'column')
  })

  it('shuts the inspector with its cross and with Escape', async () => {
    const { user } = open()
    await select(user)
    await user.click(screen.getByRole('button', { name: e.closeSheet }))
    expect(screen.queryByRole('heading', { name: e.photoHeading })).toBeNull()
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await screen.findByRole('heading', { name: e.photoHeading })
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: e.photoHeading })).toBeNull()
  })

  it('writes the state of the draft and its way back on the bar under the book', async () => {
    const { user } = open()
    await screen.findByRole('group', { name: fr.bookPage.previewLabel })
    await screen.findByLabelText(fr.admin.bookMore)
    expect(screen.getByText(e.badgeDraft)).toBeVisible()
    expect(screen.getByRole('button', { name: e.browse })).toBeVisible()
    expect(screen.getByRole('tab', { name: e.tabTexts })).toBeVisible()
    // The bar under the book is drawn again once the preview is in: the menu is opened after that.
    await screen.findByLabelText(fr.bookPage.next)
    await user.click(await screen.findByLabelText(fr.admin.bookMore))
    await user.click(screen.getByText(e.revert))
    expect(await screen.findByRole('dialog')).toBeVisible()
  })
})

describe('BookEditor, the drawer of the photographs left out', () => {
  it('is shut at first, and opened or shut by its button under the book with the count of photographs', async () => {
    const { user } = open()
    // The bar under the book is drawn again once the preview is in: the button is taken after that.
    await screen.findByLabelText(fr.bookPage.next)
    const button = await trayButton()
    expect(trayHeading()).toBeNull()
    expect(button).toHaveTextContent('2')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.click(button)
    expect(await screen.findByRole('heading', { name: e.trayTitle })).toBeVisible()
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(e.trayHint)).toBeVisible()
    await user.click(button)
    expect(trayHeading()).toBeNull()
  })

  it('opens from « Remplacer… », asks for a choice, and shuts with its cross, giving the replacing up', async () => {
    const { user } = open()
    await select(user)
    await user.click(screen.getByRole('button', { name: e.replace }))
    expect(await screen.findByRole('heading', { name: e.trayTitle })).toBeVisible()
    expect(screen.getByText(e.trayChoose)).toBeVisible()
    await user.click(screen.getByRole('button', { name: e.trayClose }))
    expect(trayHeading()).toBeNull()
    expect(screen.queryByText(e.replaceHint)).toBeNull()
    expect(screen.getByRole('heading', { name: e.photoHeading })).toBeVisible()
  })

  it('shuts on Escape before anything else: the photograph stays open', async () => {
    const { user } = open()
    await select(user)
    await user.click(screen.getByRole('button', { name: e.replace }))
    await screen.findByRole('heading', { name: e.trayTitle })
    await user.keyboard('{Escape}')
    expect(trayHeading()).toBeNull()
    expect(screen.getByRole('heading', { name: e.photoHeading })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: e.photoHeading })).toBeNull()
  })

  it('shuts once the photograph took its place', async () => {
    const { api, user } = open()
    await select(user)
    await user.click(screen.getByRole('button', { name: e.replace }))
    const choices = await screen.findAllByRole('button', { name: /^Mettre la photo/ })
    await user.click(choices[0]!)
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalled())
    await waitFor(() => expect(trayHeading()).toBeNull())
  })

  it('shuts when a photograph of the book is touched: the sheet it opens is not hidden under it', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: fr.bookPage.next }))
    await user.click(await trayButton())
    await screen.findByRole('heading', { name: e.trayTitle })
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    expect(trayHeading()).toBeNull()
    expect(screen.getByRole('heading', { name: e.photoHeading })).toBeVisible()
  })

  it('moves the focus into the drawer when it opens, on its cross', async () => {
    const { user } = open()
    await user.click(await trayButton())
    expect(await screen.findByRole('button', { name: e.trayClose })).toHaveFocus()
  })
})
