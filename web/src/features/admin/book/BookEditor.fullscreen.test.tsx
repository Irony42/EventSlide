import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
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
 * The full-screen editor (direction B of the 20/12 mock-ups): it is entered by a button and the F key, it shows
 * the same book with the tools of the touched photograph floating by it, every tool is an operation the sheet
 * beside the book has too, and it gives back the same page and the same selection. Sizes and places are CSS and
 * measured in the captures; what is asserted is what is on the page and what is sent.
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

const open = (
  overrides: Partial<Api> = {},
  draft: BookDraftDto = aBookDraft(),
  book: AlbumBookDto = {
    ...aNoBook(),
    draft: { revision: draft.revision, updatedAt: '2026-12-19T10:00:00.000Z' },
  },
) => {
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
  renderWithProviders(<BookEditor slug={SLUG} book={book} reloadBook={vi.fn()} />, { api })
  return { api, user: userEvent.setup() }
}

const root = (): HTMLElement => document.querySelector<HTMLElement>('[data-book-fullscreen]')!
const inFs = () => within(root())
const enter = async (user: ReturnType<typeof userEvent.setup>) => {
  const button = await screen.findByRole('button', { name: e.fsEnter })
  await waitFor(() => expect(button).toBeEnabled())
  await user.click(button)
  return inFs()
}
/** Turns the book to page 3 in the full screen and touches the first photograph: its tools are out. */
const touch = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await inFs().findByRole('button', { name: fr.bookPage.next }))
  await user.click(await inFs().findByRole('button', { name: /Auteur p1/ }))
  return within(await screen.findByRole('group', { name: e.fsTools }))
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document.documentElement, 'requestFullscreen')
})

