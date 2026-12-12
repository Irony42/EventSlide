import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Button, SealFace } from './Button'
import { Icon } from './Icon'
import buttonStyles from './Button.module.css'
import spinnerStyles from './Spinner.module.css'
import { cls } from '../../testing/classesOf'
import BUTTON_CSS from './Button.module.css?raw'

/**
 * The seal variant: the guest's send action. What a caller observes is the button's name, its
 * state, and the share of the work it says is done; the drawing itself is the stylesheet's.
 */
const seal = (container: HTMLElement): Element | null =>
  container.querySelector(`.${cls(buttonStyles, 'sealDisc')}`)
const spinnerIn = (element: Element | null): Element | null =>
  element?.querySelector(`.${cls(spinnerStyles, 'spinner')}`) ?? null

describe('Button, seal variant', () => {
  it('is named by its label alone: the seal is hidden', () => {
    render(
      <Button variant="seal" icon={<Icon name="send" />}>
        Envoyer les 3 photos
      </Button>,
    )

    expect(screen.getByRole('button', { name: 'Envoyer les 3 photos' })).toBeInTheDocument()
  })

  it('carries the glyph in its seal while it waits', () => {
    const { container } = render(
      <Button variant="seal" icon={<Icon name="send" />} disabled>
        Envoyer
      </Button>,
    )

    expect(seal(container)?.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Envoyer' })).toBeDisabled()
    // Nothing to send is not working: the stylesheet draws "waiting" only without aria-busy.
    expect(screen.getByRole('button', { name: 'Envoyer' })).not.toHaveAttribute('aria-busy')
  })

  it('states the share done while it sends, clamped to the whole', () => {
    render(
      <Button variant="seal" icon={<Icon name="send" />} loading progress={1.4}>
        Envoyer
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Envoyer' })

    expect(button).toHaveAttribute('aria-busy', 'true')
    expect(button).toHaveAttribute('data-progress')
    expect(button.style.getPropertyValue('--button-progress')).toBe('100%')
  })

  it('turns a share into a percentage', () => {
    render(
      <Button variant="seal" loading progress={2 / 3}>
        Envoyer
      </Button>,
    )

    expect(
      screen.getByRole('button', { name: 'Envoyer' }).style.getPropertyValue('--button-progress'),
    ).toBe(`${(2 / 3) * 100}%`)
  })

  it('keeps its glyph while a measured send runs, and spins only when there is no measure', () => {
    const { container: measured } = render(
      <Button variant="seal" icon={<Icon name="send" />} loading progress={0.5}>
        Envoyer
      </Button>,
    )
    const { container: unmeasured } = render(
      <Button variant="seal" icon={<Icon name="send" />} loading>
        Envoyer
      </Button>,
    )

    expect(spinnerIn(seal(measured))).toBeNull()
    expect(spinnerIn(seal(unmeasured))).not.toBeNull()
    expect(unmeasured.querySelector('button')).not.toHaveAttribute('data-progress')
  })

  it('still spins while the measured share is nothing yet, and draws the empty edge', () => {
    const { container } = render(
      <Button variant="seal" icon={<Icon name="send" />} loading progress={0}>
        Envoyer
      </Button>,
    )

    expect(spinnerIn(seal(container))).not.toBeNull()
    expect(container.querySelector('button')).toHaveAttribute('data-progress')
  })

  it('draws no share when it is not sending', () => {
    render(
      <Button variant="seal" progress={0.5}>
        Envoyer
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Envoyer' })

    expect(button).not.toHaveAttribute('data-progress')
    expect(button.style.getPropertyValue('--button-progress')).toBe('')
  })

  it('keeps the caller’s own style beside the share', () => {
    render(
      <Button variant="seal" loading progress={0.25} style={{ marginTop: 0 }}>
        Envoyer
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Envoyer' })

    expect(button.style.marginTop).toBe('0px')
    expect(button.style.getPropertyValue('--button-progress')).toBe('25%')
  })
})

describe('Button, other variants', () => {
  it('ignores a share: only the seal draws one', () => {
    render(
      <Button variant="primary" loading progress={0.5}>
        Envoyer
      </Button>,
    )
    const button = screen.getByRole('button', { name: 'Envoyer' })

    expect(button).not.toHaveAttribute('data-progress')
    expect(button.style.getPropertyValue('--button-progress')).toBe('')
  })
})

describe('SealFace', () => {
  it('gives a link the seal: the glyph hidden in it, the label its name', () => {
    const { container } = render(
      <a href="/e/fete">
        <SealFace icon={<Icon name="arrow" />}>Rejoindre le mur photo</SealFace>
      </a>,
    )

    expect(screen.getByRole('link', { name: 'Rejoindre le mur photo' })).toBeInTheDocument()
    expect(seal(container)).toHaveAttribute('aria-hidden', 'true')
    expect(seal(container)?.querySelector('svg')).not.toBeNull()
  })
})

/**
 * On the arrival the seal sits on the ambiance's ground itself, not on a card, and a see-through fill
 * showed the photograph behind its label: Riviera's parasols, the Noces' roses (art review 12/12).
 * Every fill the seal paints while it can be read is a tint over the raised surface, opaque.
 */
describe('the seal’s fill', () => {
  const fillOf = (selector: string): string => {
    const escaped = selector.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    const body = new RegExp(`(?:^|\\n)${escaped} \\{([^}]*)\\}`).exec(BUTTON_CSS)?.[1] ?? ''
    return /\bbackground:\s*([^;]*);/.exec(body)?.[1] ?? ''
  }

  it.each([
    ['at rest', '.button.seal'],
    ['under the finger', '.seal:hover:not(:disabled)'],
    ['waiting for something to send', ".seal:disabled:not([aria-busy='true'])"],
  ])('is opaque %s', (_state, selector) => {
    const fill = fillOf(selector)
    expect(fill).toContain('var(--surface-raised)')
    expect(fill).not.toContain('transparent')
  })
})
