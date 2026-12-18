import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../lib/i18n/fr'
import { ApiError } from '../../lib/http'
import type { Api } from '../../lib/api/client'
import type { SiteClientDto, SiteClientStatsDto, SiteEventStatsDto } from '../../lib/api/dto'
import {
  aSiteClient,
  aSiteEvent,
  aLinkInvitation,
  aSiteInvitation,
  CLIENT_ID,
  EVENT_ID,
  noCeilings,
  OTHER_CLIENT_ID,
} from '../../testing/siteFixtures'
import {
  consoleApi,
  callsOutsideTheConsole,
  openConsole,
  stepUpRequired,
} from '../../testing/siteConsole'

/**
 * One client's page: what it is using, the acts on the client itself, its ceilings and the reason
 * for changing them, an invitation into its account, and its events as shapes and sizes.
 *
 * Ring 5, through the route table. The writes of this page are the console's whole purpose, so each
 * one is held at its three edges: it is sent with exactly what the operator chose, it is refused
 * with the server's own sentence, and it asks for a confirmation when the server says it must.
 */

const SUSPENDED_AT = '2026-06-21T10:00:00.000Z'

const withClient = (client: SiteClientDto = aSiteClient(), extra: Partial<Api> = {}) =>
  consoleApi({
    siteClients: vi.fn(async () => ({ items: [client], next: null })),
    siteClientEvents: vi.fn(async () => ({ items: [aSiteEvent()], next: null })),
    ...extra,
  })

const open = (api: Api) => openConsole(`/admin/site/clients/${CLIENT_ID}`, api)

const heading = () => screen.findByRole('heading', { level: 1, name: 'Atelier Alpha' })

const dialog = (name: string) => screen.findByRole('dialog', { name })

/** Confirms the person in the prompt the server asked for. */
const confirmYourself = async () => {
  const prompt = await dialog(fr.site.stepUpTitle)
  await userEvent.type(within(prompt).getByLabelText(fr.auth.password), 'le mot de passe')
  await userEvent.type(within(prompt).getByLabelText(fr.auth.secondFactorCode), '123456')
  await userEvent.click(within(prompt).getByRole('button', { name: fr.auth.stepUpSubmit }))
}

describe('a client’s page: reading it', () => {
  it('waits, saying so, while the client is on its way', async () => {
    const api = consoleApi({ siteClients: vi.fn(() => new Promise<never>(() => {})) })

    open(api)

    await screen.findByRole('link', { name: fr.site.allClients })
    expect(screen.getByRole('status')).toHaveTextContent(fr.app.loading)
  })

  it('says it could not read the client, with a retry that reads it again', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockRejectedValueOnce(new ApiError(500, 'server.unexpected'))
      .mockResolvedValue({ items: [aSiteClient()], next: null })

    open(
      consoleApi({ siteClients, siteClientEvents: vi.fn(async () => ({ items: [], next: null })) }),
    )

    const failure = await screen.findByRole('alert')
    await userEvent.click(within(failure).getByRole('button', { name: fr.app.retry }))

    expect(await heading()).toBeVisible()
  })

  it('says the client does not exist, in the server’s words, for an id nobody holds', async () => {
    open(consoleApi({ siteClients: vi.fn(async () => ({ items: [], next: null })) }))

    expect(await screen.findByRole('heading', { name: fr.errors['client.notFound'] })).toBeVisible()
    expect(screen.getAllByRole('link', { name: fr.site.allClients }).length).toBeGreaterThan(0)
  })

  it('finds a client that is not on the first page of the listing, by following the cursor', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({
        items: [aSiteClient({ id: OTHER_CLIENT_ID })],
        next: OTHER_CLIENT_ID,
      })
      .mockResolvedValue({ items: [aSiteClient()], next: null })

    open(
      consoleApi({
        siteClients,
        siteClientEvents: vi.fn(async () => ({ items: [], next: null })),
      }),
    )

    expect(await heading()).toBeVisible()
    expect(siteClients).toHaveBeenLastCalledWith(
      { after: OTHER_CLIENT_ID, limit: 200 },
      expect.anything(),
    )
  })

  it('shows what the client holds and how much of each ceiling it uses', async () => {
    open(withClient())
    await heading()

    expect(screen.getAllByText(fr.site.eventsCell(1, 1)).length).toBeGreaterThan(0)
    expect(screen.getByText(fr.site.memberCount(2))).toBeVisible()
    expect(screen.getByText(fr.site.storageOf('1 Mo', '5 Go'))).toBeVisible()
    expect(screen.getByRole('progressbar', { name: fr.site.storageColumn })).toBeVisible()
    expect(screen.getByRole('progressbar', { name: fr.site.eventsColumn })).toBeVisible()
  })

  it('says a client has no storage ceiling rather than drawing a meter against nothing', async () => {
    open(withClient(aSiteClient({ ceilings: noCeilings() })))
    await heading()

    expect(screen.getByText(`1 Mo · ${fr.site.noCeiling}`)).toBeVisible()
    expect(screen.queryByRole('progressbar')).toBeNull()
  })

  it('says since when a client is suspended, and when its albums will be purged', async () => {
    open(
      withClient(
        aSiteClient({ suspendedAt: SUSPENDED_AT, purgeAfter: '2026-07-21T10:00:00.000Z' }),
      ),
    )
    await heading()

    expect(screen.getByText(fr.site.statusOffboarding, { selector: 'span' })).toBeVisible()
    expect(screen.getByText(/Suspendu depuis le/)).toBeVisible()
    expect(screen.getByText(/Les albums seront purgés au plus tard le/)).toBeVisible()
  })

  it('points at this client’s slice of the log', async () => {
    open(withClient())

    const link = await screen.findByRole('link', { name: fr.site.auditLink })

    expect(link).toHaveAttribute('href', `/admin/site/audit?clientId=${CLIENT_ID}`)
  })

  it('points at the accounts listing, which names the clients each account belongs to (H17)', async () => {
    open(withClient())

    expect(await screen.findByRole('link', { name: fr.site.accountsLink })).toHaveAttribute(
      'href',
      '/admin/site/accounts',
    )
  })

  it('draws no photograph and asks for nothing outside the operator’s namespace', async () => {
    const api = withClient()

    const { container } = open(api)
    await heading()
    await screen.findByRole('table', { name: fr.site.eventsTableLabel })

    expect(container.querySelectorAll('img, video, picture, canvas, audio')).toHaveLength(0)
    expect(callsOutsideTheConsole(api)).toEqual([])
  })
})

