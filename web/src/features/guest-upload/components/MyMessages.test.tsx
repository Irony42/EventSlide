import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { MyMessages } from './MyMessages'
import { fr } from '../../../lib/i18n/fr'
import { renderWithProviders } from '../../../testing/renderWithProviders'
import type { GuestbookEntryDto } from '../../../lib/api/dto'

const anEntry = (overrides: Partial<GuestbookEntryDto>): GuestbookEntryDto => ({
  id: 'entry-1',
  text: 'Une belle soirée',
  status: 'pending',
  createdAt: '2026-06-20T21:04:11.031Z',
  canDelete: false,
  voice: null,
  ...overrides,
})

const renderMine = (items: GuestbookEntryDto[], onWall = true) =>
  renderWithProviders(
    <MyMessages
      items={items}
      onWall={onWall}
      error={null}
      onDelete={vi.fn(() => Promise.resolve())}
    />,
  )

describe('MyMessages, the carton (spec 42)', () => {
  it('draws a waiting word as a dotted seal and a word that is out as a full one, with their words', () => {
    renderMine([anEntry({ id: 'a', status: 'pending' }), anEntry({ id: 'b', status: 'published' })])

    expect(screen.getByRole('img', { name: fr.guestbook.statusPending })).toHaveAttribute(
      'data-state',
      'pending',
    )
    expect(screen.getByRole('img', { name: fr.guestbook.statusPublished })).toHaveAttribute(
      'data-state',
      'done',
    )
    expect(screen.getByText(fr.guestbook.statusPending)).toBeVisible()
  })

  it('keeps a badge, and no seal, for a refusal, a withdrawal and a word not on the wall', () => {
    renderMine([anEntry({ id: 'a', status: 'rejected' }), anEntry({ id: 'b', status: 'hidden' })])
    renderMine([anEntry({ id: 'c', status: 'published' })], false)

    expect(screen.queryAllByRole('img')).toHaveLength(0)
    expect(screen.getByText(fr.guestbook.statusRejected)).toBeVisible()
    expect(screen.getByText(fr.guestbook.statusPublishedNotOnWall)).toBeVisible()
  })

  it('prints a written word as a hand note, as text', () => {
    renderMine([anEntry({ text: '<b>Bravo</b>' })])

    expect(screen.getByText('<b>Bravo</b>')).toBeVisible()
  })
})
