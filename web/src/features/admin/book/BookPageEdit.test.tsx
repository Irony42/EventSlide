import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import {
  aBookDraftPreview,
  aPreviewPage,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { BookPageEdit } from './BookPageEdit'

describe('BookPageEdit, the buttons over a page', () => {
  const page = aBookDraftPreview().pages.find((p) => p.template === 'single')!
  const edit = {
    selected: 'p1',
    moving: false,
    marks: new Map([['p1', 'check' as const]]),
    onPick: vi.fn(),
    onDrop: vi.fn(),
  }

  it('wraps a contained photograph as drawn, not its whole slot', () => {
    const slot = page.slots[0]!
    const tall = { ...page, photos: [{ ...page.photos[0]!, width: 100, height: 100 }] }
    renderWithProviders(<BookPageEdit page={tall} half={null} edit={edit} />)
    const button = screen.getByRole('button')
    const side = Math.min(slot.w, slot.h)
    expect(button.style.getPropertyValue('--w')).toBe(String(side))
    expect(button.style.getPropertyValue('--h')).toBe(String(side))
    expect(Number(button.style.getPropertyValue('--w'))).toBeLessThan(slot.w)
    expect(button.querySelector('i')).not.toBeNull()
  })

  it('keeps the slot of a photograph that covers it', () => {
    const slot = { ...page.slots[0]!, contain: false }
    renderWithProviders(<BookPageEdit page={{ ...page, slots: [slot] }} half={null} edit={edit} />)
    const button = screen.getByRole('button')
    expect(button.style.getPropertyValue('--w')).toBe(String(slot.w))
    expect(button.style.getPropertyValue('--h')).toBe(String(slot.h))
  })
})

describe('BookPageEdit, a page the book’s options made', () => {
  it('shows no pill, and no place to touch, when nothing can open the settings', () => {
    const page = aPreviewPage('timeline', [], [], [], { id: 'pg1' })
    renderWithProviders(
      <BookPageEdit
        page={page}
        half={null}
        edit={{ selected: null, moving: false, marks: new Map(), onPick: vi.fn(), onDrop: vi.fn() }}
      />,
    )
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('has no place to touch, and says which option made it, with the way to the settings', async () => {
    const onOpenOption = vi.fn()
    const page = aPreviewPage('timeline', [], [], [], { id: 'pg1' })
    renderWithProviders(
      <BookPageEdit
        page={page}
        half={null}
        edit={{
          selected: null,
          moving: false,
          marks: new Map(),
          onPick: vi.fn(),
          onDrop: vi.fn(),
          onOpenOption,
        }}
      />,
    )
    expect(screen.queryAllByRole('button', { name: /^Photo de/ })).toHaveLength(0)
    expect(screen.getByText(`Option du livre\u00a0: ${fr.admin.bookTimeline}`)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: fr.bookEditor.optionWithdraw }))
    expect(onOpenOption).toHaveBeenCalledOnce()
  })
})