describe('a client’s page: its events', () => {
  it('shows each event as a shape and a size, told apart by the start of its id and by nothing a person wrote', async () => {
    const planted = {
      ...aSiteEvent(),
      name: 'PLANTED-NAME',
      slug: 'PLANTED-SLUG',
      joinCode: 'PLANTED-CODE',
      caption: 'PLANTED-CAPTION',
    }
    open(
      withClient(aSiteClient(), {
        siteClientEvents: vi.fn(async () => ({ items: [planted], next: null })),
      }),
    )

    const table = await screen.findByRole('table', { name: fr.site.eventsTableLabel })
    const row = within(within(table).getByRole('row', { name: new RegExp(EVENT_ID.slice(0, 8)) }))

    expect(row.getByText(fr.site.eventStatuses.live)).toBeVisible()
    expect(row.getByText(fr.site.photoCount(42))).toBeVisible()
    expect(row.getByText(fr.site.storageOf('500 Mo', '2 Go'))).toBeVisible()
    expect(document.body).not.toHaveTextContent(/PLANTED/)
  })

  it('says the client has no event rather than drawing an empty table', async () => {
    open(
      withClient(aSiteClient(), {
        siteClientEvents: vi.fn(async () => ({ items: [], next: null })),
      }),
    )

    expect(await screen.findByText(fr.site.eventsEmpty)).toBeVisible()
    expect(screen.queryByRole('table', { name: fr.site.eventsTableLabel })).toBeNull()
  })

  it('says it could not read the events, and keeps the rest of the page', async () => {
    const siteClientEvents = vi
      .fn<Api['siteClientEvents']>()
      .mockRejectedValueOnce(new ApiError(404, 'client.notFound'))
      .mockResolvedValue({ items: [aSiteEvent()], next: null })
    open(withClient(aSiteClient(), { siteClientEvents }))

    expect(await screen.findByText(fr.app.loadFailed)).toBeVisible()
    expect(await heading()).toBeVisible()

    const alert = screen.getByText(fr.app.loadFailed).closest('[role="alert"]') as HTMLElement
    await userEvent.click(within(alert).getByRole('button', { name: fr.app.retry }))

    expect(await screen.findByRole('table', { name: fr.site.eventsTableLabel })).toBeVisible()
  })

  it('reads the next page of events with the cursor the server gave', async () => {
    const siteClientEvents = vi
      .fn<Api['siteClientEvents']>()
      .mockResolvedValueOnce({ items: [aSiteEvent()], next: EVENT_ID })
      .mockResolvedValueOnce({
        items: [aSiteEvent({ id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', status: 'archived' })],
        next: null,
      })
    open(withClient(aSiteClient(), { siteClientEvents }))

    await userEvent.click(await screen.findByRole('button', { name: fr.site.more }))

    expect(await screen.findByText(fr.site.eventStatuses.archived)).toBeVisible()
    expect(siteClientEvents).toHaveBeenLastCalledWith(CLIENT_ID, { after: EVENT_ID }, undefined)
  })
})

describe('a client’s page: freezing it', () => {
  const press = async (name: string) => {
    await userEvent.click(await screen.findByRole('button', { name }))
    return dialog(name === fr.site.suspend ? fr.site.suspendTitle : fr.site.resumeTitle)
  }

  it('says what a suspension does, and does not, before it is confirmed', async () => {
    open(withClient())
    await heading()

    const confirm = await press(fr.site.suspend)

    expect(confirm).toHaveAccessibleDescription(fr.site.suspendBody)
  })

  it('suspends the client on a confirmation, says so, and reads it again', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: null })
      .mockResolvedValue({ items: [aSiteClient({ suspendedAt: SUSPENDED_AT })], next: null })
    const api = withClient(aSiteClient(), { siteClients })
    open(api)
    await heading()

    const confirm = await press(fr.site.suspend)
    await userEvent.click(within(confirm).getByRole('button', { name: fr.site.suspend }))

    await waitFor(() => expect(api.siteSuspendClient).toHaveBeenCalledWith(CLIENT_ID, {}))
    expect(await screen.findByText(fr.site.suspended)).toBeVisible()
    expect(await screen.findByRole('button', { name: fr.site.resume })).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.site.suspend })).toBeNull()
  })

  it('asks whether to tell the client, ticked, and sends the choice and the reason with the suspension', async () => {
    const api = withClient()
    open(api)
    await heading()

    const confirm = await press(fr.site.suspend)
    expect(within(confirm).getByRole('checkbox', { name: fr.site.hostNotice.notify })).toBeChecked()
    await userEvent.type(within(confirm).getByLabelText(fr.site.hostNotice.reason), 'Impayé.')
    await userEvent.click(within(confirm).getByRole('button', { name: fr.site.suspend }))

    await waitFor(() =>
      expect(api.siteSuspendClient).toHaveBeenCalledWith(CLIENT_ID, { hostReason: 'Impayé.' }),
    )
  })

  it('sends "do not tell" when unticked, and starts the next confirmation ticked and empty again', async () => {
    const api = withClient()
    open(api)
    await heading()

    const confirm = await press(fr.site.suspend)
    await userEvent.click(
      within(confirm).getByRole('checkbox', { name: fr.site.hostNotice.notify }),
    )
    await userEvent.click(within(confirm).getByRole('button', { name: fr.app.cancel }))
    const again = await press(fr.site.suspend)

    expect(within(again).getByRole('checkbox', { name: fr.site.hostNotice.notify })).toBeChecked()
    await userEvent.click(within(again).getByRole('checkbox', { name: fr.site.hostNotice.notify }))
    await userEvent.click(within(again).getByRole('button', { name: fr.site.suspend }))
    await waitFor(() =>
      expect(api.siteSuspendClient).toHaveBeenCalledWith(CLIENT_ID, { notifyHost: false }),
    )
  })

  it('forgets the host reason once the act went through: the next confirmation starts empty', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: null })
      .mockResolvedValue({ items: [aSiteClient({ suspendedAt: SUSPENDED_AT })], next: null })
    open(withClient(aSiteClient(), { siteClients }))
    await heading()

    const first = await press(fr.site.suspend)
    await userEvent.type(within(first).getByLabelText(fr.site.hostNotice.reason), 'Impayé.')
    await userEvent.click(within(first).getByRole('button', { name: fr.site.suspend }))
    const next = await press(fr.site.resume)

    expect(within(next).getByLabelText(fr.site.hostNotice.reason)).toHaveValue('')
  })

  it('keeps the host reason that was typed when the server refuses the act', async () => {
    const siteSuspendClient = vi
      .fn<Api['siteSuspendClient']>()
      .mockRejectedValueOnce(new ApiError(409, 'client.notFound'))
      .mockResolvedValue(undefined)
    const api = withClient(aSiteClient(), { siteSuspendClient })
    open(api)
    await heading()

    const first = await press(fr.site.suspend)
    await userEvent.type(within(first).getByLabelText(fr.site.hostNotice.reason), 'Impayé.')
    await userEvent.click(within(first).getByRole('button', { name: fr.site.suspend }))
    await waitFor(() => expect(siteSuspendClient).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    const again = await press(fr.site.suspend)

    expect(within(again).getByLabelText(fr.site.hostNotice.reason)).toHaveValue('Impayé.')
  })

  it('sends nothing when the confirmation is declined', async () => {
    const api = withClient()
    open(api)
    await heading()

    const confirm = await press(fr.site.suspend)
    await userEvent.click(within(confirm).getByRole('button', { name: fr.app.cancel }))

    expect(api.siteSuspendClient).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('asks the operator to confirm themselves when the server says so, and suspends on that confirmation', async () => {
    const siteSuspendClient = vi
      .fn<Api['siteSuspendClient']>()
      .mockRejectedValueOnce(stepUpRequired())
      .mockResolvedValue(undefined)
    const api = withClient(aSiteClient(), { siteSuspendClient })
    open(api)
    await heading()

    const confirm = await press(fr.site.suspend)
    await userEvent.click(within(confirm).getByRole('button', { name: fr.site.suspend }))
    await confirmYourself()

    expect(await screen.findByText(fr.site.suspended)).toBeVisible()
    expect(api.stepUp).toHaveBeenCalledWith('le mot de passe', { code: '123456' })
    expect(siteSuspendClient).toHaveBeenCalledTimes(2)
  })

  it('does not suspend, and does not scold, when the operator walks away from the prompt', async () => {
    const siteSuspendClient = vi.fn<Api['siteSuspendClient']>().mockRejectedValue(stepUpRequired())
    open(withClient(aSiteClient(), { siteSuspendClient }))
    await heading()

    const confirm = await press(fr.site.suspend)
    await userEvent.click(within(confirm).getByRole('button', { name: fr.site.suspend }))
    const prompt = await dialog(fr.site.stepUpTitle)
    await userEvent.click(within(prompt).getByRole('button', { name: fr.app.cancel }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(siteSuspendClient).toHaveBeenCalledTimes(1)
    expect(screen.queryByText(fr.errors['auth.stepUpRequired'])).toBeNull()
    expect(screen.queryByText(fr.site.suspended)).toBeNull()
  })

  it('says what the server said when it refuses, and leaves the client as it was', async () => {
    const siteSuspendClient = vi
      .fn<Api['siteSuspendClient']>()
      .mockRejectedValue(new ApiError(404, 'client.notFound'))
    open(withClient(aSiteClient(), { siteSuspendClient }))
    await heading()

    const confirm = await press(fr.site.suspend)
    await userEvent.click(within(confirm).getByRole('button', { name: fr.site.suspend }))

    expect(await screen.findByText(fr.errors['client.notFound'])).toBeVisible()
    expect(screen.getByRole('button', { name: fr.site.suspend })).toBeVisible()
  })

  it('lifts the suspension of a suspended client, on a confirmation', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient({ suspendedAt: SUSPENDED_AT })], next: null })
      .mockResolvedValue({ items: [aSiteClient()], next: null })
    const api = withClient(aSiteClient(), { siteClients })
    open(api)
    await heading()

    const confirm = await press(fr.site.resume)
    expect(confirm).toHaveAccessibleDescription(fr.site.resumeBody)
    await userEvent.click(within(confirm).getByRole('button', { name: fr.site.resume }))

    await waitFor(() => expect(api.siteResumeClient).toHaveBeenCalledWith(CLIENT_ID, {}))
    expect(await screen.findByText(fr.site.resumed)).toBeVisible()
    expect(await screen.findByRole('button', { name: fr.site.suspend })).toBeVisible()
  })

  it('offers neither to a client whose engagement is ending, which is not a freeze to lift or to apply', async () => {
    open(
      withClient(
        aSiteClient({ suspendedAt: SUSPENDED_AT, purgeAfter: '2026-07-21T10:00:00.000Z' }),
      ),
    )
    await heading()

    expect(screen.queryByRole('button', { name: fr.site.suspend })).toBeNull()
    expect(screen.queryByRole('button', { name: fr.site.resume })).toBeNull()
  })
})

