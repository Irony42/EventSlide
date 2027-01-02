import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { ApiError } from '../../../lib/http'
import { aSiteServer } from '../../../testing/aSiteServer'
import { consoleApi, openConsole } from '../../../testing/siteConsole'

/** The Statistics page of the operator's console: its sub-navigation, its Server card and how it is read again. Ring 5. */

const text = fr.siteStats

const setVisibility = (state: 'visible' | 'hidden') =>
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state })

afterEach(() => {
  vi.useRealTimers()
  setVisibility('visible')
})

describe('the Statistics page', () => {
  it('is reached from the console’s menu and carries a sub-navigation to its seven parts', async () => {
    openConsole('/admin/site', consoleApi())
    await userEvent.click(await screen.findByRole('link', { name: text.nav }))

    expect(await screen.findByRole('heading', { level: 1, name: text.title })).toBeVisible()
    const subnav = screen.getByRole('navigation', { name: text.subnavLabel })
    const links = within(subnav).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual(Object.values(text.sections))
    for (const link of links) {
      const target = document.getElementById(link.getAttribute('href')!.slice(1))
      expect(target, link.textContent ?? '').not.toBeNull()
    }
  })

  it('marks Statistiques as the open section of the console, and Clients as not', async () => {
    openConsole('/admin/site/stats', consoleApi())

    expect(await screen.findByRole('link', { name: text.nav })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('link', { name: fr.site.navClients })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('holds the box checks and the activation funnel that used to sit under the clients', async () => {
    openConsole('/admin/site/stats', consoleApi())

    expect(await screen.findByRole('heading', { name: fr.site.diagnostic.title })).toBeVisible()
    expect(screen.getByRole('heading', { name: fr.site.activation.title })).toBeVisible()
  })
})

describe('the Server card', () => {
  it('says how the box is, what room is left, what memory is used and when it was read', async () => {
    openConsole('/admin/site/stats', consoleApi())

    expect(await screen.findByText(text.server.health.ok)).toBeVisible()
    expect(screen.getByText('EventSlide 3.26.0')).toBeVisible()
    expect(screen.getByText('v22.11.0')).toBeVisible()
    expect(screen.getByText(text.server.disk.title)).toBeVisible()
    expect(screen.getByRole('meter', { name: text.server.disk.title })).toHaveAttribute(
      'aria-valuenow',
      String(88 * 1_000_000_000),
    )
    expect(screen.getAllByText(/312/).length).toBeGreaterThan(0)
    expect(await screen.findByText(/Serveur relu il y a/)).toBeVisible()
  })

  it('shows two separate 24-hour charts, memory and load, and a mini-curve in each gauge', async () => {
    openConsole('/admin/site/stats', consoleApi())

    expect(await screen.findByRole('heading', { name: /Mémoire de l’appli, 24/ })).toBeVisible()
    expect(screen.getByRole('heading', { name: /Charge du processeur, 24/ })).toBeVisible()
    expect(screen.getByRole('img', { name: /Mémoire de l’appli, 24/ })).toBeVisible()
    expect(
      screen.getByRole('img', { name: new RegExp(`^${text.server.memory.curveLabel}`) }),
    ).toBeVisible()
    expect(
      screen.getByRole('img', { name: new RegExp(`^${text.server.cpu.curveLabel}`) }),
    ).toBeVisible()
    expect(screen.getByText(text.server.resetNote)).toBeVisible()
  })

  it.each(['watch', 'alert'] as const)('says %s in words, not in colour alone', async (health) => {
    openConsole(
      '/admin/site/stats',
      consoleApi({ siteServer: vi.fn(async () => aSiteServer({ health })) }),
    )

    expect(await screen.findByText(text.server.health[health])).toBeVisible()
  })

  it('says a disk it cannot read is unreadable, rather than showing zero free', async () => {
    const server = aSiteServer()
    openConsole(
      '/admin/site/stats',
      consoleApi({
        siteServer: vi.fn(async () => ({
          ...server,
          disk: { media: null, database: null },
        })),
      }),
    )

    await screen.findByText(text.server.disk.title)
    expect(screen.getAllByText(text.server.unreadable).length).toBeGreaterThan(0)
    expect(screen.queryByRole('meter', { name: text.server.disk.title })).toBeNull()
  })

  it('gives the temporary files a figure only when they have a tmpfs of their own', async () => {
    const server = aSiteServer()
    const { unmount } = openConsole(
      '/admin/site/stats',
      consoleApi({ siteServer: vi.fn(async () => server) }),
    )
    await screen.findByText(text.server.temp.title)
    expect(screen.getByText(text.server.temp.hint('256 Mo'.replace(' ', '\u00a0')))).toBeVisible()
    expect(screen.queryByText(text.server.temp.shared)).toBeNull()
    unmount()

    openConsole(
      '/admin/site/stats',
      consoleApi({ siteServer: vi.fn(async () => ({ ...server, temp: null })) }),
    )
    await screen.findByText(text.server.temp.shared)
    expect(screen.getByText(text.server.temp.sharedHint)).toBeVisible()
  })

  it('shows the process memory with no ceiling when there is no container, and no meter for it', async () => {
    const server = aSiteServer()
    openConsole(
      '/admin/site/stats',
      consoleApi({
        siteServer: vi.fn(async () => ({
          ...server,
          memory: { ...server.memory, appLimitBytes: null },
        })),
      }),
    )

    await screen.findByText(text.server.memory.title)
    expect(screen.getByText(text.server.memory.noLimit)).toBeVisible()
    expect(screen.queryByRole('meter', { name: text.server.memory.title })).toBeNull()
  })

  it('lists the open walls by event, with a link to the client behind each', async () => {
    openConsole('/admin/site/stats', consoleApi())

    const table = await screen.findByRole('table', { name: text.server.walls.byEvent })
    const [, first, second] = within(table).getAllByRole('row')
    expect(within(first!).getByRole('link', { name: 'Camille et Sacha' })).toHaveAttribute(
      'href',
      '/admin/site/clients/11111111-1111-4111-8111-111111111111',
    )
    expect(within(first!).getByText(fr.site.eventLabel('aaaaaaaa'))).toBeVisible()
    expect(within(first!).getAllByRole('cell').at(-1)).toHaveTextContent(/^2$/)
    expect(
      within(second!).getByRole('rowheader', { name: text.server.walls.noClient }),
    ).toBeVisible()
    expect(within(second!).queryByRole('link')).toBeNull()
  })

  // Both ends of one UTC day: a browser east or west of Greenwich would shift one of the two.
  it.each(['2026-12-17T00:30:00.000Z', '2026-12-17T23:30:00.000Z'])(
    'writes the planned day of an open wall in UTC (%s), and a dash when there is none',
    async (startsAt) => {
      const server = aSiteServer()
      const walls = server.now.walls.map((wall, index) =>
        index === 0 ? { ...wall, startsAt } : wall,
      )
      openConsole(
        '/admin/site/stats',
        consoleApi({
          siteServer: vi.fn(async () => ({ ...server, now: { ...server.now, walls } })),
        }),
      )

      const table = await screen.findByRole('table', { name: text.server.walls.byEvent })
      const [, first, second] = within(table).getAllByRole('row')
      expect(within(first!).getAllByRole('cell')[1]).toHaveTextContent(/^17 décembre 2026$/)
      expect(within(second!).getAllByRole('cell')[1]).toHaveTextContent(/^—$/)
    },
  )

  it('shows no list while no wall is open', async () => {
    const server = aSiteServer()
    const now = { ...server.now, streams: { open: 0, wallScreens: 0 }, walls: [] }
    openConsole(
      '/admin/site/stats',
      consoleApi({ siteServer: vi.fn(async () => ({ ...server, now })) }),
    )

    expect(await screen.findByText(text.server.walls.title)).toBeVisible()
    expect(screen.queryByRole('table', { name: text.server.walls.byEvent })).toBeNull()
  })

  it('waits, then says it could not read the server, with a retry', async () => {
    const siteServer = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(500, 'server.unexpected'))
      .mockResolvedValue(aSiteServer())
    openConsole('/admin/site/stats', consoleApi({ siteServer }))

    await userEvent.click(await screen.findByRole('button', { name: fr.app.retry }))

    expect(await screen.findByText(text.server.health.ok)).toBeVisible()
    expect(siteServer).toHaveBeenCalledTimes(2)
  })
})

describe('reading the server again', () => {
  const open = async (siteServer = vi.fn(async () => aSiteServer())) => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    openConsole('/admin/site/stats', consoleApi({ siteServer }))
    await screen.findByText(text.server.health.ok)
    return siteServer
  }
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

  it('reads again every ten seconds while the tab is visible', async () => {
    const siteServer = await open()
    expect(siteServer).toHaveBeenCalledTimes(1)

    await wait(10_000)
    expect(siteServer).toHaveBeenCalledTimes(2)
    await wait(10_000)
    expect(siteServer).toHaveBeenCalledTimes(3)
  })

  it('stops while paused, and reads at once again when resumed', async () => {
    const siteServer = await open()

    await userEvent.click(screen.getByRole('button', { name: text.server.pause }))
    expect(screen.getByText(text.server.paused)).toBeVisible()
    await wait(30_000)
    expect(siteServer).toHaveBeenCalledTimes(1)

    await userEvent.click(screen.getByRole('button', { name: text.server.resume }))
    await wait(10_000)
    expect(siteServer).toHaveBeenCalledTimes(2)
  })

  it('asks nothing while the tab is hidden, and asks as soon as it is back', async () => {
    const siteServer = await open()

    setVisibility('hidden')
    await wait(30_000)
    expect(siteServer).toHaveBeenCalledTimes(1)

    setVisibility('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(siteServer).toHaveBeenCalledTimes(2)
  })

  it('keeps the last figures and says they are stale when a later read fails', async () => {
    const siteServer = vi
      .fn()
      .mockResolvedValueOnce(aSiteServer())
      .mockRejectedValue(new ApiError(500, 'server.unexpected'))
    await open(siteServer)

    await wait(10_000)

    expect(await screen.findByRole('alert')).toHaveTextContent(text.server.refreshFailed)
    expect(screen.getByText(text.server.health.ok)).toBeVisible()
  })

  it('asks nothing more once the page is closed', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const siteServer = vi.fn(async () => aSiteServer())
    const added = vi.spyOn(document, 'addEventListener')
    const removed = vi.spyOn(document, 'removeEventListener')
    const { unmount } = openConsole('/admin/site/stats', consoleApi({ siteServer }))
    await screen.findByText(text.server.health.ok)
    const calls = siteServer.mock.calls.length

    unmount()
    // Nothing is left behind: no timer, and every listener put on the document is taken off.
    expect(vi.getTimerCount()).toBe(0)
    const listeners = (spy: typeof added) =>
      spy.mock.calls.filter(([type]) => type === 'visibilitychange').length
    expect(listeners(removed)).toBe(listeners(added))
    await wait(30_000)
    setVisibility('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(siteServer).toHaveBeenCalledTimes(calls)
    added.mockRestore()
    removed.mockRestore()
  })

  it('does not repaint the seconds while the tab is hidden', async () => {
    await open()
    await wait(3000)
    expect(screen.getByText(/Serveur relu il y a [34]\s?s/)).toBeVisible()

    setVisibility('hidden')
    await wait(20_000)
    expect(screen.getByText(/Serveur relu il y a [34]\s?s/)).toBeVisible()
  })

  it('counts the seconds since the last reading', async () => {
    await open()
    await wait(3000)
    expect(screen.getByText(/Serveur relu il y a [34]\s?s/)).toBeVisible()
  })
})
