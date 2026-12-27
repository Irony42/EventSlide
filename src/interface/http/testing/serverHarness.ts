import session from 'express-session'
import type { Store } from 'express-session'
import type { Express } from 'express'
import type { DiskSpaceStatus } from '../../../domain/shared/diskSpaceGuard'
import { buildServer } from '../server'
import type { AboutFacts } from '../presenters/aboutPresenter'
import type { FakeClock } from '../../../application/testing/fakeClock'
import type { FakeSecondFactorRepository } from '../../../application/testing/fakeSecondFactorRepository'
import type { FakeUserRepository } from '../../../application/testing/fakeUserRepository'
import { buildTestWorld, type TestWorld } from './middlewareHarness'
import type { HttpConfig, HttpDeps } from '../types'
import { createStreamHub, type StreamHub } from '../routes/streamRoutes'
import type { HttpUseCases } from '../useCases'
import type { HttpMetrics } from '../../../application/ports/httpMetrics'
import type { Logger } from '../../../application/ports/logger'

/**
 * The real `buildServer()`, driven with fakes.
 *
 * This exists because every other HTTP test builds its own `express()` app through
 * `middlewareHarness`, which means nothing exercised the one thing `server.ts` decides:
 * **middleware order**. Order is where HTTP security lives — CSRF in front of the
 * routers, health outside the CSRF gate, the API 404 before the SPA fallback, the error
 * handler last — and none of it is visible from a test that assembles its own app.
 *
 * `buildServer` never calls `listen()`, so this needs no open port.
 */

/**
 * A use case that a wiring test must not reach.
 *
 * Deliberately loud rather than permissive: the alternative is a bag of stubs that
 * answer `undefined`, under which a route quietly reading the wrong use case would pass.
 * A test that needs one passes it through `usecases`.
 */
const notWired = (name: string) => async (): Promise<never> => {
  throw new Error(
    `${name} was called by a server-wiring test. Those tests exercise middleware order; pass an implementation through the harness if the route under test needs one.`,
  )
}

/**
 * Every member of {@link HttpUseCases}, each throwing.
 *
 * Written out rather than generated, so adding a use case to the interface fails to
 * compile here and the author has to decide what a wiring test should see.
 */
