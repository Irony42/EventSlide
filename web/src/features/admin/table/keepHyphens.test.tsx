import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { keepHyphens } from './keepHyphens'

describe('keepHyphens', () => {
  it('wraps a hyphenated word so it cannot break at its hyphen, and leaves the rest alone', () => {
    const { container } = render(<p>{keepHyphens('Bonsoir Jean-Michel, et vous')}</p>)
    const kept = container.querySelectorAll('span')
    expect(kept).toHaveLength(1)
    expect(kept[0]?.textContent).toBe('Jean-Michel,')
    expect(container.textContent).toBe('Bonsoir Jean-Michel, et vous')
  })

  it('wraps nothing in a text with no hyphen between two letters', () => {
    const { container } = render(<p>{keepHyphens('Claire - Marc 12-14')}</p>)
    expect(container.querySelectorAll('span')).toHaveLength(0)
  })
})
