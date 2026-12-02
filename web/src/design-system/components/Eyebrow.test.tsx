import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Eyebrow } from './Eyebrow'

describe('Eyebrow', () => {
  it('is a paragraph carrying its words, not a heading', () => {
    const { container } = render(<Eyebrow>Bienvenue</Eyebrow>)

    expect(screen.getByText('Bienvenue').tagName).toBe('P')
    expect(screen.queryByRole('heading')).toBeNull()
    // The two rules are pseudo-elements: no node of theirs for a screen reader to meet.
    expect(container.querySelectorAll('p *')).toHaveLength(0)
  })

  it('takes the wall’s size without changing its words', () => {
    render(<Eyebrow size="xl">Partagez vos photos</Eyebrow>)

    expect(screen.getByText('Partagez vos photos').className).toContain('xl')
  })

  it('keeps the caller’s class and id', () => {
    render(
      <Eyebrow id="eyebrow" className="mine">
        Ce soir
      </Eyebrow>,
    )

    const eyebrow = screen.getByText('Ce soir')
    expect(eyebrow).toHaveAttribute('id', 'eyebrow')
    expect(eyebrow.className).toContain('mine')
  })
})
