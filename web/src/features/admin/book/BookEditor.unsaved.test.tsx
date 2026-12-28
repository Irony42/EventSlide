import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { AlbumBookDto, BookDraftEditDto, BookEdit } from '../../../lib/api/dto'
import { ApiError } from '../../../lib/http'
import { deferred } from '../../../testing/deferred'
import { installDialogStub } from '../../../testing/dialogStub'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBook,
  aBookDraft,
  aBookDraftPreview,
  aBookPreview,
  aNoBook,
  aPreviewPage,
  aPreviewPhoto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookEditor } from './BookEditor'
import { BOOK_PHONE_QUERY } from './useBookPhone'
import { historyGivenBack } from '../../../testing/historyGivenBack'

installDialogStub()

/*
 * What the editor says of the host's last gestures: a text that is not saved stays said where the host is, the line
 * « Annuler » names what it takes back, and a refusal is not carried from one photograph to the next.
 */
const SLUG = 'camille-et-sacha'
const e = fr.bookEditor

let original: typeof window.matchMedia
let onPhone = true
beforeAll(() => {
  original = window.matchMedia
})
beforeEach(() => {
  onPhone = true
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
  window.matchMedia = ((query: string) => ({
    matches: onPhone && query === BOOK_PHONE_QUERY,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia
})
afterEach(async () => {
  cleanup()
  window.matchMedia = original
  await historyGivenBack()
})

const slot = {
  x: 10,
  y: 10,
  w: 80,
  h: 40,
  hero: false,
  contain: false,
  caption: { room: 0, box: null, credit: null },
}

const plan = () => {
  const base = aBookPreview()
  return {
    ...aBookDraftPreview(),
    pages: [
      aPreviewPage(
        'twoStack',
        [aPreviewPhoto('p1', { author: 'Léa' }), aPreviewPhoto('p2', { author: 'Noah' })],
        [],
        [slot, { ...slot, y: 55 }],
        { id: 'a' },
      ),
      { ...base.pages.at(-1)!, id: 'c' },
    ],
  }
}

/** `title`: the host's own title, as the server holds and draws it. */
const open = (made?: AlbumBookDto, title?: string) => {
  let revision = 1
  /** The operations the server refuses for good, and why. */
  const refusing = new Map<BookEdit['op'], string>()
  /** The operations the server cannot take for now. */
  const failing = new Set<BookEdit['op']>()
  const held = new Map<BookEdit['op'], Promise<void>>()
  /** Keeps the answer to an operation back until the returned function is called. */
  const hold = (op: BookEdit['op']) => {
    const gate = deferred<void>()
    held.set(op, gate.promise)
    return () => gate.resolve()
  }
  const api = fakeApi({
    bookDraft: vi.fn(async () => {
      const draft = { ...aBookDraft(), revision }
      return title === undefined ? draft : { ...draft, edits: { ...draft.edits, texts: { title } } }
    }),
    bookDraftPreview: vi.fn(async () => {
      const drawn = plan()
      return title === undefined ? drawn : { ...drawn, cover: { ...drawn.cover, title } }
    }),
    editBookDraft: vi.fn(async (_slug, _at, edit: BookEdit): Promise<BookDraftEditDto> => {
      await held.get(edit.op)
      if (failing.has(edit.op)) throw new ApiError(503, 'network.offline')
      const reason = refusing.get(edit.op)
      if (reason !== undefined) throw new ApiError(400, 'book.editInvalid', { reason })
      revision += 1
      const saved = aBookDraft()
      const captions =
        edit.op === 'setCaption' && edit.caption !== null
          ? { [edit.photoId]: edit.caption }
          : saved.edits.captions
      return {
        ...saved,
        revision,
        edits: { ...saved.edits, captions },
        inverse: { op: 'restorePhoto', photoId: `p${revision}` },
      }
    }),
  })
  const book = { ...aNoBook(), draft: { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' } }
  renderWithProviders(<BookEditor slug={SLUG} book={made ?? book} reloadBook={vi.fn()} />, { api })
  return { api, failing, refusing, hold, user: userEvent.setup() }
}

type User = ReturnType<typeof userEvent.setup>

const touch = async (user: User, name: 'Léa' | 'Noah') => {
  await user.click(await screen.findByRole('button', { name: new RegExp(name) }))
  return screen.findByRole('dialog', { name: e.photoOf(name) })
}
const closeSheet = async (user: User, sheet: HTMLElement) => {
  await user.click(within(sheet).getByRole('button', { name: e.closeSheet }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}
/** A caption of the host's, typed and left. */
const caption = async (user: User, sheet: HTMLElement, words: string) => {
  await user.click(within(sheet).getByRole('button', { name: e.captionOwn }))
  const field = within(sheet).getByRole('textbox', { name: e.captionYours })
  await user.clear(field)
  await user.type(field, words)
  await user.tab()
}
const unsaved = (within_: HTMLElement) =>
  within(within_)
    .queryAllByRole('alert')
    .find((alert) => alert.textContent.startsWith(e.textUnsaved)) ?? null
const savedLine = () => screen.queryByText(e.saved)

describe('BookEditor on a phone, a text that could not be saved', () => {
  it('is said in the open sheet, keeps what was typed, and takes the saved line off', async () => {
    const { user, failing } = open()
    failing.add('setCaption')
    const sheet = await touch(user, 'Léa')

    await caption(user, sheet, 'Au jardin')

    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())
    expect(within(sheet).getByRole('textbox', { name: e.captionYours })).toHaveValue('Au jardin')
    expect(savedLine()).toBeNull()
  })

  it('stays when another operation succeeds, and goes once that text is saved', async () => {
    const { user, failing } = open()
    failing.add('setCaption')
    const sheet = await touch(user, 'Léa')
    await caption(user, sheet, 'Au jardin')
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())

    await user.click(within(sheet).getByRole('button', { name: e.cover }))
    await within(sheet).findByText(e.coverSet, { exact: false, selector: 'p, p *' })
    expect(unsaved(sheet)).not.toBeNull()
    expect(savedLine()).toBeNull()

    failing.clear()
    await caption(user, sheet, 'Au jardin, le soir')
    await waitFor(() => expect(unsaved(sheet)).toBeNull())
    expect(savedLine()).not.toBeNull()
  })

  it('is still in the field of a sheet opened again, and « Réessayer » saves it', async () => {
    const { api, user, failing } = open()
    failing.add('setCaption')
    const sheet = await touch(user, 'Léa')
    await caption(user, sheet, 'Au jardin')
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())
    await closeSheet(user, sheet)

    const again = await touch(user, 'Léa')
    expect(within(again).getByRole('textbox', { name: e.captionYours })).toHaveValue('Au jardin')

    failing.clear()
    await user.click(within(unsaved(again)!).getByRole('button', { name: fr.bookPage.retry }))
    await waitFor(() => expect(unsaved(again)).toBeNull())
    expect(api.editBookDraft).toHaveBeenLastCalledWith(SLUG, expect.any(Number), {
      op: 'setCaption',
      photoId: 'p1',
      caption: { mode: 'own', text: 'Au jardin' },
    })
  })

  it('is given up with the text: another choice takes the notice away', async () => {
    const { user, failing } = open()
    failing.add('setCaption')
    const sheet = await touch(user, 'Léa')
    await caption(user, sheet, 'Au jardin')
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())

    await user.click(within(sheet).getByRole('button', { name: e.captionNone }))

    await waitFor(() => expect(unsaved(sheet)).toBeNull())
  })

  it('stays said on a computer too, whatever succeeds after it', async () => {
    onPhone = false
    const { user, failing } = open()
    failing.add('setCaption')
    await user.click(await screen.findByRole('button', { name: /Léa/ }))
    await caption(user, document.body, 'Au jardin')
    await waitFor(() => expect(unsaved(document.body)).not.toBeNull())

    await user.click(screen.getByRole('button', { name: e.cover }))
    await waitFor(() => expect(screen.getByRole('button', { name: e.undo })).toBeEnabled())

    expect(unsaved(document.body)).not.toBeNull()
    expect(savedLine()).toBeNull()
  })
})

describe('BookEditor, the book is not created while a text is not saved', () => {
  const create = () => screen.getByRole('button', { name: e.validate })
  const why = () => screen.queryByText(e.validateUnsaved)

  it('on a phone: off, with the reason, until « Réessayer » saves the text', async () => {
    const { user, failing } = open()
    failing.add('setCaption')
    await waitFor(() => expect(create()).toBeEnabled())
    const sheet = await touch(user, 'Léa')
    await caption(user, sheet, 'Au jardin')
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())
    await closeSheet(user, sheet)

    expect(create()).toBeDisabled()
    expect(create()).toHaveAccessibleDescription(e.validateUnsaved)

    failing.clear()
    await user.click(
      within(unsaved(document.body)!).getByRole('button', { name: fr.bookPage.retry }),
    )
    expect(why()).toBeNull()
  })

  it('on a computer, in the page and on the full screen', async () => {
    onPhone = false
    const { user, failing } = open()
    failing.add('setCaption')
    await user.click(await screen.findByRole('button', { name: /Léa/ }))
    await caption(user, document.body, 'Au jardin')
    await waitFor(() => expect(unsaved(document.body)).not.toBeNull())

    expect(create()).toBeDisabled()
    expect(create()).toHaveAccessibleDescription(e.validateUnsaved)

    await user.keyboard('f')
    const bar = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-book-fullscreen]')
      expect(found).not.toBeNull()
      return found!
    })
    const full = within(bar).getByRole('button', { name: e.validate })
    expect(full).toBeDisabled()
    expect(full).toHaveAttribute('title', e.validateUnsaved)
    // A touch screen shows no tooltip: the full screen says it itself, with the way to try again.
    failing.clear()
    await user.click(within(unsaved(bar)!).getByRole('button', { name: fr.bookPage.retry }))
    await waitFor(() => expect(unsaved(bar)).toBeNull())
    await waitFor(() => expect(full).toBeEnabled())
  })

  it('still says so, with « Réessayer », on a book already validated', async () => {
    onPhone = false
    const { user, failing } = open(
      aBook('done', {
        fromDraftRevision: 2,
        requestedAt: '2027-01-01T00:00:00.000Z',
        doneAt: '2027-01-01T00:01:00.000Z',
      }),
    )
    failing.add('setCaption')
    await user.click(await screen.findByRole('button', { name: /Léa/ }))
    await caption(user, document.body, 'Au jardin')
    await waitFor(() => expect(unsaved(document.body)).not.toBeNull())

    // The next operation brings the draft to the revision the book was made from.
    await user.click(screen.getByRole('button', { name: e.cover }))
    await screen.findByRole('button', { name: e.editAgain })

    expect(
      within(unsaved(document.body)!).getByRole('button', { name: fr.bookPage.retry }),
    ).toBeEnabled()
  })
})

