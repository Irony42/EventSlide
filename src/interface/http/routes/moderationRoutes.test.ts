import request from '../testing/request'
import { hostExportLimiter } from '../middleware/rateLimit'
import { beforeEach, describe, expect, it } from 'vitest'
import { highlightRoutes } from './highlightRoutes'
import { moderationRoutes } from './moderationRoutes'
import { buildHarness, signInAs, type Harness } from '../testing/middlewareHarness'
import { GUEST_COOKIE } from '../middleware/authz'
import type { PresenterContext } from '../presenters/presenters'
import type { HttpDeps } from '../types'
import type { HttpUseCases } from '../useCases'
import {
  AT,
  aGuest,
  anEvent,
  aPhoto,
  aReaction,
  atPlus,
} from '../../../application/testing/builders'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakeReactionRepository } from '../../../application/testing/fakeReactionRepository'
import { makeGetModerationQueue } from '../../../application/usecases/moderation/getModerationQueue'
import { makeModeratePhoto } from '../../../application/usecases/moderation/moderatePhoto'
import { makeModeratePhotosBulk } from '../../../application/usecases/moderation/moderatePhotosBulk'
import { FakeClipJobRepository } from '../../../application/testing/fakeClipJobRepository'
import { makeDeletePhoto } from '../../../application/usecases/photos/deletePhoto'
import { makeListEventPhotos } from '../../../application/usecases/photos/listEventPhotos'
import { makeExportHighlights } from '../../../application/usecases/highlights/exportHighlights'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { FakeReelRenderer } from '../../../application/testing/fakeReelRenderer'
import { FakeReelRepository } from '../../../application/testing/fakeReelRepository'
import { makeGetReelMedia } from '../../../application/usecases/highlights/getReelMedia'
import { makeInvalidateReel } from '../../../application/usecases/highlights/invalidateReel'
import { makeRequestReel } from '../../../application/usecases/highlights/requestReel'
import { ContentHash } from '../../../domain/photos/contentHash'
import { makeGetHighlights } from '../../../application/usecases/highlights/getHighlights'
import { makePreselectHighlights } from '../../../application/usecases/highlights/preselectHighlights'
import { makeSetPhotoHighlight } from '../../../application/usecases/highlights/setPhotoHighlight'
import { CapturingLogger } from '../../../application/testing/capturingLogger'
import { FakeArchiveWriter } from '../../../application/testing/fakeArchiveWriter'
import { makeGetTopPhotos } from '../../../application/usecases/reactions/getTopPhotos'
import { DomainError } from '../../../domain/shared/errors'
import { asEventId, asPhotoId, asUserId } from '../../../domain/shared/ids'
import { err } from '../../../domain/shared/result'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'

/**
 * Ring 4: the wire contract and the authorization decision for the host's console.
 *
 * The use cases here are the **real** ones, built over the in-memory fakes rather than
 * stubbed. That is what makes the cross-event cases mean something: `FakePhotoRepository`
 * keys rows by `${eventId}:${photoId}`, so a wedding moderator naming a gala photo id
 * genuinely misses, exactly as the SQLite adapter's scoped query does. A stub returning
 * whatever the test told it to would let every one of these assertions pass while the
 * product leaked.
 */

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
const OWNER = 'owner-id'
const MODERATOR = 'moderator-id'
const GALA_OWNER = 'gala-owner-id'
const GUEST = 'guest-1'

/** Real UUIDs, because `photoParams` parses `:photoId` as one. */
const P = {
  olderPending: '11111111-1111-4111-8111-111111111111',
  pending: '22222222-2222-4222-8222-222222222222',
  published: '33333333-3333-4333-8333-333333333333',
  rejected: '44444444-4444-4444-8444-444444444444',
  hidden: '55555555-5555-4555-8555-555555555555',
  publishedTwo: '66666666-6666-4666-8666-666666666666',
  gala: '77777777-7777-4777-8777-777777777777',
} as const

const PRESENTER: PresenterContext = {
  publicUrl: 'http://localhost:4300',
  uploadLimits: { maxBytes: 25_000_000, maxFiles: 20 },
  clipLimits: { maxBytes: 80_000_000, maxSeconds: 15, supported: true },
}

interface Adapters {
  readonly photos: FakePhotoRepository
  readonly reels: FakeReelRepository
  readonly reactions: FakeReactionRepository
  readonly media: InMemoryMediaStore
}

/**
 * Every use case this module never calls, wired to a loud failure.
 *
 * Not an empty success: if a refactor ever pointed one of these routes at the wrong
 * use case, "no photos and a 200" would read as a passing test.
 */
const notWired = async () => err(DomainError.unexpected('test.useCaseNotWired'))

/**
 * The use-case bag the router is handed.
 *
 * Built here rather than in the shared harness because five sibling route modules are
 * using that harness, and each needs a different half of this list to be real.
 */
