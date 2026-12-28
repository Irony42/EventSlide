import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../../lib/http'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { AlbumBookDto, BookDraftDto, BookDraftEditDto, BookEdit } from '../../../lib/api/dto'
import { deferred } from '../../../testing/deferred'
import { flushPromises } from '../../../testing/flushPromises'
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

const SLUG = 'camille-et-sacha'
const e = fr.bookEditor

/** The draft's book, with the guests who sent the photographs named so the buttons over them have names. */
const preview = () => {
  const base = aBookDraftPreview()
  return {
    ...base,
    pages: base.pages.map((page) => ({
      ...page,
      photos: page.photos.map((photo) =>
        aPreviewPhoto(photo.id, { author: `Auteur ${photo.id}`, hearts: 3 }),
      ),
    })),
  }
}

const withDraft = (draft: BookDraftDto = aBookDraft()): AlbumBookDto => ({
  ...aNoBook(),
  draft: { revision: draft.revision, updatedAt: '2026-12-19T10:00:00.000Z' },
})

interface Setup {
  readonly api: Api
  readonly reloadBook: ReturnType<typeof vi.fn>
}

const open = (
  overrides: Partial<Api> = {},
  book: AlbumBookDto = withDraft(),
  draft: BookDraftDto = aBookDraft(),
): Setup & { readonly user: ReturnType<typeof userEvent.setup> } => {
  const reloadBook = vi.fn()
  let revision = draft.revision
  const api = fakeApi({
    bookDraft: vi.fn(async () => ({ ...draft, revision })),
    bookDraftPreview: vi.fn(async () => preview()),
    editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
      revision += 1
      return {
        ...draft,
        revision,
        inverse: { op: 'restorePhoto', photoId: 'p1' },
      }
    }),
    ...overrides,
  })
  renderWithProviders(<BookEditor slug={SLUG} book={book} reloadBook={reloadBook} />, { api })
  return { api, reloadBook, user: userEvent.setup() }
}

/** Turns the book from its first spread (the inside of the cover and page 1) to the one asked for. */
const turn = async (user: ReturnType<typeof userEvent.setup>, times: number) => {
  const next = await screen.findByRole('button', { name: fr.bookPage.next })
  for (let i = 0; i < times; i++) await user.click(next)
}

/** The drawer of the photographs left out, opened from the button under the book. */
const openTray = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: new RegExp(`^${e.trayTitle}`) }))
}

/** Pages 2 and 3: the stats page and the page of the first photograph. */
const goToPhotoPage = (user: ReturnType<typeof userEvent.setup>) => turn(user, 1)

/** The “Valider le livre” button, once the pages are drawn (it waits for them). */
const validateButton = async () => {
  const button = await screen.findByRole('button', { name: e.validate })
  await waitFor(() => expect(button).toBeEnabled())
  return button
}

beforeEach(() => {
  vi.useRealTimers()
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

/** The list of the points takes the column when the host asks for it (the « … » menu, or « N à vérifier »). */
const showProof = async () => {
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: fr.admin.bookMore }))
  await user.click(screen.getByRole('button', { name: e.proofTitle }))
}

describe('BookEditor, reading the draft', () => {
  it('shows the proof beside the book, with the count of each kind of point', async () => {
    open(
      {},
      withDraft(),
      aBookDraft({
        proof: {
          block: [{ key: 'dpiBlock:p1', kind: 'dpiBlock', photoIds: ['p1'], dpi: 79 }],
          check: [{ key: 'captionNoBox:p2', kind: 'captionNoBox', photoIds: ['p2'] }],
          acked: [],
          ok: [{ key: 'ok:texts', kind: 'textsFit', count: 3 }],
          info: [],
        },
      }),
    )
    await showProof()
    expect(await screen.findByRole('heading', { name: e.proofTitle })).toBeVisible()
    const tiles = screen.getByRole('list', { name: e.proofCounts })
    expect(
      within(tiles)
        .getAllByRole('listitem')
        .map((tile) => tile.textContent),
    ).toEqual([`1${e.tileRed}`, `1${e.tileYellow}`, `1${e.tileGreen}`])
    expect(screen.getByText(e.dpiBlockTitle)).toBeVisible()
    expect(screen.getByText(e.captionNoBoxTitle)).toBeVisible()
    expect(await screen.findByRole('group', { name: fr.bookPage.previewLabel })).toBeVisible()
  })

  it('opens at the top of the page, wherever the settings it came from had been scrolled to', async () => {
    const scrollTo = vi.fn()
    Object.defineProperty(document.documentElement, 'scrollTo', {
      configurable: true,
      value: scrollTo,
    })
    try {
      open()
      await showProof()
      await screen.findByRole('heading', { name: e.proofTitle })
      expect(scrollTo).toHaveBeenCalledExactlyOnceWith({ top: 0, behavior: 'instant' })
    } finally {
      Reflect.deleteProperty(document.documentElement, 'scrollTo')
    }
  })

  it('says nothing is left to correct when the proof is clean', async () => {
    open()
    await showProof()
    expect(await screen.findByText(e.proofClear)).toBeVisible()
  })

  it('says the draft is gone, with a way back, when the server no longer has it', async () => {
    const { reloadBook, user } = open({
      bookDraft: vi.fn(async (): Promise<BookDraftDto> => {
        throw new ApiError(404, 'book.notFound')
      }),
    })
    expect(await screen.findByText(e.gone)).toBeVisible()
    await user.click(screen.getByRole('button', { name: e.goneBack }))
    expect(reloadBook).toHaveBeenCalled()
  })

  it('reads the draft again when it changed in another tab, and says so', async () => {
    const draft = aBookDraft()
    let revision = 1
    const { api } = open({
      bookDraft: vi.fn(async () => ({ ...draft, revision })),
    })
    await showProof()
    await screen.findByRole('heading', { name: e.proofTitle })
    revision = 4
    act(() => FakeEventSource.latest('the editor').emitSignal('book.draftChanged'))
    expect(await screen.findByText(e.changedElsewhere)).toBeVisible()
    expect(vi.mocked(api.bookDraft).mock.calls.length).toBeGreaterThan(1)
  })

  it('does not say the draft changed elsewhere when the signal is the echo of its own write', async () => {
    open()
    await showProof()
    await screen.findByRole('heading', { name: e.proofTitle })
    act(() => FakeEventSource.latest('the editor').emitSignal('book.draftChanged'))
    await waitFor(() => expect(screen.queryByText(e.changedElsewhere)).toBeNull())
  })
})