export const notWiredUseCases = (): HttpUseCases => ({
  authenticateUser: notWired('authenticateUser'),
  requestAlbumBook: notWired('requestAlbumBook'),
  getAlbumBook: notWired('getAlbumBook'),
  previewAlbumBook: notWired('previewAlbumBook'),
  getBookDraft: notWired('getBookDraft'),
  createBookDraft: notWired('createBookDraft'),
  editBookDraft: notWired('editBookDraft'),
  recomposeBookDraft: notWired('recomposeBookDraft'),
  deleteBookDraft: notWired('deleteBookDraft'),
  previewBookDraft: notWired('previewBookDraft'),
  downloadAlbumBook: notWired('downloadAlbumBook'),
  deleteAlbumBook: notWired('deleteAlbumBook'),
  requestAlbumExport: notWired('requestAlbumExport'),
  getAlbumExport: notWired('getAlbumExport'),
  downloadAlbumExport: notWired('downloadAlbumExport'),
  changePassword: notWired('changePassword'),
  deleteOwnAccount: notWired('deleteOwnAccount'),
  revokeOtherSessions: notWired('revokeOtherSessions'),
  markTourSeen: notWired('markTourSeen'),
  requestPasswordReset: notWired('requestPasswordReset'),
  resetPassword: notWired('resetPassword'),
  verifySecondFactor: notWired('verifySecondFactor'),
  enrollTotp: notWired('enrollTotp'),
  confirmTotpEnrollment: notWired('confirmTotpEnrollment'),
  stepUp: notWired('stepUp'),
  regenerateRecoveryCodes: notWired('regenerateRecoveryCodes'),
  disableSecondFactor: notWired('disableSecondFactor'),
  registerModerator: notWired('registerModerator'),
  previewInvitation: notWired('previewInvitation'),
  acceptInvitation: notWired('acceptInvitation'),

  approveInvitation: notWired('approveInvitation'),
  approvePasswordReset: notWired('approvePasswordReset'),
  getClientLimits: notWired('getClientLimits'),
  listClientAudit: notWired('listClientAudit'),
  listPendingInvitations: notWired('listPendingInvitations'),

  listSiteClients: notWired('listSiteClients'),
  listSiteClientEvents: notWired('listSiteClientEvents'),
  getSiteClientStats: notWired('getSiteClientStats'),
  listSiteAccounts: notWired('listSiteAccounts'),
  getActivationFunnel: notWired('getActivationFunnel'),
  getSiteStats: notWired('getSiteStats'),
  recordEngagement: notWired('recordEngagement'),
  getDiagnostic: notWired('getDiagnostic'),
  getServerStatus: notWired('getServerStatus'),
  listSiteAudit: notWired('listSiteAudit'),
  provisionClientOwner: notWired('provisionClientOwner'),
  listSignupsForOperator: notWired('listSignupsForOperator'),
  getSignupOrigins: notWired('getSignupOrigins'),
  getSiteSignupPages: notWired('getSiteSignupPages'),
  approveSignup: notWired('approveSignup'),
  refuseSignup: notWired('refuseSignup'),
  sendHostAnnouncement: notWired('sendHostAnnouncement'),
  listHostAnnouncements: notWired('listHostAnnouncements'),
  getMyFeedback: notWired('getMyFeedback'),
  submitFeedback: notWired('submitFeedback'),
  decideFeedbackAsk: notWired('decideFeedbackAsk'),
  withdrawFeedbackPublication: notWired('withdrawFeedbackPublication'),
  deleteMyFeedback: notWired('deleteMyFeedback'),
  listSiteFeedback: notWired('listSiteFeedback'),
  setSiteFeedbackStatus: notWired('setSiteFeedbackStatus'),
  deleteSiteFeedback: notWired('deleteSiteFeedback'),
  renameClient: notWired('renameClient'),
  setClientCeilings: notWired('setClientCeilings'),
  suspendClient: notWired('suspendClient'),
  resumeClient: notWired('resumeClient'),
  setPhotoTakedown: notWired('setPhotoTakedown'),
  setGuestbookTakedown: notWired('setGuestbookTakedown'),
  getSiteGuestbookState: notWired('getSiteGuestbookState'),
  lookupSiteEvents: notWired('lookupSiteEvents'),
  getSiteEventState: notWired('getSiteEventState'),
  getSitePhotoState: notWired('getSitePhotoState'),
  setEventTakedown: notWired('setEventTakedown'),
  setEventPurgeHold: notWired('setEventPurgeHold'),
  offboardClient: notWired('offboardClient'),
  eraseClient: notWired('eraseClient'),
  disableAccount: notWired('disableAccount'),
  enableAccount: notWired('enableAccount'),
  deleteAccount: notWired('deleteAccount'),
  inviteToClientAsOperator: notWired('inviteToClientAsOperator'),
  issuePasswordResetForAccount: notWired('issuePasswordResetForAccount'),

  createEvent: notWired('createEvent'),
  duplicateEvent: notWired('duplicateEvent'),
  getEventBySlug: notWired('getEventBySlug'),
  getEventView: notWired('getEventView'),
  listEventsForHost: notWired('listEventsForHost'),
  resolveJoinCode: notWired('resolveJoinCode'),
  updateEventSettings: notWired('updateEventSettings'),
  rotateJoinCode: notWired('rotateJoinCode'),
  changeEventStatus: notWired('changeEventStatus'),
  scheduleEvent: notWired('scheduleEvent'),
  setEventDate: notWired('setEventDate'),
  getEventDateNotice: notWired('getEventDateNotice'),
  purgeEvent: notWired('purgeEvent'),
  renameEvent: notWired('renameEvent'),
  setVenuePhoto: notWired('setVenuePhoto'),
  removeVenuePhoto: notWired('removeVenuePhoto'),
  getVenuePhotoMedia: notWired('getVenuePhotoMedia'),
  setEventLogo: notWired('setEventLogo'),
  removeEventLogo: notWired('removeEventLogo'),
  getEventLogoMedia: notWired('getEventLogoMedia'),
  listModerators: notWired('listModerators'),
  removeMember: notWired('removeMember'),
  changeMemberRole: notWired('changeMemberRole'),
  listModeratorInvitations: notWired('listModeratorInvitations'),
  revokeModeratorInvitation: notWired('revokeModeratorInvitation'),

  joinEvent: notWired('joinEvent'),
  renameGuest: notWired('renameGuest'),
  eraseGuestContribution: notWired('eraseGuestContribution'),
  revokeGuest: notWired('revokeGuest'),
  listGuests: notWired('listGuests'),
  getPrivacyNotice: notWired('getPrivacyNotice'),
  acknowledgePrivacyNotice: notWired('acknowledgePrivacyNotice'),

  uploadPhotos: notWired('uploadPhotos'),
  listEventPhotos: notWired('listEventPhotos'),
  listGuestPhotos: notWired('listGuestPhotos'),
  deletePhoto: notWired('deletePhoto'),
  setPhotoCaption: notWired('setPhotoCaption'),
  getPhotoMedia: notWired('getPhotoMedia'),
  saveGuestPhoto: notWired('saveGuestPhoto'),
  identifyMediaViewer: notWired('identifyMediaViewer'),

  uploadClip: notWired('uploadClip'),
  getClipJob: notWired('getClipJob'),
  exportAlbum: notWired('exportAlbum'),
  setPhotoHighlight: notWired('setPhotoHighlight'),
  preselectHighlights: notWired('preselectHighlights'),
  getHighlights: notWired('getHighlights'),
  exportHighlights: notWired('exportHighlights'),
  requestReel: notWired('requestReel'),
  getReelMedia: notWired('getReelMedia'),

  getModerationQueue: notWired('getModerationQueue'),
  moderatePhoto: notWired('moderatePhoto'),
  moderatePhotosBulk: notWired('moderatePhotosBulk'),

  getWallPlaylist: notWired('getWallPlaylist'),

  listMissions: notWired('listMissions'),
  createMission: notWired('createMission'),
  updateMission: notWired('updateMission'),
  deleteMission: notWired('deleteMission'),
  revealEvent: notWired('revealEvent'),
  startChallenge: notWired('startChallenge'),
  stopChallenge: notWired('stopChallenge'),
  getChallenge: notWired('getChallenge'),
  viewGuestInvite: notWired('viewGuestInvite'),
  getGuestInviteLogoMedia: notWired('getGuestInviteLogoMedia'),
  getGuestInvite: notWired('getGuestInvite'),
  saveGuestInvite: notWired('saveGuestInvite'),
  getEventMenu: notWired('getEventMenu'),
  saveEventMenu: notWired('saveEventMenu'),
  enableGuestInvite: notWired('enableGuestInvite'),
  disableGuestInvite: notWired('disableGuestInvite'),
  cancelGuestInvite: notWired('cancelGuestInvite'),
  restoreGuestInvite: notWired('restoreGuestInvite'),
  previewGuestInviteCancellation: notWired('previewGuestInviteCancellation'),
  rotateGuestInviteToken: notWired('rotateGuestInviteToken'),
  submitRsvp: notWired('submitRsvp'),
  viewOwnMail: notWired('viewOwnMail'),
  stopGuestMails: notWired('stopGuestMails'),
  requestRecoverLink: notWired('requestRecoverLink'),
  confirmRecover: notWired('confirmRecover'),
  getOwnRsvp: notWired('getOwnRsvp'),
  updateOwnRsvp: notWired('updateOwnRsvp'),
  deleteOwnRsvp: notWired('deleteOwnRsvp'),
  postAbsentNote: notWired('postAbsentNote'),
  getRsvpForm: notWired('getRsvpForm'),
  saveRsvpForm: notWired('saveRsvpForm'),
  closeRsvps: notWired('closeRsvps'),
  reopenRsvps: notWired('reopenRsvps'),
  listRsvps: notWired('listRsvps'),
  hostAddRsvp: notWired('hostAddRsvp'),
  hostUpdateRsvp: notWired('hostUpdateRsvp'),
  hostDeleteRsvp: notWired('hostDeleteRsvp'),
  exportRsvps: notWired('exportRsvps'),
  getPushKey: notWired('getPushKey'),
  subscribePush: notWired('subscribePush'),
  unsubscribePush: notWired('unsubscribePush'),
  unsubscribePushEverywhere: notWired('unsubscribePushEverywhere'),
  getMailPreferences: notWired('getMailPreferences'),
  setRsvpDigest: notWired('setRsvpDigest'),
  setMailPreferences: notWired('setMailPreferences'),
  markRsvpsSeen: notWired('markRsvpsSeen'),
  listHouseholds: notWired('listHouseholds'),
  saveHousehold: notWired('saveHousehold'),
  importHouseholds: notWired('importHouseholds'),
  deleteHousehold: notWired('deleteHousehold'),
  rotateHouseholdToken: notWired('rotateHouseholdToken'),
  markHouseholdReminded: notWired('markHouseholdReminded'),
  attachRsvpToHousehold: notWired('attachRsvpToHousehold'),
  viewHousehold: notWired('viewHousehold'),
  viewInviteAddress: notWired('viewInviteAddress'),
  // Read by every owner's event answer, so it answers instead of throwing: the badge is zero.
  countUnseenRsvps: async () => 0,
  listAnnouncements: notWired('listAnnouncements'),
  createAnnouncement: notWired('createAnnouncement'),
  updateAnnouncement: notWired('updateAnnouncement'),
  launchAnnouncement: notWired('launchAnnouncement'),
  endAnnouncement: notWired('endAnnouncement'),
  getWallRemote: notWired('getWallRemote'),
  pauseWall: notWired('pauseWall'),
  resumeWall: notWired('resumeWall'),
  featurePhoto: notWired('featurePhoto'),
  unfeaturePhoto: notWired('unfeaturePhoto'),
  launchHostMoment: notWired('launchHostMoment'),
  endHostMoment: notWired('endHostMoment'),
  hideQr: notWired('hideQr'),
  showQr: notWired('showQr'),
  deleteAnnouncement: notWired('deleteAnnouncement'),
  listChannelBindings: notWired('listChannelBindings'),
  unbindConversation: notWired('unbindConversation'),
  getGuestChecklist: notWired('getGuestChecklist'),
  getPreparation: notWired('getPreparation'),
  acknowledgePreparation: notWired('acknowledgePreparation'),
  retractPreparation: notWired('retractPreparation'),
  setPreparationDismissed: notWired('setPreparationDismissed'),
  markWallSeen: notWired('markWallSeen'),
  startTestSession: notWired('startTestSession'),
  endTestSession: notWired('endTestSession'),
  createGuestbookEntry: notWired('createGuestbookEntry'),
  listMyGuestbookEntries: notWired('listMyGuestbookEntries'),
  deleteGuestbookEntry: notWired('deleteGuestbookEntry'),
  listGuestbookQueue: notWired('listGuestbookQueue'),
  moderateGuestbookEntry: notWired('moderateGuestbookEntry'),
  stageGuestbookVoice: notWired('stageGuestbookVoice'),
  getGuestbookVoiceMedia: notWired('getGuestbookVoiceMedia'),
  openGuestbookVoice: notWired('openGuestbookVoice'),
  keepPendingGuestbookVoices: notWired('keepPendingGuestbookVoices'),

  createShareLink: notWired('createShareLink'),
  getShareLink: notWired('getShareLink'),
  getGuestAlbumMails: notWired('getGuestAlbumMails'),
  revokeShareLink: notWired('revokeShareLink'),
  openGallery: notWired('openGallery'),
  unlockGallery: notWired('unlockGallery'),
  listGalleryPhotos: notWired('listGalleryPhotos'),
  getGalleryMedia: notWired('getGalleryMedia'),
  checkGalleryArchive: notWired('checkGalleryArchive'),
  downloadGalleryArchive: notWired('downloadGalleryArchive'),

  reactToPhoto: notWired('reactToPhoto'),
  withdrawReaction: notWired('withdrawReaction'),
  getPhotoReactions: notWired('getPhotoReactions'),
  getTopPhotos: notWired('getTopPhotos'),
  requestSignup: notWired('requestSignup'),
  previewSignupConfirmation: notWired('previewSignupConfirmation'),
  confirmSignup: notWired('confirmSignup'),
  getEventStats: notWired('getEventStats'),
})

