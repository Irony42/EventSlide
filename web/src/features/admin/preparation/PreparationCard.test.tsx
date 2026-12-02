import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PreparationCard } from './PreparationCard'
import type { PreparationController } from '../hooks/usePreparation'
import type { AcknowledgeableKey, PreparationDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import { aPreparation, renderWithProviders } from '../../../testing/renderWithProviders'

/**
 * The checklist of a draft (spec 38), drawn from what the server says and from nothing else: a box per
 * line ticked only from a fact, the date in words, the link to where it is done, the host's two named
 * agreements, the folded card and the hidden one.
 */

const controllerOf = (
  data: PreparationDto | null,
  overrides: Partial<PreparationController> = {},
): PreparationController => ({
  data,
  error: null,
  acknowledge: vi.fn(async () => undefined),
  retract: vi.fn(async () => undefined),
  dismiss: vi.fn(async () => undefined),
  reopen: vi.fn(async () => undefined),
  isPending: () => false,
  ...overrides,
})

const renderCard = (
  controller: PreparationController,
  onOpenModerators = vi.fn(),
  asksForLogo = false,
) =>
  renderWithProviders(
    <PreparationCard
      slug="camille-et-sacha"
      controller={controller}
      onOpenModerators={onOpenModerators}
      asksForLogo={asksForLogo}
    />,
  )

const lineOf = (key: string): HTMLElement => {
  const line = document.querySelector<HTMLElement>(`li[data-key="${key}"]`)
  if (line === null) throw new Error(`no line ${key}`)
  return line
}

describe('PreparationCard', () => {
  it('lists the lines in the server’s order with the count it gave', () => {
    renderCard(controllerOf(aPreparation({ doneCount: 2, requiredCount: 6 })))

    const items = within(screen.getByRole('list', { name: fr.preparation.title })).getAllByRole(
      'listitem',
    )
    // The hidden line (the replies, before the invitation is on) is not drawn.
    expect(items.map((item) => item.getAttribute('data-key'))).toEqual([
      'schedule',
      'appearance',
      'moderation',
      'invitations',
      'print',
      'rehearsal',
      'moderator',
    ])
    expect(screen.getByText(fr.preparation.count(2, 6))).toBeVisible()
  })

  it('says what is done in words with its date, and what is to do', () => {
    renderCard(
      controllerOf(
        aPreparation({
          items: [
            {
              key: 'print',
              group: 'dayOf',
              state: 'done',
              doneAt: '2026-12-02T17:40:00.000Z',
              optional: false,
            },
            { key: 'rehearsal', group: 'dayOf', state: 'todo', doneAt: null, optional: false },
            {
              key: 'appearance',
              group: 'essentials',
              state: 'done',
              doneAt: null,
              optional: false,
            },
          ],
        }),
      ),
    )

    expect(within(lineOf('print')).getByText(/^Fait le /)).toBeVisible()
    expect(within(lineOf('rehearsal')).getByText(fr.preparation.todo)).toBeVisible()
    // A line derived from the event itself has no date, and is still done.
    expect(within(lineOf('appearance')).getByText(fr.preparation.done)).toBeVisible()
  })

  it('leads the date, invitations and replies lines to their pages', () => {
    renderCard(
      controllerOf(
        aPreparation({
          items: [
            { key: 'schedule', group: 'essentials', state: 'todo', doneAt: null, optional: false },
            { key: 'invitations', group: 'invite', state: 'todo', doneAt: null, optional: false },
            { key: 'rsvps', group: 'invite', state: 'todo', doneAt: null, optional: true },
          ],
        }),
      ),
    )

    const href = (name: string) => screen.getByRole('link', { name }).getAttribute('href')
    expect(href(fr.preparation.lines.schedule)).toBe('/admin/events/camille-et-sacha/settings')
    expect(href(fr.preparation.lines.invitations)).toBe(
      '/admin/events/camille-et-sacha/invitations',
    )
    expect(href(fr.preparation.lines.rsvps)).toBe('/admin/events/camille-et-sacha/rsvps')
  })

  it('offers "no invitation" as the host’s own word on the invitations line', async () => {
    const acknowledge = vi.fn(async (_key: AcknowledgeableKey) => undefined)
    renderCard(controllerOf(aPreparation(), { acknowledge }))

    await userEvent.click(
      within(lineOf('invitations')).getByRole('button', { name: fr.preparation.noInvitation }),
    )

    expect(acknowledge).toHaveBeenCalledWith('invitations')
  })

  it('leads every line to where it is done', () => {
    renderCard(controllerOf(aPreparation()))

    const link = (name: string) => screen.getByRole('link', { name })
    expect(link(fr.preparation.lines.appearance)).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/appearance',
    )
    expect(link(fr.preparation.lines.moderation)).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/settings',
    )
    expect(link(fr.preparation.lines.print)).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/print',
    )
    expect(link(fr.preparation.lines.rehearsal)).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/test',
    )
  })

  it('leads the wall line to the rehearsal’s page: a draft’s wall exists only while a rehearsal is open', () => {
    renderCard(controllerOf(aPreparation()))

    expect(screen.getByRole('link', { name: fr.preparation.lines.rehearsal })).toHaveAttribute(
      'href',
      '/admin/events/camille-et-sacha/test',
    )
  })

  it('keeps a done line a link: the host may go back to it', () => {
    renderCard(
      controllerOf(
        aPreparation({
          items: [{ key: 'print', group: 'dayOf', state: 'done', doneAt: null, optional: false }],
        }),
      ),
    )

    expect(screen.getByRole('link', { name: fr.preparation.lines.print })).toBeVisible()
  })

  it('opens the moderators’ panel from the optional line, which says it is optional', async () => {
    const onOpen = vi.fn()
    renderCard(controllerOf(aPreparation()), onOpen)

    await userEvent.click(screen.getByRole('button', { name: fr.preparation.lines.moderator }))

    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(within(lineOf('moderator')).getByText(fr.preparation.optional)).toBeVisible()
  })

  it('does not show the line the server hid (automatic moderation has nobody to ask)', () => {
    renderCard(
      controllerOf(
        aPreparation({
          items: [
            { key: 'print', group: 'dayOf', state: 'todo', doneAt: null, optional: false },
            { key: 'moderator', group: 'dayOf', state: 'hidden', doneAt: null, optional: true },
          ],
        }),
      ),
    )

    expect(screen.queryByRole('button', { name: fr.preparation.lines.moderator })).toBeNull()
  })

  it('offers the two agreements on the lines whose default can be the right choice', async () => {
    const acknowledge = vi.fn(async (_key: AcknowledgeableKey) => undefined)
    renderCard(controllerOf(aPreparation(), { acknowledge }))

    await userEvent.click(
      within(lineOf('appearance')).getByRole('button', { name: fr.preparation.keepAppearance }),
    )
    await userEvent.click(
      within(lineOf('moderation')).getByRole('button', { name: fr.preparation.keepModeration }),
    )

    expect(acknowledge.mock.calls.map((call) => call[0])).toEqual(['appearance', 'moderation'])
  })

  it('offers no agreement on a line that is a fact, nor on one already done', () => {
    renderCard(
      controllerOf(
        aPreparation({
          items: [
            {
              key: 'appearance',
              group: 'essentials',
              state: 'done',
              doneAt: null,
              optional: false,
            },
            { key: 'print', group: 'dayOf', state: 'todo', doneAt: null, optional: false },
            { key: 'rehearsal', group: 'dayOf', state: 'todo', doneAt: null, optional: false },
          ],
        }),
      ),
    )

    expect(screen.queryByRole('button', { name: fr.preparation.keepAppearance })).toBeNull()
    expect(within(lineOf('print')).queryByRole('button')).toBeNull()
    expect(within(lineOf('rehearsal')).queryByRole('button')).toBeNull()
  })

  it('shows an agreement as busy while its write is on its way', () => {
    renderCard(controllerOf(aPreparation(), { isPending: (key) => key === 'appearance' }))

    expect(
      within(lineOf('appearance')).getByRole('button', { name: fr.preparation.keepAppearance }),
    ).toBeDisabled()
  })

  it('hides the list on request', async () => {
    const dismiss = vi.fn(async () => undefined)
    renderCard(controllerOf(aPreparation(), { dismiss }))

    await userEvent.click(screen.getByRole('button', { name: fr.preparation.hide }))

    expect(dismiss).toHaveBeenCalledTimes(1)
  })

  it('draws nothing once the host hid it: the page’s header carries the way back', () => {
    renderCard(controllerOf(aPreparation({ dismissed: true })))

    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByText(fr.preparation.allReady)).toBeNull()
  })

  it('draws nothing itself while nothing has answered: the card around it holds the placeholder and the fallback', () => {
    const { unmount } = renderCard(controllerOf(null))
    expect(screen.queryByRole('list')).toBeNull()
    unmount()

    renderCard(controllerOf(null, { error: 'Réseau indisponible' }))
    expect(screen.queryByText('Réseau indisponible')).toBeNull()
  })

  it('says what the server observed of the rehearsal as shown, never as seen', () => {
    renderCard(
      controllerOf(
        aPreparation({
          items: [
            {
              key: 'rehearsal',
              group: 'dayOf',
              state: 'done',
              doneAt: '2026-12-02T17:50:00.000Z',
              optional: false,
              wallSeenAt: '2026-12-02T17:40:00.000Z',
            },
          ],
        }),
      ),
    )

    expect(within(lineOf('rehearsal')).getByText(/^Photo affichée sur le mur le /)).toBeVisible()
  })

  it('shows a failed write above the buttons, and keeps the list', () => {
    renderCard(controllerOf(aPreparation(), { error: 'Impossible d’enregistrer' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Impossible d’enregistrer')
    expect(screen.getByRole('list')).toBeVisible()
  })

  describe('when the server folds it', () => {
    it('is one line with a tick once everything required is done, and unfolds without writing', async () => {
      const controller = controllerOf(
        aPreparation({ collapsed: true, allDone: true, doneCount: 5 }),
      )
      renderCard(controller)

      expect(screen.getByText(fr.preparation.allReady)).toBeVisible()
      expect(screen.queryByRole('list')).toBeNull()

      await userEvent.click(screen.getByRole('button', { name: fr.preparation.review }))

      expect(screen.getByRole('list')).toBeVisible()
      expect(controller.dismiss).not.toHaveBeenCalled()
      expect(controller.acknowledge).not.toHaveBeenCalled()
    })

    it('says how many things are left when the start time has passed, never opening itself', () => {
      renderCard(controllerOf(aPreparation({ collapsed: true, doneCount: 3, requiredCount: 5 })))

      expect(screen.getByText(fr.preparation.remaining(2))).toBeVisible()
      expect(screen.queryByText(fr.preparation.allReady)).toBeNull()
      expect(screen.queryByRole('list')).toBeNull()
    })

    it('folds back after being reviewed', async () => {
      renderCard(controllerOf(aPreparation({ collapsed: true, allDone: true })))
      await userEvent.click(screen.getByRole('button', { name: fr.preparation.review }))

      await userEvent.click(screen.getByRole('button', { name: fr.preparation.fold }))

      expect(screen.getByText(fr.preparation.allReady)).toBeVisible()
    })

    it('does not offer to fold a card the server left open', () => {
      renderCard(controllerOf(aPreparation()))

      expect(screen.queryByRole('button', { name: fr.preparation.fold })).toBeNull()
    })
  })

  it('says the singular in the singular', () => {
    renderCard(controllerOf(aPreparation({ collapsed: true, doneCount: 4, requiredCount: 5 })))

    expect(screen.getByText(fr.preparation.remaining(1))).toBeVisible()
  })

  it('reminds an owner who has no logo, on the appearance line, with the way to the page', () => {
    renderCard(controllerOf(aPreparation()), vi.fn(), true)

    expect(
      within(lineOf('appearance')).getByRole('link', { name: fr.admin.nowDraftLogo }),
    ).toHaveAttribute('href', '/admin/events/camille-et-sacha/appearance')
  })

  it('stops reminding once the event has a logo', () => {
    renderCard(controllerOf(aPreparation()), vi.fn(), false)

    expect(screen.queryByRole('link', { name: fr.admin.nowDraftLogo })).toBeNull()
  })
})
