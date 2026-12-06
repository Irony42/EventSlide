import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { removeName, moreName } from '../../../testing/removeNames'
import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RemoveFromScreenBlock } from './RemoveFromScreenBlock'
import { ApiError } from '../../../lib/http'
import { fr } from '../../../lib/i18n/fr'
import {
  aModerationPhoto,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { FakeEventSource } from '../../../testing/fakeEventSource'
import type { Api } from '../../../lib/api/client'
import type { ModerationDecision, ModerationPhotoDto, PhotoStatus } from '../../../lib/api/dto'

const SLUG = 'camille-et-sacha'

const photo = (id: string, authorName: string | null, status: PhotoStatus = 'published') =>
  aModerationPhoto({ id, authorName, status })

const STATUS_AFTER: Readonly<Record<ModerationDecision, PhotoStatus>> = {
  publish: 'published',
  reject: 'rejected',
  hide: 'hidden',
}

/** A server that remembers: a decision changes what the next read answers, newest first. */
const server = (initial: readonly ModerationPhotoDto[]) => {
  let rows = [...initial]
  const api = fakeApi({
    moderationQueue: vi.fn(async (_slug, query) => ({
      items: rows.filter((row) => query?.status === undefined || row.status === query.status),
      pendingCount: 0,
      nextCursor: null,
    })),
    moderate: vi.fn(async (_slug: string, id: string, decision: ModerationDecision) => {
      rows = rows.map((row) => (row.id === id ? { ...row, status: STATUS_AFTER[decision] } : row))
    }),
  })
  return {
    api,
    add: (row: ModerationPhotoDto) => {
      rows = [row, ...rows]
    },
  }
}

const open = { open: true, kind: 'onScreen' } as const

const renderBlock = (
  api: Api,
  facts: { open: boolean; kind: 'onScreen' | 'beforeReveal' } = open,
) => renderWithProviders(<RemoveFromScreenBlock slug={SLUG} facts={facts} />, { api })

const removeButton = (author: string) => screen.findByRole('button', { name: removeName(author) })

beforeEach(() => {
  FakeEventSource.reset()
  vi.stubGlobal('EventSource', FakeEventSource)
})

describe('RemoveFromScreenBlock', () => {
  it('asks for the last four published photos', async () => {
    const { api } = server([photo('a', 'Léa')])
    renderBlock(api)
    await removeButton('Léa')
    expect(api.moderationQueue).toHaveBeenCalledWith(SLUG, {
      status: 'published',
      limit: 4,
      by: 'published',
    })
  })

  it('hides, not rejects, on one touch, and says whose photo it was', async () => {
    const { api } = server([photo('a', 'Léa'), photo('b', 'Sacha')])
    renderBlock(api)
    await userEvent.click(await removeButton('Léa'))
    expect(api.moderate).toHaveBeenCalledExactlyOnceWith(SLUG, 'a', 'hide')
    expect(await screen.findByRole('status')).toHaveTextContent(fr.removeFromScreen.removed('Léa'))
    expect(screen.queryByRole('button', { name: removeName('Léa') })).toBeNull()
    expect(screen.getByRole('button', { name: removeName('Sacha') })).toBeVisible()
  })

  it('puts the photo back with Annuler by publishing it again', async () => {
    const { api } = server([photo('a', 'Léa')])
    renderBlock(api)
    await userEvent.click(await removeButton('Léa'))
    await userEvent.click(await screen.findByRole('button', { name: fr.removeFromScreen.undo }))
    expect(api.moderate).toHaveBeenLastCalledWith(SLUG, 'a', 'publish', 'hidden')
    expect(await removeButton('Léa')).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.removeFromScreen.undo })).toBeNull()
  })

  it('leaves a photo another moderator moved meanwhile alone, and says it was not restored', async () => {
    const { api } = server([photo('a', 'Léa')])
    renderBlock(api)
    await userEvent.click(await removeButton('Léa'))
    vi.mocked(api.moderate).mockRejectedValueOnce(new ApiError(409, 'moderation.statusChanged'))

    await userEvent.click(await screen.findByRole('button', { name: fr.removeFromScreen.undo }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      fr.errors['moderation.statusChanged'],
    )
    expect(screen.queryByRole('button', { name: removeName('Léa') })).toBeNull()
  })

  it('keeps all four undo notices when four photos go in quick succession', async () => {
    const { api } = server([
      photo('a', 'Léa'),
      photo('b', 'Sacha'),
      photo('c', 'Noa'),
      photo('d', 'Tom'),
    ])
    renderBlock(api)
    for (const author of ['Léa', 'Sacha', 'Noa', 'Tom']) {
      await userEvent.click(await removeButton(author))
    }
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: fr.removeFromScreen.undo })).toHaveLength(4),
    )
  })

  it('says "removed from the reveal", not "from the screen", before a reveal', async () => {
    const { api } = server([photo('a', 'Léa')])
    renderBlock(api, { open: true, kind: 'beforeReveal' })
    await userEvent.click(await removeButton('Léa'))
    expect(await screen.findByRole('status')).toHaveTextContent(
      fr.removeFromScreen.removedBeforeReveal('Léa'),
    )
  })

  it('opens by itself when the event goes from manual to automatic publication', async () => {
    const { api } = server([photo('a', 'Léa')])
    const view = renderBlock(api, { open: false, kind: 'onScreen' })
    expect(screen.queryByRole('button', { name: removeName('Léa') })).toBeNull()

    view.rerender(<RemoveFromScreenBlock slug={SLUG} facts={open} />)

    expect(await removeButton('Léa')).toBeVisible()
    expect(screen.queryByRole('button', { name: new RegExp(fr.removeFromScreen.title) })).toBeNull()
  })

  it('removes the photo the button was drawn for, by id, after another arrived in front', async () => {
    const { api, add } = server([photo('a', 'Léa')])
    renderBlock(api)
    const lea = await removeButton('Léa')
    add(photo('n', 'Noa'))
    act(() => FakeEventSource.latest('the console').emitSignal('photo.created'))
    await removeButton('Noa')
    await userEvent.click(lea)
    expect(api.moderate).toHaveBeenCalledExactlyOnceWith(SLUG, 'a', 'hide')
  })

  it('shows a photo that reached the screen between its first read and its stream opening', async () => {
    // A fresh stream replays nothing: the photo was signalled to nobody, and the host would look
    // for the one to take off the screen in a list that does not hold it.
    const { api, add } = server([photo('a', 'Léa')])
    renderBlock(api)
    await removeButton('Léa')
    add(photo('n', 'Noa'))

    act(() => FakeEventSource.latest('the console').emitOpen())

    await removeButton('Noa')
    expect(api.moderationQueue).toHaveBeenCalledTimes(2)
  })

  it('does not show a removed photo again from a read that started before the answer', async () => {
    const { api } = server([photo('a', 'Léa')])
    let release: (() => void) | undefined
    const original = vi.mocked(api.moderationQueue).getMockImplementation()
    if (original === undefined) throw new Error('no implementation')
    renderBlock(api)
    await removeButton('Léa')
    // The next read is slow: it describes the world as it was before the decision.
    vi.mocked(api.moderationQueue).mockImplementationOnce(async (...args) => {
      const stale = await original(...args)
      await new Promise<void>((resolve) => {
        release = resolve
      })
      return { ...stale, items: [photo('a', 'Léa')] }
    })
    act(() => FakeEventSource.latest('the console').emitSignal('photo.moderated'))
    await waitFor(() => expect(release).toBeDefined(), { timeout: 3000 })
    await userEvent.click(screen.getByRole('button', { name: removeName('Léa') }))
    await act(async () => {
      release?.()
    })
    expect(screen.queryByRole('button', { name: removeName('Léa') })).toBeNull()
  })

  it('puts the photo back and says so when the server refuses', async () => {
    const { api } = server([photo('a', 'Léa')])
    vi.mocked(api.moderate).mockRejectedValueOnce(new ApiError(409, 'photo.illegalTransition'))
    renderBlock(api)
    await userEvent.click(await removeButton('Léa'))
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(await removeButton('Léa')).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.removeFromScreen.undo })).toBeNull()
  })

  it('shows a failure, never an empty grid, when the first read fails', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn().mockRejectedValue(new ApiError(403, 'client.suspended')),
    })
    renderBlock(api)
    expect(await screen.findByRole('alert')).toBeVisible()
    expect(screen.queryByText(fr.removeFromScreen.empty)).toBeNull()
  })

  it('says it is empty when nothing is on the screen', async () => {
    renderBlock(server([]).api)
    expect(await screen.findByText(fr.removeFromScreen.empty)).toBeVisible()
  })

  it('speaks of the reveal before a disposable camera is revealed', async () => {
    renderBlock(server([photo('a', 'Léa')]).api, { open: true, kind: 'beforeReveal' })
    expect(
      await screen.findByRole('heading', { name: fr.removeFromScreen.titleBeforeReveal }),
    ).toBeVisible()
    expect(screen.getByText(fr.removeFromScreen.hintBeforeReveal)).toBeVisible()
  })

  describe('folded in manual publication', () => {
    it('reads nothing until it is opened', async () => {
      const { api } = server([photo('a', 'Léa')])
      renderBlock(api, { open: false, kind: 'onScreen' })
      const toggle = screen.getByRole('button', { name: new RegExp(fr.removeFromScreen.title) })
      expect(toggle).toHaveAttribute('aria-expanded', 'false')
      expect(api.moderationQueue).not.toHaveBeenCalled()
      expect(FakeEventSource.instances).toHaveLength(0)

      await userEvent.click(toggle)
      expect(toggle).toHaveAttribute('aria-expanded', 'true')
      await removeButton('Léa')
      expect(api.moderationQueue).toHaveBeenCalled()
    })
  })

  describe('the refusal', () => {
    it('refuses only after the confirmation of "more options"', async () => {
      const { api } = server([photo('a', 'Léa')])
      renderBlock(api)
      await removeButton('Léa')
      await userEvent.click(screen.getByRole('button', { name: moreName('Léa') }))
      await userEvent.click(
        within(screen.getByRole('dialog')).getByRole('button', {
          name: fr.moderation.rejectPhoto('Léa'),
        }),
      )
      expect(api.moderate).not.toHaveBeenCalled()
      await userEvent.click(screen.getByRole('button', { name: fr.removeFromScreen.rejectConfirm }))
      expect(api.moderate).toHaveBeenCalledExactlyOnceWith(SLUG, 'a', 'reject')
    })
  })
})

afterEach(() => vi.unstubAllGlobals())