export interface ServerHarness extends TestWorld {
  readonly app: Express
  /** What `/api/health` and `/api/ready` answer from. Mutable, so a test can break one. */
  readonly health: MutableHealthChecks
}

/**
 * The probe results as a test controls them.
 *
 * `now` reads the injected `FakeClock`, so `uptimeSeconds` is a function of
 * `clock.advance(...)` and never of the machine's clock.
 */
export interface MutableHealthChecks {
  version: string
  startedAt: Date
  now: () => Date
  databaseReady: () => Promise<boolean>
  mediaWritable: () => Promise<boolean>
  videoTranscoding: () => 'ok' | 'unavailable'
  isShuttingDown: () => boolean
  diskSpace: () => Promise<DiskSpaceStatus>
}

export interface ServerHarnessOptions {
  readonly config?: Partial<HttpConfig>
  /** What `GET /api/about` answers from. A fixed, recognisable build by default. */
  readonly about?: Partial<AboutFacts>
  readonly usecases?: Partial<HttpUseCases>
  /** Whether the box can mail. Defaults to no relay, like a box that never set SMTP_URL. */
  readonly mailer?: HttpDeps['mailer']
  /** Where a built web app lives. Omitted means "API only", as in most tests. */
  readonly clientDir?: string
  /** The operator's server monitor counters (spec 44), to see what the real server feeds them. */
  readonly httpMetrics?: HttpMetrics
  /**
   * The session store `buildServer` is handed. Defaults to a real `MemoryStore`.
   *
   * Passing one that fails is how a test asserts what the probe ordering is *for*: a
   * liveness answer that still arrives when the store is unusable.
   */
  readonly sessionStore?: Store
  /**
   * The app logger `buildServer` is handed. Defaults to the silent logger, like every
   * other HTTP test. `logCanary.test.ts` passes a real one: it is the one test asking
   * what a real logger actually writes.
   */
  readonly logger?: Logger
  /**
   * The accounts and authenticators of the world, when a test builds use cases over its own: the
   * session middleware reads the credentials epoch from the same repository the use cases write.
   */
  readonly users?: FakeUserRepository
  readonly secondFactors?: FakeSecondFactorRepository
  /** The clock the use cases were built with, so the server and they agree on now. */
  readonly clock?: FakeClock
  /**
   * Ports to put in place of the world's fakes, for a suite whose subject needs the server to read
   * what its use cases write through **real** adapters (`siteHarness.ts`: SQLite, so that the
   * operator's listings see the client a route just created). Everything the harness would have
   * built stays as it was for a key that is not given.
   */
  readonly deps?: Partial<HttpDeps>
  /** The streams of this server, when a test drains or compares them. Its own hub otherwise, so two harnesses never share one. */
  readonly streamHub?: StreamHub
}

