import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import { ApiError } from '../../../lib/http'
import type { SiteFeedbackDto } from '../../../lib/api/dto'
import { consoleApi, openConsole } from '../../../testing/siteConsole'
import { siteEntryText } from './siteEntry'

/** The operator's page of the hosts' feedback (spec 43, section 4.2), through the route table. */

const t = fr.siteFeedback
const NBSP = String.fromCharCode(160)
const plain = (text: string) => text.replaceAll(NBSP, ' ')

const aFeedback = (overrides: Partial<SiteFeedbackDto> = {}): SiteFeedbackDto => ({
  id: 'f-1',
  createdAt: '2026-12-04T10:00:00.000Z',
  rating: 5,
  text: 'Le mur a fait pleurer ma grand-mère.',
  locale: 'fr',
  publish: true,
  signatureName: 'Camille',
  occasion: 'wedding',
  status: 'new',
  clientName: 'Léa et Paul',
  eventName: 'Mariage de Léa',
  photoCount: 214,
  ...overrides,
})

const open = (items: readonly SiteFeedbackDto[], overrides = {}) =>
  openConsole(
    '/admin/site/feedback',
    consoleApi({ siteFeedback: vi.fn(async () => ({ items })), ...overrides }),
  )

describe('the hosts’ feedback page', () => {
  it('is a section of the console, and lists each feedback with its words and its signature', async () => {
    open([aFeedback()])

    expect(await screen.findByRole('heading', { level: 1, name: t.title })).toBeVisible()
    expect(screen.getByRole('link', { name: t.nav })).toHaveAttribute('aria-current', 'page')
    expect(await screen.findByText('Le mur a fait pleurer ma grand-mère.')).toBeVisible()
    expect(screen.getByText(fr.feedback.signed('Camille, Mariage'))).toBeVisible()
    expect(screen.getByText(t.publishYes)).toBeVisible()
  })

  it('puts the entry the site takes on the clipboard', async () => {
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText')
    open([aFeedback()])

    await user.click(await screen.findByRole('button', { name: t.copy }))

    expect(writeText).toHaveBeenCalledWith(siteEntryText(aFeedback()))
  })

  it('offers no copy of a feedback its author kept private', async () => {
    open([aFeedback({ publish: false, signatureName: null, occasion: null })])

    expect(await screen.findByText(t.publishNo)).toBeVisible()
    expect(screen.queryByRole('button', { name: t.copy })).toBeNull()
    expect(screen.queryByRole('button', { name: t.markPublished })).toBeNull()
  })

  it('marks a feedback published', async () => {
    const setSiteFeedbackStatus = vi.fn(async (id: string) =>
      aFeedback({ id, status: 'published' }),
    )
    open([aFeedback()], { setSiteFeedbackStatus })

    await userEvent.click(await screen.findByRole('button', { name: t.markPublished }))

    expect(setSiteFeedbackStatus).toHaveBeenCalledWith('f-1', { status: 'published' })
  })

  it('puts a withdrawn feedback first, says to take it off the site, and clears its trace', async () => {
    const deleteSiteFeedback = vi.fn(async (): Promise<void> => undefined)
    open(
      [
        aFeedback({ id: 'f-2' }),
        aFeedback({ id: 'f-1', status: 'withdrawn', text: '', signatureName: null }),
      ],
      { deleteSiteFeedback },
    )

    const rows = await screen.findAllByRole('listitem')
    const first = rows[0]
    if (first === undefined) throw new Error('no row')
    expect(within(first).getByText(plain(t.withdrawnNote('f-1')))).toBeVisible()

    await userEvent.click(within(first).getByRole('button', { name: t.clear }))
    expect(deleteSiteFeedback).toHaveBeenCalledWith('f-1')
  })

  it('keeps only the publishable ones when asked', async () => {
    open([aFeedback({ id: 'f-1' }), aFeedback({ id: 'f-2', publish: false, text: 'Privé' })])

    await userEvent.click(await screen.findByRole('checkbox', { name: t.onlyPublishable }))

    expect(screen.queryByText('Privé')).toBeNull()
    expect(screen.getByText('Le mur a fait pleurer ma grand-mère.')).toBeVisible()
  })

  it('says how to turn the feedback on when the box does not ask for it', async () => {
    openConsole(
      '/admin/site/feedback',
      consoleApi({
        siteFeedback: vi.fn(async () => {
          throw new ApiError(404, 'feature.unavailable')
        }),
      }),
    )

    expect(await screen.findByText(plain(t.disabled))).toBeVisible()
  })
})
