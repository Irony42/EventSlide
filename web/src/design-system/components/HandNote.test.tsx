import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { HandNote } from './HandNote'

describe('HandNote', () => {
  it('prints the words as a plain paragraph, with no quote mark in the text', () => {
    render(<HandNote>Venez comme vous êtes</HandNote>)

    const note = screen.getByText('Venez comme vous êtes')
    expect(note.tagName).toBe('P')
    // The opening quote is CSS content: nothing of it is in the DOM for a screen reader.
    expect(note.textContent).toBe('Venez comme vous êtes')
  })

  it('prints a person’s words as text, never as markup', () => {
    const { container } = render(<HandNote>{'<b>gras</b>'}</HandNote>)

    expect(container.querySelector('b')).toBeNull()
    expect(screen.getByText('<b>gras</b>')).toBeVisible()
  })

  it('takes the wall’s size and the caller’s class', () => {
    render(
      <HandNote size="xl" className="mine">
        Bravo
      </HandNote>,
    )

    const note = screen.getByText('Bravo')
    expect(note.className).toContain('xl')
    expect(note.className).toContain('mine')
  })
})
