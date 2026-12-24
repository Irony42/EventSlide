import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../lib/i18n/fr'
import { ApiError } from '../../lib/http'
import { formatDateTime } from '../../lib/format'
import type { Api } from '../../lib/api/client'
import type { OperatorInvitationDto, SiteClientPageDto } from '../../lib/api/dto'
import { deferred } from '../../testing/deferred'
import {
  aSiteClient,
  aSiteClientDefaults,
  aLinkInvitation,
  aSiteInvitation,
  CLIENT_ID,
  OTHER_CLIENT_ID,
} from '../../testing/siteFixtures'
import {
  consoleApi,
  callsOutsideTheConsole,
  notTheOperator,
  openConsole,
  stepUpRequired,
} from '../../testing/siteConsole'

/**
 * The console's front page: every client of the box, and the way to open another.
 *
 * Ring 5, through the route table over a fake `Api`. The four states every screen owes (a wait, a
 * refusal with a retry, nothing yet, rows) and the refusal an account that does not operate the box
 * would meet are all here, as are the opening of a client and the step-up it may ask for.
 */

const withClients = (...clients: ReturnType<typeof aSiteClient>[]) =>
  consoleApi({ siteClients: vi.fn(async () => ({ items: clients, next: null })) })

describe('the console’s clients', () => {
  it('waits, saying so, while the first page is on its way', async () => {
    const api = consoleApi({ siteClients: vi.fn(() => new Promise<never>(() => {})) })

    openConsole('/admin/site', api)

    // The page's own heading first: the wait before it is the route's, and not what is under test.
    await screen.findByRole('heading', { name: fr.site.clientsTitle })
    const waits = screen.getAllByRole('status').map((s) => s.textContent)
    expect(waits.length).toBeGreaterThan(0)
    expect(new Set(waits)).toEqual(new Set([fr.app.loading]))
    expect(screen.queryByRole('table', { name: fr.site.clientsTableLabel })).toBeNull()
  })

  it('no longer carries the figures and the box checks: they moved to the Statistics page (spec 44)', async () => {
    openConsole('/admin/site', withClients(aSiteClient()))

    await screen.findByRole('table', { name: fr.site.clientsTableLabel })
    expect(screen.getByRole('button', { name: fr.site.newClient })).toBeVisible()
    expect(screen.queryByRole('heading', { name: fr.site.diagnostic.title })).toBeNull()
    expect(screen.queryByRole('heading', { name: fr.site.activation.title })).toBeNull()
  })

  it('says there is no client yet, and what to do about it, rather than showing an empty table', async () => {
    openConsole('/admin/site', withClients())

    expect(await screen.findByRole('heading', { name: fr.site.clientsEmpty })).toBeVisible()
    expect(screen.getByText(fr.site.clientsEmptyHint)).toBeVisible()
    expect(screen.queryByRole('table', { name: fr.site.clientsTableLabel })).toBeNull()
  })

  it('says it could not read the clients, with a retry that reads them again', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockRejectedValueOnce(new ApiError(500, 'server.unexpected'))
      .mockResolvedValue({ items: [aSiteClient()], next: null })

    openConsole('/admin/site', consoleApi({ siteClients }))

    const failure = await screen.findByRole('alert')
    expect(failure).toHaveTextContent(fr.app.loadFailed)
    expect(screen.queryByRole('table', { name: fr.site.clientsTableLabel })).toBeNull()

    await userEvent.click(within(failure).getByRole('button', { name: fr.app.retry }))

    expect(await screen.findByRole('link', { name: 'Atelier Alpha' })).toBeVisible()
  })

  it('shows the server’s refusal, and no table, to an account the server does not let in', async () => {
    const siteClients = vi.fn<Api['siteClients']>().mockRejectedValue(notTheOperator())

    openConsole('/admin/site', consoleApi({ siteClients }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['auth.forbidden'])
    expect(screen.queryByRole('table', { name: fr.site.clientsTableLabel })).toBeNull()
  })

  it('lists each client with where it stands, what it holds and how much of its storage it uses', async () => {
    openConsole(
      '/admin/site',
      withClients(
        aSiteClient(),
        aSiteClient({
          id: OTHER_CLIENT_ID,
          name: 'Bureau Beta',
          suspendedAt: '2026-06-21T10:00:00.000Z',
          ceilings: { ...aSiteClient().ceilings, maxTotalBytes: null },
          usage: {
            eventCount: 2,
            liveEventCount: 0,
            memberCount: 1,
            usedBytes: 2_000_000,
            lastPhotoAt: null,
          },
        }),
        aSiteClient({
          id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
          name: 'Cabinet Gamma',
          suspendedAt: '2026-06-21T10:00:00.000Z',
          purgeAfter: '2026-07-21T10:00:00.000Z',
        }),
      ),
    )

    const table = await screen.findByRole('table', { name: fr.site.clientsTableLabel })

    const alpha = within(within(table).getByRole('row', { name: /Atelier Alpha/ }))
    expect(alpha.getByText(fr.site.statusActive)).toBeVisible()
    expect(alpha.getByText(fr.site.eventsCell(1, 1))).toBeVisible()
    expect(alpha.getByText(fr.site.storageOf('1 Mo', '5 Go'))).toBeVisible()
    expect(
      alpha.getByText(formatDateTime('2026-07-04T22:15:00.000Z', 'fr') ?? 'unformatted'),
    ).toBeVisible()

    const beta = within(within(table).getByRole('row', { name: /Bureau Beta/ }))
    expect(beta.getByText(fr.site.statusSuspended)).toBeVisible()
    expect(beta.getByText(`2 Mo · ${fr.site.noCeiling}`)).toBeVisible()
    // No photograph has reached any of its albums yet: said, not left as an empty cell.
    expect(beta.getByText(fr.site.noPhotoYet)).toBeVisible()

    // Winding down outranks the suspension that came with it: it is what the operator must know.
    const gamma = within(within(table).getByRole('row', { name: /Cabinet Gamma/ }))
    expect(gamma.getByText(fr.site.statusOffboarding)).toBeVisible()
    expect(gamma.queryByText(fr.site.statusSuspended)).toBeNull()
  })

  it('links each client to its own page', async () => {
    openConsole('/admin/site', withClients(aSiteClient()))

    const link = await screen.findByRole('link', { name: 'Atelier Alpha' })

    expect(link).toHaveAttribute('href', `/admin/site/clients/${CLIENT_ID}`)
  })

  it('shows the occasion given at signup, whole on hover, and a dash for a client that has none', async () => {
    const occasion =
      `Mariage de Léa et Hugo, 120 invités, ${'une soirée qui dure '.repeat(10)}`.trim()
    openConsole(
      '/admin/site',
      withClients(
        aSiteClient({ signupNote: occasion }),
        aSiteClient({ id: OTHER_CLIENT_ID, name: 'Bureau Beta', signupNote: null }),
      ),
    )

    const table = await screen.findByRole('table', { name: fr.site.clientsTableLabel })
    expect(within(table).getByRole('columnheader', { name: fr.site.occasionColumn })).toBeVisible()

    // Two lines in the cell (the stylesheet clamps it); the whole of it in the tooltip.
    const alpha = within(within(table).getByRole('row', { name: /Atelier Alpha/ }))
    expect(alpha.getByText(occasion)).toHaveAttribute('title', occasion)

    const beta = within(within(table).getByRole('row', { name: /Bureau Beta/ }))
    expect(beta.getByText(fr.siteSignups.none)).toBeVisible()
  })

  it('reads the next page with the cursor the server gave, and keeps the rows already read', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: CLIENT_ID })
      .mockResolvedValueOnce({
        items: [aSiteClient({ id: OTHER_CLIENT_ID, name: 'Bureau Beta' })],
        next: null,
      })

    openConsole('/admin/site', consoleApi({ siteClients }))
    await userEvent.click(await screen.findByRole('button', { name: fr.site.more }))

    expect(await screen.findByRole('link', { name: 'Bureau Beta' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Atelier Alpha' })).toBeVisible()
    expect(siteClients).toHaveBeenLastCalledWith({ after: CLIENT_ID }, undefined)
    expect(screen.queryByRole('button', { name: fr.site.more })).toBeNull()
  })

  it('says the next page could not be read without taking away the rows already read', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: CLIENT_ID })
      .mockRejectedValueOnce(new ApiError(0, 'network'))

    openConsole('/admin/site', consoleApi({ siteClients }))
    await userEvent.click(await screen.findByRole('button', { name: fr.site.more }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    expect(screen.getByRole('link', { name: 'Atelier Alpha' })).toBeVisible()
  })
})