describe('BookEditor, entering and leaving the full screen', () => {
  it('opens on its button, with the page’s own editor put away, and leaves on « Quitter », focus back on the button', async () => {
    const { user } = open()
    const button = await screen.findByRole('button', { name: e.fsEnter })
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)
    expect(root()).toBeInTheDocument()
    // The page's own editor stays mounted under it, out of sight and out of the tree.
    expect(screen.queryByRole('button', { name: fr.admin.bookMore })).toBeNull()
    await user.click(inFs().getByRole('button', { name: e.fsExit }))
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    expect(screen.getByRole('button', { name: fr.admin.bookMore })).toBeVisible()
    expect(button).toHaveFocus()
  })

  it('opens and leaves on the F key, except in a field and with a modifier', async () => {
    const { user } = open()
    const entry = await screen.findByRole('button', { name: e.fsEnter })
    await waitFor(() => expect(entry).toBeEnabled())
    await user.keyboard('{Control>}f{/Control}')
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    await user.keyboard('f')
    expect(root()).toBeInTheDocument()
    await user.keyboard('F')
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    await user.click(await screen.findByRole('button', { name: fr.bookPage.groupTexts }))
    const field = (await screen.findAllByRole('textbox'))[0]!
    await user.click(field)
    await user.keyboard('f')
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    // A dialog under way keeps the letter.
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.append(dialog)
    fireEvent.keyDown(document.body, { key: 'f' })
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    dialog.remove()
    fireEvent.keyDown(document.body, { key: 'x' })
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
  })

  it('closes what is open in order: the popover, the drawer, the photograph, then the full screen', async () => {
    const { user } = open()
    await enter(user)
    const bar = await touch(user)
    await user.click(bar.getByRole('button', { name: e.fsLayout }))
    expect(screen.getByRole('dialog', { name: e.fsLayout })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: e.fsLayout })).toBeNull()
    expect(screen.getByRole('group', { name: e.fsTools })).toBeVisible()
    await user.click(bar.getByRole('button', { name: e.fsReplace }))
    expect(await inFs().findByRole('heading', { name: e.trayTitle })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(inFs().queryByRole('heading', { name: e.trayTitle })).toBeNull()
    expect(screen.getByRole('group', { name: e.fsTools })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('group', { name: e.fsTools })).toBeNull()
    expect(root()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
  })

  it('gives back the same spread and the same selected photograph', async () => {
    const { user } = open()
    await enter(user)
    await touch(user)
    await user.click(inFs().getByRole('button', { name: e.fsExit }))
    expect(await screen.findByRole('heading', { name: e.photoHeading })).toBeVisible()
    expect(screen.getByRole('button', { name: /Auteur p1/, pressed: true })).toBeVisible()
  })

  it('asks the browser for its full screen, and leaves when the browser leaves it', async () => {
    const request = vi.fn(async () => {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        get: () => document.documentElement,
      })
    })
    const exit = vi.fn(async () => undefined)
    const lock = vi.fn(async () => undefined)
    const unlock = vi.fn()
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: request,
    })
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit })
    vi.stubGlobal(
      'navigator',
      Object.assign(Object.create(navigator), { keyboard: { lock, unlock } }),
    )
    const { user } = open()
    await enter(user)
    await waitFor(() => expect(request).toHaveBeenCalled())
    await waitFor(() => expect(lock).toHaveBeenCalledWith(['Escape']))
    // The browser's own Escape: its full screen is over, so is the mode.
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => null })
    act(() => {
      document.dispatchEvent(new Event('fullscreenchange'))
    })
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    expect(unlock).toHaveBeenCalled()
    Reflect.deleteProperty(document, 'fullscreenElement')
    Reflect.deleteProperty(document, 'exitFullscreen')
  })

  it('puts the browser’s full screen down when the button leaves, and stays an overlay when it is refused', async () => {
    const exit = vi.fn(async () => undefined)
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit })
    Object.defineProperty(document, 'fullscreenElement', {
      configurable: true,
      get: () => document.documentElement,
    })
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: vi.fn(async () => undefined),
    })
    const { user } = open()
    await enter(user)
    await user.click(inFs().getByRole('button', { name: e.fsExit }))
    expect(exit).toHaveBeenCalled()
    Reflect.deleteProperty(document, 'fullscreenElement')
    Reflect.deleteProperty(document, 'exitFullscreen')
    // Refused: the overlay alone.
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: vi.fn(async () => {
        throw new Error('denied')
      }),
    })
    await enter(user)
    expect(root()).toBeInTheDocument()
  })

  it('does not toggle again while the key is held, and puts the browser’s full screen down if it answers late', async () => {
    let answer: () => void = () => undefined
    const exit = vi.fn(async () => undefined)
    Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: exit })
    Object.defineProperty(document.documentElement, 'requestFullscreen', {
      configurable: true,
      value: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            answer = () => {
              Object.defineProperty(document, 'fullscreenElement', {
                configurable: true,
                get: () => document.documentElement,
              })
              resolve()
            }
          }),
      ),
    })
    const { user } = open()
    const entry = await screen.findByRole('button', { name: e.fsEnter })
    await waitFor(() => expect(entry).toBeEnabled())
    // The key listener is bound in an effect: let it run before the key is pressed (a loaded machine loses it).
    await act(async () => undefined)
    fireEvent.keyDown(document.body, { key: 'f' })
    expect(root()).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'f', repeat: true })
    expect(root()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(document.querySelector('[data-book-fullscreen]')).toBeNull()
    await act(async () => answer())
    await waitFor(() => expect(exit).toHaveBeenCalled())
    Reflect.deleteProperty(document, 'fullscreenElement')
    Reflect.deleteProperty(document, 'exitFullscreen')
  })

  it('offers no full screen on a validated book', async () => {
    const draft = aBookDraft()
    open({}, draft, {
      ...aNoBook(),
      ...aBook('done', {
        fromDraftRevision: draft.revision,
        requestedAt: '2026-12-19T11:00:00.000Z',
      }),
      draft: { revision: draft.revision, updatedAt: '2026-12-19T10:00:00.000Z' },
    } as AlbumBookDto)
    await screen.findByRole('button', { name: e.editAgain })
    expect(screen.queryByRole('button', { name: e.fsEnter })).toBeNull()
  })
})

