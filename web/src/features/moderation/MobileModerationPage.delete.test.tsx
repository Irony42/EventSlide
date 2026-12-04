import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MobileModerationPage } from './MobileModerationPage'
import { moreName } from '../../testing/removeNames'
import { fr } from '../../lib/i18n/fr'
import {
  aModerationClip,
  aModerationPhoto,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { ModerationPhotoDto, PhotoStatus } from '../../lib/api/dto'
import { FakeEventSource } from '../../testing/fakeEventSource'

/**
 * Deleting a photo for good from the phone console: the photo in hand, from the line of the
 * undo, and a photo on the wall, from its "Plus d'options". Both ask first, with the dialog the
 * laptop uses.
 */

const SLUG = 'camille-et-sacha'

const lea = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-1', authorName: 'Léa', caption: null, ...overrides })

const sacha = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-2', authorName: 'Sacha', caption: null, ...overrides })

/** A server whose rows a deletion really removes, so the console's refetch agrees with it. */
const deletingServer = (
  rows: readonly ModerationPhotoDto[],
): Pick<Api, 'moderationQueue' | 'deletePhoto'> => {
  let current = [...rows]
  return {
    moderationQueue: vi.fn(async (_slug: string, query?: { status?: PhotoStatus | 'all' }) => ({
      items:
        query?.status === undefined || query.status === 'all'
          ? current
          : current.filter((row) => row.status === query.status),
      pendingCount: current.filter((row) => row.status === 'pending').length,
      nextCursor: null,
    })),
    deletePhoto: vi.fn(async (_slug: string, photoId: string) => {
      current = current.filter((row) => row.id !== photoId)
    }),
  }
}

const renderPhone = (api: Api) =>
  renderWithProviders(<MobileModerationPage onSwitchView={vi.fn()} />, {
    api,
    route: `/admin/events/${SLUG}/moderation`,
    path: '/admin/events/:slug/moderation',
  })

const confirmDialog = (): Promise<HTMLElement> =>
  screen.findByRole('dialog', { name: fr.moderation.confirmDeleteTitle })

describe('deleting a photo from the phone console', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('deletes the photo in hand once the host confirms, and hands them the next one', async () => {
    const api = fakeApi(deletingServer([lea(), sacha()]))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') }))
    const confirm = await confirmDialog()
    expect(within(confirm).getByText(fr.moderation.photoOf('Léa'))).toBeInTheDocument()
    await userEvent.click(
      within(confirm).getByRole('button', { name: fr.moderation.confirmDeleteLabel }),
    )

    expect(api.deletePhoto).toHaveBeenCalledWith(SLUG, 'photo-1')
    // The control follows the photo in hand.
    expect(
      await screen.findByRole('button', { name: fr.moderation.deletePhotoOf('Sacha') }),
    ).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.pending(1))).toBeInTheDocument()
  })

  it('deletes nothing when the host cancels', async () => {
    const api = fakeApi(deletingServer([lea()]))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') }))
    await userEvent.click(
      within(await confirmDialog()).getByRole('button', { name: fr.app.cancel }),
    )

    expect(api.deletePhoto).not.toHaveBeenCalled()
    expect(
      screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') }),
    ).toBeInTheDocument()
  })

  it('offers nothing to delete when no photo is in hand', async () => {
    renderPhone(fakeApi(deletingServer([])))

    expect(await screen.findByRole('button', { name: fr.moderation.deletePhoto })).toBeDisabled()
  })

  it('deletes a photo on the wall from its options, after asking', async () => {
    const api = fakeApi(deletingServer([sacha({ status: 'published' })]))
    renderPhone(api)

    await userEvent.click(await screen.findByRole('button', { name: moreName('Sacha') }))
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.deletePhotoOf('Sacha') }),
    )
    await userEvent.click(
      within(await confirmDialog()).getByRole('button', {
        name: fr.moderation.confirmDeleteLabel,
      }),
    )

    expect(api.deletePhoto).toHaveBeenCalledWith(SLUG, 'photo-2')
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: moreName('Sacha') })).toBeNull(),
    )
  })

  it('keeps the photo in hand and says so when the deletion fails', async () => {
    const api = fakeApi({
      ...deletingServer([lea()]),
      deletePhoto: vi.fn(async () => {
        throw new Error('socket hang up')
      }),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') }))
    await userEvent.click(
      within(await confirmDialog()).getByRole('button', {
        name: fr.moderation.confirmDeleteLabel,
      }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.moderation.deleteFailed)
    expect(screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') })).toBeEnabled()
  })

  it('stops a playing clip before asking, so its sound does not run under the question', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(() => Promise.resolve())
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined)
    const api = fakeApi(deletingServer([aModerationClip({ id: 'clip-1', authorName: 'Léa' })]))
    renderPhone(api)
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    )
    expect(
      screen.getByRole('button', { name: fr.moderation.pauseVideo('Léa') }),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') }))
    await userEvent.click(
      within(await confirmDialog()).getByRole('button', { name: fr.app.cancel }),
    )

    expect(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    ).toBeInTheDocument()
  })

  it('puts the keyboard on the bin of the next photo once one is deleted', async () => {
    const api = fakeApi(deletingServer([lea(), sacha()]))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') }))
    await userEvent.click(
      within(await confirmDialog()).getByRole('button', {
        name: fr.moderation.confirmDeleteLabel,
      }),
    )

    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Sacha') }),
      ).toHaveFocus(),
    )
  })

  it('puts the keyboard on the heading when the last photo is deleted', async () => {
    const api = fakeApi(deletingServer([lea()]))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.deletePhotoOf('Léa') }))
    await userEvent.click(
      within(await confirmDialog()).getByRole('button', {
        name: fr.moderation.confirmDeleteLabel,
      }),
    )

    await waitFor(() =>
      expect(
        screen.getByRole('heading', { level: 1, name: fr.mobileModeration.title }),
      ).toHaveFocus(),
    )
  })
})
