import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { AlbumBookDto, BookDraftDto, BookProofDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aBookDraft,
  aBookDraftPreview,
  aNoBook,
  aPreviewPage,
  aPreviewPhoto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookEditor } from './BookEditor'

const e = fr.bookEditor

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

const open = (proof: Partial<BookProofDto>, preview = aBookDraftPreview) => {
  const draft: BookDraftDto = aBookDraft({
    proof: { block: [], check: [], acked: [], ok: [], info: [], ...proof },
  })
  const book: AlbumBookDto = {
    ...aNoBook(),
    draft: { revision: draft.revision, updatedAt: '2026-12-19T10:00:00.000Z' },
  }
  renderWithProviders(<BookEditor slug="camille" book={book} reloadBook={vi.fn()} />, {
    api: fakeApi({
      bookDraft: vi.fn(async () => draft),
      bookDraftPreview: vi.fn(async () => preview()),
    }),
  })
  return userEvent.setup()
}

const point = (key: string) => ({ key, kind: 'captionNoBox', photoIds: ['p1'] })

describe('BookEditor, one title for the book', () => {
  it('holds no second title field in the cover group, and leads to the one among the texts', async () => {
    const user = open({})
    await user.click(await screen.findByRole('button', { name: fr.bookPage.coverLegend }))
    expect(screen.queryByRole('textbox', { name: fr.admin.bookTitle })).toBeNull()
    await user.click(screen.getByRole('button', { name: e.coverTitles }))
    await vi.waitFor(() => expect(screen.getByRole('textbox', { name: e.txTitle })).toHaveFocus())
  })
})

describe('BookEditor, the points to check beside « Créer le livre »', () => {
  it('counts the red and the yellow ones, and opens their list', async () => {
    const user = open({
      block: [{ key: 'dpiBlock:p2', kind: 'dpiBlock', photoIds: ['p2'], dpi: 70 }],
      check: [point('a')],
      acked: [point('b')],
    })
    await user.click(await screen.findByRole('button', { name: e.checkChip(2) }))
    expect(screen.getByRole('heading', { name: e.proofTitle })).toBeVisible()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('heading', { name: e.proofTitle })).toBeNull()
  })

  it('is not there when nothing is left to look at', async () => {
    open({ acked: [point('b')] })
    await screen.findByRole('button', { name: e.validate })
    expect(screen.queryByRole('button', { name: /à vérifier$/ })).toBeNull()
  })

  it('gives the focus back to the count when the list is shut', async () => {
    const user = open({ check: [point('a')] })
    const chip = await screen.findByRole('button', { name: e.checkChip(1) })
    await user.click(chip)
    screen.getByRole('button', { name: e.proofClose }).focus()
    await user.keyboard('{Enter}')
    expect(chip).toHaveFocus()
    await user.click(chip)
    screen.getByRole('button', { name: e.proofClose }).focus()
    await user.keyboard('{Escape}')
    expect(chip).toHaveFocus()
  })

  it('gives it back to « … » when nothing is counted', async () => {
    const user = open({})
    const more = await screen.findByRole('button', { name: fr.admin.bookMore })
    await user.click(more)
    await user.click(screen.getByRole('button', { name: e.proofTitle }))
    await user.click(screen.getByRole('button', { name: e.proofClose }))
    expect(more).toHaveFocus()
  })

  it('closes the window on the list when the host asks to see them', async () => {
    const user = open({ check: [point('a')] })
    await screen.findByRole('group', { name: fr.bookPage.previewLabel })
    const create = await screen.findByRole('button', { name: e.validate })
    await vi.waitFor(() => expect(create).toBeEnabled())
    await user.click(create)
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: e.factCheckSee }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('heading', { name: e.proofTitle })).toBeVisible()
  })
})

describe('BookEditor, a photograph a page only repeats', () => {
  it('opens its sheet from the last page, where the book places it', async () => {
    const base = aBookDraftPreview()
    const placed = base.pages.find((p) => p.photos.length > 0)!
    const photo = placed.photos[0]!
    const preview = {
      ...base,
      closing: {
        photo,
        contain: false,
        focal: null,
        autoFocal: null,
        box: { x: 0, y: 0, w: 100, h: 100 },
        foot: { kind: 'shade' as const, top: 70 },
        rows: [],
      },
      pages: [aPreviewPage('end', [], [], [], { id: 'last' }), placed],
    }
    const user = userEvent.setup()
    renderWithProviders(
      <BookEditor
        slug="camille"
        book={{ ...aNoBook(), draft: { revision: 1, updatedAt: '2026-12-19T10:00:00.000Z' } }}
        reloadBook={vi.fn()}
      />,
      {
        api: fakeApi({
          bookDraft: vi.fn(async () => aBookDraft()),
          bookDraftPreview: vi.fn(async () => preview),
        }),
      },
    )
    await screen.findByRole('button', { name: e.validate })
    const repeated = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-repeated-photo]')
      expect(found).not.toBeNull()
      return found!
    })
    await user.click(repeated)
    const sheet = document.querySelector<HTMLElement>('[data-book-sheet]')!
    expect(within(sheet).getByText(e.photoOf(photo.author ?? photo.byline))).toBeVisible()
  })
})

describe('BookEditor, the settings that wait (spec 53, P16)', () => {
  it('says on a computer too that the book would be made without them', async () => {
    const user = open({})
    await user.click(await screen.findByRole('button', { name: fr.admin.bookStyleLegend }))
    await user.click(screen.getByRole('radio', { name: fr.admin.bookStyleNames.magazine }))
    const create = screen.getByRole('button', { name: e.validate })
    await vi.waitFor(() => expect(create).toBeEnabled())
    await user.click(create)

    const dialog = await screen.findByRole('dialog', { name: e.validateTitle })
    expect(within(dialog).getByText(e.settingsUnappliedValidate)).toBeVisible()
  })
})

describe('BookEditor, a thumbnail of the timeline (spec 53, P16)', () => {
  it('turns the book to the page whose photograph the sheet changes', async () => {
    const photo = aPreviewPhoto('p1', { author: 'Léa' })
    const slot = {
      x: 10,
      y: 10,
      w: 80,
      h: 60,
      hero: false,
      contain: false,
      caption: { room: 0, box: null, credit: null },
    }
    const timeline = {
      ...aPreviewPage('single', [], [], [], { id: 'day' }),
      template: 'contents' as const,
      day: {
        photo: null,
        rules: [],
        texts: [],
        tiles: [
          {
            photo: { ...photo, url: photo.thumbUrl, focal: null, autoFocal: null },
            box: { x: 10, y: 10, w: 4, h: 5 },
          },
        ],
      },
    }
    const user = open({}, () => {
      const base = aBookDraftPreview()
      return {
        ...base,
        pages: [
          timeline,
          aPreviewPage('blank', [], [], [], { id: 'b1' }),
          aPreviewPage('blank', [], [], [], { id: 'b2' }),
          aPreviewPage('single', [photo], [], [slot], { id: 'far' }),
        ],
      }
    })
    const thumbnail = await vi.waitFor(() => {
      const found = document.querySelector<HTMLElement>('[data-repeated-photo="p1"]')
      expect(found).not.toBeNull()
      return found!
    })
    expect(document.querySelector('[data-photo="p1"][data-page="far"]')).toBeNull()
    await user.click(thumbnail)

    await vi.waitFor(() =>
      expect(document.querySelector('[data-photo="p1"][data-page="far"]')).not.toBeNull(),
    )
  })
})
