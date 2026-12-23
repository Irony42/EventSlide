import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../../lib/http'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type {
  AlbumBookDto,
  BookDraftDto,
  BookDraftEditDto,
  BookDraftOptionsDto,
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

const preview = (
  over: { guestCaption?: string | null; fit?: 'ok' | 'smaller' | 'overflow' } = {},
) => {
  const base = aBookDraftPreview()
  return {
    ...base,
    pages: base.pages.map((page) => ({
      ...page,
      photos: page.photos.map((photo) => ({
        ...aPreviewPhoto(photo.id, { author: `Auteur ${photo.id}`, hearts: 3 }),
        guestCaption: photo.id === 'p1' ? (over.guestCaption ?? 'Les verres de Mamie Jo') : null,
      })),
    })),
    ...(over.fit === undefined ? {} : { fits: { texts: {}, captions: { p1: over.fit } } }),
  }
}

const open = (
  overrides: Partial<Api> = {},
  draft: BookDraftDto = aBookDraft(),
  pv: ReturnType<typeof preview> = preview(),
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
  return { api, user: userEvent.setup() }
}

const selectFirstPhoto = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: fr.bookPage.next }))
  await user.click(await screen.findByRole('button', { name: /Auteur p1/ }))
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

const optionsAnswer = (
  draft: BookDraftDto,
  dryRun: boolean,
  planKept = true,
): BookDraftOptionsDto => ({
  ...draft,
  dryRun,
  report: { lostChapterTitles: [1], rearrangedPages: 2, planKept },
})