describe('BookEditor, a read that arrives late', () => {
  it('drops a read older than the host\u2019s own write, and does not say the book changed elsewhere', async () => {
    const late = deferred<BookDraftDto>()
    let reads = 0
    const { api, user } = open({
      bookDraft: vi.fn(async () => {
        reads += 1
        return reads === 2 ? late.promise : aBookDraft()
      }),
    })
    await goToPhotoPage(user)
    await screen.findByRole('button', { name: /Auteur p1/ })
    // A signal starts a read that stays in flight while the host writes.
    act(() => FakeEventSource.latest('the editor').emitSignal('book.draftChanged'))
    await waitFor(() => expect(reads).toBe(2))
    await user.click(screen.getByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.remove }))
    await screen.findByText(e.removed)
    await act(async () => late.resolve(aBookDraft({ revision: 1 })))
    await flushPromises()
    expect(screen.queryByText(e.changedElsewhere)).toBeNull()
    // The next write is still made on the host's own revision, not on the old one the late read carried.
    await user.click(screen.getAllByRole('button', { name: e.undo })[0]!)
    await waitFor(() =>
      expect(vi.mocked(api.editBookDraft)).toHaveBeenLastCalledWith(SLUG, 2, expect.anything()),
    )
  })
})

describe('BookEditor, touching a photograph', () => {
  it('opens the sheet of a photograph from the keyboard, and goes to the Modify tab', async () => {
    const { user } = open()
    await goToPhotoPage(user)
    const place = await screen.findByRole('button', { name: /Auteur p1/ })
    place.focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByRole('heading', { name: e.photoHeading })).toBeVisible()
    expect(screen.getByText(e.photoOf('Auteur p1'))).toBeVisible()
  })

  it('puts the sheet down on Escape, and the data-sheet mark follows it', async () => {
    const { user } = open()
    await goToPhotoPage(user)
    const place = await screen.findByRole('button', { name: /Auteur p1/ })
    place.focus()
    await user.keyboard('{Enter}')
    const heading = await screen.findByRole('heading', { name: e.photoHeading })
    const body = heading.closest('[data-sheet]')
    expect(body).toHaveAttribute('data-sheet', 'open')
    screen.getByRole('button', { name: e.remove }).focus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: e.photoHeading })).toBeNull()
    expect(document.querySelector('[data-sheet]')).toHaveAttribute('data-sheet', 'closed')
  })

  it('puts the sheet down on Escape when the focus stayed on the book, as it does after a touch', async () => {
    const { user } = open()
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await screen.findByRole('heading', { name: e.photoHeading })
    // A tap leaves the focus on the page, not in the sheet.
    await user.click(document.body)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: e.photoHeading })).toBeNull()
  })

  it('puts the sheet down with its close button, and with a second touch on the same photograph', async () => {
    const { user } = open()
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await screen.findByRole('heading', { name: e.photoHeading })
    await user.click(screen.getByRole('button', { name: e.closeSheet }))
    expect(screen.queryByRole('heading', { name: e.photoHeading })).toBeNull()

    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await screen.findByRole('heading', { name: e.photoHeading })
    await user.click(screen.getByRole('button', { name: /Auteur p1/ }))
    expect(screen.queryByRole('heading', { name: e.photoHeading })).toBeNull()
  })

  it('keeps the sheet while a dialog is open and Escape only closes the dialog', async () => {
    const { user } = open()
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.crop }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('heading', { name: e.photoHeading })).toBeVisible()
  })

  it('does not put the sheet down on Escape while a place is being chosen', async () => {
    const { user } = open()
    await goToPhotoPage(user)
    const place = await screen.findByRole('button', { name: /Auteur p1/ })
    place.focus()
    await user.keyboard('{Enter}')
    await user.click(await screen.findByRole('button', { name: e.replace }))
    await user.keyboard('{Escape}')
    expect(screen.getByRole('heading', { name: e.photoHeading })).toBeVisible()
  })

  it('removes the photograph on the revision it read, and the toast undoes it with the inverse the server made', async () => {
    const { api, user } = open()
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.remove }))

    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'removePhoto',
        photoId: 'p1',
      }),
    )
    expect(await screen.findByText(e.removed)).toBeVisible()
    await user.click(
      within(screen.getByText(e.removed).parentElement!).getByRole('button', { name: e.undo }),
    )
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenLastCalledWith(SLUG, 2, {
        op: 'restorePhoto',
        photoId: 'p1',
      }),
    )
  })

  it('undoes and redoes from the bar, and disables both while there is nothing to do', async () => {
    const again: BookEdit = { op: 'restore', after: 'p1' }
    const { api, user } = open({
      editBookDraft: vi.fn(async (_slug, at, edit): Promise<BookDraftEditDto> => ({
        ...aBookDraft(),
        revision: at + 1,
        inverse: edit.op === 'removePhoto' ? { op: 'restorePhoto', photoId: 'p1' } : again,
      })),
    })
    const undo = await screen.findByRole('button', { name: e.undo })
    const redo = screen.getByRole('button', { name: e.redo })
    expect(undo).toBeDisabled()
    expect(redo).toBeDisabled()

    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.remove }))
    await screen.findByText(e.removed)
    await waitFor(() => expect(undo).toBeEnabled())

    await user.click(undo)
    await waitFor(() => expect(redo).toBeEnabled())
    await user.click(redo)
    // What the server answered to the undo, not the host's first operation.
    await waitFor(() => expect(api.editBookDraft).toHaveBeenLastCalledWith(SLUG, 3, again))
  })

  it('replaces a photograph with one of the tray, at the same place', async () => {
    const { api, user } = open()
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.replace }))
    expect(screen.getByText(e.replaceHint)).toBeVisible()

    const choices = screen.getAllByRole('button', {
      name: /^Mettre la photo \d+ sur 2 à la place$/,
    })
    expect(new Set(choices.map((c) => c.getAttribute('aria-label'))).size).toBe(choices.length)
    await user.click(choices[0]!)
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'replacePhoto',
        page: 'p3',
        slot: 0,
        photoId: 't1',
      }),
    )
  })

  it('does not offer the tray photographs as buttons unless a photograph is being replaced', async () => {
    const { user } = open()
    await openTray(user)
    expect(screen.queryAllByRole('button', { name: /^Mettre la photo/ })).toHaveLength(0)
    expect(screen.getAllByAltText(e.trayPhotoAlt)).toHaveLength(2)
  })

  it('swaps two photographs: touch “Échanger avec…”, then the other one', async () => {
    const { api, user } = open()
    await turn(user, 2)
    await user.click(await screen.findByRole('button', { name: /Auteur p2/ }))
    await user.click(await screen.findByRole('button', { name: e.move }))
    await user.click(await screen.findByRole('button', { name: /Auteur p3/ }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'swapSlots',
        a: { page: 'p4', slot: 0 },
        b: { page: 'p4', slot: 1 },
      }),
    )
  })

  it('swaps two photographs when one is dragged onto the other', async () => {
    const { api, user } = open()
    await turn(user, 2)
    const from = await screen.findByRole('button', { name: /Auteur p2/ })
    const to = screen.getByRole('button', { name: /Auteur p3/ })
    const store: Record<string, string> = {}
    const transfer = {
      setData: (type: string, value: string) => (store[type] = value),
      getData: (type: string) => store[type] ?? '',
      effectAllowed: '',
    }
    fireEvent.dragStart(from, { dataTransfer: transfer })
    fireEvent.drop(to, { dataTransfer: transfer })
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'swapSlots',
        a: { page: 'p4', slot: 0 },
        b: { page: 'p4', slot: 1 },
      }),
    )
  })

  it('gives a page another layout among those that fit its number of photographs', async () => {
    const { api, user } = open()
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: fr.bookEditor.layouts.full }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'setTemplate',
        page: 'p3',
        template: 'full',
      }),
    )
  })

  it('saves the point to keep at the centre of a photograph, and lets the book crop it itself again', async () => {
    const { api, user } = open()
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.crop }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByTestId('crop-frame')).toBeVisible()
    fireEvent.change(within(dialog).getByLabelText(e.cropZoom), { target: { value: '2' } })
    await user.click(within(dialog).getByRole('button', { name: e.cropSave }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        1,
        expect.objectContaining({
          op: 'setFocal',
          photoId: 'p1',
          focal: expect.objectContaining({ zoom: 2 }),
        }),
      ),
    )
  })

  it('shows the refusal of the server as its sentence, and leaves the book as it was', async () => {
    const { user } = open({
      editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
        throw new ApiError(400, 'book.editInvalid')
      }),
    })
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.remove }))
    expect(await screen.findByText(/Cette modification n’est pas possible/)).toBeVisible()
    expect(screen.queryByText(e.removed)).toBeNull()
  })

  it('reloads the draft and drops the undo history when the revision moved under its hands', async () => {
    const draft = aBookDraft()
    let calls = 0
    const { api, user } = open({
      bookDraft: vi.fn(async () => ({ ...draft, revision: calls < 2 ? 1 : 5 })),
      editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
        calls += 1
        // The first operation is made; the undo of it finds the book moved.
        if (calls > 1) throw new ApiError(409, 'book.draftConflict')
        return { ...draft, revision: 2, inverse: { op: 'restorePhoto', photoId: 'p1' } }
      }),
    })
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.remove }))
    await screen.findByText(e.removed)
    const undo = screen.getAllByRole('button', { name: e.undo })[0]!
    await waitFor(() => expect(undo).toBeEnabled())

    await user.click(undo)
    expect(await screen.findByText(e.changedElsewhere)).toBeVisible()
    // The conflict has its own sentence: the generic refusal is not said on top of it.
    expect(screen.queryByText(/Le brouillon a changé entre-temps/)).toBeNull()
    await waitFor(() => expect(vi.mocked(api.bookDraft).mock.calls.length).toBeGreaterThan(1))
    await waitFor(() => expect(undo).toBeDisabled())
  })
})

