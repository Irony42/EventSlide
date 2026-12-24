import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ModerationPage } from './ModerationPage'
import toolbarStyles from './components/ModerationToolbar.module.css'
import { heldModerationServer, moderationServer } from './testing/moderationServer'
import {
  aModerationClip,
  aModerationPhoto,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import type { Api } from '../../lib/api/client'
import type { ModerationPhotoDto, ModerationQueueResponse } from '../../lib/api/dto'
import { FakeEventSource } from '../../testing/fakeEventSource'

/**
 * The console, from the host's side of the laptop.
 *
 * The stream is driven through a stand-in for `EventSource` rather than a real
 * connection: what these tests are about is that a signal makes the console refetch,
 * not that a socket can be opened. `useEventStream` owns the transport and has its own
 * test.
 */
const stream = (): FakeEventSource => FakeEventSource.latest('the console')

/** What the server sends when something in the event changed. Never data. */
const emitSignal = (type: string): void => {
  act(() => {
    stream().emitSignal(type)
  })
}

const emitConnected = (): void => {
  act(() => {
    stream().emitOpen()
  })
}

const SLUG = 'camille-et-sacha'

const queueOf = (
  items: readonly ModerationPhotoDto[],
  pendingCount = items.filter((item) => item.status === 'pending').length,
): ModerationQueueResponse => ({ items, pendingCount, nextCursor: null })

const lea = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-1', authorName: 'Léa', caption: 'Les confettis', ...overrides })

const sacha = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-2', authorName: 'Sacha', caption: null, ...overrides })

const renderConsole = (api: Api) =>
  renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, {
    api,
    route: `/admin/events/${SLUG}/moderation`,
    path: '/admin/events/:slug/moderation',
  })

/** The "Publiées" tab: where a photo that is on the wall is listed, and from which it leaves when it is taken off. */
const showPublished = async (): Promise<void> => {
  await userEvent.click(await screen.findByRole('button', { name: fr.moderation.filterPublished }))
}

const cardOf = (author: string): HTMLElement =>
  screen.getByRole('article', { name: fr.moderation.photoOf(author) })