const usecasesFor = (
  deps: HttpDeps,
  { photos, reels, reactions, media }: Adapters,
  guests: Harness['guests'],
): HttpUseCases => {
  const { events, memberships, bus, clock } = deps
  return {
    authenticateUser: notWired,
    changePassword: notWired,
    deleteOwnAccount: notWired,
    revokeOtherSessions: notWired,
    markTourSeen: notWired,
    requestPasswordReset: notWired,
    resetPassword: notWired,
    verifySecondFactor: notWired,
    enrollTotp: notWired,
    confirmTotpEnrollment: notWired,
    stepUp: notWired,
    regenerateRecoveryCodes: notWired,
    disableSecondFactor: notWired,
    approveInvitation: notWired,
    approvePasswordReset: notWired,
    listSiteClients: notWired,
    listSiteClientEvents: notWired,
    getSiteClientStats: notWired,
    listSiteAccounts: notWired,
    getActivationFunnel: notWired,
    getSiteStats: notWired,
    recordEngagement: async () => {},
    getDiagnostic: notWired,
    getServerStatus: notWired,
    listSiteAudit: notWired,
    provisionClientOwner: notWired,
    listSignupsForOperator: notWired,
    getSignupOrigins: notWired,
    getSiteSignupPages: notWired,
    approveSignup: notWired,
    refuseSignup: notWired,
    sendHostAnnouncement: notWired,
    listHostAnnouncements: async () => ({ recipients: 0, items: [] }),
    getMyFeedback: async () => ({ enabled: false, site: null, ask: null, feedback: null }),
    submitFeedback: notWired,
    decideFeedbackAsk: notWired,
    withdrawFeedbackPublication: notWired,
    deleteMyFeedback: notWired,
    listSiteFeedback: async () => [],
    setSiteFeedbackStatus: notWired,
    deleteSiteFeedback: notWired,
    renameClient: notWired,
    setClientCeilings: notWired,
    suspendClient: notWired,
    setPhotoTakedown: notWired,
    setGuestbookTakedown: notWired,
    getSiteGuestbookState: notWired,
    lookupSiteEvents: notWired,
    getSiteEventState: notWired,
    getSitePhotoState: notWired,
    setEventTakedown: notWired,
    setEventPurgeHold: notWired,
    resumeClient: notWired,
    offboardClient: notWired,
    eraseClient: notWired,
    disableAccount: notWired,
    enableAccount: notWired,
    deleteAccount: notWired,
    inviteToClientAsOperator: notWired,
    issuePasswordResetForAccount: notWired,
    getClientLimits: notWired,
    listClientAudit: notWired,
    listPendingInvitations: notWired,
    registerModerator: notWired,
    previewInvitation: notWired,
    acceptInvitation: notWired,
    createEvent: notWired,
    duplicateEvent: notWired,
    getEventBySlug: notWired,
    getEventView: async () => Promise.reject(new Error('test.useCaseNotWired')),
    listEventsForHost: notWired,
    resolveJoinCode: notWired,
    identifyMediaViewer: notWired,
    updateEventSettings: notWired,
    rotateJoinCode: notWired,
    changeEventStatus: notWired,
    scheduleEvent: notWired,
    setEventDate: notWired,
    getEventDateNotice: notWired,
    purgeEvent: notWired,
    renameEvent: notWired,
    setVenuePhoto: notWired,
    removeVenuePhoto: notWired,
    getVenuePhotoMedia: notWired,
    setEventLogo: notWired,
    removeEventLogo: notWired,
    getEventLogoMedia: notWired,
    listModerators: notWired,
    removeMember: notWired,
    changeMemberRole: notWired,
    listModeratorInvitations: notWired,
    revokeModeratorInvitation: notWired,
    joinEvent: notWired,
    renameGuest: notWired,
    eraseGuestContribution: notWired,
    revokeGuest: notWired,
    listGuests: notWired,
    getPrivacyNotice: notWired,
    acknowledgePrivacyNotice: notWired,
    uploadPhotos: notWired,
    listEventPhotos: makeListEventPhotos({ events, photos }),
    listGuestPhotos: notWired,
    deletePhoto: makeDeletePhoto({
      events,
      photos,
      clips: new FakeClipJobRepository(),
      media,
      bus,
      clock,
    }),
    setPhotoCaption: notWired,
    getPhotoMedia: notWired,
    saveGuestPhoto: notWired,
    uploadClip: notWired,
    getClipJob: notWired,
    exportAlbum: notWired,
    getModerationQueue: makeGetModerationQueue({ events, photos, guests, memberships }),
    moderatePhoto: makeModeratePhoto({ events, photos, memberships, bus, clock }),
    moderatePhotosBulk: makeModeratePhotosBulk({ events, photos, memberships, bus, clock }),
    getWallPlaylist: notWired,
    listMissions: notWired,
    createMission: notWired,
    updateMission: notWired,
    deleteMission: notWired,
    revealEvent: notWired,
    startChallenge: notWired,
    stopChallenge: notWired,
    getChallenge: notWired,
    viewGuestInvite: notWired,
    getGuestInviteLogoMedia: notWired,
    getGuestInvite: notWired,
    saveGuestInvite: notWired,
    getEventMenu: notWired,
    saveEventMenu: notWired,
    enableGuestInvite: notWired,
    disableGuestInvite: notWired,
    cancelGuestInvite: notWired,
    restoreGuestInvite: notWired,
    previewGuestInviteCancellation: notWired,
    rotateGuestInviteToken: notWired,
    submitRsvp: notWired,
    viewOwnMail: notWired,
    stopGuestMails: notWired,
    requestRecoverLink: notWired,
    confirmRecover: notWired,
    getOwnRsvp: notWired,
    updateOwnRsvp: notWired,
    deleteOwnRsvp: notWired,
    postAbsentNote: notWired,
    getRsvpForm: notWired,
    saveRsvpForm: notWired,
    closeRsvps: notWired,
    reopenRsvps: notWired,
    listRsvps: notWired,
    hostAddRsvp: notWired,
    hostUpdateRsvp: notWired,
    hostDeleteRsvp: notWired,
    exportRsvps: notWired,
    getPushKey: notWired,
    subscribePush: notWired,
    unsubscribePush: notWired,
    unsubscribePushEverywhere: notWired,
    getMailPreferences: notWired,
    setRsvpDigest: notWired,
    setMailPreferences: notWired,
    markRsvpsSeen: notWired,
    listHouseholds: notWired,
    saveHousehold: notWired,
    importHouseholds: notWired,
    deleteHousehold: notWired,
    rotateHouseholdToken: notWired,
    markHouseholdReminded: notWired,
    attachRsvpToHousehold: notWired,
    viewHousehold: notWired,
    viewInviteAddress: notWired,
    countUnseenRsvps: async () => 0,
    listAnnouncements: notWired,
    createAnnouncement: notWired,
    updateAnnouncement: notWired,
    launchAnnouncement: notWired,
    endAnnouncement: notWired,
    getWallRemote: notWired,
    pauseWall: notWired,
    resumeWall: notWired,
    featurePhoto: notWired,
    unfeaturePhoto: notWired,
    launchHostMoment: notWired,
    endHostMoment: notWired,
    hideQr: notWired,
    showQr: notWired,
    deleteAnnouncement: notWired,
    listChannelBindings: notWired,
    unbindConversation: notWired,
    getGuestChecklist: notWired,
    getPreparation: notWired,
    acknowledgePreparation: notWired,
    retractPreparation: notWired,
    setPreparationDismissed: notWired,
    markWallSeen: async () => undefined,
    startTestSession: notWired,
    endTestSession: notWired,
    createGuestbookEntry: notWired,
    listMyGuestbookEntries: notWired,
    deleteGuestbookEntry: notWired,
    listGuestbookQueue: notWired,
    moderateGuestbookEntry: notWired,
    stageGuestbookVoice: notWired,
    getGuestbookVoiceMedia: notWired,
    openGuestbookVoice: notWired,
    keepPendingGuestbookVoices: notWired,
    createShareLink: notWired,
    getShareLink: notWired,
    getGuestAlbumMails: notWired,
    revokeShareLink: notWired,
    openGallery: notWired,
    unlockGallery: notWired,
    listGalleryPhotos: notWired,
    getGalleryMedia: notWired,
    checkGalleryArchive: notWired,
    downloadGalleryArchive: notWired,
    reactToPhoto: notWired,
    withdrawReaction: notWired,
    getPhotoReactions: notWired,
    getTopPhotos: makeGetTopPhotos({ events, photos, reactions, clock }),
    requestSignup: notWired,
    previewSignupConfirmation: notWired,
    confirmSignup: notWired,
    setPhotoHighlight: makeSetPhotoHighlight({ events, photos, clock }),
    preselectHighlights: makePreselectHighlights({ events, photos, reactions, clock }),
    requestAlbumExport: notWired,
    getAlbumExport: notWired,
    downloadAlbumExport: notWired,
    requestAlbumBook: async () => {
      throw new Error('requestAlbumBook is not wired in this suite')
    },
    getAlbumBook: async () => {
      throw new Error('getAlbumBook is not wired in this suite')
    },
    previewAlbumBook: async () => {
      throw new Error('previewAlbumBook is not wired in this suite')
    },
    getBookDraft: async () => {
      throw new Error('getBookDraft is not wired in this suite')
    },
    createBookDraft: async () => {
      throw new Error('createBookDraft is not wired in this suite')
    },
    editBookDraft: async () => {
      throw new Error('editBookDraft is not wired in this suite')
    },
    recomposeBookDraft: async () => {
      throw new Error('recomposeBookDraft is not wired in this suite')
    },
    previewBookDraft: async () => {
      throw new Error('previewBookDraft is not wired in this suite')
    },
    deleteBookDraft: async () => {
      throw new Error('deleteBookDraft is not wired in this suite')
    },
    downloadAlbumBook: async () => {
      throw new Error('downloadAlbumBook is not wired in this suite')
    },
    deleteAlbumBook: async () => {
      throw new Error('deleteAlbumBook is not wired in this suite')
    },
    getHighlights: makeGetHighlights({ events, photos, reels, media, secondsPerPhoto: 4 }),
    requestReel: makeRequestReel({
      events,
      clients: new FakeClientRepository(),
      photos,
      reels,
      renderer: new FakeReelRenderer(),
      media,
      bus,
      clock,
      logger: new CapturingLogger(),
      policy: {
        enabled: true,
        maxPhotos: 5,
        secondsPerPhoto: 4,
        maxOutputBytes: 1_000,
        maxQueued: 2,
      },
    }),
    getReelMedia: makeGetReelMedia({
      events,
      photos,
      reels,
      media,
      invalidateReel: makeInvalidateReel({ reels, media, clock, logger: new CapturingLogger() }),
    }),
    exportHighlights: makeExportHighlights({
      events,
      photos,
      media,
      archive: new FakeArchiveWriter({ emits: 'content' }),
      logger: new CapturingLogger(),
    }),
    getEventStats: async () => {
      throw new Error('getEventStats is not wired in this suite')
    },
  }
}

