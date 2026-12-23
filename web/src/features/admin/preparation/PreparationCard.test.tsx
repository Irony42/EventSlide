import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { PreparationCard } from './PreparationCard'
import { LINE_PATH } from './preparationView'
import type { PreparationController } from '../hooks/usePreparation'
import type { PreparationDto, PreparationItemDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import { aPreparation, renderWithProviders } from '../../../testing/renderWithProviders'

/**
 * The short card of a draft (spec 41), drawn from what the server says and from nothing else: the next step it
 * names, at most three other lines, the folded states, and the host's agreements on the next step.
 */

const controllerOf = (
  data: PreparationDto | null,
  overrides: Partial<PreparationController> = {},
): PreparationController => ({
  data,
  error: null,
  acknowledge: vi.fn(async () => undefined),
  retract: vi.fn(async () => undefined),
  isPending: () => false,
  reload: vi.fn(),
  ...overrides,
})

const renderCard = (controller: PreparationController, asksForLogo = false) =>
  renderWithProviders(
    <PreparationCard slug="camille-et-sacha" controller={controller} asksForLogo={asksForLogo} />,
  )

const line = (
  key: PreparationItemDto['key'],
  state: PreparationItemDto['state'],
  more: Partial<PreparationItemDto> = {},
): PreparationItemDto => ({
  key,
  group: 'essentials',
  state,
  doneAt: null,
  optional: false,
  ...more,
})

const rowOf = (key: string): HTMLElement => {
  const row = document.querySelector<HTMLElement>(`li[data-key="${key}"]`)
  if (row === null) throw new Error(`no row ${key}`)
  return row
}

describe('PreparationCard', () => {
  it('shows the next step the server names, with why and the way there', () => {
    renderCard(controllerOf(aPreparation({ nextKey: 'invitations', doneCount: 3 })))

    expect(screen.getByText(fr.preparation.next)).toBeVisible()
    expect(screen.getByText(fr.preparation.why.invitations)).toBeVisible()
    expect(
      screen.getByRole('link', { name: new RegExp(`^${fr.preparation.continue}`) }),
    ).toHaveAttribute('href', '/admin/events/camille-et-sacha/invitations')
    expect(screen.getByText(fr.preparation.count(3, 6))).toBeVisible()
  })

  it('leads each next step to the page of its line', () => {
    const keys = [
      'schedule',
      'appearance',
      'moderation',
      'invitations',
      'rsvps',
      'print',
      'rehearsal',
      'moderator',
    ] as const
    const hrefs = keys.map((key) => {
      const view = renderCard(
        controllerOf(aPreparation({ nextKey: key, items: keys.map((each) => line(each, 'todo')) })),
      )
      const href = screen
        .getByRole('link', { name: new RegExp(`^${fr.preparation.continue}`) })
        .getAttribute('href')
      view.unmount()
      return href
    })
    expect(hrefs).toEqual(keys.map((key) => `/admin/events/camille-et-sacha/${LINE_PATH[key]}`))
    expect(hrefs).toEqual([
      '/admin/events/camille-et-sacha/settings#schedule',
      '/admin/events/camille-et-sacha/appearance',
      '/admin/events/camille-et-sacha/settings',
      '/admin/events/camille-et-sacha/invitations',
      '/admin/events/camille-et-sacha/rsvps',
      '/admin/events/camille-et-sacha/print',
      '/admin/events/camille-et-sacha/test',
      '/admin/events/camille-et-sacha/moderators',
    ])
  })

  it('names at most three other lines, each a link to its page', () => {
    renderCard(
      controllerOf(
        aPreparation({
          nextKey: 'schedule',
          items: [
            line('schedule', 'todo'),
            line('appearance', 'todo'),
            line('moderation', 'todo'),
            line('invitations', 'todo', { group: 'invite' }),
            line('rsvps', 'todo', { group: 'invite', optional: true }),
          ],
        }),
      ),
    )

    const rows = [...document.querySelectorAll('li[data-key]')].map((row) =>
      row.getAttribute('data-key'),
    )
    expect(rows).toEqual(['appearance', 'moderation', 'invitations'])
    expect(within(rowOf('appearance')).getByRole('link')).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/appearance',
    )
  })

  it('says when a line is advised from, while its group is not yet', () => {
    renderCard(
      controllerOf(
        aPreparation({
          nextKey: 'schedule',
          items: [line('schedule', 'todo'), line('print', 'todo', { group: 'dayOf' })],
          groups: [
            { key: 'essentials', advisedFrom: null, advisedNow: true },
            { key: 'invite', advisedFrom: null, advisedNow: false },
            { key: 'dayOf', advisedFrom: '2027-06-07T12:00:00.000Z', advisedNow: false },
          ],
        }),
      ),
    )

    expect(within(rowOf('print')).getByText(fr.preparation.from('7 juin'))).toBeVisible()
  })

  it('says a half done rehearsal in words, and marks an optional line', () => {
    renderCard(
      controllerOf(
        aPreparation({
          nextKey: 'schedule',
          items: [
            line('schedule', 'todo'),
            line('rehearsal', 'todo', { group: 'dayOf', wallSeenAt: '2026-12-02T10:00:00.000Z' }),
            line('moderator', 'todo', { group: 'dayOf', optional: true }),
          ],
        }),
      ),
    )

    expect(within(rowOf('rehearsal')).getByText(fr.preparation.partial)).toBeVisible()
    expect(within(rowOf('moderator')).getByText(fr.preparation.optional)).toBeVisible()
  })

  it('says a half done rehearsal in words in the next step too, never by the tint alone', () => {
    renderCard(
      controllerOf(
        aPreparation({
          nextKey: 'rehearsal',
          items: [
            line('rehearsal', 'todo', { group: 'dayOf', wallSeenAt: '2026-12-02T10:00:00.000Z' }),
          ],
        }),
      ),
    )
    expect(screen.getByText(fr.preparation.partial)).toBeVisible()
  })

  it('draws no empty list when there is no other line to name', () => {
    renderCard(
      controllerOf(aPreparation({ nextKey: 'schedule', items: [line('schedule', 'todo')] })),
    )
    expect(screen.queryByRole('list')).toBeNull()
  })

  it('draws the bar and the rows, without a next step, when the server names none', () => {
    renderCard(controllerOf(aPreparation({ nextKey: null })))

    expect(screen.queryByText(fr.preparation.next)).toBeNull()
    expect(screen.queryByRole('link', { name: new RegExp(fr.preparation.continue) })).toBeNull()
    expect(document.querySelectorAll('li[data-key]').length).toBeLessThanOrEqual(3)
  })

  it('leads to the whole list', () => {
    renderCard(controllerOf(aPreparation()))
    expect(screen.getByRole('link', { name: fr.preparation.seeAll })).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/before',
    )
  })

  it("offers no agreement on the card: the host gives it on the line's own page", () => {
    for (const nextKey of ['moderation', 'appearance', 'invitations', 'print'] as const) {
      const view = renderCard(controllerOf(aPreparation({ nextKey })))
      expect(screen.queryByRole('button')).toBeNull()
      view.unmount()
    }
  })

  it('reminds the owner of the logo on the appearance line, with the way to the page', () => {
    renderCard(controllerOf(aPreparation({ nextKey: 'schedule' })), true)
    expect(
      within(rowOf('appearance')).getByRole('link', { name: fr.admin.nowDraftLogo }),
    ).toHaveAttribute('href', '/admin/events/camille-et-sacha/appearance')
  })

  it('says it in the next step when the next line is the appearance', () => {
    renderCard(controllerOf(aPreparation({ nextKey: 'appearance' })), true)
    expect(screen.getByRole('link', { name: fr.admin.nowDraftLogo })).toBeVisible()
  })

  it('draws nothing itself while nothing has answered', () => {
    renderCard(controllerOf(null, { error: 'Réseau indisponible' }))
    expect(screen.queryByText('Réseau indisponible')).toBeNull()
    expect(document.querySelector('[data-tour="preparation"]')).toBeNull()
  })

  it('shows a failed write and keeps the card', () => {
    renderCard(controllerOf(aPreparation(), { error: 'Impossible d’enregistrer' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Impossible d’enregistrer')
    expect(screen.getByText(fr.preparation.next)).toBeVisible()
  })

  describe('when everything required is done', () => {
    it('is one line with a tick, the count and the way back to the list: never empty', () => {
      renderCard(controllerOf(aPreparation({ allDone: true, collapsed: true, doneCount: 6 })))

      expect(screen.getByText(fr.preparation.count(6, 6))).toBeVisible()
      expect(screen.getByRole('link', { name: fr.preparation.review })).toHaveAttribute(
        'href',
        '/admin/events/camille-et-sacha/before',
      )
      expect(screen.queryByText(fr.preparation.next)).toBeNull()
    })
  })

  describe('when the start time has passed with lines left', () => {
    it('lists the required lines still to do, without a next step or an alarm', () => {
      renderCard(
        controllerOf(
          aPreparation({
            collapsed: true,
            doneCount: 4,
            items: [
              line('schedule', 'done'),
              line('print', 'todo', { group: 'dayOf' }),
              line('rehearsal', 'todo', { group: 'dayOf' }),
              line('moderator', 'todo', { group: 'dayOf', optional: true }),
            ],
            nextKey: 'print',
          }),
        ),
      )

      const rows = [...document.querySelectorAll('li[data-key]')].map((row) =>
        row.getAttribute('data-key'),
      )
      expect(rows).toEqual(['print', 'rehearsal'])
      expect(screen.queryByText(fr.preparation.next)).toBeNull()
      expect(screen.queryByRole('alert')).toBeNull()
    })
  })
})

describe('PreparationCard: what the model settled (spec 54, 5.14)', () => {
  it('names the lines counted as done that the host never touched, each a way there', () => {
    const data = aPreparation()
    renderCard(
      controllerOf({
        ...data,
        items: [
          line('appearance', 'done', { byTemplate: true }),
          line('moderation', 'done', { byTemplate: true }),
          line('print', 'todo'),
        ],
      }),
    )

    const note = screen.getByText(fr.preparation.byTemplateLead, { exact: false })
    expect(
      within(note)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      [fr.preparation.lines.appearance, '/admin/events/camille-et-sacha/appearance'],
      [fr.preparation.lines.moderation, '/admin/events/camille-et-sacha/settings'],
    ])
  })

  it('says nothing when the host settled everything that is done', () => {
    renderCard(controllerOf(aPreparation()))

    expect(screen.queryByText(fr.preparation.byTemplateLead, { exact: false })).toBeNull()
  })
})
