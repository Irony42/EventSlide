import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Api } from '../../../lib/api/client'
import type { EventDto, PreparationItemDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import {
  aPreparation,
  anEventDto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { ApiError } from '../../../lib/http'
import { EventRoutes } from '../testing/eventRoutes'

/**
 * « Préparer » as the list (spec 41), the bar at the head of each line's page, and what the menu says of both:
 * everything is drawn from the server's answer, the host's words go to the server and the list reads again.
 */

const line = (
  key: PreparationItemDto['key'],
  state: PreparationItemDto['state'],
  more: Partial<PreparationItemDto> = {},
): PreparationItemDto => ({
  key,
  group: key === 'print' || key === 'rehearsal' || key === 'moderator' ? 'dayOf' : 'essentials',
  state,
  doneAt: null,
  optional: key === 'moderator' || key === 'rsvps',
  ...more,
})

const render = (page: string, api: Api) =>
  renderWithProviders(<EventRoutes />, {
    api,
    route: '/admin/events/camille-et-sacha' + page,
  })

const draftApi = (overrides: Partial<Api> = {}, event: Partial<EventDto> = {}) =>
  fakeApi({
    getEvent: vi.fn(async () => anEventDto({ status: 'draft', ...event })),
    ...overrides,
  })

const lineOf = async (key: string): Promise<HTMLElement> => {
  await screen.findByRole('heading', { level: 1, name: fr.preparation.title })
  const item = await vi.waitFor(() => {
    const found = document.querySelector<HTMLElement>(`[data-key="${key}"]`)
    if (found === null) throw new Error(`no line ${key}`)
    return found
  })
  return item
}

describe('« Préparer », the list', () => {
  it('draws three cards, the lines in each, and marks the next step', async () => {
    const api = draftApi({ preparation: vi.fn(async () => aPreparation()) })
    render('/before', api)

    await lineOf('schedule')
    for (const group of ['essentials', 'invite', 'dayOf'] as const) {
      expect(
        screen.getByRole('heading', { level: 2, name: fr.preparation.groups[group] }),
      ).toBeVisible()
    }
    expect(document.querySelectorAll('[data-key]').length).toBe(7)
    expect(document.querySelector('[data-next="true"]')).toHaveAttribute('data-key', 'schedule')
  })

  it('says what was chosen on a done line, and why on a line to do', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('moderation', 'done'), line('print', 'todo')],
          nextKey: 'print',
        }),
      ),
    })
    render('/before', api)

    expect(
      within(await lineOf('moderation')).getByText(fr.preparation.chosen.moderationManual),
    ).toBeVisible()
    expect(within(await lineOf('print')).getByText(fr.preparation.why.print)).toBeVisible()
  })

  it('records the host word from the line', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({ items: [line('moderation', 'todo')], nextKey: 'moderation' }),
      ),
    })
    render('/before', api)

    await userEvent.click(
      within(await lineOf('moderation')).getByRole('button', {
        name: fr.preparation.keepModeration,
      }),
    )

    expect(api.acknowledgePreparation).toHaveBeenCalledWith('camille-et-sacha', 'moderation')
  })

  it('offers no word on a line that is not to be agreed to, nor on a line already done', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('print', 'todo'), line('appearance', 'done')],
          nextKey: 'print',
        }),
      ),
    })
    render('/before', api)

    await lineOf('print')
    expect(
      screen.queryByRole('button', { name: new RegExp('^' + fr.preparation.keepAppearance) }),
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: new RegExp('^' + fr.preparation.keepModeration) }),
    ).toBeNull()
  })

  it('offers to take the word back only while the invitation is off', async () => {
    const declined = line('invitations', 'done', { declinedAt: '2026-12-01T10:00:00.000Z' })
    const off = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({ items: [declined, line('rsvps', 'hidden')], nextKey: null }),
      ),
    })
    const view = render('/before', off)
    await userEvent.click(await screen.findByRole('button', { name: fr.preparation.undo }))
    expect(off.retractPreparation).toHaveBeenCalledWith('camille-et-sacha', 'invitations')
    view.unmount()

    const on = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({ items: [declined, line('rsvps', 'todo')], nextKey: 'rsvps' }),
      ),
    })
    render('/before', on)
    await lineOf('invitations')
    expect(screen.queryByRole('button', { name: fr.preparation.undo })).toBeNull()
  })

  it('folds what is done, and unfolds it again', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('appearance', 'done'), line('print', 'todo')],
          nextKey: 'print',
        }),
      ),
    })
    render('/before', api)
    await lineOf('appearance')

    await userEvent.click(screen.getByRole('button', { name: fr.preparation.fold }))
    expect(document.querySelector('[data-key="appearance"]')).toBeNull()
    expect(document.querySelector('[data-key="print"]')).not.toBeNull()

    await userEvent.click(screen.getByRole('button', { name: fr.preparation.unfold }))
    expect(document.querySelector('[data-key="appearance"]')).not.toBeNull()
  })

  it('stays readable once the doors are open, without the host words, with the rehearsal link', async () => {
    const api = fakeApi({
      getEvent: vi.fn(async () => anEventDto({ status: 'live' })),
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('moderation', 'todo'), line('rehearsal', 'todo')],
          nextKey: 'moderation',
        }),
      ),
    })
    render('/before', api)

    await vi.waitFor(() => expect(document.body.textContent).toContain(fr.preparation.liveNote))
    await lineOf('moderation')
    expect(
      screen.queryByRole('button', { name: new RegExp('^' + fr.preparation.keepModeration) }),
    ).toBeNull()
    expect(
      screen
        .getAllByRole('link', { name: fr.preparation.testLink })
        .map((link) => link.getAttribute('href')),
    ).toContain('/admin/events/camille-et-sacha/test')
    expect(screen.queryByText(fr.preparation.count(0, 6))).toBeNull()
  })

  it('is the moment list, not the checklist, for a moderator', async () => {
    const api = draftApi({}, { role: 'moderator' })
    render('/before', api)

    await screen.findByRole('navigation', { name: fr.eventMenu.label })
    expect(screen.queryByRole('heading', { level: 1, name: fr.preparation.title })).toBeNull()
    expect(api.preparation).not.toHaveBeenCalled()
  })
})

