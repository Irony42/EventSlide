import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { AlbumBookDto, BookDraftDto, BookDraftEditDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBook,
  aBookDraft,
  aBookDraftPreview,
  aNoBook,
  aPreviewPhoto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookEditor } from './BookEditor'

/**
 * The findings of the photo book's review about using the editor (spec 53, P5): no dead end behind
 * « Remplacer », no tabs that do nothing on a validated book, the keyboard's way into the photograph's sheet and
 * back, a large view of the book that the arrows turn.
 */
const SLUG = 'camille-et-sacha'
const e = fr.bookEditor

const preview = (template?: string) => {
  const base = aBookDraftPreview()
  return {
    ...base,
    pages: base.pages.map((page) => ({
      ...page,
      ...(template !== undefined && page.id === 'p3' ? { template } : {}),
      photos: page.photos.map((photo) => aPreviewPhoto(photo.id, { author: `Auteur ${photo.id}` })),
    })),
  } as ReturnType<typeof aBookDraftPreview>
}

const emptyTray = (): BookDraftDto => aBookDraft({ tray: { photos: [], total: 0 } })

const open = (
  draft: BookDraftDto = aBookDraft(),
  options: { template?: string; book?: AlbumBookDto } = {},
) => {
  let revision = draft.revision
  const api = fakeApi({
    bookDraft: vi.fn(async () => ({ ...draft, revision })),
    bookDraftPreview: vi.fn(async () => preview(options.template)),
    editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
      revision += 1
      return { ...draft, revision, inverse: { op: 'restorePhoto', photoId: 'p1' } }
    }),
  })
  const book: AlbumBookDto = options.book ?? {
    ...aNoBook(),
    draft: { revision: draft.revision, updatedAt: '2026-12-19T10:00:00.000Z' },
  }
  renderWithProviders(<BookEditor slug={SLUG} book={book} reloadBook={vi.fn()} />, { api })
  return { api, user: userEvent.setup() }
}

const next = async (user: ReturnType<typeof userEvent.setup>) =>
  user.click(await screen.findByRole('button', { name: fr.bookPage.next }))

const photo = () => screen.findByRole('button', { name: /Auteur p1/ })

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

describe('BookEditor, « Remplacer » with every photograph in the book', () => {
  it('offers an exchange with a photograph of the book, says so, and sends the swap', async () => {
    const { api, user } = open(emptyTray())
    await next(user)
    await user.click(await photo())
    await user.click(await screen.findByRole('button', { name: e.replace }))
    expect(screen.getByText(e.replaceBySwap, { exact: false })).toBeVisible()
    expect(screen.queryByRole('heading', { name: e.trayTitle })).toBeNull()
    await next(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p2/ }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        expect.any(Number),
        expect.objectContaining({ op: 'swapSlots' }),
      ),
    )
  })

  it('says why nothing happens on a mission page, whose photographs are not exchanged', async () => {
    const { user } = open(emptyTray(), { template: 'missionSheet' })
    await next(user)
    await user.click(await photo())
    await user.click(await screen.findByRole('button', { name: e.replace }))
    expect(await screen.findByText(e.replaceNothing)).toBeVisible()
    expect(screen.queryByText(e.replaceBySwap, { exact: false })).toBeNull()
    expect(screen.queryByRole('heading', { name: e.trayTitle })).toBeNull()
  })

  it('still opens the drawer while a photograph is left out', async () => {
    const { user } = open()
    await next(user)
    await user.click(await photo())
    await user.click(await screen.findByRole('button', { name: e.replace }))
    expect(await screen.findByRole('heading', { name: e.trayTitle })).toBeVisible()
    expect(screen.getByText(e.replaceHint, { exact: false })).toBeVisible()
  })
})

describe('BookEditor, a validated book', () => {
  it('shows no tabs: they would all show the same card', async () => {
    open(aBookDraft({ revision: 3 }), {
      book: aBook('done', {
        draft: { revision: 3, updatedAt: '2026-12-19T10:00:00.000Z' },
        fromDraftRevision: 3,
        requestedAt: '2026-12-19T11:00:00.000Z',
        doneAt: '2026-12-19T11:05:00.000Z',
        version: 1,
      }),
    })
    await screen.findByRole('button', { name: e.editAgain })
    expect(screen.queryByRole('tablist')).toBeNull()
    expect(screen.queryByRole('tabpanel')).toBeNull()
  })
})

describe('BookEditor, the keyboard and the photograph’s sheet', () => {
  const sheet = () => screen.getByRole('heading', { name: e.photoHeading }).closest('section')

  it('hands the focus to the sheet of a photograph chosen with Enter, and back when it is closed', async () => {
    const { user } = open()
    await next(user)
    ;(await photo()).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(sheet()).toHaveFocus())
    await user.click(screen.getByRole('button', { name: e.closeSheet }))
    await waitFor(async () => expect(await photo()).toHaveFocus())
  })

  it('hands it back on Escape too', async () => {
    const { user } = open()
    await next(user)
    ;(await photo()).focus()
    await user.keyboard('{Enter}')
    await waitFor(() => expect(sheet()).toHaveFocus())
    await user.keyboard('{Escape}')
    await waitFor(async () => expect(await photo()).toHaveFocus())
  })

  it('leaves the focus on the photograph touched with a pointer', async () => {
    const { user } = open()
    await next(user)
    await user.click(await photo())
    await screen.findByRole('heading', { name: e.photoHeading })
    expect(sheet()).not.toHaveFocus()
    expect(await photo()).toHaveFocus()
  })
})

describe('BookEditor, « Feuilleter en grand »', () => {
  it('turns with the arrow keys as soon as it is open', async () => {
    const { user } = open()
    const browse = await screen.findByRole('button', { name: e.browse })
    await waitFor(() => expect(browse).toBeEnabled())
    await user.click(browse)
    const dialog = within(await screen.findByRole('dialog'))
    const book = dialog.getByRole('group', { name: fr.bookPage.previewLabel })
    await waitFor(() => expect(book).toHaveFocus())
  })
})

describe('BookEditor, the keyboard and the exchange in the full screen', () => {
  const root = () => document.querySelector<HTMLElement>('[data-book-fullscreen]')!
  const enterAndChoose = async (user: ReturnType<typeof userEvent.setup>) => {
    const button = await screen.findByRole('button', { name: e.fsEnter })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    await user.click(await within(root()).findByRole('button', { name: fr.bookPage.next }))
    const photo = await within(root()).findByRole('button', { name: /Auteur p1/ })
    photo.focus()
    await user.keyboard('{Enter}')
    return within(await screen.findByRole('group', { name: e.fsTools }))
  }

  it('hands the focus to the photograph’s tools, and back to the photograph when they close', async () => {
    const { user } = open()
    const tools = await enterAndChoose(user)
    await waitFor(() => expect(screen.getByRole('group', { name: e.fsTools })).toHaveFocus())

    tools.getByRole('button', { name: e.fsClose }).focus()
    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(within(root()).getByRole('button', { name: /Auteur p1/ })).toHaveFocus(),
    )
  })

  it('says the exchange when no photograph is left out', async () => {
    const { user } = open(emptyTray())
    const tools = await enterAndChoose(user)

    await user.click(tools.getByRole('button', { name: e.fsReplace }))

    expect(await tools.findByText(e.replaceBySwap)).toBeInTheDocument()
  })
})
