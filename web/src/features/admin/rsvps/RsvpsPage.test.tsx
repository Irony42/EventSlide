import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Outlet, Route, Routes } from 'react-router-dom'
import { ApiError } from '../../../lib/http'
import { fr } from '../../../lib/i18n/fr'
import type { Api } from '../../../lib/api/client'
import type { RsvpDto, RsvpListResponseDto } from '../../../lib/api/dto'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import {
  aGuestInviteHost,
  anAbout,
  aHousehold,
  anEventDto,
  anRsvp,
  anRsvpStats,
  aRsvpSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { RsvpsPage } from './RsvpsPage'

const text = fr.rsvp.list
const host = fr.rsvp.host
const plain = (sentence: string): string => sentence.replaceAll(String.fromCodePoint(0x00a0), ' ')

const lea = anRsvp({
  id: 'r-lea',
  name: 'Léa Martin',
  answer: 'yes',
  adults: 2,
  kids: 1,
  diet: 'Sans gluten',
  message: 'On a hâte',
  updatedAt: '2026-11-22T17:30:00.000Z',
})
const tom = anRsvp({
  id: 'r-tom',
  name: 'Tom Durand',
  answer: 'maybe',
  adults: 1,
  kids: 0,
  updatedAt: '2026-11-22T16:00:00.000Z',
})
const ana = anRsvp({
  id: 'r-ana',
  name: 'Ana Lopez',
  answer: 'no',
  adults: 1,
  kids: 0,
  updatedAt: '2026-11-22T15:00:00.000Z',
})

const STATS = anRsvpStats({
  yes: { responses: 1, people: 3, adults: 2, kids: 1 },
  maybe: { responses: 1, people: 1 },
  no: { responses: 1 },
})

const list = (overrides: Partial<RsvpListResponseDto> = {}): RsvpListResponseDto => ({
  rsvpForm: aRsvpSettings({ enabled: true, state: 'open' }),
  rsvps: [lea, tom, ana],
  stats: STATS,
  unseen: 0,
  rsvpDigest: false,
  ...overrides,
})

const answering = (response: RsvpListResponseDto, extra: Partial<Api> = {}): Api =>
  fakeApi({ rsvps: vi.fn(async () => response), ...extra })

const render = (api: Api) =>
  renderWithProviders(<RsvpsPage />, {
    api,
    route: '/admin/events/camille-et-sacha/rsvps',
    path: '/admin/events/:slug/rsvps',
  })

const signal = (type: string): void => {
  act(() => FakeEventSource.latest('the page').emitSignal(type))
}

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the replies page: reading', () => {
  it('says how many people come, with the replies behind it, the "peut-être" and the refusals', async () => {
    render(answering(list()))

    const tiles = await screen.findByRole('group', { name: text.tilesLabel })
    expect(within(tiles).getByRole('button', { name: new RegExp(text.tileYes) })).toHaveTextContent(
      '31 réponse · 2 adultes, 1 enfant',
    )
    expect(
      within(tiles).getByRole('button', { name: new RegExp(text.tileMaybe) }),
    ).toHaveTextContent('1 réponse · 1 personne')
    expect(within(tiles).getByRole('button', { name: new RegExp(text.tileNo) })).toHaveTextContent(
      '11 réponse',
    )
    expect(screen.getByText(/3 personnes attendues/)).toBeInTheDocument()
  })

  it('says the line under the title: how many replies, the deadline', async () => {
    render(
      answering(
        list({ rsvpForm: aRsvpSettings({ enabled: true, state: 'open', deadline: '2026-12-01' }) }),
      ),
    )

    expect(await screen.findByText('3 réponses · date limite le 1er décembre')).toBeInTheDocument()
  })

  it('lists every reply with its answer, people, diet, note and when it came', async () => {
    render(answering(list()))

    const table = await screen.findByRole('table')
    const row = within(table).getByRole('row', { name: /Léa Martin/ })
    expect(within(row).getByText(text.answerYes)).toBeInTheDocument()
    expect(within(row).getByText('2 + 1 enf.')).toBeInTheDocument()
    expect(within(row).getByText('Sans gluten')).toBeInTheDocument()
    expect(within(row).getByText('On a hâte')).toBeInTheDocument()
    expect(within(table).getByRole('row', { name: /Ana Lopez/ })).toHaveTextContent(text.answerNo)
  })

  it('has no "peut-être" tile, tab or column of people when the form does not ask them', async () => {
    const settings = aRsvpSettings({ enabled: true, state: 'open' })
    render(
      answering(
        list({
          rsvpForm: {
            ...settings,
            form: {
              ...settings.form,
              maybe: false,
              partySize: { enabled: false, max: 1 },
              diet: false,
            },
          },
          rsvps: [lea, ana],
        }),
      ),
    )

    await screen.findByRole('table')
    expect(
      screen.queryByRole('button', { name: new RegExp(text.tileMaybe) }),
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: new RegExp(`^${text.tabMaybe}`) }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: text.colPeople })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: text.colDiet })).not.toBeInTheDocument()
  })

  it('says when no reply has come yet, and that it will show up by itself', async () => {
    render(answering(list({ rsvps: [], stats: anRsvpStats() })))

    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument()
    expect(screen.getByText(text.emptyBody)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('sends the host to the settings when replies are not asked yet', async () => {
    render(answering(list({ rsvps: [], stats: anRsvpStats(), rsvpForm: aRsvpSettings() })))

    expect(await screen.findByText(text.emptyOff)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: text.settings })[0]).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/invitations',
    )
  })

  it('says the load failed, with a way to try again', async () => {
    const rsvps = vi.fn().mockRejectedValueOnce(ApiError.network()).mockResolvedValue(list())
    const user = userEvent.setup()
    render(fakeApi({ rsvps }))

    await user.click(await screen.findByRole('button', { name: 'Réessayer' }))

    expect(await screen.findByRole('table')).toBeInTheDocument()
  })

  it('is the owner’s: a moderator is told so and shown nothing', async () => {
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps, getEvent: vi.fn(async () => anEventDto({ role: 'moderator' })) }))

    expect(await screen.findByText(fr.guestInvite.host.ownerOnly)).toBeInTheDocument()
    expect(rsvps).not.toHaveBeenCalled()
  })

  it('links to the spreadsheet', async () => {
    render(answering(list()))

    expect(await screen.findByRole('link', { name: text.export })).toHaveAttribute(
      'href',
      '/api/events/camille-et-sacha/rsvps/export?view=all',
    )
  })

  it('says the day the replies are erased, in the invitation’s zone', async () => {
    render(
      answering(
        list({
          rsvpForm: aRsvpSettings({
            enabled: true,
            state: 'open',
            erasedAt: '2027-01-11T22:30:00.000Z',
          }),
        }),
        {
          guestInvite: vi.fn(async () => ({
            guestInvite: aGuestInviteHost({ timeZone: 'Asia/Tokyo' }),
          })),
        },
      ),
    )

    expect(await screen.findByText(host.erasedOn('12 janvier 2027'))).toBeInTheDocument()
  })
})

