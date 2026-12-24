import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { moreName, removeName } from '../../testing/removeNames'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MobileModerationPage } from './MobileModerationPage'
import { moderationServer } from './testing/moderationServer'
import { ApiError } from '../../lib/http'
import { fr } from '../../lib/i18n/fr'
import {
  aModerationClip,
  aModerationPhoto,
  anEventDto,
  eventSettings,
  fakeApi,
  renderWithProviders,
} from '../../testing/renderWithProviders'
import type { Api } from '../../lib/api/client'
import type { ModerationPhotoDto, ModerationQueueResponse } from '../../lib/api/dto'
import { FakeEventSource } from '../../testing/fakeEventSource'

/**
 * The console a host uses standing up, with one thumb.
 *
 * Everything here goes through the same `useModerationQueue` the desktop console uses,
 * so what these tests are about is the *view*: that one photo is offered at a time, that
 * the gesture and the buttons reach the same decision, and that the way back is on the
 * screen rather than in a notice that expires.
 *
 * The stream is driven through a stand-in for `EventSource`, as in
 * `ModerationPage.test.tsx`: what matters is that a signal makes the console refetch,
 * not that a socket can be opened. The stand-in is the shared
 * `web/src/testing/fakeEventSource.ts`.
 */
const stream = (): FakeEventSource => FakeEventSource.latest('the console')

/** What the server sends when something in the event changed. Never data. */
const emitSignal = (type: string): void => {
  act(() => {
    stream().emitSignal(type)
  })
}

const SLUG = 'camille-et-sacha'

/** jsdom measures the card at zero, so the commit distance is its 56 px floor. */
const FAR = 120

const queueOf = (
  items: readonly ModerationPhotoDto[],
  pendingCount = items.filter((item) => item.status === 'pending').length,
): ModerationQueueResponse => ({ items, pendingCount, nextCursor: null })

const lea = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-1', authorName: 'Léa', caption: 'Les confettis', ...overrides })

const sacha = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({ id: 'photo-2', authorName: 'Sacha', caption: null, ...overrides })

const renderPhone = (api: Api) =>
  renderWithProviders(<MobileModerationPage onSwitchView={vi.fn()} />, {
    api,
    route: `/admin/events/${SLUG}/moderation`,
    path: '/admin/events/:slug/moderation',
  })

/** The reads of the waiting queue, as opposed to the wall strip's (`status=published`). */
const queueReads = (api: Api) =>
  vi.mocked(api.moderationQueue).mock.calls.filter(([, query]) => query?.status !== 'published')

const card = (): HTMLElement => screen.getByTestId('mobile-moderation-card')

/** A thumb crossing the card from the middle outwards, and lifting at the end. */
const swipe = (to: number): void => {
  const target = card()
  fireEvent.pointerDown(target, {
    pointerId: 1,
    button: 0,
    isPrimary: true,
    clientX: 0,
    clientY: 0,
  })
  fireEvent.pointerMove(target, { pointerId: 1, clientX: to / 2, clientY: 0 })
  fireEvent.pointerMove(target, { pointerId: 1, clientX: to, clientY: 0 })
  fireEvent.pointerUp(target, { pointerId: 1, clientX: to, clientY: 0 })
}

