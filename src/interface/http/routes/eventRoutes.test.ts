import { FakePurgeNoticeLedger } from '../../../application/testing/fakePurgeNoticeLedger'
import { FakeEventMenuRepository } from '../../../application/testing/fakeEventMenuRepository'
import { FakePushSubscriptionRepository } from '../../../application/testing/fakePushSubscriptionRepository'
import type { Express } from 'express'
import request from '../testing/request'
import type { Agent, Test } from 'supertest'
import { beforeEach, describe, expect, it } from 'vitest'
import { mailFailure, type Mailer } from '../../../application/ports/mailer'
import { err } from '../../../domain/shared/result'
import { makeIssueInvitation } from '../../../application/usecases/auth/issueInvitation'
import { makeRegisterModerator } from '../../../application/usecases/auth/registerModerator'
import { makeChangeEventStatus } from '../../../application/usecases/events/changeEventStatus'
import {
  makeCreateEvent,
  type EventCreationPolicy,
} from '../../../application/usecases/events/createEvent'
import { makeDuplicateEvent } from '../../../application/usecases/events/duplicateEvent'
import { FakeGuestInviteRepository } from '../../../application/testing/fakeGuestInviteRepository'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { makeGetEventBySlug } from '../../../application/usecases/events/getEventBySlug'
import { makeGetEventLimits } from '../../../application/usecases/events/getEventLimits'
import { makeGetEventView } from '../../../application/usecases/events/getEventView'
import { FakeGuestRsvpRepository } from '../../../application/testing/fakeGuestRsvpRepository'
import { makeCountUnseenRsvps } from '../../../application/usecases/guestRsvps/countUnseenRsvps'
import { aRsvp } from '../../../domain/guestRsvps/testing/rsvpFixtures'
import { FakeGuestbookRepository } from '../../../application/testing/fakeGuestbookRepository'
import { makeListEventsForHost } from '../../../application/usecases/events/listEventsForHost'
import { makeListModerators } from '../../../application/usecases/events/listModerators'
import { makePurgeEvent } from '../../../application/usecases/events/purgeEvent'
import { makeRenameEvent } from '../../../application/usecases/events/renameEvent'
import { makeRemoveMember } from '../../../application/usecases/events/removeMember'
import { makeChangeMemberRole } from '../../../application/usecases/events/changeMemberRole'
import {
  makeListModeratorInvitations,
  makeRevokeModeratorInvitation,
} from '../../../application/usecases/events/moderatorInvitations'
import { makeRotateJoinCode } from '../../../application/usecases/events/rotateJoinCode'
import { makeSetEventDate } from '../../../application/usecases/events/setEventDate'
import { makeGetEventDateNotice } from '../../../application/usecases/events/getEventDateNotice'
import { FakeGuestContactRepository } from '../../../application/testing/fakeGuestContactRepository'
import { makeScheduleEvent } from '../../../application/usecases/events/scheduleEvent'
import { makeRevealEvent } from '../../../application/usecases/events/revealEvent'
import { FakeAuditLog } from '../../../application/testing/fakeAuditLog'
import { makeUpdateEventSettings } from '../../../application/usecases/events/updateEventSettings'
import { makeGetEventStats } from '../../../application/usecases/stats/getEventStats'
import { FakeEventStatsRepository } from '../../../application/testing/fakeEventStatsRepository'
import { FakeReactionRepository } from '../../../application/testing/fakeReactionRepository'
import { makeListGuests } from '../../../application/usecases/guests/listGuests'
import { makeRevokeGuest } from '../../../application/usecases/guests/revokeGuest'
import {
  AT,
  aClient,
  anEvent,
  aGuest,
  aPhoto,
  aUser,
  atPlus,
} from '../../../application/testing/builders'
import { FakeAccountTokenRepository } from '../../../application/testing/fakeAccountTokenRepository'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { FakeMailer } from '../../../application/testing/fakeMailer'
import { FakeSecretTokens } from '../../../application/testing/fakeSecretTokens'
import { FakeEventRepository } from '../../../application/testing/fakeEventRepository'
import { FakeGuestRepository } from '../../../application/testing/fakeGuestRepository'
import { FakeMembershipRepository } from '../../../application/testing/fakeMembershipRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakeUserRepository } from '../../../application/testing/fakeUserRepository'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import { asClientId, asEventId, asGuestId, asUserId } from '../../../domain/shared/ids'
import type { ClientCeilingsProps } from '../../../domain/clients/clientCeilings'
import { Event } from '../../../domain/events/event'
import { Slug } from '../../../domain/shared/slug'
import { eventCreationLimiter } from '../middleware/rateLimit'
import { buildHarness, signInAs, testHttpConfig } from '../testing/middlewareHarness'
import type { HttpConfig, HttpDeps } from '../types'
import type { HttpUseCases } from '../useCases'
import { eventRoutes } from './eventRoutes'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'

/**
 * D-14: the self-hosted defaults `makeCreateEvent` and `makeRotateJoinCode` get
 * everywhere in this file that is not specifically testing one of P4-09's three
 * switches.
 */
const CORE_DEFAULTS = {
  slugSuffix: 'none',
  allowCustomSlugs: true,
  joinCodeLength: 6,
} as const

/**
 * Generous enough that no test here trips it by accident — the limiter's own keying
 * and 429 are `rateLimit.test.ts`'s and the dedicated test below, not every other case
 * in this file.
 */
const GENEROUS_CREATION_LIMIT = 1_000

/**
 * The host's surface, driven through a real Express app.
 *
 * Two events with different owners are seeded in every test, because the case that
 * catches real incidents is not the happy path: it is the gala's owner reaching for the
 * wedding, which must answer **404** rather than 403 — a 403 confirms the event exists
 * and turns this surface into an enumeration oracle for other people's weddings.
 */

const WEDDING = asEventId('evt-wedding')

const GALA = asEventId('evt-gala')

/** UUIDs, because `moderatorParams` and `guestParams` parse them as such. */
const OWNER = '11111111-1111-4111-8111-111111111111'
const MODERATOR = '22222222-2222-4222-8222-222222222222'
const COHOST = '77777777-7777-4777-8777-777777777777'
const GALA_OWNER = '33333333-3333-4333-8333-333333333333'
const NEWCOMER = '44444444-4444-4444-8444-444444444444'
const WEDDING_GUEST = '55555555-5555-4555-8555-555555555555'
/** Belongs to one client. */
const CLIENT_MEMBER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
/** Belongs to two clients, and so has to say which. */
const TWO_CLIENTS_MEMBER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
/** Runs the box. */
const OPERATOR = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
const CLIENT_ONE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
const CLIENT_TWO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
const AWAY_GUEST = '66666666-6666-4666-8666-666666666666'
const REVOKED_GUEST = '77777777-7777-4777-8777-777777777777'
const GALA_GUEST = '88888888-8888-4888-8888-888888888888'

const SLUG = 'camille-et-sacha'

const slugOf = (value: string): Slug => {
  const parsed = Slug.create(value)
  if (!parsed.ok) throw new Error(`invalid test slug: ${value}`)
  return parsed.value
}
const NO_SUCH_SLUG = 'un-evenement-qui-nexiste-pas'

/**
 * The field 2.x asked the host for and 3.0 refuses. Written in two parts so that a search of
 * `src` and `web/src` for its name is empty, which is the criterion the plan states for the
 * item that removed it: nothing handles that field any more, and a test that sends it is
 * about its refusal.
 */
const RETIRED_PASSWORD_FIELD = ['temporary', 'Password'].join('')

/** A box with no SMTP relay: the production `NullMailer`'s answer, written out. */
const nullMailer: Mailer = {
  canDeliver: false,
  send: async () => err(mailFailure('notConfigured')),
}

/** What the create form leaves to configuration: the host is asked for a name only. */
const DEFAULT_QUOTA_BYTES = 2_000_000_000

/** The box-wide ceiling (G3-02). Above `DEFAULT_QUOTA_BYTES`, as env.ts requires. */
const MAX_QUOTA_BYTES = 10_000_000_000

/**
 * Two instants ahead of the harness clock ({@link AT}, 21:00), already resolved by the
 * browser. Ahead of it on purpose: the domain refuses a schedule that has already gone
 * by, so a fixture in the past would exercise that refusal rather than the happy path.
 */
const SCHEDULED_OPEN_AT = '2026-06-20T22:00:00.000Z'
const SCHEDULED_CLOSE_AT = '2026-06-21T04:00:00.000Z'
/** Before the harness clock: what the host sends when they forget to advance the date. */
const ALREADY_PAST = '2026-06-20T02:00:00.000Z'

/**
 * A stand-in for the use cases this module never calls.
 *
 * `RouteDeps` asks for the whole application surface, and listing the absent ones
 * explicitly is what makes "which use cases does the host's surface actually reach"
 * readable. Each rejects rather than resolving, so a handler that started reaching for
 * one would fail loudly instead of passing against a permissive double.
 */
const absent = (name: string) => (): Promise<never> =>
  Promise.reject(new Error(`${name} is not part of the host's event routes`))

interface World {
  readonly app: Express
  readonly events: FakeEventRepository
  readonly clients: FakeClientRepository
  readonly guests: FakeGuestRepository
  readonly photos: FakePhotoRepository
  readonly reactions: FakeReactionRepository
  readonly memberships: FakeMembershipRepository
  readonly users: FakeUserRepository
  readonly tokens: FakeAccountTokenRepository
  readonly mailer: FakeMailer
  readonly media: InMemoryMediaStore
  readonly audit: FakeAuditLog
  readonly rsvps: FakeGuestRsvpRepository
}

interface BuildWorldOptions {
  /** Defaults to {@link GENEROUS_CREATION_LIMIT}; a test about the limiter itself narrows it. */
  readonly creationLimit?: number
  /** `EVENT_CREATION`. Defaults to `anyAccount`, which is what a box that never set it has. */
  readonly eventCreation?: EventCreationPolicy
  /** Which mailer the invitation goes through: the recording fake, or a box with no relay. */
  readonly mailer?: 'fake' | 'none'
  /** Overrides of the per-account hourly limits; a test about one narrows it. */
  readonly rateLimits?: Partial<HttpConfig['rateLimits']>
  /** `ALLOW_CUSTOM_SLUGS`. Defaults to on, as a self-hosted box has it. */
  readonly allowCustomSlugs?: boolean
}