describe('sorting the clients', () => {
  const THIRD_CLIENT_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  // Three clients, and a value of its own in every column: a header wired to its neighbour's
  // column gives another order than the one it names.
  const alpha = aSiteClient({
    signupNote: 'Mariage',
    createdAt: '2026-06-03T10:00:00.000Z',
    usage: {
      eventCount: 1,
      liveEventCount: 0,
      memberCount: 2,
      usedBytes: 9_000_000,
      lastPhotoAt: '2026-07-04T22:15:00.000Z',
    },
  })
  const beta = aSiteClient({
    id: OTHER_CLIENT_ID,
    name: 'Bureau Beta',
    signupNote: 'Anniversaire',
    createdAt: '2026-06-02T10:00:00.000Z',
    suspendedAt: '2026-06-21T10:00:00.000Z',
    purgeAfter: '2026-07-21T10:00:00.000Z',
    usage: {
      eventCount: 2,
      liveEventCount: 0,
      memberCount: 3,
      usedBytes: 1_000_000,
      lastPhotoAt: null,
    },
  })
  const gamma = aSiteClient({
    id: THIRD_CLIENT_ID,
    name: 'Cabinet Gamma',
    signupNote: 'Soirée',
    createdAt: '2026-06-01T10:00:00.000Z',
    suspendedAt: '2026-06-21T10:00:00.000Z',
    usage: {
      eventCount: 3,
      liveEventCount: 0,
      memberCount: 1,
      usedBytes: 5_000_000,
      lastPhotoAt: '2026-12-20T22:15:00.000Z',
    },
  })
  const ALPHA = 'Atelier Alpha'
  const BETA = 'Bureau Beta'
  const GAMMA = 'Cabinet Gamma'

  const header = (name: string) => screen.getByRole('columnheader', { name })
  const press = (name: string) =>
    userEvent.click(within(header(name)).getByRole('button', { name }))
  const names = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent)

  it('puts the client that sent a photo last on top, then the other way round, and the ones with none last', async () => {
    openConsole('/admin/site', withClients(alpha, beta, gamma))
    await screen.findByRole('link', { name: 'Atelier Alpha' })

    await press(fr.site.lastPhotoColumn)
    expect(names()).toEqual(['Cabinet Gamma', 'Atelier Alpha', 'Bureau Beta'])
    expect(header(fr.site.lastPhotoColumn)).toHaveAttribute('aria-sort', 'descending')

    await press(fr.site.lastPhotoColumn)
    expect(names()).toEqual(['Atelier Alpha', 'Cabinet Gamma', 'Bureau Beta'])
    expect(header(fr.site.lastPhotoColumn)).toHaveAttribute('aria-sort', 'ascending')
  })

  it.each<[string, readonly string[]]>([
    [fr.site.clientColumn, [ALPHA, BETA, GAMMA]],
    [fr.site.occasionColumn, [BETA, ALPHA, GAMMA]],
    [fr.site.statusColumn, [BETA, GAMMA, ALPHA]],
    [fr.site.eventsColumn, [GAMMA, BETA, ALPHA]],
    [fr.site.membersColumn, [BETA, ALPHA, GAMMA]],
    [fr.site.storageColumn, [ALPHA, GAMMA, BETA]],
    [fr.site.lastPhotoColumn, [GAMMA, ALPHA, BETA]],
    // Sorted that way as it opens, so the press turns it round.
    [fr.site.createdColumn, [GAMMA, BETA, ALPHA]],
  ])('orders the rows by the column that was pressed: %s', async (column, order) => {
    openConsole('/admin/site', withClients(alpha, beta, gamma))
    await screen.findByRole('link', { name: ALPHA })

    await press(column)

    expect(names()).toEqual(order)
  })

  it('says which column it is sorted by, on that one alone', async () => {
    openConsole('/admin/site', withClients(alpha, beta, gamma))
    await screen.findByRole('link', { name: 'Atelier Alpha' })
    const columns = [
      fr.site.clientColumn,
      fr.site.occasionColumn,
      fr.site.statusColumn,
      fr.site.eventsColumn,
      fr.site.membersColumn,
      fr.site.storageColumn,
      fr.site.lastPhotoColumn,
      fr.site.createdColumn,
    ]
    const sorted = () =>
      screen
        .getAllByRole('columnheader')
        .filter((cell) => cell.hasAttribute('aria-sort'))
        .map((cell) => cell.textContent)

    expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(columns)
    // As it opens: the order the server lists them in.
    expect(sorted()).toEqual([fr.site.createdColumn])

    for (const column of columns) {
      await press(column)
      expect(sorted()).toEqual([column])
    }
  })

  it('reads the listing to its end before another order, so the last photo is the last of every client', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [alpha], next: CLIENT_ID })
      .mockResolvedValueOnce({ items: [beta], next: OTHER_CLIENT_ID })
      .mockResolvedValueOnce({ items: [gamma], next: null })
    openConsole('/admin/site', consoleApi({ siteClients }))
    await screen.findByRole('link', { name: 'Atelier Alpha' })
    expect(siteClients).toHaveBeenCalledTimes(1)

    await press(fr.site.lastPhotoColumn)

    await waitFor(() => expect(names()).toEqual(['Cabinet Gamma', 'Atelier Alpha', 'Bureau Beta']))
    expect(siteClients).toHaveBeenCalledTimes(3)
    expect(siteClients).toHaveBeenLastCalledWith({ after: OTHER_CLIENT_ID }, undefined)
    expect(screen.queryByRole('button', { name: fr.site.more })).toBeNull()
  })

  it('keeps the order of the server, and says so, until the last page is there', async () => {
    const last = deferred<SiteClientPageDto>()
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [alpha, beta], next: OTHER_CLIENT_ID })
      .mockReturnValueOnce(last.promise)
    openConsole('/admin/site', consoleApi({ siteClients }))
    await screen.findByRole('link', { name: ALPHA })

    // Pressed twice by somebody who saw nothing move: still the order they asked for, not its reverse.
    await press(fr.site.lastPhotoColumn)
    await press(fr.site.lastPhotoColumn)

    expect(names()).toEqual([ALPHA, BETA])
    expect(header(fr.site.createdColumn)).toHaveAttribute('aria-sort', 'descending')
    expect(header(fr.site.lastPhotoColumn)).not.toHaveAttribute('aria-sort')

    last.resolve({ items: [gamma], next: null })

    await waitFor(() => expect(names()).toEqual([GAMMA, ALPHA, BETA]))
    expect(header(fr.site.lastPhotoColumn)).toHaveAttribute('aria-sort', 'descending')
    expect(siteClients).toHaveBeenCalledTimes(2)
  })

  it('reads one page at a time, and none after a first page that is being read again', async () => {
    // A client is opened while the rest is on its way: the listing starts again from its first page,
    // and the page asked for before that belongs to a listing nobody is looking at any more.
    const stale = deferred<SiteClientPageDto>()
    const again = deferred<SiteClientPageDto>()
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [alpha], next: CLIENT_ID })
      .mockReturnValueOnce(stale.promise)
      .mockReturnValueOnce(again.promise)
      .mockResolvedValueOnce({ items: [beta, gamma], next: null })
    const api = consoleApi({
      siteClients,
      siteClientDefaults: vi.fn(async () => aSiteClientDefaults()),
      siteProvisionClient: vi.fn(async () => ({
        clientId: CLIENT_ID,
        invitation: aSiteInvitation({ delivery: 'mail' }),
      })),
    })
    openConsole('/admin/site', api)
    await userEvent.click(await screen.findByRole('button', { name: fr.site.newClient }))
    await userEvent.type(await screen.findByLabelText(fr.site.clientName), 'Atelier Omega')
    await userEvent.type(screen.getByLabelText(fr.site.ownerEmail), 'omega@example.com')
    await press(fr.site.lastPhotoColumn)
    expect(siteClients).toHaveBeenCalledTimes(2)

    await userEvent.click(screen.getByRole('button', { name: fr.site.createClient }))
    await screen.findByText(fr.site.clientCreated)
    expect(siteClients).toHaveBeenCalledTimes(3)

    // The page of the old listing ends first: the new first page is still being read.
    stale.resolve({ items: [gamma], next: OTHER_CLIENT_ID })
    await waitFor(() => expect(screen.getByRole('button', { name: fr.site.more })).toBeEnabled())
    expect(siteClients).toHaveBeenCalledTimes(3)

    again.resolve({ items: [alpha], next: CLIENT_ID })

    await waitFor(() => expect(names()).toEqual([GAMMA, ALPHA, BETA]))
    expect(siteClients).toHaveBeenCalledTimes(4)
    expect(siteClients).toHaveBeenLastCalledWith({ after: CLIENT_ID }, undefined)
  })

  it('reads no further page for the order the server already gives', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValue({ items: [alpha], next: CLIENT_ID })
    openConsole('/admin/site', consoleApi({ siteClients }))

    expect(await screen.findByRole('button', { name: fr.site.more })).toBeEnabled()
    expect(siteClients).toHaveBeenCalledTimes(1)
  })

  it('stops at a page it could not read, says so, and goes on to the end when asked', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [alpha], next: CLIENT_ID })
      .mockRejectedValueOnce(new ApiError(0, 'network'))
      .mockResolvedValueOnce({ items: [beta], next: OTHER_CLIENT_ID })
      .mockResolvedValueOnce({ items: [gamma], next: null })
    openConsole('/admin/site', consoleApi({ siteClients }))
    await screen.findByRole('link', { name: 'Atelier Alpha' })

    await press(fr.site.lastPhotoColumn)

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    await waitFor(() => expect(screen.getByRole('button', { name: fr.site.more })).toBeEnabled())
    expect(siteClients).toHaveBeenCalledTimes(2)
    // The latest photo of the clients read so far is not the latest photo: nothing claims it is.
    expect(header(fr.site.lastPhotoColumn)).not.toHaveAttribute('aria-sort')
    expect(header(fr.site.createdColumn)).toHaveAttribute('aria-sort', 'descending')

    await userEvent.click(screen.getByRole('button', { name: fr.site.more }))

    await waitFor(() => expect(names()).toEqual(['Cabinet Gamma', 'Atelier Alpha', 'Bureau Beta']))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})