describe('BookEditor on a phone, a text whose photograph left the album', () => {
  it('is given up when refused for that, and the refusal is said once', async () => {
    const { user, failing, refusing } = open()
    failing.add('setCaption')
    const sheet = await touch(user, 'Léa')
    await caption(user, sheet, 'Au jardin')
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())

    failing.clear()
    refusing.set('setCaption', 'photo')
    await user.click(within(unsaved(sheet)!).getByRole('button', { name: fr.bookPage.retry }))

    await waitFor(() => expect(unsaved(sheet)).toBeNull())
    expect(savedLine()).not.toBeNull()
    expect(within(sheet).getByRole('alert')).toHaveTextContent(fr.errors['book.editInvalid'])
  })
})

describe('BookEditor on a phone, the line « Annuler »', () => {
  const line = (sheet: HTMLElement) => within(sheet).queryByRole('button', { name: e.undo })
  const cover = async (user: User) => {
    const sheet = await touch(user, 'Léa')
    await user.click(within(sheet).getByRole('button', { name: e.cover }))
    await waitFor(() => expect(line(sheet)).not.toBeNull())
    return sheet
  }

  it('goes with the first key of a text, before anything is written', async () => {
    const { api, user } = open()
    const sheet = await cover(user)
    await user.click(within(sheet).getByRole('button', { name: e.captionOwn }))

    await user.type(within(sheet).getByRole('textbox', { name: e.captionYours }), 'A')

    expect(line(sheet)).toBeNull()
    expect(api.editBookDraft).toHaveBeenCalledTimes(1)
  })

  it('does not come back for an operation answered after a text was typed', async () => {
    const { user, hold } = open()
    const sheet = await touch(user, 'Léa')
    await user.click(within(sheet).getByRole('button', { name: e.captionOwn }))
    const answer = hold('setCover')
    await user.click(within(sheet).getByRole('button', { name: e.cover }))

    await user.type(within(sheet).getByRole('textbox', { name: e.captionYours }), 'A')
    await act(async () => answer())

    await waitFor(() => expect(screen.getByText(e.saved)).toBeInTheDocument())
    expect(line(sheet)).toBeNull()
  })

  it('goes once something else is the step to take back: a text saved by « Réessayer »', async () => {
    const { user, failing } = open()
    failing.add('setCaption')
    const sheet = await touch(user, 'Léa')
    await caption(user, sheet, 'Au jardin')
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())
    await user.click(within(sheet).getByRole('button', { name: e.cover }))
    await waitFor(() => expect(line(sheet)).not.toBeNull())

    failing.clear()
    await user.click(within(unsaved(sheet)!).getByRole('button', { name: fr.bookPage.retry }))

    await waitFor(() => expect(unsaved(sheet)).toBeNull())
    expect(line(sheet)).toBeNull()
  })
})