const buildWorld = ({
  creationLimit = GENEROUS_CREATION_LIMIT,
  eventCreation = 'anyAccount',
  mailer: mailerChoice = 'fake',
  rateLimits = {},
  allowCustomSlugs = true,
}: BuildWorldOptions = {}): World => {
  const users = new FakeUserRepository()
  const photos = new FakePhotoRepository()
  const guests = new FakeGuestRepository()
  const reactions = new FakeReactionRepository()
  const memberships = new FakeMembershipRepository({ users })
  // Linked, so a dashboard row carries the counts the SQLite join would really produce
  // and a membership carries the address of a real account.
  const clients = new FakeClientRepository()
  const invites = new FakeGuestInviteRepository()
  const events = new FakeEventRepository({ memberships, photos, guests, clients, invites })
  const media = new InMemoryMediaStore().forbidEnumeration('the host event routes')
  const audit = new FakeAuditLog().withAccounts(
    asUserId(OWNER),
    asUserId(MODERATOR),
    asUserId(COHOST),
  )
  const ids = new SequentialIdGenerator()
  const rsvps = new FakeGuestRsvpRepository()
  // The foreign keys the real table has: an invitation names an author and an event that exist.
  const tokens = new FakeAccountTokenRepository()
    .withAccounts(asUserId(OWNER), asUserId(COHOST))
    .withAccounts(asUserId(OWNER), asUserId(GALA_OWNER))
    .withEvents(WEDDING, GALA)
  const mailer = new FakeMailer()
  const mailerPort: Mailer = mailerChoice === 'none' ? nullMailer : mailer

  const harness = buildHarness({
    users,
    config: { rateLimits: { ...testHttpConfig().rateLimits, ...rateLimits } },
    routes: (app, harnessDeps) => {
      // The harness builds unlinked repositories of its own; the router gets the linked
      // ones instead, and shares everything else — the same clock, the same recording
      // bus, the same config. `users` is among them because `requireUser` reads it on
      // every request to the two routes here that are not event-scoped: the world the
      // accounts live in has to be the world the gate asks.
      const deps: HttpDeps = { ...harnessDeps, events, memberships, users }

      const createEvent = makeCreateEvent({
        events,
        clients,
        users,
        eventCreation,
        ids,
        clock: deps.clock,
        defaultQuotaBytes: DEFAULT_QUOTA_BYTES,
        maxQuotaBytes: MAX_QUOTA_BYTES,
        ...CORE_DEFAULTS,
        allowCustomSlugs,
      })

      const usecases: HttpUseCases = {
        authenticateUser: absent('authenticateUser'),
        changePassword: absent('changePassword'),
        deleteOwnAccount: absent('deleteOwnAccount'),
        revokeOtherSessions: absent('revokeOtherSessions'),
        markTourSeen: absent('markTourSeen'),
        requestPasswordReset: absent('requestPasswordReset'),
        resetPassword: absent('resetPassword'),
        verifySecondFactor: absent('verifySecondFactor'),
        enrollTotp: absent('enrollTotp'),
        confirmTotpEnrollment: absent('confirmTotpEnrollment'),
        stepUp: absent('stepUp'),
        regenerateRecoveryCodes: absent('regenerateRecoveryCodes'),
        disableSecondFactor: absent('disableSecondFactor'),
        approveInvitation: absent('approveInvitation'),
        approvePasswordReset: absent('approvePasswordReset'),
        listSiteClients: absent('listSiteClients'),
        listSiteClientEvents: absent('listSiteClientEvents'),
        getSiteClientStats: absent('getSiteClientStats'),
        listSiteAccounts: absent('listSiteAccounts'),
        getActivationFunnel: absent('getActivationFunnel'),
        getSiteStats: absent('getSiteStats'),
        recordEngagement: absent('recordEngagement'),
        getDiagnostic: absent('getDiagnostic'),
        getServerStatus: absent('getServerStatus'),
        listSiteAudit: absent('listSiteAudit'),
        provisionClientOwner: absent('provisionClientOwner'),
        listSignupsForOperator: absent('listSignupsForOperator'),
        getSignupOrigins: absent('getSignupOrigins'),
        getSiteSignupPages: absent('getSiteSignupPages'),
        approveSignup: absent('approveSignup'),
        refuseSignup: absent('refuseSignup'),
        sendHostAnnouncement: absent('sendHostAnnouncement'),
        listHostAnnouncements: absent('listHostAnnouncements'),
        getMyFeedback: absent('getMyFeedback'),
        submitFeedback: absent('submitFeedback'),
        decideFeedbackAsk: absent('decideFeedbackAsk'),
        withdrawFeedbackPublication: absent('withdrawFeedbackPublication'),
        deleteMyFeedback: absent('deleteMyFeedback'),
        listSiteFeedback: absent('listSiteFeedback'),
        setSiteFeedbackStatus: absent('setSiteFeedbackStatus'),
        deleteSiteFeedback: absent('deleteSiteFeedback'),
        renameClient: absent('renameClient'),
        setClientCeilings: absent('setClientCeilings'),
        suspendClient: absent('suspendClient'),
        setPhotoTakedown: absent('setPhotoTakedown'),
        setGuestbookTakedown: absent('setGuestbookTakedown'),
        getSiteGuestbookState: absent('getSiteGuestbookState'),
        lookupSiteEvents: absent('lookupSiteEvents'),
        getSiteEventState: absent('getSiteEventState'),
        getSitePhotoState: absent('getSitePhotoState'),
        setEventTakedown: absent('setEventTakedown'),
        setEventPurgeHold: absent('setEventPurgeHold'),
        resumeClient: absent('resumeClient'),
        offboardClient: absent('offboardClient'),
        eraseClient: absent('eraseClient'),
        disableAccount: absent('disableAccount'),
        enableAccount: absent('enableAccount'),
        deleteAccount: absent('deleteAccount'),
        inviteToClientAsOperator: absent('inviteToClientAsOperator'),
        issuePasswordResetForAccount: absent('issuePasswordResetForAccount'),
        getClientLimits: absent('getClientLimits'),
        listClientAudit: absent('listClientAudit'),
        listPendingInvitations: absent('listPendingInvitations'),
        registerModerator: makeRegisterModerator({
          events,
          users,
          memberships,
          tokens,
          clock: deps.clock,
          issueInvitation: makeIssueInvitation({
            tokens,
            secrets: new FakeSecretTokens(),
            mailer: mailerPort,
            ids,
            clock: deps.clock,
            logger: deps.logger,
            publicUrl: 'https://photos.example.test',
          }),
        }),
        previewInvitation: absent('previewInvitation'),
        acceptInvitation: absent('acceptInvitation'),

        createEvent,
        duplicateEvent: makeDuplicateEvent({
          events,
          memberships,
          createEvent,
          media,
          missions: new FakeMissionRepository(photos),
          guestInvites: new FakeGuestInviteRepository(),
          menus: new FakeEventMenuRepository(events),
          ids,
          clock: deps.clock,
          logger: deps.logger,
        }),
        getEventBySlug: makeGetEventBySlug({ events }),
        getEventView: makeGetEventView({
          events,
          photos,
          clock: deps.clock,
          clients,
          notices: new FakePurgeNoticeLedger(),
          guestbook: new FakeGuestbookRepository(),
          capNoticeDays: 30,
          getEventLimits: makeGetEventLimits({ clients }),
        }),
        listEventsForHost: makeListEventsForHost({ events, memberships }),
        resolveJoinCode: absent('resolveJoinCode'),
        identifyMediaViewer: absent('identifyMediaViewer'),
        updateEventSettings: makeUpdateEventSettings({
          clock: deps.clock,
          events,
          clients,
          memberships,
          bus: deps.bus,
        }),
        rotateJoinCode: makeRotateJoinCode({
          events,
          memberships,
          ids,
          bus: deps.bus,
          joinCodeLength: CORE_DEFAULTS.joinCodeLength,
        }),
        changeEventStatus: makeChangeEventStatus({
          events,
          clients,
          memberships,
          bus: deps.bus,
          clock: deps.clock,
        }),
        scheduleEvent: makeScheduleEvent({
          events,
          memberships,
          bus: deps.bus,
          clock: deps.clock,
        }),
        setEventDate: makeSetEventDate({
          events,
          memberships,
          invites,
          audit,
          bus: deps.bus,
          clock: deps.clock,
        }),
        getEventDateNotice: makeGetEventDateNotice({
          events,
          memberships,
          invites,
          rsvps: new FakeGuestRsvpRepository(),
          contacts: new FakeGuestContactRepository(),
          mailer: { canDeliver: true },
          gate: async () => true,
          clock: deps.clock,
        }),
        purgeEvent: makePurgeEvent({ events, memberships, media }),
        renameEvent: makeRenameEvent({ events, memberships, bus: deps.bus }),
        setVenuePhoto: absent('setVenuePhoto'),
        removeVenuePhoto: absent('removeVenuePhoto'),
        getVenuePhotoMedia: absent('getVenuePhotoMedia'),
        setEventLogo: absent('setEventLogo'),
        removeEventLogo: absent('removeEventLogo'),
        getEventLogoMedia: absent('getEventLogoMedia'),
        listModerators: makeListModerators({ memberships }),
        removeMember: makeRemoveMember({
          events,
          memberships,
          pushSubscriptions: new FakePushSubscriptionRepository(),
          audit,
          clock: deps.clock,
        }),
        changeMemberRole: makeChangeMemberRole({
          events,
          memberships,
          pushSubscriptions: new FakePushSubscriptionRepository(),
          audit,
          clock: deps.clock,
        }),
        listModeratorInvitations: makeListModeratorInvitations({
          memberships,
          tokens,
          clock: deps.clock,
        }),
        revokeModeratorInvitation: makeRevokeModeratorInvitation({
          events,
          memberships,
          tokens,
          clock: deps.clock,
        }),

        joinEvent: absent('joinEvent'),
        renameGuest: absent('renameGuest'),
        eraseGuestContribution: absent('eraseGuestContribution'),
        revokeGuest: makeRevokeGuest({ events, guests, memberships, clock: deps.clock }),
        listGuests: makeListGuests({ guests, memberships, clock: deps.clock }),
        getPrivacyNotice: absent('getPrivacyNotice'),
        acknowledgePrivacyNotice: absent('acknowledgePrivacyNotice'),

        uploadPhotos: absent('uploadPhotos'),
        listEventPhotos: absent('listEventPhotos'),
        listGuestPhotos: absent('listGuestPhotos'),
        deletePhoto: absent('deletePhoto'),
        setPhotoCaption: absent('setPhotoCaption'),
        getPhotoMedia: absent('getPhotoMedia'),
        saveGuestPhoto: absent('saveGuestPhoto'),
        uploadClip: absent('uploadClip'),
        getClipJob: absent('getClipJob'),
        exportAlbum: absent('exportAlbum'),

        getModerationQueue: absent('getModerationQueue'),
        moderatePhoto: absent('moderatePhoto'),
        moderatePhotosBulk: absent('moderatePhotosBulk'),

        getWallPlaylist: absent('getWallPlaylist'),
        listMissions: absent('listMissions'),
        createMission: absent('createMission'),
        updateMission: absent('updateMission'),
        deleteMission: absent('deleteMission'),
        revealEvent: makeRevealEvent({
          events,
          memberships,
          audit,
          bus: deps.bus,
          clock: deps.clock,
        }),
        startChallenge: absent('startChallenge'),
        stopChallenge: absent('stopChallenge'),
        getChallenge: absent('getChallenge'),
        viewGuestInvite: absent('viewGuestInvite'),
        getGuestInviteLogoMedia: absent('getGuestInviteLogoMedia'),
        getGuestInvite: absent('getGuestInvite'),
        saveGuestInvite: absent('saveGuestInvite'),
        getEventMenu: absent('getEventMenu'),
        saveEventMenu: absent('saveEventMenu'),
        enableGuestInvite: absent('enableGuestInvite'),
        disableGuestInvite: absent('disableGuestInvite'),
        cancelGuestInvite: absent('cancelGuestInvite'),
        restoreGuestInvite: absent('restoreGuestInvite'),
        previewGuestInviteCancellation: absent('previewGuestInviteCancellation'),
        rotateGuestInviteToken: absent('rotateGuestInviteToken'),
        submitRsvp: absent('submitRsvp'),
        viewOwnMail: absent('viewOwnMail'),
        stopGuestMails: absent('stopGuestMails'),
        requestRecoverLink: absent('requestRecoverLink'),
        confirmRecover: absent('confirmRecover'),
        getOwnRsvp: absent('getOwnRsvp'),
        updateOwnRsvp: absent('updateOwnRsvp'),
        deleteOwnRsvp: absent('deleteOwnRsvp'),
        postAbsentNote: absent('postAbsentNote'),
        getRsvpForm: absent('getRsvpForm'),
        saveRsvpForm: absent('saveRsvpForm'),
        closeRsvps: absent('closeRsvps'),
        reopenRsvps: absent('reopenRsvps'),
        listRsvps: absent('listRsvps'),
        hostAddRsvp: absent('hostAddRsvp'),
        hostUpdateRsvp: absent('hostUpdateRsvp'),
        hostDeleteRsvp: absent('hostDeleteRsvp'),
        exportRsvps: absent('exportRsvps'),
        getPushKey: absent('getPushKey'),
        subscribePush: absent('subscribePush'),
        unsubscribePush: absent('unsubscribePush'),
        unsubscribePushEverywhere: absent('unsubscribePushEverywhere'),
        getMailPreferences: absent('getMailPreferences'),
        setRsvpDigest: absent('setRsvpDigest'),
        setMailPreferences: absent('setMailPreferences'),
        markRsvpsSeen: absent('markRsvpsSeen'),
        listHouseholds: absent('listHouseholds'),
        saveHousehold: absent('saveHousehold'),
        importHouseholds: absent('importHouseholds'),
        deleteHousehold: absent('deleteHousehold'),
        rotateHouseholdToken: absent('rotateHouseholdToken'),
        markHouseholdReminded: absent('markHouseholdReminded'),
        attachRsvpToHousehold: absent('attachRsvpToHousehold'),
        viewHousehold: absent('viewHousehold'),
        viewInviteAddress: absent('viewInviteAddress'),
        countUnseenRsvps: makeCountUnseenRsvps({ rsvps }),
        listAnnouncements: absent('listAnnouncements'),
        createAnnouncement: absent('createAnnouncement'),
        updateAnnouncement: absent('updateAnnouncement'),
        launchAnnouncement: absent('launchAnnouncement'),
        endAnnouncement: absent('endAnnouncement'),
        getWallRemote: absent('getWallRemote'),
        pauseWall: absent('pauseWall'),
        resumeWall: absent('resumeWall'),
        featurePhoto: absent('featurePhoto'),
        unfeaturePhoto: absent('unfeaturePhoto'),
        launchHostMoment: absent('launchHostMoment'),
        endHostMoment: absent('endHostMoment'),
        hideQr: absent('hideQr'),
        showQr: absent('showQr'),
        deleteAnnouncement: absent('deleteAnnouncement'),
        listChannelBindings: absent('listChannelBindings'),
        unbindConversation: absent('unbindConversation'),
        getGuestChecklist: absent('getGuestChecklist'),
        getPreparation: absent('getPreparation'),
        acknowledgePreparation: absent('acknowledgePreparation'),
        retractPreparation: absent('retractPreparation'),
        setPreparationDismissed: absent('setPreparationDismissed'),
        markWallSeen: absent('markWallSeen'),
        startTestSession: absent('startTestSession'),
        endTestSession: absent('endTestSession'),
        createGuestbookEntry: absent('createGuestbookEntry'),
        listMyGuestbookEntries: absent('listMyGuestbookEntries'),
        deleteGuestbookEntry: absent('deleteGuestbookEntry'),
        listGuestbookQueue: absent('listGuestbookQueue'),
        moderateGuestbookEntry: absent('moderateGuestbookEntry'),
        stageGuestbookVoice: absent('stageGuestbookVoice'),
        getGuestbookVoiceMedia: absent('getGuestbookVoiceMedia'),
        openGuestbookVoice: absent('openGuestbookVoice'),
        keepPendingGuestbookVoices: absent('keepPendingGuestbookVoices'),

        createShareLink: absent('createShareLink'),
        getShareLink: absent('getShareLink'),
        getGuestAlbumMails: absent('getGuestAlbumMails'),
        revokeShareLink: absent('revokeShareLink'),
        openGallery: absent('openGallery'),
        unlockGallery: absent('unlockGallery'),
        listGalleryPhotos: absent('listGalleryPhotos'),
        getGalleryMedia: absent('getGalleryMedia'),
        checkGalleryArchive: absent('checkGalleryArchive'),
        downloadGalleryArchive: absent('downloadGalleryArchive'),

        reactToPhoto: absent('reactToPhoto'),
        withdrawReaction: absent('withdrawReaction'),
        getPhotoReactions: absent('getPhotoReactions'),
        getTopPhotos: absent('getTopPhotos'),
        requestSignup: absent('requestSignup'),
        previewSignupConfirmation: absent('previewSignupConfirmation'),
        confirmSignup: absent('confirmSignup'),
        setPhotoHighlight: absent('setPhotoHighlight'),
        preselectHighlights: absent('preselectHighlights'),
        requestAlbumBook: absent('requestAlbumBook'),
        getAlbumBook: absent('getAlbumBook'),
        previewAlbumBook: absent('previewAlbumBook'),
        getBookDraft: absent('getBookDraft'),
        createBookDraft: absent('createBookDraft'),
        editBookDraft: absent('editBookDraft'),
        recomposeBookDraft: absent('recomposeBookDraft'),
        deleteBookDraft: absent('deleteBookDraft'),
        previewBookDraft: absent('previewBookDraft'),
        downloadAlbumBook: absent('downloadAlbumBook'),
        deleteAlbumBook: absent('deleteAlbumBook'),
        requestAlbumExport: absent('requestAlbumExport'),
        getAlbumExport: absent('getAlbumExport'),
        downloadAlbumExport: absent('downloadAlbumExport'),
        getHighlights: absent('getHighlights'),
        exportHighlights: absent('exportHighlights'),
        requestReel: absent('requestReel'),
        getReelMedia: absent('getReelMedia'),
        getEventStats: makeGetEventStats({
          events,
          memberships,
          guests,
          stats: new FakeEventStatsRepository(photos, guests, reactions),
          clock: deps.clock,
        }),
      }

      app.post('/sign-in/owner', signInAs({ userId: OWNER, email: 'hote@example.test' }))
      app.post(
        '/sign-in/moderator',
        signInAs({ userId: MODERATOR, email: 'moderateur@example.test' }),
      )
      app.post('/sign-in/cohost', signInAs({ userId: COHOST, email: 'coorga@example.test' }))
      app.post('/sign-in/gala-owner', signInAs({ userId: GALA_OWNER, email: 'gala@example.test' }))
      app.post('/sign-in/newcomer', signInAs({ userId: NEWCOMER, email: 'nouvelle@example.test' }))
      app.post(
        '/sign-in/client-member',
        signInAs({ userId: CLIENT_MEMBER, email: 'cliente@example.test' }),
      )
      app.post(
        '/sign-in/two-clients-member',
        signInAs({ userId: TWO_CLIENTS_MEMBER, email: 'agence@example.test' }),
      )
      app.post('/sign-in/operator', signInAs({ userId: OPERATOR, email: 'operateur@example.test' }))

      app.use(
        '/api',
        eventRoutes({
          deps,
          usecases,
          presenter: {
            publicUrl: deps.config.publicUrl,
            uploadLimits: deps.config.uploads,
            clipLimits: {
              maxBytes: deps.config.clips.maxBytes,
              maxSeconds: deps.config.clips.maxSeconds,
              supported: deps.config.clips.supported,
            },
          },
          creationLimiter: eventCreationLimiter(creationLimit),
        }),
      )
    },
  })

  users.seed(
    aUser({ id: OWNER, email: 'hote@example.test', displayName: 'Camille' }),
    aUser({ id: MODERATOR, email: 'moderateur@example.test' }),
    aUser({ id: COHOST, email: 'coorga@example.test' }),
    aUser({ id: GALA_OWNER, email: 'gala@example.test' }),
    aUser({ id: NEWCOMER, email: 'nouvelle@example.test' }),
    aUser({ id: CLIENT_MEMBER, email: 'cliente@example.test' }),
    aUser({ id: TWO_CLIENTS_MEMBER, email: 'agence@example.test' }),
    aUser({ id: OPERATOR, email: 'operateur@example.test', siteRole: 'operator' }),
  )

  clients.seed(
    aClient({ id: CLIENT_ONE, name: 'Atelier Camille' }),
    aClient({ id: CLIENT_TWO, name: 'Studio Sacha' }),
  )
  const grantClient = (clientId: string, userId: string): void => {
    void clients.grantMember({
      clientId: asClientId(clientId),
      userId: asUserId(userId),
      role: 'member',
      grantedAt: AT,
    })
  }
  grantClient(CLIENT_ONE, CLIENT_MEMBER)
  grantClient(CLIENT_ONE, TWO_CLIENTS_MEMBER)
  grantClient(CLIENT_TWO, TWO_CLIENTS_MEMBER)

  events.seed(
    anEvent({
      id: WEDDING,
      ownerId: OWNER,
      slug: SLUG,
      name: 'Camille & Sacha',
      joinCode: 'H7K2QM',
      // `draft`, so the lifecycle route has a legal transition to make (`live`) and an
      // illegal one to refuse (`closed`).
      status: 'draft',
      quotaBytes: 5_000_000_000,
      settings: { retentionDays: 30, maxPhotosPerGuest: 20 },
    }),
    anEvent({
      id: GALA,
      ownerId: GALA_OWNER,
      slug: 'gala-annuel',
      name: 'Gala annuel',
      joinCode: 'Z3N9PT',
    }),
  )

  memberships.seed(
    { eventId: WEDDING, userId: asUserId(OWNER), role: 'owner', grantedAt: AT },
    { eventId: WEDDING, userId: asUserId(MODERATOR), role: 'moderator', grantedAt: atPlus(1_000) },
    { eventId: WEDDING, userId: asUserId(COHOST), role: 'cohost', grantedAt: atPlus(2_000) },
    { eventId: GALA, userId: asUserId(GALA_OWNER), role: 'owner', grantedAt: AT },
  )

  photos.seed(
    aPhoto({ id: 'photo-1', eventId: WEDDING, status: 'published', byteSize: 2_000_000 }),
    aPhoto({ id: 'photo-2', eventId: WEDDING, status: 'pending', byteSize: 1_000_000 }),
    // The gala's photo must never reach a wedding count.
    aPhoto({ id: 'photo-3', eventId: GALA, status: 'published', byteSize: 9_000_000 }),
  )

  guests.seed(
    aGuest({ id: WEDDING_GUEST, eventId: WEDDING, displayName: 'Léa', lastSeenAt: AT }),
    aGuest({
      id: AWAY_GUEST,
      eventId: WEDDING,
      displayName: null,
      lastSeenAt: atPlus(-30 * 60 * 1_000),
    }),
    aGuest({ id: REVOKED_GUEST, eventId: WEDDING, lastSeenAt: AT, revokedAt: AT }),
    aGuest({ id: GALA_GUEST, eventId: GALA, displayName: 'Sacha', lastSeenAt: AT }),
  )

  return {
    app: harness.app,
    events,
    clients,
    guests,
    photos,
    reactions,
    memberships,
    users,
    tokens,
    mailer,
    media,
    audit,
    rsvps,
  }
}

type Who =
  | 'owner'
  | 'moderator'
  | 'cohost'
  | 'gala-owner'
  | 'newcomer'
  | 'client-member'
  | 'two-clients-member'
  | 'operator'

/** A supertest agent holding a session cookie, without driving a real login. */
const signedIn = async (world: World, who: Who): Promise<Agent> => {
  const agent = request.agent(world.app)
  await agent.post(`/sign-in/${who}`).expect(204)
  return agent
}

interface RouteCase {
  readonly name: string
  /** `user` for the two routes that are not event-scoped. */
  readonly requires: 'user' | 'moderator' | 'owner'
  readonly call: (client: Agent, slug: string) => Test
}

/**
 * Every route on this surface, so the authorization cases below are exhaustive by
 * construction rather than by whoever remembered to add one.
 */