describe('« Préparer », what the list says of itself', () => {
  it('says so when the list cannot be read, instead of staying empty', async () => {
    const api = draftApi({
      preparation: vi.fn(() => Promise.reject(new ApiError(500, 'internal'))),
    })
    render('/before', api)

    expect(
      await screen.findByRole('heading', { level: 1, name: fr.preparation.title }),
    ).toBeVisible()
    expect(await screen.findByText(fr.errors.unknown)).toBeVisible()
  })

  it('says so when a word could not be recorded, and keeps the list', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({ items: [line('moderation', 'todo')], nextKey: 'moderation' }),
      ),
      acknowledgePreparation: vi.fn(() => Promise.reject(new ApiError(500, 'internal'))),
    })
    render('/before', api)

    await userEvent.click(
      within(await lineOf('moderation')).getByRole('button', {
        name: fr.preparation.keepModeration,
      }),
    )

    expect(await screen.findByRole('alert')).toBeVisible()
    expect(document.querySelector('[data-key="moderation"]')).not.toBeNull()
  })

  it('gives the evening’s date and how far it is, only the date once it has passed, nothing when none', async () => {
    const dated = async (startsAt: string | null) => {
      const api = draftApi({}, { startsAt })
      const view = render('/before', api)
      await lineOf('schedule')
      const text = document.querySelector('main, body')?.textContent ?? ''
      view.unmount()
      return text
    }

    expect(await dated('2099-06-07T16:00:00.000Z')).toMatch(/dans \d+ jours/)
    const past = await dated('2020-06-07T16:00:00.000Z')
    expect(past).toContain('7 juin')
    expect(past).not.toMatch(/dans \d+ jours/)
    expect(await dated(null)).not.toContain('juin')
  })

  it('says when a group is advised, from when, and when it is done', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('schedule', 'done'), line('print', 'todo'), line('moderator', 'todo')],
          groups: [
            { key: 'essentials', advisedFrom: null, advisedNow: false },
            { key: 'invite', advisedFrom: null, advisedNow: true },
            { key: 'dayOf', advisedFrom: '2099-06-07T12:00:00.000Z', advisedNow: false },
          ],
          nextKey: 'print',
        }),
      ),
    })
    render('/before', api)
    await lineOf('print')

    const group = (key: string) => document.querySelector<HTMLElement>('[data-group="' + key + '"]')
    expect(group('essentials')).toHaveTextContent(fr.preparation.groupDone)
    expect(group('dayOf')).toHaveTextContent(fr.preparation.from('7 juin'))
    expect(group('dayOf')).not.toHaveTextContent(fr.preparation.groupNow)
  })

  it('says now on a group advised now with a line to do', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('print', 'todo')],
          groups: [
            { key: 'essentials', advisedFrom: null, advisedNow: false },
            { key: 'invite', advisedFrom: null, advisedNow: false },
            { key: 'dayOf', advisedFrom: null, advisedNow: true },
          ],
          nextKey: 'print',
        }),
      ),
    })
    render('/before', api)
    await lineOf('print')

    expect(document.querySelector('[data-group="dayOf"]')).toHaveTextContent(
      fr.preparation.groupNow,
    )
  })

  it('shows the rehearsal in its three states, in words, and an optional line as such', async () => {
    const rehearsal = async (more: Partial<PreparationItemDto>) => {
      const api = draftApi({
        preparation: vi.fn(async () =>
          aPreparation({
            items: [line('rehearsal', 'todo', more), line('moderator', 'todo')],
            nextKey: 'rehearsal',
          }),
        ),
      })
      const view = render('/before', api)
      const row = await lineOf('rehearsal')
      const text = row.textContent ?? ''
      const optional = within(await lineOf('moderator')).queryByText(fr.preparation.optional)
      view.unmount()
      return { text, optional }
    }

    const none = await rehearsal({})
    expect(none.text).toContain(fr.preparation.chips.wallNotYet)
    expect(none.text).toContain(fr.preparation.chips.photoNotYet)
    expect(none.optional).not.toBeNull()
    const half = await rehearsal({ wallSeenAt: '2026-12-02T10:00:00.000Z' })
    expect(half.text).toContain(fr.preparation.chips.wallOpen)
    expect(half.text).toContain(fr.preparation.chips.photoNotYet)
    expect(half.text).toContain(fr.preparation.resume)
    const done = await rehearsal({ state: 'done', doneAt: '2026-12-02T10:30:00.000Z' })
    expect(done.text).toContain(fr.preparation.chips.photoSeen)
    expect(done.text).toContain(fr.preparation.edit)
  })
})