describe('MobileModerationPage', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows a wait while the first queue is loading', () => {
    const api = fakeApi({
      moderationQueue: vi.fn(() => new Promise<ModerationQueueResponse>(() => {})),
    })

    renderPhone(api)

    expect(screen.getByText(fr.app.loading)).toBeInTheDocument()
    expect(screen.queryByTestId('mobile-moderation-card')).toBeNull()
    // And the live region stays quiet: announcing "rien à valider" over a spinner
    // describes an empty queue that has not been fetched yet.
    expect(screen.queryByText(fr.moderation.empty)).toBeNull()
  })

  it('keeps the ambiance ornaments off a one-thumb screen', async () => {
    // base.css draws its strips, and pads the body for them, only where no [data-ornament-free]
    // is on the page; on an iPhone the padding pushed a photo’s caption under the fold.
    renderPhone(fakeApi())
    await screen.findByRole('heading', { name: fr.moderation.empty })

    expect(document.querySelector('[data-ornament-free]')).not.toBeNull()
  })

  it('says the queue is empty and that no reload is needed', async () => {
    renderPhone(fakeApi())

    expect(await screen.findByRole('heading', { name: fr.moderation.empty })).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.emptyHint)).toBeInTheDocument()
  })

  it('offers a retry when the queue could not be loaded', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => {
        throw ApiError.network()
      }),
    })
    renderPhone(api)

    expect(await screen.findByText(fr.moderation.loadFailed)).toBeInTheDocument()
    // The reason, in the host's words, under the heading: not the code the server sent.
    expect(screen.getByText(fr.errors.network)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: fr.app.retry }))

    // The queue's own reads: the wall strip beside it asks for the published photos.
    expect(queueReads(api)).toHaveLength(2)
  })

  it('offers the list of events inside the failure itself, beside the retry', async () => {
    renderPhone(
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

  it('offers the laptop’s console of the same queue, for a device taken for a phone by mistake', async () => {
    const onSwitchView = vi.fn()
    renderWithProviders(<MobileModerationPage onSwitchView={onSwitchView} />, {
      api: fakeApi(),
      route: `/admin/events/${SLUG}/moderation`,
      path: '/admin/events/:slug/moderation',
    })

    await userEvent.click(
      await screen.findByRole('button', { name: fr.mobileModeration.openConsole }),
    )

    expect(onSwitchView).toHaveBeenCalledOnce()
  })

  it('links to the screen’s remote while the event is live, as a link beside the tabs and not a tab', async () => {
    renderPhone(
      fakeApi({
        getEvent: vi.fn(async () => anEventDto({ status: 'live' })),
      }),
    )

    expect(await screen.findByRole('link', { name: fr.wallRemote.title })).toHaveAttribute(
      'href',
      `/admin/events/${SLUG}/remote`,
    )
    expect(screen.queryByRole('tab', { name: new RegExp(fr.wallRemote.title) })).toBeNull()
  })

  /** Whether a node is left to be heard only: hidden from the eye, not from a screen reader. */
  const heardOnly = (node: Element) => node.closest('.visually-hidden') !== null

  it('spends no line on its title, nor on a count the tabs already show (spec 55, 3.3)', async () => {
    renderPhone(
      fakeApi({
        getEvent: vi.fn(async () =>
          anEventDto({ settings: eventSettings({ allowGuestbook: true }), status: 'live' }),
        ),
        moderationQueue: vi.fn(async () => queueOf([lea()])),
      }),
    )
    await screen.findByRole('tablist')

    expect(heardOnly(screen.getByRole('heading', { level: 1 }))).toBe(true)
    expect(heardOnly(screen.getByText(fr.moderation.pending(1)))).toBe(true)
    expect(heardOnly(screen.getByText(fr.moderation.liveLost))).toBe(false)
  })

  it('shows the count where no tab carries it', async () => {
    renderPhone(
      fakeApi({
        getEvent: vi.fn(async () =>
          anEventDto({ settings: eventSettings({ allowGuestbook: false }), status: 'live' }),
        ),
        moderationQueue: vi.fn(async () => queueOf([lea()])),
      }),
    )
    const link = await screen.findByRole('link', { name: fr.wallRemote.title })

    const count = await screen.findByText(fr.moderation.pending(1))
    expect(heardOnly(count)).toBe(false)
    expect(link.parentElement).toContainElement(count)
  })

  it('keeps the tabs and the remote link side by side when the event has a guestbook, and the tabs alone once it is closed', async () => {
    const guestbook = { settings: eventSettings({ allowGuestbook: true }) }
    const live = fakeApi({
      getEvent: vi.fn(async () => anEventDto({ ...guestbook, status: 'live' })),
    })
    const view = renderPhone(live)
    expect(await screen.findByRole('link', { name: fr.wallRemote.title })).toBeVisible()
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    view.unmount()

    const closed = fakeApi({
      getEvent: vi.fn(async () => anEventDto({ ...guestbook, status: 'closed' })),
    })
    renderPhone(closed)
    expect(await screen.findAllByRole('tab')).toHaveLength(2)
    expect(screen.queryByRole('link', { name: fr.wallRemote.title })).toBeNull()
  })

  it('offers no remote once the event is not live', async () => {
    const api = fakeApi({ getEvent: vi.fn(async () => anEventDto({ status: 'closed' })) })
    renderPhone(api)

    await waitFor(() => expect(api.getEvent).toHaveBeenCalled())
    await act(async () => {
      await vi.mocked(api.getEvent).mock.results[0]?.value
    })
    await screen.findByRole('heading', { name: fr.moderation.empty })
    expect(screen.queryByRole('link', { name: fr.wallRemote.title })).toBeNull()
  })

  it('offers one photo at a time, whatever is waiting behind it', async () => {
    // The whole point of this surface. A grid of five is what the laptop is for.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])) })
    renderPhone(api)

    await screen.findByTestId('mobile-moderation-card')

    expect(screen.getAllByTestId('mobile-moderation-card')).toHaveLength(1)
    expect(within(card()).getByText('Les confettis')).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.pending(2))).toBeInTheDocument()
  })

  it('publishes the photo in hand from the button, and moves on to the next', async () => {
    // The buttons are not a fallback for the gesture: they are the path that works with
    // a screen reader, and for a host who cannot make a 100 px drag with one thumb.
    const api = fakeApi(moderationServer([lea(), sacha()], { filtered: true }))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))

    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'publish')
    // The queue moves on with the host, without waiting for the server: on venue Wi-Fi
    // a card that sat there would be pressed twice.
    expect(
      await screen.findByRole('article', { name: fr.moderation.photoOf('Sacha') }),
    ).toBeInTheDocument()
    expect(screen.getByText(fr.moderation.pending(1))).toBeInTheDocument()
  })

  it('refuses the photo in hand from the button', async () => {
    const api = fakeApi(moderationServer([lea()], { filtered: true }))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }))

    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'reject')
    expect(await screen.findByRole('heading', { name: fr.moderation.empty })).toBeInTheDocument()
  })

  it('publishes the photo swiped to the right', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    swipe(FAR)

    await waitFor(() => expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'publish'))
  })

  it('refuses the photo swiped to the left', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    swipe(-FAR)

    await waitFor(() => expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'reject'))
  })

  it('decides nothing when the swipe is taken back', async () => {
    // Asserted on the page as well as on the card, because this is the property that
    // makes a gesture safe enough to put a publish behind: a host who realises halfway
    // that they had the wrong photo has a way out that needs no undo.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    const target = card()
    fireEvent.pointerDown(target, {
      pointerId: 1,
      button: 0,
      isPrimary: true,
      clientX: 0,
      clientY: 0,
    })
    fireEvent.pointerMove(target, { pointerId: 1, clientX: FAR, clientY: 0 })
    fireEvent.pointerMove(target, { pointerId: 1, clientX: 10, clientY: 0 })
    fireEvent.pointerUp(target, { pointerId: 1, clientX: 10, clientY: 0 })

    expect(api.moderate).not.toHaveBeenCalled()
    expect(within(card()).getByText('Les confettis')).toBeInTheDocument()
  })

  it('takes a publication back off the wall, from a control that is still there', async () => {
    /**
     * The affordance the roadmap asks for, and the one the desktop cannot lend as is.
     *
     * On the laptop, undo is an action on the decision's own notice — reachable because
     * the keyboard is under the host's hands. Standing at a table, the photo is gone
     * from the screen the instant it is decided, so the way back has to be a fixed
     * control. What it sends is `hide`: nothing puts a photo back to "en attente", and
     * taking it off the wall is the one reversal that cannot publish something nobody
     * approved.
     */
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea()])),
      moderateBulk: vi.fn(async () => ({ applied: ['photo-1'], skipped: [] })),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))

    const undo = screen.getByRole('button', { name: fr.mobileModeration.undoLast })
    expect(undo).toBeEnabled()
    await userEvent.click(undo)

    expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-1'], 'hide')
    // "Retirée de l'écran", not "Décision annulée": the photo is `hidden` now, not back
    // in the queue, and a host told the decision was cancelled would go looking for it
    // where it is not. Honest about what happened is worth more than the nicer word.
    expect(await screen.findByText(fr.moderation.removed(1))).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.undone)).toBeNull()
  })

  it('refuses a second decision while the first is still in flight', async () => {
    /**
     * The failure this exists to prevent, in order: the host taps "Publier"; the
     * request hangs on a venue's Wi-Fi; the card advances immediately, because that
     * optimism is what keeps the console usable; the host taps again — and the second
     * tap lands on a photo nobody has looked at, which then goes on a wall in front of
     * two hundred people.
     */
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])),
      moderate: vi.fn(() => new Promise<void>(() => {})),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))

    // The next photo is in hand, and both decisions are shut while the first is out.
    expect(
      await screen.findByRole('article', { name: fr.moderation.photoOf('Sacha') }),
    ).toBeInTheDocument()
    const publish = screen.getByRole('button', { name: fr.moderation.publishPhoto('Sacha') })
    expect(publish).toBeDisabled()
    // Said, not only done: a control that silently ignores a tap is one people tap
    // harder.
    expect(publish).toHaveAttribute('aria-busy', 'true')

    await userEvent.click(publish)

    expect(api.moderate).toHaveBeenCalledTimes(1)
    expect(api.moderate).toHaveBeenCalledWith(SLUG, 'photo-1', 'publish')
  })

  it('refuses a second swipe while the first decision is still in flight', async () => {
    // The same hazard with a thumb. Two quick swipes are easier to fire than two quick
    // taps, and the card is what the host is looking at.
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea(), sacha()])),
      moderate: vi.fn(() => new Promise<void>(() => {})),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    swipe(FAR)
    await waitFor(() => expect(api.moderate).toHaveBeenCalledTimes(1))
    await screen.findByRole('article', { name: fr.moderation.photoOf('Sacha') })

    swipe(FAR)

    expect(api.moderate).toHaveBeenCalledTimes(1)
    // The card did not move either: a gesture that will be refused must not look like
    // one that is being taken.
    expect(card()).toHaveAttribute('data-intent', 'none')
  })

  it('takes the stale undo off the screen when the next decision lands', async () => {
    /**
     * Two publications a few seconds apart used to leave two textually identical "1
     * photo publiée — Annuler" notices stacked on the screen, both live for nine
     * seconds. Pressing the older one hides the photo the host had *just* deliberately
     * published and leaves the first one on the wall, and nothing about the two
     * notices tells them apart.
     *
     * The offer is per decision, so there is never more than one.
     */
    const api = fakeApi(moderationServer([lea(), sacha()], { filtered: true }))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))
    await screen.findByRole('article', { name: fr.moderation.photoOf('Sacha') })
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Sacha') }))

    // "Retirer", not "Annuler": what the offer does to a photo that was waiting.
    expect(screen.getAllByRole('button', { name: fr.moderation.undoPublish })).toHaveLength(1)

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.undoPublish }))

    // The one offer on screen belongs to the decision the host just took.
    expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['photo-2'], 'hide')
  })

  it('takes the undo offer away when the next decision cannot be undone', async () => {
    // Publish, then refuse. The page button greys out correctly, but the publication's
    // notice used to stay on screen carrying the only visible "Annuler" — and pressing
    // it did nothing at all, silently, while the host believed the refusal had been
    // taken back.
    const api = fakeApi(moderationServer([lea(), sacha()], { filtered: true }))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))
    await screen.findByRole('article', { name: fr.moderation.photoOf('Sacha') })
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.rejectPhoto('Sacha') }))

    expect(await screen.findByText(fr.moderation.refused(1))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: fr.moderation.undoPublish })).toBeNull()
    expect(screen.getByRole('button', { name: fr.mobileModeration.undoLast })).toBeDisabled()
  })

  it('says nothing was taken back when the server refused the undo', async () => {
    // A second moderator rejected the photo on the laptop in between, so `rejected ->
    // hidden` is illegal and the server skips it rather than failing. A green "décision
    // annulée" beside that warning is the console telling the host the opposite of what
    // happened.
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea()])),
      moderateBulk: vi.fn(async () => ({ applied: [], skipped: ['photo-1'] })),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')
    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))

    await userEvent.click(screen.getByRole('button', { name: fr.mobileModeration.undoLast }))

    expect(await screen.findByText(fr.moderation.bulkSkipped(1))).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.removed(1))).toBeNull()
    expect(screen.queryByText(fr.moderation.undone)).toBeNull()
  })

  it('announces the photo that has arrived in the host’s hand', async () => {
    // The card is replaced silently when a decision lands. Without this a host using a
    // screen reader is told what they published and nothing at all about what they are
    // now being asked to decide.
    const api = fakeApi(moderationServer([lea(), sacha()], { filtered: true }))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    const announcement = screen.getByText(
      fr.mobileModeration.nowDeciding(fr.moderation.photoAltWithCaption('Les confettis', 'Léa')),
    )
    expect(announcement).toHaveAttribute('aria-live', 'polite')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))

    expect(
      await screen.findByText(fr.mobileModeration.nowDeciding(fr.moderation.photoAlt('Sacha'))),
    ).toBeInTheDocument()
  })

  it('announces that the queue is empty once the last photo is decided', async () => {
    const api = fakeApi(moderationServer([lea()], { filtered: true }))
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }))

    // Two of them now: the empty state's own copy, and the live region that says so out
    // loud to a host who is not looking at the phone.
    expect(await screen.findAllByText(fr.moderation.empty)).toHaveLength(2)
  })

  it('offers no way back from a refusal, and says where one is', async () => {
    // The deliberate gap. The only verb that would reverse a refusal is `publish`, and
    // the photo was still awaiting a decision — so "annuler" would throw it onto the
    // projector with nobody's approval behind it. The console says what it can do
    // instead of offering something it cannot.
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }))

    expect(await screen.findByText(fr.moderation.refused(1))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: fr.mobileModeration.undoLast })).toBeDisabled()
    expect(screen.getByText(fr.mobileModeration.undoUnavailable)).toBeInTheDocument()
  })

  it('leaves the undo alone, and unexplained, until something has been decided', async () => {
    // Disabled, because there is nothing to take back — but silent about why. A line
    // saying refusals cannot be undone, on a screen where nothing has been refused,
    // explains a situation the host is not in.
    renderPhone(fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) }))
    await screen.findByTestId('mobile-moderation-card')

    expect(screen.getByRole('button', { name: fr.mobileModeration.undoLast })).toBeDisabled()
    expect(screen.queryByText(fr.mobileModeration.undoUnavailable)).toBeNull()
  })

  it('keeps the decisions pressable with nothing left to decide', async () => {
    // Rendered whether or not a photo is in hand, so the two targets do not move
    // between decisions — a button that shifts under a thumb is how a host publishes
    // the photo they meant to refuse.
    renderPhone(fakeApi())
    await screen.findByRole('heading', { name: fr.moderation.empty })

    expect(screen.getByRole('button', { name: fr.moderation.publish })).toBeDisabled()
    expect(screen.getByRole('button', { name: fr.moderation.reject })).toBeDisabled()
  })

  it('takes in a photo that arrives while the host is standing there', async () => {
    // The stream is the reason this screen is worth opening at all: the host is not
    // going to pull to refresh between courses.
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async (_slug: string, query?: { status?: string }) => {
        if (query?.status === 'published') return queueOf([])
        answered += 1
        return answered === 1 ? queueOf([lea()]) : queueOf([lea(), sacha()])
      }),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')
    expect(screen.getByText(fr.moderation.pending(1))).toBeInTheDocument()

    // A signal, not a payload: the console refetches rather than trusting a push.
    emitSignal('photo.uploaded')

    expect(await screen.findByText(fr.moderation.pending(2))).toBeInTheDocument()
    // Still one photo in hand. A new arrival must not replace the one being judged.
    expect(within(card()).getByText('Les confettis')).toBeInTheDocument()
  })

  it('shows a photo that arrived between the first read and the stream opening', async () => {
    // A fresh stream replays nothing: the upload was signalled to nobody.
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async (_slug: string, query?: { status?: string }) => {
        if (query?.status === 'published') return queueOf([])
        answered += 1
        return answered === 1 ? queueOf([lea()]) : queueOf([lea(), sacha()])
      }),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')
    expect(screen.getByText(fr.moderation.pending(1))).toBeInTheDocument()

    act(() => stream().emitOpen())

    expect(await screen.findByText(fr.moderation.pending(2))).toBeInTheDocument()
  })

  it('reads the queue again when the stream reopens after a drop', async () => {
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async (_slug: string, query?: { status?: string }) => {
        if (query?.status === 'published') return queueOf([])
        answered += 1
        return answered === 1 ? queueOf([lea()]) : queueOf([lea(), sacha()])
      }),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')
    // The drop comes before any open: only the reconnection can explain the read, not the first open.
    act(() => stream().emitDrop())

    act(() => stream().emitOpen())

    expect(await screen.findByText(fr.moderation.pending(2))).toBeInTheDocument()
  })

  it('keeps the photo on screen, and says nothing, when a refresh nobody asked for fails', async () => {
    let answered = 0
    const api = fakeApi({
      moderationQueue: vi.fn(async (_slug: string, query?: { status?: string }) => {
        if (query?.status === 'published') return queueOf([])
        answered += 1
        if (answered === 1) return queueOf([lea()])
        throw ApiError.network()
      }),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    emitSignal('photo.uploaded')
    await waitFor(() => expect(answered).toBe(2))

    // The photo in hand is the last good one, and a host with a thumb on it cannot act
    // on a read that failed in the background.
    expect(screen.queryByRole('alert')).toBeNull()
    expect(card()).toBeInTheDocument()
  })

  it('stays on "all done" when the read after the last decision fails', async () => {
    // The queue is empty because the host decided everything, and the read that confirms
    // it failing is not a reason to replace that with an error panel and a retry: there is
    // nothing the host could have loaded that they have not already dealt with.
    const server = moderationServer([lea()])
    let reads = 0
    const api = fakeApi({
      ...server,
      moderationQueue: vi.fn(async (...args: Parameters<Api['moderationQueue']>) => {
        reads += 1
        // The first two reads are the queue and the wall strip; every later one fails.
        if (reads > 2) throw ApiError.network()
        return server.moderationQueue(...args)
      }),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.rejectPhoto('Léa') }))
    await waitFor(() => expect(reads).toBeGreaterThan(2))

    expect(await screen.findByRole('heading', { name: fr.moderation.empty })).toBeInTheDocument()
    expect(screen.queryByText(fr.moderation.loadFailed)).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('names an anonymous guest’s photo on both decisions without inventing a name', async () => {
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([lea({ authorName: null })])),
    })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    expect(
      screen.getByRole('button', {
        name: fr.moderation.publishPhoto(fr.moderation.anonymousInName),
      }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', {
        name: fr.moderation.rejectPhoto(fr.moderation.anonymousInName),
      }),
    ).toBeInTheDocument()
  })

  it('says nothing was found when the address carries no event', () => {
    renderWithProviders(<MobileModerationPage onSwitchView={vi.fn()} />, { api: fakeApi() })

    expect(screen.getByText(fr.shell.notFoundTitle)).toBeInTheDocument()
    expect(FakeEventSource.instances).toHaveLength(0)
  })

  it('closes the stream when the host puts the phone away', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    const { unmount } = renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    unmount()

    expect(stream().readyState).toBe(2)
  })
})

