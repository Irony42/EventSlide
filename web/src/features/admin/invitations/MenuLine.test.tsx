import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import { MenuLine } from './MenuLine'
import { fr } from '../../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import { flushPromises } from '../../../testing/flushPromises'

const withCourses = (count: number) =>
  fakeApi({
    getEventMenu: vi.fn(async () => ({
      menu: {
        courses: Array.from({ length: count }, (_, at) => ({ label: `M${at}`, dishes: ['x'] })),
        showOnInvite: true,
      },
    })),
  })

describe('the menu line of the invitation editor', () => {
  it('says how many moments the menu holds and links to the table workshop’s menu', async () => {
    renderWithProviders(<MenuLine slug="fete" />, { api: withCourses(4) })
    await flushPromises()
    expect(screen.getByText(new RegExp(fr.admin.tableMenuLine(4)))).toBeVisible()
    expect(screen.getByRole('link', { name: fr.admin.tableMenuLineEdit })).toHaveAttribute(
      'href',
      '/admin/events/fete/print/table?object=menu',
    )
  })

  it('says there is no menu when there is none, and says nothing when it cannot be read', async () => {
    const { unmount } = renderWithProviders(<MenuLine slug="fete" />, { api: withCourses(0) })
    await flushPromises()
    expect(screen.getByText(new RegExp(fr.admin.tableMenuLine(0)))).toBeVisible()
    unmount()
    renderWithProviders(<MenuLine slug="fete" />, {
      api: fakeApi({
        getEventMenu: vi.fn(async () => {
          throw new Error('no')
        }),
      }),
    })
    await flushPromises()
    expect(screen.queryByTestId('menu-line')).toBeNull()
  })
})