describe('the bar at the head of a line page', () => {
  it('says where the line stands, with the way back and the word, and the next line', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('moderation', 'todo'), line('print', 'todo')],
          nextKey: 'moderation',
          doneCount: 0,
          requiredCount: 2,
        }),
      ),
    })
    render('/settings', api)

    const bar = await screen.findByTestId('prepare-bar')
    expect(
      within(bar).getByRole('link', { name: new RegExp(fr.eventMenu.moments.before) }),
    ).toHaveAttribute('href', '/admin/events/camille-et-sacha/before')
    expect(
      within(bar).getByRole('button', { name: new RegExp('^' + fr.preparation.keepModeration) }),
    ).toBeVisible()
    expect(
      within(bar).getByRole('link', { name: new RegExp(fr.preparation.lines.print) }),
    ).toHaveAttribute('href', '/admin/events/camille-et-sacha/print')
  })

  it('says a line is done, and offers no word on it', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('appearance', 'done'), line('print', 'todo')],
          nextKey: 'print',
          doneCount: 1,
          requiredCount: 2,
        }),
      ),
    })
    render('/appearance', api)

    const bar = await screen.findByTestId('prepare-bar')
    expect(bar).toHaveTextContent(fr.preparation.lines.appearance)
    expect(bar.textContent).toContain(
      fr.preparation.barDone(fr.preparation.count(1, 2), fr.preparation.lines.appearance),
    )
    expect(within(bar).queryByRole('button')).toBeNull()
  })

  it('takes one line on a phone above the cards, and there only (spec 54, 5.15)', async () => {
    const lines = () =>
      vi.fn(async () =>
        aPreparation({
          items: [line('appearance', 'todo'), line('print', 'todo')],
          nextKey: 'print',
          doneCount: 0,
          requiredCount: 2,
        }),
      )
    const cards = render('/print', draftApi({ preparation: lines() }))
    const short = await screen.findByTestId('prepare-bar')
    expect(short).toHaveAttribute('data-compact')
    // The short form is for the eye: the whole sentence stays for a screen reader.
    expect(within(short).getByText(fr.preparation.count(0, 2))).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    expect(short.textContent).toContain(
      fr.preparation.barTodo(fr.preparation.count(0, 2), fr.preparation.lines.print),
    )
    cards.unmount()

    render('/appearance', draftApi({ preparation: lines() }))
    expect(await screen.findByTestId('prepare-bar')).not.toHaveAttribute('data-compact')
  })

  it('is not on a page that is no line, nor for a moderator, nor once the doors are open', async () => {
    const lines = () => vi.fn(async () => aPreparation())
    const first = render('/stats', draftApi({ preparation: lines() }))
    await screen.findByText('stats page')
    expect(screen.queryByTestId('prepare-bar')).toBeNull()
    first.unmount()

    const live = fakeApi({
      getEvent: vi.fn(async () => anEventDto({ status: 'live' })),
      preparation: lines(),
    })
    const second = render('/settings', live)
    await screen.findByText('settings page')
    expect(screen.queryByTestId('prepare-bar')).toBeNull()
    second.unmount()

    render('/appearance', draftApi({ preparation: lines() }, { role: 'moderator' }))
    await screen.findByRole('navigation', { name: fr.eventMenu.label })
    expect(screen.queryByTestId('prepare-bar')).toBeNull()
  })
})

