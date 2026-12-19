import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { aBookDraftPreview, renderWithProviders } from '../../../testing/renderWithProviders'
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
