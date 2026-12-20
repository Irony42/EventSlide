import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { BookEdits, BookProofDto } from '../../../lib/api/dto'
import {
  aBookDraft,
  aBookDraftPreview,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookPhotoSheet, type BookPhotoSheetProps } from './BookPhotoSheet'
import { layoutsFor, marksOf, placeOf } from './bookEditorModel'

const e = fr.bookEditor
const clean: BookProofDto = { block: [], check: [], acked: [], ok: [], info: [] }

const setup = (
  overrides: Partial<Pick<BookPhotoSheetProps, 'mode' | 'busy'>> & {
    readonly proof?: BookProofDto
    readonly cover?: string | null
    readonly printVersion?: boolean
    readonly pagePhotos?: number
    readonly template?: string
    readonly captions?: BookEdits['captions']
    readonly guestCaption?: string | null
    readonly fit?: 'ok' | 'smaller' | 'overflow'
  } = {},
) => {
  const base0 = aBookDraftPreview()
  const preview = {
    ...base0,
    pages: base0.pages.map((p) => ({
      ...p,
      photos: p.photos.map((ph) =>
        ph.id === 'p1'
          ? { ...ph, guestCaption: overrides.guestCaption ?? null, author: 'Hugo' }
          : ph,
      ),
    })),
    ...(overrides.fit === undefined
      ? {}
      : { fits: { texts: {}, captions: { p1: overrides.fit } } }),
  }
  const place = placeOf(preview, 'p1')!
  const photos = overrides.pagePhotos ?? 1
  const page = {
    ...place.page,
    template: overrides.template ?? place.page.template,
    photos: Array.from({ length: photos }, (_, i) =>
      i === 0 ? place.photo : { ...place.photo, id: `x${i}` },
    ),
  }
  const base = aBookDraft()
  const draft = {
    ...base,
    proof: overrides.proof ?? clean,
    options: { ...base.options, printVersion: overrides.printVersion ?? false },
    edits: {
      ...base.edits,
      coverPhoto: overrides.cover ?? null,
      captions: overrides.captions ?? {},
    },
  }
  const on = {
    onReplace: vi.fn(),
    onMove: vi.fn(),
    onCrop: vi.fn(),
    onResize: vi.fn(),
    onCover: vi.fn(),
    onRemove: vi.fn(),
    onCaption: vi.fn(),
    onCaptionType: vi.fn(),
    onCaptionCancel: vi.fn(),
    onCaptionFlush: vi.fn(),
    onLayout: vi.fn(),
    onResetPage: vi.fn(),
    onRemoveMission: vi.fn(),
    onCancelMode: vi.fn(),
    onClose: vi.fn(),
  }
  renderWithProviders(
    <BookPhotoSheet
      place={{ ...place, page }}
      draft={draft}
      preview={preview}
      busy={overrides.busy ?? false}
      mode={overrides.mode ?? null}
      {...on}
    />,
  )
  return { ...on, user: userEvent.setup() }
}