describe('BookEditor on a phone, a line that comes or goes over a field being written in', () => {
  const field = (sheet: HTMLElement) => within(sheet).getByRole('textbox', { name: e.captionYours })

  it('keeps the field, its focus and every key when the line « Annuler » goes', async () => {
    const { api, user } = open()
    const sheet = await touch(user, 'Léa')
    await user.click(within(sheet).getByRole('button', { name: e.cover }))
    await within(sheet).findByRole('button', { name: e.undo })
    await user.click(within(sheet).getByRole('button', { name: e.captionOwn }))
    const before = field(sheet)
    await user.clear(before)

    await user.type(before, 'Bonjour')

    expect(within(sheet).queryByRole('button', { name: e.undo })).toBeNull()
    expect(field(sheet)).toBe(before)
    expect(before).toHaveFocus()
    await user.tab()
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenLastCalledWith(SLUG, expect.any(Number), {
        op: 'setCaption',
        photoId: 'p1',
        caption: { mode: 'own', text: 'Bonjour' },
      }),
    )
  })

  it('keeps them when a failure arrives', async () => {
    const { user, failing, hold } = open()
    failing.add('setCover')
    const sheet = await touch(user, 'Léa')
    await user.click(within(sheet).getByRole('button', { name: e.captionOwn }))
    const before = field(sheet)
    await user.clear(before)
    const answer = hold('setCover')
    await user.click(within(sheet).getByRole('button', { name: e.cover }))
    await user.type(before, 'Bon')

    await act(async () => answer())
    await within(sheet).findByRole('alert')

    expect(field(sheet)).toBe(before)
    expect(before).toHaveFocus()
  })
})

