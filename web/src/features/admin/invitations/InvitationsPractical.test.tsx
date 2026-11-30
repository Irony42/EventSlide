import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { GuestInviteDto } from '../../../lib/api/dto'
import {
  aGuestInviteHost,
  aRsvpSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { InvitationsPage } from './InvitationsPage'

/**
 * The host's side of spec 33 on the Invitations page: the practical blocks, saved with the rest of
 * the text, and the switch that keeps the address for those who answer "Je viens".
 */

const text = fr.guestInvite.host

const answering = (invite: GuestInviteDto, extra: Partial<Api> = {}): Api =>
  fakeApi({ guestInvite: vi.fn(async () => ({ guestInvite: invite })), ...extra })

const render = (api: Api) =>
  renderWithProviders(<InvitationsPage />, {
    api,
    route: '/admin/events/camille-et-sacha/invitations',
    path: '/admin/events/:slug/invitations',
    locale: 'fr',
  })

beforeEach(() => {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
    timeZone: 'Europe/Paris',
  } as Intl.ResolvedDateTimeFormatOptions)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the practical blocks (spec 33)', () => {
  it('adds a block, saves it once it has a text, and never sends an empty one', async () => {
    const save = vi.fn(async () => ({ guestInvite: aGuestInviteHost() }))
    render(answering(aGuestInviteHost(), { saveGuestInvite: save }))
    await userEvent.click(await screen.findByText(text.practicalTitle))

    await userEvent.click(screen.getByRole('button', { name: text.practicalKinds.gifts }))
    const block = screen.getByRole('group', { name: text.practicalKinds.gifts })
    await userEvent.type(
      within(block).getByLabelText(new RegExp(`^${text.practicalTextLabel}`)),
      'Une cagnotte',
    )
    await userEvent.type(
      within(block).getByLabelText(new RegExp(`^${text.practicalUrlLabel}`)),
      'https://www.leetchi.com/c/lea',
    )

    await waitFor(() =>
      expect(save).toHaveBeenLastCalledWith(
        'camille-et-sacha',
        expect.objectContaining({
          practicalInfo: [
            {
              kind: 'gifts',
              title: null,
              text: 'Une cagnotte',
              url: 'https://www.leetchi.com/c/lea',
            },
          ],
        }),
      ),
    )
    for (const call of save.mock.calls as unknown as [string, { practicalInfo?: unknown[] }][]) {
      expect(call[1].practicalInfo?.every((item) => (item as { text: string }).text !== '')).toBe(
        true,
      )
    }
  })

  it('offers a kind no more once it is used, and "Autre" again', async () => {
    render(
      answering(
        aGuestInviteHost({
          practicalInfo: [{ kind: 'dress', title: null, text: 'Chic', url: null }],
        }),
      ),
    )
    await userEvent.click(await screen.findByText(text.practicalTitle))

    expect(screen.queryByRole('button', { name: text.practicalKinds.dress })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: text.practicalKinds.other }))
    expect(screen.getByRole('button', { name: text.practicalKinds.other })).toBeVisible()
  })

  it('moves a block and sends the new order', async () => {
    const save = vi.fn(async () => ({ guestInvite: aGuestInviteHost() }))
    render(
      answering(
        aGuestInviteHost({
          practicalInfo: [
            { kind: 'dress', title: null, text: 'Chic', url: null },
            { kind: 'stay', title: null, text: 'Hôtel', url: null },
          ],
        }),
        { saveGuestInvite: save },
      ),
    )
    await userEvent.click(await screen.findByText(text.practicalTitle))

    await userEvent.click(
      screen.getByRole('button', { name: text.practicalUp(text.practicalKinds.stay) }),
    )

    await waitFor(() =>
      expect(save).toHaveBeenLastCalledWith(
        'camille-et-sacha',
        expect.objectContaining({
          practicalInfo: [
            { kind: 'stay', title: null, text: 'Hôtel', url: null },
            { kind: 'dress', title: null, text: 'Chic', url: null },
          ],
        }),
      ),
    )
  })

  it('opens the group and says what the server refused', async () => {
    const { ApiError } = await import('../../../lib/http')
    const save = vi.fn(async () => {
      throw new ApiError(400, 'guestInvite.practicalUrlInvalid', { max: 300 })
    })
    render(
      answering(
        aGuestInviteHost({
          practicalInfo: [{ kind: 'gifts', title: null, text: 'Cagnotte', url: null }],
        }),
        { saveGuestInvite: save },
      ),
    )
    await userEvent.click(await screen.findByText(text.practicalTitle))
    const block = screen.getByRole('group', { name: text.practicalKinds.gifts })
    await userEvent.type(
      within(block).getByLabelText(new RegExp(`^${text.practicalUrlLabel}`)),
      'https://x.fr',
    )

    expect(
      await screen.findByText(
        (fr.errors['guestInvite.practicalUrlInvalid'] as string).replaceAll(
          String.fromCodePoint(0x00a0),
          ' ',
        ),
      ),
    ).toBeVisible()
  })
})

describe('the address kept for those who come (spec 33)', () => {
  it('cannot be switched on while the guests’ replies are off, and says why', async () => {
    render(
      answering(aGuestInviteHost(), {
        rsvpForm: vi.fn(async () => ({ rsvpForm: aRsvpSettings() })),
      }),
    )
    await userEvent.click(await screen.findByText(text.moreTitle))

    const box = await screen.findByRole('checkbox', {
      name: new RegExp(text.addressAfterReplyLabel.slice(0, 30)),
    })
    await waitFor(() => expect(box).toBeDisabled())
    expect(screen.getByText(text.addressAfterReplyNeedsReplies)).toBeVisible()
  })

  it('is switched on with replies on, and saved', async () => {
    const save = vi.fn(async () => ({ guestInvite: aGuestInviteHost() }))
    render(
      answering(aGuestInviteHost(), {
        saveGuestInvite: save,
        rsvpForm: vi.fn(async () => ({
          rsvpForm: aRsvpSettings({ enabled: true, state: 'open' }),
        })),
      }),
    )
    await userEvent.click(await screen.findByText(text.moreTitle))
    const box = await screen.findByRole('checkbox', {
      name: new RegExp(text.addressAfterReplyLabel.slice(0, 30)),
    })
    await waitFor(() => expect(box).toBeEnabled())

    await userEvent.click(box)

    await waitFor(() =>
      expect(save).toHaveBeenLastCalledWith(
        'camille-et-sacha',
        expect.objectContaining({ addressAfterReply: true }),
      ),
    )
  })
})

describe('two untitled "Autre" blocks', () => {
  it('are told apart by a number in their legend and their buttons', async () => {
    render(
      answering(
        aGuestInviteHost({
          practicalInfo: [
            { kind: 'other', title: 'Photos', text: 'a', url: null },
            { kind: 'dress', title: null, text: 'b', url: null },
          ],
        }),
      ),
    )
    await userEvent.click(await screen.findByText(text.practicalTitle))
    await userEvent.click(screen.getByRole('button', { name: text.practicalKinds.other }))
    await userEvent.click(screen.getByRole('button', { name: text.practicalKinds.other }))

    expect(screen.getByRole('group', { name: 'Photos' })).toBeVisible()
    expect(screen.getByRole('group', { name: `${text.practicalKinds.other} 2` })).toBeVisible()
    expect(
      screen.getByRole('button', { name: text.practicalRemove(`${text.practicalKinds.other} 3`) }),
    ).toBeVisible()
  })
})
