import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  aWallItem,
  aWallResponse,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { deferred } from '../../testing/deferred'
import { WALL_REMOVED_NOTICE_MS, WALL_UNDO_MS } from './hooks/useWallRemoval'
import { WallPage } from './WallPage'

/**
 * `X` and `Z` on the projector's own keyboard (spec 39): the owner's keys, and nobody else's.
 * A guest who touches the keyboard of the machine in the corner must not take a photo off the wall.
 */

const ROUTE = '/e/camille-et-sacha/display'
const PATH = '/e/:slug/display'

const press = (key: string, init: KeyboardEventInit = {}) =>
  act(() => {
    fireEvent.keyDown(document.body, { key, ...init })
  })

const renderWall = (event: () => ReturnType<typeof anEventDto> | never) => {
  const api = fakeApi({
    wall: vi.fn(async () => aWallResponse({ items: [aWallItem({ id: 'photo-1' })] })),
    getEvent: vi.fn(async () => event()),
  })
  renderWithProviders(<WallPage />, { api, route: ROUTE, path: PATH })
  return api
}

const asOwner = () => anEventDto({ role: 'owner' })

const ownerWall = async () => {
  const api = renderWall(asOwner)
  await screen.findByTestId('wall-slide')
  await waitFor(() => expect(api.getEvent).toHaveBeenCalled())
  // The owner's answer lands after the wall's: the help lists the keys once it has.
  press('?')
  await screen.findByText(new RegExp(fr.removeFromScreen.wallKeys))
  press('Escape')
  return api
}

afterEach(() => vi.useRealTimers())

describe('X and Z on the wall', () => {
  it('do nothing at all for a browser without the owner session, and ask the server nothing', async () => {
    const api = renderWall(() => {
      throw new ApiError(401, 'auth.required')
    })
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())

    press('x')
    press('z')

    expect(api.moderate).not.toHaveBeenCalled()
    expect(screen.queryByText(fr.removeFromScreen.wallRemoved)).toBeNull()
  })

  it('do nothing for a moderator either: the phone is their tool', async () => {
    const api = renderWall(() => anEventDto({ role: 'moderator' }))
    await screen.findByTestId('wall-slide')
    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())

    press('x')

    expect(api.moderate).not.toHaveBeenCalled()
  })

  it('hide the photo on screen with X, and say so discreetly: no author, no caption', async () => {
    const api = await ownerWall()

    press('x')

    await waitFor(() =>
      expect(api.moderate).toHaveBeenCalledExactlyOnceWith('camille-et-sacha', 'photo-1', 'hide'),
    )
    const notice = await screen.findByText(fr.removeFromScreen.wallRemoved)
    expect(notice.textContent).not.toMatch(/Léa|confettis/)
  })

  it('put it back with Z inside ten seconds', async () => {
    const api = await ownerWall()
    press('x')
    await screen.findByText(fr.removeFromScreen.wallRemoved)

    press('z')

    await waitFor(() =>
      expect(api.moderate).toHaveBeenLastCalledWith(
        'camille-et-sacha',
        'photo-1',
        'publish',
        'hidden',
      ),
    )
    expect(screen.queryByText(fr.removeFromScreen.wallRemoved)).toBeNull()
  })

  it('tell the room, without a word about the photo, that an undo found it changed by somebody else', async () => {
    const api = await ownerWall()
    press('x')
    await screen.findByText(fr.removeFromScreen.wallRemoved)
    vi.mocked(api.moderate).mockRejectedValueOnce(new ApiError(409, 'moderation.statusChanged'))

    press('z')

    expect(await screen.findByText(fr.errors['moderation.statusChanged'])).toBeVisible()
  })

  it('ignore a held key: a repeat of X or Z does nothing', async () => {
    const api = await ownerWall()

    press('x', { repeat: true })
    expect(api.moderate).not.toHaveBeenCalled()

    press('x')
    await screen.findByText(fr.removeFromScreen.wallRemoved)
    press('z', { repeat: true })
    expect(api.moderate).toHaveBeenCalledTimes(1)
  })

  it('do nothing while the owner’s panel is open: neither X nor Z', async () => {
    const api = await ownerWall()
    press('x')
    await screen.findByText(fr.removeFromScreen.wallRemoved)
    press('r')
    await screen.findByRole('dialog', { name: fr.wall.panel.panelLabel })

    press('x')
    press('z')

    expect(api.moderate).toHaveBeenCalledTimes(1)
  })

  it('do nothing with Z when nothing was removed here', async () => {
    const api = await ownerWall()
    press('z')
    expect(api.moderate).not.toHaveBeenCalled()
  })

  it('stop undoing after the window, and stop showing the notice after four seconds', async () => {
    const api = await ownerWall()
    vi.useFakeTimers({ shouldAdvanceTime: true })
    press('x')
    await screen.findByText(fr.removeFromScreen.wallRemoved)

    await act(async () => {
      vi.advanceTimersByTime(WALL_REMOVED_NOTICE_MS + 10)
    })
    expect(screen.queryByText(fr.removeFromScreen.wallRemoved)).toBeNull()

    await act(async () => {
      vi.advanceTimersByTime(WALL_UNDO_MS)
    })
    press('z')
    expect(api.moderate).toHaveBeenCalledTimes(1)
  })

  it('ignore a second X while the first is still in flight', async () => {
    const api = await ownerWall()
    const slow = deferred<void>()
    vi.mocked(api.moderate).mockReturnValueOnce(slow.promise)

    press('x')
    press('x')
    expect(api.moderate).toHaveBeenCalledTimes(1)
    await act(async () => slow.resolve())
  })

  it('ignore the keys with a modifier: they are the browser’s', async () => {
    const api = await ownerWall()
    press('x', { ctrlKey: true })
    press('x', { metaKey: true })
    press('z', { altKey: true })
    expect(api.moderate).not.toHaveBeenCalled()
  })

  it('are explained in the help, for the owner only', async () => {
    renderWall(() => {
      throw new ApiError(401, 'auth.required')
    })
    await screen.findByTestId('wall-slide')
    press('?')
    expect(await screen.findByRole('dialog')).not.toHaveTextContent(fr.removeFromScreen.wallKeys)
  })

  it('stay silent in a text field', async () => {
    const api = await ownerWall()
    const field = document.createElement('input')
    document.body.append(field)
    field.focus()
    act(() => {
      fireEvent.keyDown(field, { key: 'x' })
    })
    field.remove()
    expect(api.moderate).not.toHaveBeenCalled()
  })
})
