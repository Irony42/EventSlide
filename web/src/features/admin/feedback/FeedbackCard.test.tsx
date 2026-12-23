import { describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { MyFeedbackState } from '../../../lib/api/dto'
import { fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import { FeedbackCard } from './FeedbackCard'

/** The card that asks for feedback after a party (spec 43, section 3.1). */

const t = fr.feedback
const NBSP = String.fromCharCode(160)
const plain = (text: string) => text.replaceAll(NBSP, ' ')

const asked: MyFeedbackState = {
  enabled: true,
  site: 'eventslide.fr',
  ask: {
    eventSlug: 'mariage',
    eventName: 'Mariage de Léa',
    photoCount: 214,
    startsAt: null,
    timeZone: null,
  },
  feedback: null,
}

describe('the feedback card', () => {
  it('asks about the party the server names, and leads to the form', async () => {
    renderWithProviders(<FeedbackCard />, {
      api: fakeApi({ myFeedback: vi.fn(async () => asked) }),
    })

    expect(await screen.findByRole('heading', { name: plain(t.cardTitle) })).toBeVisible()
    expect(
      screen.getByText(plain(t.cardBody('Mariage de Léa', fr.admin.photos(214)))),
    ).toBeVisible()
    expect(screen.getByRole('link', { name: t.cardGive })).toHaveAttribute(
      'href',
      '/admin/feedback',
    )
  })

  it('is not drawn on a box that does not ask', async () => {
    const myFeedback = vi.fn(async () => ({ ...asked, enabled: false, ask: null }))
    renderWithProviders(<FeedbackCard />, { api: fakeApi({ myFeedback }) })

    await vi.waitFor(() => expect(myFeedback).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: plain(t.cardTitle) })).toBeNull()
  })

  it('is not drawn on the page of another event', async () => {
    const myFeedback = vi.fn(async () => asked)
    renderWithProviders(<FeedbackCard eventSlug="anniversaire" />, {
      api: fakeApi({ myFeedback }),
    })

    await vi.waitFor(() => expect(myFeedback).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: plain(t.cardTitle) })).toBeNull()
  })

  it('records "Plus tard" and leaves a word in its place', async () => {
    const decideFeedbackAsk = vi.fn(async (): Promise<void> => undefined)
    renderWithProviders(<FeedbackCard eventSlug="mariage" />, {
      api: fakeApi({ myFeedback: vi.fn(async () => asked), decideFeedbackAsk }),
    })

    await userEvent.click(await screen.findByRole('button', { name: t.cardLater }))

    expect(decideFeedbackAsk).toHaveBeenCalledWith({ eventSlug: 'mariage', choice: 'later' })
    expect(await screen.findByText(plain(t.cardLaterDone))).toBeVisible()
    expect(screen.queryByRole('heading', { name: plain(t.cardTitle) })).toBeNull()
  })

  it('records "Non merci"', async () => {
    const decideFeedbackAsk = vi.fn(async (): Promise<void> => undefined)
    renderWithProviders(<FeedbackCard />, {
      api: fakeApi({ myFeedback: vi.fn(async () => asked), decideFeedbackAsk }),
    })

    await userEvent.click(await screen.findByRole('button', { name: t.cardNever }))

    expect(decideFeedbackAsk).toHaveBeenCalledWith({ eventSlug: 'mariage', choice: 'never' })
    expect(await screen.findByText(plain(t.cardNeverDone))).toBeVisible()
  })
})