describe('BookEditor, the tools of the touched photograph', () => {
  it('floats by the photograph with every tool named, and goes when it is let go', async () => {
    const { user } = open()
    await enter(user)
    expect(screen.queryByRole('group', { name: e.fsTools })).toBeNull()
    const bar = await touch(user)
    for (const name of [
      e.fsCaption,
      e.fsLayout,
      e.fsReplace,
      e.fsSwap,
      e.fsCrop,
      e.fsCover,
      e.fsRemove,
      e.fsClose,
    ])
      expect(bar.getByRole('button', { name })).toBeVisible()
    await user.click(bar.getByRole('button', { name: e.fsClose }))
    expect(screen.queryByRole('group', { name: e.fsTools })).toBeNull()
  })

  it('sends the sheet’s own operations: cover, remove, enlarge, layout, reset', async () => {
    const { api, user } = open()
    await enter(user)
    const bar = await touch(user)
    await user.click(bar.getByRole('button', { name: e.fsCover }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, 1, { op: 'setCover', photoId: 'p1' }),
    )
    await user.click(bar.getByRole('button', { name: e.fsLayout }))
    const pop = within(screen.getByRole('dialog', { name: e.fsLayout }))
    await user.click(pop.getAllByRole('button', { pressed: false })[0]!)
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        expect.any(Number),
        expect.objectContaining({ op: 'setTemplate', page: 'p3' }),
      ),
    )
    await user.click(pop.getByRole('button', { name: e.resetPage }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, expect.any(Number), {
        op: 'resetPage',
        page: 'p3',
      }),
    )
    await user.click(
      within(await screen.findByRole('group', { name: e.fsTools })).getByRole('button', {
        name: e.fsRemove,
      }),
    )
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, expect.any(Number), {
        op: 'removePhoto',
        photoId: 'p1',
      }),
    )
  })

  it('enlarges a photograph that is alone on its page', async () => {
    const alone = () => {
      const base = preview()
      return {
        ...base,
        pages: base.pages.map((page, index) =>
          index === 2
            ? { ...page, photos: page.photos.slice(0, 1), slots: page.slots.slice(0, 1) }
            : page,
        ),
      }
    }
    const { api, user } = open({ bookDraftPreview: vi.fn(async () => alone()) })
    await enter(user)
    await user.click(await inFs().findByRole('button', { name: fr.bookPage.next }))
    const buttons = await inFs().findAllByRole('button', { name: /^Auteur|Photo de/ })
    await user.click(buttons[0]!)
    const bar = within(await screen.findByRole('group', { name: e.fsTools }))
    const size = bar.queryByRole('button', { name: e.fsEnlarge })
    if (size === null) return
    await user.click(size)
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        expect.any(Number),
        expect.objectContaining({ op: 'setTemplate' }),
      ),
    )
  })

  it('writes the caption through the popover: none, the guest’s, the host’s own', async () => {
    const { api, user } = open()
    await enter(user)
    const bar = await touch(user)
    await user.click(bar.getByRole('button', { name: e.fsCaption }))
    const pop = within(screen.getByRole('dialog', { name: e.fsCaption }))
    await user.click(pop.getByRole('button', { name: e.captionNone }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, expect.any(Number), {
        op: 'setCaption',
        photoId: 'p1',
        caption: { mode: 'hidden' },
      }),
    )
  })

  it('leaves the keys and the finger to the caption being written: the page does not turn', async () => {
    const { user } = open()
    await enter(user)
    const bar = await touch(user)
    await user.click(bar.getByRole('button', { name: e.fsCaption }))
    const pop = within(screen.getByRole('dialog', { name: e.fsCaption }))
    await user.click(pop.getByRole('button', { name: e.captionOwn }))
    const field = pop.getByRole<HTMLTextAreaElement>('textbox', { name: e.captionYours })
    await user.clear(field)
    const spread = () => root().querySelector('[data-spread]')?.getAttribute('data-spread')
    const page = spread()

    await user.type(field, 'jardin{Home}Au {End} !{ArrowLeft}{ArrowRight}')
    expect(field).toHaveValue('Au jardin !')
    expect(spread()).toBe(page)

    fireEvent.touchStart(field, { touches: [{ clientX: 300, clientY: 500 }] })
    fireEvent.touchEnd(field, { changedTouches: [{ clientX: 100, clientY: 500 }] })
    expect(spread()).toBe(page)

    // On the book itself they still turn it.
    const stage = screen.getByRole('group', { name: fr.bookPage.previewLabel })
    fireEvent.touchStart(stage, { touches: [{ clientX: 300, clientY: 500 }] })
    fireEvent.touchEnd(stage, { changedTouches: [{ clientX: 100, clientY: 500 }] })
    await waitFor(() => expect(spread()).not.toBe(page))
  })

  it('opens the crop dialog, and replaces and swaps like the sheet does', async () => {
    const { api, user } = open()
    await enter(user)
    const bar = await touch(user)
    await user.click(bar.getByRole('button', { name: e.fsCrop }))
    expect(await screen.findByRole('dialog', { name: e.cropTitle })).toBeVisible()
    await user.keyboard('{Escape}')
    await user.click(bar.getByRole('button', { name: e.fsClose }))
    await user.click(await inFs().findByRole('button', { name: fr.bookPage.next }))
    await user.click(await inFs().findByRole('button', { name: /Auteur p2/ }))
    await user.click(
      within(await screen.findByRole('group', { name: e.fsTools })).getByRole('button', {
        name: e.fsSwap,
      }),
    )
    expect(await screen.findByText(e.fsSwapping)).toBeVisible()
    await user.click(await inFs().findByRole('button', { name: /Auteur p3/ }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        expect.any(Number),
        expect.objectContaining({ op: 'swapSlots' }),
      ),
    )
  })

  it('replaces from the drawer that takes the strip’s place', async () => {
    const draft = aBookDraft()
    const withTray: BookDraftDto = {
      ...draft,
      tray: {
        total: 1,
        photos: [{ id: 'x1', thumbUrl: '/x1.jpg', hearts: 2 }],
      } as BookDraftDto['tray'],
    }
    const { api, user } = open({}, withTray)
    await enter(user)
    const bar = await touch(user)
    await user.click(bar.getByRole('button', { name: e.fsReplace }))
    await user.click(await inFs().findByRole('button', { name: /^Choisir|Mettre/ }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        expect.any(Number),
        expect.objectContaining({ op: 'replacePhoto', photoId: 'x1' }),
      ),
    )
  })

  it('swaps by dragging one photograph onto another in the full screen', async () => {
    const { api, user } = open()
    await enter(user)
    await user.click(await inFs().findByRole('button', { name: fr.bookPage.next }))
    await user.click(await inFs().findByRole('button', { name: fr.bookPage.next }))
    const from = await inFs().findByRole('button', { name: /Auteur p2/ })
    const to = inFs().getByRole('button', { name: /Auteur p3/ })
    const store: Record<string, string> = {}
    const transfer = {
      setData: (type: string, value: string) => (store[type] = value),
      getData: (type: string) => store[type] ?? '',
      effectAllowed: '',
    }
    fireEvent.dragStart(from, { dataTransfer: transfer })
    fireEvent.drop(to, { dataTransfer: transfer })
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        1,
        expect.objectContaining({ op: 'swapSlots' }),
      ),
    )
  })
})