describe('what the console prints', () => {
  it('prints only the fields it declares, whatever else an answer carries', async () => {
    // The server sends none of these (docs/SECURITY.md §18, and its contract sweep holds it to
    // that). This is the screen's own half: a row that did carry a slug or a caption, through a
    // server regression, is still not something the screen knows how to show.
    const planted = {
      ...aSiteClient(),
      slug: 'PLANTED-SLUG',
      joinCode: 'PLANTED-CODE',
      eventName: 'PLANTED-EVENT',
      caption: 'PLANTED-CAPTION',
      displayName: 'PLANTED-GUEST',
      contactEmail: 'planted@contact.example',
    }

    openConsole('/admin/site', withClients(planted))
    await screen.findByRole('table', { name: fr.site.clientsTableLabel })

    expect(document.body).not.toHaveTextContent(/PLANTED/)
    expect(document.body).not.toHaveTextContent('planted@contact.example')
  })

  it('draws no photograph and no video, and asks for nothing outside the operator’s namespace', async () => {
    const api = withClients(aSiteClient())

    const { container } = openConsole('/admin/site', api)
    await screen.findByRole('table', { name: fr.site.clientsTableLabel })

    expect(container.querySelectorAll('img, video, picture, canvas, audio')).toHaveLength(0)
    expect(callsOutsideTheConsole(api)).toEqual([])
  })
})

