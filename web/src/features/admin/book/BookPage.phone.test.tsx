import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { AlbumBookDto, BookDraftDto, BookPreviewDto } from '../../../lib/api/dto'
import { installDialogStub } from '../../../testing/dialogStub'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBook,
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
import { historyGivenBack } from '../../../testing/historyGivenBack'

installDialogStub()

// A hold let go takes its history entry off a moment later: not during the next test.
afterEach(async () => {
  cleanup()
  await historyGivenBack()
})

const SLUG = 'camille-et-sacha'
const e = fr.bookEditor
// Read once the shared setup has put its stand-in there: at import it is still undefined, and an effect that runs late,
// after the test, would find no `matchMedia` at all.
let original: typeof window.matchMedia
beforeAll(() => {
  original = window.matchMedia
})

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

  it('puts the cursor in the text touched in the workshop, inside the sheet it opens', async () => {
    const base = plan()
    const titled = {
      ...base,
      pages: [
        aPreviewPage('title', [], [{ x: 20, y: 36, w: 60, h: 22 }], [], { id: 't' }),
        ...base.pages,
      ],
    }
    let draft: AlbumBookDto['draft'] = null
    const { user } = render(false, {
      albumBook: vi.fn(async () => ({ ...aNoBook(), draft }) as AlbumBookDto),
      createBookDraft: vi.fn(async (): Promise<BookDraftDto> => {
        draft = { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' }
        return aBookDraft()
      }),
      albumBookPreview: vi.fn(async () => titled),
      bookDraftPreview: vi.fn(async () => titled),
    })
    await tabs()
    await user.selectOptions(
      await screen.findByRole('combobox', { name: fr.bookPage.pageList }),
      '2',
    )
    await user.click(screen.getByRole('button', { name: e.openText }))
    const sheet = await screen.findByRole('dialog', { name: fr.bookPage.groupTexts })
    await waitFor(() =>
      expect(within(sheet).getByRole('textbox', { name: e.txTitle })).toHaveFocus(),
    )
  })

  it('keeps the settings chosen in a sheet that is closed before they are applied', async () => {
    const { user } = render(true)
    await tabs()
    const first = await openTab(user, fr.admin.bookStyleLegend)
    await user.click(within(first).getByRole('radio', { name: fr.admin.bookStyleNames.magazine }))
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

  const back = () =>
    act(async () => {
      window.history.back()
      await new Promise((resolve) => window.addEventListener('popstate', resolve, { once: true }))
    })

  const touchPhoto = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: /Léa/ }))
    return screen.findByRole('dialog', { name: e.photoOf('Léa') })
  }

  it('puts away the crop dialog on the back gesture, and leaves the photograph’s sheet', async () => {
    const { user } = render(true)
    await tabs()
    await user.click(within(await touchPhoto(user)).getByRole('button', { name: e.crop }))
    await screen.findByRole('dialog', { name: e.cropTitle })

    await back()

    await waitFor(() => expect(screen.queryByRole('dialog', { name: e.cropTitle })).toBeNull())
    expect(screen.getByRole('dialog', { name: e.photoOf('Léa') })).toBeVisible()
  })

  it('cancels the swap on the back gesture, and stays in the book', async () => {
    const { user } = render(true)
    await tabs()
    await user.click(within(await touchPhoto(user)).getByRole('button', { name: e.move }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText(e.moveHint, { exact: false })).toBeVisible()
    const before = window.location.pathname

    await back()

    expect(await screen.findByRole('dialog', { name: e.photoOf('Léa') })).toBeVisible()
    expect(screen.queryByText(e.moveHint, { exact: false })).toBeNull()
    expect(window.location.pathname).toBe(before)
  })

  it('offers to undo from inside the sheet, which covers the toasts', async () => {
    const { user } = render(true)
    await tabs()
    const sheet = await touchPhoto(user)
    await user.click(within(sheet).getByRole('button', { name: e.cover }))

    expect(await within(sheet).findByRole('button', { name: e.undo })).toBeVisible()
  })

  it('says that chosen settings are not applied, under the tabs and when the book is validated', async () => {
    const { user } = render(true)
    await tabs()
    expect(screen.queryByText(e.settingsUnapplied)).toBeNull()
    const sheet = await openTab(user, fr.admin.bookStyleLegend)
    await user.click(within(sheet).getByRole('radio', { name: fr.admin.bookStyleNames.magazine }))
    await user.keyboard('{Escape}')

    expect(await screen.findByText(e.settingsUnapplied)).toBeVisible()
    // The pages of a draft are read a moment after it: until they are there, the book cannot be made.
    const make = screen.getByRole('button', { name: e.validate })
    await waitFor(() => expect(make).toBeEnabled())
    await user.click(make)
    const dialog = await screen.findByRole('dialog', { name: e.validateTitle })
    expect(within(dialog).getByText(e.settingsUnappliedValidate)).toBeVisible()
    await user.click(within(dialog).getByRole('button', { name: e.keepReading }))

    await user.click(screen.getByRole('button', { name: e.settingsUnappliedSee }))
    expect(await screen.findByRole('dialog', { name: fr.admin.bookStyleLegend })).toBeVisible()
  })
})

