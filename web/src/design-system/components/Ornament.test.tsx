import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Ornament } from './Ornament'

describe('Ornament', () => {
  it('is decoration: hidden from assistive technology and carrying no text', () => {
    const { container } = render(<Ornament />)
    const ornament = container.querySelector('[data-ornament]')

    expect(ornament).toHaveAttribute('aria-hidden', 'true')
    expect(ornament?.textContent).toBe('')
  })

  it('keeps the caller’s class beside its own', () => {
    const { container } = render(<Ornament className="mine" />)

    expect(container.querySelector('[data-ornament]')?.className).toContain('mine')
  })
})