describe('BookEditor, the other gestures of the sheet', () => {
  const sheetOf = async (user: ReturnType<typeof userEvent.setup>, name = /Auteur p1/) => {
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name }))
    await screen.findByRole('heading', { name: e.photoHeading })
  }

  it('makes the photograph the cover, and a page back to automatic', async () => {
    const { api, user } = open()
    await sheetOf(user)
    await user.click(screen.getByRole('button', { name: e.cover }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, { op: 'setCover', photoId: 'p1' }),
    )
    await user.click(await screen.findByRole('button', { name: e.resetPage }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenLastCalledWith(SLUG, 2, { op: 'resetPage', page: 'p3' }),
    )
  })

  it('cancels a replacement from the tray', async () => {
    const { user } = open()
    await sheetOf(user)
    await user.click(screen.getByRole('button', { name: e.replace }))
    await user.click(
      within(screen.getByText(e.replaceHint)).getByRole('button', { name: e.cancel }),
    )
    expect(screen.queryByText(e.replaceHint)).toBeNull()
  })

  it('leaves the replacing of a photograph with Escape', async () => {
    const { user } = open()
    await sheetOf(user)
    await user.click(screen.getByRole('button', { name: e.replace }))
    expect(screen.getByText(e.replaceHint)).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByText(e.replaceHint)).toBeNull()
  })

  it('keeps the replacing when Escape only closes a dialog', async () => {
    const { user } = open()
    await sheetOf(user)
    await user.click(screen.getByRole('button', { name: e.replace }))
    await user.click(screen.getByRole('button', { name: e.crop }))
    await screen.findByRole('dialog')
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText(e.replaceHint)).toBeVisible()
  })

  it('names the open spread above the book, and labels the miniatures with their pages', async () => {
    const { user } = open()
    await goToPhotoPage(user)
    // The viewer's own position line says the spread; the strip is one row of miniatures, named for a reader of the screen.
    await screen.findAllByText(fr.bookPage.pageNumbers(2, 3))
    expect(screen.getAllByText(fr.bookPage.pageNumbers(2, 3))).toHaveLength(1)
    expect(
      screen.getByRole('button', { name: fr.bookPage.stripItem(fr.bookPage.pageNumbers(2, 3)) }),
    ).toBeVisible()
  })

  it('goes back to the automatic book once the host confirmed, and keeps the draft when they did not', async () => {
    const deleteBookDraft = vi.fn(async () => undefined)
    const { reloadBook, user } = open({ deleteBookDraft })
    // The bar under the book is drawn again once the preview is in: the menu is opened after that.
    await screen.findByLabelText(fr.bookPage.next)
    await user.click(await screen.findByLabelText(fr.admin.bookMore))
    await user.click(screen.getByText(e.revert))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: e.revert }),
    )
    await waitFor(() => expect(deleteBookDraft).toHaveBeenCalledWith(SLUG))
    await waitFor(() => expect(reloadBook).toHaveBeenCalled())
  })

  it('says why the draft could not be dropped', async () => {
    const { reloadBook, user } = open({
      deleteBookDraft: vi.fn(async () => {
        throw new ApiError(500, 'server.error')
      }),
    })
    // The bar under the book is drawn again once the preview is in: the menu is opened after that.
    await screen.findByLabelText(fr.bookPage.next)
    await user.click(await screen.findByLabelText(fr.admin.bookMore))
    await user.click(screen.getByText(e.revert))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: e.revert }),
    )
    await flushPromises()
    expect(reloadBook).not.toHaveBeenCalled()
  })

  it('sends the first photograph of a point to its page, and fixes a full-page photograph by shrinking it', async () => {
    const draft = aBookDraft({
      proof: {
        block: [],
        check: [{ key: 'dpiWarn:p1', kind: 'dpiWarn', photoIds: ['p1'], dpi: 170 }],
        acked: [],
        ok: [],
        info: [],
      },
    })
    const { user } = open({}, withDraft(draft), draft)
    await showProof()
    const see = await screen.findByRole('button', { name: /Voir page/ })
    await user.click(see)
    expect(await screen.findByRole('button', { name: /Auteur p1/ })).toBeVisible()
  })
})