type World = Harness & Adapters & { readonly logger: CapturingLogger }

/**
 * Two events on one box, so every route can be asked the cross-event question.
 *
 * The wedding's happy path runs as a **moderator**, not as the owner: `requireCapability`
 * must grant the evening's borrowed laptop exactly this much and no more.
 */
const world = (): World => {
  const photos = new FakePhotoRepository()
  const reactions = new FakeReactionRepository()
  const media = new InMemoryMediaStore().forbidEnumeration('the moderation routes')
  const reels = new FakeReelRepository(photos)
  const adapters: Adapters = { photos, reels, reactions, media }

  const logger = new CapturingLogger()
  const harness = buildHarness({
    logger,
    routes: (app, deps, base) => {
      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post(
        '/sign-in/moderator',
        signInAs({ userId: MODERATOR, email: 'moderateur@example.test' }),
      )
      app.post('/sign-in/gala', signInAs({ userId: GALA_OWNER, email: 'gala@example.test' }))
      const routeDeps = {
        deps,
        usecases: usecasesFor(deps, adapters, base.guests),
        presenter: PRESENTER,
      }
      app.use('/api', moderationRoutes(routeDeps))
      app.use('/api', highlightRoutes({ ...routeDeps, hostExportLimiter: hostExportLimiter() }))
    },
  })

  harness.events.seed(
    anEvent({ id: WEDDING, slug: 'mariage', name: 'Camille & Sacha', ownerId: OWNER }),
    anEvent({ id: GALA, slug: 'gala', name: 'Gala', ownerId: GALA_OWNER, joinCode: 'B4N9PT' }),
  )
  harness.memberships.seed(
    { eventId: asEventId(WEDDING), userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: asEventId(WEDDING), userId: asUserId(MODERATOR), role: 'moderator', grantedAt: AT },
    { eventId: asEventId(GALA), userId: asUserId(GALA_OWNER), role: 'owner', grantedAt: AT },
  )
  // Every wedding photo below is `aPhoto`'s default sender, so the console's rows have
  // a name to carry. A row is what the host judges a photo by: who sent it, and the
  // caption that would go on the wall with it.
  harness.guests.seed(aGuest({ id: GUEST, eventId: WEDDING, displayName: 'Léa' }))
  photos.seed(
    aPhoto({
      id: P.olderPending,
      eventId: WEDDING,
      status: 'pending',
      createdAt: AT,
      caption: 'Les confettis',
    }),
    aPhoto({ id: P.pending, eventId: WEDDING, status: 'pending', createdAt: atPlus(1_000) }),
    aPhoto({ id: P.published, eventId: WEDDING, status: 'published', createdAt: atPlus(2_000) }),
    aPhoto({ id: P.rejected, eventId: WEDDING, status: 'rejected', createdAt: atPlus(3_000) }),
    aPhoto({ id: P.hidden, eventId: WEDDING, status: 'hidden', createdAt: atPlus(4_000) }),
    aPhoto({ id: P.publishedTwo, eventId: WEDDING, status: 'published', createdAt: atPlus(5_000) }),
    aPhoto({ id: P.gala, eventId: GALA, status: 'pending', createdAt: AT }),
  )

  return { ...harness, logger, photos, reels, reactions, media }
}