describe('ModerationPage', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('badges a photograph that came through Telegram, and no other (spec 27)', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea({ via: 'telegram' }), sacha()])),
    })

    renderConsole(api)
    await screen.findByRole('article', { name: fr.moderation.photoOf('Léa') })

    expect(within(cardOf('Léa')).getByText(fr.channels.viaTelegram)).toBeInTheDocument()
    expect(within(cardOf('Sacha')).queryByText(fr.channels.viaTelegram)).toBeNull()
  })

  it('marks the rehearsal’s photograph with a "Test" pill, and no other (spec 38)', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea({ isTest: true }), sacha()])),
    })

    renderConsole(api)
    await screen.findByRole('article', { name: fr.moderation.photoOf('Léa') })

    expect(within(cardOf('Léa')).getByText(fr.preparation.testPill)).toBeInTheDocument()
    expect(within(cardOf('Sacha')).queryByText(fr.preparation.testPill)).toBeNull()
  })

  it('shows a wait while the first queue is loading', () => {
    const api = fakeApi({
      moderationQueue: vi.fn(() => new Promise<ModerationQueueResponse>(() => {})),
    })

    renderConsole(api)

    expect(screen.getByText(fr.app.loading)).toBeInTheDocument()
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('says the queue is empty and that no reload is needed', async () => {
    // 1.0 rendered a bare empty grid here, which is indistinguishable from a screen
    // that failed to load — and a host with a projector waiting reloads, then reboots.
    renderConsole(fakeApi())

    expect(await screen.findByText(fr.moderation.empty)).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.emptyHint)).toBeInTheDocument()
  })

  it('offers a retry when the queue could not be loaded', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => {
        throw ApiError.network()
      }),
    })
    renderConsole(api)

    expect(await screen.findByText(fr.moderation.loadFailed)).toBeInTheDocument()
    expect(screen.getByText(fr.errors.network)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: fr.app.retry }))

    expect(api.moderationQueue).toHaveBeenCalledTimes(2)
  })

  it('offers the list of events inside the failure itself, beside the retry', async () => {
    renderConsole(
      fakeApi({
        moderationQueue: vi.fn(() => Promise.reject(new ApiError(404, 'event.notFound'))),
      }),
    )

    await screen.findByText(fr.moderation.loadFailed)

    // The failure's own way out, beside Réessayer and not only in the trail above it: an address
    // that does not exist or an access that was withdrawn is not mended by asking again.
    const failure = screen.getByRole('alert')
    expect(within(failure).getByRole('button', { name: fr.app.retry })).toBeVisible()
    expect(within(failure).getByRole('link', { name: fr.admin.events })).toHaveAttribute(
      'href',
      '/admin',
    )
  })

  it('offers the phone’s screen of the same queue, for a device taken for a laptop by mistake', async () => {
    const onSwitchView = vi.fn()
    renderWithProviders(<ModerationPage onSwitchView={onSwitchView} />, {
      api: fakeApi(),
      route: `/admin/events/${SLUG}/moderation`,
      path: '/admin/events/:slug/moderation',
    })

    await userEvent.click(await screen.findByRole('button', { name: fr.moderation.openMobile }))

    expect(onSwitchView).toHaveBeenCalledOnce()
  })

  it('lists what has arrived, with the caption, the author and the status as a word', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)

    const card = await screen.findByTestId('moderation-card')

    expect(within(card).getByText('Les confettis')).toBeInTheDocument()
    expect(within(card).getByText(fr.moderation.by('Léa'))).toBeInTheDocument()
    // Colour is never the only signal: the border tint is paired with this word and
    // with the Badge's glyph, for a red-green colourblind host under stage lighting.
    expect(within(card).getByText(fr.moderation.statePending)).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.pending(1))).toBeInTheDocument()
  })

  it('loads thumbnails lazily at a known size, so the grid does not reflow', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    const thumbnail = screen.getByRole('button', { name: fr.moderation.enlargePhoto('Léa') })
    const image = thumbnail.querySelector('img')
    if (image === null) throw new Error('the tile rendered no thumbnail')

    expect(image).toHaveAttribute('loading', 'lazy')
    expect(image).toHaveAttribute('decoding', 'async')
    expect(image).toHaveAttribute('width', '2560')
    expect(image).toHaveAttribute('height', '1707')
  })

  it('reads every field of a row as French copy, never as the word undefined', async () => {
    // The regression this protects: the queue row the server sent carried neither the
    // caption, nor the sender, nor the dimensions, while this type claimed all three —
    // so a host moderating a real event read "par undefined" and "undefined × undefined
    // pixels" on every card, and both sides typechecked. The card is asserted field by
    // field here, and `undefined` is checked for by name, because a value that reaches
    // the screen as the string "undefined" is the shape this defect takes.
    const api = fakeApi({
      moderationQueue: vi.fn(async () =>
        queueOf([lea({ caption: 'Les confettis', authorName: 'Léa', width: 2560, height: 1707 })]),
      ),
    })
    renderConsole(api)

    const card = await screen.findByTestId('moderation-card')

    expect(within(card).getByText('Les confettis')).toBeInTheDocument()
    expect(within(card).getByText(fr.moderation.by('Léa'))).toBeInTheDocument()
    expect(within(card).getByText(fr.moderation.dimensions(2560, 1707))).toBeInTheDocument()
    expect(card).not.toHaveTextContent('undefined')
  })

  it('says a photo carries no caption instead of leaving the line out', async () => {
    // An absent line reads exactly like a caption that failed to arrive, and the host is
    // about to decide whether that text goes on a wall in front of the room.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([sacha()])) })
    renderConsole(api)

    const card = await screen.findByTestId('moderation-card')

    expect(within(card).getByText(fr.moderation.noCaption)).toBeInTheDocument()
    expect(card).not.toHaveTextContent('undefined')
  })

  it('names every decision after the photo it acts on', async () => {
    // A screen-reader user working a queue of a hundred has to know which photo a
    // button belongs to. 1.0 shipped four unlabelled icon buttons per tile.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    const card = await screen.findByTestId('moderation-card')

    expect(
      within(card).getByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
    ).toBeInTheDocument()
    expect(
      within(card).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
    ).toBeInTheDocument()
    expect(
      within(card).getByRole('checkbox', { name: fr.moderation.selectPhoto('Léa') }),
    ).toBeInTheDocument()
  })

  describe('offers only the decisions the server says a photo may take (MOD-4)', () => {
    const buttonNames = (card: HTMLElement) =>
      within(card)
        .getAllByRole('button')
        .map((button) => button.getAttribute('aria-label') ?? '')
        .filter((name) => !name.startsWith('Agrandir'))

    it('offers a waiting photo Publier and Refuser, and no way to take it off a screen it is not on', async () => {
      renderConsole(fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) }))
      const card = await screen.findByTestId('moderation-card')

      expect(buttonNames(card)).toEqual([
        fr.moderation.publishPhoto('Léa'),
        fr.moderation.rejectPhoto('Léa'),
      ])
    })

    it('offers a photo on the wall Retirer de l’écran and Refuser, and no Publier that does nothing', async () => {
      renderConsole(
        fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea({ status: 'published' })])) }),
      )
      const card = await screen.findByTestId('moderation-card')

      expect(buttonNames(card)).toEqual([
        fr.moderation.hidePhoto('Léa'),
        fr.moderation.rejectPhoto('Léa'),
        // The host's star, offered on a photo that is on the wall (spec 08).
        fr.moderation.highlight,
      ])
    })

    it('words the publication of a photo taken off the screen as putting it back', async () => {
      renderConsole(
        fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea({ status: 'hidden' })])) }),
      )
      const card = await screen.findByTestId('moderation-card')

      expect(buttonNames(card)).toEqual([
        fr.moderation.republishPhoto('Léa'),
        fr.moderation.rejectPhoto('Léa'),
      ])
      expect(within(card).getByText(fr.moderation.republish)).toBeInTheDocument()
    })

    it('words the publication of a refused photo as publishing it anyway, and offers nothing else', async () => {
      renderConsole(
        fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea({ status: 'rejected' })])) }),
      )
      const card = await screen.findByTestId('moderation-card')

      expect(buttonNames(card)).toEqual([fr.moderation.publishAnywayPhoto('Léa')])
    })

    it('offers no decision, and does not crash, on a row from a server that does not say (absent allowedDecisions)', async () => {
      // A console bundle that outlives a server rollback reads rows without the field.
      // Every button list used to map over it and the tab threw a TypeError.
      const { allowedDecisions: absent, ...bare } = lea()
      void absent
      renderConsole(
        fakeApi({
          moderationQueue: vi.fn(async () => queueOf([bare as unknown as ModerationPhotoDto])),
        }),
      )
      const card = await screen.findByTestId('moderation-card')

      expect(buttonNames(card)).toEqual([])
      await userEvent.click(
        await screen.findByRole('button', { name: fr.moderation.enlargePhoto('Léa') }),
      )
      expect(await screen.findByRole('dialog')).toBeInTheDocument()
    })

    it('shows exactly what the row says, whatever its status', async () => {
      // The console holds no table of its own: a row the server allows one thing on has
      // that button alone, which is what proves the card reads the row and not the status.
      renderConsole(
        fakeApi({
          moderationQueue: vi.fn(async () => queueOf([lea({ allowedDecisions: ['hide'] })])),
        }),
      )
      const card = await screen.findByTestId('moderation-card')

      expect(buttonNames(card)).toEqual([fr.moderation.hidePhoto('Léa')])
    })

    it('says why a key did nothing, instead of answering with a red notice', async () => {
      const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
      renderConsole(api)
      await screen.findByTestId('moderation-card')

      await userEvent.keyboard('j')
      await userEvent.keyboard('h')

      expect(api.moderate).not.toHaveBeenCalled()
      expect(await screen.findByText(fr.moderation.notOnScreen)).toBeInTheDocument()
      // And the keyboard stays where it was: nothing was decided, so nothing moved on.
      expect(cardOf('Léa')).toHaveFocus()
    })

    it('says a photo is already on the screen when P is pressed on it', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () => queueOf([lea({ status: 'published' })])),
      })
      renderConsole(api)
      await screen.findByTestId('moderation-card')

      await userEvent.keyboard('j')
      await userEvent.keyboard('p')

      expect(api.moderate).not.toHaveBeenCalled()
      expect(await screen.findByText(fr.moderation.alreadyOnScreen)).toBeInTheDocument()
    })

    it('says a photo is already refused when R is pressed on it', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () => queueOf([lea({ status: 'rejected' })])),
      })
      renderConsole(api)
      await screen.findByTestId('moderation-card')

      await userEvent.keyboard('j')
      await userEvent.keyboard('r')

      expect(api.moderate).not.toHaveBeenCalled()
      expect(await screen.findByText(fr.moderation.alreadyRefused)).toBeInTheDocument()
    })

    it('puts the same short list in the lightbox, with what the two removals cost a guest', async () => {
      renderConsole(
        fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea({ status: 'published' })])) }),
      )
      await userEvent.click(
        await screen.findByRole('button', { name: fr.moderation.enlargePhoto('Léa') }),
      )
      const dialog = await screen.findByRole('dialog')

      expect(
        within(dialog).getByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
      ).toBeInTheDocument()
      expect(
        within(dialog).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
      ).toBeInTheDocument()
      expect(
        within(dialog).queryByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
      ).toBeNull()
      expect(within(dialog).getByText(fr.moderation.decisionsExplained)).toBeInTheDocument()
    })

    it('explains Refusées and Retirées on their filters', async () => {
      renderConsole(fakeApi())
      await screen.findByText(fr.moderation.empty)

      expect(screen.getByRole('button', { name: fr.moderation.filterRejected })).toHaveAttribute(
        'title',
        fr.moderation.filterRejectedHint,
      )
      expect(screen.getByRole('button', { name: fr.moderation.filterHidden })).toHaveAttribute(
        'title',
        fr.moderation.filterHiddenHint,
      )
    })
  })

  describe('Z and the notices after a decision (MOD-1)', () => {
    it('takes a publication back off the wall on Z, from "En attente"', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () => queueOf([lea()])),
        moderateBulk: vi.fn(async () => ({ applied: ['photo-1'], skipped: [] })),
      })
      renderConsole(api)
      const card = await screen.findByTestId('moderation-card')

      await userEvent.click(
        within(card).getByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
      )
      // "Retirer", because that is what the button does to a photo that was waiting.
      expect(
        await screen.findByRole('button', { name: fr.moderation.undoPublish }),
      ).toBeInTheDocument()

      await userEvent.keyboard('z')

      expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1'], 'hide')
    })

    it('takes a publication back off the wall from the notice’s own button', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () => queueOf([lea()])),
        moderateBulk: vi.fn(async () => ({ applied: ['photo-1'], skipped: [] })),
      })
      renderConsole(api)
      const card = await screen.findByTestId('moderation-card')

      await userEvent.click(
        within(card).getByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
      )
      await userEvent.click(await screen.findByRole('button', { name: fr.moderation.undoPublish }))

      expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1'], 'hide')
      expect(await screen.findByText(fr.moderation.removed(1))).toBeInTheDocument()
    })

    it('answers Z after a refusal by saying a refusal is final, and where the photo is', async () => {
      const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
      renderConsole(api)
      const card = await screen.findByTestId('moderation-card')

      await userEvent.click(
        within(card).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
      )
      await screen.findByText(fr.moderation.refused(1))
      await userEvent.keyboard('z')

      expect(await screen.findByText(fr.moderation.refusalNotUndoable)).toBeInTheDocument()
      expect(screen.queryByText(fr.moderation.nothingToUndo)).toBeNull()
      expect(api.moderateBulk).not.toHaveBeenCalled()
    })

    it('forgets the refusal once a later decision can be undone', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])),
      })
      renderConsole(api)
      const cards = await screen.findAllByTestId('moderation-card')

      await userEvent.click(
        within(cards[0] as HTMLElement).getByRole('button', {
          name: fr.moderation.rejectPhoto('Léa'),
        }),
      )
      await screen.findByText(fr.moderation.refused(1))
      await userEvent.click(
        await screen.findByRole('button', { name: fr.moderation.publishPhoto('Sacha') }),
      )
      await userEvent.keyboard('z')
      await userEvent.keyboard('z')

      expect(await screen.findByText(fr.moderation.nothingToUndo)).toBeInTheDocument()
      expect(screen.queryByText(fr.moderation.refusalNotUndoable)).toBeNull()
    })

    it('says where a refused photo went, and goes there on a touch', async () => {
      const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
      renderConsole(api)
      const card = await screen.findByTestId('moderation-card')

      await userEvent.click(
        within(card).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
      )
      await userEvent.click(await screen.findByRole('button', { name: fr.moderation.seeRejected }))

      expect(api.moderationQueue).toHaveBeenLastCalledWith(
        SLUG,
        { status: 'rejected' },
        expect.anything(),
      )
      expect(screen.getByRole('button', { name: fr.moderation.filterRejected })).toHaveAttribute(
        'aria-pressed',
        'true',
      )
    })

    it('does not offer that link after a refusal that can be taken back', async () => {
      // A photo on the wall that was refused is undone with "Annuler"; it needs no pointer
      // to where it went.
      renderConsole(
        fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea({ status: 'published' })])) }),
      )
      const card = await screen.findByTestId('moderation-card')

      await userEvent.click(
        within(card).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
      )

      expect(await screen.findByRole('button', { name: fr.moderation.undo })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: fr.moderation.seeRejected })).toBeNull()
    })
  })

  describe('a bulk refusal asks first when nothing can take it back (MOD-9)', () => {
    const threeWaiting = () => [
      lea(),
      sacha(),
      aModerationPhoto({ id: 'photo-3', authorName: 'Camille' }),
    ]

    it('asks before refusing three waiting photos from the button, and does nothing on Annuler', async () => {
      const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf(threeWaiting())) })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(3) }))

      const dialog = await screen.findByRole('dialog')
      expect(within(dialog).getByText(fr.moderation.confirmRejectTitle(3))).toBeInTheDocument()
      expect(api.moderateBulk).not.toHaveBeenCalled()

      await userEvent.click(within(dialog).getByRole('button', { name: fr.app.cancel }))

      expect(api.moderateBulk).not.toHaveBeenCalled()
      // The selection is kept: the host changed their mind about refusing, not about the pick.
      expect(screen.getByText(fr.moderation.selected(3))).toBeInTheDocument()
    })

    it('refuses once the host confirms, and drops the selection', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () => queueOf(threeWaiting())),
        moderateBulk: vi.fn(async () => ({
          applied: ['photo-1', 'photo-2', 'photo-3'],
          skipped: [],
        })),
      })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(3) }))

      await userEvent.click(
        within(await screen.findByRole('dialog')).getByRole('button', {
          name: fr.moderation.confirmRejectLabel(3),
        }),
      )

      expect(api.moderateBulk).toHaveBeenCalledWith(
        SLUG,
        ['photo-1', 'photo-2', 'photo-3'],
        'reject',
      )
      expect(screen.queryByText(fr.moderation.selected(3))).toBeNull()
    })

    it('asks on R too, which is the keystroke that hit forty photos by accident', async () => {
      const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf(threeWaiting())) })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

      await userEvent.keyboard('r')

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      expect(api.moderateBulk).not.toHaveBeenCalled()
    })

    it('does not ask for two photos, which is a deliberate pick', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])),
        moderateBulk: vi.fn(async () => ({ applied: ['photo-1', 'photo-2'], skipped: [] })),
      })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(2) }))

      expect(screen.queryByRole('dialog')).toBeNull()
      expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1', 'photo-2'], 'reject')
    })

    it('does not ask when everything chosen is on the wall, because the notice takes it back', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async () =>
          queueOf(
            threeWaiting().map((photo) => aModerationPhoto({ ...photo, status: 'published' })),
          ),
        ),
        moderateBulk: vi.fn(async () => ({
          applied: ['photo-1', 'photo-2', 'photo-3'],
          skipped: [],
        })),
      })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(3) }))

      expect(screen.queryByRole('dialog')).toBeNull()
      expect(api.moderateBulk).toHaveBeenCalled()
    })

    it('asks before refusing three hidden photos, which no notice takes back', async () => {
      // A refused photo may only return to the wall, so refusing a hidden one has no undo.
      const api = fakeApi({
        moderationQueue: vi.fn(async () =>
          queueOf(threeWaiting().map((photo) => aModerationPhoto({ ...photo, status: 'hidden' }))),
        ),
      })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(3) }))

      expect(await screen.findByRole('dialog')).toBeInTheDocument()
      expect(api.moderateBulk).not.toHaveBeenCalled()
    })

    it('does not refuse a photo another moderator took off the queue while the question was open', async () => {
      let round = 0
      const api = fakeApi({
        moderationQueue: vi.fn(async () => {
          round += 1
          const all = threeWaiting()
          return queueOf(round === 1 ? all : [all[0]!, all[2]!])
        }),
        moderateBulk: vi.fn(async () => ({ applied: ['photo-1', 'photo-3'], skipped: [] })),
      })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(3) }))
      const dialog = await screen.findByRole('dialog')
      emitSignal('photo.moderated')
      await waitFor(() => expect(api.moderationQueue).toHaveBeenCalledTimes(2))
      await act(async () => {})

      await userEvent.click(
        within(dialog).getByRole('button', { name: fr.moderation.confirmRejectLabel(3) }),
      )

      expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1', 'photo-3'], 'reject')
    })

    it('does not refuse a photo another moderator published while the question was open', async () => {
      let round = 0
      const api = fakeApi({
        moderationQueue: vi.fn(async () => {
          round += 1
          const all = threeWaiting()
          return queueOf(
            round === 1
              ? all
              : [all[0]!, aModerationPhoto({ ...all[1]!, status: 'published' }), all[2]!],
          )
        }),
        moderateBulk: vi.fn(async () => ({ applied: ['photo-1', 'photo-3'], skipped: [] })),
      })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(3) }))
      const dialog = await screen.findByRole('dialog')
      emitSignal('photo.moderated')
      await waitFor(() => expect(api.moderationQueue).toHaveBeenCalledTimes(2))
      await act(async () => {})

      await userEvent.click(
        within(dialog).getByRole('button', { name: fr.moderation.confirmRejectLabel(3) }),
      )

      expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1', 'photo-3'], 'reject')
    })

    it('keeps the shortcuts quiet while the question is open', async () => {
      const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf(threeWaiting())) })
      renderConsole(api)
      await screen.findAllByTestId('moderation-card')
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))
      await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(3) }))
      await screen.findByRole('dialog')

      await userEvent.keyboard('p')

      expect(api.moderateBulk).not.toHaveBeenCalled()
    })
  })

  it('names the decisions on an anonymous guest’s photo without inventing a name', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea({ authorName: null })])),
    })
    renderConsole(api)
    const card = await screen.findByTestId('moderation-card')

    expect(within(card).getByText(fr.moderation.byAnonymous)).toBeInTheDocument()
    expect(
      within(card).getByRole('button', {
        name: fr.moderation.publishPhoto(fr.moderation.anonymousInName),
      }),
    ).toBeInTheDocument()
  })

  it('shows a decision before the server confirms it', async () => {
    const { endpoints, hold } = heldModerationServer([lea()])
    const api = fakeApi(endpoints)
    renderConsole(api)
    const card = await screen.findByTestId('moderation-card')
    const answer = hold('moderate')

    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
    )

    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'publish')
    expect(within(card).getByText(fr.moderation.statePublished)).toBeInTheDocument()
    // The count is the number the host glances at; it has to move with the decision.
    expect(screen.getByText(fr.moderation.pending(0))).toBeInTheDocument()

    // Once the server has answered, the queue it reads no longer holds the photo.
    answer.settle()
    await waitFor(() => expect(card).not.toBeInTheDocument())
    expect(await screen.findByText(fr.moderation.empty)).toBeInTheDocument()
  })

  it('puts the photo back when the server refuses the decision', async () => {
    let refuse: ((cause: unknown) => void) | undefined
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea()])),
      moderate: vi.fn(
        () =>
          new Promise<void>((_resolve, reject) => {
            refuse = reject
          }),
      ),
    })
    renderConsole(api)
    const card = await screen.findByTestId('moderation-card')
    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
    )
    expect(within(card).getByText(fr.moderation.statePublished)).toBeInTheDocument()

    await act(async () => {
      refuse?.(new ApiError(409, 'photo.illegalTransition'))
    })

    expect(within(card).getByText(fr.moderation.statePending)).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.pending(1))).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(fr.errors['photo.illegalTransition'])
  })

  it('undoes a decision, putting the photo back where it was', async () => {
    const api = fakeApi(moderationServer([lea({ status: 'published' })]))
    renderConsole(api)
    await showPublished()
    const card = await screen.findByTestId('moderation-card')
    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
    )
    // Taken off the wall, so it leaves the tab that lists what is on it.
    await waitFor(() => expect(card).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.undo }))

    // The previous status is the client's to keep and to supply: the server records
    // what a decision moved a photo to, never where it came from.
    expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1'], 'publish')
    expect(
      within(await screen.findByTestId('moderation-card')).getByText(fr.moderation.statePublished),
    ).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.undone)).toBeInTheDocument()
  })

  it('undoes a bulk reject fired by accident', async () => {
    const api = fakeApi(
      moderationServer([lea({ status: 'published' }), sacha({ status: 'published' })]),
    )
    renderConsole(api)
    await showPublished()
    await screen.findAllByTestId('moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkReject(2) }))
    expect(await screen.findByText(fr.moderation.emptyFiltered)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.undo }))

    await waitFor(() =>
      expect(api.moderateBulk).toHaveBeenLastCalledWith(SLUG, ['photo-1', 'photo-2'], 'publish'),
    )
    expect(await within(cardOf('Léa')).findByText(fr.moderation.statePublished)).toBeInTheDocument()
    expect(within(cardOf('Sacha')).getByText(fr.moderation.statePublished)).toBeInTheDocument()
  })

  it('offers no undo for a decision that cannot be reversed', async () => {
    // Nothing puts a photo back to `pending`: no decision verb produces that status.
    // Offering "annuler" and then publishing an unapproved photo instead would break
    // the one promise the host is given.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    const card = await screen.findByTestId('moderation-card')

    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
    )

    expect(await screen.findByText(fr.moderation.refused(1))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.moderation.undo })).toBeNull()
  })

  it('keeps the undo reachable while the host looks up at the projector', async () => {
    /**
     * The one test in this file that drives the DOM directly instead of through
     * `userEvent`, and the only one with no `findBy`.
     *
     * Testing Library's async helpers decide whether the clock is faked by looking for
     * a `jest` global, which vitest does not define — so under fake timers they wait
     * on a `setTimeout` that will never fire and the test hangs rather than failing.
     * Only `setTimeout` is faked here for the same reason: faking the whole clock takes
     * `setImmediate` with it, which is how React's `act` drains its queue.
     */
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea({ status: 'published' })])),
      moderateBulk: vi.fn(async () => ({ applied: ['photo-1'], skipped: [] })),
    })
    renderConsole(api)
    await act(async () => {})
    const card = screen.getByTestId('moderation-card')

    await act(async () => {
      within(card)
        .getByRole('button', { name: fr.moderation.hidePhoto('Léa') })
        .click()
    })
    expect(screen.getByRole('button', { name: fr.moderation.undo })).toBeInTheDocument()

    // Past the four seconds an ordinary notice lives. A host presses a key, looks up at
    // the screen in the room, looks back — an undo that expired in between is worse
    // than no undo at all, because they believed the decision was reversible.
    act(() => {
      vi.advanceTimersByTime(5_000)
    })

    expect(screen.getByRole('button', { name: fr.moderation.undo })).toBeInTheDocument()

    act(() => {
      vi.advanceTimersByTime(5_000)
    })

    expect(screen.queryByRole('button', { name: fr.moderation.undo })).toBeNull()
  })

  it('reports the photos a batch left alone', async () => {
    const api = fakeApi(
      // `hidden` is unreachable from `pending`, so the batch skips Sacha's photo
      // instead of failing all of it.
      moderationServer([lea({ status: 'published' }), sacha()], { skip: ['photo-2'] }),
    )
    renderConsole(api)
    // "Toutes", where a published photo and a waiting one sit side by side.
    await userEvent.click(await screen.findByRole('button', { name: fr.moderation.filterAll }))
    await screen.findAllByTestId('moderation-card')
    await userEvent.click(screen.getByRole('checkbox', { name: fr.moderation.selectPhoto('Léa') }))
    await userEvent.click(
      screen.getByRole('checkbox', { name: fr.moderation.selectPhoto('Sacha') }),
    )
    expect(screen.getByText(fr.moderation.selected(2))).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkHide(2) }))

    expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1', 'photo-2'], 'hide')
    expect(await screen.findByText(fr.moderation.bulkSkipped(1))).toBeInTheDocument()
    expect(within(cardOf('Léa')).getByText(fr.moderation.stateHidden)).toBeInTheDocument()
    // The optimism was wrong for the skipped one, so it goes back where it was.
    expect(within(cardOf('Sacha')).getByText(fr.moderation.statePending)).toBeInTheDocument()
  })

  it('refetches the queue when the stream says a photo arrived', async () => {
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async () => {
        answered += 1
        return answered === 1 ? queueOf([lea()]) : queueOf([lea(), sacha()])
      }),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')
    expect(screen.getAllByTestId('moderation-card')).toHaveLength(1)

    // A signal, not a payload: the console refetches rather than trusting a push.
    emitSignal('photo.uploaded')

    await waitFor(() => expect(screen.getAllByTestId('moderation-card')).toHaveLength(2))
    expect(api.moderationQueue).toHaveBeenCalledTimes(2)
  })

  it('reads the queue again when the stream reopens after a drop', async () => {
    // The server drops an event's replay log when the last connection leaves, so a console
    // that was alone on it gets no signal for what arrived during the gap.
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async () => {
        answered += 1
        return answered === 1 ? queueOf([lea()]) : queueOf([lea(), sacha()])
      }),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')
    // The drop comes before any open: only the reconnection can explain the read, not the first open.
    act(() => stream().emitDrop())

    act(() => stream().emitOpen())

    await waitFor(() => expect(screen.getAllByTestId('moderation-card')).toHaveLength(2))
  })

  it('shows a photo that arrived between the first read and the stream opening', async () => {
    // A fresh stream replays nothing: the upload was signalled to nobody.
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async () => {
        answered += 1
        return answered === 1 ? queueOf([lea()]) : queueOf([lea(), sacha()])
      }),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    act(() => stream().emitOpen())

    await waitFor(() => expect(screen.getAllByTestId('moderation-card')).toHaveLength(2))
    expect(api.moderationQueue).toHaveBeenCalledTimes(2)
  })

  /**
   * What moves when a photo arrives — roadmap 11.2.
   *
   * The attribute rather than the animation: jsdom has no compositor and a computed
   * `animation` there says only that a string was parsed. What is worth protecting is the
   * decision — *which* tile is marked — and that is `useArrivals`, asserted through the DOM
   * it produces because a set returned by a hook is not what the stylesheet reads.
   */
  const arrivalOf = (author: string): string | null =>
    cardOf(author).closest('li')?.getAttribute('data-arrival') ?? null

  it('marks the tile that arrived over the stream, and only that one', async () => {
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async () => {
        answered += 1
        return answered === 1 ? queueOf([lea()]) : queueOf([sacha(), lea()])
      }),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    emitSignal('photo.uploaded')
    await waitFor(() => expect(screen.getAllByTestId('moderation-card')).toHaveLength(2))

    expect(arrivalOf('Sacha')).toBe('new')
    // The tile the host was already looking at does not move. A queue that re-animates
    // every row on every refetch is slower to read, and the stream refetches whole.
    expect(arrivalOf('Léa')).toBeNull()
  })

  it('marks nothing on the queue that was already there when the console opened', async () => {
    // Arriving at a console mid-party is one screen, not a queue full of arrivals.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')

    expect(arrivalOf('Léa')).toBeNull()
    expect(arrivalOf('Sacha')).toBeNull()
  })

  it('marks nothing when the host changes filter, however new that tab is', async () => {
    // Every photo under "Publiées" is one this screen has not shown, and none of them
    // arrived. The filter change empties the queue and reloads it, which is what makes the
    // list that comes back a first list rather than a hundred arrivals.
    const api = fakeApi({
      moderationQueue: vi.fn(async (_slug: string, query?: { status?: string }) =>
        query?.status === 'published'
          ? queueOf([sacha({ status: 'published' })])
          : queueOf([lea()]),
      ),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.filterPublished }))
    await waitFor(() => expect(screen.getAllByTestId('moderation-card')).toHaveLength(1))

    expect(arrivalOf('Sacha')).toBeNull()
  })

  it('ignores a burst of reactions, which cannot change the queue', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    emitSignal('reaction.added')

    // A room full of guests tapping hearts would otherwise refetch the console once
    // per tap, on the laptop with the least time to spare.
    expect(api.moderationQueue).toHaveBeenCalledTimes(1)
  })

  it('says when it has stopped being told about new photos', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    expect(screen.getByText(fr.moderation.liveLost)).toBeInTheDocument()

    emitConnected()

    expect(screen.getByText(fr.moderation.live)).toBeInTheDocument()
  })

  it('asks the server for the filter the host chose', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([])) })
    renderConsole(api)
    await screen.findByText(fr.moderation.empty)

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.filterRejected }))

    expect(api.moderationQueue).toHaveBeenLastCalledWith(
      SLUG,
      { status: 'rejected' },
      expect.anything(),
    )
    expect(await screen.findByText(fr.moderation.emptyFiltered)).toBeInTheDocument()
  })

  it('opens a photo full size and walks the queue with the arrow keys', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.enlargePhoto('Léa') }))
    const dialog = await screen.findByRole('dialog')

    expect(
      within(dialog).getByAltText(fr.moderation.photoAltWithCaption('Les confettis', 'Léa')),
    ).toBeInTheDocument()

    await userEvent.keyboard('{ArrowRight}')

    expect(
      within(dialog).getByRole('heading', { name: fr.moderation.photoOf('Sacha') }),
    ).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('heading', { name: fr.moderation.photoOf('Sacha') })).toBeNull()
  })

  it('decides from the lightbox, on the photo the host is looking at', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.enlargePhoto('Léa') }))
    const dialog = await screen.findByRole('dialog')

    await userEvent.click(
      within(dialog).getByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
    )

    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'publish')
    expect(screen.queryByRole('heading', { name: fr.moderation.photoOf('Léa') })).toBeNull()
  })

  it('walks the queue and decides from the keyboard alone', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')

    await userEvent.keyboard('j')
    expect(cardOf('Léa')).toHaveFocus()

    await userEvent.keyboard('p')

    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'publish')
    // The queue moves on with the host, so the next decision needs no navigation.
    expect(cardOf('Sacha')).toHaveFocus()
  })

  it('refuses the photo under the keyboard on R and takes it off the screen on H', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea(), sacha({ status: 'published' })])),
    })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')

    await userEvent.keyboard('j')
    await userEvent.keyboard('r')
    expect(api.moderate).toHaveBeenLastCalledWith(SLUG, 'photo-1', 'reject')

    await userEvent.keyboard('h')
    expect(api.moderate).toHaveBeenLastCalledWith(SLUG, 'photo-2', 'hide')
  })

  it('selects with Space and acts on the whole selection', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])),
      moderateBulk: vi.fn(async () => ({ applied: ['photo-1', 'photo-2'], skipped: [] })),
    })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')

    await userEvent.keyboard('j')
    await userEvent.keyboard(' ')
    await userEvent.keyboard('j')
    await userEvent.keyboard(' ')
    expect(screen.getByText(fr.moderation.selected(2))).toBeInTheDocument()

    await userEvent.keyboard('p')

    expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1', 'photo-2'], 'publish')
  })

  it('selects nothing on Space with no photo under the keyboard', async () => {
    // A host who has only scrolled has nothing focused. Space must not pick whichever
    // photo happens to be first: the next P would then act on a tile they never looked
    // at, which is how something unwanted reaches the projector.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')

    await userEvent.keyboard(' ')

    expect(screen.queryByText(fr.moderation.selected(1))).toBeNull()
    expect(
      screen.getByRole('checkbox', { name: fr.moderation.selectPhoto('Léa') }),
    ).not.toBeChecked()
  })

  it('drops the selection on Escape', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    await userEvent.keyboard('j')
    await userEvent.keyboard(' ')
    expect(screen.getByText(fr.moderation.selected(1))).toBeInTheDocument()

    await userEvent.keyboard('{Escape}')

    expect(screen.queryByText(fr.moderation.selected(1))).toBeNull()
  })

  it('undoes the last decision on Z', async () => {
    const api = fakeApi(moderationServer([lea({ status: 'published' })]))
    renderConsole(api)
    await showPublished()
    const card = await screen.findByTestId('moderation-card')
    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
    )
    await waitFor(() => expect(card).not.toBeInTheDocument())

    await userEvent.keyboard('z')

    expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1'], 'publish')
    expect(
      within(await screen.findByTestId('moderation-card')).getByText(fr.moderation.statePublished),
    ).toBeInTheDocument()
  })

  it('keeps the keyboard on the next photo when the one just decided leaves the tab', async () => {
    // The queue the server answers no longer holds a decided photo, so its tile is removed
    // a round trip after the key press. The host is already on the next one (the press moved
    // the focus there), and the removal must not take the focus, or the shortcuts they are
    // working through the screenful with would stop acting on a photo.
    const api = fakeApi(moderationServer([lea(), sacha()]))
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')
    await userEvent.keyboard('j')
    expect(cardOf('Léa')).toHaveFocus()

    await userEvent.keyboard('p')
    await waitFor(() => expect(screen.getAllByTestId('moderation-card')).toHaveLength(1))

    expect(cardOf('Sacha')).toHaveFocus()
    await userEvent.keyboard('r')
    expect(api.moderate).toHaveBeenLastCalledWith(SLUG, 'photo-2', 'reject')
  })

  it('does nothing on Z when there is no decision to take back', async () => {
    // Z is the one shortcut a host presses reflexively, including before they have
    // decided anything. It must not re-send the last batch, and it must not claim an
    // undo happened.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    await userEvent.keyboard('z')

    expect(api.moderateBulk).not.toHaveBeenCalled()
    expect(screen.queryByText(fr.moderation.undone)).toBeNull()
    // But it says so (MOD-1): a key that answers nothing reads as a dead keyboard.
    expect(await screen.findByText(fr.moderation.nothingToUndo)).toBeInTheDocument()
  })

  it('offers the bulk actions only once something is selected (spec 55, 3.2)', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea()])),
    })
    renderConsole(api)
    await screen.findAllByRole('checkbox')
    const selectAll = screen.getByRole('button', { name: fr.moderation.selectAll })
    const actions = () => [
      screen.queryByRole('button', { name: fr.moderation.clearSelection }),
      screen.queryByRole('button', { name: fr.moderation.bulkPublish(1) }),
      screen.queryByRole('button', { name: fr.moderation.bulkReject(1) }),
      screen.queryByRole('button', { name: fr.moderation.bulkHide(1) }),
    ]

    expect(actions()).toEqual([null, null, null, null])
    expect(screen.queryByRole('button', { name: fr.moderation.bulkPublish(0) })).toBeNull()
    // "Tout sélectionner" shares the filters' row: one row, not three.
    const filters = screen.getByRole('group', { name: fr.moderation.filterLabel })
    expect(filters.parentElement).toContainElement(selectAll)

    await userEvent.click(selectAll)

    for (const action of actions()) expect(action).toBeEnabled()
  })

  it('hides the shortcuts, and keeps their room, while the bulk actions take their place', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findAllByRole('checkbox')
    const shortcuts = screen.getByText(fr.moderation.shortcutsLine).closest('p')
    const actions = screen.getByText(fr.moderation.bulkPublish(0)).closest('[inert]')
    const covered = toolbarStyles['covered'] ?? 'missing'

    expect(shortcuts).not.toHaveClass(covered)
    // Drawn but out of reach: the line is as tall as the taller of the two, ticked or not.
    expect(actions).toHaveClass(covered)

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

    expect(shortcuts).toHaveClass(covered)
    expect(screen.queryByText(fr.moderation.bulkPublish(0))).toBeNull()
    expect(
      screen.getByRole('button', { name: fr.moderation.bulkPublish(1) }).closest('[inert]'),
    ).toBeNull()
  })

  it('announces the count of a selection, and never the buttons beside it', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findAllByRole('checkbox')
    const region = screen.getByTestId('selection-announce')
    expect(region).toHaveAttribute('aria-live', 'polite')
    expect(region).toBeEmptyDOMElement()

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

    expect(region).toHaveTextContent(fr.moderation.selected(1))
    expect(
      screen.getByRole('button', { name: fr.moderation.bulkPublish(1) }).closest('[aria-live]'),
    ).toBeNull()
  })

  it('shows the keyboard shortcuts, because nobody guesses them', async () => {
    renderConsole(fakeApi())
    await screen.findByText(fr.moderation.empty)

    expect(screen.getByText(fr.moderation.shortcuts)).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.shortcutsLine)).toBeInTheDocument()
  })

  it('keeps the queue on screen, and says nothing, when a refresh nobody asked for fails', async () => {
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async () => {
        answered += 1
        if (answered === 1) return queueOf([lea()])
        throw ApiError.network()
      }),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    emitSignal('photo.uploaded')
    await waitFor(() => expect(api.moderationQueue).toHaveBeenCalledTimes(2))

    // The photos on screen are the last good ones, and the host cannot act on a read
    // that failed in the background: a line saying so, over the tile they are about to
    // decide, would report a problem with nothing to do about it.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByTestId('moderation-card')).toBeInTheDocument()
  })

  it('does not report a failed read after a decision either', async () => {
    const server = moderationServer([lea()])
    let reads = 0
    const api = fakeApi({
      ...server,
      moderationQueue: vi.fn(async (...args: Parameters<Api['moderationQueue']>) => {
        reads += 1
        if (reads > 1) throw ApiError.network()
        return server.moderationQueue(...args)
      }),
    })
    renderConsole(api)
    const card = await screen.findByTestId('moderation-card')

    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
    )
    await waitFor(() => expect(api.moderationQueue).toHaveBeenCalledTimes(2))

    expect(screen.queryByRole('alert')).toBeNull()
    expect(within(card).getByText(fr.moderation.statePublished)).toBeInTheDocument()
  })

  it('says so when an undo could not put every photo back', async () => {
    // Another moderator moved the photo in between, so the batch skips it. Silence
    // here would leave the host believing the accident was fully reversed.
    const api = fakeApi(moderationServer([lea({ status: 'published' })], { skip: ['photo-1'] }))
    renderConsole(api)
    await showPublished()
    const card = await screen.findByTestId('moderation-card')
    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
    )
    await waitFor(() => expect(card).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.undo }))

    expect(await screen.findByText(fr.moderation.bulkSkipped(1))).toBeInTheDocument()
  })

  it('re-applies the decision when the undo itself fails', async () => {
    const api = fakeApi({
      ...moderationServer([lea({ status: 'published' })]),
      moderateBulk: vi.fn(async () => {
        throw ApiError.network()
      }),
    })
    renderConsole(api)
    await showPublished()
    const card = await screen.findByTestId('moderation-card')
    await userEvent.click(
      within(card).getByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
    )
    await waitFor(() => expect(card).not.toBeInTheDocument())

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.undo }))

    // The decision stands, because the server still has it. Showing the photo back on the
    // wall's tab would tell the host it is back on the wall when it is not.
    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    expect(screen.queryByTestId('moderation-card')).toBeNull()
  })

  it('puts a whole batch back when the request fails', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])),
      moderateBulk: vi.fn(async () => {
        throw ApiError.network()
      }),
    })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.selectAll }))

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.bulkPublish(2) }))

    expect(await screen.findByRole('alert')).toHaveTextContent(fr.errors.network)
    expect(within(cardOf('Léa')).getByText(fr.moderation.statePending)).toBeInTheDocument()
    expect(within(cardOf('Sacha')).getByText(fr.moderation.statePending)).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.pending(2))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.moderation.undo })).toBeNull()
  })

  it('takes a photo off the screen from the lightbox', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea({ status: 'published' })])),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.enlargePhoto('Léa') }))
    const dialog = await screen.findByRole('dialog')

    await userEvent.click(
      within(dialog).getByRole('button', { name: fr.moderation.hidePhoto('Léa') }),
    )

    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'hide')
  })

  it('walks back through the queue from the lightbox on the left arrow', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.enlargePhoto('Sacha') }))
    const dialog = await screen.findByRole('dialog')

    await userEvent.keyboard('{ArrowLeft}')

    expect(
      within(dialog).getByRole('heading', { name: fr.moderation.photoOf('Léa') }),
    ).toBeInTheDocument()
  })

  it('refuses a photo from the lightbox', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)
    await screen.findByTestId('moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.enlargePhoto('Léa') }))
    const dialog = await screen.findByRole('dialog')

    await userEvent.click(
      within(dialog).getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }),
    )

    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'reject')
  })

  it('names an anonymous guest’s photo full size without inventing a name', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea({ authorName: null, caption: null })])),
    })
    renderConsole(api)
    await screen.findByTestId('moderation-card')

    await userEvent.click(
      screen.getByRole('button', {
        name: fr.moderation.enlargePhoto(fr.moderation.anonymousInName),
      }),
    )

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(fr.moderation.byAnonymous)).toBeInTheDocument()
    expect(
      within(dialog).getByAltText(fr.moderation.photoAlt(fr.moderation.anonymousInName)),
    ).toBeInTheDocument()
  })

  it('walks back up the queue on K, and decides nothing with no photo under it', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderConsole(api)
    await screen.findAllByTestId('moderation-card')

    // Nothing focused yet: a stray keystroke on a fresh console must not decide.
    await userEvent.keyboard('p')
    expect(api.moderate).not.toHaveBeenCalled()

    await userEvent.keyboard('k')

    expect(cardOf('Sacha')).toHaveFocus()
  })

  it('says nothing was found when the address carries no event', () => {
    // Rendered outside the /admin/events/:slug route, so there is no event to load.
    renderWithProviders(<ModerationPage onSwitchView={vi.fn()} />, { api: fakeApi() })

    expect(screen.getByText(fr.shell.notFoundTitle)).toBeInTheDocument()
    expect(FakeEventSource.instances).toHaveLength(0)
  })

  it('closes the stream when the host leaves the console', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    const { unmount } = renderConsole(api)
    await screen.findByTestId('moderation-card')

    unmount()

    // An eight-hour evening with a host moving between screens must not leave a
    // connection per visit open against the event.
    expect(stream().readyState).toBe(2)
  })
})