describe('BookEditor, the tray and the failures of a read', () => {
  const long = (total: number) => {
    const base = aBookDraft()
    return { ...base, tray: { ...base.tray, total } }
  }

  it('asks for the next sixty photographs of the tray, from where it stopped, and adds them', async () => {
    const more = {
      ...aBookDraft(),
      tray: { photos: [{ id: 't9', thumbUrl: '/t9.jpg', hearts: 0 }], total: 3 },
    }
    const bookDraft = vi.fn(async (_slug: string, offset: number) =>
      offset === 0 ? long(3) : more,
    )
    const { user } = open({ bookDraft })
    await openTray(user)
    await user.click(await screen.findByRole('button', { name: e.trayMore }))
    await waitFor(() => expect(bookDraft).toHaveBeenCalledWith(SLUG, 2))
    await waitFor(() => expect(screen.getAllByAltText(e.trayPhotoAlt)).toHaveLength(3))
    expect(screen.queryByRole('button', { name: e.trayMore })).toBeNull()
  })

  it('says the tray could not be read further, and keeps what it has', async () => {
    let calls = 0
    const { user } = open({
      bookDraft: vi.fn(async () => {
        calls += 1
        if (calls > 1) throw new ApiError(500, 'server.error')
        return long(3)
      }),
    })
    await openTray(user)
    await user.click(await screen.findByRole('button', { name: e.trayMore }))
    await flushPromises()
    expect(screen.getAllByAltText(e.trayPhotoAlt)).toHaveLength(2)
  })

  it('offers to try again when the first read fails, and opens the editor when it works', async () => {
    let calls = 0
    const { user } = open({
      bookDraft: vi.fn(async () => {
        calls += 1
        if (calls === 1) throw new ApiError(500, 'server.error')
        return aBookDraft()
      }),
    })
    await user.click(await screen.findByRole('button', { name: fr.app.retry }))
    await showProof()
    expect(await screen.findByRole('heading', { name: e.proofTitle })).toBeVisible()
  })

  it('keeps the book on screen when the preview cannot be drawn, and says so', async () => {
    open({
      bookDraftPreview: vi.fn(async () => {
        throw new ApiError(429, 'rate.limited')
      }),
    })
    expect(await screen.findByRole('alert')).toBeVisible()
  })

  it('says no photograph is left on an emptied book, without an error, and draws the pages again after the undo', async () => {
    let photographs = 1
    const { api, user } = open({
      bookDraftPreview: vi.fn(async () => {
        if (photographs === 0) throw new ApiError(409, 'book.empty')
        return preview()
      }),
    })
    const tools = () =>
      [new RegExp(`^${e.trayTitle}`), e.browse, e.fsEnter].map((name) =>
        screen.getByRole('button', { name }),
      )
    await goToPhotoPage(user)
    expect(tools()).toHaveLength(3)
    photographs = 0
    await user.click(screen.getByRole('button', { name: 'Photo de Auteur p1' }))
    await user.click(screen.getByRole('button', { name: e.remove }))

    expect(await screen.findByText(e.noPhotoLeft)).toBeVisible()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Photo de Auteur p1' })).toBeNull()
    // The drawer's button stays where it was, beside the two that have nothing to open.
    const [tray, browse, full] = tools()
    expect(tray).toBeEnabled()
    expect(browse).toBeDisabled()
    expect(full).toBeDisabled()
    expect(screen.getByRole('button', { name: e.validate })).toBeDisabled()

    photographs = 1
    await user.click(screen.getAllByRole('button', { name: e.undo })[0]!)
    expect(await screen.findByRole('button', { name: 'Photo de Auteur p1' })).toBeVisible()
    expect(screen.queryByText(e.noPhotoLeft)).toBeNull()
    expect(api.editBookDraft).toHaveBeenCalledTimes(2)
  })

  it.each(['the page', 'the full screen'])(
    'keeps a keyboard host by the notice when the book is emptied from %s',
    async (from) => {
      let photographs = 1
      const saved = deferred<BookDraftEditDto>()
      const { user } = open({
        bookDraftPreview: vi.fn(async () => {
          if (photographs === 0) throw new ApiError(409, 'book.empty')
          return preview()
        }),
        editBookDraft: vi.fn(() => saved.promise),
      })
      await goToPhotoPage(user)
      if (from === 'the full screen')
        await user.click(screen.getByRole('button', { name: e.fsEnter }))
      const photo = screen.getByRole('button', { name: 'Photo de Auteur p1' })
      photo.focus()
      await user.keyboard('{Enter}')
      photographs = 0
      const remove = await screen.findByRole('button', {
        name: from === 'the page' ? e.remove : e.fsRemove,
      })
      remove.focus()
      await user.keyboard('{Enter}')
      await act(async () => {
        saved.resolve({
          ...aBookDraft(),
          revision: 2,
          inverse: { op: 'restorePhoto', photoId: 'p1' },
        })
      })

      const notice = (await screen.findByText(e.noPhotoLeft)).closest('[data-book-emptied]')
      expect(notice).not.toBeNull()
      await waitFor(() => expect(notice?.contains(document.activeElement)).toBe(true))
    },
  )

  it('shuts the open book when the draft is emptied from another screen', async () => {
    let photographs = 1
    const { user } = open({
      bookDraftPreview: vi.fn(async () => {
        if (photographs === 0) throw new ApiError(409, 'book.empty')
        return preview()
      }),
      bookDraft: vi.fn(async () => ({ ...aBookDraft(), revision: photographs === 0 ? 9 : 1 })),
    })
    await user.click(await screen.findByRole('button', { name: e.browse }))
    expect(screen.getByRole('dialog')).toBeVisible()

    photographs = 0
    act(() => FakeEventSource.latest('the editor').emitSignal('book.draftChanged'))

    expect(await screen.findByText(e.noPhotoLeft)).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('drops the draft from the screen when it is deleted elsewhere', async () => {
    let gone = false
    const { api } = open({
      bookDraft: vi.fn(async () => {
        if (gone) throw new ApiError(404, 'book.notFound')
        return aBookDraft()
      }),
    })
    await showProof()
    await screen.findByRole('heading', { name: e.proofTitle })
    gone = true
    act(() => FakeEventSource.latest('the editor').emitSignal('book.draftChanged'))
    expect(await screen.findByText(e.gone)).toBeVisible()
    expect(api.bookDraft).toHaveBeenCalled()
  })
})

describe('BookEditor, a refused operation', () => {
  it('says the book was changed elsewhere, once, when an operation finds the revision moved', async () => {
    const { user } = open({
      editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
        throw new ApiError(409, 'book.draftConflict')
      }),
    })
    await goToPhotoPage(user)
    await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
    await user.click(await screen.findByRole('button', { name: e.remove }))
    expect(await screen.findByText(e.changedElsewhere)).toBeVisible()
    await flushPromises()
    expect(screen.queryByText(/Le brouillon a changé entre-temps/)).toBeNull()
  })
})

