import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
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
import { BOOK_DRAFT_TEXT_MS } from './useBookDraft'

const SLUG = 'camille-et-sacha'
const e = fr.bookEditor
const WAIT = { timeout: BOOK_DRAFT_TEXT_MS + 2000 }

const withEdits = (
  edits: Partial<BookDraftDto['edits']>,
  options: Partial<BookDraftDto['options']> = {},
) => {
  const base = aBookDraft()
  return aBookDraft({
    edits: { ...base.edits, ...edits },
    options: { ...base.options, ...options },
  })
}

const preview = (over: Partial<BookPreviewDto> = {}): BookPreviewDto => {
  const base = aBookDraftPreview()
  return {
    ...base,
    pages: base.pages.map((page) => ({
      ...page,
      photos: page.photos.map((photo) => ({
        ...aPreviewPhoto(photo.id, { author: `Auteur ${photo.id}`, hearts: 3 }),
        guestCaption: photo.id === 'p1' ? 'Les verres de Mamie Jo' : null,
      })),
    })),
    chapters: [
      {
        index: 0,
        numeral: 'I',
        title: 'La cérémonie',
        subtitle: '15 h',
        firstPage: 3,
        brief: [],
        series: '',
        stickers: '',
      },
    ],
    ...over,
  }
}

const open = async (
  draft: BookDraftDto = aBookDraft(),
  pv: BookPreviewDto = preview(),
  overrides: Partial<Api> = {},
) => {
  let revision = draft.revision
  const api = fakeApi({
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
  const user = userEvent.setup()
  await user.click(await screen.findByRole('tab', { name: e.tabTexts }))
  return { api, user }
}

/** Opens a collapsible section by its title (the label of a field may carry the same words). */
const openSection = (name: string) => screen.findByText(name, { selector: 'summary *' })

const sent = (api: Api, call = 0) => vi.mocked(api.editBookDraft).mock.calls[call]?.[2]

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

describe('BookEditor, the texts and captions tab', () => {
  it('shows the automatic title grey in the empty field and writes the host’s own one when the typing pauses', async () => {
    const { api, user } = await open()
    const field = await screen.findByRole('textbox', { name: e.txTitle })
    await waitFor(() => expect(field).toHaveAttribute('placeholder', 'Mariage'))
    expect(screen.getAllByText(e.txAuto).length).toBeGreaterThan(0)
    await user.type(field, 'Léa & Karim')
    expect(api.editBookDraft).not.toHaveBeenCalled()
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1), WAIT)
    expect(sent(api)).toEqual({ op: 'setText', key: 'title', text: 'Léa & Karim' })
  })

  it('goes back to the automatic text when the host empties the field', async () => {
    const { api, user } = await open(withEdits({ texts: { title: 'Léa' } }))
    const field = await screen.findByRole('textbox', { name: e.txTitle })
    await user.clear(field)
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1), WAIT)
    expect(sent(api)).toEqual({ op: 'setText', key: 'title', text: null })
  })

  it('restores the automatic text at once, without waiting for the typing to pause', async () => {
    const { api, user } = await open(withEdits({ texts: { subtitle: 'Notre soirée' } }))
    await screen.findByRole('textbox', { name: e.txSubtitle })
    await user.click(screen.getByText(e.txRestore, { selector: 'button' }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1))
    expect(sent(api)).toEqual({ op: 'setText', key: 'subtitle', text: null })
  })

  it('says in red that a text is too long for its place, and that it only shrinks when it still fits', async () => {
    const pv = preview({
      fits: { texts: { title: 'overflow', subtitle: 'smaller' }, captions: {} },
    })
    await open(
      withEdits({ texts: { title: 'Un titre bien trop long', subtitle: 'Un peu long' } }),
      pv,
    )
    expect(await screen.findByText(e.txFitOver)).toBeVisible()
    expect(screen.getByText(e.txFitSmaller)).toBeVisible()
  })

  it('names a chapter title drawn from the programme', async () => {
    const pv = preview({ textOrigins: { 'chapter:0:title': 'programme' } })
    const { user } = await open(aBookDraft(), pv)
    await user.click(await openSection(e.txChapters))
    expect(await screen.findByText(e.txProgramme)).toBeVisible()
    const field = screen.getByRole('textbox', { name: e.txChapterTitle(1) })
    await waitFor(() => expect(field).toHaveAttribute('placeholder', 'La cérémonie'))
  })

  it('writes a chapter title as an operation on that chapter', async () => {
    const { api, user } = await open()
    await user.click(await openSection(e.txChapters))
    await user.type(await screen.findByRole('textbox', { name: e.txChapterSubtitle(1) }), 'Mairie')
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1), WAIT)
    expect(sent(api)).toEqual({
      op: 'setChapterText',
      chapter: 0,
      field: 'subtitle',
      text: 'Mairie',
    })
  })

  it('offers the back cover only for the print version', async () => {
    await open()
    await screen.findByRole('textbox', { name: e.txTitle })
    expect(screen.queryByRole('textbox', { name: e.txBack })).toBeNull()
  })

  it('offers the back cover text when the book is made for print', async () => {
    await open(withEdits({}, { printVersion: true }))
    expect(await screen.findByRole('textbox', { name: e.txBack })).toBeInTheDocument()
  })

  it('adds a dedication only once its words are typed, and takes it out again', async () => {
    const { api, user } = await open()
    await user.click(await openSection(e.txDedication))
    await user.click(screen.getByRole('button', { name: e.txDedicationAdd }))
    await user.type(screen.getByRole('textbox', { name: e.txDedicationText }), 'À nos parents')
    await user.type(screen.getByRole('textbox', { name: e.txDedicationSignature }), 'Léa')
    // Leaving the words for the signature writes them at once; the signature follows when the typing pauses.
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(2), WAIT)
    expect(sent(api)).toEqual({
      op: 'setDedication',
      value: { text: 'À nos parents', signature: '' },
    })
    expect(sent(api, 1)).toEqual({
      op: 'setDedication',
      value: { text: 'À nos parents', signature: 'Léa' },
    })
  })

  it('takes a written dedication out with one operation', async () => {
    const { api, user } = await open(
      withEdits({ dedication: { text: 'À nos parents', signature: '' } }),
    )
    await user.click(await openSection(e.txDedication))
    await user.click(screen.getByRole('button', { name: e.txDedicationRemove }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1))
    expect(sent(api)).toEqual({ op: 'setDedication', value: null })
  })

  it('takes the dedication out when its words are emptied', async () => {
    const { api, user } = await open(
      withEdits({ dedication: { text: 'À nos parents', signature: 'Léa' } }),
    )
    await user.click(await openSection(e.txDedication))
    await user.clear(screen.getByRole('textbox', { name: e.txDedicationText }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1))
    expect(sent(api)).toEqual({ op: 'setDedication', value: null })
  })

  it('adds a page of text and removes it', async () => {
    const { api, user } = await open(
      withEdits({ textPages: [{ id: 'p9', chapter: null, title: 'Mot', text: 'Bonjour' }] }),
    )
    await user.click(await openSection(e.txPages))
    await user.click(screen.getByRole('button', { name: e.txPageAdd }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1))
    expect(sent(api)).toEqual({ op: 'addTextPage', chapter: null })
    await user.click(screen.getByRole('button', { name: e.txPageRemove }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(2))
    expect(sent(api, 1)).toEqual({ op: 'deletePage', page: 'p9' })
  })

  it('writes the title and the words of an added page as one operation', async () => {
    const { api, user } = await open(
      withEdits({ textPages: [{ id: 'p9', chapter: null, title: 'Mot', text: 'Bonjour' }] }),
    )
    await user.click(await openSection(e.txPages))
    await user.type(screen.getByRole('textbox', { name: e.txPageText }), '!')
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1), WAIT)
    expect(sent(api)).toEqual({ op: 'setTextPage', id: 'p9', title: 'Mot', text: 'Bonjour!' })
  })
})