describe('opening a client', () => {
  const defaults = aSiteClientDefaults({
    maxEvents: 1,
    maxEventsPerPeriod: 6,
    maxTotalBytes: 5_000_000_000,
    maxRetentionDays: 30,
  })

  const openForm = async (api: Api) => {
    openConsole('/admin/site', api)
    await userEvent.click(await screen.findByRole('button', { name: fr.site.newClient }))
    return screen.findByRole('heading', { name: fr.site.newClientTitle })
  }

  const fill = async (name = 'Atelier Alpha', email = 'camille@example.com') => {
    await userEvent.type(screen.getByLabelText(fr.site.clientName), name)
    await userEvent.type(screen.getByLabelText(fr.site.ownerEmail), email)
  }

  const submit = () => userEvent.click(screen.getByRole('button', { name: fr.site.createClient }))

  it('starts the ceilings from what the box gives a new client, so the form shows what it would provision', async () => {
    const api = consoleApi({ siteClientDefaults: vi.fn(async () => defaults) })

    await openForm(api)

    expect(await screen.findByLabelText(fr.site.maxEvents)).toHaveValue('1')
    expect(screen.getByLabelText(fr.site.maxEventsPerPeriod)).toHaveValue('6')
    expect(screen.getByLabelText(fr.site.maxTotalGigabytes)).toHaveValue('5')
    expect(screen.getByLabelText(fr.site.maxRetentionDays)).toHaveValue('30')
    expect(screen.getByLabelText(fr.site.maxLiveDays)).toHaveValue('')
  })

  it('opens a client left at the defaults without naming a single ceiling, so the server applies its own', async () => {
    const api = consoleApi({ siteClientDefaults: vi.fn(async () => defaults) })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)

    await fill()
    await submit()

    await waitFor(() => expect(api.siteProvisionClient).toHaveBeenCalledTimes(1))
    expect(api.siteProvisionClient).toHaveBeenCalledWith({
      clientName: 'Atelier Alpha',
      ownerEmail: 'camille@example.com',
      locale: 'fr',
    })
  })

  it('sends the ceilings the operator changed, an emptied one as null, and the language of the invitation', async () => {
    const api = consoleApi({ siteClientDefaults: vi.fn(async () => defaults) })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)

    await fill()
    await userEvent.clear(screen.getByLabelText(fr.site.maxEvents))
    await userEvent.type(screen.getByLabelText(fr.site.maxEvents), '2')
    await userEvent.clear(screen.getByLabelText(fr.site.maxRetentionDays))
    await userEvent.selectOptions(screen.getByLabelText(fr.site.inviteLanguage), 'de')
    await submit()

    await waitFor(() => expect(api.siteProvisionClient).toHaveBeenCalledTimes(1))
    expect(api.siteProvisionClient).toHaveBeenCalledWith({
      clientName: 'Atelier Alpha',
      ownerEmail: 'camille@example.com',
      locale: 'de',
      ceilings: { maxEvents: 2, maxRetentionDays: null },
    })
  })

  it('names a box that is not a number, and sends nothing', async () => {
    const api = consoleApi({ siteClientDefaults: vi.fn(async () => defaults) })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)

    await fill()
    await userEvent.clear(screen.getByLabelText(fr.site.maxEvents))
    await userEvent.type(screen.getByLabelText(fr.site.maxEvents), 'beaucoup')
    await submit()

    expect(await screen.findByText(fr.site.notANumber)).toBeVisible()
    expect(api.siteProvisionClient).not.toHaveBeenCalled()
  })

  it('tells the operator the invitation went by mail, to the address they typed, and lists the client again', async () => {
    const api = consoleApi({
      siteClientDefaults: vi.fn(async () => defaults),
      siteProvisionClient: vi.fn(async () => ({
        clientId: CLIENT_ID,
        invitation: aSiteInvitation({ delivery: 'mail' }),
      })),
    })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)

    await fill('Atelier Alpha', 'camille@example.com')
    await submit()

    expect(await screen.findByText(fr.site.clientCreated)).toBeVisible()
    expect(screen.getByText(fr.site.invitationMailed('camille@example.com'))).toBeVisible()
    expect(screen.queryByRole('heading', { name: fr.site.newClientTitle })).toBeNull()
    await waitFor(() => expect(api.siteClients).toHaveBeenCalledTimes(2))
  })

  it('hands the operator the link, once, when no mail went out, and drops it when the box is closed', async () => {
    const clipboard = { writeText: vi.fn(async () => undefined) }
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
    const api = consoleApi({
      siteClientDefaults: vi.fn(async () => defaults),
      siteProvisionClient: vi.fn(async () => ({
        clientId: CLIENT_ID,
        invitation: aLinkInvitation('https://photos.example.test/invite/UN-JETON'),
      })),
    })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)
    await fill()
    await submit()

    expect(await screen.findByText(fr.site.invitationLinkTitle)).toBeVisible()
    expect(screen.getByText('https://photos.example.test/invite/UN-JETON')).toBeVisible()

    // Shown, never opened and never kept: not a link to press, not in storage, not in the address.
    expect(document.querySelector('a[href*="UN-JETON"]')).toBeNull()
    expect(screen.queryByRole('link', { name: /UN-JETON/ })).toBeNull()
    expect(JSON.stringify({ ...localStorage })).not.toContain('UN-JETON')
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('UN-JETON')
    expect(window.location.href).not.toContain('UN-JETON')

    await userEvent.click(screen.getByRole('button', { name: fr.site.copyLink }))
    await waitFor(() =>
      expect(clipboard.writeText).toHaveBeenCalledWith(
        'https://photos.example.test/invite/UN-JETON',
      ),
    )

    await userEvent.click(screen.getByRole('button', { name: fr.app.close }))

    expect(screen.queryByText('https://photos.example.test/invite/UN-JETON')).toBeNull()
  })

  it('says the copy failed, and leaves the link on screen, when the browser refuses it (WEB-HOST-02)', async () => {
    const clipboard = {
      writeText: vi.fn(() => Promise.reject(new DOMException('denied', 'NotAllowedError'))),
    }
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true })
    const api = consoleApi({
      siteClientDefaults: vi.fn(async () => defaults),
      siteProvisionClient: vi.fn(async () => ({
        clientId: CLIENT_ID,
        invitation: aLinkInvitation('https://photos.example.test/invite/UN-JETON'),
      })),
    })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)
    await fill()
    await submit()
    await screen.findByText(fr.site.invitationLinkTitle)

    await userEvent.click(screen.getByRole('button', { name: fr.site.copyLink }))

    expect(await screen.findByText(fr.site.linkCopyFailed)).toBeVisible()
    expect(screen.getByText('https://photos.example.test/invite/UN-JETON')).toBeVisible()
  })

  it('prints no link when the invitation went by mail, even if an answer carried one it should not have', async () => {
    // The server sends a link only where no mail went out. A mail delivery that carries one is a
    // server regression, and the screen does not turn it into something to copy and paste.
    const api = consoleApi({
      siteClientDefaults: vi.fn(async () => defaults),
      siteProvisionClient: vi.fn(async () => ({
        clientId: CLIENT_ID,
        // The type cannot hold a mail delivery with a link: this is the answer of a server that regressed.
        invitation: {
          ...aSiteInvitation({ delivery: 'mail' }),
          link: 'https://photos.example.test/invite/PLANTED-TOKEN',
        } as unknown as OperatorInvitationDto,
      })),
    })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)
    await fill()
    await submit()

    await screen.findByText(fr.site.clientCreated)

    expect(screen.queryByText(fr.site.invitationLinkTitle)).toBeNull()
    expect(document.body).not.toHaveTextContent(/PLANTED-TOKEN|https?:\/\//)
  })

  describe('the invitation link that exists nowhere else (H10)', () => {
    const NAME = 'Atelier Alpha'

    /** The box with no mail, a client just opened: the link is on screen, with the client's own link beside it. */
    const withLinkOnScreen = async (invitation: OperatorInvitationDto) => {
      const api = consoleApi({
        siteClientDefaults: vi.fn(async () => defaults),
        siteProvisionClient: vi.fn(async () => ({ clientId: CLIENT_ID, invitation })),
        siteClients: vi.fn(async () => ({ items: [aSiteClient({ name: NAME })], next: null })),
      })
      await openForm(api)
      await screen.findByLabelText(fr.site.maxEvents)
      await fill(NAME)
      await submit()
      await screen.findByText(fr.site.clientCreated)
      return api
    }

    const prompt = () => screen.findByRole('dialog', { name: fr.site.linkLeaveTitle })

    /** The link under "Client ouvert", the one the operator follows to look at what they just made. */
    const clientLink = () =>
      within(screen.getByRole('region', { name: fr.site.clientCreated })).getByRole('link', {
        name: NAME,
      })

    it('asks before following the link to the client, and says what is lost', async () => {
      await withLinkOnScreen(aLinkInvitation('https://photos.example.test/invite/UN-JETON'))

      await userEvent.click(clientLink())

      const dialog = await prompt()
      expect(within(dialog).getByText(fr.site.linkLeaveHint)).toBeVisible()
      // Still here, with the link on screen to copy.
      expect(screen.getByText('https://photos.example.test/invite/UN-JETON')).toBeVisible()
    })

    it('keeps the link on screen when the operator stays', async () => {
      await withLinkOnScreen(aLinkInvitation('https://photos.example.test/invite/UN-JETON'))
      await userEvent.click(clientLink())

      await userEvent.click(
        within(await prompt()).getByRole('button', { name: fr.site.linkLeaveStay }),
      )

      expect(screen.getByText('https://photos.example.test/invite/UN-JETON')).toBeVisible()
      expect(screen.queryByRole('heading', { level: 1, name: NAME })).toBeNull()
    })

    it('opens the client when the operator leaves anyway', async () => {
      await withLinkOnScreen(aLinkInvitation('https://photos.example.test/invite/UN-JETON'))
      await userEvent.click(clientLink())

      await userEvent.click(
        within(await prompt()).getByRole('button', { name: fr.site.linkLeaveGo }),
      )

      expect(await screen.findByRole('heading', { level: 1, name: NAME })).toBeVisible()
    })

    it('asks nothing once the box has been closed, the operator having passed the link on', async () => {
      await withLinkOnScreen(aLinkInvitation('https://photos.example.test/invite/UN-JETON'))
      await userEvent.click(screen.getByRole('button', { name: fr.app.close }))

      // The section goes with the box; the client is still in the table below.
      await userEvent.click(await screen.findByRole('link', { name: NAME }))

      expect(await screen.findByRole('heading', { level: 1, name: NAME })).toBeVisible()
    })

    it('asks nothing when the invitation went by mail, since there is nothing to lose', async () => {
      await withLinkOnScreen(aSiteInvitation({ delivery: 'mail' }))

      await userEvent.click(clientLink())

      expect(await screen.findByRole('heading', { level: 1, name: NAME })).toBeVisible()
    })

    it('has the browser ask as well when the tab is closed, while the link is the only copy', async () => {
      await withLinkOnScreen(aLinkInvitation('https://photos.example.test/invite/UN-JETON'))

      const closing = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(closing)

      expect(closing.defaultPrevented).toBe(true)
    })
  })

  it('asks the operator to confirm themselves when the server says so, and opens the client on that confirmation', async () => {
    const siteProvisionClient = vi
      .fn<Api['siteProvisionClient']>()
      .mockRejectedValueOnce(stepUpRequired())
      .mockResolvedValue({ clientId: CLIENT_ID, invitation: aSiteInvitation() })
    const api = consoleApi({
      siteClientDefaults: vi.fn(async () => defaults),
      siteProvisionClient,
    })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)
    await fill()
    await submit()

    const prompt = await screen.findByRole('dialog', { name: fr.site.stepUpTitle })
    await userEvent.type(within(prompt).getByLabelText(fr.auth.password), 'le mot de passe')
    await userEvent.type(within(prompt).getByLabelText(fr.auth.secondFactorCode), '123456')
    await userEvent.click(within(prompt).getByRole('button', { name: fr.auth.stepUpSubmit }))

    expect(await screen.findByText(fr.site.clientCreated)).toBeVisible()
    expect(api.stepUp).toHaveBeenCalledWith('le mot de passe', { code: '123456' })
    expect(siteProvisionClient).toHaveBeenCalledTimes(2)
  })

  it('keeps the form, with what was typed, and the server’s sentence when it refuses the name', async () => {
    const api = consoleApi({
      siteClientDefaults: vi.fn(async () => defaults),
      siteProvisionClient: vi.fn(async () => {
        throw new ApiError(400, 'clientName.empty')
      }),
    })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)
    // A blank name is the server's to refuse: the browser's "required" lets a space through.
    await fill(' ')
    await submit()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(fr.errors['clientName.empty'])
    expect(screen.getByLabelText(fr.site.ownerEmail)).toHaveValue('camille@example.com')
  })

  it('says it could not read the defaults, with a retry, rather than showing a form of blanks', async () => {
    const siteClientDefaults = vi
      .fn<Api['siteClientDefaults']>()
      .mockRejectedValueOnce(new ApiError(500, 'server.unexpected'))
      .mockResolvedValue(defaults)
    const api = consoleApi({ siteClientDefaults })
    openConsole('/admin/site', api)

    await userEvent.click(await screen.findByRole('button', { name: fr.site.newClient }))
    const failure = await screen.findByText(fr.app.loadFailed)
    expect(screen.queryByLabelText(fr.site.maxEvents)).toBeNull()

    await userEvent.click(
      within(failure.closest('[role="alert"]') as HTMLElement).getByRole('button', {
        name: fr.app.retry,
      }),
    )

    expect(await screen.findByLabelText(fr.site.maxEvents)).toHaveValue('1')
  })

  it('reads the clients again from the first page once one is opened, and drops the rows of the old read', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: CLIENT_ID })
      .mockResolvedValueOnce({
        items: [aSiteClient({ id: OTHER_CLIENT_ID, name: 'Bureau Beta' })],
        next: null,
      })
      .mockResolvedValue({ items: [aSiteClient({ name: 'Atelier Alpha 2' })], next: CLIENT_ID })
    const api = consoleApi({ siteClients, siteClientDefaults: vi.fn(async () => defaults) })
    openConsole('/admin/site', api)
    await userEvent.click(await screen.findByRole('button', { name: fr.site.more }))
    await screen.findByRole('link', { name: 'Bureau Beta' })

    await userEvent.click(screen.getByRole('button', { name: fr.site.newClient }))
    await screen.findByLabelText(fr.site.maxEvents)
    await fill('Atelier Omega', 'omega@example.com')
    await submit()

    expect(await screen.findByRole('link', { name: 'Atelier Alpha 2' })).toBeVisible()
    expect(screen.queryByRole('link', { name: 'Bureau Beta' })).toBeNull()
  })

  it('forgets a refusal of the next page once the listing is read again from its first page', async () => {
    const siteClients = vi
      .fn<Api['siteClients']>()
      .mockResolvedValueOnce({ items: [aSiteClient()], next: CLIENT_ID })
      .mockRejectedValueOnce(new ApiError(0, 'network'))
      .mockResolvedValue({ items: [aSiteClient({ name: 'Atelier Alpha 2' })], next: null })
    const api = consoleApi({ siteClients, siteClientDefaults: vi.fn(async () => defaults) })
    openConsole('/admin/site', api)
    await userEvent.click(await screen.findByRole('button', { name: fr.site.more }))
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)

    await userEvent.click(screen.getByRole('button', { name: fr.site.newClient }))
    await screen.findByLabelText(fr.site.maxEvents)
    await fill('Atelier Omega', 'omega@example.com')
    await submit()

    expect(await screen.findByRole('link', { name: 'Atelier Alpha 2' })).toBeVisible()
    expect(screen.queryByText(fr.errors.network)).toBeNull()
  })

  it('closes the form without opening anything when the operator cancels', async () => {
    const api = consoleApi({ siteClientDefaults: vi.fn(async () => defaults) })
    await openForm(api)
    await screen.findByLabelText(fr.site.maxEvents)

    await userEvent.click(screen.getByRole('button', { name: fr.app.cancel }))

    expect(screen.queryByRole('heading', { name: fr.site.newClientTitle })).toBeNull()
    expect(api.siteProvisionClient).not.toHaveBeenCalled()
  })
})

describe('the button that would drop the only copy of a link', () => {
  it('waits while the invitation link is on screen, and is back once the box is closed', async () => {
    const api = consoleApi({
      siteClientDefaults: vi.fn(async () => aSiteClientDefaults()),
      siteProvisionClient: vi.fn(async () => ({
        clientId: CLIENT_ID,
        invitation: aLinkInvitation('https://photos.example.test/invite/UN-JETON'),
      })),
    })
    openConsole('/admin/site', api)
    await userEvent.click(await screen.findByRole('button', { name: fr.site.newClient }))
    await userEvent.type(await screen.findByLabelText(fr.site.clientName), 'Atelier Alpha')
    await userEvent.type(screen.getByLabelText(fr.site.ownerEmail), 'camille@example.com')
    await userEvent.click(screen.getByRole('button', { name: fr.site.createClient }))
    await screen.findByText(fr.site.invitationLinkTitle)

    expect(screen.getByRole('button', { name: fr.site.newClient })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: fr.app.close }))

    expect(screen.getByRole('button', { name: fr.site.newClient })).toBeEnabled()
  })
})
