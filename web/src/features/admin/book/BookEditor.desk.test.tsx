import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../lib/http'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type {
  AlbumBookDto,
  BookDraftDto,
  BookDraftEditDto,
  BookPreviewDto,
} from '../../../lib/api/dto'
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
import { BookViewer } from './BookViewer'
import { faceOfText, photosOf, textKeysOfSheet } from './bookEditorModel'
import { sheetsOf } from './bookSpreads'
import { flushPromises } from '../../../testing/flushPromises'

/** The desktop editor, UAT round (spec 47): what the host sees when a text is too long, and the small things around it. */
const SLUG = 'camille-et-sacha'
const e = fr.bookEditor

const preview = (): BookPreviewDto => {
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

const open = (
  draft: BookDraftDto,
  pv: BookPreviewDto = preview(),
  overrides: Partial<Api> = {},
) => {
  let revision = draft.revision
  const api: Api = fakeApi({
    bookDraft: vi.fn(async () => ({ ...draft, revision })),
    bookDraftPreview: vi.fn(async () => pv),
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

const tooLongTitle = (): BookDraftDto =>
  aBookDraft({
    proof: {
      block: [{ key: 'textOverflow:title', kind: 'textOverflow', textKey: 'title' }],
      check: [],
      acked: [],
      ok: [],
      info: [],
    },
  })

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

describe('BookEditor, a text that does not fit', () => {
  it('leads from the red point to the field of that text, in the Textes tab, with the cursor in it', async () => {
    const { user } = open(tooLongTitle())
    await screen.findByRole('group', { name: fr.bookPage.previewLabel })
    await showProof()
    await user.click(await screen.findByRole('button', { name: e.proofEditText }))
    const field = await screen.findByRole('textbox', { name: e.txTitle })
    expect(screen.getByRole('button', { name: fr.bookPage.groupTexts })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    await waitFor(() => expect(field).toHaveFocus())
    // The book has turned to the cover, framed in red beside the field.
    await waitFor(() =>
      expect(document.querySelector('[data-book-page][data-overflow="true"]')).not.toBeNull(),
    )
  })

  it('opens the section of a chapter title that is closed, and puts the cursor in it', async () => {
    const pv = preview()
    const draft = aBookDraft({
      proof: {
        block: [{ key: 'textOverflow:c', kind: 'textOverflow', textKey: 'chapter:0:title' }],
        check: [],
        acked: [],
        ok: [],
        info: [],
      },
    })
    const { user } = open(draft, {
      ...pv,
      chapters: [
        {
          index: 0,
          numeral: 'I',
          hour: '21',
          title: 'La cérémonie',
          subtitle: '15 h',
          firstPage: 3,
          brief: [],
          printed: { title: true, subtitle: true },
          series: '',
          stickers: '',
        },
      ],
    })
    await showProof()
    await user.click(await screen.findByRole('button', { name: e.proofEditText }))
    const field = await screen.findByRole('textbox', { name: e.txChapterTitle(1) })
    await waitFor(() => expect(field).toHaveFocus())
  })

  it('keeps « Valider le livre » off and says why while a point is red', async () => {
    open(tooLongTitle())
    const button = await screen.findByRole('button', { name: e.validate })
    // Once the pages are drawn the button would be on, were it not for the red point.
    await waitFor(() => expect(screen.getByRole('button', { name: e.browse })).toBeEnabled())
    await flushPromises()
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(e.validateBlocked(1))
  })
})

describe('BookViewer, the face of a text that does not fit', () => {
  const Harness = ({ keys }: { readonly keys: ReadonlySet<string> }) => {
    const [face, setFace] = useState(0)
    return (
      <BookViewer
        preview={preview()}
        face={face}
        onFace={setFace}
        single
        strip={false}
        overflowKeys={keys}
      />
    )
  }

  it('is framed in red: the cover, for a title that is too long', () => {
    const { container } = renderWithProviders(<Harness keys={new Set(['title'])} />, {
      route: '/',
    })
    expect(container.querySelector('[data-book-page][data-overflow="true"]')).not.toBeNull()
  })

  it('is not framed when the text that is too long lives on another face', () => {
    const { container } = renderWithProviders(<Harness keys={new Set(['back'])} />, {
      route: '/',
    })
    expect(container.querySelector('[data-overflow]')).toBeNull()
  })

  it('is not framed when every text fits', () => {
    const { container } = renderWithProviders(<Harness keys={new Set()} />, { route: '/' })
    expect(container.querySelector('[data-overflow]')).toBeNull()
  })
})

describe('the faces that draw the texts', () => {
  it('finds the cover for the title, the back for the back cover, and a page for a text page', () => {
    const pv = preview()
    const sheets = sheetsOf(pv)
    expect(textKeysOfSheet(sheets[0]!)).toEqual(['title', 'subtitle'])
    expect(faceOfText(pv, 'title')?.face).toBe(0)
    expect(faceOfText(pv, 'back')?.face).toBe(sheets.length - 1)
    expect(faceOfText(pv, 'nothing:here')).toBeNull()
  })
})

describe('the photographs of the captions list', () => {
  it('counts a photograph once, though a favourites page shows it a second time', () => {
    const pv = preview()
    const first = pv.pages.find((page) => page.photos.length > 0)!
    const copy = { ...first, id: 'favourites-copy', template: 'favourites' }
    const withCopy = { ...pv, pages: [...pv.pages, copy] }
    const once = photosOf(withCopy).map((place) => place.photo.id)
    expect(new Set(once).size).toBe(once.length)
    expect(photosOf(withCopy).find((place) => place.photo.id === first.photos[0]!.id)?.pageId).toBe(
      first.id,
    )
  })
})

describe('BookEditor, the toasts and the panel', () => {
  it('says one thing at a time: the second sentence replaces the first instead of piling up over the tray', async () => {
    const draft = aBookDraft({
      proof: {
        block: [],
        check: [
          { key: 'captionNoBox:p1', kind: 'captionNoBox', photoIds: ['p1'] },
          { key: 'captionNoBox:p2', kind: 'captionNoBox', photoIds: ['p2'] },
        ],
        acked: [],
        ok: [],
        info: [],
      },
    })
    const { user } = open(draft)
    await showProof()
    const leave = await screen.findAllByRole('button', { name: e.leaveAsIs })
    await user.click(leave[0]!)
    expect(await screen.findByText(e.acked)).toBeVisible()
    await user.click(leave[1]!)
    await waitFor(() => expect(screen.getAllByText(e.acked)).toHaveLength(1))
  })

  it('starts each tab at the top of the panel, not where the last tab was left (the heading is not cut)', async () => {
    const { user } = open(tooLongTitle())
    await screen.findByRole('group', { name: fr.bookPage.previewLabel })
    const panel = document.getElementById('book-panel')!
    panel.scrollTop = 240
    await user.click(screen.getByRole('button', { name: fr.admin.bookMore }))
    await user.click(screen.getByRole('button', { name: e.proofTitle }))
    expect(panel.scrollTop).toBe(0)
  })
})

describe('the faces of a chapter opener', () => {
  it('draws a chapter that names no index as the first one, and a double-page opener on its left face only', () => {
    const pv = preview()
    const page = { ...pv.pages[0]!, id: 'c1', template: 'chapter', chapter: null }
    const wide = { ...pv.pages[0]!, id: 'w1', template: 'wide', span: 2 as const, chapter: 1 }
    const sheets = sheetsOf({ ...pv, pages: [page, wide] })
    const keys = sheets.map((sheet) => textKeysOfSheet(sheet))
    expect(keys.flat().filter((key) => key === 'chapter:0:title')).toHaveLength(1)
    expect(keys.flat().filter((key) => key === 'chapter:1:title')).toHaveLength(1)
  })
})

describe('textKeysOfSheet, which texts each kind of face draws', () => {
  const base = preview().pages[0]!
  const page = (template: string, over: Record<string, unknown> = {}) => ({
    kind: 'page' as const,
    page: { ...base, id: 'x1', template, chapter: 2, ...over },
    index: 0,
    half: null,
    number: 1,
  })
  it.each([
    [{ kind: 'back' as const }, ['back']],
    [{ kind: 'inside' as const }, []],
    [page('thanks'), ['thanksTitle']],
    [page('end'), ['endNote']],
    [page('dedication'), ['dedication', 'dedicationSignature']],
    [page('textPage'), ['textPage:x1', 'textPageTitle:x1']],
    [page('textPage', { id: null }), []],
    [page('chapter'), ['chapter:2:title', 'chapter:2:subtitle']],
    [page('single'), []],
  ])('face %#', (sheet, keys) => {
    expect(textKeysOfSheet(sheet as never)).toEqual(keys)
  })
})

describe('BookEditor, a failure is not wiped by the success that follows', () => {
  it('keeps the failure toast on screen when a later operation succeeds', async () => {
    const draft = aBookDraft({
      proof: {
        block: [],
        check: [
          { key: 'captionNoBox:p1', kind: 'captionNoBox', photoIds: ['p1'] },
          { key: 'captionNoBox:p2', kind: 'captionNoBox', photoIds: ['p2'] },
        ],
        acked: [],
        ok: [],
        info: [],
      },
    })
    let calls = 0
    const { user } = open(draft, preview(), {
      editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
        calls += 1
        if (calls === 1) throw new ApiError(400, 'book.editInvalid')
        return {
          ...draft,
          revision: draft.revision + 1,
          inverse: { op: 'restorePhoto', photoId: 'p1' },
        }
      }),
    })
    await showProof()
    const leave = await screen.findAllByRole('button', { name: e.leaveAsIs })
    await user.click(leave[0]!)
    expect(await screen.findByRole('alert')).toBeVisible()
    await user.click(leave[1]!)
    expect(await screen.findByText(e.acked)).toBeVisible()
    expect(screen.getByRole('alert')).toBeVisible()
  })

  it('finds the page number of a text drawn on a numbered page', () => {
    const pv = preview()
    const textPage = { ...pv.pages[0]!, id: 'tp1', template: 'textPage' }
    const found = faceOfText({ ...pv, pages: [...pv.pages, textPage] }, 'textPage:tp1')
    expect(found?.number).toBe(pv.pages.reduce((n, p) => n + p.span, 0) + 1)
  })
})