describe('BookEditor, the captions list', () => {
  const openCaptions = async (draft: BookDraftDto = aBookDraft(), pv = preview()) => {
    const made = await open(draft, pv)
    await made.user.click(await openSection(e.txCaptions))
    return made
  }

  it('counts the captions by who wrote them and filters the list', async () => {
    const { user } = await openCaptions()
    expect(await screen.findByRole('button', { name: e.txFilterAll(3) })).toBeVisible()
    expect(screen.getByRole('button', { name: e.txFilterGuest(1) })).toBeVisible()
    expect(screen.getByRole('button', { name: e.txFilterNone(2) })).toBeVisible()
    await user.click(screen.getByRole('button', { name: e.txFilterGuest(1) }))
    expect(screen.getAllByText(e.photoOf('Auteur p1'))).toHaveLength(1)
    expect(screen.queryByText(e.photoOf('Auteur p2'))).toBeNull()
  })

  it('hides the caption of a photograph from its row', async () => {
    const { api, user } = await openCaptions()
    const row = (await screen.findByText(e.photoOf('Auteur p1'))).closest('li') as HTMLElement
    await user.click(within(row).getByRole('button', { name: e.captionNone }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1))
    expect(sent(api)).toEqual({ op: 'setCaption', photoId: 'p1', caption: { mode: 'hidden' } })
  })

  it('tells the host in the row that their own caption does not fit', async () => {
    const draft = withEdits({ captions: { p2: { mode: 'own', text: 'Une très longue légende' } } })
    const pv = preview({ fits: { texts: {}, captions: { p2: 'overflow' } } })
    await openCaptions(draft, pv)
    const row = (await screen.findByText(e.photoOf('Auteur p2'))).closest('li') as HTMLElement
    expect(within(row).getByText(e.captionFitOver)).toBeVisible()
  })
})

