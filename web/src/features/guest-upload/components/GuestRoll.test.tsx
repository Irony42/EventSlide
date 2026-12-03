import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { GuestRoll } from './GuestRoll'
import { fr } from '../../../lib/i18n/fr'

describe('GuestRoll, the carton (spec 42)', () => {
  it('draws a small box a pose, full for the ones taken, beside the words that stay', () => {
    render(<GuestRoll left={3} max={5} fresh={false} reveal={null} offsetMs={0} />)

    expect(screen.getByTestId('guest-poses')).toHaveTextContent(fr.reveal.poses(3))
    const boxes = screen.getByTestId('guest-boxes')
    expect(boxes.children).toHaveLength(5)
    expect(boxes.querySelectorAll('[data-taken]')).toHaveLength(2)
  })

  it('hides the boxes from assistive technology and adds no live region', () => {
    const { container } = render(
      <GuestRoll left={3} max={5} fresh={false} reveal={null} offsetMs={0} />,
    )

    expect(screen.getByTestId('guest-boxes')).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelector('[aria-live]')).toBeNull()
    expect(screen.getByText(fr.reveal.title)).toBeVisible()
  })

  it('draws no boxes for a roll too long to fit the pane, and keeps the words', () => {
    render(<GuestRoll left={90} max={100} fresh={false} reveal={null} offsetMs={0} />)

    expect(screen.queryByTestId('guest-boxes')).toBeNull()
    expect(screen.getByTestId('guest-poses')).toHaveTextContent(fr.reveal.poses(90))
  })
})
