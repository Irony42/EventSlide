import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ModerationPage } from './ModerationPage'
import { aModerationPhoto, fakeApi, renderWithProviders } from '../../testing/renderWithProviders'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import type { Api } from '../../lib/api/client'
import type { ModerationPhotoDto, PhotoStatus } from '../../lib/api/dto'
import { FakeEventSource } from '../../testing/fakeEventSource'

/**
 * Deleting a photo for good from the console's viewer.
 *
 * A refusal keeps the file on the box, so a moderator who filled the disk with test shots had
 * no way to get the space back. The viewer now offers "Supprimer", asks first, and the photo
 * leaves the console only once the server has answered: nothing takes a deletion back.
 */

const SLUG = 'camille-et-sacha'

const lea = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-1', authorName: 'Léa', caption: null, ...overrides })

const sacha = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-2', authorName: 'Sacha', caption: null, ...overrides })

/** A server whose rows a deletion really removes, so the console's silent refetch agrees with it. */
const deletingServer = (
  rows: readonly ModerationPhotoDto[],
): Pick<Api, 'moderationQueue' | 'deletePhoto'> => {
  let current = [...rows]
  return {
    moderationQueue: vi.fn(async (_slug: string, query?: { status?: PhotoStatus | 'all' }) => {
      const items =
        query?.status === undefined || query.status === 'all'
          ? current
          : current.filter((row) => row.status === query.status)
      return {
        items,
        pendingCount: current.filter((row) => row.status === 'pending').length,
        nextCursor: null,
      }
    }),
    deletePhoto: vi.fn(async (_slug: string, photoId: string) => {
      current = current.filter((row) => row.id !== photoId)
    }),
  }
}

const renderConsole = (api: Api) =>
  renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, {
    api,
    route: `/admin/events/${SLUG}/moderation`,
    path: '/admin/events/:slug/moderation',
  })

const openViewer = async (author: string): Promise<HTMLElement> => {
  await userEvent.click(
    await screen.findByRole('button', { name: fr.moderation.enlargePhoto(author) }),
  )
  return screen.findByRole('dialog', { name: fr.moderation.photoOf(author) })
}

const askToDelete = async (author: string): Promise<HTMLElement> => {
  const viewer = await openViewer(author)
  await userEvent.click(
    within(viewer).getByRole('button', { name: fr.moderation.deletePhotoOf(author) }),
  )
  return screen.findByRole('dialog', { name: fr.moderation.confirmDeleteTitle })
}

const cardOf = (author: string): HTMLElement | null =>
  screen.queryByRole('article', { name: fr.moderation.photoOf(author) })

