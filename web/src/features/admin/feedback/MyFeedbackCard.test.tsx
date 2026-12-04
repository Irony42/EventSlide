import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fr } from '../../../lib/i18n/fr'
import type { MyFeedbackState } from '../../../lib/api/dto'
import { fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import { MyFeedbackCard } from './MyFeedbackCard'

/** The account's own feedback on its client space (spec 43, section 3.4). */

const t = fr.feedback
const NBSP = String.fromCharCode(160)
const plain = (text: string) => text.replaceAll(NBSP, ' ')

const feedback = {
  rating: 5 as const,
  text: 'Magique',
  publish: true,
  signatureName: 'Camille',
  occasion: 'wedding' as const,
  createdAt: '2026-12-04T10:00:00.000Z',
}

const given: MyFeedbackState = { enabled: true, site: 'eventslide.fr', ask: null, feedback }

describe('the account’s feedback', () => {
  it('is not drawn for an account that gave none', async () => {
    const myFeedback = vi.fn(async () => ({ ...given, feedback: null }))
    renderWithProviders(<MyFeedbackCard />, { api: fakeApi({ myFeedback }) })

    await vi.waitFor(() => expect(myFeedback).toHaveBeenCalled())
    expect(screen.queryByRole('heading', { name: t.accountTitle })).toBeNull()
  })

  it('shows what was sent and where it may be published', async () => {
    renderWithProviders(<MyFeedbackCard />, {
      api: fakeApi({ myFeedback: vi.fn(async () => given) }),
    })

    expect(await screen.findByRole('heading', { name: t.accountTitle })).toBeVisible()
    expect(screen.getByText('Magique')).toBeVisible()
    expect(
      screen.getByText(
        plain(`${t.accountPublished('eventslide.fr')} ${t.signed('Camille, Mariage')}`),
      ),
    ).toBeVisible()
  })

  it('stays, with its way back, on a box that no longer asks', async () => {
    renderWithProviders(<MyFeedbackCard />, {
      api: fakeApi({ myFeedback: vi.fn(async () => ({ ...given, enabled: false, site: null })) }),
    })

    expect(await screen.findByRole('heading', { name: t.accountTitle })).toBeVisible()
    expect(screen.getByText(t.accountPublished(null), { exact: false })).toBeVisible()
    expect(screen.getByRole('button', { name: t.accountUnpublish })).toBeVisible()
  })

  it('takes back the publication', async () => {
    const unpublishFeedback = vi.fn(async () => ({ ...feedback, publish: false }))
    renderWithProviders(<MyFeedbackCard />, {
      api: fakeApi({ myFeedback: vi.fn(async () => given), unpublishFeedback }),
    })

    await userEvent.click(await screen.findByRole('button', { name: t.accountUnpublish }))

    expect(unpublishFeedback).toHaveBeenCalledOnce()
  })

  it('deletes the feedback only once the host confirms', async () => {
    const deleteFeedback = vi.fn(async (): Promise<void> => undefined)
    renderWithProviders(<MyFeedbackCard />, {
      api: fakeApi({ myFeedback: vi.fn(async () => given), deleteFeedback }),
    })

    await userEvent.click(await screen.findByRole('button', { name: t.accountDelete }))
    expect(deleteFeedback).not.toHaveBeenCalled()

    const dialog = screen.getByRole('dialog', { name: plain(t.accountDeleteTitle) })
    await userEvent.click(within(dialog).getByRole('button', { name: t.accountDelete }))

    expect(deleteFeedback).toHaveBeenCalledOnce()
  })
})