describe('a client’s page: renaming it', () => {
  const openRename = async (api: Api) => {
    open(api)
    await heading()
    await userEvent.click(screen.getByRole('button', { name: fr.site.rename }))
    return screen.findByLabelText(fr.site.renameTitle)
  }

  it('renames the client with the name typed, trimmed, and reads it again', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: null })
      .mockResolvedValue({ items: [aSiteClient({ name: 'Atelier Omega' })], next: null })
    const api = withClient(aSiteClient(), { siteClients })
    const input = await openRename(api)
    expect(input).toHaveValue('Atelier Alpha')

    await userEvent.clear(input)
    await userEvent.type(input, '  Atelier Omega  ')
    await userEvent.click(
      within(input.closest('form') as HTMLElement).getByRole('button', { name: fr.site.rename }),
    )

    await waitFor(() =>
      expect(api.siteRenameClient).toHaveBeenCalledWith(CLIENT_ID, 'Atelier Omega'),
    )
    expect(await screen.findByText(fr.site.renamed)).toBeVisible()
    expect(await screen.findByRole('heading', { level: 1, name: 'Atelier Omega' })).toBeVisible()
  })

  it('keeps the form, with the name typed, and the server’s sentence when it refuses the name', async () => {
    const siteRenameClient = vi
      .fn<Api['siteRenameClient']>()
      .mockRejectedValue(new ApiError(400, 'clientName.tooLong'))
    const input = await openRename(withClient(aSiteClient(), { siteRenameClient }))

    await userEvent.type(input, ' et fils')
    await userEvent.click(
      within(input.closest('form') as HTMLElement).getByRole('button', { name: fr.site.rename }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['clientName.tooLong'])
    expect(input).toHaveValue('Atelier Alpha et fils')
  })
})