describe('the replies page: filtering', () => {
  it('shows the replies of a tab, with how many each holds', async () => {
    const user = userEvent.setup()
    render(answering(list()))
    const tabs = await screen.findByRole('group', { name: text.tabsLabel })

    expect(within(tabs).getByRole('button', { name: /Toutes\s*3/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(within(tabs).getByRole('button', { name: new RegExp(`^${text.tabMaybe}`) }))

    const table = screen.getByRole('table')
    expect(within(table).getByText('Tom Durand')).toBeInTheDocument()
    expect(within(table).queryByText('Léa Martin')).not.toBeInTheDocument()
  })

  it('opens a tab from the tile of the same answer', async () => {
    const user = userEvent.setup()
    render(answering(list()))

    const tiles = await screen.findByRole('group', { name: text.tilesLabel })
    await user.click(within(tiles).getByRole('button', { name: new RegExp(text.tileNo) }))

    const table = screen.getByRole('table')
    expect(within(table).getByText('Ana Lopez')).toBeInTheDocument()
    expect(within(table).queryByText('Tom Durand')).not.toBeInTheDocument()
  })

  it('searches a name', async () => {
    const user = userEvent.setup()
    render(answering(list()))

    await user.type(await screen.findByRole('searchbox', { name: text.searchLabel }), 'lopez')

    expect(within(screen.getByRole('table')).queryByText('Léa Martin')).not.toBeInTheDocument()
    expect(within(screen.getByRole('table')).getByText('Ana Lopez')).toBeInTheDocument()
  })

  it('says nothing matches', async () => {
    const user = userEvent.setup()
    render(answering(list()))

    await user.type(await screen.findByRole('searchbox', { name: text.searchLabel }), 'zzz')

    expect(screen.getByText(text.noneHere)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows twelve rows, then the others on request', async () => {
    const user = userEvent.setup()
    const many: RsvpDto[] = Array.from({ length: 15 }, (_, i) =>
      anRsvp({
        id: `r-${i}`,
        name: `Invité ${String(i).padStart(2, '0')}`,
        updatedAt: '2026-11-22T10:00:00.000Z',
      }),
    )
    render(answering(list({ rsvps: many })))

    await screen.findByRole('table')
    expect(screen.getAllByRole('row')).toHaveLength(13)
    expect(screen.getByText(text.rowsOf(12, 15))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: text.showMore(3) }))

    expect(screen.getAllByRole('row')).toHaveLength(16)
  })

  it('shows every match of a search, not only the first twelve', async () => {
    const user = userEvent.setup()
    const many: RsvpDto[] = Array.from({ length: 15 }, (_, i) =>
      anRsvp({
        id: `r-${i}`,
        name: `Invité ${String(i).padStart(2, '0')}`,
        updatedAt: '2026-11-22T10:00:00.000Z',
      }),
    )
    render(answering(list({ rsvps: many })))

    await user.type(await screen.findByRole('searchbox', { name: text.searchLabel }), 'invité')

    expect(screen.getAllByRole('row')).toHaveLength(16)
  })

  it('says the last replies, newest first', async () => {
    render(answering(list()))

    await screen.findByRole('table')
    const items = within(
      screen.getByRole('heading', { name: text.latestTitle }).closest('section')!,
    )
      .getAllByRole('listitem')
      .map((item) => item.textContent)
    expect(items).toEqual([
      'Léa Martin vient à 3',
      'Tom Durand viendra peut-être',
      'Ana Lopez ne vient pas',
    ])
  })
})

describe('the replies page: working on a reply', () => {
  it('opens one reply in full, with who it came from', async () => {
    const user = userEvent.setup()
    render(answering(list()))

    await user.click(await screen.findByRole('button', { name: 'Léa Martin' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('2 adultes, 1 enfant')).toBeInTheDocument()
    expect(within(dialog).getByText('Sans gluten')).toBeInTheDocument()
    expect(within(dialog).getByText('On a hâte')).toBeInTheDocument()
    expect(dialog).toHaveTextContent(plain(text.sourceOpen))
  })

  it('changes a reply with the form of the guest, filled in, and reads the list again', async () => {
    const user = userEvent.setup()
    const updateRsvp = vi.fn(async () => ({ rsvp: lea }))
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps, updateRsvp }))
    await user.click(await screen.findByRole('button', { name: 'Léa Martin' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: text.edit }),
    )

    const form = await screen.findByRole('dialog', { name: text.formEditTitle })
    expect(within(form).getByLabelText(new RegExp(`^${text.formName}`))).toHaveValue('Léa Martin')
    await user.clear(within(form).getByLabelText(new RegExp(`^${text.formDiet}`)))
    await user.type(within(form).getByLabelText(new RegExp(`^${text.formDiet}`)), 'Végétarien')
    await user.click(within(form).getByRole('button', { name: text.formSave }))

    await waitFor(() => expect(updateRsvp).toHaveBeenCalledTimes(1))
    expect(updateRsvp).toHaveBeenCalledWith('camille-et-sacha', 'r-lea', {
      name: 'Léa Martin',
      answer: 'yes',
      adults: 2,
      kids: 1,
      diet: 'Végétarien',
      message: 'On a hâte',
    })
    await waitFor(() => expect(rsvps).toHaveBeenCalledTimes(2))
  })

  it('adds a reply received by phone, asking what the host’s form asks', async () => {
    const user = userEvent.setup()
    const addRsvp = vi.fn(async () => ({ rsvp: lea }))
    render(fakeApi({ rsvps: vi.fn(async () => list()), addRsvp }))

    await user.click(await screen.findByRole('button', { name: text.add }))
    const form = await screen.findByRole('dialog', { name: text.formAddTitle })
    expect(within(form).getByRole('button', { name: text.formSave })).toBeDisabled()
    await user.type(within(form).getByLabelText(new RegExp(`^${text.formName}`)), 'Paul Petit')
    await user.click(within(form).getByLabelText(text.answerYes))
    await user.click(within(form).getByRole('button', { name: text.formSave }))

    await waitFor(() => expect(addRsvp).toHaveBeenCalledTimes(1))
    expect(addRsvp).toHaveBeenCalledWith('camille-et-sacha', {
      name: 'Paul Petit',
      answer: 'yes',
      adults: 1,
      kids: 0,
      diet: null,
      message: null,
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('does not offer the "peut-être", the people nor the diet when the form does not ask them', async () => {
    const user = userEvent.setup()
    const settings = aRsvpSettings({ enabled: true, state: 'open' })
    render(
      answering(
        list({
          rsvpForm: {
            ...settings,
            form: {
              ...settings.form,
              maybe: false,
              partySize: { enabled: false, max: 1 },
              diet: false,
            },
          },
        }),
      ),
    )

    await user.click(await screen.findByRole('button', { name: text.add }))

    const form = await screen.findByRole('dialog', { name: text.formAddTitle })
    expect(within(form).queryByLabelText(text.answerMaybe)).not.toBeInTheDocument()
    await user.click(within(form).getByLabelText(text.answerYes))
    expect(within(form).queryByLabelText(new RegExp(`^${text.formAdults}`))).not.toBeInTheDocument()
    expect(within(form).queryByLabelText(new RegExp(`^${text.formDiet}`))).not.toBeInTheDocument()
  })

  it('says why a reply was refused, and keeps the form open', async () => {
    const user = userEvent.setup()
    const addRsvp = vi.fn().mockRejectedValue(new ApiError(409, 'rsvp.tooMany'))
    render(fakeApi({ rsvps: vi.fn(async () => list()), addRsvp }))
    await user.click(await screen.findByRole('button', { name: text.add }))
    const form = await screen.findByRole('dialog', { name: text.formAddTitle })
    await user.type(within(form).getByLabelText(new RegExp(`^${text.formName}`)), 'Paul')
    await user.click(within(form).getByLabelText(text.answerNo))

    await user.click(within(form).getByRole('button', { name: text.formSave }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(fr.errors['rsvp.tooMany'])
    expect(screen.getByRole('dialog', { name: text.formAddTitle })).toBeInTheDocument()
  })

  it('deletes a reply after asking, and reads the list again', async () => {
    const user = userEvent.setup()
    const deleteRsvp = vi.fn(async () => undefined)
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps, deleteRsvp }))
    await user.click(await screen.findByRole('button', { name: 'Ana Lopez' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: text.remove }),
    )

    const confirm = await screen.findByRole('dialog', {
      name: text.deleteTitle('Ana Lopez'),
    })
    expect(deleteRsvp).not.toHaveBeenCalled()
    await user.click(within(confirm).getByRole('button', { name: text.deleteYes }))

    await waitFor(() => expect(deleteRsvp).toHaveBeenCalledWith('camille-et-sacha', 'r-ana'))
    await waitFor(() => expect(rsvps).toHaveBeenCalledTimes(2))
  })

  it('keeps the reply when the host changes their mind', async () => {
    const user = userEvent.setup()
    const deleteRsvp = vi.fn(async () => undefined)
    render(fakeApi({ rsvps: vi.fn(async () => list()), deleteRsvp }))
    await user.click(await screen.findByRole('button', { name: 'Ana Lopez' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: text.remove }),
    )

    await user.click(
      within(await screen.findByRole('dialog', { name: text.deleteTitle('Ana Lopez') })).getByRole(
        'button',
        { name: fr.app.cancel },
      ),
    )

    expect(deleteRsvp).not.toHaveBeenCalled()
  })

  const openDelete = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
    await user.click(await screen.findByRole('button', { name }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: text.remove }),
    )
    await user.click(
      within(await screen.findByRole('dialog', { name: text.deleteTitle(name) })).getByRole(
        'button',
        { name: text.deleteYes },
      ),
    )
  }

  it('says why a deletion failed, in the detail the host is back on, not behind a shut modal', async () => {
    const user = userEvent.setup()
    const deleteRsvp = vi.fn().mockRejectedValue(new ApiError(409, 'rsvp.inviteRequired'))
    render(fakeApi({ rsvps: vi.fn(async () => list()), deleteRsvp }))

    await openDelete(user, 'Ana Lopez')

    const dialog = await screen.findByRole('dialog', { name: 'Ana Lopez' })
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      fr.errors['rsvp.inviteRequired'],
    )
  })

  it('takes a reply that is already gone for a deletion done: the dialog closes and the list is read again', async () => {
    const user = userEvent.setup()
    const deleteRsvp = vi.fn().mockRejectedValue(new ApiError(404, 'rsvp.notFound'))
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps, deleteRsvp }))

    await openDelete(user, 'Ana Lopez')

    await waitFor(() => expect(rsvps).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows in the form, and reads the list again, when the reply being changed is already gone', async () => {
    const user = userEvent.setup()
    const updateRsvp = vi.fn().mockRejectedValue(new ApiError(404, 'rsvp.notFound'))
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps, updateRsvp }))
    await user.click(await screen.findByRole('button', { name: 'Léa Martin' }))
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: text.edit }),
    )
    const form = await screen.findByRole('dialog', { name: text.formEditTitle })

    await user.click(within(form).getByRole('button', { name: text.formSave }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(fr.errors['rsvp.notFound'])
    await waitFor(() => expect(rsvps).toHaveBeenCalledTimes(2))
  })

  it('is read-only on an archived event, except for erasing: no add, no change, but a delete', async () => {
    const user = userEvent.setup()
    render(answering(list(), { getEvent: vi.fn(async () => anEventDto({ status: 'archived' })) }))

    expect(await screen.findByRole('button', { name: text.add })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Ana Lopez' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('button', { name: text.edit })).toBeDisabled()
    expect(within(dialog).getByRole('button', { name: text.remove })).toBeEnabled()
  })

  it('erases a reply of an archived event', async () => {
    const user = userEvent.setup()
    const deleteRsvp = vi.fn(async () => undefined)
    render(
      fakeApi({
        rsvps: vi.fn(async () => list()),
        deleteRsvp,
        getEvent: vi.fn(async () => anEventDto({ status: 'archived' })),
      }),
    )

    await openDelete(user, 'Ana Lopez')

    await waitFor(() => expect(deleteRsvp).toHaveBeenCalledWith('camille-et-sacha', 'r-ana'))
  })
})