describe('BookEditor, the settings tab', () => {
  const designed = aBookDraft({
    options: { ...aBookDraft().options, cover: 'plain', hourFooter: true, language: 'de' },
  })

  const openSettings = async (overrides: Partial<Api> = {}) => {
    const made = open(overrides, designed)
    await screen.findByRole('tab', { name: e.tabSettings })
    await made.user.click(screen.getByRole('tab', { name: e.tabSettings }))
    return made
  }

  it('shows the cover photograph in the window of each style card (spec 53, P15)', async () => {
    await openSettings()

    await waitFor(() => expect(document.querySelectorAll('img[data-cover-window]')).toHaveLength(8))
  })

  it('asks what a change of style would cost before changing anything, and shows it', async () => {
    const recomposeBookDraft = vi.fn(async (_s: string, _r: number, _o: unknown, dryRun: boolean) =>
      optionsAnswer(aBookDraft({ revision: 9 }), dryRun),
    )
    const { user } = await openSettings({ recomposeBookDraft })
    await user.click(screen.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.noir) }))
    await user.click(screen.getByRole('button', { name: e.settingsApply }))
    const dialog = await screen.findByRole('dialog')
    expect(recomposeBookDraft).toHaveBeenCalledTimes(1)
    expect(recomposeBookDraft.mock.calls[0]?.[3]).toBe(true)
    expect(within(dialog).getByText(e.settingsRearranged(2))).toBeVisible()
    expect(within(dialog).getByText(e.settingsLostTitles('2'))).toBeVisible()
    expect(within(dialog).getByText(e.settingsPlanKept)).toBeVisible()
  })

  it('never takes the answer of a dry run for the draft: the next write is still on the revision the host read', async () => {
    const recomposeBookDraft = vi.fn(async (_s: string, _r: number, _o: unknown, dryRun: boolean) =>
      optionsAnswer(aBookDraft({ revision: 9 }), dryRun),
    )
    const { api, user } = await openSettings({ recomposeBookDraft })
    await user.click(screen.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.noir) }))
    await user.click(screen.getByRole('button', { name: e.settingsApply }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: fr.app.cancel }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    await user.click(screen.getByRole('tab', { name: e.tabEdit }))
    await selectFirstPhoto(user)
    await user.click(await screen.findByRole('button', { name: e.captionNone }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalled())
    expect(vi.mocked(api.editBookDraft).mock.calls[0]?.[1]).toBe(1)
  })

  it('leaves the draft alone when the host cancels the report', async () => {
    const recomposeBookDraft = vi.fn(async (_s: string, _r: number, _o: unknown, dryRun: boolean) =>
      optionsAnswer(aBookDraft({ revision: 9 }), dryRun),
    )
    const { user } = await openSettings({ recomposeBookDraft })
    await user.click(screen.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.noir) }))
    await user.click(screen.getByRole('button', { name: e.settingsApply }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: fr.app.cancel }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(recomposeBookDraft).toHaveBeenCalledTimes(1)
  })

  it('recomposes for real once confirmed, with the whole of the options: the design choices and the language go back as they were', async () => {
    const recomposeBookDraft = vi.fn(async (_s: string, _r: number, _o: unknown, dryRun: boolean) =>
      optionsAnswer(aBookDraft({ revision: 9 }), dryRun),
    )
    const { user } = await openSettings({ recomposeBookDraft })
    await user.click(screen.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.noir) }))
    await user.click(screen.getByRole('button', { name: e.settingsApply }))
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: e.settingsConfirm }))
    await waitFor(() => expect(recomposeBookDraft).toHaveBeenCalledTimes(2))
    const [, revision, body, dryRun] = recomposeBookDraft.mock.calls[1] ?? []
    expect(dryRun).toBe(false)
    expect(revision).toBe(1)
    expect(body).toMatchObject({ style: 'noir', cover: 'plain', hourFooter: true, language: 'de' })
  })

  const pickNoir = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.noir) }))
    await user.click(screen.getByRole('button', { name: e.settingsApply }))
  }

  it('says why when the server refuses the question, and opens no report', async () => {
    const recomposeBookDraft = vi.fn(async (): Promise<BookDraftOptionsDto> => {
      throw new ApiError(400, 'request.invalid')
    })
    const { user } = await openSettings({ recomposeBookDraft })
    await pickNoir(user)
    await waitFor(() => expect(recomposeBookDraft).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reads the draft again, and says the book moved, when a change of settings meets a conflict', async () => {
    const recomposeBookDraft = vi.fn(async (): Promise<BookDraftOptionsDto> => {
      throw new ApiError(409, 'book.draftConflict')
    })
    const { api, user } = await openSettings({ recomposeBookDraft })
    await pickNoir(user)
    expect(await screen.findByText(e.changedElsewhere)).toBeVisible()
    expect(vi.mocked(api.bookDraft).mock.calls.length).toBeGreaterThan(1)
  })

  it('keeps the report short when the layout is redone and nothing of the host’s is lost', async () => {
    const recomposeBookDraft = vi.fn(
      async (_s: string, _r: number, _o: unknown, dryRun: boolean) => ({
        ...aBookDraft({ revision: 9 }),
        dryRun,
        report: { lostChapterTitles: [], rearrangedPages: 0, planKept: false },
      }),
    )
    const { user } = await openSettings({ recomposeBookDraft })
    await pickNoir(user)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).queryByText(e.settingsPlanKept)).toBeNull()
    expect(within(dialog).queryByText(e.settingsRearranged(1))).toBeNull()
    expect(within(dialog).getByText(e.settingsKept)).toBeVisible()
  })

  it('says why when the recompose itself is refused after the host confirmed', async () => {
    const recomposeBookDraft = vi.fn(
      async (_s: string, _r: number, _o: unknown, dryRun: boolean) => {
        if (!dryRun) throw new ApiError(429, 'rateLimit.exceeded')
        return optionsAnswer(aBookDraft({ revision: 9 }), dryRun)
      },
    )
    const { user } = await openSettings({ recomposeBookDraft })
    await pickNoir(user)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: e.settingsConfirm }))
    await waitFor(() => expect(recomposeBookDraft).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByText(e.settingsApplied)).toBeNull()
  })

  it('says the settings are applied once the recompose is made, and forgets the undo of before', async () => {
    const { user } = await openSettings()
    await pickNoir(user)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: e.settingsConfirm }))
    expect(await screen.findByText(e.settingsApplied)).toBeVisible()
    expect(screen.getByRole('button', { name: e.undo })).toBeDisabled()
  })

  it('does not offer the switch of captions: each photograph says for itself', async () => {
    await openSettings()
    expect(screen.queryByRole('checkbox', { name: fr.admin.bookShowCaptions })).toBeNull()
  })
})

