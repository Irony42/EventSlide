import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import { BookMoreMenu } from './BookMoreMenu'

const open = (onSelect = vi.fn()) => {
  const onKey = vi.fn()
  document.addEventListener('keydown', onKey)
  renderWithProviders(
    <>
      <BookMoreMenu actions={[{ label: 'Supprimer', onSelect }]} />
      <p>ailleurs</p>
    </>,
    { api: fakeApi() },
  )
  return { onSelect, onKey, user: userEvent.setup() }
}
const trigger = () => screen.getByRole('button', { name: fr.admin.bookMore })

describe('the « … » menu of the book (spec 53, P4)', () => {
  it('keeps its actions out of the way until asked, and does the chosen one', async () => {
    const { onSelect, user } = open()
    expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull()
    await user.click(trigger())
    await user.click(screen.getByRole('button', { name: 'Supprimer' }))
    expect(onSelect).toHaveBeenCalledOnce()
    expect(trigger()).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes on Escape, gives the focus back and keeps the key from the page under it', async () => {
    const { onKey, user } = open()
    await user.click(trigger())
    await user.tab()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull()
    expect(trigger()).toHaveFocus()
    expect(onKey.mock.calls.map(([event]) => (event as KeyboardEvent).key)).not.toContain('Escape')
    document.removeEventListener('keydown', onKey)
  })

  it('closes on a touch outside it', async () => {
    const { user } = open()
    await user.click(trigger())
    await user.click(screen.getByText('ailleurs'))
    expect(screen.queryByRole('button', { name: 'Supprimer' })).toBeNull()
  })
})