describe('a client’s page: changing its ceilings', () => {
  const client = aSiteClient({
    ceilings: { ...noCeilings(), maxEvents: 3, maxTotalBytes: 5_000_000_000 },
  })

  const save = () => userEvent.click(screen.getByRole('button', { name: fr.site.ceilingsSave }))

  const openCeilings = async (api: Api) => {
    open(api)
    await heading()
    return screen.findByLabelText(fr.site.maxEvents)
  }

  it('starts from what the client has, an empty box meaning no ceiling', async () => {
    const maxEvents = await openCeilings(withClient(client))

    expect(maxEvents).toHaveValue('3')
    expect(screen.getByLabelText(fr.site.maxTotalGigabytes)).toHaveValue('5')
    expect(screen.getByLabelText(fr.site.maxRetentionDays)).toHaveValue('')
    expect(screen.getByLabelText(fr.site.clipsAllowed)).toBeChecked()
  })

  it('sends only what changed, with the reason, and says the limits were saved', async () => {
    const api = withClient(client)
    const maxEvents = await openCeilings(api)

    await userEvent.clear(maxEvents)
    await userEvent.type(maxEvents, '5')
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Capacité supplémentaire')
    await save()

    await waitFor(() =>
      expect(api.siteSetCeilings).toHaveBeenCalledWith(
        CLIENT_ID,
        { maxEvents: 5 },
        'Capacité supplémentaire',
      ),
    )
    expect(await screen.findByText(fr.site.ceilingsSaved)).toBeVisible()
  })

  it('shows the messaging switch off to start with (the plan is given by hand) and sends it turned on', async () => {
    const api = withClient(client)
    await openCeilings(api)

    expect(screen.getByLabelText(fr.site.channelsAllowed)).not.toBeChecked()
    await userEvent.click(screen.getByLabelText(fr.site.channelsAllowed))
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Offre avec Telegram')
    await save()

    await waitFor(() =>
      expect(api.siteSetCeilings).toHaveBeenCalledWith(
        CLIENT_ID,
        { channelsAllowed: true },
        'Offre avec Telegram',
      ),
    )
  })

  it('sends the photo book switch turned off as false, and shows it on to start with', async () => {
    const api = withClient(client)
    await openCeilings(api)

    expect(screen.getByLabelText(fr.site.booksAllowed)).toBeChecked()
    await userEvent.click(screen.getByLabelText(fr.site.booksAllowed))
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Disque plein')
    await save()

    await waitFor(() =>
      expect(api.siteSetCeilings).toHaveBeenCalledWith(
        CLIENT_ID,
        { booksAllowed: false },
        'Disque plein',
      ),
    )
  })

  it('sends a ceiling removed as null and a switch turned off as false', async () => {
    const api = withClient(client)
    await openCeilings(api)

    await userEvent.clear(screen.getByLabelText(fr.site.maxTotalGigabytes))
    await userEvent.click(screen.getByLabelText(fr.site.clipsAllowed))
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Abus de vidéos')
    await save()

    await waitFor(() =>
      expect(api.siteSetCeilings).toHaveBeenCalledWith(
        CLIENT_ID,
        { maxTotalBytes: null, clipsAllowed: false },
        'Abus de vidéos',
      ),
    )
  })

  it('renews the period with an instant, and nothing else, when asked', async () => {
    const api = withClient(client)
    await openCeilings(api)

    await userEvent.click(screen.getByLabelText(fr.site.renewPeriod))
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Nouvelle période')
    await save()

    await waitFor(() => expect(api.siteSetCeilings).toHaveBeenCalledTimes(1))
    expect(api.siteSetCeilings).toHaveBeenCalledWith(
      CLIENT_ID,
      { periodStartedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/) as string },
      'Nouvelle période',
    )
  })

  it('does not send a change that has no reason: the box is required, and the server judges what is typed', async () => {
    const api = withClient(client)
    const maxEvents = await openCeilings(api)

    await userEvent.clear(maxEvents)
    await userEvent.type(maxEvents, '5')
    await save()

    expect(api.siteSetCeilings).not.toHaveBeenCalled()
    expect(screen.getByLabelText(fr.site.ceilingsReason)).toBeRequired()
  })

  it('sends nothing, and says so, when no ceiling changed: a reason for no change is a line about nothing', async () => {
    const api = withClient(client)
    await openCeilings(api)

    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Rien du tout')
    await save()

    expect(await screen.findByText(fr.site.ceilingsUnchanged)).toBeVisible()
    expect(api.siteSetCeilings).not.toHaveBeenCalled()
  })

  it('names a box that is not a number and sends nothing', async () => {
    const api = withClient(client)
    const maxEvents = await openCeilings(api)

    await userEvent.clear(maxEvents)
    await userEvent.type(maxEvents, 'beaucoup')
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Capacité')
    await save()

    expect(await screen.findByText(fr.site.notANumber)).toBeVisible()
    expect(api.siteSetCeilings).not.toHaveBeenCalled()
  })

  it('sends a reason the browser would accept and leaves the judging of it to the server, which says why', async () => {
    const siteSetCeilings = vi
      .fn<Api['siteSetCeilings']>()
      .mockRejectedValue(new ApiError(400, 'audit.reasonInvalid', { max: 200 }))
    const api = withClient(client, { siteSetCeilings })
    const maxEvents = await openCeilings(api)

    await userEvent.clear(maxEvents)
    await userEvent.type(maxEvents, '4')
    // A reason with an address in it: the server refuses it, and its sentence is what is shown.
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'camille@example.com paie')
    await save()

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['audit.reasonInvalid'])
    expect(maxEvents).toHaveValue('4')
    expect(screen.getByLabelText(fr.site.ceilingsReason)).toHaveValue('camille@example.com paie')
  })

  it('shows the bounds the server refuses a ceiling for, in its words', async () => {
    const siteSetCeilings = vi
      .fn<Api['siteSetCeilings']>()
      .mockRejectedValue(new ApiError(400, 'clientCeilings.maxRetentionDaysInvalid'))
    const api = withClient(client, { siteSetCeilings })
    await openCeilings(api)

    await userEvent.type(screen.getByLabelText(fr.site.maxRetentionDays), '99999')
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Capacité')
    await save()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['clientCeilings.maxRetentionDaysInvalid'],
    )
  })

  it('asks the operator to confirm themselves when the server says so, and saves on that confirmation', async () => {
    const siteSetCeilings = vi
      .fn<Api['siteSetCeilings']>()
      .mockRejectedValueOnce(stepUpRequired())
      .mockResolvedValue({ ceilings: client.ceilings, eventsCreatedInPeriod: 0 })
    const api = withClient(client, { siteSetCeilings })
    const maxEvents = await openCeilings(api)

    await userEvent.clear(maxEvents)
    await userEvent.type(maxEvents, '4')
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Capacité')
    await save()
    await confirmYourself()

    expect(await screen.findByText(fr.site.ceilingsSaved)).toBeVisible()
    expect(siteSetCeilings).toHaveBeenCalledTimes(2)
    expect(siteSetCeilings).toHaveBeenNthCalledWith(2, CLIENT_ID, { maxEvents: 4 }, 'Capacité')
  })

  it('reads the saved ceilings back into the form and empties the reason', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [client], next: null })
      .mockResolvedValue({
        items: [aSiteClient({ ceilings: { ...client.ceilings, maxEvents: 8 } })],
        next: null,
      })
    const api = withClient(client, { siteClients })
    const maxEvents = await openCeilings(api)

    await userEvent.clear(maxEvents)
    await userEvent.type(maxEvents, '8')
    await userEvent.type(screen.getByLabelText(fr.site.ceilingsReason), 'Capacité')
    await save()

    await screen.findByText(fr.site.ceilingsSaved)
    await waitFor(() => expect(screen.getByLabelText(fr.site.maxEvents)).toHaveValue('8'))
    expect(screen.getByLabelText(fr.site.ceilingsReason)).toHaveValue('')
  })
})