describe('the replies page: closing and reopening', () => {
  it('closes the replies and says so, then reopens them', async () => {
    const user = userEvent.setup()
    let held = aRsvpSettings({ enabled: true, state: 'open' })
    const closed = aRsvpSettings({
      enabled: true,
      state: 'closed',
      closedAt: '2026-11-23T10:00:00.000Z',
      closesAt: '2099-01-01T00:00:00.000Z',
    })
    const closeRsvps = vi.fn(async () => ({ rsvpForm: (held = closed) }))
    const reopenRsvps = vi.fn(async () => ({
      rsvpForm: (held = aRsvpSettings({ enabled: true, state: 'open' })),
    }))
    render(
      fakeApi({
        rsvps: vi.fn(async () => list({ rsvpForm: held })),
        closeRsvps,
        reopenRsvps,
      }),
    )

    await user.click(await screen.findByRole('button', { name: host.closeAction }))
    expect(await screen.findByText(/réponses fermées/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: host.reopenAction }))

    await waitFor(() => expect(screen.queryByText(/réponses fermées/)).not.toBeInTheDocument())
    expect(closeRsvps).toHaveBeenCalledWith('camille-et-sacha')
    expect(reopenRsvps).toHaveBeenCalledWith('camille-et-sacha')
  })

  it('does not lose a reply that arrives while the replies are being closed', async () => {
    const user = userEvent.setup()
    let release: () => void = () => undefined
    const closing = new Promise<void>((resolve) => {
      release = resolve
    })
    const closed = aRsvpSettings({
      enabled: true,
      state: 'closed',
      closedAt: '2026-11-23T10:00:00.000Z',
      closesAt: '2099-01-01T00:00:00.000Z',
    })
    const late = anRsvp({ id: 'r-late', name: 'Nina Roux' })
    let landed = false
    const rsvps = vi.fn(async () =>
      list({
        rsvpForm: landed ? closed : aRsvpSettings({ enabled: true, state: 'open' }),
        rsvps: landed ? [lea, late] : [lea],
      }),
    )
    const closeRsvps = vi.fn(async () => {
      await closing
      landed = true
      return { rsvpForm: closed }
    })
    render(fakeApi({ rsvps, closeRsvps }))
    await user.click(await screen.findByRole('button', { name: host.closeAction }))
    await waitFor(() => expect(closeRsvps).toHaveBeenCalled())

    // The reply is in while the close is on its way, and the stream says so.
    signal('rsvp.changed')
    release()

    expect(await screen.findByText('Nina Roux')).toBeInTheDocument()
    expect(screen.getByText(/réponses fermées/)).toBeInTheDocument()
  })

  it('says why the act failed', async () => {
    const user = userEvent.setup()
    render(
      fakeApi({
        rsvps: vi.fn(async () => list()),
        closeRsvps: vi.fn().mockRejectedValue(new ApiError(409, 'rsvp.inviteRequired')),
      }),
    )

    await user.click(await screen.findByRole('button', { name: host.closeAction }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors['rsvp.inviteRequired'])
  })

  it('offers no button to a window closed by its deadline, and says to move the date', async () => {
    render(
      answering(
        list({
          rsvpForm: aRsvpSettings({
            enabled: true,
            state: 'closed',
            closedAt: null,
            deadline: '2026-11-01',
            closesAt: '2026-11-02T00:00:00.000Z',
          }),
        }),
      ),
    )

    expect(await screen.findByText(plain(host.closedByDate))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: host.closeAction })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: host.reopenAction })).not.toBeInTheDocument()
  })

  it('offers no button to reopen a window the host closed after the deadline went by', async () => {
    render(
      answering(
        list({
          rsvpForm: aRsvpSettings({
            enabled: true,
            state: 'closed',
            closedAt: '2026-10-30T10:00:00.000Z',
            deadline: '2026-11-01',
            closesAt: '2026-11-02T00:00:00.000Z',
          }),
        }),
      ),
    )

    expect(await screen.findByText(plain(host.reopenNeedsDate))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: host.reopenAction })).not.toBeInTheDocument()
  })

  it('does not close an archived event’s replies', async () => {
    render(answering(list(), { getEvent: vi.fn(async () => anEventDto({ status: 'archived' })) }))

    expect(await screen.findByRole('button', { name: host.closeAction })).toBeDisabled()
  })
})

