import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { Link } from 'react-router-dom'
import userEvent from '@testing-library/user-event'
import { ModeratorsPanel } from './ModeratorsPanel'
import { ApiError } from '../../lib/http'
import { de } from '../../lib/i18n/de'
import { fr } from '../../lib/i18n/fr'
import { fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { ModeratorDto, ModeratorInvitationDto } from '../../lib/api/dto'

/** The harness has no membership factory: `GET /:slug/moderators` answers with these. */
const aModerator = (overrides: Partial<ModeratorDto> = {}): ModeratorDto => ({
  userId: 'user-1',
  email: 'camille@example.com',
  displayName: 'Camille',
  role: 'owner',
  grantedAt: '2026-06-01T10:00:00.000Z',
  ...overrides,
})

const A_SECOND_OWNER = aModerator({ userId: 'user-3', email: 'sacha@example.com' })
const A_MODERATOR = aModerator({
  userId: 'user-2',
  email: 'moderateur@example.com',
  displayName: null,
  role: 'moderator',
})

const renderPanel = (api: Api, canInvite = true) =>
  renderWithProviders(
    <ModeratorsPanel slug="camille-et-sacha" role="owner" canInvite={canInvite} />,
    {
      api,
      route: '/admin/events/camille-et-sacha',
    },
  )

const listOf = (...items: readonly ModeratorDto[]) => vi.fn(async () => ({ items }))

/** The invitation form, as a host fills it: an address, and nothing else. */
const fillInvitation = async (email: string): Promise<void> => {
  await userEvent.type(await screen.findByLabelText(fr.admin.moderatorEmail), email)
}

/**
 * The confirmation's own button, which carries the same label as the row's.
 *
 * `noUncheckedIndexedAccess`: an empty list here would be a broken test rather than a
 * component fault, so it fails loudly instead of clicking `undefined`.
 */
const lastRevokeButton = (): HTMLElement => {
  const buttons = screen.getAllByRole('button', { name: fr.admin.revokeModerator })
  const last = buttons[buttons.length - 1]
  if (last === undefined) throw new Error('no revoke button')
  return last
}

describe('ModeratorsPanel', () => {
  it('on an archived event, offers no new invitation and still takes an access away', async () => {
    const waiting: ModeratorInvitationDto = {
      id: 'inv-1',
      email: 'nouveau@example.com',
      role: 'moderator',
      delivery: 'mail',
      createdAt: '2026-06-20T10:00:00.000Z',
      expiresAt: '2026-07-01T10:00:00.000Z',
    }
    renderPanel(
      fakeApi({
        listModerators: listOf(aModerator(), A_MODERATOR),
        listModeratorInvitations: vi.fn(async () => ({ items: [waiting] })),
      }),
      false,
    )
    await screen.findByText(waiting.email)

    expect(screen.getByText(fr.admin.moderatorsArchived)).toBeVisible()
    expect(screen.getByLabelText(fr.admin.moderatorEmail)).toBeDisabled()
    expect(screen.getByLabelText(fr.admin.inviteRole)).toBeDisabled()
    expect(screen.getByRole('button', { name: fr.admin.inviteSubmit })).toBeDisabled()
    expect(screen.getByRole('button', { name: fr.admin.invitationResend })).toBeDisabled()
    // What the server still accepts stays: withdrawing an invitation, removing somebody.
    expect(screen.getByRole('button', { name: fr.admin.invitationCancel })).toBeEnabled()
    expect(screen.getByRole('button', { name: fr.admin.revokeModerator })).toBeEnabled()
    // And a member's role, which the server still changes.
    expect(screen.getByRole('button', { name: fr.admin.makeCohost })).toBeEnabled()
  })

  it('says it is working while the memberships load', () => {
    const api = fakeApi({
      listModerators: vi.fn(() => new Promise<{ items: readonly ModeratorDto[] }>(() => {})),
    })

    renderPanel(api)

    expect(screen.getByRole('status')).toHaveTextContent(fr.app.loading)
  })

  it('explains an empty list rather than showing nothing', async () => {
    renderPanel(fakeApi())

    expect(await screen.findByText(fr.admin.moderatorsEmpty)).toBeVisible()
  })

  it('names the failure and offers a retry', async () => {
    const listModerators = listOf(aModerator())
    listModerators.mockRejectedValueOnce(ApiError.network())
    const api = fakeApi({ listModerators })

    renderPanel(api)

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    // Inside a card whose title is a level 2, so the failure is a level 3 and not a second 2.
    expect(screen.getByRole('heading', { level: 3, name: fr.app.loadFailed })).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: fr.app.retry }))

    expect(await screen.findByText('camille@example.com')).toBeVisible()
  })

  it('lists each membership with its role', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator(), A_MODERATOR) })

    renderPanel(api)

    expect(await screen.findByText('camille@example.com')).toBeVisible()
    expect(screen.getByText('moderateur@example.com')).toBeVisible()
    expect(screen.getByText(fr.admin.roleOwner)).toBeVisible()
    // The role choice of the invitation form carries the same word, so the badge is read in its row.
    const row = screen.getByText('moderateur@example.com').closest('li')
    expect(row).toHaveTextContent(fr.admin.roleModerator)
  })

  it('never offers to revoke the last owner', async () => {
    // An event with no owner can never be settled again: its settings, its join code
    // and its purge all require one.
    const api = fakeApi({ listModerators: listOf(aModerator(), A_MODERATOR) })

    renderPanel(api)

    expect(await screen.findByText(fr.admin.lastOwnerHint)).toBeVisible()
    // Exactly one revoke button: the moderator's.
    expect(screen.getAllByRole('button', { name: fr.admin.revokeModerator })).toHaveLength(1)
  })

  it('offers to revoke an owner once there is a second one', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator(), A_SECOND_OWNER) })

    renderPanel(api)

    expect(await screen.findByText('sacha@example.com')).toBeVisible()
    expect(screen.queryByText(fr.admin.lastOwnerHint)).toBeNull()
    expect(screen.getAllByRole('button', { name: fr.admin.revokeModerator })).toHaveLength(2)
  })

  it('invites a moderator with an address and the page language, and nothing else, then clears the field', async () => {
    // No password and no name: the invitee chooses both when they accept. The server's
    // `moderatorInvitationBody` is `.strict()`, so a field the form still sent would be a 400.
    const api = fakeApi({ listModerators: listOf(aModerator()) })

    renderPanel(api)
    await fillInvitation('sacha@example.com')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

    expect(api.inviteModerator).toHaveBeenCalledWith('camille-et-sacha', {
      email: 'sacha@example.com',
      locale: 'fr',
      role: 'moderator',
    })
    expect(await screen.findByText(fr.admin.moderatorInviteSent('sacha@example.com'))).toBeVisible()
    expect(screen.getByLabelText(fr.admin.moderatorEmail)).toHaveValue('')
  })

  it('writes to the invitee in the language of the page it was sent from', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator()) })
    renderWithProviders(<ModeratorsPanel slug="camille-et-sacha" role="owner" canInvite />, {
      api,
      route: '/admin/events/camille-et-sacha',
      locale: 'de',
    })

    await userEvent.type(await screen.findByLabelText(de.admin.moderatorEmail), 'sacha@example.com')
    await userEvent.click(screen.getByRole('button', { name: de.admin.inviteSubmit }))

    expect(api.inviteModerator).toHaveBeenCalledWith('camille-et-sacha', {
      email: 'sacha@example.com',
      locale: 'de',
      role: 'moderator',
    })
  })

  it('has no password field: nobody reads a password out any more', async () => {
    renderPanel(fakeApi())

    await screen.findByLabelText(fr.admin.moderatorEmail)
    expect(screen.queryByLabelText(/mot de passe/i)).toBeNull()
  })

  it('shows no link when the invitation was mailed', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator()) })

    renderPanel(api)
    await fillInvitation('sacha@example.com')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

    await screen.findByText(fr.admin.moderatorInviteSent('sacha@example.com'))
    expect(screen.queryByLabelText(fr.admin.inviteLinkUrl)).toBeNull()
  })

  describe('on a box that could not mail it', () => {
    const LINK = 'https://photos.example.org/invite/AbC-123_xyz'
    const noMail = () =>
      fakeApi({
        listModerators: listOf(aModerator()),
        inviteModerator: vi.fn(async () => ({
          status: 'invited' as const,
          expiresAt: '2026-06-27T21:00:00.000Z',
          link: LINK,
        })),
      })

    it('hands the host the link to pass on, and says who it is for', async () => {
      renderPanel(noMail())
      await fillInvitation('sacha@example.com')
      await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

      expect(await screen.findByLabelText(fr.admin.inviteLinkUrl)).toHaveValue(LINK)
      expect(screen.getByText(fr.admin.inviteLinkCreated('sacha@example.com'))).toBeVisible()
      expect(screen.queryByText(fr.admin.moderatorInviteSent('sacha@example.com'))).toBeNull()
    })

    it('copies it', async () => {
      const writeText = vi.fn(async () => undefined)
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      renderPanel(noMail())
      await fillInvitation('sacha@example.com')
      await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

      await userEvent.click(await screen.findByRole('button', { name: fr.admin.inviteLinkCopy }))

      expect(writeText).toHaveBeenCalledWith(LINK)
      expect(await screen.findByText(fr.admin.inviteLinkCopied)).toBeVisible()
    })

    it('puts the focus on the link, selected, so it is read out and ready to copy', async () => {
      renderPanel(noMail())
      await fillInvitation('sacha@example.com')
      await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

      const field = await screen.findByLabelText(fr.admin.inviteLinkUrl)

      expect(field).toHaveFocus()
    })

    it('says so when it cannot copy, rather than doing nothing', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
      renderPanel(noMail())
      await fillInvitation('sacha@example.com')
      await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

      await userEvent.click(await screen.findByRole('button', { name: fr.admin.inviteLinkCopy }))

      expect(await screen.findByText(fr.admin.inviteLinkCopyFailed)).toBeVisible()
    })

    it('says so when the browser refuses the clipboard', async () => {
      const writeText = vi.fn(async () => {
        throw new Error('denied')
      })
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      renderPanel(noMail())
      await fillInvitation('sacha@example.com')
      await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

      await userEvent.click(await screen.findByRole('button', { name: fr.admin.inviteLinkCopy }))

      expect(await screen.findByText(fr.admin.inviteLinkCopyFailed)).toBeVisible()
    })

    describe('leaving the page while the link is shown (QUAL-05)', () => {
      const leave = (): boolean => {
        const event = new Event('beforeunload', { cancelable: true })
        window.dispatchEvent(event)
        return event.defaultPrevented
      }
      const invite = async () => {
        await fillInvitation('sacha@example.com')
        await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))
        await screen.findByLabelText(fr.admin.inviteLinkUrl)
      }

      it('has the browser ask before the tab is closed, as the share link does', async () => {
        renderPanel(noMail())
        expect(leave()).toBe(false)

        await invite()

        expect(leave()).toBe(true)
      })

      it('asks before a link of the app takes the host away, naming what is lost', async () => {
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
        renderWithProviders(
          <>
            <ModeratorsPanel slug="camille-et-sacha" role="owner" canInvite />
            <Link to="/admin">Vos évènements</Link>
          </>,
          { api: noMail(), route: '/', path: '/' },
        )
        await invite()

        await userEvent.click(screen.getByRole('link', { name: 'Vos évènements' }))

        expect(confirm).toHaveBeenCalledWith(fr.admin.shareLinkLeaveWarning)
        expect(screen.getByLabelText(fr.admin.inviteLinkUrl)).toHaveValue(LINK)
        confirm.mockRestore()
      })

      it('asks nothing once the link has been copied', async () => {
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: vi.fn(async () => undefined) },
          configurable: true,
        })
        renderPanel(noMail())
        await invite()

        await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteLinkCopy }))
        await screen.findByText(fr.admin.inviteLinkCopied)

        expect(leave()).toBe(false)
      })

      it('asks again for the next link, which has not been copied either', async () => {
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText: vi.fn(async () => undefined) },
          configurable: true,
        })
        renderPanel(noMail())
        await invite()
        await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteLinkCopy }))
        await screen.findByText(fr.admin.inviteLinkCopied)

        await userEvent.type(screen.getByLabelText(fr.admin.moderatorEmail), 'autre@example.com')
        await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))
        await screen.findByLabelText(fr.admin.inviteLinkUrl)

        expect(leave()).toBe(true)
      })

      it('asks nothing after the link was copied by hand', async () => {
        renderPanel(noMail())
        await invite()

        fireEvent.copy(screen.getByLabelText(fr.admin.inviteLinkUrl))

        expect(leave()).toBe(false)
      })
    })

    it('forgets the link when the next invitation is sent', async () => {
      const api = noMail()
      renderPanel(api)
      await fillInvitation('sacha@example.com')
      await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))
      await screen.findByLabelText(fr.admin.inviteLinkUrl)
      vi.mocked(api.inviteModerator).mockImplementationOnce(() => new Promise(() => {}))

      await fillInvitation('autre@example.com')
      await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

      expect(screen.queryByLabelText(fr.admin.inviteLinkUrl)).toBeNull()
    })
  })

  it('says why an invitation was refused, next to the field', async () => {
    const api = fakeApi({
      listModerators: listOf(aModerator()),
      inviteModerator: vi.fn(() => Promise.reject(new ApiError(409, 'membership.alreadyExists'))),
    })

    renderPanel(api)
    await fillInvitation('camille@example.com')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['membership.alreadyExists'],
    )
    // The entry stays, so the host can correct a typo rather than retype it.
    expect(screen.getByLabelText(fr.admin.moderatorEmail)).toHaveValue('camille@example.com')
  })

  it('asks before revoking, and says what the person keeps', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator(), A_MODERATOR) })

    renderPanel(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.revokeModerator }))

    expect(screen.getByText(fr.admin.revokeModeratorTitle)).toBeVisible()
    expect(screen.getByText(fr.admin.revokeModeratorHint)).toBeVisible()
    expect(api.revokeModerator).not.toHaveBeenCalled()

    await userEvent.click(lastRevokeButton())

    expect(api.revokeModerator).toHaveBeenCalledWith('camille-et-sacha', 'user-2')
    expect(await screen.findByText(fr.admin.moderatorRevoked)).toBeVisible()
  })

  it('leaves the membership in place when the confirmation is cancelled', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator(), A_MODERATOR) })

    renderPanel(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.revokeModerator }))
    await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))

    expect(api.revokeModerator).not.toHaveBeenCalled()
    expect(screen.queryByText(fr.admin.revokeModeratorTitle)).toBeNull()
    expect(screen.getByText('moderateur@example.com')).toBeVisible()
  })

  it('reports a refused revoke instead of leaving the panel looking changed', async () => {
    // The list is not refetched on a refusal, so the row the host tried to remove is
    // still there — and they have to be told, or they believe it is gone.
    const api = fakeApi({
      listModerators: listOf(aModerator(), A_MODERATOR),
      revokeModerator: vi.fn(() => Promise.reject(new ApiError(403, 'auth.forbidden'))),
    })

    renderPanel(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.revokeModerator }))
    await userEvent.click(lastRevokeButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['auth.forbidden'])
    expect(screen.getByText('moderateur@example.com')).toBeVisible()
  })
})