describe('BookEditor, the guest book', () => {
  const words = {
    items: [
      {
        id: 'm1',
        text: 'Quelle journée !',
        authorName: 'Tante Françoise',
        status: 'published' as const,
        createdAt: '2026-12-19T10:00:00.000Z',
        allowedDecisions: [],
        voice: null,
      },
      {
        id: 'm2',
        text: 'Bravo',
        authorName: 'Hugo',
        status: 'published' as const,
        createdAt: '2026-12-19T10:01:00.000Z',
        allowedDecisions: [],
        voice: null,
      },
    ],
    pendingCount: 0,
    voiceProcessing: 0,
    voiceSealed: false,
    voiceOpensAtMs: null,
    serverNowMs: 0,
  }
  const openGuestbook = async (draft: BookDraftDto) => {
    const guestbookQueue = vi.fn(async () => words)
    const made = await open(draft, preview(), { guestbookQueue })
    await made.user.click(await openSection(e.txGuestbook))
    return { ...made, guestbookQueue }
  }

  it('reads only the published words', async () => {
    const { guestbookQueue } = await openGuestbook(withEdits({}, { includeGuestbook: true }))
    await screen.findByText('Quelle journée !')
    expect(guestbookQueue).toHaveBeenCalledWith(SLUG, expect.anything(), { status: 'published' })
    expect(screen.getByText(e.txGuestbookCount(2, 2))).toBeVisible()
  })

  it('takes a word out of the book, and makes another the quotation', async () => {
    const { api, user } = await openGuestbook(withEdits({}, { includeGuestbook: true }))
    await user.click(await screen.findByRole('checkbox', { name: e.txGuestbookInclude('Hugo') }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1))
    expect(sent(api)).toEqual({ op: 'setGuestbook', messageId: 'm2', included: false })
    const row = screen.getByText('Quelle journée !').closest('li') as HTMLElement
    await user.click(within(row).getByRole('button', { name: e.txGuestbookQuote }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(2))
    expect(sent(api, 1)).toEqual({ op: 'setQuote', messageId: 'm1' })
  })

  it('says the guest book is off in the settings instead of listing words nobody will read', async () => {
    const { guestbookQueue } = await openGuestbook(withEdits({}, { includeGuestbook: false }))
    expect(await screen.findByText(e.txGuestbookOff)).toBeVisible()
    expect(screen.queryByText('Quelle journée !')).toBeNull()
    expect(guestbookQueue).not.toHaveBeenCalled()
  })

  it('does not offer the quotation for a word that is out of the book', async () => {
    await openGuestbook(
      withEdits({ guestbook: { excluded: ['m2'], quote: null } }, { includeGuestbook: true }),
    )
    const row = (await screen.findByText('Bravo')).closest('li') as HTMLElement
    expect(within(row).getByRole('button', { name: e.txGuestbookQuote })).toBeDisabled()
  })
})

describe('BookEditor, what the book repaired by itself', () => {
  it('says in the proof that a page was redone and that the cover was replaced', async () => {
    const draft = aBookDraft({
      notices: [
        { key: 'refreshed:p3', kind: 'pageRefreshed', pageId: 'p3' },
        { key: 'cover:reset', kind: 'coverReset' },
      ],
      proof: {
        block: [],
        check: [
          { key: 'refreshed:p3', kind: 'pageRefreshed', pageId: 'p3' },
          { key: 'cover:reset', kind: 'coverReset' },
        ],
        acked: [],
        ok: [],
        info: [],
      },
    })
    const api = fakeApi({
      bookDraft: vi.fn(async () => draft),
      bookDraftPreview: vi.fn(async () => preview()),
    })
    const book: AlbumBookDto = {
      ...aNoBook(),
      draft: { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' },
    }
    renderWithProviders(<BookEditor slug={SLUG} book={book} reloadBook={vi.fn()} />, { api })
    expect(await screen.findByText(e.noticePageRefreshedTitle)).toBeVisible()
    expect(screen.getByText(e.noticeCoverResetTitle)).toBeVisible()
  })
})