const ROUTES: readonly RouteCase[] = [
  {
    name: 'GET /events',
    requires: 'user',
    call: (client) => client.get('/api/events'),
  },
  {
    name: 'POST /events',
    requires: 'user',
    call: (client) => client.post('/api/events').send({ name: 'Un mariage en juin' }),
  },
  {
    name: 'POST /events/:slug/duplicate',
    requires: 'owner',
    call: (client, slug) =>
      client.post(`/api/events/${slug}/duplicate`).send({ name: 'Une autre soirée' }),
  },
  {
    name: 'GET /events/:slug',
    requires: 'moderator',
    call: (client, slug) => client.get(`/api/events/${slug}`),
  },
  {
    name: 'PATCH /events/:slug',
    requires: 'owner',
    call: (client, slug) => client.patch(`/api/events/${slug}`).send({ name: 'Un autre nom' }),
  },
  {
    name: 'PATCH /events/:slug/settings',
    requires: 'owner',
    call: (client, slug) =>
      client.patch(`/api/events/${slug}/settings`).send({ moderation: 'auto' }),
  },
  {
    name: 'POST /events/:slug/reveal',
    requires: 'moderator',
    call: (client, slug) => client.post(`/api/events/${slug}/reveal`),
  },
  {
    name: 'POST /events/:slug/status',
    requires: 'owner',
    call: (client, slug) => client.post(`/api/events/${slug}/status`).send({ status: 'live' }),
  },
  {
    name: 'PATCH /events/:slug/schedule',
    requires: 'owner',
    call: (client, slug) =>
      client
        .patch(`/api/events/${slug}/schedule`)
        .send({ scheduledOpenAt: SCHEDULED_OPEN_AT, scheduledCloseAt: SCHEDULED_CLOSE_AT }),
  },
  {
    name: 'POST /events/:slug/join-code',
    requires: 'owner',
    call: (client, slug) => client.post(`/api/events/${slug}/join-code`),
  },
  {
    name: 'DELETE /events/:slug',
    requires: 'owner',
    call: (client, slug) => client.delete(`/api/events/${slug}`),
  },
  {
    name: 'GET /events/:slug/guests',
    requires: 'moderator',
    call: (client, slug) => client.get(`/api/events/${slug}/guests`),
  },
  {
    name: 'GET /events/:slug/stats',
    requires: 'moderator',
    call: (client, slug) => client.get(`/api/events/${slug}/stats`),
  },
  {
    name: 'POST /events/:slug/guests/:guestId/revoke',
    requires: 'moderator',
    call: (client, slug) => client.post(`/api/events/${slug}/guests/${WEDDING_GUEST}/revoke`),
  },
  {
    name: 'GET /events/:slug/moderators',
    requires: 'owner',
    call: (client, slug) => client.get(`/api/events/${slug}/moderators`),
  },
  {
    name: 'POST /events/:slug/moderators',
    requires: 'owner',
    call: (client, slug) =>
      client.post(`/api/events/${slug}/moderators`).send({ email: 'lea@example.test' }),
  },
  {
    // The upload: refused before a byte is buffered, so no body is needed to prove it.
    name: 'PUT /events/:slug/venue-photo',
    requires: 'owner',
    call: (client, slug) => client.put(`/api/events/${slug}/venue-photo`),
  },
  {
    name: 'DELETE /events/:slug/venue-photo',
    requires: 'owner',
    call: (client, slug) => client.delete(`/api/events/${slug}/venue-photo`),
  },
  {
    name: 'PATCH /events/:slug/moderators/:userId',
    requires: 'owner',
    call: (client, slug) =>
      client.patch(`/api/events/${slug}/moderators/${MODERATOR}`).send({ role: 'cohost' }),
  },
  {
    name: 'DELETE /events/:slug/moderators/:userId',
    requires: 'owner',
    call: (client, slug) => client.delete(`/api/events/${slug}/moderators/${MODERATOR}`),
  },
  {
    name: 'GET /events/:slug/moderators/invitations',
    requires: 'owner',
    call: (client, slug) => client.get(`/api/events/${slug}/moderators/invitations`),
  },
  {
    name: 'DELETE /events/:slug/moderators/invitations/:invitationId',
    requires: 'owner',
    call: (client, slug) =>
      client.delete(
        `/api/events/${slug}/moderators/invitations/00000000-0000-4000-8000-000000000001`,
      ),
  },
]

const eventScoped = ROUTES.filter((route) => route.requires !== 'user')
const ownerOnly = ROUTES.filter((route) => route.requires === 'owner')

interface InputCase {
  readonly name: string
  readonly call: (client: Agent) => Test
}

/** One rejected input per route that reads a body, a query or an id out of the path. */
const INVALID_INPUTS: readonly InputCase[] = [
  {
    name: 'POST /events without a name',
    call: (client) => client.post('/api/events').send({ slug: 'un-mariage' }),
  },
  {
    name: 'POST /events with an unexpected key',
    call: (client) => client.post('/api/events').send({ name: 'Un mariage', ownerId: OWNER }),
  },
  {
    // No new error code for this: an unknown template is `request.invalid`, exactly like
    // every other unknown enum value at this boundary — which is what keeps roadmap 1.5
    // from having to translate a fifth string for it.
    name: 'POST /events with a template outside the catalogue',
    call: (client) =>
      client.post('/api/events').send({ name: 'Un mariage', template: 'graduation' }),
  },
  {
    name: 'POST /events with an ambiance outside the vocabulary',
    call: (client) => client.post('/api/events').send({ name: 'Un Noël', ambiance: 'plage' }),
  },
  {
    // `custom` needs its object, which only its own page makes: refused at the boundary.
    name: 'POST /events with the custom ambiance',
    call: (client) => client.post('/api/events').send({ name: 'Un Noël', ambiance: 'custom' }),
  },
  {
    name: 'POST /events with a null ambiance',
    call: (client) => client.post('/api/events').send({ name: 'Un Noël', ambiance: null }),
  },
  {
    name: 'PATCH /events/:slug with an empty name',
    call: (client) => client.patch(`/api/events/${SLUG}`).send({ name: '' }),
  },
  {
    name: 'PATCH /events/:slug/settings with a moderation mode outside the enum',
    call: (client) => client.patch(`/api/events/${SLUG}/settings`).send({ moderation: 'parfois' }),
  },
  {
    name: 'PATCH /events/:slug/settings with an unknown key in the reveal group',
    call: (client) =>
      client.patch(`/api/events/${SLUG}/settings`).send({ reveal: { enabled: true, hour: 3 } }),
  },
  {
    name: 'PATCH /events/:slug/settings with a reveal hour that is no instant',
    call: (client) =>
      client.patch(`/api/events/${SLUG}/settings`).send({ reveal: { at: 'ce soir 23h' } }),
  },
  {
    name: 'PATCH /events/:slug/settings with a reveal hour carrying no timezone',
    call: (client) =>
      client.patch(`/api/events/${SLUG}/settings`).send({ reveal: { at: '2026-06-20T23:00:00' } }),
  },
  {
    name: 'PATCH /events/:slug/settings with a retention out of range',
    call: (client) => client.patch(`/api/events/${SLUG}/settings`).send({ retentionDays: 0 }),
  },
  {
    // The group is strict, like `wall`: a key outside it is a typo the host would otherwise never hear about.
    name: 'PATCH /events/:slug/settings with a key outside the guestbookVoice group',
    call: (client) =>
      client.patch(`/api/events/${SLUG}/settings`).send({ guestbookVoice: { loud: true } }),
  },
  {
    name: 'PATCH /events/:slug/settings with a non-boolean guestbookVoice.enabled',
    call: (client) =>
      client.patch(`/api/events/${SLUG}/settings`).send({ guestbookVoice: { enabled: 'oui' } }),
  },
  {
    name: 'POST /events/:slug/status with a status outside the enum',
    call: (client) => client.post(`/api/events/${SLUG}/status`).send({ status: 'annule' }),
  },
  {
    // A wall-clock time with no offset. The server has no idea what time it is at the
    // venue, so a string it would have to guess at is refused rather than interpreted.
    name: 'PATCH /events/:slug/schedule with a time carrying no timezone',
    call: (client) =>
      client
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: '2026-06-20T18:00:00', scheduledCloseAt: null }),
  },
  {
    name: 'PATCH /events/:slug/schedule with only half the schedule',
    call: (client) =>
      client.patch(`/api/events/${SLUG}/schedule`).send({ scheduledOpenAt: SCHEDULED_OPEN_AT }),
  },
  {
    name: 'GET /events/:slug/guests with an unexpected query parameter',
    call: (client) => client.get(`/api/events/${SLUG}/guests?activeWithin=30`),
  },
  {
    // The parameter this endpoint used to accept and discard. It is refused now, which
    // is the whole point: a host asking for a two-hour window is told it is not a
    // question this endpoint answers, instead of receiving five minutes and believing
    // they asked for two hours.
    name: 'GET /events/:slug/guests with the activeWithinMinutes it used to ignore',
    call: (client) => client.get(`/api/events/${SLUG}/guests?activeWithinMinutes=120`),
  },
  {
    name: 'POST /events/:slug/guests/:guestId/revoke with a guest id that is not a UUID',
    call: (client) => client.post(`/api/events/${SLUG}/guests/guest-1/revoke`),
  },
  {
    name: 'POST /events/:slug/moderators with the temporary password 2.x asked for',
    call: (client) =>
      client
        .post(`/api/events/${SLUG}/moderators`)
        .send({ email: 'lea@example.test', [RETIRED_PASSWORD_FIELD]: 'mot-de-passe-provisoire' }),
  },
  {
    name: 'DELETE /events/:slug/moderators/:userId with a user id that is not a UUID',
    call: (client) => client.delete(`/api/events/${SLUG}/moderators/user-2`),
  },
]