describe('what the menu says of the list', () => {
  it('shows the count on « Préparer », a tick on a done entry, and the count on the phone tab', async () => {
    const api = draftApi({
      preparation: vi.fn(async () =>
        aPreparation({
          items: [
            line('print', 'done', { doneAt: '2026-12-01T10:00:00.000Z' }),
            line('appearance', 'todo'),
          ],
          nextKey: 'appearance',
          doneCount: 1,
          requiredCount: 2,
        }),
      ),
    })
    render('/settings', api)

    const menu = await screen.findByRole('navigation', { name: fr.eventMenu.label })
    expect(
      await within(menu).findByRole('link', { name: fr.eventMenu.moments.before }),
    ).toHaveAttribute('href', '/admin/events/camille-et-sacha/before')
    expect(within(menu).getByText(fr.preparation.count(1, 2))).toBeVisible()
    const print = within(menu).getByRole('link', { name: new RegExp(fr.eventMenu.sections.print) })
    expect(print).toHaveTextContent(fr.eventMenu.prepared)
    const appearance = within(menu).getByRole('link', {
      name: new RegExp(fr.eventMenu.sections.appearance),
    })
    expect(appearance).not.toHaveTextContent(fr.eventMenu.prepared)

    // The phone's bar is hidden at the width of the tests: it is read by its label.
    const tabs = document.querySelector<HTMLElement>(`nav[aria-label="${fr.eventMenu.tabBar}"]`)
    expect(tabs).not.toBeNull()
    expect(tabs).toHaveTextContent('1/2')
  })

  it('drops the count and the ticks from the menu as soon as the doors open', async () => {
    const api = draftApi({
      setEventStatus: vi.fn(async () => anEventDto({ status: 'live' })),
      preparation: vi.fn(async () =>
        aPreparation({
          items: [line('print', 'done')],
          nextKey: null,
          doneCount: 1,
          requiredCount: 2,
        }),
      ),
    })
    render('/', api)
    const menu = await screen.findByRole('navigation', { name: fr.eventMenu.label })
    expect(await within(menu).findByText(fr.preparation.count(1, 2))).toBeVisible()

    await userEvent.click(await screen.findByRole('button', { name: fr.admin.goLive }))
    const buttons = screen.getAllByRole('button', { name: fr.admin.goLive })
    await userEvent.click(buttons[buttons.length - 1] as HTMLElement)

    await vi.waitFor(() => expect(within(menu).queryByText(fr.preparation.count(1, 2))).toBeNull())
    expect(menu).not.toHaveTextContent(fr.eventMenu.prepared)
  })

  it('reads the list again when the host moves to another page, so the ticks follow', async () => {
    const reads = vi
      .fn()
      .mockResolvedValueOnce(aPreparation({ doneCount: 0, requiredCount: 2 }))
      .mockResolvedValue(aPreparation({ doneCount: 1, requiredCount: 2 }))
    render('/', draftApi({ preparation: reads }))
    const menu = await screen.findByRole('navigation', { name: fr.eventMenu.label })
    expect(await within(menu).findByText(fr.preparation.count(0, 2))).toBeVisible()

    await userEvent.click(within(menu).getByRole('link', { name: /Missions/ }))

    expect(await within(menu).findByText(fr.preparation.count(1, 2))).toBeVisible()
  })

  it('shows no count and no tick to a moderator', async () => {
    render('/during', draftApi({}, { role: 'moderator' }))

    const menu = await screen.findByRole('navigation', { name: fr.eventMenu.label })
    expect(within(menu).queryByText(fr.preparation.count(0, 6))).toBeNull()
    expect(menu).not.toHaveTextContent(fr.eventMenu.prepared)
  })
})