describe('the replies page: live', () => {
  it('reads the list again when the stream says the replies changed, once for a burst', async () => {
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps }))
    await screen.findByRole('table')
    expect(rsvps).toHaveBeenCalledTimes(1)

    signal('rsvp.changed')
    signal('rsvp.changed')
    signal('rsvp.changed')

    await waitFor(() => expect(rsvps).toHaveBeenCalledTimes(2))
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect(rsvps).toHaveBeenCalledTimes(2)
  })

  it('shows a reply that arrives while the page is open', async () => {
    const rsvps = vi
      .fn()
      .mockResolvedValueOnce(list({ rsvps: [lea] }))
      .mockResolvedValue(list({ rsvps: [lea, anRsvp({ id: 'r-new', name: 'Nina Roux' })] }))
    render(fakeApi({ rsvps }))
    await screen.findByRole('table')
    expect(screen.queryByText('Nina Roux')).not.toBeInTheDocument()

    signal('rsvp.changed')

    expect(await screen.findByText('Nina Roux')).toBeInTheDocument()
  })

  it('does not read again for a signal about something else', async () => {
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps }))
    await screen.findByRole('table')

    signal('photo.uploaded')
    await new Promise((resolve) => setTimeout(resolve, 700))

    expect(rsvps).toHaveBeenCalledTimes(1)
  })

  it('reads at once when the stream comes back from a drop', async () => {
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps }))
    await screen.findByRole('table')

    act(() => FakeEventSource.latest('the page').emitOpen())
    act(() => FakeEventSource.latest('the page').emitDrop())
    act(() => FakeEventSource.latest('the page').emitOpen())

    await waitFor(() => expect(rsvps.mock.calls.length).toBeGreaterThanOrEqual(2))
  })

  it('marks the replies seen when it shows some the host had not, then reads again so what was marked is shown', async () => {
    const markRsvpsSeen = vi.fn(async () => undefined)
    const rsvps = vi
      .fn()
      .mockResolvedValueOnce(list({ unseen: 2 }))
      .mockResolvedValue(
        list({ unseen: 0, rsvps: [lea, tom, ana, anRsvp({ id: 'r-n', name: 'Nina Roux' })] }),
      )
    render(fakeApi({ rsvps, markRsvpsSeen }))

    await waitFor(() => expect(markRsvpsSeen).toHaveBeenCalledWith('camille-et-sacha'))
    expect(await screen.findByText('Nina Roux')).toBeInTheDocument()
    expect(markRsvpsSeen).toHaveBeenCalledTimes(1)
  })

  it('marks nothing seen when there is nothing new', async () => {
    const markRsvpsSeen = vi.fn(async () => undefined)
    render(fakeApi({ rsvps: vi.fn(async () => list({ unseen: 0 })), markRsvpsSeen }))
    await screen.findByRole('table')

    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(markRsvpsSeen).not.toHaveBeenCalled()
  })

  it('goes on when marking seen fails: the page is still the replies', async () => {
    const markRsvpsSeen = vi.fn().mockRejectedValue(ApiError.network())
    render(fakeApi({ rsvps: vi.fn(async () => list({ unseen: 1 })), markRsvpsSeen }))

    expect(await screen.findByRole('table')).toBeInTheDocument()
    await waitFor(() => expect(markRsvpsSeen).toHaveBeenCalled())
    expect(screen.getByRole('table')).toBeInTheDocument()
  })
})

