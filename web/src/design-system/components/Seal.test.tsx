import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Seal } from './Seal'

const pathOf = (container: HTMLElement): string | null | undefined =>
  container.querySelector('path')?.getAttribute('d')

describe('Seal', () => {
  it('is an image named by what it says', () => {
    render(<Seal name="Réponse enregistrée" />)

    expect(screen.getByRole('img', { name: 'Réponse enregistrée' })).toBeVisible()
  })

  it('refuses to be drawn without a name, even a blank one', () => {
    // A seal nobody can read aloud would be a state told by colour and shape alone.
    expect(() => render(<Seal name="" />)).toThrow(/accessible name/)
    expect(() => render(<Seal name="   " />)).toThrow(/accessible name/)
  })

  it('tells a kept state from a waiting one by its glyph, not only its colour', () => {
    const done = render(<Seal name="À l’écran" />)
    const pending = render(<Seal name="En attente de validation" state="pending" />)

    expect(pathOf(done.container)).toBeTruthy()
    expect(pathOf(pending.container)).toBeTruthy()
    expect(pathOf(done.container)).not.toBe(pathOf(pending.container))
    expect(pending.container.querySelector('[data-state="pending"]')).not.toBeNull()
  })

  it('takes a heart for a "yes", and keeps the clock for a waiting seal whatever the glyph asked', () => {
    const check = render(<Seal name="Noté" />)
    const heart = render(<Seal name="Noté" icon="heart" />)
    const waiting = render(<Seal name="Noté" icon="heart" state="pending" />)
    const clock = render(<Seal name="Noté" state="pending" />)

    expect(pathOf(heart.container)).not.toBe(pathOf(check.container))
    expect(pathOf(waiting.container)).toBe(pathOf(clock.container))
  })

  it('comes in two sizes', () => {
    render(<Seal name="Votre photo" size="sm" />)

    expect(screen.getByRole('img', { name: 'Votre photo' }).className).toContain('sm')
  })
})
