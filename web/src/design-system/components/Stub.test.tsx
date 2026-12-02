import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import { Stub } from './Stub'

describe('Stub', () => {
  it('is a list with one item a line when the lines are the items of a recap', () => {
    render(<Stub lines={['Oui, avec joie', '2 personnes', 'Dîner']} />)

    const items = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Oui, avec joie',
      '2 personnes',
      'Dîner',
    ])
  })

  it('is paragraphs, and no list, when the lines are sentences', () => {
    render(
      <Stub as="paragraph" lines={['Merci pour votre mot.', 'Il sera lu avant d’être affiché.']} />,
    )

    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.getByText('Merci pour votre mot.').tagName).toBe('P')
    expect(screen.getByText('Il sera lu avant d’être affiché.').tagName).toBe('P')
  })

  it('keeps the caller’s class', () => {
    render(<Stub lines={['Un']} className="mine" />)

    expect(screen.getByRole('list').className).toContain('mine')
  })
})
