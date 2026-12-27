import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { AlbumBookDto, BookDraftDto, BookPreviewDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import { deferred } from '../../../testing/deferred'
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
import type * as BookReveal from './bookReveal'
import { followReveal } from './bookReveal'

vi.mock('./bookReveal', async (original) => ({
  ...(await original<typeof BookReveal>()),
  followReveal: vi.fn(() => () => {}),
}))

const SLUG = 'camille-et-sacha'
const e = fr.bookEditor

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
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

/** Page 1 a photograph with a name, page 2 one without (a disposable camera), then the closing page. */
const plan = (ids: boolean): BookPreviewDto => {
  const base = aBookPreview()
  const id = (name: string) => (ids ? { id: name } : {})
  return {
    ...base,
    pages: [
      aPreviewPage('single', [aPreviewPhoto('p1', { author: 'Léa' })], [], [slot], id('a')),
      aPreviewPage(
        'single',
        [aPreviewPhoto('p2', { author: null, byline: 'Appareil jetable' })],
        [],
        [slot],
        id('b'),
      ),
      { ...base.pages.at(-1)!, ...id('c') },
      aPreviewPage('endpaper', [aPreviewPhoto('p3')], [], [slot], id('d')),
    ],
  }
}

const render = (overrides: Partial<Api> = {}, book: Partial<AlbumBookDto> = {}) => {
  let draft: AlbumBookDto['draft'] = null
  const createBookDraft = vi.fn(async (): Promise<BookDraftDto> => {
    draft = { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' }
    return aBookDraft()
  })
  const api = fakeApi({
    getEvent: vi.fn(async () => anEventDto()),
    albumBook: vi.fn(async () => ({ ...aNoBook(), ...book, draft }) as AlbumBookDto),
    albumBookPreview: vi.fn(async () => plan(false)),
    createBookDraft,
    bookDraft: vi.fn(async () => aBookDraft()),
    bookDraftPreview: vi.fn(async () => plan(true)),
    deleteBookDraft: vi.fn(async () => {
      draft = null
    }),
    ...overrides,
  })
  renderWithProviders(<BookPage />, {
    api,
    route: `/admin/events/${SLUG}/book`,
    path: '/admin/events/:slug/book',
  })
  return { api, user: userEvent.setup() }
}

const next = async (user: ReturnType<typeof userEvent.setup>, times: number) => {
  for (let i = 0; i < times; i++)
    await user.click(screen.getByRole('button', { name: fr.bookPage.next }))
}
const photo = (name: string) => screen.findByRole('button', { name: e.openPhoto(name) })

describe('BookPage, a choice on the book opens the editor', () => {
  it('makes the draft at that moment, opens it on that photograph and says so', async () => {
    const { api, user } = render()
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 1)
    ;(await photo('Léa')).focus()
    await user.keyboard('{Enter}')

    expect(await screen.findByText(e.arrivalNotice)).toBeVisible()
    expect(await screen.findByRole('heading', { name: e.photoHeading })).toBeVisible()
    expect(screen.getByText(e.photoOf('Léa'))).toBeVisible()
    expect(api.createBookDraft).toHaveBeenCalledTimes(1)
  })

  it('opens a photograph nobody signed, like any other', async () => {
    const { user } = render()
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 2)
    await user.click(await photo('Appareil jetable'))
    await screen.findByRole('heading', { name: e.photoHeading })
    const sheet = document.querySelector<HTMLElement>('[data-book-sheet]')!
    expect(within(sheet).getByText(e.photoOf('Appareil jetable'))).toBeVisible()
  })

  it('opens the « Textes » group on the text that was chosen', async () => {
    const { user } = render()
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 2)
    await user.click(await screen.findByRole('button', { name: e.openText }))

    await waitFor(() => expect(screen.getByRole('textbox', { name: e.txEndNote })).toHaveFocus())
    expect(screen.getByRole('button', { name: fr.bookPage.groupTexts })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('opens the workshop’s own cover group on the cover, and makes no draft', async () => {
    const { api, user } = render()
    await user.click(await screen.findByRole('button', { name: e.openCover }))
    expect(screen.getByRole('button', { name: fr.bookPage.coverLegend })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(api.createBookDraft).not.toHaveBeenCalled()
  })

  it('offers nothing on the blank inside of the cover, nor on a page of words', async () => {
    const { user } = render({
      albumBookPreview: vi.fn(async () => ({
        ...plan(false),
        pages: [aPreviewPage('blank'), aPreviewPage('messages'), ...plan(false).pages],
      })),
    })
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 1)
    const stage = within(screen.getByRole('group', { name: fr.bookPage.previewLabel }))
    expect(stage.queryByRole('button', { name: /^Modifier/ })).toBeNull()
  })

  it('leads the back of a book for the screen to the cover group, and makes no draft', async () => {
    const { api, user } = render()
    await screen.findByText(fr.bookPage.openHint)
    const forward = screen.getByRole('button', { name: fr.bookPage.next })
    while (!forward.hasAttribute('disabled')) await user.click(forward)
    const stage = within(screen.getByRole('group', { name: fr.bookPage.previewLabel }))
    await user.click(stage.getByRole('button', { name: e.openCover }))
    expect(screen.getByRole('button', { name: fr.bookPage.coverLegend })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(api.createBookDraft).not.toHaveBeenCalled()
  })

  it('opens a chapter’s title from its name on the day’s timeline', async () => {
    const day = {
      texts: [
        {
          text: 'Cérémonie',
          box: { x: 9, y: 64, w: 30, h: 10 },
          role: 'title' as const,
          size: 18,
          floor: 9,
          align: 'left' as const,
          valign: 'top' as const,
          ink: 'ink' as const,
          chapter: 0,
        },
      ],
      rules: [],
      tiles: [],
      photo: null,
    }
    const withDay = (ids: boolean): BookPreviewDto => {
      const base = plan(ids)
      const page = aPreviewPage('contents', [], [], [], { day, ...(ids ? { id: 'day' } : {}) })
      return {
        ...base,
        chapters: [
          {
            index: 0,
            numeral: 'I',
            hour: '18 h',
            title: 'Cérémonie',
            subtitle: '',
            firstPage: 4,
            brief: [],
            printed: { title: true, subtitle: true },
            series: '',
            stickers: '',
          },
        ],
        pages: [page, ...base.pages],
      }
    }
    const { user } = render({
      albumBookPreview: vi.fn(async () => withDay(false)),
      bookDraftPreview: vi.fn(async () => withDay(true)),
    })
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 1)
    await user.click(await screen.findByRole('button', { name: e.openText }))
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: e.txChapterTitle(1) })).toHaveFocus(),
    )
  })

  it('offers nothing on a page the book’s options made', async () => {
    const { user } = render()
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 3)
    const stage = within(screen.getByRole('group', { name: fr.bookPage.previewLabel }))
    expect(stage.queryByRole('button', { name: /Modifier la photo/ })).toBeNull()
  })

  it('asks for one draft however many times it is chosen while the server has not answered', async () => {
    const answer = deferred<BookDraftDto>()
    const createBookDraft = vi.fn(() => answer.promise)
    const { user } = render({ createBookDraft })
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 1)
    await user.dblClick(await photo('Léa'))
    await user.click(await photo('Léa'))
    expect(createBookDraft).toHaveBeenCalledTimes(1)
  })

  it('can be chosen again after a refusal', async () => {
    const createBookDraft = vi.fn(async (): Promise<BookDraftDto> => {
      throw new Error('offline')
    })
    const { user } = render({ createBookDraft })
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 1)
    await user.click(await photo('Léa'))
    await user.click(await photo('Léa'))
    await waitFor(() => expect(createBookDraft).toHaveBeenCalledTimes(2))
  })

  it('offers nothing while the book is being made, when the server would refuse the pages', async () => {
    const { user } = render({}, {
      status: 'running',
      options: aBookDraft().options,
      albumCounts: aNoBook().albumCounts,
      requestedAt: '2026-12-19T10:00:00.000Z',
      doneAt: null,
      expiresAt: null,
    } as Partial<AlbumBookDto>)
    await screen.findByRole('group', { name: fr.bookPage.previewLabel })
    await next(user, 1)
    expect(screen.queryByRole('button', { name: /Modifier la/ })).toBeNull()
    expect(screen.queryByText(fr.bookPage.openHint)).toBeNull()
  })

  it('goes back to the automatic book from the notice', async () => {
    const { api, user } = render()
    await screen.findByText(fr.bookPage.openHint)
    await next(user, 1)
    await user.click(await photo('Léa'))
    const notice = (await screen.findByText(e.arrivalNotice)).closest<HTMLElement>('[role=status]')!
    await user.click(within(notice).getByRole('button', { name: e.revert }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: e.revert }),
    )
    await waitFor(() => expect(api.deleteBookDraft).toHaveBeenCalled())
    expect(await screen.findByText(fr.bookPage.openHint)).toBeVisible()
    expect(screen.queryByText(e.arrivalNotice)).toBeNull()
  })

  const arrive = async (overrides: Partial<Api> = {}) => {
    const rendered = render(overrides)
    await screen.findByText(fr.bookPage.openHint)
    await next(rendered.user, 1)
    await rendered.user.click(await photo('Léa'))
    await screen.findByRole('heading', { name: e.photoHeading })
    return rendered
  }
  const sheet = () => document.querySelector<HTMLElement>('[data-book-sheet]')

  it('hands the focus to the photograph’s sheet without moving the page under it', async () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')
    await arrive()
    await waitFor(() => expect(sheet()).toHaveFocus())
    const at = focus.mock.contexts.indexOf(sheet()!)
    expect(focus.mock.calls[at]).toEqual([{ preventScroll: true }])
    focus.mockRestore()
  })

  it('opens what was chosen once, not again each time the pages are read again', async () => {
    const { api, user } = await arrive()
    await user.keyboard('{Escape}')
    expect(sheet()).toBeNull()
    await user.click(screen.getByRole('button', { name: fr.bookPage.groupTexts }))
    await user.click(screen.getByText(e.txPages))
    const before = vi.mocked(api.bookDraftPreview).mock.calls.length
    await user.click(screen.getByRole('button', { name: e.txPageAdd }))
    await waitFor(() =>
      expect(vi.mocked(api.bookDraftPreview).mock.calls.length).toBeGreaterThan(before),
    )
    await screen.findByText(e.saved)
    expect(sheet()).toBeNull()
  })

  it('keeps the chosen photograph in sight while the screen it opens on settles', async () => {
    vi.mocked(followReveal).mockClear()
    const { user } = await arrive()
    // The effect runs after the paint that shows the heading.
    await waitFor(() => expect(followReveal).toHaveBeenCalledTimes(1))
    await user.keyboard('{Escape}')
    await user.click(await screen.findByRole('button', { name: e.photoOf('Léa') }))
    expect(sheet()).not.toBeNull()
    expect(followReveal).toHaveBeenCalledTimes(1)
  })

  it('keeps the focus in the editor once the notice is dismissed', async () => {
    const { user } = await arrive()
    // The sheet takes the focus after the paint that shows its heading: once it has, nothing moves it again.
    await waitFor(() => expect(sheet()).toHaveFocus())
    screen.getByRole('button', { name: e.arrivalDismiss }).focus()
    await user.keyboard('{Enter}')
    expect(screen.queryByText(e.arrivalNotice)).toBeNull()
    expect(screen.getByRole('heading', { name: fr.admin.book, level: 1 })).toHaveFocus()
  })

  it('says nothing about a draft that was there when the page opened', async () => {
    renderWithProviders(<BookPage />, {
      api: fakeApi({
        getEvent: vi.fn(async () => anEventDto()),
        albumBook: vi.fn(async () => ({
          ...aNoBook(),
          draft: { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' },
        })),
        bookDraft: vi.fn(async () => aBookDraft()),
        bookDraftPreview: vi.fn(async () => plan(true)),
      }),
      route: `/admin/events/${SLUG}/book`,
      path: '/admin/events/:slug/book',
    })
    await screen.findByRole('button', { name: e.validate })
    expect(screen.queryByText(e.arrivalNotice)).toBeNull()
  })
})
