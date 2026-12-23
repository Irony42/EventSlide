import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { GuestListPanel } from './GuestListPanel'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { GuestDto, GuestListResponse } from '../../lib/api/dto'

/** The harness has no guest factory: `GET /api/events/:slug/guests` answers with these. */
const aGuest = (overrides: Partial<GuestDto> = {}): GuestDto => ({
  id: 'guest-1',
  displayName: 'Léa',
  joinedAt: '2026-06-20T20:15:00.000Z',
  lastSeenAt: '2026-06-20T21:04:11.031Z',
  photoCount: 4,
  revoked: false,
  ...overrides,
})

const renderPanel = (api: Api, canRevoke = true) =>
  renderWithProviders(<GuestListPanel slug="camille-et-sacha" canRevoke={canRevoke} />, {
    api,
    route: '/admin/events/camille-et-sacha',
  })

/**
 * The confirmation's own button, which carries the same label as the row's.
 *
 * `noUncheckedIndexedAccess`: an empty list here would be a broken test rather than a
 * component fault, so it fails loudly instead of clicking `undefined`.
 */
const lastRevokeButton = (): HTMLElement => {
  const buttons = screen.getAllByRole('button', { name: fr.admin.revokeGuest })
  const last = buttons[buttons.length - 1]
  if (last === undefined) throw new Error('no revoke button')
  return last
}

/** The action sits in the row's "…" menu: open it, then choose. */
const chooseRevoke = async (name = 'Léa') => {
  await userEvent.click(await screen.findByRole('button', { name: fr.admin.guestActions(name) }))
  await userEvent.click(screen.getByRole('button', { name: fr.admin.revokeGuest }))
}

/** A hundred and twenty guests, of whom the first ten sent something. */
const aCrowd = (): GuestListResponse => ({
  items: Array.from({ length: 120 }, (_, index) =>
    aGuest({
      id: `guest-${index}`,
      displayName: index === 111 ? 'Zoé Lévêque' : `Invité ${index}`,
      photoCount: index < 10 ? 3 : 0,
    }),
  ),
  activeCount: 0,
})

const renderCrowd = () => renderPanel(fakeApi({ listGuests: vi.fn(async () => aCrowd()) }))

describe('GuestListPanel: who sent something first (spec 54, 5.10)', () => {
  it('lists those who sent, and folds the others under their count', async () => {
    renderCrowd()

    const fold = await screen.findByRole('button', { name: fr.admin.guestsWithoutPhotos(110) })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByText('Invité 3')).toBeVisible()
    expect(screen.getByText('Invité 40')).not.toBeVisible()

    await userEvent.click(fold)

    expect(screen.getByText('Invité 40')).toBeVisible()
  })

  it('finds a guest inside the folded group, whatever the accents typed', async () => {
    renderCrowd()

    await userEvent.type(await screen.findByLabelText(fr.admin.searchGuest), 'zoe leve')

    expect(screen.getByText('Zoé Lévêque')).toBeVisible()
    expect(screen.queryByText('Invité 3')).toBeNull()
  })

  it('says so when no guest matches', async () => {
    renderCrowd()

    await userEvent.type(await screen.findByLabelText(fr.admin.searchGuest), 'personne')

    expect(screen.getByText(fr.admin.noGuestMatch)).toBeVisible()
  })

  it('offers no search over a handful of guests', async () => {
    renderPanel(fakeApi({ listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 0 })) }))

    await screen.findByText('Léa')

    expect(screen.queryByLabelText(fr.admin.searchGuest)).toBeNull()
  })

  it('keeps "Retirer l’accès" for a guest who sent nothing', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({ items: [aGuest({ photoCount: 0 })], activeCount: 0 })),
    })
    renderPanel(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.admin.guestsWithoutPhotos(1) }),
    )
    await chooseRevoke()

    expect(screen.getByText(fr.admin.revokeGuestTitle)).toBeVisible()
  })

  it('searches from nine guests on, not before', async () => {
    const many = (count: number) =>
      fakeApi({
        listGuests: vi.fn(async () => ({
          items: Array.from({ length: count }, (_, index) =>
            aGuest({ id: `guest-${index}`, displayName: `Invité ${index}` }),
          ),
          activeCount: 0,
        })),
      })
    const eight = renderPanel(many(8))
    await screen.findByText('Invité 7')
    expect(screen.queryByLabelText(fr.admin.searchGuest)).toBeNull()
    eight.unmount()

    renderPanel(many(9))
    expect(await screen.findByLabelText(fr.admin.searchGuest)).toBeVisible()
  })

  it('closes the menu on a press elsewhere', async () => {
    renderPanel(fakeApi({ listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 0 })) }))
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.guestActions('Léa') }))

    // A bare press: no focus moves, so only the outside-press listener can close it.
    fireEvent.pointerDown(document.body)

    expect(screen.queryByRole('button', { name: fr.admin.revokeGuest })).toBeNull()
  })

  it('closes the menu when the focus leaves it', async () => {
    renderPanel(fakeApi({ listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 0 })) }))
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.guestActions('Léa') }))

    await userEvent.tab()
    await userEvent.tab()

    expect(screen.queryByRole('button', { name: fr.admin.revokeGuest })).toBeNull()
  })

  it('closes the menu on Escape and gives the focus back to its button', async () => {
    renderPanel(fakeApi({ listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 0 })) }))
    const toggle = await screen.findByRole('button', { name: fr.admin.guestActions('Léa') })

    await userEvent.click(toggle)
    await userEvent.tab()
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('button', { name: fr.admin.revokeGuest })).toBeNull()
    expect(toggle).toHaveFocus()
  })
})

