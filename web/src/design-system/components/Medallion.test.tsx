import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Medallion } from './Medallion'

describe('Medallion', () => {
  it('is decoration when it has no name: the initials are hidden from assistive technology', () => {
    const { container } = render(<Medallion initials="LF" />)

    expect(screen.queryByRole('img')).toBeNull()
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.textContent).toBe('LF')
  })

  it('names itself when it is given a label', () => {
    render(<Medallion initials="LF" label="Léa fête ses 40 ans" />)

    expect(screen.getByRole('img', { name: 'Léa fête ses 40 ans' })).toBeVisible()
  })

  it('draws a glyph instead of initials', () => {
    const { container } = render(<Medallion icon="moon" label="Soirée terminée" />)

    expect(container.querySelector('svg')).not.toBeNull()
    expect(screen.getByRole('img', { name: 'Soirée terminée' })).toBeVisible()
  })

  it('marks its glyph, so a heart is drawn as a hairline outline', () => {
    const { container } = render(<Medallion icon="heart" label="Soirée terminée" />)

    expect(container.firstElementChild).toHaveAttribute('data-icon', 'heart')
  })

  it('shows the host’s logo under its label', () => {
    render(<Medallion initials="LF" logoUrl="/api/logo.png" label="Logo de Léa" />)

    expect(screen.getByRole('img', { name: 'Logo de Léa' })).toHaveAttribute('src', '/api/logo.png')
  })

  it('falls back to the initials, hidden, when the logo does not load', () => {
    const { container } = render(
      <Medallion initials="LF" logoUrl="/api/gone.png" label="Logo de Léa" />,
    )

    fireEvent.error(screen.getByRole('img', { name: 'Logo de Léa' }))

    expect(container.querySelector('img')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
    expect(container.textContent).toBe('LF')
  })

  it('comes in two sizes', () => {
    const { container } = render(<Medallion size="sm" initials="L" />)

    expect(container.firstElementChild?.className).toContain('sm')
  })
})