/**
 * A session store whose every operation fails, as a corrupt or locked SQLite file does.
 *
 * `express-session` reads the store only when the request carries a session cookie, so a
 * test using this has to send one for the failure to be reachable at all.
 */
export const anUnusableSessionStore = (): Store => {
  const store = new session.MemoryStore()
  const fail = (...args: unknown[]): void => {
    const callback = args.at(-1)
    if (typeof callback === 'function') callback(new Error('SQLITE_CORRUPT: session store'))
  }
  return Object.assign(store, { get: fail, set: fail, touch: fail, destroy: fail })
}

export const buildServerHarness = ({
  config = {},
  about = {},
  usecases = {},
  mailer,
  clientDir,
  httpMetrics,
  sessionStore = new session.MemoryStore(),
  logger,
  users,
  secondFactors,
  clock,
  deps: depOverrides = {},
  streamHub = createStreamHub(),
}: ServerHarnessOptions = {}): ServerHarness => {
  const world = buildTestWorld(config, {
    ...(logger === undefined ? {} : { logger }),
    ...(users === undefined ? {} : { users }),
    ...(secondFactors === undefined ? {} : { secondFactors }),
    ...(clock === undefined ? {} : { clock }),
    ...(mailer === undefined ? {} : { mailer }),
  })
  const deps: HttpDeps = { ...world.deps, ...depOverrides }

  const health: MutableHealthChecks = {
    version: '2.0.0-test',
    startedAt: world.clock.now(),
    now: () => world.clock.now(),
    databaseReady: async () => true,
    mediaWritable: async () => true,
    videoTranscoding: () => 'ok',
    // A test flips this directly to drive `/api/ready`, exactly as `main/index.ts`
    // flips the real one from inside its SIGTERM handler.
    isShuttingDown: () => false,
    diskSpace: async () => ({ sufficient: true, freeBytes: 10_000_000_000 }),
  }

  const app = buildServer({
    deps,
    streamHub,
    usecases: { ...notWiredUseCases(), ...usecases },
    // A real `Store` implementation rather than a fake: session handling is part of
    // what the wiring under test arranges, and MemoryStore's production faults
    // (a leak, and every session lost on restart) cost nothing inside one test.
    sessionStore,
    health,
    about: {
      version: '2.0.0-test',
      sourceUrl: 'https://source.test/eventslide/tree/v2.0.0-test',
      // No operator and no links, as on a box that set none.
      operator: null,
      links: {
        donate: null,
        budget: null,
        terms: null,
        privacy: null,
        legalNotice: null,
        support: null,
        report: null,
      },
      ...about,
    },
    presenter: {
      publicUrl: deps.config.publicUrl,
      uploadLimits: deps.config.uploads,
      clipLimits: {
        maxBytes: deps.config.clips.maxBytes,
        maxSeconds: deps.config.clips.maxSeconds,
        supported: deps.config.clips.supported,
      },
    },
    ...(clientDir === undefined ? {} : { clientDir }),
    ...(httpMetrics === undefined ? {} : { httpMetrics }),
  })

  return { ...world, app, health, deps }
}
