import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import { GuestMailStopPage } from './GuestMailStopPage'

/**
 * "Ne plus recevoir d'e-mails" (spec 45): opening the link erases nothing (a mail scanner opens it), the button does,
 * and the stop token travels in the fragment, which is removed from the address bar.
 */

const INVITE = '7QX0M4TZ2KD9WB3H'
const STOP = 'Z9Y8X7W6V5U4T3S2'
const t = fr.guestMailStop

const render = (api: Partial<Api> = {}, hash = `#s=${STOP}`, invite = INVITE) => {
  window.history.replaceState(null, '', `/i/${invite}/stop${hash}`)
  return renderWithProviders(<GuestMailStopPage />, {
    api: fakeApi(api),
    route: `/i/${invite}/stop${hash}`,
    path: '/i/:token/stop',
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
})

describe('the stop page', () => {
  it('asks first: opening the page sends nothing, and the fragment leaves the address bar', async () => {
    const guestMailStop = vi.fn(async () => undefined)
    render({ guestMailStop }, `#s=${STOP}A`)

    expect(await screen.findByRole('button', { name: t.button })).toBeInTheDocument()
    expect(guestMailStop).not.toHaveBeenCalled()
    expect(window.location.hash).toBe('')
  })

  it('posts the stop token when the button is pressed, and says it is done', async () => {
    const user = userEvent.setup()
    const guestMailStop = vi.fn(async () => undefined)
    render({ guestMailStop }, `#s=${STOP}B`)

    await user.click(await screen.findByRole('button', { name: t.button }))

    expect(await screen.findByText(t.done)).toBeInTheDocument()
    expect(guestMailStop).toHaveBeenCalledWith(`${STOP}B`)
    expect(screen.queryByRole('button', { name: t.button })).toBeNull()
  })

  it('says it could not be done, and lets the guest press again', async () => {
    const user = userEvent.setup()
    const guestMailStop = vi
      .fn<Api['guestMailStop']>()
      .mockRejectedValueOnce(new ApiError(500, 'internal.error', {}))
      .mockResolvedValueOnce(undefined)
    render({ guestMailStop }, `#s=${STOP}C`)

    await user.click(await screen.findByRole('button', { name: t.button }))
    expect(await screen.findByRole('alert')).toHaveTextContent(t.failed)

    await user.click(screen.getByRole('button', { name: t.button }))
    await waitFor(() => expect(screen.getByText(t.done)).toBeInTheDocument())
  })

  it('says the link is incomplete when it carries no token, and offers no button', async () => {
    // Another invitation: the page remembers the token it took for the one it was opened for.
    render({}, '', 'NOTOKEN0NOTOKEN0')

    expect(await screen.findByRole('alert')).toHaveTextContent(t.missing)
    expect(screen.queryByRole('button', { name: t.button })).toBeNull()
  })
})