describe('the replies page: the menu’s badge', () => {
  it('tells the layout to read the event again once the replies are marked seen', async () => {
    const refresh = vi.fn()
    renderWithProviders(
      <Routes>
        <Route element={<Outlet context={{ refresh }} />}>
          <Route path="/admin/events/:slug/rsvps" element={<RsvpsPage />} />
        </Route>
      </Routes>,
      {
        api: fakeApi({ rsvps: vi.fn(async () => list({ unseen: 2 })) }),
        route: '/admin/events/camille-et-sacha/rsvps',
      },
    )
    await screen.findByRole('table')

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1))
  })

  it('does not tell the layout when marking seen failed', async () => {
    const refresh = vi.fn()
    renderWithProviders(
      <Routes>
        <Route element={<Outlet context={{ refresh }} />}>
          <Route path="/admin/events/:slug/rsvps" element={<RsvpsPage />} />
        </Route>
      </Routes>,
      {
        api: fakeApi({
          rsvps: vi.fn(async () => list({ unseen: 2 })),
          markRsvpsSeen: vi.fn().mockRejectedValue(ApiError.network()),
        }),
        route: '/admin/events/camille-et-sacha/rsvps',
      },
    )
    await screen.findByRole('table')

    await new Promise((resolve) => setTimeout(resolve, 100))

    expect(refresh).not.toHaveBeenCalled()
  })
})