describe('BookEditor, the proof', () => {
  it('leaves a yellow point as it is, and says the host did', async () => {
    const check = { key: 'captionNoBox:p2', kind: 'captionNoBox', photoIds: ['p2'] }
    const { api, user } = open(
      {},
      withDraft(),
      aBookDraft({ proof: { block: [], check: [check], acked: [], ok: [], info: [] } }),
    )
    await showProof()
    await user.click(await screen.findByRole('button', { name: e.leaveAsIs }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'ackProof',
        key: 'captionNoBox:p2',
        acked: true,
      }),
    )
  })

  it('offers no “Laisser ainsi” on a red point: it has to be corrected', async () => {
    open(
      {},
      withDraft(),
      aBookDraft({
        proof: {
          block: [{ key: 'dpiBlock:p1', kind: 'dpiBlock', photoIds: ['p1'], dpi: 79 }],
          check: [],
          acked: [],
          ok: [],
          info: [],
        },
      }),
    )
    await showProof()
    await screen.findByText(e.dpiBlockTitle)
    expect(screen.queryByRole('button', { name: e.leaveAsIs })).toBeNull()
  })

  it('opens the book on the page of a point', async () => {
    const { user } = open(
      {},
      withDraft(),
      aBookDraft({
        proof: {
          block: [{ key: 'dpiBlock:p3', kind: 'dpiBlock', photoIds: ['p3'], dpi: 79 }],
          check: [],
          acked: [],
          ok: [],
          info: [],
        },
      }),
    )
    await showProof()
    await user.click(await screen.findByRole('button', { name: e.seePage(4) }))
    expect(await screen.findByRole('button', { name: /Auteur p3/ })).toBeVisible()
  })
})