describe('ModeratorsPanel, pending invitations', () => {
  const aPending = (overrides: Partial<ModeratorInvitationDto> = {}): ModeratorInvitationDto => ({
    id: 'inv-1',
    email: 'lea@example.com',
    delivery: 'link',
    role: 'moderator',
    createdAt: '2026-06-20T10:00:00.000Z',
    expiresAt: '2026-06-27T10:00:00.000Z',
    ...overrides,
  })
  const pendingOf = (...items: readonly ModeratorInvitationDto[]) => vi.fn(async () => ({ items }))

  it('lists an invitation that was made earlier, so a reload does not lose it', async () => {
    const api = fakeApi({
      listModerators: listOf(aModerator()),
      listModeratorInvitations: pendingOf(aPending()),
    })

    renderPanel(api)

    expect(await screen.findByText(fr.admin.pendingInvitations)).toBeVisible()
    expect(screen.getByText('lea@example.com')).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.invitationNewLink })).toBeVisible()
    expect(screen.getByRole('button', { name: fr.admin.invitationCancel })).toBeVisible()
  })

  it('shows nothing when no invitation is waiting', async () => {
    renderPanel(fakeApi({ listModerators: listOf(aModerator()) }))

    await screen.findByText(aModerator().email)

    expect(screen.queryByText(fr.admin.pendingInvitations)).toBeNull()
  })

  it('offers Renvoyer, not a new link, for an invitation that was mailed', async () => {
    const api = fakeApi({
      listModerators: listOf(aModerator()),
      listModeratorInvitations: pendingOf(aPending({ delivery: 'mail' })),
    })

    renderPanel(api)

    expect(await screen.findByRole('button', { name: fr.admin.invitationResend })).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.admin.invitationNewLink })).toBeNull()
  })

  it('cancels one invitation and reads the list again', async () => {
    const listModeratorInvitations = vi
      .fn()
      .mockResolvedValueOnce({ items: [aPending()] })
      .mockResolvedValue({ items: [] })
    const api = fakeApi({ listModerators: listOf(aModerator()), listModeratorInvitations })

    renderPanel(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.invitationCancel }))

    expect(api.revokeModeratorInvitation).toHaveBeenCalledWith('camille-et-sacha', 'inv-1')
    expect(await screen.findByText(fr.admin.invitationCancelled)).toBeVisible()
    expect(screen.queryByText(fr.admin.pendingInvitations)).toBeNull()
  })

  it('asks for a new link for the same address, and shows it once', async () => {
    const api = fakeApi({
      listModerators: listOf(aModerator()),
      listModeratorInvitations: pendingOf(aPending()),
      inviteModerator: vi.fn(async () => ({
        status: 'invited' as const,
        expiresAt: '2026-06-28T10:00:00.000Z',
        link: 'https://photos.example.test/invite/new',
      })),
    })

    renderPanel(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.invitationNewLink }))

    expect(api.inviteModerator).toHaveBeenCalledWith('camille-et-sacha', {
      email: 'lea@example.com',
      locale: 'fr',
      role: 'moderator',
    })
    expect(await screen.findByDisplayValue('https://photos.example.test/invite/new')).toBeVisible()
  })
})