/**
 * A clip on the phone: playing it must not fight the gesture that decides it.
 *
 * The card is a drag surface, so nothing inside it is pressable — native video controls
 * there would turn every tap near the bottom of the card into a scrub and every swipe
 * that began there into one too. Playback is requested from the action bar, which is also
 * the path a screen reader takes.
 */
describe('a clip on the phone', () => {
  beforeEach(() => {
    FakeEventSource.reset()
    vi.stubGlobal('EventSource', FakeEventSource)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const aClip = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
    aModerationClip({ authorName: 'Léa', caption: 'La première danse', ...overrides })

  /** jsdom implements no media pipeline: `play()` and `pause()` are not there at all. */
  const stubMediaElement = () => {
    const play = vi.fn(() => Promise.resolve())
    const pause = vi.fn()
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play)
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause)
    return { play, pause }
  }

  it('puts the clip on the card without native controls', async () => {
    stubMediaElement()
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderPhone(api)

    const player = await screen.findByLabelText(
      fr.moderation.videoAltWithCaption('La première danse', 'Léa'),
    )
    expect(player.tagName).toBe('VIDEO')
    // Controls inside a drag surface are the defect: every tap near the bottom of the
    // card would be a scrub rather than a swipe.
    expect(player).not.toHaveAttribute('controls')
    // Without `playsinline` iOS takes the video fullscreen the instant it starts, and
    // the host is then looking at a player instead of the card they were about to swipe.
    expect(player).toHaveAttribute('playsinline')
  })

  it('plays and pauses it from a real button in the action bar', async () => {
    const media = stubMediaElement()
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderPhone(api)

    const play = await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') })
    await userEvent.click(play)
    expect(media.play).toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.pauseVideo('Léa') }))
    expect(media.pause).toHaveBeenCalled()
  })

  it('still decides on a swipe while the clip is playing', async () => {
    stubMediaElement()
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderPhone(api)
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    )

    swipe(FAR)

    // The gesture is the point of this surface, and a card that stops responding once
    // something on it is moving is a card the host cannot use.
    await waitFor(() => expect(api.moderate).toHaveBeenCalledWith(SLUG, 'clip-1', 'publish'))
  })

  it('does not carry playback over to the next clip', async () => {
    // The second item is a **clip**, deliberately. With a photograph behind it there is
    // no media element for `play()` to be called on at all, and the assertion below
    // passes just as well against the bug it is named for.
    const media = stubMediaElement()
    const api = fakeApi({
      moderationQueue: vi.fn(async () =>
        queueOf([aClip(), aClip({ id: 'clip-2', authorName: 'Tom', caption: 'Le gâteau' })]),
      ),
    })
    renderPhone(api)
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    )
    media.play.mockClear()

    swipe(FAR)

    // A card that begins with sound the host did not ask for, in a room, is the failure
    // a stored boolean would have produced.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: fr.moderation.playVideo('Tom') })).toBeVisible(),
    )
    expect(media.play).not.toHaveBeenCalled()
  })

  it('stops playing the clip the host has just decided about', async () => {
    // The status is applied optimistically, so a refusal the server sends back puts this
    // same clip in hand again. With the id still stored, the remounted card would start
    // playing, with sound, in a room, without anybody asking.
    const media = stubMediaElement()
    const api = fakeApi({
      moderationQueue: vi.fn(async () => queueOf([aClip()])),
      moderate: vi.fn(() => Promise.reject(new ApiError(409, 'photo.illegalTransition'))),
    })
    renderPhone(api)
    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    )
    media.play.mockClear()

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.publishPhoto('Léa') }))

    await waitFor(() =>
      expect(screen.getByRole('button', { name: fr.moderation.playVideo('Léa') })).toBeVisible(),
    )
    expect(media.play).not.toHaveBeenCalled()
  })

  it('says so when the phone cannot play the clip, instead of a button that does nothing', async () => {
    const media = stubMediaElement()
    media.play.mockRejectedValue(new DOMException('no decoder', 'NotSupportedError'))
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderPhone(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    )

    // Otherwise the only control on the screen reads "mettre en pause" for the rest of
    // the evening, toggling a state nothing acts on — on the surface whose whole premise
    // is that the host is not looking at it.
    expect(await screen.findByText(fr.moderation.videoUnplayable)).toBeVisible()
    expect(screen.queryByRole('button', { name: fr.moderation.pauseVideo('Léa') })).toBeNull()
    // Beside the control, never instead of it. `preload="metadata"` means a dropped
    // fetch on a venue phone can report this before the host has pressed anything, and
    // taking the button away would make one network blip cost them that clip for the
    // rest of the session.
    expect(screen.getByRole('button', { name: fr.moderation.playVideo('Léa') })).toBeEnabled()
  })

  it('says nothing when the play() it asked for was aborted by the card changing under it', async () => {
    // `pause()` and a swap of the source both reject a `play()` that has not settled with an
    // `AbortError`. The card did that itself, and there is no host waiting on the answer: a
    // "cannot be played" over a clip that is simply being replaced would be a false alarm.
    const media = stubMediaElement()
    media.play.mockRejectedValue(
      new DOMException('The play() request was interrupted', 'AbortError'),
    )
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderPhone(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    )
    await waitFor(() => expect(media.play).toHaveBeenCalledTimes(1))
    // Past the rejection's own microtasks, which is where a refusal would be reported.
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(screen.queryByText(fr.moderation.videoUnplayable)).toBeNull()
    expect(screen.queryByText(fr.moderation.videoMuted)).toBeNull()
    expect(media.play).toHaveBeenCalledTimes(1)
  })

  it('lets the host try again after a blip, and stops saying it failed', async () => {
    const media = stubMediaElement()
    media.play.mockRejectedValueOnce(new DOMException('network', 'NotSupportedError'))
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderPhone(api)

    const play = await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') })
    await userEvent.click(play)
    expect(await screen.findByText(fr.moderation.videoUnplayable)).toBeVisible()

    await userEvent.click(screen.getByRole('button', { name: fr.moderation.playVideo('Léa') }))

    // MEDIA_ERR_NETWORK is transient. A host left reading a stale refusal over a clip
    // that now plays is deciding on a poster frame for no reason.
    await waitFor(() => expect(screen.queryByText(fr.moderation.videoUnplayable)).toBeNull())
    expect(screen.getByRole('button', { name: fr.moderation.pauseVideo('Léa') })).toBeVisible()
  })

  it('plays a clip the browser refused to unmute, and says the sound is missing', async () => {
    const media = stubMediaElement()
    media.play.mockRejectedValueOnce(new DOMException('gesture', 'NotAllowedError'))
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([aClip()])) })
    renderPhone(api)

    await userEvent.click(
      await screen.findByRole('button', { name: fr.moderation.playVideo('Léa') }),
    )

    // A silent clip is a far better decision than a poster frame — but a moderator
    // judging fifteen seconds of a speech has to know they are getting half the evidence.
    expect(await screen.findByText(fr.moderation.videoMuted)).toBeVisible()
    expect(screen.getByRole('button', { name: fr.moderation.pauseVideo('Léa') })).toBeVisible()
    expect(media.play).toHaveBeenCalledTimes(2)
  })

  it('offers no play control for a photograph', async () => {
    const api = fakeApi({ moderationQueue: vi.fn(async () => queueOf([lea()])) })
    renderPhone(api)
    await screen.findByTestId('mobile-moderation-card')

    expect(screen.queryByRole('button', { name: fr.moderation.playVideo('Léa') })).toBeNull()
  })

  describe('the photos on the wall now (MOD-2)', () => {
    /** The queue answers the waiting photo; the strip's own read answers what is up. */
    const withWall = (
      wall: readonly ModerationPhotoDto[],
      waiting: readonly ModerationPhotoDto[],
    ) => fakeApi(moderationServer([...wall, ...waiting], { filtered: true }))

    const onWall = (id: string, author: string) =>
      aModerationPhoto({ id, status: 'published', authorName: author })

    it('asks for the last six published photos, newest first, and shows them', async () => {
      const api = withWall([onWall('wall-2', 'Camille'), onWall('wall-1', 'Sacha')], [lea()])

      renderPhone(api)

      expect(
        await screen.findByRole('heading', { name: fr.mobileModeration.onScreenTitle }),
      ).toBeInTheDocument()
      expect(api.moderationQueue).toHaveBeenCalledWith(
        SLUG,
        { status: 'published', limit: 6 },
        expect.anything(),
      )
      expect(await screen.findByRole('button', { name: removeName('Camille') })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: removeName('Sacha') })).toBeInTheDocument()
    })

    it('says nothing about the wall when its read failed, rather than claiming it is empty', async () => {
      const api = fakeApi({
        moderationQueue: vi.fn(async (_slug: string, query?: { status?: string }) => {
          if (query?.status === 'published') throw ApiError.network()
          return queueOf([lea()])
        }),
      })

      renderPhone(api)
      await screen.findByTestId('mobile-moderation-card')

      expect(screen.queryByText(fr.mobileModeration.onScreenEmpty)).toBeNull()
      expect(screen.queryByRole('heading', { name: fr.mobileModeration.onScreenTitle })).toBeNull()
    })

    it('says so when nothing is on the wall', async () => {
      renderPhone(withWall([], [lea()]))

      expect(await screen.findByText(fr.mobileModeration.onScreenEmpty)).toBeInTheDocument()
    })

    it('takes a photo off the screen with one touch on its own button, no dialog', async () => {
      const api = withWall([onWall('wall-1', 'Sacha')], [lea()])
      renderPhone(api)

      await userEvent.click(await screen.findByRole('button', { name: removeName('Sacha') }))

      expect(screen.queryByRole('dialog')).toBeNull()
      expect(api.moderate).toHaveBeenCalledWith(SLUG, 'wall-1', 'hide')
      // The confirmation says where the photo went: it is not lost.
      expect(await screen.findByText(fr.moderation.removed(1))).toBeInTheDocument()
      // And it leaves the strip at once.
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: removeName('Sacha') })).toBeNull(),
      )
    })

    it('keeps the refusal and the star behind "more options", never beside the removal', async () => {
      const api = withWall([onWall('wall-1', 'Sacha')], [lea()])
      renderPhone(api)

      expect(screen.queryByRole('button', { name: fr.moderation.rejectPhoto('Sacha') })).toBeNull()
      await userEvent.click(await screen.findByRole('button', { name: moreName('Sacha') }))
      const viewer = await screen.findByRole('dialog')
      expect(
        within(viewer).getByRole('button', { name: fr.moderation.rejectPhoto('Sacha') }),
      ).toBeInTheDocument()
      expect(
        within(viewer).getByRole('button', { name: fr.moderation.highlight }),
      ).toBeInTheDocument()
      expect(
        within(viewer).queryByRole('button', { name: fr.moderation.publishPhoto('Sacha') }),
      ).toBeNull()
    })

    it('takes the removal back with the page’s own undo', async () => {
      const api = withWall([onWall('wall-1', 'Sacha')], [lea()])
      renderPhone(api)
      await userEvent.click(await screen.findByRole('button', { name: removeName('Sacha') }))
      await screen.findByText(fr.moderation.removed(1))

      await userEvent.click(screen.getByRole('button', { name: fr.mobileModeration.undoLast }))

      expect(api.moderateBulk).toHaveBeenCalledWith(SLUG, ['wall-1'], 'publish')
    })
  })
})