describe('BookEditor on a phone, the texts not saved in their sheet', () => {
  const texts = async (user: User) => {
    const tabs = await screen.findByRole('navigation', { name: e.settingsHeading })
    await user.click(within(tabs).getByRole('button', { name: fr.bookPage.groupTexts }))
    return screen.findByRole('dialog', { name: fr.bookPage.groupTexts })
  }

  it('keeps the field of a dedication never saved when it is emptied to be written again', async () => {
    const { api, user, failing } = open()
    failing.add('setDedication')
    const sheet = await texts(user)
    await user.click(within(sheet).getByText(e.txDedicationAdd))
    await user.type(within(sheet).getByLabelText(e.txDedicationText), 'Pour vous')
    await user.tab()
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())
    await user.click(within(sheet).getByRole('button', { name: fr.ui.dialogClose }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    const again = await texts(user)
    const field = within(again).getByLabelText(e.txDedicationText)
    expect(field).toHaveValue('Pour vous')
    await user.clear(field)

    expect(field).toBeInTheDocument()
    expect(field).toHaveFocus()
    // Nothing to take out of a book that never held it.
    expect(api.editBookDraft).not.toHaveBeenCalledWith(SLUG, expect.any(Number), {
      op: 'setDedication',
      value: null,
    })
  })

  it('does not give the host’s title for the automatic one while its removal is not saved', async () => {
    const { user, failing } = open(undefined, 'Notre titre')
    failing.add('setText')
    const sheet = await texts(user)
    const field = await within(sheet).findByLabelText(e.txTitle)
    expect(field).toHaveValue('Notre titre')
    await user.clear(field)
    await user.tab()
    await waitFor(() => expect(unsaved(sheet)).not.toBeNull())

    expect(field).toHaveValue('')
    expect(field).not.toHaveAttribute('placeholder', 'Notre titre')
  })
})

describe('BookEditor on a phone, a refusal', () => {
  const refuse = async (user: User, failing: Set<BookEdit['op']>) => {
    failing.add('removePhoto')
    const sheet = await touch(user, 'Léa')
    await user.click(within(sheet).getByRole('button', { name: e.remove }))
    await within(sheet).findByRole('alert')
    return sheet
  }

  it('is not said of the next photograph', async () => {
    const { user, failing } = open()
    await closeSheet(user, await refuse(user, failing))

    const next = await touch(user, 'Noah')

    expect(within(next).queryByRole('alert')).toBeNull()
  })

  it('is not carried to the points to check', async () => {
    const { user, failing } = open()
    await refuse(user, failing)

    await user.click(screen.getByRole('button', { name: fr.admin.bookMore, hidden: true }))
    await user.click(screen.getByRole('button', { name: e.proofTitle, hidden: true }))

    const proof = await screen.findByRole('dialog', { name: e.proofTitle })
    expect(within(proof).queryByRole('alert')).toBeNull()
  })
})