/**
 * A clip in the queue.
 *
 * The decision a host is taking here is not "is this a nice picture": it is whether
 * fifteen seconds of video, with sound, go on a wall in front of two hundred people —
 * and the thing that makes a clip unsuitable is rarely in its first frame.
 */
describe('a clip in the queue', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const aClip = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
    aModerationClip({ authorName: 'Léa', caption: 'La première danse', ...overrides })

  it('says on the tile that it is a video, and how long', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderConsole(api)

    // Before the host opens anything: "this one is eight seconds" changes how long they
    // are about to spend on it, and a poster frame does not say so.
    expect(await screen.findByText(fr.moderation.videoLength(8))).toBeVisible()
  })

  it('offers to watch it rather than to enlarge it', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderConsole(api)

    expect(
      await screen.findByRole('button', { name: fr.moderation.watchVideo('Léa') }),
    ).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.moderation.enlargePhoto('Léa') })).toBeNull()
  })

  it('plays it in the lightbox, which is the only place it can be watched', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderConsole(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.watchVideo('Léa') }),
    )

    const dialog = await screen.findByRole('dialog', { name: fr.moderation.videoOf('Léa') })
    const player = within(dialog).getByLabelText(
      fr.moderation.videoAltWithCaption('La première danse', 'Léa'),
    )
    expect(player.tagName).toBe('VIDEO')
    expect(player).toHaveAttribute('src', '/api/events/camille-et-sacha/photos/clip-1/video')
    // With sound: half of what makes a clip unsuitable is audible, and playback starts
    // from the host's own click so no autoplay policy is in the way.
    //
    // Asserted on the **property**, not the attribute. React sets `muted` as a property
    // (`node.muted = v`) and never through `setAttribute`, so `not.toHaveAttribute` is
    // true of a muted element as well and the assertion could not fail either way.
    expect((player as HTMLVideoElement).muted).toBe(false)
  })

  it('says so when the browser cannot open the clip, rather than leaving a dead player', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderConsole(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.watchVideo('Léa') }),
    )
    const dialog = await screen.findByRole('dialog', { name: fr.moderation.videoOf('Léa') })
    fireEvent.error(within(dialog).getByLabelText(/vidéo envoyée par/i))

    // The host still has to decide, from the poster and the caption — but they have to
    // be told that is all they are getting, or they are pressing play on a dead element.
    expect(within(dialog).getByText(fr.moderation.videoUnplayable)).toBeVisible()
  })

  it('still offers every decision on it, exactly as on a photograph', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderConsole(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.publishPhoto('Léa') }),
    )

    // A clip is a facet of a photo, not a parallel thing: the same queue, the same
    // endpoint, the same three decisions.
    await waitFor(() => expect(api.moderate).toHaveBeenCalledWith(SLUG, 'clip-1', 'publish'))
  })

  it('leaves a photograph rendered as a still', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderConsole(api)

    await screen.findByTestId('moderation-card')

    expect(screen.queryByText(fr.moderation.videoBadge)).toBeNull()
    expect(screen.getByRole('button', { name: fr.moderation.enlargePhoto('Léa') })).toBeVisible()
  })
})

