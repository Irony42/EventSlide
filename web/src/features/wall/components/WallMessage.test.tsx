import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { fr } from '../../../lib/i18n/fr'
import { aWallGuestbookMessage } from '../../../testing/renderWithProviders'
import { WallMessage } from './WallMessage'

describe('WallMessage', () => {
  it('titles the carton with the guestbook’s own title, over the guest’s words and name', () => {
    const { container } = render(
      <WallMessage message={aWallGuestbookMessage({ text: 'Quelle soirée', authorName: 'Zoé' })} />,
    )

    expect(screen.getByText(fr.guestbook.title)).toBeVisible()
    expect(container.querySelector('blockquote')?.textContent).toBe('Quelle soirée')
    expect(screen.getByText('Zoé')).toBeVisible()
  })

  it('signs with the wall’s "a guest" when the guest gave no name', () => {
    render(<WallMessage message={aWallGuestbookMessage({ authorName: null })} />)

    expect(screen.getByText(fr.wall.guestbookAnonymous)).toBeVisible()
  })

  it('draws its ornament as decoration only', () => {
    const { container } = render(<WallMessage message={aWallGuestbookMessage()} />)

    expect(container.querySelector('[data-ornament]')?.getAttribute('aria-hidden')).toBe('true')
  })

  it('marks a long message, which takes a wider carton on a short screen', () => {
    const marked = (text: string) =>
      render(<WallMessage message={aWallGuestbookMessage({ text })} />).container.querySelector(
        'figure',
      )?.dataset['long']

    expect(marked('a'.repeat(201))).toBe('')
    expect(marked('a'.repeat(200))).toBeUndefined()
    // Seven short lines, some sixty characters, fit the usual carton: they keep its larger type.
    expect(marked(Array(7).fill('Bisous !').join('\n'))).toBeUndefined()
    // A letter of short lines is as tall as a long block.
    expect(marked(Array(9).fill('Bises').join('\n'))).toBe('')
  })
})