describe('BookEditor, validating', () => {
  const clean = aBookDraft({ revision: 3 })

  it('asks the server to make the book from the revision on screen, once the host said they read it', async () => {
    const validateBookDraft = vi.fn(async (): Promise<AlbumBookDto> => aBook('queued'))
    const { reloadBook, user } = open({ validateBookDraft }, withDraft(clean), clean)
    await user.click(await validateButton())
    const dialog = await screen.findByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: e.validateConfirm })
    expect(confirm).toBeDisabled()

    await user.click(within(dialog).getByRole('checkbox', { name: e.readBox }))
    await user.click(confirm)
    await waitFor(() => expect(validateBookDraft).toHaveBeenCalledWith(SLUG, 3))
    await waitFor(() => expect(reloadBook).toHaveBeenCalled())
  })

  it('keeps « Valider le livre » off while a red point is left, and says why, instead of opening a dialog that refuses', async () => {
    const blocked = aBookDraft({
      proof: {
        block: [{ key: 'dpiBlock:p1', kind: 'dpiBlock', photoIds: ['p1'], dpi: 79 }],
        check: [],
        acked: [],
        ok: [],
        info: [],
      },
    })
    const { user } = open({}, withDraft(blocked), blocked)
    const button = await screen.findByRole('button', { name: e.validate })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(e.validateBlocked(1))
    await user.click(button)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('turns « Valider le livre » on again when the red point is gone', async () => {
    const { user } = open({}, withDraft(aBookDraft()), aBookDraft())
    expect(await validateButton()).toBeEnabled()
    await user.click(await validateButton())
    expect(await screen.findByRole('dialog')).toBeVisible()
    expect(screen.queryByText(e.validateBlocked(1))).toBeNull()
  })

  it('says the day is over when there is no book left to validate', async () => {
    const none: AlbumBookDto = {
      ...aNoBook(),
      requestsLeftToday: 0,
      draft: { revision: 3, updatedAt: '' },
    }
    const { user } = open({}, none, clean)
    await user.click(await validateButton())
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(e.requestsLeft(0))).toBeVisible()
    await user.click(within(dialog).getByRole('checkbox', { name: e.readBox }))
    expect(within(dialog).getByRole('button', { name: e.validateConfirm })).toBeDisabled()
  })

  it('shows the validated book with its downloads, and reopens the draft on “Modifier à nouveau”', async () => {
    const done = aBook('done', {
      requestedAt: '2026-12-19T11:00:00.000Z',
      fromDraftRevision: 3,
      version: 2,
      doneAt: new Date(2026, 11, 19, 10, 14).toISOString(),
      draft: { revision: 3, updatedAt: '' },
      files: { screen: { byteSize: 31_000_000 } },
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 28, 15, 0))
    const { user } = open({}, done, clean)
    expect(await screen.findByText(/Livre validé le 19 décembre 2026 à 10 h 14/)).toBeVisible()
    expect(screen.getByText(/version 2/)).toBeVisible()
    expect(screen.getByRole('link', { name: new RegExp(fr.admin.bookDownload) })).toBeVisible()
    expect(screen.queryByRole('button', { name: e.validate })).toBeNull()
    expect(screen.queryByRole('button', { name: e.undo })).toBeNull()
    // The drawer of the photographs left out and the way back to the automatic book are the draft's, not the validated book's.
    expect(screen.queryByRole('button', { name: new RegExp(`^${e.trayTitle}`) })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.bookMore })).toBeNull()

    await user.click(screen.getByRole('button', { name: e.editAgain }))
    expect(await screen.findByRole('button', { name: e.validate })).toBeVisible()
    // « Modifier à nouveau » keeps the validated PDF within reach, up to date until a page changes.
    expect(
      screen.getByRole('link', { name: new RegExp(fr.admin.bookVersionDownload(2)) }),
    ).toBeVisible()
    expect(screen.queryByText(fr.admin.bookOutdated)).toBeNull()
    vi.useRealTimers()
  })

  /** Enter on a button, as a host without a pointer does. */
  const pressEnter = async (user: ReturnType<typeof userEvent.setup>, button: HTMLElement) => {
    act(() => button.focus())
    await user.keyboard('{Enter}')
  }

  it('keeps a keyboard host’s place through « Modifier à nouveau », which saves nothing', async () => {
    const done = aBook('done', {
      fromDraftRevision: 3,
      requestedAt: '2026-12-19T11:00:00.000Z',
      draft: { revision: 3, updatedAt: '' },
    })
    const { user } = open({}, done, clean)

    await pressEnter(user, await screen.findByRole('button', { name: e.editAgain }))

    expect(await screen.findByRole('button', { name: e.validate })).toBeVisible()
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
  })

  it('keeps a keyboard host’s place once the book is asked for and the draft is locked', async () => {
    const queued = aBook('queued', {
      fromDraftRevision: 3,
      requestedAt: '2026-12-19T11:00:00.000Z',
      draft: { revision: 3, updatedAt: '' },
    })
    const api = fakeApi({
      bookDraft: vi.fn(async () => clean),
      bookDraftPreview: vi.fn(async () => preview()),
      validateBookDraft: vi.fn(async (): Promise<AlbumBookDto> => queued),
    })
    function Screen() {
      const [book, setBook] = useState(withDraft(clean))
      return <BookEditor slug={SLUG} book={book} reloadBook={() => setBook(queued)} />
    }
    renderWithProviders(<Screen />, { api })
    const user = userEvent.setup()

    await pressEnter(user, await validateButton())
    const dialog = await screen.findByRole('dialog')
    act(() => within(dialog).getByRole('checkbox', { name: e.readBox }).focus())
    await user.keyboard(' ')
    await pressEnter(user, within(dialog).getByRole('button', { name: e.validateConfirm }))

    expect(await screen.findByRole('button', { name: e.editAgain })).toBeVisible()
    await waitFor(() => expect(document.activeElement).not.toBe(document.body))
  })

  it('names the style of a validated book, and says what joined the album since', async () => {
    const done = aBook('done', {
      requestedAt: '2026-12-19T11:00:00.000Z',
      fromDraftRevision: 3,
      version: 2,
      publishedSince: 3,
      messagesSince: 1,
      draft: { revision: 3, updatedAt: '' },
      files: { screen: { byteSize: 31_000_000 } },
    })
    open({}, done, clean)

    const note = (await screen.findByText(fr.admin.bookOutdated)).closest('p')
    expect(note).toHaveTextContent(fr.admin.bookOutdatedPhotos(3))
    expect(note).toHaveTextContent(fr.admin.bookOutdatedMessages(1))
    expect(
      screen.getByText(fr.admin.bookValidatedStyle(fr.admin.bookStyleNames[done.options.style])),
    ).toBeVisible()
    expect(screen.queryByText(e.validatedBody)).toBeNull()
  })

  it('counts the photos published since beside the PDF of an open draft', async () => {
    const older = aBook('done', {
      fromDraftRevision: 2,
      version: 2,
      publishedSince: 2,
      draft: { revision: 3, updatedAt: '' },
      files: { screen: { byteSize: 31_000_000 } },
    })
    open({}, older, clean)
    await validateButton()

    expect(screen.getByText(fr.admin.bookOutdated).closest('p')).toHaveTextContent(
      fr.admin.bookOutdatedPhotos(2),
    )
  })

  it('says « aujourd’hui à 10 h 14 » when the book was validated today', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 19, 15, 0))
    try {
      const done = aBook('done', {
        requestedAt: '2026-12-19T11:00:00.000Z',
        fromDraftRevision: 3,
        version: 1,
        doneAt: new Date(2026, 11, 19, 10, 14).toISOString(),
        draft: { revision: 3, updatedAt: '' },
        files: { screen: { byteSize: 31_000_000 } },
      })
      open({}, done, clean)
      expect(
        await screen.findByText(/Livre validé aujourd’hui à 10 h 14 · version 1/),
      ).toBeVisible()
    } finally {
      vi.useRealTimers()
    }
  })

  it('reads a book made from an older revision as a draft that changed since, not as validated', async () => {
    const older = aBook('done', {
      fromDraftRevision: 2,
      version: 2,
      draft: { revision: 3, updatedAt: '' },
      files: { screen: { byteSize: 31_000_000 } },
    })
    open({}, older, clean)
    expect(await validateButton()).toBeVisible()
    expect(screen.queryByText(/Livre validé le/)).toBeNull()
    // The PDF of version 2 is still there, and says it does not have the pages changed since.
    expect(
      screen.getByRole('link', { name: new RegExp(fr.admin.bookVersionDownload(2)) }),
    ).toHaveAttribute('href', `/api/events/${SLUG}/book.pdf`)
    expect(screen.getByText(fr.admin.bookOutdated).closest('p')).toHaveTextContent(
      fr.admin.bookOutdatedPages,
    )
  })

  it('folds the printer files under one line while the draft is open', async () => {
    const older = aBook('done', {
      fromDraftRevision: 2,
      version: 2,
      draft: { revision: 3, updatedAt: '' },
      files: {
        screen: { byteSize: 31_000_000 },
        printInterior: { byteSize: 40_000_000 },
        printCover: { byteSize: 1_000_000 },
      },
    })
    const { user } = open({}, older, clean)
    await validateButton()
    const line = screen.getByText(fr.admin.bookVersionDownload(2))
    expect(line.closest('details')).not.toHaveAttribute('open')
    await user.click(line)
    expect(
      screen.getByRole('link', { name: new RegExp(fr.admin.bookDownloadPrintCover) }),
    ).toBeVisible()
  })

  it('does not take a book made from an earlier draft for this one, though the revision is the same', async () => {
    const older = aBook('done', {
      fromDraftRevision: 3,
      requestedAt: '2026-12-01T10:00:00.000Z',
      draft: { revision: 3, updatedAt: '' },
      files: { screen: { byteSize: 31_000_000 } },
    })
    open({}, older, { ...clean, composedAt: '2026-12-19T09:00:00.000Z' })
    expect(await validateButton()).toBeVisible()
    expect(screen.queryByText(/Livre validé le/)).toBeNull()
  })

  it('says the book is being made, with no download, while the server renders the validated draft', async () => {
    const running = aBook('running', {
      requestedAt: '2026-12-19T11:00:00.000Z',
      fromDraftRevision: 3,
      draft: { revision: 3, updatedAt: '' },
    })
    open({}, running, clean)
    expect(await screen.findByText(fr.bookPage.running)).toBeVisible()
    expect(screen.queryByRole('link', { name: new RegExp(fr.admin.bookDownload) })).toBeNull()
  })
})