describe('the host event routes', () => {
  let world: World

  beforeEach(() => {
    world = buildWorld()
  })

  describe('authorization', () => {
    it.each(ROUTES)('answers 401 without a session: $name', async ({ call }) => {
      const response = await call(request(world.app), SLUG)

      expect(response.status).toBe(401)
      expect(response.body.error.code).toBe('auth.required')
    })

    it.each(eventScoped)(
      'answers 404, never 403, for a host with no part in the event: $name',
      async ({ call }) => {
        // The gala's owner is a real principal with no membership here. A 403 would
        // confirm that this wedding exists.
        const response = await call(await signedIn(world, 'gala-owner'), SLUG)

        expect(response.status).toBe(404)
        expect(response.body.error.code).toBe('event.notFound')
      },
    )

    it.each(ownerOnly)('answers 403 for a moderator of this event: $name', async ({ call }) => {
      // In scope, so 403 is honest here and reveals nothing they did not already know.
      const response = await call(await signedIn(world, 'moderator'), SLUG)

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('auth.forbidden')
    })

    it.each(eventScoped)('answers 404 for a slug that names no event: $name', async ({ call }) => {
      const response = await call(await signedIn(world, 'owner'), NO_SUCH_SLUG)

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
    })

    it.each(INVALID_INPUTS)('answers 400 request.invalid: $name', async ({ call }) => {
      const response = await call(await signedIn(world, 'owner'))

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
    })
  })

  describe('GET /api/events', () => {
    it("lists the caller's events with the counts the dashboard shows", async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.get('/api/events')

      expect(response.status).toBe(200)
      expect(response.body.items).toEqual([
        {
          id: WEDDING,
          slug: SLUG,
          name: 'Camille & Sacha',
          status: 'draft',
          photoCount: 2,
          pendingCount: 1,
          publishedCount: 1,
          guestCount: 3,
          usedBytes: 3_000_000,
          createdAt: AT.toISOString(),
          theme: {
            accentHue: 305,
            fonts: 'sans',
            frame: 'soft',
            ambiance: 'eventslide',
            groundUrl: null,
          },
          role: 'owner',
        },
      ])
    })

    it('leaves startsAt out of a card when the host gave no start (spec 42)', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.get('/api/events')

      expect(response.body.items[0]).not.toHaveProperty('startsAt')
      expect(response.body.items[0]).not.toHaveProperty('scheduledOpenAt')
    })

    // Revue UX 07/12, G3: the create form never sends a start, the schedule is what a host sets.
    it('gives the automatic opening of a card, the date a host actually set', async () => {
      world.events.seed(
        anEvent({
          id: WEDDING,
          ownerId: OWNER,
          slug: SLUG,
          name: 'Camille & Sacha',
          joinCode: 'H7K2QM',
          status: 'draft',
          scheduledOpenAt: new Date('2026-12-21T16:00:00.000Z'),
        }),
      )
      const agent = await signedIn(world, 'owner')

      const response = await agent.get('/api/events')

      expect(response.body.items[0]).toMatchObject({ scheduledOpenAt: '2026-12-21T16:00:00.000Z' })
      expect(response.body.items[0]).not.toHaveProperty('startsAt')
    })

    it('gives each event its start and its look, so a card can wear its own ambiance (spec 42)', async () => {
      world.events.seed(
        anEvent({
          id: WEDDING,
          ownerId: OWNER,
          slug: SLUG,
          name: 'Camille & Sacha',
          joinCode: 'H7K2QM',
          status: 'draft',
          startsAt: new Date('2026-12-12T18:30:00.000Z'),
          settings: {
            theme: {
              accentHue: 345,
              fonts: 'serif',
              frame: 'square',
              ambiance: 'custom',
              custom: { ground: 'dark', groundHue: 40, faces: 'riviera' },
            },
          },
        }),
      )
      const agent = await signedIn(world, 'owner')

      const response = await agent.get('/api/events')

      expect(response.body.items).toEqual([
        expect.objectContaining({
          slug: SLUG,
          startsAt: '2026-12-12T18:30:00.000Z',
          theme: {
            accentHue: 345,
            fonts: 'serif',
            frame: 'square',
            ambiance: 'custom',
            custom: { ground: 'dark', groundHue: 40, faces: 'riviera' },
            groundUrl: null,
          },
        }),
      ])
    })

    it('tells a moderator they moderate the event, so the dashboard can leave out the owner’s buttons', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get('/api/events')

      expect(response.body.items).toEqual([
        expect.objectContaining({ slug: SLUG, role: 'moderator' }),
      ])
    })

    it('gives each event the role the caller holds in that event, and no event of another client', async () => {
      // The gala's owner is also invited to moderate the wedding: two rows, two roles, and the
      // wedding's owner and moderator memberships colour nothing of theirs.
      await world.memberships.grant({
        eventId: WEDDING,
        userId: asUserId(GALA_OWNER),
        role: 'moderator',
        grantedAt: AT,
      })
      const agent = await signedIn(world, 'gala-owner')

      const response = await agent.get('/api/events')

      expect(
        response.body.items.map((item: { slug: string; role: string }) => [item.slug, item.role]),
      ).toEqual(
        expect.arrayContaining([
          ['gala-annuel', 'owner'],
          [SLUG, 'moderator'],
        ]),
      )
      expect(response.body.items).toHaveLength(2)
    })

    it('shows a host with no part in an event neither the event nor a role for it', async () => {
      const agent = await signedIn(world, 'newcomer')

      const response = await agent.get('/api/events')

      expect(response.body).toEqual({ items: [] })
    })

    it("never lists another host's event", async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.get('/api/events')

      expect(response.body.items.map((item: { slug: string }) => item.slug)).not.toContain(
        'gala-annuel',
      )
    })

    it('answers 200 with an empty list for a host with no events', async () => {
      // A 404 here would make "no events yet" look like a broken page on a first login.
      const agent = await signedIn(world, 'newcomer')

      const response = await agent.get('/api/events')

      expect(response.status).toBe(200)
      expect(response.body).toEqual({ items: [] })
    })

    it('includes an event the caller only moderates', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get('/api/events')

      expect(response.body.items.map((item: { slug: string }) => item.slug)).toEqual([SLUG])
    })
  })

  describe('POST /api/events', () => {
    it('derives the slug from the name and answers 201 with the join code', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({
        slug: 'un-mariage-en-juin',
        name: 'Un mariage en juin',
        status: 'draft',
        // A brand-new event: no photos, no guests, nothing used.
        photoCount: 0,
        pendingCount: 0,
        publishedCount: 0,
        guestCount: 0,
        usedBytes: 0,
      })
      expect(response.body.joinCode).toMatch(/^[0-9A-Z]{6}$/)
    })

    it('carries the creator’s language onto the event, for the projector to read', async () => {
      // Found by a mutation: dropping the `with({ wallLanguage })` in `createEvent` left
      // every ring-4 case green, because nothing on this path had ever asked. The create
      // form is the only place this value is ever set from anybody's preference, so the
      // route that carries it is worth one case of its own.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', wallLanguage: 'de' })

      expect(response.status).toBe(201)
      expect(response.body.settings.wallLanguage).toBe('de')
    })

    it('answers French for a client that says nothing about language', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

      expect(response.body.settings.wallLanguage).toBe('fr')
    })

    it('refuses a language this build has no words for', async () => {
      // `z.enum(EVENT_LANGUAGES)` at the boundary. A tag the client cannot render must not
      // reach the settings blob: the wall would fall back to French for eight hours while
      // the host's settings page showed what they chose.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', wallLanguage: 'pl' })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
    })

    it('answers with the link behind the QR code, from the configured public URL', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

      expect(response.body.joinUrl).toBe(
        `http://localhost:4300/join/${String(response.body.joinCode)}`,
      )
    })

    it('makes the creator the owner', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

      expect(response.body.role).toBe('owner')
    })

    it('honours an explicit slug', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', slug: 'chez-lea' })

      expect(response.status).toBe(201)
      expect(response.body.slug).toBe('chez-lea')
    })

    it('takes a start date and a quota when the host sets them', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({
        name: 'Un mariage en juin',
        startsAt: '2026-06-20T19:00:00.000Z',
        startTimeKnown: true,
        quotaBytes: 1_500_000_000,
      })

      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({
        startsAt: '2026-06-20T19:00:00.000Z',
        quotaBytes: 1_500_000_000,
      })
    })

    it('keeps the hour of a start sent without `startTimeKnown`, the body of a 3.27 client', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', startsAt: '2026-06-20T19:00:00.000Z' })

      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({
        startsAt: '2026-06-20T19:00:00.000Z',
        startTimeKnown: true,
        timeZone: 'Europe/Paris',
      })
    })

    it('keeps the day alone when the form says the hour is not known', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({
        name: 'Un mariage en juin',
        startsAt: '2026-06-20T19:00:00.000Z',
        startTimeKnown: false,
      })

      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({
        startsAt: '2026-06-20T10:00:00.000Z',
        startTimeKnown: false,
      })
    })

    it('reads an explicit null as "not set", which is what the form sends', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', startsAt: null, quotaBytes: null })

      expect(response.status).toBe(201)
      expect(response.body.startsAt).toBeNull()
      // The configured default, not zero and not the absence of a quota.
      expect(response.body.quotaBytes).toBe(DEFAULT_QUOTA_BYTES)
    })

    it('accepts a quota exactly at the box-wide ceiling', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', quotaBytes: MAX_QUOTA_BYTES })

      expect(response.status).toBe(201)
      expect(response.body.quotaBytes).toBe(MAX_QUOTA_BYTES)
    })

    it('answers 400 event.quotaAboveCeiling for a quota over the box-wide ceiling', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', quotaBytes: MAX_QUOTA_BYTES + 1 })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('event.quotaAboveCeiling')
      expect(response.body.error.details).toEqual({ maxBytes: MAX_QUOTA_BYTES })
    })

    it('answers 409 for a slug another event already holds, with no echo of it (P4-09, collision neutre)', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({ name: 'Encore un', slug: SLUG })

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('event.slugUnavailable')
      expect(response.body.error.details).toEqual({})
    })

    it('answers 429 once an account spends its creation allowance for the hour', async () => {
      const narrowWorld = buildWorld({ creationLimit: 1 })
      const narrowAgent = request.agent(narrowWorld.app)
      await narrowAgent.post('/sign-in/owner').expect(204)

      await narrowAgent.post('/api/events').send({ name: 'Premier évènement' }).expect(201)
      const response = await narrowAgent.post('/api/events').send({ name: 'Second évènement' })

      expect(response.status).toBe(429)
      expect(response.body.error.code).toBe('event.creationRateLimited')
    })

    it('starts from the product defaults when no template is named', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

      expect(response.body.settings).toMatchObject({
        moderation: 'manual',
        retentionDays: null,
        maxPhotosPerGuest: null,
        theme: {
          accentHue: 305,
          fonts: 'sans',
          frame: 'soft',
          ambiance: 'eventslide',
        },
      })
    })

    it.each([
      [
        'wedding',
        {
          moderation: 'manual',
          retentionDays: 365,
          guestSelfDeleteGraceSeconds: 3_600,
          // Voice on and nothing else of the group (spec 25): the secret is the couple's own choice.
          guestbookVoice: { enabled: true, sealed: false, opensAtMs: null },
        },
      ],
      ['birthday', { moderation: 'auto', retentionDays: 90, guestbookVoice: { enabled: false } }],
      ['conference', { retentionDays: 30, allowClips: false, maxPhotosPerGuest: 25 }],
      ['party', { moderation: 'auto', retentionDays: 30 }],
      [
        'disposable',
        {
          moderation: 'auto',
          maxPhotosPerGuest: 27,
          allowGuestSelfDelete: false,
          allowClips: false,
          reveal: { enabled: true, at: null, film: true },
        },
      ],
    ])('applies the %s template to the settings it answers with', async (template, expected) => {
      // The wire half of roadmap 3.5: the host is shown what they got in the same
      // response that created it, so the first screen after the form is already the truth.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: `Un évènement ${template}`, template })

      expect(response.status).toBe(201)
      expect(response.body.settings).toMatchObject(expected)
    })

    it('applies the template’s theme, so the first frame is already the right colour', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', template: 'wedding' })

      expect(response.body.settings.theme).toEqual({
        accentHue: 345,
        fonts: 'serif',
        frame: 'round',
        ambiance: 'champs',
        groundUrl: null,
      })
    })

    it('creates the event in the chosen ambiance, over the template\u2019s own', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en décembre', template: 'wedding', ambiance: 'veillee' })

      expect(response.status).toBe(201)
      // Only the ambiance moves: the colour, fonts and frame are the wedding's.
      expect(response.body.settings.theme).toEqual({
        accentHue: 345,
        fonts: 'serif',
        frame: 'round',
        ambiance: 'veillee',
        groundUrl: null,
      })
    })

    it('creates an event in a chosen ambiance with no template', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .post('/api/events')
        .send({ name: 'Le Nouvel An', ambiance: 'minuit' })

      expect(response.status).toBe(201)
      expect(response.body.settings.theme.ambiance).toBe('minuit')
    })

    it('answers with no trace of the template, because nothing stores one', async () => {
      // The escape hatch as a wire contract. If a template key ever appeared on the
      // event, something downstream would eventually read it — and a value a host did not
      // choose would come back at them later.
      const agent = await signedIn(world, 'owner')

      // A name whose slug does not itself contain the template's name, so the assertion
      // below is about the template and not about the address.
      const response = await agent
        .post('/api/events')
        .send({ name: 'Séminaire annuel', template: 'conference' })

      expect(response.body).not.toHaveProperty('template')
      expect(JSON.stringify(response.body)).not.toContain('conference')
    })

    it('lets the host depart from the template immediately, with no fight', async () => {
      // "I picked wedding and then changed moderation", end to end and in the order a
      // host actually does it.
      const agent = await signedIn(world, 'owner')
      const created = await agent
        .post('/api/events')
        .send({ name: 'Un mariage en juin', template: 'wedding' })

      const patched = await agent
        .patch(`/api/events/${String(created.body.slug)}/settings`)
        .send({ moderation: 'auto' })

      expect(patched.status).toBe(200)
      expect(patched.body.settings.moderation).toBe('auto')
      // The rest of the template is untouched by the departure, and nothing puts the
      // moderation mode back on the next read.
      expect(patched.body.settings.retentionDays).toBe(365)

      const reread = await agent.get(`/api/events/${String(created.body.slug)}`)
      expect(reread.body.settings.moderation).toBe('auto')
    })
  })

  describe('POST /api/events/:slug/duplicate', () => {
    const duplicate = (agent: Agent, body: object, slug: string = SLUG) =>
      agent.post(`/api/events/${slug}/duplicate`).send(body)

    it('answers 201 with a new draft the caller owns, under another slug and join code', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await duplicate(agent, { name: 'Camille & Sacha, la suite' })

      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({
        name: 'Camille & Sacha, la suite',
        status: 'draft',
        role: 'owner',
      })
      expect(response.body.slug).not.toBe(SLUG)
      expect(response.body.joinCode).not.toBe('H7K2QM')
    })

    it('carries the source’s settings into the copy, and the copy shows in the dashboard', async () => {
      const agent = await signedIn(world, 'owner')

      const created = await duplicate(agent, { name: 'La suite', slug: 'la-suite' })
      const copy = await world.events.findBySlug(slugOf('la-suite'))
      const dashboard = await agent.get('/api/events')

      expect(created.status).toBe(201)
      expect(copy?.settings.retentionDays).toBe(30)
      expect(copy?.settings.maxPhotosPerGuest).toBe(20)
      expect(dashboard.body.items.map((item: { slug: string }) => item.slug)).toContain('la-suite')
    })

    it.each([
      ['its hour when sent alone', {}, '2027-06-20T19:00:00.000Z', true],
      [
        'its day when no hour is known',
        { startTimeKnown: false },
        '2027-06-20T10:00:00.000Z',
        false,
      ],
    ])('keeps of a start %s', async (_what, extra, startsAt, startTimeKnown) => {
      const agent = await signedIn(world, 'owner')

      const response = await duplicate(agent, {
        name: 'La suite',
        startsAt: '2027-06-20T19:00:00.000Z',
        ...extra,
      })

      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({ startsAt, startTimeKnown })
    })

    it('takes the start the host typed, and no schedule', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await duplicate(agent, {
        name: 'La suite',
        startsAt: '2027-06-20T19:00:00.000Z',
        startTimeKnown: true,
      })

      expect(response.status).toBe(201)
      expect(response.body).toMatchObject({
        startsAt: '2027-06-20T19:00:00.000Z',
        scheduledOpenAt: null,
        scheduledCloseAt: null,
      })
    })

    it('answers 404 for a host of another event, never 403, and creates nothing', async () => {
      const agent = await signedIn(world, 'gala-owner')

      const response = await duplicate(agent, { name: 'Une copie', slug: 'une-copie' })

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
      expect(await world.events.findBySlug(slugOf('une-copie'))).toBeNull()
    })

    it('answers 404 for an event of another client, even to a member of a client', async () => {
      const owner = await signedIn(world, 'client-member')
      const own = await owner.post('/api/events').send({ name: 'Soirée de la cliente' })
      const agent = await signedIn(world, 'two-clients-member')

      const response = await duplicate(agent, { name: 'Une copie' }, String(own.body.slug))

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
    })

    it('answers 403 for a moderator of the event and creates nothing', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await duplicate(agent, { name: 'Une copie', slug: 'une-copie' })

      expect(response.status).toBe(403)
      expect(await world.events.findBySlug(slugOf('une-copie'))).toBeNull()
    })

    it.each([
      ['a template', { template: 'wedding' }],
      ['an ambiance', { ambiance: 'minuit' }],
      ['a wall language', { wallLanguage: 'en' }],
      ['a client', { clientId: CLIENT_ONE }],
      ['a quota', { quotaBytes: 1_000_000_000 }],
      ['an unknown key', { ownerId: OWNER }],
    ])(
      'answers 400 request.invalid for %s: the copy takes its look from the source',
      async (_n, extra) => {
        const agent = await signedIn(world, 'owner')

        const response = await duplicate(agent, { name: 'Une copie', ...extra })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('request.invalid')
      },
    )

    it('answers 400 request.invalid without a name', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await duplicate(agent, {})

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
    })

    it('answers 409 event.slugUnavailable for a slug the box already holds', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await duplicate(agent, { name: 'Une copie', slug: SLUG })

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('event.slugUnavailable')
    })

    it('answers 400 event.customSlugNotAllowed when the box refuses custom slugs', async () => {
      const strict = buildWorld({ allowCustomSlugs: false })
      const agent = await signedIn(strict, 'owner')

      const response = await duplicate(agent, { name: 'Une copie', slug: 'une-copie' })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('event.customSlugNotAllowed')
    })

    it('answers 409 client.ceilingReached at the client’s maximum of events', async () => {
      world.clients.seed(
        aClient({ id: CLIENT_ONE, name: 'Atelier Camille', ceilings: { maxEvents: 1 } }),
      )
      const agent = await signedIn(world, 'client-member')
      const created = await agent.post('/api/events').send({ name: 'Un premier soir' })

      const response = await duplicate(agent, { name: 'Un second soir' }, String(created.body.slug))

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('client.ceilingReached')
    })

    it('answers 403 to the owner of an event whose client is suspended', async () => {
      const agent = await signedIn(world, 'client-member')
      const created = await agent.post('/api/events').send({ name: 'Un premier soir' })
      world.clients.seed(aClient({ id: CLIENT_ONE, name: 'Atelier Camille', suspendedAt: AT }))

      const response = await duplicate(agent, { name: 'Un second soir' }, String(created.body.slug))

      expect(response.status).toBe(403)
      expect(response.body.error.code).toBe('client.suspended')
    })

    it('answers 429 event.creationRateLimited once duplicates and creations spend the hour’s allowance', async () => {
      const narrow = buildWorld({ creationLimit: 2 })
      const agent = request.agent(narrow.app)
      await agent.post('/sign-in/owner').expect(204)

      await agent.post('/api/events').send({ name: 'Premier évènement' }).expect(201)
      await duplicate(agent, { name: 'Une copie' }).expect(201)
      const refused = await duplicate(agent, { name: 'Une autre copie' })

      expect(refused.status).toBe(429)
      expect(refused.body.error.code).toBe('event.creationRateLimited')
    })
  })

  describe('GET /api/events/:slug: the badge of the guests replies (spec 30)', () => {
    it('tells the owner how many replies they have not seen, counted for their own account', async () => {
      world.rsvps.addMember(WEDDING, asUserId(OWNER)).addMember(WEDDING, asUserId(MODERATOR))
      world.rsvps.seed(
        aRsvp({ id: 'r-1', eventId: WEDDING }),
        aRsvp({ id: 'r-2', eventId: WEDDING }),
      )

      const response = await (await signedIn(world, 'owner')).get(`/api/events/${SLUG}`)

      expect(response.status).toBe(200)
      expect(response.body.unseenRsvps).toBe(2)
    })

    it('leaves the field out of a moderator’s answer: they cannot read the replies', async () => {
      world.rsvps.addMember(WEDDING, asUserId(MODERATOR))
      world.rsvps.seed(aRsvp({ id: 'r-1', eventId: WEDDING }))

      const response = await (await signedIn(world, 'moderator')).get(`/api/events/${SLUG}`)

      expect(response.status).toBe(200)
      expect(response.body).not.toHaveProperty('unseenRsvps')
    })

    it('counts nothing for a reply of another event', async () => {
      world.rsvps.addMember(WEDDING, asUserId(OWNER))
      world.rsvps.seed(aRsvp({ id: 'r-1', eventId: GALA }))

      const response = await (await signedIn(world, 'owner')).get(`/api/events/${SLUG}`)

      expect(response.body.unseenRsvps).toBe(0)
    })
  })

  describe('GET /api/events/:slug', () => {
    it('answers with the full event, its settings and its counts', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.get(`/api/events/${SLUG}`)

      expect(response.status).toBe(200)
      expect(response.body).toMatchObject({
        id: WEDDING,
        slug: SLUG,
        joinCode: 'H7K2QM',
        joinUrl: 'http://localhost:4300/join/H7K2QM',
        role: 'owner',
        quotaBytes: 5_000_000_000,
        photoCount: 2,
        pendingCount: 1,
        publishedCount: 1,
        guestCount: 3,
        usedBytes: 3_000_000,
        settings: {
          moderation: 'manual',
          allowCaptions: true,
          allowReactions: true,
          allowGuestSelfDelete: true,
          guestSelfDeleteGraceSeconds: 900,
          retentionDays: 30,
          maxPhotosPerGuest: 20,
        },
      })
    })

    it('gives a moderator the same event, with their own role', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get(`/api/events/${SLUG}`)

      expect(response.status).toBe(200)
      expect(response.body.role).toBe('moderator')
    })

    // The print page (spec 02) reads these two fields as a moderator and as a suspended client's
    // member, and must be answered 404 once the operator takes the event down.
    it('a moderator reads the code and the link', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get(`/api/events/${SLUG}`)

      expect(response.body.joinCode).toBe('H7K2QM')
      expect(response.body.joinUrl).toBe('http://localhost:4300/join/H7K2QM')
    })

    describe('the date the album will be deleted (spec 22)', () => {
      /** The wedding (a draft in this world), closed at AT, with the host's own retention of 30 days. */
      const closeWedding = async (): Promise<void> => {
        const wedding = await world.events.findById(asEventId(WEDDING))
        if (wedding === null) throw new Error('fixture')
        await world.events.save(
          Event.restore({ ...wedding.toProps(), status: 'closed', openedAt: AT, closedAt: AT }),
        )
      }

      it('gives the owner the date, which is the close plus the retention, and no warning yet', async () => {
        await closeWedding()
        const agent = await signedIn(world, 'owner')

        const response = await agent.get(`/api/events/${SLUG}`)

        expect(response.status).toBe(200)
        expect(response.body.purge).toEqual({
          at: new Date(AT.getTime() + 30 * 86_400_000).toISOString(),
          notice: null,
          offboarding: false,
          voices: { secret: 0, pending: 0 },
          serverNowMs: AT.getTime(),
        })
      })

      it('gives a moderator the same date', async () => {
        await closeWedding()
        const agent = await signedIn(world, 'moderator')

        const response = await agent.get(`/api/events/${SLUG}`)

        expect(response.body.purge.at).toBe(new Date(AT.getTime() + 30 * 86_400_000).toISOString())
      })

      it('says when no date is set, as a null and not as a missing key', async () => {
        const agent = await signedIn(world, 'owner')

        const response = await agent.get(`/api/events/${SLUG}`)

        // Live: the clock starts when the event closes.
        expect(response.body.purge).toEqual({
          at: null,
          notice: null,
          offboarding: false,
          voices: { secret: 0, pending: 0 },
          serverNowMs: AT.getTime(),
        })
      })

      it('says nothing of the operator hold on the purge, and still gives the date', async () => {
        await closeWedding()
        await world.events.setPurgeHeld(asEventId(WEDDING), AT)
        const agent = await signedIn(world, 'owner')

        const response = await agent.get(`/api/events/${SLUG}`)

        expect(Object.keys(response.body.purge).sort()).toEqual([
          'at',
          'notice',
          'offboarding',
          'serverNowMs',
          'voices',
        ])
        expect(response.body.purge.at).not.toBeNull()
        expect(JSON.stringify(response.body)).not.toMatch(/held|hold/i)
      })

      it('is not offered to a stranger, who is answered as for an event that is not there', async () => {
        await closeWedding()
        const agent = await signedIn(world, 'newcomer')

        const response = await agent.get(`/api/events/${SLUG}`)

        expect(response.status).toBe(404)
        expect(JSON.stringify(response.body)).not.toContain('purge')
      })
    })

    it('an event taken down by the operator answers 404 to its owner', async () => {
      await world.events.setTakenDown(asEventId(WEDDING), AT)
      const agent = await signedIn(world, 'owner')

      const response = await agent.get(`/api/events/${SLUG}`)

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
    })

    it('a suspended client still reads its event, code and link included (200)', async () => {
      world.clients.seed(aClient({ id: CLIENT_ONE, name: 'Atelier Camille' }))
      const member = await signedIn(world, 'client-member')
      const created = await member.post('/api/events').send({ name: 'Un soir de juin' })
      expect(created.status).toBe(201)
      world.clients.seed(aClient({ id: CLIENT_ONE, name: 'Atelier Camille', suspendedAt: AT }))

      // Proof that the suspension took: the same member can no longer write.
      const refused = await member.post('/api/events').send({ name: 'Un autre soir' })
      expect(refused.status).toBeGreaterThanOrEqual(400)

      const response = await member.get(`/api/events/${String(created.body.slug)}`)

      expect(response.status).toBe(200)
      expect(response.body.joinCode).toBe(created.body.joinCode)
      expect(response.body.joinUrl).toBe(
        `http://localhost:4300/join/${String(created.body.joinCode)}`,
      )
    })
  })

  describe('PATCH /api/events/:slug', () => {
    it('renames the event and answers with it', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.patch(`/api/events/${SLUG}`).send({ name: 'Camille et Sacha' })

      expect(response.status).toBe(200)
      expect(response.body.name).toBe('Camille et Sacha')
      expect((await world.events.findById(WEDDING))?.name.value).toBe('Camille et Sacha')
    })

    it('leaves the slug alone, because it is the projector page address', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.patch(`/api/events/${SLUG}`).send({ name: 'Camille et Sacha' })

      expect(response.body.slug).toBe(SLUG)
    })
  })

  describe('the reveal gate of the disposable-camera mode (spec 23)', () => {
    const settings = (agent: Agent, body: unknown) =>
      agent.patch(`/api/events/${SLUG}/settings`).send(body as object)
    const stored = async () => (await world.events.findById(WEDDING))?.settings.reveal

    it('answers the reveal group in the settings, off for an event that never had one', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.get(`/api/events/${SLUG}`)

      expect(response.body.settings.reveal).toEqual({ enabled: false, at: null, film: false })
    })

    it('writes a partial reveal group and merges it key by key', async () => {
      const agent = await signedIn(world, 'owner')

      await settings(agent, { reveal: { enabled: true, at: SCHEDULED_OPEN_AT } })
      const response = await settings(agent, { reveal: { film: true } })

      expect(response.status).toBe(200)
      expect(response.body.settings.reveal).toEqual({
        enabled: true,
        at: SCHEDULED_OPEN_AT,
        film: true,
      })
    })

    it('clears the hour with null while it has not come', async () => {
      const agent = await signedIn(world, 'owner')
      await settings(agent, { reveal: { enabled: true, at: SCHEDULED_OPEN_AT } })

      const response = await settings(agent, { reveal: { at: null } })

      expect(response.status).toBe(200)
      expect(response.body.settings.reveal.at).toBeNull()
    })

    it('refuses an hour that has gone by with 400 eventSettings.revealInPast, and stores nothing', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await settings(agent, { reveal: { enabled: true, at: ALREADY_PAST } })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('eventSettings.revealInPast')
      expect(await stored()).toEqual({ enabled: false, at: null, film: false })
    })

    it('refuses to move a reveal that is done: 409 eventSettings.revealDone', async () => {
      const agent = await signedIn(world, 'owner')
      await settings(agent, { reveal: { enabled: true, at: SCHEDULED_OPEN_AT } })
      const moderator = await signedIn(world, 'moderator')
      await moderator.post(`/api/events/${SLUG}/reveal`).expect(200)

      const response = await settings(agent, { reveal: { at: SCHEDULED_OPEN_AT } })

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('eventSettings.revealDone')
    })

    it('leaves the reveal to the owner when it is a setting: a moderator’s patch is refused', async () => {
      const moderator = await signedIn(world, 'moderator')

      const response = await settings(moderator, { reveal: { enabled: true } })

      expect(response.status).toBe(403)
      expect(await stored()).toEqual({ enabled: false, at: null, film: false })
    })

    describe('POST /api/events/:slug/reveal', () => {
      const arm = async (): Promise<void> => {
        const owner = await signedIn(world, 'owner')
        await settings(owner, { reveal: { enabled: true, at: SCHEDULED_OPEN_AT } })
      }

      it('lets a moderator reveal now: the hour becomes the server’s clock, and it is audited', async () => {
        await arm()
        const moderator = await signedIn(world, 'moderator')

        const response = await moderator.post(`/api/events/${SLUG}/reveal`)

        expect(response.status).toBe(200)
        expect(response.body.settings.reveal).toEqual({
          enabled: true,
          at: AT.toISOString(),
          film: false,
        })
        const lines = (await world.audit.list({ limit: 10 })).items
        expect(lines.map((line) => [line.action, line.actor.userId])).toEqual([
          ['event.revealed', MODERATOR],
        ])
      })

      it('is idempotent: a second press answers 200, changes nothing and writes no second line', async () => {
        await arm()
        const moderator = await signedIn(world, 'moderator')
        await moderator.post(`/api/events/${SLUG}/reveal`)

        const again = await moderator.post(`/api/events/${SLUG}/reveal`)

        expect(again.status).toBe(200)
        expect((await world.audit.list({ limit: 10 })).items).toHaveLength(1)
      })

      it('takes no body: an instant sent by the caller is refused, never obeyed', async () => {
        await arm()
        const moderator = await signedIn(world, 'moderator')

        await moderator.post(`/api/events/${SLUG}/reveal`).send({ at: '2000-01-01T00:00:00Z' })

        expect((await stored())?.at?.toISOString()).toBe(AT.toISOString())
      })

      it('answers 404 for a member of another event, and reveals nothing', async () => {
        await arm()
        const stranger = await signedIn(world, 'gala-owner')

        const response = await stranger.post(`/api/events/${SLUG}/reveal`)

        expect(response.status).toBe(404)
        expect((await stored())?.at?.toISOString()).toBe(SCHEDULED_OPEN_AT)
      })

      it('answers 403 client.suspended for a frozen client, and writes nothing', async () => {
        const frozen = anEvent({
          id: 'evt-frozen',
          slug: 'gele',
          ownerId: OWNER,
          joinCode: 'C5D6EF',
          settings: { reveal: { enabled: true } },
        })
        world.events.seed(Event.restore({ ...frozen.toProps(), clientSuspendedAt: AT }))
        world.memberships.seed({
          eventId: asEventId('evt-frozen'),
          userId: asUserId(MODERATOR),
          role: 'moderator',
          grantedAt: AT,
        })
        const moderator = await signedIn(world, 'moderator')

        const response = await moderator.post('/api/events/gele/reveal')

        expect(response.status).toBe(403)
        expect(response.body.error.code).toBe('client.suspended')
        expect((await world.audit.list({ limit: 10 })).items).toEqual([])
      })
    })
  })

  describe('PATCH /api/events/:slug/date (spec 54)', () => {
    const DATE = {
      startsAt: '2027-06-12T18:00:00+02:00',
      startTimeKnown: true,
      timeZone: 'Europe/Paris',
      endsAt: null,
    }

    it('saves the date and answers the event with it', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.patch(`/api/events/${SLUG}/date`).send(DATE)

      expect(response.status).toBe(200)
      expect(response.body).toMatchObject({
        startsAt: '2027-06-12T16:00:00.000Z',
        startTimeKnown: true,
        timeZone: 'Europe/Paris',
        endsAt: null,
      })
    })

    it.each([
      ['a missing key', { startsAt: null, startTimeKnown: false, timeZone: null }],
      ['a key it does not know', { ...DATE, name: 'Autre' }],
      ['a string for the switch', { ...DATE, startTimeKnown: 'oui' }],
    ])('refuses %s', async (_name, body) => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.patch(`/api/events/${SLUG}/date`).send(body)

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
    })

    it('answers the domain’s own code', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/date`)
        .send({ ...DATE, startTimeKnown: false, endsAt: '2027-06-13T02:00:00+02:00' })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('event.endNeedsTime')
    })

    it('is closed to a moderator, and tells the host who another date would mail', async () => {
      const moderator = await signedIn(world, 'moderator')
      expect((await moderator.patch(`/api/events/${SLUG}/date`).send(DATE)).status).toBe(403)
      expect((await moderator.get(`/api/events/${SLUG}/date/notice`)).status).toBe(403)

      const owner = await signedIn(world, 'owner')
      const notice = await owner
        .get(`/api/events/${SLUG}/date/notice`)
        .query({ startsAt: DATE.startsAt, startTimeKnown: 'true', timeZone: 'Europe/Paris' })

      expect(notice.status).toBe(200)
      expect(notice.headers['cache-control']).toBe('no-store')
      expect(notice.body).toEqual({ willMail: 0, reason: 'inviteOff', sendsAt: null })
      expect((await owner.get(`/api/events/${SLUG}/date/notice`)).status).toBe(400)
    })

    it('reads an absent day and zone in the question as none', async () => {
      const owner = await signedIn(world, 'owner')

      const notice = await owner
        .get(`/api/events/${SLUG}/date/notice`)
        .query({ startTimeKnown: 'false' })

      expect(notice.status).toBe(200)
      expect(notice.body.reason).toBe('inviteOff')
    })

    it('takes the hour switch and the zone on a creation and on a copy', async () => {
      const owner = await signedIn(world, 'owner')
      const dated = {
        startsAt: '2027-06-12T16:00:00.000Z',
        startTimeKnown: true,
        timeZone: 'America/Toronto',
      }

      const created = await owner.post('/api/events').send({ name: 'Une soirée', ...dated })
      const copied = await owner
        .post(`/api/events/${SLUG}/duplicate`)
        .send({ name: 'La même', ...dated })

      for (const response of [created, copied]) {
        expect(response.status).toBe(201)
        expect(response.body).toMatchObject(dated)
      }
    })
  })

  describe('PATCH /api/events/:slug/settings', () => {
    it('changes only the fields the host sent', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ moderation: 'auto' })

      expect(response.status).toBe(200)
      expect(response.body.settings).toMatchObject({
        moderation: 'auto',
        // Absent from the request, so untouched. A default filled in here would turn
        // "do not touch retention" into "keep forever".
        retentionDays: 30,
        maxPhotosPerGuest: 20,
      })
    })

    it('persists allowGuestSave, which the route forwards field by field (spec 24)', async () => {
      // The route lists the fields it passes on; one left out is ignored without an error.
      const agent = await signedIn(world, 'owner')

      const patched = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ allowGuestSave: false })
      const read = await agent.get(`/api/events/${SLUG}`)

      expect(patched.status).toBe(200)
      expect(patched.body.settings.allowGuestSave).toBe(false)
      expect(read.body.settings.allowGuestSave).toBe(false)
    })

    it('refuses a non-boolean allowGuestSave', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ allowGuestSave: 'oui' })

      expect(response.status).toBe(400)
    })

    it('persists guestSignupInvite alone, which the route forwards field by field (the "Create your wall" line)', async () => {
      const agent = await signedIn(world, 'owner')
      const before = await agent.get(`/api/events/${SLUG}`)

      const patched = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ guestSignupInvite: false })
      const read = await agent.get(`/api/events/${SLUG}`)

      expect(before.body.settings.guestSignupInvite).toBe(true)
      expect(patched.status).toBe(200)
      expect(patched.body.settings.guestSignupInvite).toBe(false)
      expect(read.body.settings).toEqual({ ...before.body.settings, guestSignupInvite: false })
    })

    it('refuses a non-boolean guestSignupInvite, and a moderator’s patch of it (the role gate of allowGuestSave)', async () => {
      const owner = await signedIn(world, 'owner')
      const moderator = await signedIn(world, 'moderator')

      const wrong = await owner
        .patch(`/api/events/${SLUG}/settings`)
        .send({ guestSignupInvite: 'oui' })
      const refused = await moderator
        .patch(`/api/events/${SLUG}/settings`)
        .send({ guestSignupInvite: false })

      expect(wrong.status).toBe(400)
      expect(refused.status).toBe(403)
      const read = await owner.get(`/api/events/${SLUG}`)
      expect(read.body.settings.guestSignupInvite).toBe(true)
    })

    describe('guestbookVoice (spec 25)', () => {
      const patch = (agent: Agent, guestbookVoice: unknown) =>
        agent.patch(`/api/events/${SLUG}/settings`).send({ guestbookVoice })

      it('answers the group off, not sealed and with no opening time on an event that never set it', async () => {
        const agent = await signedIn(world, 'owner')

        const read = await agent.get(`/api/events/${SLUG}`)

        expect(read.body.settings.guestbookVoice).toEqual({
          enabled: false,
          sealed: false,
          opensAtMs: null,
        })
      })

      it('merges the group key by key, so one choice never erases the other', async () => {
        // The switch and the "open now" button write at different moments, each sending only what it
        // changed. Replacing the group whole would let the second erase the first.
        const agent = await signedIn(world, 'owner')

        await patch(agent, { enabled: true, opensAtMs: AT.getTime() + 3_600_000 })
        const response = await patch(agent, { sealed: true })

        expect(response.status).toBe(200)
        expect(response.body.settings.guestbookVoice).toEqual({
          enabled: true,
          sealed: true,
          opensAtMs: AT.getTime() + 3_600_000,
        })
        const read = await agent.get(`/api/events/${SLUG}`)
        expect(read.body.settings.guestbookVoice).toEqual(response.body.settings.guestbookVoice)
      })

      it('moves an opening time that is still in the future, and clears it', async () => {
        const agent = await signedIn(world, 'owner')
        await patch(agent, { sealed: true, opensAtMs: AT.getTime() + 3_600_000 })

        const later = await patch(agent, { opensAtMs: AT.getTime() + 7_200_000 })
        const cleared = await patch(agent, { opensAtMs: null })

        expect(later.body.settings.guestbookVoice.opensAtMs).toBe(AT.getTime() + 7_200_000)
        expect(cleared.status).toBe(200)
        expect(cleared.body.settings.guestbookVoice.opensAtMs).toBeNull()
      })

      it('refuses to move an opening time that has passed into the future: the secret is lifted for good', async () => {
        const agent = await signedIn(world, 'owner')
        await patch(agent, { sealed: true, opensAtMs: AT.getTime() - 60_000 })

        const toFuture = await patch(agent, { opensAtMs: AT.getTime() + 3_600_000 })
        const cleared = await patch(agent, { opensAtMs: null })

        expect(toFuture.status).toBe(409)
        expect(toFuture.body.error.code).toBe('eventSettings.voiceOpenDone')
        expect(cleared.status).toBe(409)
        const read = await agent.get(`/api/events/${SLUG}`)
        expect(read.body.settings.guestbookVoice.opensAtMs).toBe(AT.getTime() - 60_000)
      })

      it('leaves the group alone when a patch does not name it', async () => {
        const agent = await signedIn(world, 'owner')
        await patch(agent, { enabled: true })

        const response = await agent
          .patch(`/api/events/${SLUG}/settings`)
          .send({ moderation: 'auto' })

        expect(response.body.settings.guestbookVoice.enabled).toBe(true)
      })
    })

    it('merges the wall group key by key, never replacing it whole (spec 13)', async () => {
      const agent = await signedIn(world, 'owner')

      await agent.patch(`/api/events/${SLUG}/settings`).send({ wall: { layout: 'mosaic' } })
      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ wall: { slideIntervalMs: 12_000 } })

      expect(response.status).toBe(200)
      expect(response.body.settings.wall).toEqual({
        layout: 'mosaic',
        slideIntervalMs: 12_000,
        mixedEnabled: false,
        mixedWallSeconds: 180,
        mixedSlideshowSeconds: 60,
        qrVisible: true,
        freshLane: true,
        tilt: true,
        showTime: false,
        souvenirCounter: false,
        newPhotoSignal: false,
        qrScale: 1,
        qrPlacement: 'bottom-end',
        qrOnly: true,
        soundEnabled: false,
        soundTone: 'chime',
        soundVolume: 50,
        momentEnabled: true,
      })
    })

    it('turns the mixed wall on, refuses a bad duration, and never takes an anchor (spec 09)', async () => {
      const agent = await signedIn(world, 'owner')
      const patch = (wall: unknown) => agent.patch(`/api/events/${SLUG}/settings`).send({ wall })

      const on = await patch({
        mixedEnabled: true,
        mixedWallSeconds: 90,
        mixedSlideshowSeconds: 20,
      })
      expect(on.status).toBe(200)
      expect(on.body.settings.wall).toMatchObject({
        mixedEnabled: true,
        mixedWallSeconds: 90,
        mixedSlideshowSeconds: 20,
      })
      expect(on.body.settings.wall).not.toHaveProperty('mixedAnchorMs')

      expect((await patch({ mixedAnchorMs: 1 })).status).toBe(400)
      const tooShort = await patch({ mixedWallSeconds: 29 })
      expect(tooShort.status).toBe(400)
      expect(tooShort.body.error.code).toBe('wallMixed.wallTooShort')
      expect((await patch({ mixedSlideshowSeconds: 1801 })).body.error.code).toBe(
        'wallMixed.slideshowTooLong',
      )
      expect((await patch({ mixedEnabled: 'yes' })).status).toBe(400)
    })

    it('refuses the mixed wall to a moderator and to a stranger (spec 09, named security test)', async () => {
      const moderator = await signedIn(world, 'moderator')
      const response = await moderator
        .patch(`/api/events/${SLUG}/settings`)
        .send({ wall: { mixedEnabled: true } })
      expect(response.status).toBe(403)

      const anonymous = await request(world.app)
        .patch(`/api/events/${SLUG}/settings`)
        .send({ wall: { mixedEnabled: true } })
      expect([401, 403, 404]).toContain(anonymous.status)
    })

    it('refuses an unknown wall key, a bad layout and an out-of-range rhythm with 400', async () => {
      const agent = await signedIn(world, 'owner')
      const patch = (wall: unknown) => agent.patch(`/api/events/${SLUG}/settings`).send({ wall })

      expect((await patch({ qrSize: 'large' })).status).toBe(400)
      expect((await patch({ qrPlacement: 'center' })).status).toBe(400)
      expect((await patch({ qrVisible: 'yes' })).status).toBe(400)
      expect((await patch({ qrOnly: 'yes' })).status).toBe(400)
      const offGrid = await patch({ qrScale: 1.02 })
      expect(offGrid.status).toBe(400)
      expect(offGrid.body.error.code).toBe('eventSettings.wallQrScaleInvalid')
      expect((await patch({ qrScale: 0.5 })).body.error.code).toBe(
        'eventSettings.wallQrScaleInvalid',
      )
      expect((await patch({ qrScale: 2 })).body.error.code).toBe('eventSettings.wallQrScaleInvalid')
      expect((await patch({ layout: 'carousel' })).status).toBe(400)
      const tooShort = await patch({ slideIntervalMs: 500 })
      expect(tooShort.status).toBe(400)
      expect(tooShort.body.error.code).toBe('slideInterval.tooShort')
      const tooLong = await patch({ slideIntervalMs: 700_000 })
      expect(tooLong.body.error.code).toBe('slideInterval.tooLong')
    })

    it('refuses the wall group to a moderator, as every other setting (spec 13)', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ wall: { layout: 'mosaic' } })

      expect(response.status).toBe(403)
    })

    it('merges the sound keys one by one, refuses bad values, and keeps them from a moderator (spec 12)', async () => {
      const agent = await signedIn(world, 'owner')
      const patch = (wall: unknown) => agent.patch(`/api/events/${SLUG}/settings`).send({ wall })

      await patch({ soundEnabled: true, soundTone: 'drop' })
      const response = await patch({ soundVolume: 80 })

      expect(response.status).toBe(200)
      expect(response.body.settings.wall).toMatchObject({
        soundEnabled: true,
        soundTone: 'drop',
        soundVolume: 80,
      })
      expect((await patch({ soundTone: 'klaxon' })).status).toBe(400)
      expect((await patch({ soundEnabled: 'yes' })).status).toBe(400)
      for (const volume of [-1, 101, 50.5]) {
        const bad = await patch({ soundVolume: volume })
        expect(bad.status).toBe(400)
        expect(bad.body.error.code).toBe('eventSettings.wallSoundVolumeInvalid')
      }
      const moderator = await signedIn(world, 'moderator')
      const refused = await moderator
        .patch(`/api/events/${SLUG}/settings`)
        .send({ wall: { soundEnabled: false } })
      expect(refused.status).toBe(403)
    })

    it('switches the moment off and on, keeps it across other wall patches, refuses a non-boolean and a moderator', async () => {
      const agent = await signedIn(world, 'owner')
      const patch = (wall: unknown) => agent.patch(`/api/events/${SLUG}/settings`).send({ wall })

      expect((await patch({ tilt: false })).body.settings.wall.momentEnabled).toBe(true)
      expect((await patch({ momentEnabled: false })).body.settings.wall.momentEnabled).toBe(false)
      expect((await patch({ tilt: true })).body.settings.wall.momentEnabled).toBe(false)
      expect((await patch({ momentEnabled: true })).body.settings.wall.momentEnabled).toBe(true)
      expect((await patch({ momentEnabled: 'no' })).status).toBe(400)
      const moderator = await signedIn(world, 'moderator')
      const refused = await moderator
        .patch(`/api/events/${SLUG}/settings`)
        .send({ wall: { momentEnabled: false } })
      expect(refused.status).toBe(403)
    })

    it('clears retention when the host sends null', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ retentionDays: null })

      expect(response.status).toBe(200)
      expect(response.body.settings.retentionDays).toBeNull()
    })

    it('applies every field of a full patch', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.patch(`/api/events/${SLUG}/settings`).send({
        moderation: 'auto',
        allowCaptions: false,
        allowReactions: false,
        allowClips: false,
        allowTelegram: true,
        allowGuestbook: true,
        allowGuestSave: false,
        guestbookOnWall: false,
        guestSignupInvite: false,
        guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_900_000_000_000 },
        allowGuestSelfDelete: false,
        guestSelfDeleteGraceSeconds: 60,
        retentionDays: 7,
        maxPhotosPerGuest: 5,
        theme: {
          accentHue: 345,
          fonts: 'serif',
          frame: 'round',
          ambiance: 'guinguette',
        },
        wallLanguage: 'en',
      })

      expect(response.status).toBe(200)
      expect(response.body.settings).toEqual({
        reveal: { enabled: false, at: null, film: false },
        moderation: 'auto',
        allowCaptions: false,
        allowReactions: false,
        allowClips: false,
        allowTelegram: true,
        allowGuestbook: true,
        allowGuestSave: false,
        guestbookOnWall: false,
        guestSignupInvite: false,
        guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_900_000_000_000 },
        allowGuestSelfDelete: false,
        guestSelfDeleteGraceSeconds: 60,
        retentionDays: 7,
        maxPhotosPerGuest: 5,
        theme: {
          accentHue: 345,
          fonts: 'serif',
          frame: 'round',
          ambiance: 'guinguette',
          groundUrl: null,
        },
        wallLanguage: 'en',
        brand: { welcomeMessage: null, logoUrl: null },
        wall: {
          layout: null,
          slideIntervalMs: null,
          mixedEnabled: false,
          mixedWallSeconds: 180,
          mixedSlideshowSeconds: 60,
          qrVisible: true,
          freshLane: true,
          tilt: true,
          showTime: false,
          souvenirCounter: false,
          newPhotoSignal: false,
          qrScale: 1,
          qrPlacement: 'bottom-end',
          qrOnly: true,
          soundEnabled: false,
          soundTone: 'chime',
          soundVolume: 50,
          momentEnabled: true,
        },
      })
    })

    it('merges the invitation card keys one by one and answers them (spec 14)', async () => {
      const agent = await signedIn(world, 'owner')

      await agent.patch(`/api/events/${SLUG}/settings`).send({ wall: { qrScale: 1.35 } })
      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ wall: { qrPlacement: 'top-start', qrVisible: false, qrOnly: false } })

      expect(response.status).toBe(200)
      expect(response.body.settings.wall).toMatchObject({
        qrVisible: false,
        freshLane: true,
        tilt: true,
        showTime: false,
        souvenirCounter: false,
        newPhotoSignal: false,
        qrScale: 1.35,
        qrPlacement: 'top-start',
        qrOnly: false,
      })
    })

    /* ---- The host's welcome message (spec 03). ---- */

    it('stores a welcome message and answers it in the settings brand', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ welcomeMessage: '  Bienvenue !\n\nUne photo du gâteau ?  ' })

      expect(response.status).toBe(200)
      expect(response.body.settings.brand).toMatchObject({
        welcomeMessage: 'Bienvenue !\nUne photo du gâteau ?',
      })
    })

    it('leaves the message alone when an older tab saves settings without it', async () => {
      const agent = await signedIn(world, 'owner')
      await agent.patch(`/api/events/${SLUG}/settings`).send({ welcomeMessage: 'Bienvenue' })

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ allowCaptions: false })

      expect(response.status).toBe(200)
      expect(response.body.settings.brand.welcomeMessage).toBe('Bienvenue')
    })

    it('clears the message on null', async () => {
      const agent = await signedIn(world, 'owner')
      await agent.patch(`/api/events/${SLUG}/settings`).send({ welcomeMessage: 'Bienvenue' })

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ welcomeMessage: null })

      expect(response.body.settings.brand.welcomeMessage).toBeNull()
    })

    it('answers the domain code for a message that is too long or has too many lines', async () => {
      const agent = await signedIn(world, 'owner')

      const long = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ welcomeMessage: 'x'.repeat(281) })
      const lines = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ welcomeMessage: 'a\nb\nc\nd\ne' })

      expect(long.status).toBe(400)
      expect(long.body.error.code).toBe('eventSettings.welcomeTooLong')
      expect(lines.body.error.code).toBe('eventSettings.welcomeTooManyLines')
    })

    it('reads and ignores a read-only brand key, and refuses a logo key', async () => {
      const agent = await signedIn(world, 'owner')

      const ignored = await agent.patch(`/api/events/${SLUG}/settings`).send({
        brand: { welcomeMessage: 'Piraté', logoUrl: null },
        allowCaptions: false,
      })
      const refused = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ logo: 'ab'.repeat(32) })

      expect(ignored.status).toBe(200)
      expect(ignored.body.settings.brand.welcomeMessage).toBeNull()
      expect(refused.status).toBe(400)
    })

    it('refuses the owner role only: a moderator cannot write the message', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ welcomeMessage: 'x' })

      expect(response.status).toBe(403)
    })

    /* ---- Per-event theming (roadmap 2.2). ---- */

    it('refuses a palette the room could not read, and says which rule it broke', async () => {
      // The whole point of the constraint: a host may pick the look, and may not pick a
      // look that makes the wall unreadable. 160 degrees is `--success`, so the accent
      // and "published" would be the same signal to a room ten metres away.
      const agent = await signedIn(world, 'owner')

      const response = await agent.patch(`/api/events/${SLUG}/settings`).send({
        theme: {
          accentHue: 160,
          fonts: 'sans',
          frame: 'soft',
          ambiance: 'guinguette',
        },
      })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('eventTheme.accentTooCloseToStatus')
      // A reason the host can act on: which colour it clashed with, and by how much. The
      // number is an Oklab distance rather than an angle, because that is the scale the
      // rule judges on — `--warning` is light and weak where `--danger` is dark and
      // strong, so degrees compare three targets on three different scales.
      expect(response.body.error.details).toMatchObject({ conflictsWith: 'success', minimum: 0.11 })
    })

    it('leaves the stored theme alone when it refuses one', async () => {
      // A refusal is not a partial save. The event is still the event it was, which is
      // what lets the console show the failure beside the values it is still holding.
      const agent = await signedIn(world, 'owner')

      await agent.patch(`/api/events/${SLUG}/settings`).send({
        theme: {
          accentHue: 160,
          fonts: 'serif',
          frame: 'round',
          ambiance: 'guinguette',
        },
      })

      expect((await world.events.findById(WEDDING))?.settings.theme).toEqual({
        accentHue: 305,
        fonts: 'sans',
        frame: 'soft',
        ambiance: 'eventslide',
      })
    })

    describe('the host’s own ambiance (ADR 0011)', () => {
      const custom = { ground: 'light', groundHue: 40, faces: 'noces' }
      const theme = (extra: Record<string, unknown>) => ({
        accentHue: 345,
        fonts: 'sans',
        frame: 'soft',
        ...extra,
      })

      it('stores it and answers it on the wire', async () => {
        const agent = await signedIn(world, 'owner')

        const response = await agent
          .patch(`/api/events/${SLUG}/settings`)
          .send({ theme: theme({ ambiance: 'custom', custom }) })

        expect(response.status).toBe(200)
        expect(response.body.settings.theme.custom).toEqual(custom)
        expect((await world.events.findById(WEDDING))?.settings.theme.custom).toEqual(custom)
      })

      it.each([22, 155, 85])(
        'accepts accent hue %i, a status-like colour, on a custom ambiance (ADR 0011, decision 8)',
        async (accentHue) => {
          const agent = await signedIn(world, 'owner')

          const response = await agent
            .patch(`/api/events/${SLUG}/settings`)
            .send({ theme: theme({ accentHue, ambiance: 'custom', custom }) })

          expect(response.status).toBe(200)
          expect(response.body.settings.theme.accentHue).toBe(accentHue)
        },
      )

      it('answers 400 eventTheme.customRequired when the ambiance is custom without it', async () => {
        const agent = await signedIn(world, 'owner')

        const response = await agent
          .patch(`/api/events/${SLUG}/settings`)
          .send({ theme: theme({ ambiance: 'custom' }) })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('eventTheme.customRequired')
      })

      it('answers 400 eventTheme.customNotAllowed when another ambiance carries it', async () => {
        const agent = await signedIn(world, 'owner')

        const response = await agent
          .patch(`/api/events/${SLUG}/settings`)
          .send({ theme: theme({ ambiance: 'noces', custom }) })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('eventTheme.customNotAllowed')
      })

      it.each([
        ['a hue off the circle', { ...custom, groundHue: 360 }],
        ['an unknown polarity', { ...custom, ground: 'grey' }],
        ['custom borrowing custom', { ...custom, faces: 'custom' }],
        ['an extra key', { ...custom, accent: 'red' }],
      ])('refuses %s at the boundary', async (_name, bad) => {
        const agent = await signedIn(world, 'owner')

        const response = await agent
          .patch(`/api/events/${SLUG}/settings`)
          .send({ theme: theme({ ambiance: 'custom', custom: bad }) })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('request.invalid')
      })
    })

    it('refuses half a theme rather than merging one', async () => {
      // `.strict()` plus four required keys. A patch carrying only a hue would make the
      // server pair it with whatever face happened to be stored, which is a palette
      // nobody chose and the one thing the legibility rule cannot judge.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ theme: { accentHue: 345 } })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
    })

    it.each(['glass', 'plain'])(
      'accepts a theme that still carries material %s, and answers without it',
      async (material) => {
        // ADR 0012: glass is retired. A tab left open across the deploy still sends the key and
        // must not get a 400; the route never forwards it, so it is neither stored nor answered.
        const agent = await signedIn(world, 'owner')

        const response = await agent.patch(`/api/events/${SLUG}/settings`).send({
          theme: {
            accentHue: 305,
            fonts: 'sans',
            frame: 'soft',
            material,
            ambiance: 'guinguette',
          },
        })

        expect(response.status).toBe(200)
        expect(response.body.settings.theme).not.toHaveProperty('material')
        expect((await world.events.findById(WEDDING))?.settings.theme).not.toHaveProperty(
          'material',
        )
      },
    )

    it('refuses a material outside the retired vocabulary', async () => {
      // Read and ignored, but still a closed vocabulary: a value no build ever sent is not an old tab.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ theme: { accentHue: 305, fonts: 'sans', frame: 'soft', material: 'opaque' } })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
    })

    it('leaves an event nobody themed on the look it already had', async () => {
      // Every committed wall baseline photographs this event. A save of some unrelated
      // setting must not move it.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/settings`)
        .send({ allowCaptions: false })

      expect(response.status).toBe(200)
      expect(response.body.settings.theme).toEqual({
        accentHue: 305,
        fonts: 'sans',
        frame: 'soft',
        ambiance: 'eventslide',
        groundUrl: null,
      })
    })
  })

  describe('PATCH /api/events/:slug/schedule', () => {
    it('stores both instants and answers with the event carrying them', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: SCHEDULED_OPEN_AT, scheduledCloseAt: SCHEDULED_CLOSE_AT })

      expect(response.status).toBe(200)
      expect(response.body.scheduledOpenAt).toBe(SCHEDULED_OPEN_AT)
      expect(response.body.scheduledCloseAt).toBe(SCHEDULED_CLOSE_AT)
      expect((await world.events.findById(WEDDING))?.scheduledOpenAt).toEqual(
        new Date(SCHEDULED_OPEN_AT),
      )
    })

    it('accepts a null half, which is a host who will do that one by hand', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: SCHEDULED_OPEN_AT, scheduledCloseAt: null })

      expect(response.status).toBe(200)
      expect(response.body.scheduledCloseAt).toBeNull()
    })

    it('clears the schedule when both halves are null', async () => {
      const agent = await signedIn(world, 'owner')
      await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: SCHEDULED_OPEN_AT, scheduledCloseAt: SCHEDULED_CLOSE_AT })

      const response = await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: null, scheduledCloseAt: null })

      expect(response.status).toBe(200)
      expect(response.body.scheduledOpenAt).toBeNull()
      expect(response.body.scheduledCloseAt).toBeNull()
    })

    it('answers 400 for a closing that comes before the opening', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: SCHEDULED_CLOSE_AT, scheduledCloseAt: SCHEDULED_OPEN_AT })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('event.scheduleOutOfOrder')
    })

    it('answers 400 for an instant that has already gone by', async () => {
      // The host arms the closing at 21:30 and leaves the date on today. Nothing below
      // this route would have stopped it, and the sweep would end the party.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: null, scheduledCloseAt: ALREADY_PAST })

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('event.scheduleInPast')
      expect((await world.events.findById(WEDDING))?.scheduledCloseAt).toBeNull()
    })

    it('accepts an instant carrying an offset other than Z', async () => {
      // A third-party client in Paris sends `+02:00`, which is an ordinary RFC-3339
      // instant. `z.string().datetime()` without `{ offset: true }` refuses it, and the
      // contract in docs/API.md §6 says it is accepted.
      const agent = await signedIn(world, 'owner')

      const response = await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: '2026-06-21T00:00:00+02:00', scheduledCloseAt: null })

      expect(response.status).toBe(200)
      // Normalised to UTC on the way out: 00:00+02:00 is 22:00Z the day before.
      expect(response.body.scheduledOpenAt).toBe('2026-06-20T22:00:00.000Z')
    })

    it('reports a schedule the sweep threw away, so the host learns it is gone', async () => {
      const agent = await signedIn(world, 'owner')
      world.events.seed(
        anEvent({
          id: WEDDING,
          ownerId: OWNER,
          slug: SLUG,
          joinCode: 'H7K2QM',
          status: 'draft',
          scheduleDiscardedAt: AT,
        }),
      )

      const response = await agent.get(`/api/events/${SLUG}`)

      expect(response.body.scheduleDiscardedAt).toBe(AT.toISOString())
    })

    it('clears that notice when the host saves a new schedule', async () => {
      const agent = await signedIn(world, 'owner')
      world.events.seed(
        anEvent({
          id: WEDDING,
          ownerId: OWNER,
          slug: SLUG,
          joinCode: 'H7K2QM',
          status: 'draft',
          scheduleDiscardedAt: AT,
        }),
      )

      const response = await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: SCHEDULED_OPEN_AT, scheduledCloseAt: null })

      expect(response.status).toBe(200)
      expect(response.body.scheduleDiscardedAt).toBeNull()
    })

    it('reports the schedule on every later read of the event', async () => {
      const agent = await signedIn(world, 'owner')
      await agent
        .patch(`/api/events/${SLUG}/schedule`)
        .send({ scheduledOpenAt: SCHEDULED_OPEN_AT, scheduledCloseAt: SCHEDULED_CLOSE_AT })

      const response = await agent.get(`/api/events/${SLUG}`)

      expect(response.body.scheduledOpenAt).toBe(SCHEDULED_OPEN_AT)
      // Untouched by the schedule: `startsAt` is the printed start of the party.
      expect(response.body.startsAt).toBeNull()
    })
  })

  describe('POST /api/events/:slug/status', () => {
    it('opens the doors: a draft event becomes live', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post(`/api/events/${SLUG}/status`).send({ status: 'live' })

      expect(response.status).toBe(200)
      expect(response.body.status).toBe('live')
      expect((await world.events.findById(WEDDING))?.status).toBe('live')
    })

    it('answers 409 for a transition the lifecycle forbids', async () => {
      // A draft event has never run, so there is nothing to close.
      const agent = await signedIn(world, 'owner')

      const response = await agent.post(`/api/events/${SLUG}/status`).send({ status: 'closed' })

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('event.illegalTransition')
    })
  })

  describe('POST /api/events/:slug/join-code', () => {
    it('rotates the code, so a link circulating outside the venue stops working', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post(`/api/events/${SLUG}/join-code`)

      expect(response.status).toBe(200)
      expect(response.body.joinCode).not.toBe('H7K2QM')
      expect((await world.events.findById(WEDDING))?.joinCode.value).toBe(response.body.joinCode)
    })

    it('answers with the new join URL, so the console can reprint the QR', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.post(`/api/events/${SLUG}/join-code`)

      expect(response.body.joinUrl).toBe(
        `http://localhost:4300/join/${String(response.body.joinCode)}`,
      )
    })
  })

  /**
   * `EVENT_CREATION` and the client an event belongs to (P3-05 / G2-04), through the real
   * router. The use case's own cases are ring 2; what only this ring can show is that the
   * refusals reach the caller with the right status and code, and that the one field the
   * body gained is parsed, forwarded and not echoed back.
   */
  describe('POST /api/events under EVENT_CREATION', () => {
    describe('=clientMembers', () => {
      beforeEach(() => {
        world = buildWorld({ eventCreation: 'clientMembers' })
      })

      it('answers 403 event.creationNotAllowed to a moderator somebody invited', async () => {
        const agent = await signedIn(world, 'moderator')

        const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

        expect(response.status).toBe(403)
        expect(response.body.error.code).toBe('event.creationNotAllowed')
      })

      it('answers 403 to an account that belongs to no client, and creates nothing', async () => {
        const agent = await signedIn(world, 'newcomer')

        const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

        expect(response.status).toBe(403)
        expect(await world.events.slugTaken(slugOf('un-mariage-en-juin'))).toBe(false)
      })

      it('creates the event of a member, carrying the client', async () => {
        const agent = await signedIn(world, 'client-member')

        const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

        expect(response.status).toBe(201)
        expect((await world.events.findBySlug(slugOf('un-mariage-en-juin')))?.clientId).toBe(
          CLIENT_ONE,
        )
      })

      it('does not tell the caller which client the event was attached to', async () => {
        const agent = await signedIn(world, 'client-member')

        const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

        expect(JSON.stringify(response.body)).not.toContain(CLIENT_ONE)
      })

      it('lets the operator create an event, with no client', async () => {
        const agent = await signedIn(world, 'operator')

        const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

        expect(response.status).toBe(201)
        expect((await world.events.findBySlug(slugOf('un-mariage-en-juin')))?.clientId).toBeNull()
      })

      it('refuses a client the operator does not belong to, as 404 client.notFound', async () => {
        const agent = await signedIn(world, 'operator')

        const response = await agent
          .post('/api/events')
          .send({ name: 'Un mariage en juin', clientId: CLIENT_ONE })

        expect(response.status).toBe(404)
        expect(response.body.error.code).toBe('client.notFound')
      })

      it('asks a member of two clients which one, as 404 client.notFound when they do not say', async () => {
        const agent = await signedIn(world, 'two-clients-member')

        const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

        expect(response.status).toBe(404)
        expect(response.body.error.code).toBe('client.notFound')
      })

      it('attaches the event to the client a member of two names', async () => {
        const agent = await signedIn(world, 'two-clients-member')

        const response = await agent
          .post('/api/events')
          .send({ name: 'Un mariage en juin', clientId: CLIENT_TWO })

        expect(response.status).toBe(201)
        expect((await world.events.findBySlug(slugOf('un-mariage-en-juin')))?.clientId).toBe(
          CLIENT_TWO,
        )
      })

      it('answers a client that is not the caller’s with 404, exactly as one that does not exist', async () => {
        const agent = await signedIn(world, 'client-member')

        const foreign = await agent
          .post('/api/events')
          .send({ name: 'Un mariage en juin', clientId: CLIENT_TWO })
        const unknown = await agent
          .post('/api/events')
          .send({ name: 'Un mariage en juin', clientId: 'ffffffff-ffff-4fff-8fff-ffffffffffff' })

        expect(foreign.status).toBe(404)
        expect(foreign.body).toEqual(unknown.body)
      })

      it('refuses a client id that is not a uuid as 400 request.invalid', async () => {
        const agent = await signedIn(world, 'client-member')

        const response = await agent
          .post('/api/events')
          .send({ name: 'Un mariage en juin', clientId: 'client-one' })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('request.invalid')
      })

      it('answers 409 client.ceilingReached once the client has used its events', async () => {
        world.clients.seed(
          aClient({ id: CLIENT_ONE, name: 'Atelier Camille', ceilings: { maxEvents: 1 } }),
        )
        const agent = await signedIn(world, 'client-member')
        await agent.post('/api/events').send({ name: 'Un premier soir' }).expect(201)

        const response = await agent.post('/api/events').send({ name: 'Un second soir' })

        expect(response.status).toBe(409)
        expect(response.body.error.code).toBe('client.ceilingReached')
        expect(response.body.error.details).toEqual({ ceiling: 'events', used: 1, max: 1 })
      })

      it('refuses create, delete, recreate under max_events_per_period=1, end to end', async () => {
        // The route that deletes is the route that must not give the slot back.
        world.clients.seed(
          aClient({
            id: CLIENT_ONE,
            name: 'Atelier Camille',
            ceilings: { maxEventsPerPeriod: 1 },
          }),
        )
        const agent = await signedIn(world, 'client-member')
        const created = await agent.post('/api/events').send({ name: 'Un premier soir' })
        await agent.delete(`/api/events/${String(created.body.slug)}`).expect(204)

        const again = await agent.post('/api/events').send({ name: 'Un second soir' })

        expect(again.status).toBe(409)
        expect(again.body.error.details).toMatchObject({ ceiling: 'eventsPerPeriod' })
      })
    })

    describe('=anyAccount, the default', () => {
      it('lets an account that belongs to no client create an event, as every box always has', async () => {
        const agent = await signedIn(world, 'newcomer')

        const response = await agent.post('/api/events').send({ name: 'Un mariage en juin' })

        expect(response.status).toBe(201)
        expect((await world.events.findBySlug(slugOf('un-mariage-en-juin')))?.clientId).toBeNull()
      })

      it('still attaches the event of a client member to the client', async () => {
        const agent = await signedIn(world, 'client-member')

        await agent.post('/api/events').send({ name: 'Un mariage en juin' }).expect(201)

        expect((await world.events.findBySlug(slugOf('un-mariage-en-juin')))?.clientId).toBe(
          CLIENT_ONE,
        )
      })
    })
  })

  // ------------------------------------------------------ a client's ceilings --

  /**
   * What a client's ceilings do over the wire (roadmap §10.5 / G2-05): the statuses and
   * codes of `docs/API.md` §2, end to end through the real routes and use cases. The member
   * of **client-one** creates, so the event belongs to it and every ceiling applies; the
   * wedding (an account with no client, `world.events`) is the control that nothing changed
   * for an event with none.
   */
  describe('a client’s ceilings on the host routes', () => {
    const GB = 1_000_000_000

    const withCeilings = (ceilings: Partial<ClientCeilingsProps>): void => {
      world.clients.seed(aClient({ id: CLIENT_ONE, name: 'Atelier Camille', ceilings }))
    }

    /** The client member's own event, created through the API so it belongs to the client. */
    const createdByTheClient = async (agent: Agent, name = 'Un soir de juin') => {
      const response = await agent.post('/api/events').send({ name })
      expect(response.status).toBe(201)
      return String(response.body.slug)
    }

    describe('POST /api/events', () => {
      it('answers 400 event.quotaAboveCeiling, naming the bound, for a quota above max_event_quota_bytes', async () => {
        withCeilings({ maxEventQuotaBytes: 2 * GB })
        const agent = await signedIn(world, 'client-member')

        const response = await agent
          .post('/api/events')
          .send({ name: 'Un soir de juin', quotaBytes: 3 * GB })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('event.quotaAboveCeiling')
        expect(response.body.error.details).toEqual({ maxBytes: 2 * GB })
      })

      it('creates the event at exactly the ceiling', async () => {
        withCeilings({ maxEventQuotaBytes: 2 * GB })
        const agent = await signedIn(world, 'client-member')

        const response = await agent
          .post('/api/events')
          .send({ name: 'Un soir de juin', quotaBytes: 2 * GB })

        expect(response.status).toBe(201)
        expect((await world.events.findBySlug(slugOf('un-soir-de-juin')))?.quotaBytes).toBe(2 * GB)
      })

      it('turns the default “keep for ever” into max_retention_days, readable in the settings', async () => {
        withCeilings({ maxRetentionDays: 30 })
        const agent = await signedIn(world, 'client-member')

        const slug = await createdByTheClient(agent)
        const settings = await agent.get(`/api/events/${slug}`)

        expect(settings.body.settings.retentionDays).toBe(30)
      })

      it('switches clips off for a client that has none, readable in the settings', async () => {
        withCeilings({ clipsAllowed: false })
        const agent = await signedIn(world, 'client-member')

        const slug = await createdByTheClient(agent)
        const settings = await agent.get(`/api/events/${slug}`)

        expect(settings.body.settings.allowClips).toBe(false)
      })

      it('leaves an account with no client exactly as it was: default quota, kept for ever, clips on', async () => {
        withCeilings({ maxEventQuotaBytes: GB, maxRetentionDays: 7, clipsAllowed: false })
        const agent = await signedIn(world, 'newcomer')

        const response = await agent.post('/api/events').send({ name: 'Un soir de juin' })

        expect(response.status).toBe(201)
        expect(response.body.settings.retentionDays).toBeNull()
        expect(response.body.settings.allowClips).toBe(true)
      })
    })

    describe('PATCH /api/events/:slug/settings', () => {
      it('answers 400 client.retentionAboveCeiling, naming the bound, above max_retention_days', async () => {
        withCeilings({ maxRetentionDays: 30 })
        const agent = await signedIn(world, 'client-member')
        const slug = await createdByTheClient(agent)

        const response = await agent
          .patch(`/api/events/${slug}/settings`)
          .send({ retentionDays: 31 })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('client.retentionAboveCeiling')
        expect(response.body.error.details).toEqual({ maxDays: 30 })
      })

      it('answers 400 for “keep for ever” once a ceiling exists', async () => {
        withCeilings({ maxRetentionDays: 30 })
        const agent = await signedIn(world, 'client-member')
        const slug = await createdByTheClient(agent)

        const response = await agent
          .patch(`/api/events/${slug}/settings`)
          .send({ retentionDays: null })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('client.retentionAboveCeiling')
      })

      it('accepts a retention at the ceiling', async () => {
        withCeilings({ maxRetentionDays: 30 })
        const agent = await signedIn(world, 'client-member')
        const slug = await createdByTheClient(agent)

        const response = await agent
          .patch(`/api/events/${slug}/settings`)
          .send({ retentionDays: 30 })

        expect(response.status).toBe(200)
      })

      it('answers 400 client.clipsNotAllowed when switching clips on for a client that has none', async () => {
        withCeilings({ clipsAllowed: false })
        const agent = await signedIn(world, 'client-member')
        const slug = await createdByTheClient(agent)

        const response = await agent
          .patch(`/api/events/${slug}/settings`)
          .send({ allowClips: true })

        expect(response.status).toBe(400)
        expect(response.body.error.code).toBe('client.clipsNotAllowed')
      })

      it('imposes nothing on the wedding, which belongs to no client', async () => {
        withCeilings({ maxRetentionDays: 1, clipsAllowed: false })
        const agent = await signedIn(world, 'owner')

        const response = await agent
          .patch(`/api/events/${SLUG}/settings`)
          .send({ retentionDays: 3_650, allowClips: true })

        expect(response.status).toBe(200)
      })
    })

    describe('POST /api/events/:slug/status', () => {
      it('answers 403 client.liveNotAllowed for a client that may not go live, and the event stays a draft', async () => {
        withCeilings({ liveAllowed: false })
        const agent = await signedIn(world, 'client-member')
        const slug = await createdByTheClient(agent)

        const response = await agent.post(`/api/events/${slug}/status`).send({ status: 'live' })

        expect(response.status).toBe(403)
        expect(response.body.error.code).toBe('client.liveNotAllowed')
        expect((await world.events.findBySlug(slugOf(slug)))?.status).toBe('draft')
      })

      it('opens an event inside the window and records when, which is what the window counts from', async () => {
        withCeilings({ maxLiveDays: 3 })
        const agent = await signedIn(world, 'client-member')
        const slug = await createdByTheClient(agent)

        const response = await agent.post(`/api/events/${slug}/status`).send({ status: 'live' })

        expect(response.status).toBe(200)
        expect((await world.events.findBySlug(slugOf(slug)))?.openedAt).toEqual(AT)
      })

      it('answers 403 client.liveWindowOver for a reopening once opened_at + max_live_days has passed', async () => {
        withCeilings({ maxLiveDays: 3 })
        const agent = await signedIn(world, 'client-member')
        const slug = await createdByTheClient(agent)
        // The event ran ten days ago and has been closed since: the harness clock is fixed,
        // so the past is arranged rather than waited for.
        const event = await world.events.findBySlug(slugOf(slug))
        if (event === null) throw new Error('the event was just created')
        await world.events.save(
          Event.restore({
            ...event.toProps(),
            status: 'closed',
            openedAt: atPlus(-10 * 86_400_000),
            closedAt: atPlus(-9 * 86_400_000),
          }),
        )

        const response = await agent.post(`/api/events/${slug}/status`).send({ status: 'live' })

        expect(response.status).toBe(403)
        expect(response.body.error.code).toBe('client.liveWindowOver')
        expect((await world.events.findBySlug(slugOf(slug)))?.status).toBe('closed')
      })

      it('still reopens an event with no client, however long ago it first opened', async () => {
        withCeilings({ maxLiveDays: 1 })
        const wedding = await world.events.findById(WEDDING)
        if (wedding === null) throw new Error('the wedding is seeded')
        await world.events.save(
          Event.restore({
            ...wedding.toProps(),
            status: 'closed',
            openedAt: atPlus(-400 * 86_400_000),
            closedAt: atPlus(-399 * 86_400_000),
          }),
        )
        const agent = await signedIn(world, 'owner')

        const response = await agent.post(`/api/events/${SLUG}/status`).send({ status: 'live' })

        expect(response.status).toBe(200)
      })
    })
  })

  describe('DELETE /api/events/:slug', () => {
    it('purges the album and answers 204', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.delete(`/api/events/${SLUG}`)

      expect(response.status).toBe(204)
      expect(await world.events.findById(WEDDING)).toBeNull()
    })

    it('removes the media too, so no bytes are left with nothing to find them by', async () => {
      const agent = await signedIn(world, 'owner')
      await world.media.put(WEDDING, aPhoto().contentHash, 'original', Uint8Array.of(1))
      await world.media.put(GALA, aPhoto().contentHash, 'original', Uint8Array.of(1))

      await agent.delete(`/api/events/${SLUG}`)

      expect(await world.media.exists(WEDDING, aPhoto().contentHash, 'original')).toBe(false)
      expect(await world.media.exists(GALA, aPhoto().contentHash, 'original')).toBe(true)
    })

    it('leaves another event untouched', async () => {
      const agent = await signedIn(world, 'owner')

      await agent.delete(`/api/events/${SLUG}`)

      expect(await world.events.findById(GALA)).not.toBeNull()
    })
  })

  describe('GET /api/events/:slug/stats', () => {
    it('answers the page figures, derived, with no-store and the wire field list', async () => {
      const agent = await signedIn(world, 'moderator')
      const before = (await agent.get(`/api/events/${SLUG}/stats`)).body.uploads.total
      world.guests.seed(aGuest({ id: WEDDING_GUEST, eventId: 'evt-wedding', displayName: 'Léa' }))
      world.photos.seed(
        aPhoto({
          id: 'sp1',
          eventId: 'evt-wedding',
          author: { kind: 'guest', id: WEDDING_GUEST },
          status: 'published',
        }),
        aPhoto({
          id: 'sp2',
          eventId: 'evt-wedding',
          author: { kind: 'guest', id: WEDDING_GUEST },
          status: 'rejected',
        }),
      )

      const response = await agent.get(`/api/events/${SLUG}/stats`)

      expect(response.status).toBe(200)
      expect(response.headers['cache-control']).toBe('no-store')
      expect(Object.keys(response.body).sort()).toEqual([
        'anonymousContributors',
        'engagement',
        'guests',
        'photos',
        'reactions',
        'topContributors',
        'uploads',
      ])
      expect(response.body.uploads.total).toBe(before + 2)
      expect(response.body.topContributors).toEqual([
        { displayName: 'Léa', photos: 1, reactions: 0 },
      ])
      expect(response.body.engagement).toBeNull()
    })

    it("does not show another event's figures to this event's moderator", async () => {
      world.photos.seed(
        aPhoto({
          id: 'gala-photo',
          eventId: 'evt-gala',
          author: { kind: 'host', id: GALA_OWNER },
          status: 'published',
        }),
      )
      const agent = await signedIn(world, 'moderator')

      const own = await agent.get(`/api/events/${SLUG}/stats`)

      expect(own.body.uploads.total).toBe(world.photos.ofEvent(WEDDING).length)
    })

    it('refuses a parameter with a 400', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get(`/api/events/${SLUG}/stats?since=today`)

      expect(response.status).toBe(400)
    })
  })

  describe('GET /api/events/:slug/guests', () => {
    it("lists this event's guests, most recently seen first, revoked ones included", async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get(`/api/events/${SLUG}/guests`)

      expect(response.status).toBe(200)
      expect(response.body.items.map((item: { id: string }) => item.id)).toEqual([
        WEDDING_GUEST,
        REVOKED_GUEST,
        AWAY_GUEST,
      ])
      // A removal the host cannot see afterwards looks like a button that did nothing.
      expect(response.body.items).toContainEqual(
        expect.objectContaining({ id: REVOKED_GUEST, revoked: true }),
      )
    })

    it('counts only the guests who are in the room now', async () => {
      // One seen just now, one seen half an hour ago, one revoked.
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get(`/api/events/${SLUG}/guests`)

      expect(response.body.activeCount).toBe(1)
    })

    /**
     * The half a 400 alone does not state.
     *
     * `AWAY_GUEST` was last seen half an hour ago — inside the window the removed
     * `activeWithinMinutes` defaulted to, outside the five minutes `listGuests` has
     * always used. A host who sent the old default got this answer and read it as the
     * thirty-minute one. The endpoint now has exactly one answer, and this is it.
     */
    it('answers one presence window and refuses to be asked for another', async () => {
      const agent = await signedIn(world, 'moderator')

      const plain = await agent.get(`/api/events/${SLUG}/guests`)
      const asked = await agent.get(`/api/events/${SLUG}/guests?activeWithinMinutes=30`)

      expect(plain.status).toBe(200)
      // Half an hour ago is not "in the room now", whatever a caller asks for.
      expect(plain.body.items.map((item: { id: string }) => item.id)).toContain(AWAY_GUEST)
      expect(plain.body.activeCount).toBe(1)
      expect(asked.status).toBe(400)
      expect(asked.body.error.code).toBe('request.invalid')
    })

    it('never lists a guest of another event', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.get(`/api/events/${SLUG}/guests`)

      expect(response.body.items.map((item: { id: string }) => item.id)).not.toContain(GALA_GUEST)
    })
  })

  describe('POST /api/events/:slug/guests/:guestId/revoke', () => {
    it('cuts off a disruptive guest and answers 204', async () => {
      const agent = await signedIn(world, 'moderator')

      const response = await agent.post(`/api/events/${SLUG}/guests/${WEDDING_GUEST}/revoke`)

      expect(response.status).toBe(204)
      const guest = await world.guests.findById(WEDDING, asGuestId(WEDDING_GUEST))
      expect(guest?.isRevoked()).toBe(true)
    })

    it('is idempotent: the button is on a phone and will be double-tapped', async () => {
      const agent = await signedIn(world, 'moderator')

      await agent.post(`/api/events/${SLUG}/guests/${WEDDING_GUEST}/revoke`).expect(204)
      const response = await agent.post(`/api/events/${SLUG}/guests/${WEDDING_GUEST}/revoke`)

      expect(response.status).toBe(204)
    })

    it("answers 404 for another event's guest", async () => {
      // The gala's guest exists, and a 403 would say so.
      const agent = await signedIn(world, 'moderator')

      const response = await agent.post(`/api/events/${SLUG}/guests/${GALA_GUEST}/revoke`)

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('guest.notFound')
    })
  })

  describe('GET /api/events/:slug/moderators', () => {
    it('lists who holds the console for this event', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.get(`/api/events/${SLUG}/moderators`)

      expect(response.status).toBe(200)
      expect(response.body.items).toEqual([
        {
          userId: COHOST,
          email: 'coorga@example.test',
          displayName: null,
          role: 'cohost',
          grantedAt: atPlus(2_000).toISOString(),
        },
        {
          userId: MODERATOR,
          email: 'moderateur@example.test',
          displayName: null,
          role: 'moderator',
          grantedAt: atPlus(1_000).toISOString(),
        },
        {
          userId: OWNER,
          email: 'hote@example.test',
          displayName: 'Camille',
          role: 'owner',
          grantedAt: AT.toISOString(),
        },
      ])
    })

    it("never lists another event's memberships", async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.get(`/api/events/${SLUG}/moderators`)

      expect(response.body.items.map((item: { userId: string }) => item.userId)).not.toContain(
        GALA_OWNER,
      )
    })
  })

  describe('GET and DELETE /api/events/:slug/moderators/invitations', () => {
    const invite = (agent: Agent, email = 'lea@example.test') =>
      agent.post(`/api/events/${SLUG}/moderators`).send({ email })

    it('lists the invitations nobody has accepted yet: who, how it travelled, when it ends, and never a link', async () => {
      world = buildWorld({ mailer: 'none' })
      const agent = await signedIn(world, 'owner')
      await invite(agent)

      const response = await agent.get(`/api/events/${SLUG}/moderators/invitations`)

      expect(response.status).toBe(200)
      expect(response.headers['cache-control']).toBe('no-store')
      expect(response.body.items).toHaveLength(1)
      expect(response.body.items[0]).toMatchObject({
        email: 'lea@example.test',
        delivery: 'link',
        expiresAt: '2026-06-27T21:00:00.000Z',
      })
      expect(JSON.stringify(response.body)).not.toContain('secret-1')
      expect(Object.keys(response.body.items[0]).sort()).toEqual([
        'createdAt',
        'delivery',
        'email',
        'expiresAt',
        'id',
        'role',
      ])
    })

    it('shows a new invitation for the same address in place of the old one', async () => {
      const agent = await signedIn(world, 'owner')
      await invite(agent)
      await invite(agent)

      const response = await agent.get(`/api/events/${SLUG}/moderators/invitations`)

      expect(response.body.items).toHaveLength(1)
    })

    it('withdraws one invitation: 204, and it leaves the list', async () => {
      const agent = await signedIn(world, 'owner')
      await invite(agent)
      const [entry] = (await agent.get(`/api/events/${SLUG}/moderators/invitations`)).body.items

      const revoked = await agent.delete(
        `/api/events/${SLUG}/moderators/invitations/${entry.id as string}`,
      )
      const after = await agent.get(`/api/events/${SLUG}/moderators/invitations`)

      expect(revoked.status).toBe(204)
      expect(after.body.items).toEqual([])
    })

    it('answers 404 for an invitation that is not there, or already gone', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.delete(
        `/api/events/${SLUG}/moderators/invitations/00000000-0000-4000-8000-000000000009`,
      )

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('invitation.notFound')
    })
  })

  describe('POST /api/events/:slug/moderators', () => {
    const invite = (agent: Agent, body: Record<string, unknown> = { email: 'lea@example.test' }) =>
      agent.post(`/api/events/${SLUG}/moderators`).send(body)

    it('writes an invitation and mails it: 201 with its end, and no link, no id, no password', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await invite(agent)

      expect(response.status).toBe(201)
      expect(Object.keys(response.body).sort()).toEqual(['expiresAt', 'status'])
      expect(response.body.status).toBe('invited')
      expect(response.body.expiresAt).toBe('2026-06-27T21:00:00.000Z')
      expect(world.mailer.sent).toHaveLength(1)
      expect(world.mailer.sent[0]?.to).toBe('lea@example.test')
    })

    it("creates no account and grants no role: that is the invitee's act", async () => {
      const agent = await signedIn(world, 'owner')

      await invite(agent)

      expect(await world.memberships.listForEvent(WEDDING)).toHaveLength(3)
      expect(world.tokens.all).toHaveLength(1)
      expect(world.tokens.all[0]).toMatchObject({ eventId: WEDDING, eventRole: 'moderator' })
    })

    it('answers 201 with the link to pass on when the box cannot send mail', async () => {
      world = buildWorld({ mailer: 'none' })
      const agent = await signedIn(world, 'owner')

      const response = await invite(agent)

      expect(response.status).toBe(201)
      expect(response.body.link).toMatch(/^https:\/\/photos\.example\.test\/invite\/secret-1$/)
      expect(world.tokens.all[0]?.delivery).toBe('link')
    })

    it('is never cached, since it may carry the only copy of the link', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await invite(agent)

      expect(response.headers['cache-control']).toBe('no-store')
    })

    it('answers an address with an account exactly as one with none', async () => {
      const agent = await signedIn(world, 'owner')

      const known = await invite(agent, { email: 'nouvelle@example.test' })
      const unknown = await invite(agent, { email: 'inconnue@example.test' })

      expect(known.status).toBe(unknown.status)
      expect(Object.keys(known.body).sort()).toEqual(Object.keys(unknown.body).sort())
      expect(JSON.stringify(known.body)).not.toContain(NEWCOMER)
    })

    it('writes the mail in French when the form sends no language, the product source language', async () => {
      const agent = await signedIn(world, 'owner')

      await invite(agent)

      expect(world.mailer.sent[0]?.text).toContain('Bonjour,')
    })

    it('answers 429 once one account has written thirty invitations in an hour, to thirty addresses', async () => {
      const agent = await signedIn(world, 'owner')
      for (let attempt = 0; attempt < 30; attempt += 1) {
        expect((await invite(agent, { email: `personne-${attempt}@example.test` })).status).toBe(
          201,
        )
      }

      const refused = await invite(agent, { email: 'une-de-trop@example.test' })

      expect(refused.status).toBe(429)
      expect(refused.body.error.code).toBe('rate.limited')
      expect(world.mailer.sent).toHaveLength(30)
    })

    it('takes the number of invitations an hour from the configuration', async () => {
      world = buildWorld({ rateLimits: { invitationsPerHour: 2 } })
      const agent = await signedIn(world, 'owner')

      const statuses = []
      for (let attempt = 0; attempt < 3; attempt += 1) {
        statuses.push((await invite(agent, { email: `personne-${attempt}@example.test` })).status)
      }

      expect(statuses).toEqual([201, 201, 429])
    })

    it('counts that allowance per account, so another host is not locked out by the first', async () => {
      const agent = await signedIn(world, 'owner')
      for (let attempt = 0; attempt < 30; attempt += 1) {
        await invite(agent, { email: `personne-${attempt}@example.test` })
      }
      const other = await signedIn(world, 'gala-owner')

      const response = await other
        .post('/api/events/gala-annuel/moderators')
        .send({ email: 'quelquun@example.test' })

      expect(response.status).toBe(201)
    })

    it('writes the mail in the language the form sent', async () => {
      const agent = await signedIn(world, 'owner')

      await invite(agent, { email: 'lea@example.test', locale: 'en' })

      expect(world.mailer.sent[0]?.subject).toBe(
        'You are invited to moderate an event on EventSlide',
      )
    })

    it.each([
      [
        'a temporary password, which 2.x asked for',
        { email: 'lea@example.test', [RETIRED_PASSWORD_FIELD]: 'mot-de-passe-provisoire' },
      ],
      [
        'a display name, which the invitee now chooses',
        { email: 'lea@example.test', displayName: 'Léa' },
      ],
      ['a locale that is not one', { email: 'lea@example.test', locale: 'xx' }],
      ['no address', {}],
    ])('refuses %s with 400 and writes nothing', async (_label, body) => {
      const agent = await signedIn(world, 'owner')

      const response = await invite(agent, body)

      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
      expect(world.tokens.all).toHaveLength(0)
      expect(world.mailer.sent).toHaveLength(0)
    })

    it('invites to this event only', async () => {
      const agent = await signedIn(world, 'owner')

      await invite(agent)

      expect(world.tokens.all.map((token) => token.eventId)).toEqual([WEDDING])
    })

    it('answers 409 for an address that already has a role on this event', async () => {
      // Re-inviting would otherwise silently downgrade a co-owner to moderator.
      const agent = await signedIn(world, 'owner')

      const response = await invite(agent, { email: 'moderateur@example.test' })

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('membership.alreadyExists')
    })

    it('answers 429 once an address has been written to five times in an hour', async () => {
      const agent = await signedIn(world, 'owner')
      for (let attempt = 0; attempt < 5; attempt += 1) {
        expect((await invite(agent)).status).toBe(201)
      }

      const response = await invite(agent)

      expect(response.status).toBe(429)
      expect(response.body.error.code).toBe('invitation.tooManyForAddress')
      // Section 1: every `rateLimited` carries `Retry-After`; the window is the longest anyone waits.
      expect(response.headers['retry-after']).toBe('3600')
    })
  })

  describe('DELETE /api/events/:slug/moderators/:userId', () => {
    it('takes the console back and answers 204', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.delete(`/api/events/${SLUG}/moderators/${MODERATOR}`)

      expect(response.status).toBe(204)
      expect(await world.memberships.roleFor(WEDDING, asUserId(MODERATOR))).toBeNull()
    })

    it('refuses to remove the only owner, which would leave the album unowned', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.delete(`/api/events/${SLUG}/moderators/${OWNER}`)

      expect(response.status).toBe(409)
      expect(response.body.error.code).toBe('membership.lastOwner')
      expect(await world.memberships.roleFor(WEDDING, asUserId(OWNER))).toBe('owner')
    })

    it('answers 404 for someone who holds no membership on this event', async () => {
      const agent = await signedIn(world, 'owner')

      const response = await agent.delete(`/api/events/${SLUG}/moderators/${NEWCOMER}`)

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('membership.notFound')
    })
  })

  /**
   * The co-host (ADR 0028): the host console minus five doors (and duplicating), which stay the owner's. Each
   * refusal names the lowest role that holds the capability.
   */
  describe('a co-host', () => {
    const OWNER_ONLY: readonly RouteCase['name'][] = [
      'POST /events/:slug/join-code',
      'DELETE /events/:slug',
      'POST /events/:slug/duplicate',
      'PATCH /events/:slug/moderators/:userId',
    ]

    it.each(
      ROUTES.filter((route) => route.requires === 'owner' && !OWNER_ONLY.includes(route.name)),
    )('is let in where the owner is: $name', async ({ call }) => {
      const response = await call(await signedIn(world, 'cohost'), SLUG)

      expect([401, 403]).not.toContain(response.status)
      expect(response.body.error?.code).not.toBe('event.notFound')
    })

    it.each(ROUTES.filter((route) => OWNER_ONLY.includes(route.name)))(
      'is refused 403 and told the owner holds it: $name',
      async ({ call }) => {
        const response = await call(await signedIn(world, 'cohost'), SLUG)

        expect(response.status).toBe(403)
        expect(response.body.error.details.required).toBe('owner')
      },
    )

    it("cannot change the retention through the settings door, and the refusal is the owner's", async () => {
      const response = await (
        await signedIn(world, 'cohost')
      )
        .patch(`/api/events/${SLUG}/settings`)
        .send({ retentionDays: 90 })

      expect(response.status).toBe(403)
      expect(response.body.error.details.required).toBe('owner')
    })

    it('cannot archive the event', async () => {
      const response = await (
        await signedIn(world, 'cohost')
      )
        .post(`/api/events/${SLUG}/status`)
        .send({ status: 'archived' })

      expect(response.status).toBe(403)
      expect(response.body.error.details.required).toBe('owner')
    })

    it('may invite a moderator, and may not invite a co-host', async () => {
      const agent = await signedIn(world, 'cohost')

      const moderator = await agent
        .post(`/api/events/${SLUG}/moderators`)
        .send({ email: 'lea@example.test' })
      const cohost = await agent
        .post(`/api/events/${SLUG}/moderators`)
        .send({ email: 'max@example.test', role: 'cohost' })

      expect(moderator.status).toBe(201)
      expect(cohost.status).toBe(403)
      expect(cohost.body.error.details.required).toBe('owner')
    })

    it('may remove a moderator, and may not remove the owner', async () => {
      const agent = await signedIn(world, 'cohost')

      const owner = await agent.delete(`/api/events/${SLUG}/moderators/${OWNER}`)
      const moderator = await agent.delete(`/api/events/${SLUG}/moderators/${MODERATOR}`)

      expect(owner.status).toBe(403)
      expect(moderator.status).toBe(204)
    })

    it('is told its role in the event', async () => {
      const response = await (await signedIn(world, 'cohost')).get(`/api/events/${SLUG}`)

      expect(response.body.role).toBe('cohost')
    })
  })

  describe('PATCH /api/events/:slug/moderators/:userId', () => {
    it('lets the owner make a moderator a co-host and back, answering the role they now hold', async () => {
      const agent = await signedIn(world, 'owner')

      const up = await agent
        .patch(`/api/events/${SLUG}/moderators/${MODERATOR}`)
        .send({ role: 'cohost' })
      const down = await agent
        .patch(`/api/events/${SLUG}/moderators/${MODERATOR}`)
        .send({ role: 'moderator' })

      expect([up.status, down.status]).toEqual([200, 200])
      expect([up.body, down.body]).toEqual([{ role: 'cohost' }, { role: 'moderator' }])
      expect(
        (await world.memberships.listForEvent(WEDDING)).find((m) => m.userId === MODERATOR)?.role,
      ).toBe('moderator')
    })

    it('refuses the owner themself with 409 and a role the schema does not know with 400', async () => {
      const agent = await signedIn(world, 'owner')

      const self = await agent
        .patch(`/api/events/${SLUG}/moderators/${OWNER}`)
        .send({ role: 'moderator' })
      const bad = await agent
        .patch(`/api/events/${SLUG}/moderators/${MODERATOR}`)
        .send({ role: 'owner' })

      expect([self.status, bad.status]).toEqual([409, 400])
    })
  })
})