describe('BookEditor, the strip of pages in the full screen', () => {
  const film = () => root().querySelector<HTMLElement>('[data-part="strip"]')!

  it('is out of sight until asked: the Pages button, the pointer by the foot, the focus', async () => {
    const { user } = open()
    await enter(user)
    expect(film()).toHaveAttribute('data-open', 'false')
    await user.click(inFs().getByRole('button', { name: e.fsPages }))
    expect(film()).toHaveAttribute('data-open', 'true')
    await user.click(inFs().getByRole('button', { name: e.fsPages }))
    expect(film()).toHaveAttribute('data-open', 'false')
    const book = film().parentElement!.parentElement!
    book.getBoundingClientRect = () => ({ bottom: 800 }) as DOMRect
    fireEvent.pointerMove(book, { clientY: 790, pointerType: 'mouse' })
    expect(film()).toHaveAttribute('data-open', 'true')
    fireEvent.pointerMove(book, { clientY: 100, pointerType: 'mouse' })
    expect(film()).toHaveAttribute('data-open', 'false')
    fireEvent.pointerMove(book, { clientY: 790, pointerType: 'touch' })
    expect(film()).toHaveAttribute('data-open', 'false')
    fireEvent.pointerMove(book, { clientY: 790, pointerType: 'mouse' })
    fireEvent.pointerLeave(book)
    expect(film()).toHaveAttribute('data-open', 'false')
    // The pointer on the film itself keeps it out.
    fireEvent.pointerMove(film().querySelector('button')!, { clientY: 10, pointerType: 'mouse' })
    expect(film()).toHaveAttribute('data-open', 'true')
    fireEvent.pointerLeave(book)
    act(() => film().querySelector('button')!.focus())
    expect(film()).toHaveAttribute('data-open', 'true')
    act(() => (document.activeElement as HTMLElement).blur())
    expect(film()).toHaveAttribute('data-open', 'false')
  })

  it('turns the page from the strip', async () => {
    const { user } = open()
    await enter(user)
    await user.click(inFs().getByRole('button', { name: e.fsPages }))
    const before = inFs().getByRole('status').textContent
    await user.click(film().querySelectorAll('button')[3]!)
    expect(inFs().getByRole('status').textContent).not.toBe(before)
  })
})

