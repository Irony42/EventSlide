import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { formatDay } from '../../lib/format'
import { initialsOf } from '../../lib/initials'
import { aGallery, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { classesOf, cls } from '../../testing/classesOf'
import styles from './GalleryPage.module.css'
import { GalleryPage } from './GalleryPage'
import type { Api } from '../../lib/api/client'

/**
 * The carton on the shared album (spec 42, 2.6): an open album wears a light-touch head; the
 * protected album and the dead link stay at the root look and name nothing of the evening.
 */
const TOKEN = 'Q'.repeat(43)
const STARTS_AT = '2026-07-18T17:00:00.000Z'

const render = (api: Api) =>
  renderWithProviders(<GalleryPage />, {
    api,
    route: `/g/${TOKEN}`,
    path: '/g/:token',
    locale: 'fr',
  })

const refusing = (code: string, status: number): Partial<Api> => ({
  gallery: vi.fn(async () => {
    throw new ApiError(status, code)
  }),
})

const NAME = 'Camille & Sacha'

describe('the open album’s carton head', () => {
  it('shows the medallion, the "Album partagé" eyebrow and the event name as the one heading', async () => {
    const { container } = render(fakeApi())

    const heading = await screen.findByRole('heading', { level: 1, name: NAME })
    expect(screen.getByText(fr.gallery.title)).toBeVisible()
    expect(heading.tagName).toBe('H1')
    // The medallion is decoration: the name of the evening is read beside it.
    expect(screen.getByText(initialsOf(NAME)).closest('[aria-hidden]')).not.toBeNull()
    expect(screen.getByText(initialsOf(NAME))).toBeInTheDocument()
    expect(container.querySelector('[data-ornament]')).not.toBeNull()
  })

  it('writes the evening’s day when the host printed a start', async () => {
    render(fakeApi({ gallery: vi.fn(async () => aGallery({ startsAt: STARTS_AT })) }))

    await screen.findByRole('heading', { level: 1, name: NAME })
    const day = formatDay(STARTS_AT, 'fr')
    expect(day).not.toBeNull()
    // One line: the day, a middle dot, the size.
    expect(screen.getByText(`${day ?? ''} · ${fr.gallery.photoCount(2)}`)).toBeVisible()
  })

  it('writes no date when the host gave no start', async () => {
    const { container } = render(fakeApi())

    await screen.findByRole('heading', { level: 1, name: NAME })
    // The expiry is written short (20/07/2026): a written-out day is the evening’s, and there is none.
    expect(container.textContent).not.toMatch(/juillet/)
    expect(screen.getByText(fr.gallery.photoCount(2))).toBeVisible()
    expect(container.textContent).not.toContain(' · ')
  })
})

describe('the protected album and the dead link', () => {
  const expectNothingOfTheEvening = (container: HTMLElement) => {
    expect(container.textContent).not.toContain(NAME)
    expect(container.querySelector('[data-event-ambiance]')).toBeNull()
    // No date either: a protected album carries none of it.
    expect(container.textContent).not.toMatch(/\d{4}/)
  }

  it('shows the padlock screen at the root look, with no name, ambiance or date', async () => {
    const { container } = render(fakeApi(refusing('gallery.passwordRequired', 401)))

    expect(
      await screen.findByRole('heading', { level: 1, name: fr.gallery.lockedTitle }),
    ).toBeVisible()
    expect(container.querySelector('[data-ornament]')).not.toBeNull()
    expect(classesOf(container.querySelector('section'))).not.toContain(cls(styles, 'muted'))
    expectNothingOfTheEvening(container)
  })

  it('shows the dead-link screen the same way, whatever killed the link', async () => {
    const { container } = render(fakeApi(refusing('gallery.notAvailable', 404)))

    expect(
      await screen.findByRole('heading', { level: 1, name: fr.gallery.unavailableTitle }),
    ).toBeVisible()
    expect(container.querySelector('[data-ornament]')).not.toBeNull()
    expect(classesOf(container.querySelector('section'))).toContain(cls(styles, 'muted'))
    expectNothingOfTheEvening(container)
  })
})