describe('the console favourites (spec 08)', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const renderPublished = (api: Api) => {
    renderConsole(api)
    return showPublished()
  }

  it('offers the star on a published photo only, as a pressed-state toggle named Favori', async () => {
    const api = fakeApi(
      moderationServer([lea({ status: 'published' }), sacha({ status: 'pending' })], {
        filtered: false,
      }),
    )
    renderConsole(api)

    const published = await screen.findByRole('article', { name: fr.moderation.photoOf('Léa') })

    expect(
      within(published).getByRole('button', { name: fr.moderation.highlight }),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(
      within(cardOf('Sacha')).queryByRole('button', { name: fr.moderation.highlight }),
    ).toBeNull()
  })

  it('stars the photo at once, tells the server, and unstars it on the second press', async () => {
    const api = fakeApi(moderationServer([lea({ status: 'published' })]))
    await renderPublished(api)
    const star = await within(await screen.findByTestId('moderation-card')).findByRole('button', {
      name: fr.moderation.highlight,
    })

    await userEvent.click(star)
    expect(star).toHaveAttribute('aria-pressed', 'true')
    expect(api.highlightPhoto).toHaveBeenCalledWith(SLUG, 'photo-1')

    await userEvent.click(star)
    expect(star).toHaveAttribute('aria-pressed', 'false')
    expect(api.unhighlightPhoto).toHaveBeenCalledWith(SLUG, 'photo-1')
  })

  it('puts the star back and says why when the server refuses it', async () => {
    const api = fakeApi({
      ...moderationServer([lea({ status: 'published' })]),
      highlightPhoto: vi.fn(async () => {
        throw new ApiError(409, 'highlight.notPublished')
      }),
    })
    await renderPublished(api)
    const star = await within(await screen.findByTestId('moderation-card')).findByRole('button', {
      name: fr.moderation.highlight,
    })

    await userEvent.click(star)

    await waitFor(() => expect(star).toHaveAttribute('aria-pressed', 'false'))
    expect(screen.getByRole('alert')).toHaveTextContent(fr.errors['highlight.notPublished'])
  })

  it('shows a photo the server says is starred as pressed', async () => {
    const api = fakeApi(moderationServer([lea({ status: 'published', highlighted: true })]))
    await renderPublished(api)

    expect(
      await within(await screen.findByTestId('moderation-card')).findByRole('button', {
        name: fr.moderation.highlight,
      }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('stars the photo under the keyboard with F', async () => {
    const api = fakeApi(moderationServer([lea({ status: 'published' })]))
    await renderPublished(api)
    await screen.findByTestId('moderation-card')
    await userEvent.keyboard('j')

    await userEvent.keyboard('f')

    await waitFor(() => expect(api.highlightPhoto).toHaveBeenCalledWith(SLUG, 'photo-1'))
  })
})