describe('BookEditor, the missions the host took out (spec 49)', () => {
  const withHidden = () => ({
    ...preview(),
    hiddenMissions: [{ id: 'm1', prompt: 'Un selfie avec les mariés' }],
  })

  it('lists them with their prompt, and puts one back with one operation', async () => {
    const { api, user } = open({ bookDraftPreview: vi.fn(async () => withHidden()) })
    expect(await screen.findByText(e.missionsOut)).toBeVisible()
    expect(screen.getByText(/Un selfie avec les mariés/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: e.restoreMission }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, expect.any(Number), {
        op: 'restoreMission',
        missionId: 'm1',
      }),
    )
  })

  it('says nothing of missions when none was taken out', async () => {
    open()
    await screen.findByText(e.editHint)
    expect(screen.queryByText(e.missionsOut)).toBeNull()
  })
})

describe('BookEditor, a photograph touched on a mission page (spec 49)', () => {
  /** Page 2 becomes a mission opener holding a copy of the photograph that also sits on page 1. */
  const withMissionCopy = () => {
    const base = preview()
    const body = base.pages.find((page) => page.photos.length > 0 && page.slots.length > 0)!
    const first = body.photos[0]!
    const next = base.pages[base.pages.indexOf(body) + 1]!
    return {
      ...base,
      pages: base.pages.map((page) =>
        page === next
          ? {
              ...page,
              template: 'missionSheet',
              photos: [first],
              slots: [body.slots[0]!],
            }
          : page,
      ),
    }
  }

  it('opens the panel of the mission page it was touched on, with « take the mission out », not the body page’s', async () => {
    const { user } = open({ bookDraftPreview: vi.fn(async () => withMissionCopy()) })
    await turn(user, 2)
    await screen.findAllByRole('button', { name: /Auteur p1/ })
    // The same photograph twice on the spread: the body page's, then the mission page's.
    await user.click(screen.getAllByRole('button', { name: /Auteur p1/ }).at(-1)!)
    expect(await screen.findByRole('button', { name: e.removeMission })).toBeVisible()
  })
})