describe('a client’s page: inviting into its account', () => {
  const invite = async (email = 'sacha@example.com') => {
    await userEvent.type(await screen.findByLabelText(fr.site.inviteEmail), email)
    await userEvent.click(screen.getByRole('button', { name: fr.site.inviteSend }))
  }

  const openInvite = async (api: Api) => {
    open(api)
    await heading()
  }

  it('invites a member in the language of the console, and says it went by mail to the address typed', async () => {
    const api = withClient()
    await openInvite(api)

    await invite()

    await waitFor(() =>
      expect(api.siteInviteToClient).toHaveBeenCalledWith(CLIENT_ID, {
        email: 'sacha@example.com',
        role: 'member',
        locale: 'fr',
      }),
    )
    expect(await screen.findByText(fr.site.invitationMailed('sacha@example.com'))).toBeVisible()
  })

  it('invites an owner, in the language chosen', async () => {
    const api = withClient()
    await openInvite(api)

    await userEvent.selectOptions(await screen.findByLabelText(fr.site.inviteRole), 'owner')
    await userEvent.selectOptions(screen.getByLabelText(fr.site.inviteLanguage), 'it')
    await invite()

    await waitFor(() =>
      expect(api.siteInviteToClient).toHaveBeenCalledWith(CLIENT_ID, {
        email: 'sacha@example.com',
        role: 'owner',
        locale: 'it',
      }),
    )
  })

  it('says an invitation is waiting for an owner of the client, rather than leaving the operator to wonder', async () => {
    const api = withClient(aSiteClient(), {
      siteInviteToClient: vi.fn(async () => ({
        invitation: aSiteInvitation({ pendingApproval: true }),
      })),
    })
    await openInvite(api)

    await invite()

    expect(await screen.findByText(fr.site.invitationPending)).toBeVisible()
  })

  it('hands the operator the link where no mail went out', async () => {
    const api = withClient(aSiteClient(), {
      siteInviteToClient: vi.fn(async () => ({
        invitation: aLinkInvitation('https://photos.example.test/invite/UN-JETON'),
      })),
    })
    await openInvite(api)

    await invite()

    expect(await screen.findByText('https://photos.example.test/invite/UN-JETON')).toBeVisible()
    expect(screen.getByText(fr.site.invitationLinkBody)).toBeVisible()
  })

  it('drops the link when the operator closes the box, and when another invitation is sent', async () => {
    const siteInviteToClient = vi
      .fn<Api['siteInviteToClient']>()
      .mockResolvedValueOnce({
        invitation: aLinkInvitation('https://photos.example.test/invite/PREMIER-JETON'),
      })
      .mockResolvedValueOnce({
        invitation: aLinkInvitation('https://photos.example.test/invite/SECOND-JETON'),
      })
      .mockRejectedValue(new ApiError(429, 'invitation.tooManyForAddress'))
    await openInvite(withClient(aSiteClient(), { siteInviteToClient }))

    await invite()
    expect(await screen.findByText(/PREMIER-JETON/)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: fr.app.close }))
    expect(screen.queryByText(/PREMIER-JETON/)).toBeNull()

    await invite('autre@example.com')
    expect(await screen.findByText(/SECOND-JETON/)).toBeVisible()
    await invite('encore@example.com')
    await waitFor(() => expect(screen.queryByText(/SECOND-JETON/)).toBeNull())
  })

  it('says what the server said when the address has had its five an hour', async () => {
    const api = withClient(aSiteClient(), {
      siteInviteToClient: vi.fn(async () => {
        throw new ApiError(429, 'invitation.tooManyForAddress')
      }),
    })
    await openInvite(api)

    await invite()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['invitation.tooManyForAddress'],
    )
  })

  it('asks the operator to confirm themselves when the server says so, and invites on that confirmation', async () => {
    const siteInviteToClient = vi
      .fn<Api['siteInviteToClient']>()
      .mockRejectedValueOnce(stepUpRequired())
      .mockResolvedValue({ invitation: aSiteInvitation() })
    await openInvite(withClient(aSiteClient(), { siteInviteToClient }))

    await invite()
    await confirmYourself()

    expect(await screen.findByText(fr.site.invitationMailed('sacha@example.com'))).toBeVisible()
    expect(siteInviteToClient).toHaveBeenCalledTimes(2)
  })
})

/**
 * Ending an engagement, the one act of the console that cannot be taken back once its window has
 * run out. It is asked twice (the days, then a confirmation that says how many and what happens),
 * a third time if the server wants the person confirmed, and the console states no range for the
 * window: that is the server's, in its own sentence.
 */