describe('GuestListPanel', () => {
  it('says it is working while the guests load', () => {
    const api = fakeApi({ listGuests: vi.fn(() => new Promise<GuestListResponse>(() => {})) })

    renderPanel(api)

    expect(screen.getByRole('status')).toHaveTextContent(fr.app.loading)
  })

  it('explains an empty list rather than showing nothing', async () => {
    renderPanel(fakeApi())

    expect(await screen.findByText(fr.admin.guestsEmpty)).toBeVisible()
    expect(screen.getByText(fr.admin.guestsEmptyHint)).toBeVisible()
  })

  it('names the failure and offers a retry', async () => {
    const listGuests = vi.fn(async () => ({ items: [aGuest()], activeCount: 1 }))
    listGuests.mockRejectedValueOnce(ApiError.network())
    const api = fakeApi({ listGuests })

    renderPanel(api)

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    // Inside a card whose title is a level 2, so the failure is a level 3 and not a second 2.
    expect(screen.getByRole('heading', { level: 3, name: fr.app.loadFailed })).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: fr.app.retry }))

    expect(await screen.findByText('Léa')).toBeVisible()
  })

  it('lists each guest with their photo count and their last activity', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({
        items: [aGuest(), aGuest({ id: 'guest-2', displayName: null, photoCount: 1 })],
        activeCount: 2,
      })),
    })

    renderPanel(api)

    expect(await screen.findByText('Léa')).toBeVisible()
    // Anonymity is a supported choice, not missing data.
    expect(screen.getByText(fr.moderation.byAnonymous)).toBeVisible()
    expect(screen.getByText(fr.admin.photos(4))).toBeVisible()
    expect(screen.getByText(fr.admin.photos(1))).toBeVisible()
    expect(screen.getAllByText(/Dernière activité/)).toHaveLength(2)
  })

  it('counts the whole list in the heading, not only who was seen in the last minutes', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({
        items: [aGuest(), aGuest({ id: 'guest-2' }), aGuest({ id: 'guest-3' })],
        activeCount: 2,
      })),
    })

    renderPanel(api, false)

    expect(await screen.findByText(fr.admin.guests(3))).toBeVisible()
    expect(screen.queryByText(fr.admin.guests(0))).toBeNull()
    // Over, nobody is "here now" however recent the last visit.
    expect(screen.queryByText(/ici en ce moment/)).toBeNull()
  })

  it('says nothing about "here now" when nobody is', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 0 })),
    })

    renderPanel(api)

    expect(await screen.findByText(fr.admin.guests(1))).toBeVisible()
  })

  it('adds who is here now while the evening is live', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({
        items: [aGuest(), aGuest({ id: 'guest-2' })],
        activeCount: 1,
      })),
    })

    renderPanel(api)

    expect(
      await screen.findByText(fr.admin.guests(2) + ', ' + fr.admin.guestsHereNow(1)),
    ).toBeVisible()
  })

  it('asks before removing a guest, and says what it does to their photos', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 1 })),
    })

    renderPanel(api)
    await chooseRevoke()

    expect(screen.getByText(fr.admin.revokeGuestTitle)).toBeVisible()
    expect(screen.getByText(fr.admin.revokeGuestHint)).toBeVisible()
    expect(api.revokeGuest).not.toHaveBeenCalled()

    // Two buttons carry the label now — the row and the dialog's confirm.
    await userEvent.click(lastRevokeButton())

    expect(api.revokeGuest).toHaveBeenCalledWith('camille-et-sacha', 'guest-1')
    expect(await screen.findByText(fr.admin.guestRevoked)).toBeVisible()
  })

  it('leaves the guest alone when the confirmation is cancelled', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 1 })),
    })

    renderPanel(api)
    await chooseRevoke()
    await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))

    expect(api.revokeGuest).not.toHaveBeenCalled()
    expect(screen.queryByText(fr.admin.revokeGuestTitle)).toBeNull()
  })

  it('marks a guest whose access is already gone instead of offering it again', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({
        items: [aGuest({ revoked: true })],
        activeCount: 0,
      })),
    })

    renderPanel(api)

    expect(await screen.findByText(fr.admin.guestRevokedBadge)).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.revokeGuest })).toBeNull()
  })

  it('offers nothing to revoke on an archived event', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 1 })),
    })

    renderPanel(api, false)

    expect(await screen.findByText('Léa')).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.guestActions('Léa') })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.revokeGuest })).toBeNull()
  })

  it('reports a refused revoke instead of leaving the row looking changed', async () => {
    const api = fakeApi({
      listGuests: vi.fn(async () => ({ items: [aGuest()], activeCount: 1 })),
      revokeGuest: vi.fn(() => Promise.reject(new ApiError(403, 'auth.forbidden'))),
    })

    renderPanel(api)
    await chooseRevoke()
    await userEvent.click(lastRevokeButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['auth.forbidden'])
  })

  it('says the date is unknown rather than printing an unreadable one', async () => {
    // The value crosses a trust boundary like any other server field. 1.0 rendered
    // `Invalid Date` in this column for every guest seeded by an older build.
    const api = fakeApi({
      listGuests: vi.fn(async () => ({
        items: [aGuest({ lastSeenAt: 'bientôt' })],
        activeCount: 1,
      })),
    })

    renderPanel(api)

    expect(await screen.findByText(fr.admin.lastSeen(fr.admin.dateUnknown))).toBeVisible()
  })
})
