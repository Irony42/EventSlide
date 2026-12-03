import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { RsvpsEmpty } from './RsvpsEmpty'
import { renderWithProviders } from '../../../testing/renderWithProviders'

/**
 * The replies' empty state sits over the ambiance's photograph (carton audit, 03/12): it is a
 * card with a seal and an ornament, and its words stay reachable as the heading and the line.
 */
describe('RsvpsEmpty', () => {
  it('keeps its title as a heading and its line, with a seal and the ornament drawn', () => {
    const { container } = renderWithProviders(
      <RsvpsEmpty title="Aucune réponse" description="Rien pour le moment." />,
    )
    expect(screen.getByRole('heading', { name: 'Aucune réponse' })).toBeVisible()
    expect(screen.getByText('Rien pour le moment.')).toBeVisible()
    expect(container.querySelector('[data-state="pending"]')).not.toBeNull()
    expect(container.querySelector('[data-ornament]')).not.toBeNull()
  })

  it('offers its one action when given', () => {
    renderWithProviders(
      <RsvpsEmpty title="Aucune" description="Ligne." action={<a href="/x">Réglages</a>} />,
    )
    expect(screen.getByRole('link', { name: 'Réglages' })).toBeVisible()
  })
})