describe('a client’s page: ending its engagement', () => {
  const openOffboard = async (api: Api) => {
    open(api)
    await heading()
    return screen.findByLabelText(fr.site.graceDays)
  }

  const press = () => userEvent.click(screen.getByRole('button', { name: fr.site.offboardAction }))

  const confirm = async () => {
    const confirmation = await dialog(fr.site.offboardConfirmTitle)
    await userEvent.click(
      within(confirmation).getByRole('button', { name: fr.site.offboardAction }),
    )
  }

  it('proposes thirty days, which is the operator’s to change, and says what the engagement’s end does', async () => {
    const days = await openOffboard(withClient())

    expect(days).toHaveValue('30')
    expect(screen.getByText(fr.site.offboardIntro)).toBeVisible()
  })

  it('says how many days and what happens before anything is sent, and sends nothing when declined', async () => {
    const api = withClient()
    await openOffboard(api)

    await press()
    const confirmation = await dialog(fr.site.offboardConfirmTitle)
    expect(confirmation).toHaveAccessibleDescription(/^Dans 30 jours au plus tard, les albums/)
    expect(confirmation).toHaveAccessibleDescription(/sans possibilité de retour/i)
    expect(confirmation).toHaveAccessibleDescription(/ni la date ni la suspension/)
    await userEvent.click(within(confirmation).getByRole('button', { name: fr.app.cancel }))

    expect(api.siteOffboardClient).not.toHaveBeenCalled()
  })

  it('asks whether to tell the client, ticked, and sends the days with the choice and the reason', async () => {
    const api = withClient()
    await openOffboard(api)

    await press()
    const confirmation = await dialog(fr.site.offboardConfirmTitle)
    expect(
      within(confirmation).getByRole('checkbox', { name: fr.site.hostNotice.notify }),
    ).toBeChecked()
    await userEvent.type(
      within(confirmation).getByLabelText(fr.site.hostNotice.reason),
      'Fin du contrat.',
    )
    await userEvent.click(
      within(confirmation).getByRole('button', { name: fr.site.offboardAction }),
    )

    await waitFor(() =>
      expect(api.siteOffboardClient).toHaveBeenCalledWith(CLIENT_ID, 30, {
        hostReason: 'Fin du contrat.',
      }),
    )
  })

  it('forgets the host notice that was typed when the offboarding confirmation is declined', async () => {
    const api = withClient()
    await openOffboard(api)

    await press()
    const first = await dialog(fr.site.offboardConfirmTitle)
    await userEvent.type(within(first).getByLabelText(fr.site.hostNotice.reason), 'Fin du contrat.')
    await userEvent.click(within(first).getByRole('button', { name: fr.app.cancel }))
    await press()
    const again = await dialog(fr.site.offboardConfirmTitle)

    expect(within(again).getByLabelText(fr.site.hostNotice.reason)).toHaveValue('')
  })

  it('says "1 day" in the singular and sends the days typed', async () => {
    const api = withClient()
    const days = await openOffboard(api)

    await userEvent.clear(days)
    await userEvent.type(days, '1')
    await press()
    expect(await dialog(fr.site.offboardConfirmTitle)).toHaveAccessibleDescription(
      /^Dans 1 jour au plus tard, les albums/,
    )
    await confirm()

    await waitFor(() => expect(api.siteOffboardClient).toHaveBeenCalledWith(CLIENT_ID, 1, {}))
  })

  it('ends the engagement on a confirmation, says so, and reads the client again as being wound down', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: null })
      .mockResolvedValue({
        items: [
          aSiteClient({
            suspendedAt: SUSPENDED_AT,
            purgeAfter: '2026-07-21T10:00:00.000Z',
          }),
        ],
        next: null,
      })
    const api = withClient(aSiteClient(), { siteClients })
    await openOffboard(api)

    await press()
    await confirm()

    await waitFor(() => expect(api.siteOffboardClient).toHaveBeenCalledWith(CLIENT_ID, 30, {}))
    expect(await screen.findByText(fr.site.offboardedDone)).toBeVisible()
    expect(await screen.findByText(fr.site.offboardingRunning)).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.site.offboardAction })).toBeNull()
  })

  it.each(['soon', '1.5', '1e2', '-3'])(
    'refuses "%s" as a number of days, names the box, and sends nothing',
    async (text) => {
      const api = withClient()
      const days = await openOffboard(api)

      await userEvent.clear(days)
      await userEvent.type(days, text)
      await press()

      expect(await screen.findByText(fr.site.daysNotWhole)).toBeVisible()
      expect(screen.queryByRole('dialog', { name: fr.site.offboardConfirmTitle })).toBeNull()
      expect(api.siteOffboardClient).not.toHaveBeenCalled()
    },
  )

  it('leaves the window’s bounds to the server and shows its sentence, keeping the days typed', async () => {
    const siteOffboardClient = vi
      .fn<Api['siteOffboardClient']>()
      .mockRejectedValue(new ApiError(400, 'client.graceInvalid'))
    const api = withClient(aSiteClient(), { siteOffboardClient })
    const days = await openOffboard(api)

    await userEvent.clear(days)
    await userEvent.type(days, '0')
    await press()
    await confirm()

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['client.graceInvalid'])
    expect(days).toHaveValue('0')
    expect(siteOffboardClient).toHaveBeenCalledWith(CLIENT_ID, 0, {})
    // A refusal changed nothing, so the client is not read again.
    expect(api.siteClients).toHaveBeenCalledTimes(1)
  })

  it('asks the operator to confirm themselves when the server says so, and ends the engagement on that confirmation', async () => {
    const siteOffboardClient = vi
      .fn<Api['siteOffboardClient']>()
      .mockRejectedValueOnce(stepUpRequired())
      .mockResolvedValue(undefined)
    await openOffboard(withClient(aSiteClient(), { siteOffboardClient }))

    await press()
    await confirm()
    await confirmYourself()

    expect(await screen.findByText(fr.site.offboardedDone)).toBeVisible()
    expect(siteOffboardClient).toHaveBeenCalledTimes(2)
  })

  it('lets the form be sent only once while the engagement is being ended', async () => {
    let answer: () => void = () => undefined
    const siteOffboardClient = vi.fn<Api['siteOffboardClient']>(
      () => new Promise<void>((resolve) => (answer = resolve)),
    )
    await openOffboard(withClient(aSiteClient(), { siteOffboardClient }))

    await press()
    await confirm()

    await waitFor(() => expect(siteOffboardClient).toHaveBeenCalledTimes(1))
    // The form's button and the open question's carry the same name.
    for (const button of screen.getAllByRole('button', { name: fr.site.offboardAction })) {
      expect(button).toBeDisabled()
    }

    answer()
    await waitFor(() => {
      const buttons = screen.getAllByRole('button', { name: fr.site.offboardAction })
      expect(buttons).toHaveLength(1)
      expect(buttons[0]).toBeEnabled()
    })
  })

  it('offers no form to a client whose engagement is already ending, and says so', async () => {
    open(
      withClient(
        aSiteClient({ suspendedAt: SUSPENDED_AT, purgeAfter: '2026-07-21T10:00:00.000Z' }),
      ),
    )
    await heading()

    expect(screen.getByText(fr.site.offboardingRunning)).toBeVisible()
    expect(screen.queryByLabelText(fr.site.graceDays)).toBeNull()
    expect(screen.queryByRole('button', { name: fr.site.offboardAction })).toBeNull()
  })
})