describe('BookEditor, the caption chooser', () => {
  it('offers the guest’s caption, none, or the host’s own, and starts on the guest’s', async () => {
    const { user } = open()
    await selectFirstPhoto(user)
    const group = await screen.findByRole('group', { name: e.captionHeading })
    expect(
      within(group).getByRole('button', { name: e.captionGuest('Auteur p1') }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(within(group).getByRole('button', { name: e.captionNone })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(within(group).getByRole('button', { name: e.captionOwn })).toBeVisible()
  })

  it('hides the caption without rewriting the guest’s', async () => {
    const { api, user } = open()
    await selectFirstPhoto(user)
    await user.click(await screen.findByRole('button', { name: e.captionNone }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'setCaption',
        photoId: 'p1',
        caption: { mode: 'hidden' },
      }),
    )
  })

  it('gives the guest’s caption back by deleting the host’s choice, never by copying the text', async () => {
    const draft = aBookDraft({
      edits: { ...aBookDraft().edits, captions: { p1: { mode: 'hidden' } } },
    })
    const { api, user } = open({}, draft)
    await selectFirstPhoto(user)
    await user.click(await screen.findByRole('button', { name: e.captionGuest('Auteur p1') }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'setCaption',
        photoId: 'p1',
        caption: null,
      }),
    )
  })

  it('pre-fills « La mienne » with the guest’s caption, in the field only, and writes it as the host’s own', async () => {
    const { api, user } = open()
    await selectFirstPhoto(user)
    await user.click(await screen.findByRole('button', { name: e.captionOwn }))
    expect(screen.getByRole('textbox', { name: e.captionYours })).toHaveValue(
      'Les verres de Mamie Jo',
    )
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, {
        op: 'setCaption',
        photoId: 'p1',
        caption: { mode: 'own', text: 'Les verres de Mamie Jo' },
      }),
    )
  })

  it('writes a caption once when the typing pauses, not at every key', async () => {
    const draft = aBookDraft({
      edits: { ...aBookDraft().edits, captions: { p1: { mode: 'own', text: 'Ab' } } },
    })
    const { api, user } = open({}, draft)
    await selectFirstPhoto(user)
    const field = await screen.findByRole('textbox', { name: e.captionYours })
    await user.type(field, 'cde')
    expect(api.editBookDraft).not.toHaveBeenCalled()
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1), {
      timeout: BOOK_DRAFT_TEXT_MS + 2000,
    })
    expect(vi.mocked(api.editBookDraft).mock.calls[0]?.[2]).toEqual({
      op: 'setCaption',
      photoId: 'p1',
      caption: { mode: 'own', text: 'Abcde' },
    })
  })

  it('writes nothing for a field the host emptied before the typing paused', async () => {
    const draft = aBookDraft({
      edits: { ...aBookDraft().edits, captions: { p1: { mode: 'own', text: 'Ab' } } },
    })
    const { api, user } = open({}, draft)
    await selectFirstPhoto(user)
    const field = await screen.findByRole('textbox', { name: e.captionYours })
    await user.type(field, 'c')
    await user.clear(field)
    await new Promise((resolve) => setTimeout(resolve, BOOK_DRAFT_TEXT_MS + 300))
    expect(api.editBookDraft).not.toHaveBeenCalled()
  })

  it('does not let a text still being typed override the choice made right after it', async () => {
    const draft = aBookDraft({
      edits: { ...aBookDraft().edits, captions: { p1: { mode: 'own', text: 'Ab' } } },
    })
    const { api, user } = open({}, draft)
    await selectFirstPhoto(user)
    const field = await screen.findByRole('textbox', { name: e.captionYours })
    await user.type(field, 'c')
    fireEvent.click(screen.getByRole('button', { name: e.captionNone }))
    await new Promise((resolve) => setTimeout(resolve, BOOK_DRAFT_TEXT_MS + 300))
    const sent = vi.mocked(api.editBookDraft).mock.calls.map((call) => call[2])
    expect(sent).toEqual([{ op: 'setCaption', photoId: 'p1', caption: { mode: 'hidden' } }])
  })

  it('says why when writing the typed caption is refused', async () => {
    const draft = aBookDraft({
      edits: { ...aBookDraft().edits, captions: { p1: { mode: 'own', text: 'Ab' } } },
    })
    const { user } = open(
      {
        editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => {
          throw new ApiError(429, 'rateLimit.exceeded')
        }),
      },
      draft,
    )
    await selectFirstPhoto(user)
    const field = await screen.findByRole('textbox', { name: e.captionYours })
    await user.type(field, 'c')
    await user.tab()
    expect(await screen.findByRole('alert')).toBeVisible()
  })

  it('does not write « La mienne » while there is no text to write', async () => {
    const { api, user } = open({}, aBookDraft(), preview({ guestCaption: '' }))
    await selectFirstPhoto(user)
    await user.click(await screen.findByRole('button', { name: e.captionOwn }))
    expect(screen.getByRole('textbox', { name: e.captionYours })).toHaveValue('')
    expect(screen.queryByText(e.captionFitOk)).toBeNull()
    expect(api.editBookDraft).not.toHaveBeenCalled()
  })

  it('writes what is waiting at once when the host leaves the field', async () => {
    const draft = aBookDraft({
      edits: { ...aBookDraft().edits, captions: { p1: { mode: 'own', text: 'Ab' } } },
    })
    const { api, user } = open({}, draft)
    await selectFirstPhoto(user)
    const field = await screen.findByRole('textbox', { name: e.captionYours })
    await user.type(field, 'c')
    await user.tab()
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalledTimes(1), { timeout: 500 })
  })

  const own = (text: string) =>
    aBookDraft({ edits: { ...aBookDraft().edits, captions: { p1: { mode: 'own', text } } } })

  it('says in red that a caption is too long, and blocks the validation', async () => {
    const { user } = open({}, own('x'.repeat(100)), preview({ fit: 'overflow' }))
    await selectFirstPhoto(user)
    expect(await screen.findByText(e.captionFitOver)).toBeVisible()
    expect(screen.getByRole('alert', { name: '' })).toBeDefined()
    expect(screen.getByRole('button', { name: e.validate })).toBeDisabled()
  })

  it('says a caption that shrinks still fits, and leaves the validation open', async () => {
    const { user } = open({}, own('Un texte'), preview({ fit: 'smaller' }))
    await selectFirstPhoto(user)
    expect(await screen.findByText(e.captionFitSmaller)).toBeVisible()
    await waitFor(() => expect(screen.getByRole('button', { name: e.validate })).toBeEnabled())
  })

  it('counts past the ceiling as too long before anything is written', async () => {
    const { api, user } = open({}, own('Un'))
    await selectFirstPhoto(user)
    const field = await screen.findByRole('textbox', { name: e.captionYours })
    fireEvent.change(field, { target: { value: 'y'.repeat(141) } })
    expect(screen.getByText(e.captionFitOver)).toBeVisible()
    await user.tab()
    expect(api.editBookDraft).not.toHaveBeenCalled()
  })
})

describe('BookEditor, the tray', () => {
  it('writes the hearts of a photograph left out as a badge, spelled out for a screen reader', async () => {
    const draft = aBookDraft({
      tray: {
        photos: [{ id: 't1', thumbUrl: '/t1.jpg', hearts: 15 }],
        total: 1,
      },
    })
    const { user } = open({}, draft)
    await user.click(
      await screen.findByRole('button', { name: new RegExp(`^${fr.bookEditor.trayTitle}`) }),
    )
    const badge = await screen.findByRole('img', { name: fr.bookEditor.photoHearts(15) })
    expect(badge).toHaveTextContent('♥ 15')
  })
})