describe('the replies page: what it owes the host', () => {
  it('says the refresh failed and keeps the figures it had', async () => {
    const rsvps = vi.fn().mockResolvedValueOnce(list()).mockRejectedValue(ApiError.network())
    render(fakeApi({ rsvps }))
    await screen.findByRole('table')

    signal('rsvp.changed')

    expect(await screen.findByRole('status')).toHaveTextContent(fr.errors.network)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('Léa Martin')).toBeInTheDocument()
  })

  it('judges the deadline by a clock that moves: a page left open past it says so', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    try {
      vi.setSystemTime(new Date('2026-11-23T10:00:00.000Z'))
      render(
        answering(
          list({
            rsvpForm: aRsvpSettings({
              enabled: true,
              state: 'closed',
              closedAt: '2026-11-22T10:00:00.000Z',
              deadline: '2026-11-23',
              closesAt: '2026-11-23T12:00:00.000Z',
            }),
          }),
        ),
      )
      expect(await screen.findByRole('button', { name: host.reopenAction })).toBeInTheDocument()

      await act(async () => {
        vi.setSystemTime(new Date('2026-11-23T12:30:00.000Z'))
        await vi.advanceTimersByTimeAsync(60_000)
      })

      expect(screen.queryByRole('button', { name: host.reopenAction })).not.toBeInTheDocument()
      expect(screen.getByText(plain(host.reopenNeedsDate))).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('finds "Chloé" by "chloe", whatever the case', async () => {
    const user = userEvent.setup()
    render(answering(list({ rsvps: [anRsvp({ id: 'r-c', name: 'Chloé Dupont' }), lea] })))

    await user.type(await screen.findByRole('searchbox', { name: text.searchLabel }), 'CHLOE')

    expect(within(screen.getByRole('table')).getByText('Chloé Dupont')).toBeInTheDocument()
    expect(within(screen.getByRole('table')).queryByText('Léa Martin')).not.toBeInTheDocument()
  })

  it('keeps the table’s roles, which the card layout would otherwise lose', async () => {
    render(answering(list()))

    const table = await screen.findByRole('table')
    expect(within(table).getAllByRole('columnheader').length).toBeGreaterThanOrEqual(5)
    expect(within(table).getAllByRole('rowheader')).toHaveLength(3)
    expect(within(table).getAllByRole('cell').length).toBeGreaterThan(10)
    expect(within(table).getAllByRole('rowgroup')).toHaveLength(2)
  })

  it('says each part of the bar in its unit, in the legend and to a screen reader', async () => {
    render(answering(list()))

    const bar = await screen.findByRole('img', { name: /Répartition des réponses/ })
    expect(bar.getAttribute('aria-label')).toBe(
      fr.rsvp.list.barSummary(
        [
          fr.rsvp.list.legendItem(text.tileYes, 3, 'personnes'),
          fr.rsvp.list.legendItem(text.tileMaybe, 1, 'personne'),
          fr.rsvp.list.legendItem(text.tileNo, 1, 'réponse'),
        ].join(', '),
      ),
    )
    expect(screen.getAllByText(/personnes/).length).toBeGreaterThan(0)
  })

  it('reads again once, not twice, when the stream first opens, and not as a reconnection', async () => {
    const rsvps = vi.fn(async () => list())
    render(fakeApi({ rsvps }))
    await screen.findByRole('table')
    expect(rsvps).toHaveBeenCalledTimes(1)

    act(() => FakeEventSource.latest('the page').emitOpen())

    await waitFor(() => expect(rsvps).toHaveBeenCalledTimes(2))
    await new Promise((resolve) => setTimeout(resolve, 700))
    expect(rsvps).toHaveBeenCalledTimes(2)
  })
})

describe('the replies page: a read that left before the act', () => {
  it('ends on the closed state when an older read lands after the act’s answer', async () => {
    const user = userEvent.setup()
    const open = aRsvpSettings({ enabled: true, state: 'open' })
    const closed = aRsvpSettings({
      enabled: true,
      state: 'closed',
      closedAt: '2026-11-23T10:00:00.000Z',
      closesAt: '2099-01-01T00:00:00.000Z',
    })
    let held = open
    let release: () => void = () => undefined
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    const rsvps = vi
      .fn()
      .mockImplementationOnce(async () => list({ rsvpForm: open }))
      .mockImplementationOnce(async () => {
        const answer = list({ rsvpForm: open })
        await slow
        return answer
      })
      .mockImplementation(async () => list({ rsvpForm: held }))
    const closeRsvps = vi.fn(async () => ({ rsvpForm: (held = closed) }))
    render(fakeApi({ rsvps, closeRsvps }))
    await screen.findByRole('table')
    signal('rsvp.changed')
    await waitFor(() => expect(rsvps).toHaveBeenCalledTimes(2))

    await user.click(screen.getByRole('button', { name: host.closeAction }))
    await waitFor(() => expect(closeRsvps).toHaveBeenCalled())
    release()

    expect(await screen.findByText(/réponses fermées/)).toBeInTheDocument()
    await waitFor(() => expect(rsvps.mock.calls.length).toBeGreaterThanOrEqual(3))
    expect(screen.getByText(/réponses fermées/)).toBeInTheDocument()
  })
})

describe('the replies page: a newer read wins over the act’s answer', () => {
  it('shows the replies open again when another tab reopened them after this one closed them', async () => {
    const user = userEvent.setup()
    const open = aRsvpSettings({ enabled: true, state: 'open' })
    const closed = aRsvpSettings({
      enabled: true,
      state: 'closed',
      closedAt: '2026-11-23T10:00:00.000Z',
      closesAt: '2099-01-01T00:00:00.000Z',
    })
    let held = open
    const rsvps = vi.fn(async () => list({ rsvpForm: held }))
    const closeRsvps = vi.fn(async () => ({ rsvpForm: (held = closed) }))
    render(fakeApi({ rsvps, closeRsvps }))
    await user.click(await screen.findByRole('button', { name: host.closeAction }))
    expect(await screen.findByText(/réponses fermées/)).toBeInTheDocument()

    held = open
    signal('rsvp.changed')

    await waitFor(() => expect(screen.queryByText(/réponses fermées/)).not.toBeInTheDocument())
  })
})

describe('the replies page: the guest list (lot 3)', () => {
  const martin = aHousehold({ id: 'h-1', name: 'Famille Martin', places: 4 })
  const roux = aHousehold({
    id: 'h-2',
    name: 'Famille Roux',
    places: 2,
    reply: { id: 'r-x', answer: 'yes', people: 2 },
  })

  it('leads to the guest list, and counts the households without a reply in a tile of their own', async () => {
    render(
      answering(list({ stats: anRsvpStats({ noReply: { households: 2, places: 7 } }) }), {
        households: vi.fn(async () => ({ households: [martin] })),
      }),
    )

    expect(await screen.findByRole('link', { name: text.guests })).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/rsvps/guests',
    )
    const tile = screen.getByRole('link', { name: new RegExp(text.tileNoReply) })
    expect(tile).toHaveAttribute('href', '/admin/events/camille-et-sacha/rsvps/guests')
    expect(tile).toHaveTextContent('2')
    expect(tile).toHaveTextContent(plain(text.tileNoReplyDetail('2 foyers', 7)))
  })

  it('has no such tile when nobody is waited for', async () => {
    render(answering(list()))

    await screen.findByRole('group', { name: text.tilesLabel })
    expect(
      screen.queryByRole('link', { name: new RegExp(text.tileNoReply) }),
    ).not.toBeInTheDocument()
  })

  it('files a reply under a household without a reply, and detaches it', async () => {
    const user = userEvent.setup()
    const fileRsvpUnderHousehold = vi.fn(async () => ({ rsvp: lea }))
    const rsvps = vi
      .fn()
      .mockResolvedValueOnce(list())
      .mockResolvedValue(list({ rsvps: [{ ...lea, householdId: 'h-1' }, tom, ana] }))
    render(
      fakeApi({
        rsvps,
        fileRsvpUnderHousehold,
        households: vi.fn(async () => ({ households: [martin, roux] })),
      }),
    )

    await user.click(await screen.findByRole('button', { name: 'Léa Martin' }))
    const dialog = await screen.findByRole('dialog')
    const choice = within(dialog).getByRole('combobox', { name: text.detailHousehold })
    expect(within(choice).queryByRole('option', { name: 'Famille Roux' })).not.toBeInTheDocument()
    await user.selectOptions(choice, 'Famille Martin')
    await user.click(within(dialog).getByRole('button', { name: text.detailHouseholdFile }))

    await waitFor(() =>
      expect(fileRsvpUnderHousehold).toHaveBeenCalledWith('camille-et-sacha', 'r-lea', 'h-1'),
    )
    expect(await within(dialog).findByText('Famille Martin')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: text.detailHouseholdUnfile }))
    await waitFor(() =>
      expect(fileRsvpUnderHousehold).toHaveBeenLastCalledWith('camille-et-sacha', 'r-lea', null),
    )
  })

  it('offers nothing to file under while there is no list', async () => {
    const user = userEvent.setup()
    render(answering(list()))

    await user.click(await screen.findByRole('button', { name: 'Léa Martin' }))

    expect(
      within(await screen.findByRole('dialog')).queryByRole('combobox', {
        name: text.detailHousehold,
      }),
    ).not.toBeInTheDocument()
  })

  it('says why a filing was refused', async () => {
    const user = userEvent.setup()
    const refusing = vi.fn(async () => {
      throw new ApiError(409, 'household.alreadyAnswered')
    })
    render(
      fakeApi({
        rsvps: vi.fn(async () => list()),
        fileRsvpUnderHousehold: refusing,
        households: vi.fn(async () => ({ households: [martin] })),
      }),
    )

    await user.click(await screen.findByRole('button', { name: 'Léa Martin' }))
    const dialog = await screen.findByRole('dialog')
    await user.selectOptions(within(dialog).getByRole('combobox'), 'Famille Martin')
    await user.click(within(dialog).getByRole('button', { name: text.detailHouseholdFile }))

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      plain(fr.errors['household.alreadyAnswered']),
    )
  })
})