describe('a client’s page: deleting it for good', () => {
  const press = async () => {
    await heading()
    await userEvent.click(screen.getByRole('button', { name: fr.site.eraseAction }))
    return dialog(fr.site.eraseConfirmTitle)
  }

  const typeName = async (confirmation: HTMLElement, name = 'Atelier Alpha') =>
    userEvent.type(within(confirmation).getByLabelText(fr.site.eraseTypeName), name)

  const confirmButton = (confirmation: HTMLElement) =>
    within(confirmation).getByRole('button', { name: fr.site.eraseAction })

  it('says what goes, and confirms only once the client’s name was typed exactly', async () => {
    const api = withClient()
    open(api)

    const confirmation = await press()
    expect(screen.getByText(fr.site.eraseIntro)).toBeVisible()
    expect(confirmation).toHaveAccessibleDescription(fr.site.eraseConfirmBody)
    expect(confirmButton(confirmation)).toBeDisabled()
    await typeName(confirmation, 'Atelier')
    expect(confirmButton(confirmation)).toBeDisabled()
    await typeName(confirmation, ' Alpha ')
    expect(confirmButton(confirmation)).toBeEnabled()

    await userEvent.click(within(confirmation).getByRole('button', { name: fr.app.cancel }))
    expect(api.siteEraseClient).not.toHaveBeenCalled()
  })

  it('takes the name typed whatever the spaces between its words and its Unicode form', async () => {
    open(withClient(aSiteClient({ name: 'Atelier  Été' })))
    // An accessible name folds the spaces, as the comparison does.
    await screen.findByRole('heading', { level: 1, name: 'Atelier Été' })
    await userEvent.click(screen.getByRole('button', { name: fr.site.eraseAction }))
    const confirmation = await dialog(fr.site.eraseConfirmTitle)

    await typeName(confirmation, 'Atelier Été'.normalize('NFD'))

    expect(confirmButton(confirmation)).toBeEnabled()
  })

  it('forgets the name typed when the question is declined', async () => {
    open(withClient())

    const first = await press()
    await typeName(first)
    await userEvent.click(within(first).getByRole('button', { name: fr.app.cancel }))
    await userEvent.click(screen.getByRole('button', { name: fr.site.eraseAction }))
    const again = await dialog(fr.site.eraseConfirmTitle)

    expect(within(again).getByLabelText(fr.site.eraseTypeName)).toHaveValue('')
    expect(confirmButton(again)).toBeDisabled()
  })

  it('asks whether to tell the client, ticked, and sends the choice and the reason', async () => {
    const api = withClient()
    open(api)

    const confirmation = await press()
    expect(
      within(confirmation).getByRole('checkbox', { name: fr.site.hostNotice.notify }),
    ).toBeChecked()
    await userEvent.type(
      within(confirmation).getByLabelText(fr.site.hostNotice.reason),
      'À votre demande.',
    )
    await typeName(confirmation)
    await userEvent.click(confirmButton(confirmation))

    await waitFor(() =>
      expect(api.siteEraseClient).toHaveBeenCalledWith(CLIENT_ID, {
        hostReason: 'À votre demande.',
      }),
    )
  })

  it('tells nobody when the box is unticked', async () => {
    const api = withClient()
    open(api)

    const confirmation = await press()
    await userEvent.click(
      within(confirmation).getByRole('checkbox', { name: fr.site.hostNotice.notify }),
    )
    await typeName(confirmation)
    await userEvent.click(confirmButton(confirmation))

    await waitFor(() =>
      expect(api.siteEraseClient).toHaveBeenCalledWith(CLIENT_ID, { notifyHost: false }),
    )
  })

  it('says so and goes back to the listing once the client is gone', async () => {
    const api = withClient()
    open(api)

    const confirmation = await press()
    await typeName(confirmation)
    await userEvent.click(confirmButton(confirmation))

    expect(await screen.findByText(fr.site.erasedDone)).toBeVisible()
    expect(
      await screen.findByRole('heading', { level: 1, name: fr.site.clientsTitle }),
    ).toBeVisible()
  })

  it('shows the server’s sentence when a purge hold refuses it, and stays on the page', async () => {
    const siteEraseClient = vi
      .fn<Api['siteEraseClient']>()
      .mockRejectedValue(new ApiError(409, 'client.purgeHeld'))
    open(withClient(aSiteClient(), { siteEraseClient }))

    const confirmation = await press()
    await typeName(confirmation)
    await userEvent.click(confirmButton(confirmation))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['client.purgeHeld'])
    expect(screen.getByRole('heading', { level: 1, name: 'Atelier Alpha' })).toBeVisible()
  })

  it('asks the operator to confirm themselves when the server says so, and deletes on that confirmation', async () => {
    const siteEraseClient = vi
      .fn<Api['siteEraseClient']>()
      .mockRejectedValueOnce(stepUpRequired())
      .mockResolvedValue(undefined)
    open(withClient(aSiteClient(), { siteEraseClient }))

    const confirmation = await press()
    await typeName(confirmation)
    await userEvent.click(confirmButton(confirmation))
    await confirmYourself()

    expect(await screen.findByText(fr.site.erasedDone)).toBeVisible()
    expect(siteEraseClient).toHaveBeenCalledTimes(2)
  })

  it('is offered while an engagement is ending too', async () => {
    open(
      withClient(
        aSiteClient({ suspendedAt: SUSPENDED_AT, purgeAfter: '2026-07-21T10:00:00.000Z' }),
      ),
    )
    await heading()

    expect(screen.getByRole('button', { name: fr.site.eraseAction })).toBeEnabled()
  })
})

