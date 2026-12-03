import { screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { WallResponse } from '../../lib/api/dto'
import {
  aWallItem,
  aWallMission,
  aWallResponse,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { WallPage } from './WallPage'

/**
 * The missions panel never covers the photograph (front audit, leftovers). The geometry is CSS
 * (`WallPage.module.css`: the scene starts where the panel ends); what is pinned here is the
 * decision that drives it, `data-wall-chrome~='missions'`, so the room is reserved exactly while
 * the panel is drawn.
 */
const ROUTE = '/e/camille-et-sacha/display'
const PATH = '/e/:slug/display'

const show = async (wall: WallResponse): Promise<HTMLElement> => {
  const api = fakeApi({ wall: vi.fn(async () => wall) })
  renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
  await screen.findByTestId('wall-slide')
  const wallElement = document.querySelector('[data-wall-layout]')
  if (!(wallElement instanceof HTMLElement)) throw new Error('no wall')
  return wallElement
}

describe('the room kept for the missions panel', () => {
  it('is reserved while the panel is on screen', async () => {
    const wall = await show(aWallResponse({ items: [aWallItem()], missions: [aWallMission()] }))
    expect(wall.getAttribute('data-wall-chrome') ?? '').toContain('missions')
  })

  it('gives the layouts a box of their own to start after the panel, even on a wall that does not alternate', async () => {
    await show(aWallResponse({ items: [aWallItem()], missions: [aWallMission()] }))
    expect(screen.getByTestId('wall-slide').closest('[class*="scene"]')).not.toBeNull()
  })

  it('keeps the DOM it always had when there is no mission', async () => {
    await show(aWallResponse({ items: [aWallItem()], missions: [] }))
    expect(screen.getByTestId('wall-slide').closest('[class*="scene"]')).toBeNull()
  })

  it('is not reserved when the host set no mission', async () => {
    const wall = await show(aWallResponse({ items: [aWallItem()], missions: [] }))
    expect(wall.getAttribute('data-wall-chrome') ?? '').not.toContain('missions')
  })

  it('is not reserved once the evening is closed: no panel is drawn', async () => {
    const wall = await show(
      aWallResponse({ items: [aWallItem()], missions: [aWallMission()], acceptsGuests: false }),
    )
    expect(wall.getAttribute('data-wall-chrome') ?? '').not.toContain('missions')
  })
})