describe('the replies page: coming from the guest list', () => {
  it('opens the drawer of the reply the guest list leads to, once', async () => {
    renderWithProviders(<RsvpsPage />, {
      api: answering(list()),
      route: '/admin/events/camille-et-sacha/rsvps?reply=r-lea',
      path: '/admin/events/:slug/rsvps',
    })

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Léa Martin' })).toBeInTheDocument()
    // Opened once: closed by the host, it stays closed when the replies are read again.
    const user = userEvent.setup()
    await user.click(
      within(dialog).getByRole('button', { name: new RegExp(`^${text.closeDetail}$`) }),
    )
    signal('rsvp.changed')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('opens nothing for a reply that is not there', async () => {
    renderWithProviders(<RsvpsPage />, {
      api: answering(list()),
      route: '/admin/events/camille-et-sacha/rsvps?reply=r-nobody',
      path: '/admin/events/:slug/rsvps',
    })

    await screen.findByRole('table')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('the daily summary by e-mail (spec 32, R2)', () => {
  const digest = fr.rsvp.digest
  const boxName = new RegExp(digest.label.replace(/[()]/g, String.raw`\$&`), 'i')
  const mailing = (hostMail: boolean) =>
    vi.fn(async () =>
      anAbout({
        features: {
          siteAdmin: false,
          forgotPassword: hostMail,
          hostMail,
          signup: 'off',
          customSlugs: true,
          slugSuffix: 'none',
        },
      }),
    )
  const renderWith = (extra: Partial<Api> = {}, response = list(), hostMail = true) =>
    render(answering(response, { about: mailing(hostMail), ...extra }))

  it('is not offered on a box that writes no mail to its hosts', async () => {
    renderWith({}, list(), false)

    await screen.findByRole('table')
    expect(screen.queryByRole('checkbox', { name: boxName })).toBeNull()
  })

  it('is offered, unticked, and ticking it saves at once for this event', async () => {
    const setRsvpDigest = vi.fn(async () => undefined)
    renderWith({ setRsvpDigest })
    const user = userEvent.setup()

    const box = await screen.findByRole('checkbox', { name: boxName })
    await waitFor(() => expect(box).toBeEnabled())
    expect(box).not.toBeChecked()
    await user.click(box)

    await waitFor(() => expect(setRsvpDigest).toHaveBeenCalledWith('camille-et-sacha', true))
    await waitFor(() => expect(box).toBeChecked())
  })

  it('shows it ticked when the owner ticked it, and unticking saves too', async () => {
    const setRsvpDigest = vi.fn(async () => undefined)
    renderWith({ setRsvpDigest }, list({ rsvpDigest: true }))
    const user = userEvent.setup()

    const box = await screen.findByRole('checkbox', { name: boxName })
    await waitFor(() => expect(box).toBeEnabled())
    expect(box).toBeChecked()
    await user.click(box)

    await waitFor(() => expect(setRsvpDigest).toHaveBeenCalledWith('camille-et-sacha', false))
  })

  it('is greyed, with the reason, when the account turned the replies e-mails off', async () => {
    renderWith({
      mailPreferences: vi.fn(async () => ({ rsvp: false, event: true, available: true })),
    })

    const box = await screen.findByRole('checkbox', { name: boxName })
    await waitFor(() => expect(box).toBeDisabled())
    expect(screen.getByText(digest.offByAccount)).toBeInTheDocument()
  })

  it('says so when the choice could not be saved, and leaves the box as it was', async () => {
    const setRsvpDigest = vi.fn(async () => {
      throw new ApiError(500, 'server.error')
    })
    renderWith({ setRsvpDigest })
    const user = userEvent.setup()

    const box = await screen.findByRole('checkbox', { name: boxName })
    await waitFor(() => expect(box).toBeEnabled())
    await user.click(box)

    expect(await screen.findByRole('alert')).toHaveTextContent(digest.failed)
    expect(box).not.toBeChecked()
  })

  it('is not switchable until the account answered, then is', async () => {
    let answer: (value: { rsvp: boolean; event: boolean; available: boolean }) => void = () => {}
    const waiting = new Promise<{ rsvp: boolean; event: boolean; available: boolean }>(
      (resolve) => {
        answer = resolve
      },
    )
    renderWith({ mailPreferences: vi.fn(() => waiting) })

    const box = await screen.findByRole('checkbox', { name: boxName })
    expect(box).toBeDisabled()

    answer({ rsvp: true, event: true, available: true })
    await waitFor(() => expect(box).toBeEnabled())
  })

  it('ignores a second press while it saves, and stays enabled so the focus is kept', async () => {
    let finish: () => void = () => {}
    const setRsvpDigest = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    renderWith({ setRsvpDigest })
    const user = userEvent.setup()
    const box = await screen.findByRole('checkbox', { name: boxName })
    await waitFor(() => expect(box).toBeEnabled())

    await user.click(box)
    await user.click(box)

    expect(setRsvpDigest).toHaveBeenCalledTimes(1)
    expect(box).toBeEnabled()
    expect(box.closest('[aria-busy="true"]')).not.toBeNull()
    finish()
    await waitFor(() => expect(box.closest('[aria-busy="true"]')).toBeNull())
  })
})