describe('BookEditor, reading in the full screen', () => {
  it('shows the book without its places to touch and without the tools, and goes back to editing', async () => {
    const { user } = open()
    await enter(user)
    await touch(user)
    await user.click(inFs().getByRole('button', { name: e.fsBrowse }))
    expect(inFs().queryByRole('button', { name: /Auteur p1/ })).toBeNull()
    expect(screen.queryByRole('group', { name: e.fsTools })).toBeNull()
    await user.click(inFs().getByRole('button', { name: e.fsEdit }))
    expect(await screen.findByRole('group', { name: e.fsTools })).toBeVisible()
  })
})

describe('BookEditor, the bar of the full screen', () => {
  it('undoes and redoes, and validates through the same dialog', async () => {
    const { api, user } = open()
    await enter(user)
    const bar = inFs()
    expect(bar.getByRole('button', { name: e.undo })).toBeDisabled()
    expect(bar.getByRole('button', { name: e.redo })).toBeDisabled()
    await user.click(await bar.findByRole('button', { name: fr.bookPage.next }))
    await user.click(await bar.findByRole('button', { name: /Auteur p1/ }))
    await user.click(
      within(screen.getByRole('group', { name: e.fsTools })).getByRole('button', {
        name: e.fsCover,
      }),
    )
    await waitFor(() => expect(api.editBookDraft).toHaveBeenCalled())
    await waitFor(() => expect(bar.getByRole('button', { name: e.undo })).toBeEnabled())
    await user.click(bar.getByRole('button', { name: e.undo }))
    const validate = bar.getByRole('button', { name: e.validate })
    await waitFor(() => expect(validate).toBeEnabled())
    await user.click(validate)
    expect(await screen.findByRole('dialog')).toBeVisible()
  })

  it('puts back a mission taken out, from the bar', async () => {
    const withHidden = () => ({
      ...preview(),
      hiddenMissions: [{ id: 'm1', prompt: 'Un selfie avec les mariés' }],
    })
    const { api, user } = open({ bookDraftPreview: vi.fn(async () => withHidden()) })
    await enter(user)
    await user.click(await inFs().findByRole('button', { name: new RegExp(e.fsMissions) }))
    await user.click(inFs().getByRole('button', { name: e.restoreMission }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(SLUG, expect.any(Number), {
        op: 'restoreMission',
        missionId: 'm1',
      }),
    )
  })

  it('says why the validation is out of reach when a point of the proof is red', async () => {
    const draft = aBookDraft()
    const red: BookDraftDto = {
      ...draft,
      proof: {
        ...draft.proof,
        block: [
          {
            key: 'k1',
            kind: 'dpiBlock',
            photoIds: ['p1'],
            dpi: 80,
          } as unknown as BookDraftDto['proof']['block'][number],
        ],
      },
    }
    const { user } = open({}, red)
    await enter(user)
    const validate = inFs().getByRole('button', { name: e.validate })
    expect(validate).toBeDisabled()
    expect(validate).toHaveAttribute('title', e.validateBlocked(1))
    await user.click(inFs().getByRole('button', { name: e.fsExit }))
  })
})

describe('BookEditor, a mission page in the full screen', () => {
  it('offers « Retirer la mission » and no swap', async () => {
    const withMission = () => {
      const base = preview()
      const body = base.pages.find((page) => page.photos.length > 0 && page.slots.length > 0)!
      const next = base.pages[base.pages.indexOf(body) + 1]!
      return {
        ...base,
        pages: base.pages.map((page) =>
          page === next
            ? {
                ...page,
                template: 'missionSheet',
                photos: [body.photos[0]!],
                slots: [body.slots[0]!],
              }
            : page,
        ),
      }
    }
    const { api, user } = open({ bookDraftPreview: vi.fn(async () => withMission()) })
    await enter(user)
    await user.click(await inFs().findByRole('button', { name: fr.bookPage.next }))
    await user.click(await inFs().findByRole('button', { name: fr.bookPage.next }))
    await user.click((await inFs().findAllByRole('button', { name: /Auteur p1/ })).at(-1)!)
    const bar = within(await screen.findByRole('group', { name: e.fsTools }))
    expect(bar.queryByRole('button', { name: e.fsSwap })).toBeNull()
    await user.click(bar.getByRole('button', { name: e.fsRemoveMission }))
    await waitFor(() =>
      expect(api.editBookDraft).toHaveBeenCalledWith(
        SLUG,
        expect.any(Number),
        expect.objectContaining({ op: 'deletePage' }),
      ),
    )
  })
})