describe('deleting a photo from the moderation console', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('deletes a waiting photo for good once the host confirms, and counts one fewer waiting', async () => {
    const api = fakeApi(deletingServer([lea(), sacha()]))
    renderConsole(api)
    expect(await screen.findByText(fr.moderation.pending(2))).toBeInTheDocument()

    const confirm = await askToDelete('Léa')
    expect(within(confirm).getByText(fr.moderation.confirmDeleteBody)).toBeInTheDocument()
    await userEvent.click(
      within(confirm).getByRole('button', { name: fr.moderation.confirmDeleteLabel }),
    )

    expect(api.deletePhoto).toHaveBeenCalledWith(SLUG, 'photo-1')
    await waitFor(() => expect(cardOf('Léa')).toBeNull())
    expect(cardOf('Sacha')).not.toBeNull()
    expect(screen.getByText(fr.moderation.pending(1))).toBeInTheDocument()
    expect(await screen.findByText(fr.moderation.deleted)).toBeInTheDocument()
  })

  it('names the photo in the confirmation, since the viewer has closed behind it', async () => {
    const api = fakeApi(deletingServer([lea({ caption: 'Les confettis' })]))
    renderConsole(api)

    const confirm = await askToDelete('Léa')

    expect(
      within(confirm).getByText(`${fr.moderation.photoOf('Léa')} — Les confettis`),
    ).toBeInTheDocument()
  })

  it('puts the keyboard on the next tile once the photo is gone', async () => {
    const api = fakeApi(deletingServer([lea(), sacha()]))
    renderConsole(api)

    const confirm = await askToDelete('Léa')
    await userEvent.click(
      within(confirm).getByRole('button', { name: fr.moderation.confirmDeleteLabel }),
    )

    await waitFor(() => expect(cardOf('Léa')).toBeNull())
    await waitFor(() => expect(cardOf('Sacha')).toHaveFocus())
  })

  it('decides nothing from the keyboard while the confirmation is open', async () => {
    const api = fakeApi(deletingServer([lea()]))
    renderConsole(api)
    await askToDelete('Léa')

    await userEvent.keyboard('p')
    await userEvent.keyboard('r')

    expect(api.moderate).not.toHaveBeenCalled()
    expect(api.moderateBulk).not.toHaveBeenCalled()
  })

  it('takes away the offer to undo a decision about the photo it deletes', async () => {
    // Taken off the wall: the one decision whose offer is a plain "Annuler".
    const api = fakeApi(deletingServer([lea({ status: 'published' })]))
    renderConsole(api)
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.filterPublished }),
    )
    const viewer = await openViewer('Léa')
    await userEvent.click(
      within(viewer).getByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
    )
    expect(await screen.findByRole('button', { name: fr.moderation.undo })).toBeInTheDocument()

    const confirm = await askToDelete('Léa')
    await userEvent.click(
      within(confirm).getByRole('button', { name: fr.moderation.confirmDeleteLabel }),
    )

    await waitFor(() => expect(api.deletePhoto).toHaveBeenCalledWith(SLUG, 'photo-1'))
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: fr.moderation.undo })).toBeNull(),
    )
  })

  it('deletes nothing when the host cancels', async () => {
    const api = fakeApi(deletingServer([lea()]))
    renderConsole(api)

    const confirm = await askToDelete('Léa')
    await userEvent.click(within(confirm).getByRole('button', { name: fr.app.cancel }))

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.deletePhoto).not.toHaveBeenCalled()
    expect(cardOf('Léa')).not.toBeNull()
  })

  it('offers the deletion on a refused photo too, the usual state of a test shot', async () => {
    const api = fakeApi(deletingServer([lea({ status: 'rejected' })]))
    renderConsole(api)
    await userEvent.click(await screen.findByRole('button', { name: fr.moderation.filterRejected }))

    const confirm = await askToDelete('Léa')
    await userEvent.click(
      within(confirm).getByRole('button', { name: fr.moderation.confirmDeleteLabel }),
    )

    expect(api.deletePhoto).toHaveBeenCalledWith(SLUG, 'photo-1')
    await waitFor(() => expect(cardOf('Léa')).toBeNull())
  })

  it('keeps the photo and says so when the deletion fails', async () => {
    const api = fakeApi({
      ...deletingServer([lea()]),
      deletePhoto: vi.fn(async () => {
        throw new Error('socket hang up')
      }),
    })
    renderConsole(api)

    const confirm = await askToDelete('Léa')
    await userEvent.click(
      within(confirm).getByRole('button', { name: fr.moderation.confirmDeleteLabel }),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.moderation.deleteFailed)
    expect(cardOf('Léa')).not.toBeNull()
  })

  it('treats a photo someone else already deleted as deleted, not as a failure', async () => {
    const api = fakeApi({
      // The queue still lists it (the read predates the other deletion), the server no longer has it.
      ...deletingServer([lea(), sacha()]),
      deletePhoto: vi.fn(async () => {
        throw new ApiError(404, 'photo.notFound')
      }),
    })
    renderConsole(api)

    const confirm = await askToDelete('Léa')
    await userEvent.click(
      within(confirm).getByRole('button', { name: fr.moderation.confirmDeleteLabel }),
    )

    expect(await screen.findByText(fr.moderation.deleted)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