describe('BookPhotoSheet', () => {
  it('has a close button that puts the sheet down', async () => {
    const { onClose, user } = setup({})
    await user.click(screen.getByRole('button', { name: e.closeSheet }))
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('says the photograph is too small to print when the proof blocks it', () => {
    setup({
      proof: { ...clean, block: [{ key: 'k', kind: 'dpiBlock', photoIds: ['p1'], dpi: 79 }] },
    })
    expect(screen.getByText(`${e.resolutionBlock} (79 dpi)`)).toBeVisible()
  })

  it('writes the hearts of the photograph with a heart, and spells them out for a screen reader', () => {
    setup()
    expect(screen.getByRole('img', { name: /cœur/ })).toBeVisible()
    expect(screen.getByText(/♥/)).toBeVisible()
  })

  it('says the photograph is a little short when the proof only warns, even if left as it is', () => {
    setup({
      proof: { ...clean, acked: [{ key: 'k', kind: 'dpiWarn', photoIds: ['p1'], dpi: 170 }] },
    })
    expect(screen.getByText(e.resolutionWarn)).toBeVisible()
  })

  it('says the photograph is sharp when the printer version is asked and nothing is said against it', () => {
    setup({ printVersion: true })
    expect(screen.getByText(e.resolutionSharp)).toBeVisible()
  })

  it('says nothing of the resolution without the printer version', () => {
    setup()
    expect(screen.queryByText(e.resolutionSharp)).toBeNull()
  })

  it('names the mode it is in, and cancels it', async () => {
    const { onCancelMode, user } = setup({ mode: 'move' })
    expect(screen.getByText(new RegExp(e.moveHint.slice(0, 10)))).toBeVisible()
    await user.click(screen.getByRole('button', { name: e.cancel }))
    expect(onCancelMode).toHaveBeenCalled()
  })

  it('offers to put a lone photograph back to a normal size when it fills the page', async () => {
    const { onResize, user } = setup({ template: 'full' })
    await user.click(screen.getByRole('button', { name: e.shrink }))
    expect(onResize).toHaveBeenCalled()
  })

  it.each(['missionOpen', 'missionSheet'])(
    'on a %s page takes the whole mission out, and offers no move, no enlarging, no layout',
    async (template) => {
      const { onRemoveMission, user } = setup({ template })
      await user.click(screen.getByRole('button', { name: e.removeMission }))
      expect(onRemoveMission).toHaveBeenCalled()
      expect(screen.queryByRole('button', { name: e.move })).toBeNull()
      expect(screen.queryByRole('button', { name: e.enlarge })).toBeNull()
      expect(screen.queryByRole('button', { name: e.resetPage })).toBeNull()
    },
  )

  it('offers no way to take a mission out on an ordinary page', () => {
    setup()
    expect(screen.queryByRole('button', { name: e.removeMission })).toBeNull()
  })

  it('offers to take the photograph off the cover when it is the cover', async () => {
    const { onCover, user } = setup({ cover: 'p1' })
    await user.click(screen.getByRole('button', { name: e.uncover }))
    expect(onCover).toHaveBeenCalled()
  })

  it('offers no enlarging on a page that holds several photographs, and shows their layouts', () => {
    setup({ pagePhotos: 2, template: 'twoStack' })
    expect(screen.queryByRole('button', { name: e.enlarge })).toBeNull()
    expect(screen.getByRole('button', { name: e.layouts.twoSide })).toBeVisible()
  })

  it('offers no layout on a page with no alternative, and still the way back to automatic', async () => {
    const { onResetPage, user } = setup({ pagePhotos: 5 })
    expect(screen.queryByRole('group', { name: e.layoutHeading(2) })).toBeNull()
    await user.click(screen.getByRole('button', { name: e.resetPage }))
    expect(onResetPage).toHaveBeenCalled()
  })

  it('disables every action while a write is in flight', () => {
    setup({ busy: true })
    expect(screen.getByRole('button', { name: e.remove })).toBeDisabled()
  })
})

describe('bookEditorModel', () => {
  it('finds no place for a photograph the book does not hold', () => {
    expect(placeOf(aBookDraftPreview(), 'nope')).toBeNull()
  })

  it('marks a page by its id even when the proof names no photograph, and the worst level wins', () => {
    const marks = marksOf(
      {
        ...clean,
        block: [{ key: 'a', kind: 'textPageEmpty', pageId: 'p2' }],
        check: [{ key: 'b', kind: 'textPageEmpty', pageId: 'p2' }],
      },
      null,
    )
    expect(marks.pages.get('p2')).toBe('block')
  })

  it('marks a photograph and its page from the preview', () => {
    const marks = marksOf(
      { ...clean, check: [{ key: 'a', kind: 'dpiWarn', photoIds: ['p1'], dpi: 170 }] },
      aBookDraftPreview(),
    )
    expect(marks.photos.get('p1')).toBe('check')
    expect(marks.pages.size).toBe(1)
  })

  it.each([
    [1, 'classic', 2],
    [2, 'classic', 2],
    [3, 'classic', 3],
    [4, 'classic', 2],
    [4, 'sticker', 1],
    [6, 'classic', 1],
    [5, 'classic', 0],
  ])('offers the layouts of %i photographs on a %s mount', (count, mount, expected) => {
    expect(layoutsFor(count, mount)).toHaveLength(expected)
  })
})