describe('the finished book on a phone (spec 53)', () => {
  const done = (): AlbumBookDto => {
    const book = aBook('done', {
      photoCount: 3,
      pageCount: 8,
      version: 2,
      doneAt: new Date(2026, 11, 23, 14, 22).toISOString(),
      files: {
        screen: { byteSize: 1_000_000 },
        printInterior: { byteSize: 2_000_000 },
        printCover: { byteSize: 500_000 },
      },
      albumCounts: { photos: 3, messages: 0 },
    })
    return { ...book, options: { ...book.options, printVersion: true } } as AlbumBookDto
  }

  it('is one line, whose button opens the files and the printing help, and takes the focus back', async () => {
    const { user } = render(false, { albumBook: vi.fn(async () => done()) })
    const open = await screen.findByRole('button', { name: fr.admin.bookFilesOpen })
    const state = open.previousElementSibling as HTMLElement

    // The state and the facts are announced without opening anything.
    expect(state).toHaveAttribute('role', 'status')
    expect(state).toHaveTextContent(fr.admin.bookReadyTitle(fr.admin.bookStyleNames.classique))
    expect(state).toHaveTextContent('Version 2')
    expect(screen.queryByText(fr.admin.bookHelpLink)).toBeNull()

    await user.click(open)
    const sheet = await screen.findByRole('dialog', {
      name: fr.admin.bookReadyTitle(fr.admin.bookStyleNames.classique),
    })
    expect(within(sheet).getByText(fr.admin.bookHelpLink)).toBeVisible()
    expect(
      within(sheet).getByRole('link', { name: new RegExp(fr.admin.bookFileScreen) }),
    ).toBeVisible()

    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(open).toHaveFocus()
  })

  it('announces the end of the making in the live region that was saying it was on its way', async () => {
    const albumBook = vi.fn(async (): Promise<AlbumBookDto> => aBook('running') as AlbumBookDto)
    render(false, { albumBook })
    const state = (await screen.findByText(fr.bookPage.running)).closest('[role="status"]')!

    albumBook.mockImplementation(async () => done())
    act(() => void document.dispatchEvent(new Event('visibilitychange')))

    const open = await screen.findByRole('button', { name: fr.admin.bookFilesOpen })
    expect(open.previousElementSibling).toBe(state)
    expect(state).toHaveTextContent('Version 2')
    // The poll and the preview may still answer: unmount while the phone's media query is still stubbed.
    cleanup()
  })
})

describe('the book’s editor when the screen changes shape (a device turned, a window narrowed)', () => {
  /** A screen that changes shape when the returned function is called. */
  const shape = (fromPhone: boolean) => {
    let narrow = fromPhone
    const listeners = new Set<() => void>()
    window.matchMedia = ((query: string) => ({
      get matches() {
        return narrow && query === BOOK_PHONE_QUERY
      },
      media: query,
      addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
    })) as unknown as typeof window.matchMedia
    return () =>
      act(() => {
        narrow = !fromPhone
        for (const listener of [...listeners]) listener()
      })
  }

  it.each([
    ['a phone’s shape to a computer’s', true],
    ['a computer’s shape to a phone’s', false],
  ])('keeps the history of what was done from %s', async (_name, fromPhone) => {
    const turn = shape(fromPhone)
    const { api, user } = render(true, {
      editBookDraft: vi.fn(async () => ({
        ...aBookDraft(),
        revision: 2,
        inverse: { op: 'restorePhoto' as const, photoId: 'p1' },
      })),
    })
    await user.click(await screen.findByRole('button', { name: /Léa/ }))
    await user.click(await screen.findByRole('button', { name: e.cover }))
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalled())

    turn()

    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: e.undo, hidden: true })[0]).toBeEnabled(),
    )
    // The draft was read once: the editor is the one that was there.
    expect(api.bookDraft).toHaveBeenCalledTimes(1)
  })

  it('keeps a caption being written on the full screen', async () => {
    const turn = shape(false)
    const { user } = render(true)
    await user.click(await screen.findByRole('button', { name: /Léa/ }))
    await user.keyboard('f')
    const root = await waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-book-fullscreen]')
      expect(found).not.toBeNull()
      return found!
    })
    await user.click(within(root).getByRole('button', { name: e.fsCaption }))
    const pop = within(await screen.findByRole('dialog', { name: e.fsCaption }))
    await user.click(pop.getByRole('button', { name: e.captionOwn }))
    const field = pop.getByRole('textbox', { name: e.captionYours })
    await user.type(field, 'Au jar')

    turn()

    expect(field).toBeInTheDocument()
    expect(field).toHaveFocus()
    cleanup()
  })
})