const A_COHOST = aModerator({
  userId: 'user-4',
  email: 'coorga@example.com',
  displayName: 'Noa',
  role: 'cohost',
})

describe('ModeratorsPanel, the co-organiser role', () => {
  const renderAs = (role: 'owner' | 'cohost', api: Api) =>
    renderWithProviders(<ModeratorsPanel slug="camille-et-sacha" role={role} canInvite />, {
      api,
      route: '/admin/events/camille-et-sacha',
    })

  it('labels a co-host with its own word', async () => {
    renderAs('owner', fakeApi({ listModerators: listOf(aModerator(), A_COHOST) }))

    expect(await screen.findByText(fr.admin.roleCohost)).toBeVisible()
  })

  it('lets the owner choose the role of an invitation, and sends it', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator()) })

    renderAs('owner', api)
    await fillInvitation('max@example.com')
    await userEvent.selectOptions(screen.getByLabelText(fr.admin.inviteRole), 'cohost')
    await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))

    expect(api.inviteModerator).toHaveBeenCalledWith('camille-et-sacha', {
      email: 'max@example.com',
      locale: 'fr',
      role: 'cohost',
    })
  })

  it('words the e-mail label and help after the chosen role', async () => {
    renderAs('owner', fakeApi({ listModerators: listOf(aModerator()) }))

    expect(await screen.findByLabelText(fr.admin.moderatorEmail)).toBeVisible()
    expect(screen.getByText(fr.admin.moderatorEmailHint)).toBeVisible()

    await userEvent.selectOptions(screen.getByLabelText(fr.admin.inviteRole), 'cohost')

    expect(screen.getByLabelText(fr.admin.moderatorEmailCohost)).toBeVisible()
    expect(screen.getByText(fr.admin.moderatorEmailCohostHint)).toBeVisible()
    expect(screen.queryByLabelText(fr.admin.moderatorEmail)).toBeNull()
    expect(screen.queryByText(fr.admin.moderatorEmailHint)).toBeNull()
  })

  it('offers a co-host no role choice and invites a moderator', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator(), A_COHOST) })

    renderAs('cohost', api)
    await fillInvitation('max@example.com')

    expect(screen.queryByLabelText(fr.admin.inviteRole)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: fr.admin.inviteSubmit }))
    expect(api.inviteModerator).toHaveBeenCalledWith('camille-et-sacha', {
      email: 'max@example.com',
      locale: 'fr',
      role: 'moderator',
    })
  })

  it('asks before making a moderator a co-host, then sends the new role', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator(), A_MODERATOR) })

    renderAs('owner', api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.makeCohost }))

    expect(screen.getByText(fr.admin.makeCohostTitle('moderateur@example.com'))).toBeVisible()
    expect(api.changeMemberRole).not.toHaveBeenCalled()
    const confirm = screen.getAllByRole('button', { name: fr.admin.makeCohost }).at(-1)
    await userEvent.click(confirm as HTMLElement)

    expect(api.changeMemberRole).toHaveBeenCalledWith('camille-et-sacha', 'user-2', 'cohost')
    expect(await screen.findByText(fr.admin.memberRoleChanged)).toBeVisible()
  })

  it('offers the way back from co-host to moderator', async () => {
    const api = fakeApi({ listModerators: listOf(aModerator(), A_COHOST) })

    renderAs('owner', api)
    await userEvent.click(await screen.findByRole('button', { name: fr.admin.makeModerator }))
    const confirm = screen.getAllByRole('button', { name: fr.admin.makeModerator }).at(-1)
    await userEvent.click(confirm as HTMLElement)

    expect(api.changeMemberRole).toHaveBeenCalledWith('camille-et-sacha', 'user-4', 'moderator')
  })

  it('shows a co-host no role move, and a remove button for moderators only', async () => {
    renderAs('cohost', fakeApi({ listModerators: listOf(aModerator(), A_COHOST, A_MODERATOR) }))

    await screen.findByText('moderateur@example.com')

    expect(screen.queryByRole('button', { name: fr.admin.makeCohost })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.admin.makeModerator })).toBeNull()
    expect(screen.getAllByRole('button', { name: fr.admin.revokeModerator })).toHaveLength(1)
  })

  it('leaves a co-host the invitations of moderators and not those of co-hosts', async () => {
    const api = fakeApi({
      listModerators: listOf(aModerator()),
      listModeratorInvitations: vi.fn(async () => ({
        items: [
          {
            id: 'inv-1',
            email: 'lea@example.com',
            delivery: 'link' as const,
            role: 'moderator' as const,
            createdAt: '2026-06-20T10:00:00.000Z',
            expiresAt: '2026-06-27T10:00:00.000Z',
          },
          {
            id: 'inv-2',
            email: 'max@example.com',
            delivery: 'link' as const,
            role: 'cohost' as const,
            createdAt: '2026-06-20T10:00:00.000Z',
            expiresAt: '2026-06-27T10:00:00.000Z',
          },
        ],
      })),
    })

    renderAs('cohost', api)
    await screen.findByText('max@example.com')

    expect(screen.getAllByRole('button', { name: fr.admin.invitationCancel })).toHaveLength(1)
  })
})