describe('a client’s page: its figures', () => {
  const TOTALS: SiteClientStatsDto['totals'] = {
    photos: 1284,
    hostPhotos: 97,
    clips: 42,
    hostClips: 2,
    clipDurationMs: 12 * 60_000,
    guests: 186,
    telegramGuests: 22,
    senders: 130,
    reactions: 1910,
    guestLocales: { fr: 84, en: 16, de: 0, es: 0, it: 0, nl: 0, pt: 0 },
  }
  const EVENT_STATS: SiteEventStatsDto = {
    eventId: EVENT_ID,
    clips: 33,
    guests: 128,
    senders: 96,
    reactions: 1398,
    peakPerMinute: 24,
    invitationLanguage: 'fr',
    rhythmStart: '2026-12-17T17:00:00.000Z',
    rhythm: [2, 5, 9, 80, 3],
  }

  const withStats = (totals = TOTALS, events = [EVENT_STATS]) =>
    withClient(aSiteClient(), {
      siteClientStats: vi.fn(async () => ({ totals, events })),
    })

  it('shows the totals as tiles, with the guest languages as shares', async () => {
    open(withStats())

    const card = (await screen.findByRole('heading', { name: fr.site.clientStats.title })).closest(
      'section',
    ) as HTMLElement
    const scope = within(card)

    expect(await scope.findByText('1 284')).toBeVisible()
    expect(scope.getByText(fr.site.clientStats.photosOfHost(97))).toBeVisible()
    expect(scope.getByText(fr.site.clientStats.clipMinutes(12))).toBeVisible()
    expect(scope.getByText(fr.site.clientStats.guestsOfTelegram(22))).toBeVisible()
    expect(scope.getByText(/FR.*84/)).toBeVisible()
    expect(scope.getByText(/EN.*16/)).toBeVisible()
    expect(scope.queryByText(fr.site.clientStats.notCounted)).toBeNull()
  })

  it('says the guest languages are not counted yet, instead of printing zeros', async () => {
    open(withStats({ ...TOTALS, guestLocales: null }))

    expect(await screen.findByText(fr.site.clientStats.notCounted)).toBeVisible()
    expect(screen.queryByText(/FR.*0\s?%/)).toBeNull()
  })

  it('shows dashes, not NaN, for a client with no guest and no photograph', async () => {
    open(
      withStats(
        {
          ...TOTALS,
          photos: 0,
          hostPhotos: 0,
          clips: 0,
          clipDurationMs: 0,
          guests: 0,
          telegramGuests: 0,
          senders: 0,
          reactions: 0,
          guestLocales: null,
        },
        [],
      ),
    )

    await screen.findByText(fr.site.clientStats.notCounted)
    expect(document.body).not.toHaveTextContent(/NaN|Infinity/)
  })

  it('adds the figures to each event row, with the rhythm told by its peak', async () => {
    open(withStats())

    const table = await screen.findByRole('table', { name: fr.site.eventsTableLabel })
    const row = within(within(table).getByRole('row', { name: new RegExp(EVENT_ID.slice(0, 8)) }))

    expect(await row.findByText('1 398')).toBeVisible()
    expect(row.getByText('128')).toBeVisible()
    expect(row.getByText('75 %'.replace(' ', ' '))).toBeVisible()
    expect(row.getByText(fr.site.clientStats.peakValue(24))).toBeVisible()
    expect(row.getByText('FR')).toBeVisible()
    expect(row.getByRole('img', { name: fr.site.clientStats.rhythmPeak(80) })).toBeVisible()
  })

  it('says "aucune" for an event with no invitation and dashes where the figures are not known', async () => {
    open(
      withStats(TOTALS, [
        { ...EVENT_STATS, invitationLanguage: null, rhythm: [], rhythmStart: null },
      ]),
    )

    const table = await screen.findByRole('table', { name: fr.site.eventsTableLabel })

    expect(await within(table).findByText(fr.site.clientStats.invitationNone)).toBeVisible()
    expect(within(table).queryByRole('img')).toBeNull()
  })

  it('keeps the events table and says the figures could not be read, when they could not', async () => {
    open(
      withClient(aSiteClient(), {
        siteClientStats: vi.fn(async () => {
          throw new ApiError(500, 'server.error')
        }),
      }),
    )

    expect(await screen.findByRole('table', { name: fr.site.eventsTableLabel })).toBeVisible()
    expect(await screen.findByText(fr.app.loadFailed)).toBeVisible()
  })

  it('asks for the figures of the next page, under the cursor of the events, when the table loads more', async () => {
    const ids = Array.from({ length: 50 }, (_, index) => `first-${String(index).padStart(2, '0')}`)
    const last = ids[49] ?? ''
    const second = 'second-01'
    const siteClientEvents = vi
      .fn<Api['siteClientEvents']>()
      .mockResolvedValueOnce({ items: ids.map((id) => aSiteEvent({ id })), next: last })
      .mockResolvedValueOnce({ items: [aSiteEvent({ id: second })], next: null })
    const siteClientStats = vi.fn<Api['siteClientStats']>(async (_client, query) => ({
      totals: TOTALS,
      events:
        query?.after === last
          ? [{ ...EVENT_STATS, eventId: second, reactions: 7777 }]
          : [{ ...EVENT_STATS, eventId: 'first-00', reactions: 1111 }],
    }))
    open(withClient(aSiteClient(), { siteClientEvents, siteClientStats }))

    expect(await screen.findByText('1 111')).toBeVisible()
    expect(screen.queryByText('7 777')).toBeNull()
    await userEvent.click(await screen.findByRole('button', { name: fr.site.more }))

    expect(await screen.findByText('7 777')).toBeVisible()
    expect(siteClientStats).toHaveBeenCalledWith(CLIENT_ID, { after: last, limit: 50 })
    expect(siteClientStats).toHaveBeenCalledTimes(2)
  })

  it('asks for the figures of the client it shows, and only that', async () => {
    const api = withStats()
    open(api)

    await screen.findByRole('table', { name: fr.site.eventsTableLabel })

    expect(api.siteClientStats).toHaveBeenCalledWith(CLIENT_ID, { limit: 50 }, expect.anything())
    expect(callsOutsideTheConsole(api)).toEqual([])
  })
})