/** A supertest agent holding the session cookie across requests. */
const signedIn = async (subject: World, who: 'owner' | 'moderator' | 'gala') => {
  const agent = request.agent(subject.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

/** A correctly signed guest device token for the wedding. */
const guestCookie = (subject: World): string =>
  `${GUEST_COOKIE}=${subject.issueGuestToken(WEDDING, GUEST)}`

const statusOf = async (subject: World, photoId: string): Promise<string | null> => {
  const photo = await subject.photos.findById(asEventId(WEDDING), asPhotoId(photoId))
  return photo === null ? null : photo.status
}

let subject: World

beforeEach(() => {
  subject = world()
})

describe('GET /api/events/:eventSlug/moderation', () => {
  it('returns the pending queue oldest first, so the guest by the projector is not starved', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation')

    expect(response.status).toBe(200)
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      P.olderPending,
      P.pending,
    ])
  })

  it('counts the pending photos across the whole event, not the page in hand', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation?limit=1')

    expect(response.body.items).toHaveLength(1)
    expect(response.body.pendingCount).toBe(2)
  })

  it('refuses by=published on any other tab, and accepts it on the published one', async () => {
    const agent = await signedIn(subject, 'moderator')

    const refused = await agent.get('/api/events/mariage/moderation?by=published')
    const accepted = await agent.get('/api/events/mariage/moderation?status=published&by=published')

    expect(refused.status).toBe(400)
    expect(accepted.status).toBe(200)
  })

  it('reports no cursor even when the limit left photos behind', async () => {
    // The queue is ordered in full before the limit applies, so there is no page to
    // continue from. `null` rather than an absent key, so the client reads one shape.
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation?limit=1')

    expect(response.body.nextCursor).toBeNull()
  })

  it('presents exactly the row the console renders: media links, caption, sender, size', async () => {
    // `toEqual` on the whole object, deliberately: a missing field and an extra one are
    // both contract breaks. The console rendered "par undefined" and "undefined ×
    // undefined pixels" for a release because this assertion described a thinner row
    // than the card did, and nothing compared the two.
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation')

    expect(response.body.items[0]).toEqual({
      id: P.olderPending,
      status: 'pending',
      thumbUrl: `/api/events/mariage/photos/${P.olderPending}/thumb`,
      displayUrl: `/api/events/mariage/photos/${P.olderPending}/display`,
      width: 4032,
      height: 3024,
      caption: 'Les confettis',
      authorName: 'Léa',
      createdAt: AT.toISOString(),
      // The clip facet, on a row a host is about to decide about. `videoUrl` is what
      // lets the console play a clip instead of judging it from a still frame.
      kind: 'photo',
      videoUrl: null,
      durationMs: null,
      // What the status machine allows from `pending`, so the card offers no dead button.
      allowedDecisions: ['publish', 'reject'],
      highlighted: false,
    })
  })

  it.each([
    ['published', P.published, ['reject', 'hide']],
    ['rejected', P.rejected, ['publish']],
    ['hidden', P.hidden, ['publish', 'reject']],
  ] as const)(
    'says which decisions a %s photo may take, so the console never offers one the machine refuses',
    async (_status, photoId, expected) => {
      const agent = await signedIn(subject, 'moderator')

      const response = await agent.get('/api/events/mariage/moderation?status=all')

      const row = response.body.items.find((item: { id: string }) => item.id === photoId)
      expect(row.allowedDecisions).toEqual(expected)
    },
  )

  it('carries the caption text itself, because the host reads it before publishing it', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation')

    expect(response.body.items.map((item: { caption: string | null }) => item.caption)).toEqual([
      'Les confettis',
      null,
    ])
  })

  it('leaves the sender null for a guest who stayed anonymous, rather than inventing a name', async () => {
    // The French for an unattributed photo is the client's ("Invité anonyme"). A server
    // that chose it here would have two clients disagreeing about the wording.
    subject.guests.seed(aGuest({ id: GUEST, eventId: WEDDING, displayName: null }))
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation')

    expect(
      response.body.items.map((item: { authorName: string | null }) => item.authorName),
    ).toEqual([null, null])
  })

  it('never says where a photo is stored, even to a moderator', async () => {
    // A moderation row may say more than a wall item — a moderator is not the room —
    // but a storage key, a content hash or a path is nobody's business on the wire.
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation')

    for (const leak of ['contentHash', 'storageKey', 'path', 'byteSize', 'eventId']) {
      expect(response.body.items[0]).not.toHaveProperty(leak)
    }
  })

  it('serves the album view when asked for every status, newest first', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation?status=all')

    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      P.publishedTwo,
      P.hidden,
      P.rejected,
      P.published,
      P.pending,
      P.olderPending,
    ])
  })

  it('is never stored, because this is the one screen showing unapproved photos', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation')

    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('answers 401 without a session', async () => {
    const response = await request(subject.app).get('/api/events/mariage/moderation')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 404 for a host of another event, never 403', async () => {
    // A 403 would confirm the wedding exists and turn this into an enumeration oracle
    // for other people's events.
    const agent = await signedIn(subject, 'gala')

    const response = await agent.get('/api/events/mariage/moderation')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it('refuses a guest device token, which establishes no user principal', async () => {
    const response = await request(subject.app)
      .get('/api/events/mariage/moderation')
      .set('Cookie', guestCookie(subject))

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it.each([
    { label: 'a status outside the enum', query: 'status=deleted-forever' },
    { label: 'a page size of zero', query: 'limit=0' },
    { label: 'a page size that is not a number', query: 'limit=beaucoup' },
    { label: 'a page size past the cap', query: 'limit=5000' },
    { label: 'an unexpected key', query: 'order=newestFirst' },
    // The parameter this endpoint accepted and never read. The queue reports
    // `nextCursor: null` by design, so a caller holding a cursor was resuming nothing —
    // and got the first page back with no sign that their token had been discarded.
    { label: 'the cursor this queue has never been able to use', query: 'cursor=photo-2' },
    { label: 'a cursor next to parameters it does accept', query: 'status=all&cursor=photo-2' },
  ])('answers 400 for $label', async ({ query }) => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(`/api/events/mariage/moderation?${query}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

describe('GET /api/events/:eventSlug/photos', () => {
  it('lists every status newest first for the admin gallery', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/photos')

    expect(response.status).toBe(200)
    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      P.publishedTwo,
      P.hidden,
      P.rejected,
      P.published,
      P.pending,
      P.olderPending,
    ])
  })

  it('filters by status', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/photos?status=published')

    expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
      P.publishedTwo,
      P.published,
    ])
  })

  it('pages by cursor, so a photo arriving mid-scroll cannot shift a row off the page', async () => {
    const agent = await signedIn(subject, 'moderator')

    const first = await agent.get('/api/events/mariage/photos?limit=1')
    expect(first.body.nextCursor).toEqual(expect.any(String))

    const second = await agent.get(
      `/api/events/mariage/photos?limit=1&cursor=${encodeURIComponent(first.body.nextCursor)}`,
    )

    expect(second.body.items.map((item: { id: string }) => item.id)).toEqual([P.hidden])
  })

  it.each(['abc', 'e30', 'bnVsbA', '%00'])(
    'answers 400 to a cursor it did not issue (%s), and logs no error',
    async (cursor) => {
      const agent = await signedIn(subject, 'moderator')

      const response = await agent.get(`/api/events/mariage/photos?cursor=${cursor}`)

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
      expect(subject.logger.lines.filter((line) => line.level === 'error')).toEqual([])
    },
  )

  it('presents a photo without its author name rather than inventing French copy', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/photos?status=pending&limit=1')

    expect(response.body.items[0]).toEqual({
      id: P.pending,
      status: 'pending',
      thumbUrl: `/api/events/mariage/photos/${P.pending}/thumb`,
      displayUrl: `/api/events/mariage/photos/${P.pending}/display`,
      width: 4032,
      height: 3024,
      caption: null,
      authorName: null,
      byteSize: 2_400_000,
      createdAt: atPlus(1_000).toISOString(),
      kind: 'photo',
      videoUrl: null,
      durationMs: null,
      highlighted: false,
    })
  })

  it('never returns another event photo through this event path', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/photos')

    expect(response.body.items.map((item: { id: string }) => item.id)).not.toContain(P.gala)
  })

  it('answers 401 without a session', async () => {
    const response = await request(subject.app).get('/api/events/mariage/photos')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 404 for a host of another event, never 403', async () => {
    const agent = await signedIn(subject, 'gala')

    const response = await agent.get('/api/events/mariage/photos')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it('refuses a guest device token', async () => {
    const response = await request(subject.app)
      .get('/api/events/mariage/photos')
      .set('Cookie', guestCookie(subject))

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it.each([
    { label: 'a status outside the enum', query: 'status=deleted-forever' },
    { label: 'a page size of zero', query: 'limit=0' },
    { label: 'an unexpected key', query: 'authoredBy=guest-1' },
  ])('answers 400 for $label', async ({ query }) => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(`/api/events/mariage/photos?${query}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

describe('PATCH /api/events/:eventSlug/photos/:photoId/status', () => {
  it.each([
    { decision: 'publish', photoId: P.olderPending, from: 'pending', to: 'published' },
    { decision: 'reject', photoId: P.pending, from: 'pending', to: 'rejected' },
    { decision: 'hide', photoId: P.published, from: 'published', to: 'hidden' },
  ])('applies $decision to a $from photo', async ({ decision, photoId, to }) => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .patch(`/api/events/mariage/photos/${photoId}/status`)
      .send({ decision })

    expect(response.status).toBe(204)
    expect(await statusOf(subject, photoId)).toBe(to)
    expect(subject.bus.published).toContainEqual(
      expect.objectContaining({ type: 'photo.moderated', status: to }),
    )
  })

  it('answers 409 moderation.statusChanged, and changes nothing, when the status is not the one an undo expects', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .patch(`/api/events/mariage/photos/${P.pending}/status`)
      .send({ decision: 'publish', ifStatus: 'hidden' })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('moderation.statusChanged')
    expect(await statusOf(subject, P.pending)).toBe('pending')
    expect(subject.bus.published).toHaveLength(0)
  })

  it('applies the decision when the expected status holds', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .patch(`/api/events/mariage/photos/${P.pending}/status`)
      .send({ decision: 'publish', ifStatus: 'pending' })

    expect(response.status).toBe(204)
    expect(await statusOf(subject, P.pending)).toBe('published')
  })

  it('refuses a precondition that is not a status', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .patch(`/api/events/mariage/photos/${P.pending}/status`)
      .send({ decision: 'publish', ifStatus: 'gone' })

    expect(response.status).toBe(400)
  })

  it('answers 409 for a transition the status machine refuses', async () => {
    // A pending photo cannot be hidden: "take it off the wall" presupposes it reached
    // the wall. Nothing is announced, so no projector re-reads its playlist.
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .patch(`/api/events/mariage/photos/${P.pending}/status`)
      .send({ decision: 'hide' })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('photo.illegalTransition')
    expect(await statusOf(subject, P.pending)).toBe('pending')
    expect(subject.bus.published).toHaveLength(0)
  })

  it('answers 404 for a photo of another event, never 403', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .patch(`/api/events/mariage/photos/${P.gala}/status`)
      .send({ decision: 'publish' })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
  })

  it('answers 401 without a session', async () => {
    const response = await request(subject.app)
      .patch(`/api/events/mariage/photos/${P.pending}/status`)
      .send({ decision: 'publish' })

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 404 for a host of another event, never 403', async () => {
    const agent = await signedIn(subject, 'gala')

    const response = await agent
      .patch(`/api/events/mariage/photos/${P.pending}/status`)
      .send({ decision: 'publish' })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(await statusOf(subject, P.pending)).toBe('pending')
  })

  it('refuses a guest device token: what the room sees is the host alone', async () => {
    const response = await request(subject.app)
      .patch(`/api/events/mariage/photos/${P.pending}/status`)
      .set('Cookie', guestCookie(subject))
      .send({ decision: 'publish' })

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
    expect(await statusOf(subject, P.pending)).toBe('pending')
  })

  it.each([
    // The vocabulary boundary: the client sends the host's verb, never the resulting
    // state, so a client can never post a status it invented.
    { label: 'the resulting state instead of the verb', body: { decision: 'published' } },
    { label: 'a decision outside the enum', body: { decision: 'burn' } },
    { label: 'no decision at all', body: {} },
    { label: 'an unexpected key', body: { decision: 'publish', reason: 'flou' } },
  ])('answers 400 for $label', async ({ body }) => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.patch(`/api/events/mariage/photos/${P.pending}/status`).send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
    expect(await statusOf(subject, P.pending)).toBe('pending')
  })

  it('answers 400 for a photo id that is not a uuid', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .patch('/api/events/mariage/photos/photo-1/status')
      .send({ decision: 'publish' })

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

describe('POST /api/events/:eventSlug/moderation/bulk', () => {
  it('applies what the decision can legally do and reports what it skipped', async () => {
    // A bulk action across a screenful must not be lost because one photo was already
    // rejected — and the host is told which ones were left alone.
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .post('/api/events/mariage/moderation/bulk')
      .send({ photoIds: [P.published, P.pending], decision: 'hide' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ applied: [P.published], skipped: [P.pending] })
    expect(await statusOf(subject, P.published)).toBe('hidden')
    expect(await statusOf(subject, P.pending)).toBe('pending')
  })

  it('neither applies nor reports an id from another event', async () => {
    // Reporting it as skipped would confirm that a photo the caller may not see exists.
    const agent = await signedIn(subject, 'moderator')

    const response = await agent
      .post('/api/events/mariage/moderation/bulk')
      .send({ photoIds: [P.pending, P.gala], decision: 'publish' })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ applied: [P.pending], skipped: [] })
    const gala = await subject.photos.findById(asEventId(GALA), asPhotoId(P.gala))
    expect(gala?.status).toBe('pending')
  })

  it('answers 401 without a session', async () => {
    const response = await request(subject.app)
      .post('/api/events/mariage/moderation/bulk')
      .send({ photoIds: [P.pending], decision: 'publish' })

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 404 for a host of another event, never 403', async () => {
    const agent = await signedIn(subject, 'gala')

    const response = await agent
      .post('/api/events/mariage/moderation/bulk')
      .send({ photoIds: [P.pending], decision: 'publish' })

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(await statusOf(subject, P.pending)).toBe('pending')
  })

  it('refuses a guest device token', async () => {
    const response = await request(subject.app)
      .post('/api/events/mariage/moderation/bulk')
      .set('Cookie', guestCookie(subject))
      .send({ photoIds: [P.pending], decision: 'publish' })

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it.each([
    { label: 'an empty selection', body: { photoIds: [], decision: 'publish' } },
    { label: 'an id that is not a uuid', body: { photoIds: ['photo-1'], decision: 'publish' } },
    {
      label: 'the resulting state instead of the verb',
      body: { photoIds: [P.pending], decision: 'published' },
    },
    { label: 'no decision', body: { photoIds: [P.pending] } },
    {
      label: 'a selection past the cap',
      body: { photoIds: Array.from({ length: 201 }, () => P.pending), decision: 'publish' },
    },
  ])('answers 400 for $label', async ({ body }) => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.post('/api/events/mariage/moderation/bulk').send(body)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

/**
 * These exercise this router alone. On the assembled server `guestRoutes` registers the
 * same `DELETE` and is mounted first; its `deferToHostSurface` hands a member's request on
 * to this handler whatever `es_guest` cookie the browser also holds (HTTP-M-02, tested in
 * `middleware/authz.test.ts`). The moderation console's "Supprimer" is this route.
 */
describe('DELETE /api/events/:eventSlug/photos/:photoId', () => {
  it('lets a moderator delete any photo in their event, and the bytes go with it', async () => {
    const agent = await signedIn(subject, 'moderator')
    const published = aPhoto({ id: P.published, eventId: WEDDING })
    await subject.media.put(published.eventId, published.contentHash, 'original', Uint8Array.of(1))

    const response = await agent.delete(`/api/events/mariage/photos/${P.published}`)

    expect(response.status).toBe(204)
    expect(await statusOf(subject, P.published)).toBeNull()
    expect(subject.media.variantsOf(published.eventId, published.contentHash)).toEqual([])
    expect(subject.bus.published).toContainEqual(
      expect.objectContaining({ type: 'photo.deleted', photoId: P.published }),
    )
  })

  it('answers 401 without a session', async () => {
    const response = await request(subject.app).delete(`/api/events/mariage/photos/${P.published}`)

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
    expect(await statusOf(subject, P.published)).toBe('published')
  })

  it('answers 404 for a photo of another event, never 403', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.delete(`/api/events/mariage/photos/${P.gala}`)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
    const gala = await subject.photos.findById(asEventId(GALA), asPhotoId(P.gala))
    expect(gala).not.toBeNull()
  })

  it('answers 404 for a host of another event, never 403', async () => {
    const agent = await signedIn(subject, 'gala')

    const response = await agent.delete(`/api/events/mariage/photos/${P.published}`)

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
    expect(await statusOf(subject, P.published)).toBe('published')
  })

  it('refuses a guest device token on the moderator handler', async () => {
    const response = await request(subject.app)
      .delete(`/api/events/mariage/photos/${P.published}`)
      .set('Cookie', guestCookie(subject))

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
    expect(await statusOf(subject, P.published)).toBe('published')
  })

  it('answers 400 for a photo id that is not a uuid', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.delete('/api/events/mariage/photos/photo-1')

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

describe('GET /api/events/:eventSlug/top-photos', () => {
  /** Two published photos, the first ahead of the second. */
  const seedWallReactions = (target: World): void => {
    target.reactions.seed(
      aReaction({
        id: 'r-1',
        eventId: WEDDING,
        photoId: P.published,
        guestId: 'guest-1',
        kind: 'love',
      }),
      aReaction({
        id: 'r-2',
        eventId: WEDDING,
        photoId: P.published,
        guestId: 'guest-2',
        kind: 'laugh',
      }),
      aReaction({
        id: 'r-3',
        eventId: WEDDING,
        photoId: P.publishedTwo,
        guestId: 'guest-1',
        kind: 'wow',
      }),
    )
  }

  /**
   * The room's favourite, which the host has since turned down. Reactions only land on
   * a published photo, but a photo keeps them when it is rejected afterwards.
   */
  const seedRejectedFavourite = (target: World): void => {
    target.reactions.seed(
      aReaction({
        id: 'r-4',
        eventId: WEDDING,
        photoId: P.rejected,
        guestId: 'guest-1',
        kind: 'love',
      }),
      aReaction({
        id: 'r-5',
        eventId: WEDDING,
        photoId: P.rejected,
        guestId: 'guest-2',
        kind: 'love',
      }),
      aReaction({
        id: 'r-6',
        eventId: WEDDING,
        photoId: P.rejected,
        guestId: 'guest-3',
        kind: 'clap',
      }),
      aReaction({
        id: 'r-7',
        eventId: WEDDING,
        photoId: P.rejected,
        guestId: 'guest-4',
        kind: 'cheers',
      }),
    )
  }

  it('ranks the wall by total reactions and never crowns a photo taken off it', async () => {
    seedWallReactions(subject)
    seedRejectedFavourite(subject)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/top-photos')

    expect(response.status).toBe(200)
    expect(response.body.items).toEqual([
      {
        photoId: P.published,
        thumbUrl: `/api/events/mariage/photos/${P.published}/thumb`,
        counts: { love: 1, laugh: 1, wow: 0, cheers: 0, clap: 0 },
        total: 2,
      },
      {
        photoId: P.publishedTwo,
        thumbUrl: `/api/events/mariage/photos/${P.publishedTwo}/thumb`,
        counts: { love: 0, laugh: 0, wow: 1, cheers: 0, clap: 0 },
        total: 1,
      },
    ])
  })

  it('honours the podium size', async () => {
    seedWallReactions(subject)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/top-photos?limit=1')

    expect(response.body.items.map((item: { photoId: string }) => item.photoId)).toEqual([
      P.published,
    ])
  })

  it('promotes the runner-up when the room favourite is no longer on the wall', async () => {
    // `getTopPhotos` used to apply the limit to the ranking and *then* drop what is no
    // longer on the wall, so a podium of one whose winner had since been rejected came back
    // empty with a published photo holding reactions. The limit counts what is shown now.
    seedWallReactions(subject)
    seedRejectedFavourite(subject)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/top-photos?limit=1')

    expect(response.status).toBe(200)
    expect(response.body.items.map((item: { photoId: string }) => item.photoId)).toEqual([
      P.published,
    ])
  })

  it('is never stored', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/top-photos')

    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('answers 401 without a session', async () => {
    const response = await request(subject.app).get('/api/events/mariage/top-photos')

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it('answers 404 for a host of another event, never 403', async () => {
    // `getTopPhotos` takes no actor, so this route's middleware is the only thing
    // standing between another host's event and this panel.
    seedWallReactions(subject)
    const agent = await signedIn(subject, 'gala')

    const response = await agent.get('/api/events/mariage/top-photos')

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('event.notFound')
  })

  it('refuses a guest device token', async () => {
    const response = await request(subject.app)
      .get('/api/events/mariage/top-photos')
      .set('Cookie', guestCookie(subject))

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe('auth.required')
  })

  it.each([
    { label: 'a podium of zero', query: 'limit=0' },
    { label: 'a podium past the cap', query: 'limit=500' },
    { label: 'an unexpected key', query: 'since=hier' },
  ])('answers 400 for $label', async ({ query }) => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get(`/api/events/mariage/top-photos?${query}`)

    expect(response.status).toBe(400)
    expect(response.body.error.code).toBe('request.invalid')
  })
})

describe('the host favourites routes (spec 08)', () => {
  const starUrl = (photoId: string, slug = 'mariage'): string =>
    `/api/events/${slug}/photos/${photoId}/highlight`
  const star = async (photoId: string): Promise<void> => {
    const agent = await signedIn(subject, 'moderator')
    await agent.put(starUrl(photoId)).expect(204)
  }
  const ROUTES = [
    ['put', starUrl(P.published)],
    ['delete', starUrl(P.published)],
    ['post', '/api/events/mariage/highlights/preselect'],
    ['get', '/api/events/mariage/highlights'],
    ['get', '/api/events/mariage/best-of.zip'],
    ['post', '/api/events/mariage/highlights/reel'],
    ['get', '/api/events/mariage/highlights/reel.mp4'],
  ] as const

  it('stars and unstars a published photograph, idempotently, and shows it on the gallery rows', async () => {
    const agent = await signedIn(subject, 'moderator')

    await agent.put(starUrl(P.published)).expect(204)
    await agent.put(starUrl(P.published)).expect(204)
    const listed = await agent.get('/api/events/mariage/photos?status=published')
    expect(
      listed.body.items.map((item: { id: string; highlighted: boolean }) => [
        item.id,
        item.highlighted,
      ]),
    ).toEqual([
      [P.publishedTwo, false],
      [P.published, true],
    ])

    await agent.delete(starUrl(P.published)).expect(204)
    expect((await agent.get('/api/events/mariage/highlights')).body).toEqual({
      count: 0,
      reel: null,
      photos: [],
    })
  })

  it('lists the favourites with their thumbnail, and nothing a file or an author could be read from', async () => {
    await star(P.published)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/highlights')

    expect(response.body.photos).toEqual([
      {
        id: P.published,
        thumbUrl: `/api/events/mariage/photos/${P.published}/thumb`,
        caption: null,
      },
    ])
  })

  it('shows the star on the queue rows too', async () => {
    await star(P.published)
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.get('/api/events/mariage/moderation?status=published')

    expect(response.body.items.map((item: { highlighted: boolean }) => item.highlighted)).toContain(
      true,
    )
  })

  it('refuses to star a photograph that is not published with 409 highlight.notPublished', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.put(starUrl(P.hidden))

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('highlight.notPublished')
  })

  it('does not star a photograph of another event: 404, and nothing is starred', async () => {
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.put(starUrl(P.gala))

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('photo.notFound')
    expect(await subject.photos.countHighlighted(asEventId(GALA))).toBe(0)
    expect(await subject.photos.countHighlighted(asEventId(WEDDING))).toBe(0)
  })

  it('answers 401 to nobody, 401 to a guest device token and 404 to a moderator of another event, on every route', async () => {
    const stranger = await signedIn(subject, 'gala')

    for (const [method, url] of ROUTES) {
      const anonymous = await request(subject.app)[method](url).send({ limit: 3 })
      const asGuest = request(subject.app)[method](url)
      const guest = await asGuest.set('Cookie', guestCookie(subject)).send({ limit: 3 })
      const other = await stranger[method](url).send({ limit: 3 })
      expect([method, url, anonymous.status, guest.status, other.status]).toEqual([
        method,
        url,
        401,
        401,
        404,
      ])
    }
  })

  it('pre-selects from the reactions and reports how many stars it put', async () => {
    subject.reactions.seed(
      aReaction({ id: 'r1', eventId: WEDDING, photoId: P.published, guestId: 'g1' }),
    )
    const agent = await signedIn(subject, 'moderator')

    const response = await agent.post('/api/events/mariage/highlights/preselect').send({ limit: 5 })

    expect(response.status).toBe(200)
    expect(response.body).toEqual({ added: 1 })
  })

  it.each([{}, { limit: 0 }, { limit: 121 }, { limit: 2.5 }, { limit: 3, extra: 1 }])(
    'rejects the pre-selection body %j with 400',
    async (body) => {
      const agent = await signedIn(subject, 'moderator')

      const response = await agent.post('/api/events/mariage/highlights/preselect').send(body)

      expect(response.status).toBe(400)
    },
  )

  it('refuses every route with 403 client.suspended on a suspended client', async () => {
    const agent = await signedIn(subject, 'moderator')
    await star(P.published)
    subject.events.seed(
      anEvent({ id: WEDDING, slug: 'mariage', ownerId: OWNER, clientSuspendedAt: AT }),
    )

    for (const [method, url] of ROUTES) {
      const response = await agent[method](url).send({ limit: 3 })
      expect([method, url, response.status, response.body.error?.code]).toEqual([
        method,
        url,
        403,
        'client.suspended',
      ])
    }
  })

  it('answers 404 event.notFound on every route for an event the operator took down', async () => {
    const agent = await signedIn(subject, 'moderator')
    await star(P.published)
    await subject.events.setTakenDown(asEventId(WEDDING), AT)

    for (const [method, url] of ROUTES) {
      const response = await agent[method](url).send({ limit: 3 })
      expect([method, url, response.status]).toEqual([method, url, 404])
    }
  })

  it('refuses to star on an archived event but still serves the count and the archive', async () => {
    await star(P.published)
    subject.events.seed(
      anEvent({ id: WEDDING, slug: 'mariage', ownerId: OWNER, status: 'archived' }),
    )
    const agent = await signedIn(subject, 'moderator')

    expect((await agent.put(starUrl(P.publishedTwo))).status).toBe(409)
    const read = await agent.get('/api/events/mariage/highlights')
    expect(read.body).toMatchObject({ count: 1, reel: null })
    expect(read.body.photos).toHaveLength(1)
    expect((await agent.get('/api/events/mariage/best-of.zip')).status).toBe(200)
  })

  describe('GET best-of.zip', () => {
    it('answers 409 highlight.empty with no download header when nothing is starred', async () => {
      const agent = await signedIn(subject, 'moderator')

      const response = await agent.get('/api/events/mariage/best-of.zip')

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('highlight.empty')
      expect(response.headers['content-disposition']).toBeUndefined()
    })

    it('streams a zip named from the slug, with the album headers', async () => {
      await star(P.published)
      const agent = await signedIn(subject, 'moderator')

      const response = await agent.get('/api/events/mariage/best-of.zip')

      expect(response.status).toBe(200)
      expect(response.headers['content-type']).toBe('application/zip')
      expect(response.headers['content-disposition']).toBe(
        'attachment; filename="mariage-best-of.zip"',
      )
      expect(response.headers['cache-control']).toBe('no-store')
      expect(response.headers['x-content-type-options']).toBe('nosniff')
    })
  })
})

describe('the highlight reel routes (spec 08)', () => {
  const THIRD = '88888888-8888-4888-8888-888888888888'
  const MONTAGE = new Uint8Array([10, 11, 12, 13, 14, 15, 16, 17, 18, 19])

  const seedThreeFavourites = async (): Promise<void> => {
    subject.photos.seed(
      aPhoto({ id: THIRD, eventId: WEDDING, status: 'published', createdAt: atPlus(6_000) }),
    )
    for (const id of [P.published, P.publishedTwo, THIRD]) {
      await subject.photos.setHighlighted(asEventId(WEDDING), asPhotoId(id), AT)
    }
  }

  const hashOf = (seed: string): ContentHash => {
    const made = ContentHash.create(seed.padEnd(64, '0').slice(0, 64))
    if (!made.ok) throw new Error('fixture')
    return made.value
  }

  /** The worker's part, done by hand: claim the row and finish it with a file on the disk. */
  const finishTheMontage = async (): Promise<ContentHash> => {
    const job = await subject.reels.claimNext(AT)
    if (job === null) throw new Error('fixture: nothing queued')
    const hash = hashOf('c0ffee')
    await subject.media.put(asEventId(WEDDING), hash, 'reel', MONTAGE)
    const verdict = await subject.reels.finish(
      job,
      { hash, byteSize: MONTAGE.length, durationMs: 12_000 },
      { quotaBytes: 1e9, clientBytes: null },
      AT,
    )
    expect(verdict.kind).toBe('done')
    return hash
  }

  const ask = async () => {
    const agent = await signedIn(subject, 'moderator')
    return { agent, response: await agent.post('/api/events/mariage/highlights/reel') }
  }

  it('answers 202 with the state, and no photograph id or hash, when the montage is asked for', async () => {
    await seedThreeFavourites()

    const { agent, response } = await ask()

    expect(response.status).toBe(202)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body).toEqual({
      status: 'queued',
      photoCount: 3,
      updatedAt: expect.any(String),
    })
    const read = await agent.get('/api/events/mariage/highlights')
    expect(read.body).toEqual({
      count: 3,
      photos: expect.any(Array),
      reel: { status: 'queued', photoCount: 3, updatedAt: expect.any(String) },
    })
    // The montage names no photograph; the favourites beside it do, to be unstarred.
    expect(JSON.stringify(read.body.reel)).not.toContain(P.published)
    expect(JSON.stringify(read.body)).not.toMatch(/[0-9a-f]{64}/)
  })

  it('answers 409 reel.notEnoughPhotos below three, and 409 reel.alreadyRunning on a second click', async () => {
    const few = await ask()
    expect(few.response.status).toBe(409)
    expect(few.response.body.error.code).toBe('reel.notEnoughPhotos')

    await seedThreeFavourites()
    expect((await ask()).response.status).toBe(202)

    const twice = await ask()
    expect(twice.response.status).toBe(409)
    expect(twice.response.body.error.code).toBe('reel.alreadyRunning')
  })

  it('answers 404 reel.notReady for the file until the montage is done, with no reason', async () => {
    await seedThreeFavourites()
    const { agent } = await ask()

    const queued = await agent.get('/api/events/mariage/highlights/reel.mp4')

    expect(queued.status).toBe(404)
    expect(queued.body.error.code).toBe('reel.notReady')
    expect(queued.headers['cache-control']).toBe('no-store')
  })

  it('serves a finished montage as video/mp4, with ranges, never stored', async () => {
    await seedThreeFavourites()
    const { agent } = await ask()
    await finishTheMontage()

    const whole = await agent.get('/api/events/mariage/highlights/reel.mp4').buffer(true)
    expect(whole.status).toBe(200)
    expect(whole.headers['content-type']).toBe('video/mp4')
    expect(whole.headers['content-length']).toBe('10')
    expect(whole.headers['accept-ranges']).toBe('bytes')
    expect(whole.headers['cache-control']).toBe('private, no-store')
    expect(whole.headers['x-content-type-options']).toBe('nosniff')
    expect(whole.headers['content-disposition']).toBe('inline; filename="mariage-souvenir.mp4"')

    const part = await agent
      .get('/api/events/mariage/highlights/reel.mp4')
      .set('Range', 'bytes=2-5')
      .buffer(true)
    expect(part.status).toBe(206)
    expect(part.headers['content-range']).toBe('bytes 2-5/10')
    expect(part.headers['content-length']).toBe('4')

    const outside = await agent
      .get('/api/events/mariage/highlights/reel.mp4')
      .set('Range', 'bytes=50-60')
    expect(outside.status).toBe(416)
    expect(outside.headers['content-range']).toBe('bytes */10')
    expect(outside.headers['accept-ranges']).toBe('bytes')
    expect(outside.headers['content-type']).toContain('application/json')
    expect(outside.headers['content-disposition']).toBeUndefined()
    expect(outside.headers['cache-control']).toBe('no-store')
    expect(outside.headers['x-content-type-options']).toBe('nosniff')
  })

  it('reports a finished montage in the panel read, with its length and size', async () => {
    await seedThreeFavourites()
    const { agent } = await ask()
    await finishTheMontage()

    const read = await agent.get('/api/events/mariage/highlights')

    expect(read.body.reel).toEqual({
      status: 'done',
      photoCount: 3,
      durationMs: 12_000,
      byteSize: 10,
      updatedAt: expect.any(String),
    })
  })

  it('retires the montage and answers 404 when a photograph left without anybody saying so (the net)', async () => {
    await seedThreeFavourites()
    const { agent } = await ask()
    await finishTheMontage()
    // Straight to the repository: no use case, so no hook. The next request is the net.
    await subject.photos.updateStatuses(asEventId(WEDDING), [asPhotoId(THIRD)], 'hidden', {
      kind: 'automatic',
      at: AT,
    })

    const served = await agent.get('/api/events/mariage/highlights/reel.mp4')

    expect(served.status).toBe(404)
    expect(served.body.error.code).toBe('reel.notReady')
    const read = await agent.get('/api/events/mariage/highlights')
    expect(read.body.reel.status).toBe('stale')
    expect(read.body.reel.byteSize).toBeUndefined()
  })

  it('answers reel.transcoderUnavailable before writing anything on a box with no encoder', async () => {
    await seedThreeFavourites()
    const noEncoder = makeRequestReel({
      events: subject.events,
      clients: new FakeClientRepository(),
      photos: subject.photos,
      reels: subject.reels,
      renderer: new FakeReelRenderer({ available: false }),
      media: subject.media,
      bus: subject.bus,
      clock: subject.clock,
      logger: new CapturingLogger(),
      policy: {
        enabled: true,
        maxPhotos: 5,
        secondsPerPhoto: 4,
        maxOutputBytes: 1_000,
        maxQueued: 2,
      },
    })

    const result = await noEncoder({ eventId: asEventId(WEDDING) })

    expect(!result.ok && result.error.code).toBe('reel.transcoderUnavailable')
    expect(await subject.reels.findByEvent(asEventId(WEDDING))).toBeNull()
  })

  it('refuses to make a montage of an archived event, but still plays the finished one', async () => {
    await seedThreeFavourites()
    const { agent } = await ask()
    await finishTheMontage()
    subject.events.seed(
      anEvent({ id: WEDDING, slug: 'mariage', ownerId: OWNER, status: 'archived' }),
    )

    expect((await agent.post('/api/events/mariage/highlights/reel')).status).toBe(409)
    expect((await agent.get('/api/events/mariage/highlights/reel.mp4')).status).toBe(200)
  })
})
