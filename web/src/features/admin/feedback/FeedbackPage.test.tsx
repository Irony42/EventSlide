import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { MyFeedbackState } from '../../../lib/api/dto'
import { fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import { FeedbackPage } from './FeedbackPage'

/** The host's feedback page (spec 43, section 3.2): the card to fill in, what it sends, the thanks. */

const t = fr.feedback
const NBSP = String.fromCharCode(160)
/** French copy carries no-break spaces; the queries read them as spaces. */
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

const sent = {
  rating: 5 as const,
  text: 'Le mur a fait pleurer ma grand-mère.',
  publish: true,
  signatureName: 'Camille',
  occasion: 'wedding' as const,
  createdAt: '2026-12-04T10:00:00.000Z',
}

const open = (state: MyFeedbackState, submitFeedback = vi.fn(async () => sent)) => {
  const api = fakeApi({ myFeedback: vi.fn(async () => state), submitFeedback })
  renderWithProviders(<FeedbackPage />, { api })
  return { api, submitFeedback }
}

describe('the feedback page', () => {
  it('is a card about the party the account is asked about', async () => {
    open(asked)

    expect(await screen.findByRole('heading', { level: 1, name: t.pageTitle })).toBeVisible()
    expect(screen.getByText('Mariage de Léa')).toBeVisible()
    expect(screen.getByText(fr.admin.photos(214))).toBeVisible()
    expect(screen.getByRole('group', { name: plain(t.ratingQuestion) })).toBeVisible()
  })

  it('asks for a rating before sending anything', async () => {
    const { submitFeedback } = open(asked)

    await userEvent.click(await screen.findByRole('button', { name: t.submit }))

    expect(screen.getByRole('alert')).toHaveTextContent(plain(t.ratingRequired))
    expect(submitFeedback).not.toHaveBeenCalled()
  })

  it('sends a private feedback without a signature, then thanks the host', async () => {
    const { submitFeedback } = open(
      asked,
      vi.fn(async () => ({ ...sent, publish: false })),
    )

    await userEvent.click(
      await screen.findByRole('radio', { name: `${t.ratingWords[3]} (${t.ratingOption(4)})` }),
    )
    await userEvent.type(screen.getByLabelText(t.textLabel), 'Très bien')
    await userEvent.click(screen.getByRole('button', { name: t.submit }))

    expect(submitFeedback).toHaveBeenCalledWith({
      eventSlug: 'mariage',
      rating: 4,
      text: 'Très bien',
      publish: false,
      signatureName: null,
      occasion: null,
      locale: 'fr',
    })
    expect(await screen.findByRole('heading', { level: 1, name: t.thanksTitle })).toBeVisible()
    expect(screen.getByRole('img', { name: t.sealSent })).toBeVisible()
  })

  it('shows the card a visitor would read once the host agrees to publish', async () => {
    const { submitFeedback } = open(asked)

    await userEvent.click(
      await screen.findByRole('radio', { name: `${t.ratingWords[4]} (${t.ratingOption(5)})` }),
    )
    await userEvent.type(screen.getByLabelText(t.textLabel), 'Magique')
    await userEvent.click(screen.getByRole('checkbox', { name: t.publishLabel('eventslide.fr') }))
    await userEvent.type(screen.getByLabelText(t.nameLabel), 'Camille')
    await userEvent.selectOptions(screen.getByLabelText(t.occasionLabel), t.occasions.wedding)

    const preview = screen.getByRole('figure')
    expect(within(preview).getByText('Magique')).toBeVisible()
    expect(within(preview).getByText(t.signed('Camille, Mariage'))).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: t.submit }))
    expect(submitFeedback).toHaveBeenCalledWith(
      expect.objectContaining({ publish: true, signatureName: 'Camille', occasion: 'wedding' }),
    )
  })

  it('refuses to publish a rating with no words', async () => {
    const { submitFeedback } = open(asked)

    await userEvent.click(
      await screen.findByRole('radio', { name: `${t.ratingWords[4]} (${t.ratingOption(5)})` }),
    )
    await userEvent.click(screen.getByRole('checkbox', { name: t.publishLabel('eventslide.fr') }))
    await userEvent.click(screen.getByRole('button', { name: t.submit }))

    expect(screen.getByRole('alert')).toHaveTextContent(plain(t.publishNeedsText))
    expect(submitFeedback).not.toHaveBeenCalled()
  })

  it('says there is nothing to do when the account is not asked', async () => {
    open({ ...asked, ask: null })

    expect(await screen.findByRole('heading', { name: t.nothingTitle })).toBeVisible()
    expect(screen.queryByRole('button', { name: t.submit })).toBeNull()
  })

  it('thanks an account that already gave its feedback, and leads to where it can take it back', async () => {
    open({ ...asked, ask: null, feedback: sent })

    expect(await screen.findByRole('heading', { name: t.alreadyTitle })).toBeVisible()
    expect(screen.getByRole('link', { name: t.toAccount })).toHaveAttribute('href', '/admin/client')
  })

  it('shows no form on a box that does not ask', async () => {
    open({ enabled: false, site: null, ask: null, feedback: null })

    expect(await screen.findByRole('heading', { name: t.nothingTitle })).toBeVisible()
    expect(screen.queryByRole('button', { name: t.submit })).toBeNull()
  })
})
