import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, createApi, type Api } from './client'
import { ApiError, type DownloadedFile, type Transport, type UploadProgress } from '../http'

/**
 * One test per endpoint would be thirty-four near-identical tests, so this pins the
 * contract once per shape instead: the verb and the path of every method, the response
 * coming back as the DTO, and a refusal arriving as an `ApiError`.
 *
 * The verb-and-path table is the direct guard against the defect that ran through the
 * whole of 1.0: the QR page emitted `?partyname=` while the upload page read `?party`,
 * so every guest uploaded to the default event and nobody noticed for a year. A path
 * nobody asserts is a path that can drift.
 */

type Verb = 'get' | 'post' | 'put' | 'patch' | 'del' | 'upload' | 'download'

interface RecordedCall {
  readonly verb: Verb
  readonly path: string
  readonly body?: unknown
  readonly query?: Readonly<Record<string, string | number | undefined>>
  readonly form?: FormData
  readonly signal?: AbortSignal
  readonly headers?: Readonly<Record<string, string>>
  readonly onProgress?: (progress: UploadProgress) => void
}

const calls: RecordedCall[] = []

/** What every method resolves to unless a test says otherwise. */
let reply: unknown = {}

/**
 * A recording `Transport`.
 *
 * Not a mock of a module: `createApi` takes the transport as a parameter precisely so
 * the seam is a constructor argument. `http.test.ts` covers the real one.
 */
const recorder: Transport = {
  get: async <T>(
    path: string,
    query?: Readonly<Record<string, string | number | undefined>>,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
  ): Promise<T> => {
    calls.push({
      verb: 'get',
      path,
      ...(query ? { query } : {}),
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    })
    return reply as T
  },
  post: async <T>(
    path: string,
    body?: unknown,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
  ): Promise<T> => {
    calls.push({
      verb: 'post',
      path,
      body,
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    })
    return reply as T
  },
  put: async <T>(
    path: string,
    body?: unknown,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
  ): Promise<T> => {
    calls.push({
      verb: 'put',
      path,
      body,
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    })
    return reply as T
  },
  patch: async <T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> => {
    calls.push({ verb: 'patch', path, body, ...(signal ? { signal } : {}) })
    return reply as T
  },
  del: async <T>(
    path: string,
    signal?: AbortSignal,
    headers?: Readonly<Record<string, string>>,
    body?: unknown,
  ): Promise<T> => {
    calls.push({
      verb: 'del',
      path,
      ...(body !== undefined ? { body } : {}),
      ...(signal ? { signal } : {}),
      ...(headers ? { headers } : {}),
    })
    return reply as T
  },
  upload: async <T>(
    path: string,
    form: FormData,
    handlers?: {
      onProgress?: (progress: UploadProgress) => void
      signal?: AbortSignal
      headers?: Readonly<Record<string, string>>
    },
  ): Promise<T> => {
    calls.push({
      verb: 'upload',
      path,
      form,
      ...(handlers?.headers ? { headers: handlers.headers } : {}),
      ...(handlers?.onProgress ? { onProgress: handlers.onProgress } : {}),
      ...(handlers?.signal ? { signal: handlers.signal } : {}),
    })
    return reply as T
  },
  download: async (path: string, signal?: AbortSignal): Promise<DownloadedFile> => {
    calls.push({ verb: 'download', path, ...(signal ? { signal } : {}) })
    return reply as DownloadedFile
  },
}

const refuses = (error: ApiError): Transport => ({
  get: () => Promise.reject(error),
  post: () => Promise.reject(error),
  put: () => Promise.reject(error),
  patch: () => Promise.reject(error),
  del: () => Promise.reject(error),
  upload: () => Promise.reject(error),
  download: () => Promise.reject(error),
})

const only = (): RecordedCall => {
  const [call, ...rest] = calls
  if (call === undefined) throw new Error('the method reached no endpoint at all')
  if (rest.length > 0) throw new Error('one call was expected, several were made')
  return call
}

const subject = (): Api => createApi(recorder)

const SLUG = 'camille-et-sacha'
const RSVP_ID = 'd1000000-0000-4000-8000-000000000001'
const PHOTO = 'photo-1'

beforeEach(() => {
  calls.length = 0
  reply = {}
})

// ===========================================================================

interface EndpointCase {
  readonly name: string
  readonly verb: Verb
  readonly path: string
  readonly invoke: (client: Api) => Promise<unknown>
}

/** Every path here is transcribed from docs/API.md, not from `client.ts`. */
/** A token-shaped value: 43 base64url characters, as the server mints them. */
const GALLERY_TOKEN = 'Q'.repeat(43)

/** Ids as the server mints them (`z.guid()`), for the operator's console. */
const CLIENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const ACCOUNT = '11111111-1111-4111-8111-111111111111'

const ENDPOINTS: readonly EndpointCase[] = [
  // public
  {
    name: 'about',
    verb: 'get',
    path: '/api/about',
    invoke: (client) => client.about(),
  },
  {
    name: 'join',
    verb: 'post',
    path: '/api/join',
    invoke: (client) => client.join('H7K2QM', 'Léa'),
  },
  {
    name: 'wall',
    verb: 'get',
    path: `/api/events/${SLUG}/wall`,
    invoke: (client) => client.wall(SLUG),
  },

  // guest
  {
    name: 'uploadPhotos',
    verb: 'upload',
    path: `/api/events/${SLUG}/photos`,
    invoke: (client) => client.uploadPhotos(SLUG, { files: [] }),
  },
  {
    name: 'uploadClip',
    verb: 'upload',
    path: `/api/events/${SLUG}/clips`,
    invoke: (client) =>
      client.uploadClip(SLUG, { file: new File(['bytes'], 'danse.mp4', { type: 'video/mp4' }) }),
  },
  {
    name: 'clipJob',
    verb: 'get',
    path: `/api/events/${SLUG}/clips/job-1`,
    invoke: (client) => client.clipJob(SLUG, 'job-1'),
  },
  {
    name: 'myPhotos',
    verb: 'get',
    path: `/api/events/${SLUG}/photos/mine`,
    invoke: (client) => client.myPhotos(SLUG),
  },
  {
    name: 'myGuestbook',
    verb: 'get',
    path: `/api/events/${SLUG}/guestbook/mine`,
    invoke: (client) => client.myGuestbook(SLUG),
  },
  {
    name: 'writeGuestbookEntry',
    verb: 'post',
    path: `/api/events/${SLUG}/guestbook`,
    invoke: (client) => client.writeGuestbookEntry(SLUG, 'Bravo'),
  },
  {
    name: 'leaveVoiceMessage',
    verb: 'upload',
    path: `/api/events/${SLUG}/guestbook/voice`,
    invoke: (client) =>
      client.leaveVoiceMessage(SLUG, {
        file: new File(['bytes'], 'message-vocal.webm', { type: 'audio/webm' }),
      }),
  },
  {
    name: 'guestbookQueue',
    verb: 'get',
    path: `/api/events/${SLUG}/guestbook`,
    invoke: (client) => client.guestbookQueue(SLUG),
  },
  {
    name: 'decideGuestbookEntry',
    verb: 'patch',
    path: `/api/events/${SLUG}/guestbook/entry-1/status`,
    invoke: (client) => client.decideGuestbookEntry(SLUG, 'entry-1', 'publish'),
  },
  {
    name: 'openGuestbookVoice',
    verb: 'post',
    path: `/api/events/${SLUG}/guestbook/voice/open`,
    invoke: (client) => client.openGuestbookVoice(SLUG),
  },
  {
    name: 'keepPendingVoices',
    verb: 'post',
    path: `/api/events/${SLUG}/guestbook/voice/keep-pending`,
    invoke: (client) => client.keepPendingVoices(SLUG),
  },
  {
    name: 'deleteMyGuestbookEntry',
    verb: 'del',
    path: `/api/events/${SLUG}/guestbook/entry-1`,
    invoke: (client) => client.deleteMyGuestbookEntry(SLUG, 'entry-1'),
  },
  {
    name: 'privacyNotice',
    verb: 'get',
    path: `/api/events/${SLUG}/privacy-notice`,
    invoke: (client) => client.privacyNotice(SLUG),
  },
  {
    name: 'acknowledgePrivacyNotice',
    verb: 'post',
    path: `/api/events/${SLUG}/privacy-notice/acknowledgement`,
    invoke: (client) => client.acknowledgePrivacyNotice(SLUG, 'r1'),
  },
  {
    name: 'deleteMyPhoto',
    verb: 'del',
    path: `/api/events/${SLUG}/photos/${PHOTO}`,
    invoke: (client) => client.deleteMyPhoto(SLUG, PHOTO),
  },
  {
    name: 'eraseMyContribution',
    verb: 'del',
    path: `/api/events/${SLUG}/guests/me`,
    invoke: (client) => client.eraseMyContribution(SLUG),
  },
  {
    name: 'react',
    verb: 'post',
    path: `/api/events/${SLUG}/photos/${PHOTO}/reactions`,
    invoke: (client) => client.react(SLUG, PHOTO, 'love'),
  },
  {
    name: 'withdrawReaction',
    verb: 'del',
    path: `/api/events/${SLUG}/photos/${PHOTO}/reactions/love`,
    invoke: (client) => client.withdrawReaction(SLUG, PHOTO, 'love'),
  },
  {
    name: 'savePhoto',
    verb: 'download',
    path: `/api/events/${SLUG}/photos/${PHOTO}/save`,
    invoke: (client) => client.savePhoto(SLUG, PHOTO),
  },
  {
    name: 'reactions',
    verb: 'get',
    path: `/api/events/${SLUG}/photos/${PHOTO}/reactions`,
    invoke: (client) => client.reactions(SLUG, PHOTO),
  },

  // auth
  {
    name: 'login',
    verb: 'post',
    path: '/api/auth/login',
    invoke: (client) => client.login('camille@example.com', 'un-mot-de-passe'),
  },
  { name: 'logout', verb: 'post', path: '/api/auth/logout', invoke: (client) => client.logout() },
  { name: 'session', verb: 'get', path: '/api/auth/me', invoke: (client) => client.session() },
  {
    name: 'changePassword',
    verb: 'post',
    path: '/api/auth/password',
    invoke: (client) => client.changePassword('ancien', 'nouveau'),
  },
  {
    name: 'deleteOwnAccount',
    verb: 'post',
    path: '/api/auth/account/delete',
    invoke: (client) => client.deleteOwnAccount('un-mot-de-passe'),
  },
  {
    name: 'loginSecondFactor',
    verb: 'post',
    path: '/api/auth/login/2fa',
    invoke: (client) => client.loginSecondFactor({ code: '123456' }),
  },
  {
    name: 'enrollSecondFactor',
    verb: 'post',
    path: '/api/auth/2fa/enroll',
    invoke: (client) => client.enrollSecondFactor('un-mot-de-passe'),
  },
  {
    name: 'confirmSecondFactor',
    verb: 'post',
    path: '/api/auth/2fa/confirm',
    invoke: (client) => client.confirmSecondFactor('123456'),
  },
  {
    name: 'stepUp',
    verb: 'post',
    path: '/api/auth/step-up',
    invoke: (client) => client.stepUp('un-mot-de-passe', { code: '123456' }),
  },
  {
    name: 'regenerateRecoveryCodes',
    verb: 'post',
    path: '/api/auth/2fa/recovery-codes',
    invoke: (client) => client.regenerateRecoveryCodes(),
  },
  {
    name: 'disableSecondFactor',
    verb: 'post',
    path: '/api/auth/2fa/disable',
    invoke: (client) => client.disableSecondFactor(),
  },

  // events
  { name: 'listEvents', verb: 'get', path: '/api/events', invoke: (client) => client.listEvents() },
  {
    name: 'createEvent',
    verb: 'post',
    path: '/api/events',
    invoke: (client) => client.createEvent({ name: 'Camille & Sacha' }),
  },
  {
    name: 'duplicateEvent',
    verb: 'post',
    path: `/api/events/${SLUG}/duplicate`,
    invoke: (client) => client.duplicateEvent(SLUG, { name: 'Camille & Sacha (copie)' }),
  },
  {
    name: 'getEvent',
    verb: 'get',
    path: `/api/events/${SLUG}`,
    invoke: (client) => client.getEvent(SLUG),
  },
  {
    name: 'updateSettings',
    verb: 'patch',
    path: `/api/events/${SLUG}/settings`,
    invoke: (client) => client.updateSettings(SLUG, { allowCaptions: false }),
  },
  {
    name: 'putVenuePhoto',
    verb: 'put',
    path: `/api/events/${SLUG}/venue-photo`,
    invoke: (client) => client.putVenuePhoto(SLUG, new File(['x'], 'lieu.jpg')),
  },
  {
    name: 'removeVenuePhoto',
    verb: 'del',
    path: `/api/events/${SLUG}/venue-photo`,
    invoke: (client) => client.removeVenuePhoto(SLUG),
  },
  {
    name: 'putEventLogo',
    verb: 'put',
    path: `/api/events/${SLUG}/logo`,
    invoke: (client) => client.putEventLogo(SLUG, new File(['x'], 'logo.png')),
  },
  {
    name: 'removeEventLogo',
    verb: 'del',
    path: `/api/events/${SLUG}/logo`,
    invoke: (client) => client.removeEventLogo(SLUG),
  },
  {
    name: 'setEventStatus',
    verb: 'post',
    path: `/api/events/${SLUG}/status`,
    invoke: (client) => client.setEventStatus(SLUG, 'live'),
  },
  {
    name: 'setSchedule',
    verb: 'patch',
    path: `/api/events/${SLUG}/schedule`,
    invoke: (client) =>
      client.setSchedule(SLUG, {
        scheduledOpenAt: '2026-06-20T16:00:00.000Z',
        scheduledCloseAt: null,
      }),
  },
  {
    name: 'setEventDate',
    verb: 'patch',
    path: `/api/events/${SLUG}/date`,
    invoke: (client) =>
      client.setEventDate(SLUG, {
        startsAt: '2026-06-20T16:00:00.000Z',
        startTimeKnown: true,
        timeZone: 'Europe/Paris',
        endsAt: null,
      }),
  },
  {
    name: 'eventDateNotice',
    verb: 'get',
    path: `/api/events/${SLUG}/date/notice`,
    invoke: (client) =>
      client.eventDateNotice(SLUG, {
        startsAt: '2026-06-20T16:00:00.000Z',
        startTimeKnown: true,
        timeZone: 'Europe/Paris',
        endsAt: null,
      }),
  },
  {
    name: 'revealEvent',
    verb: 'post',
    path: `/api/events/${SLUG}/reveal`,
    invoke: (client) => client.revealEvent(SLUG),
  },
  {
    name: 'rotateJoinCode',
    verb: 'post',
    path: `/api/events/${SLUG}/join-code`,
    invoke: (client) => client.rotateJoinCode(SLUG),
  },
  {
    name: 'purgeEvent',
    verb: 'del',
    path: `/api/events/${SLUG}`,
    invoke: (client) => client.purgeEvent(SLUG),
  },

  // moderation
  {
    name: 'moderationQueue',
    verb: 'get',
    path: `/api/events/${SLUG}/moderation`,
    invoke: (client) => client.moderationQueue(SLUG),
  },
  {
    name: 'moderate',
    verb: 'patch',
    path: `/api/events/${SLUG}/photos/${PHOTO}/status`,
    invoke: (client) => client.moderate(SLUG, PHOTO, 'publish'),
  },
  {
    name: 'moderateBulk',
    verb: 'post',
    path: `/api/events/${SLUG}/moderation/bulk`,
    invoke: (client) => client.moderateBulk(SLUG, [PHOTO], 'reject'),
  },
  {
    name: 'deletePhoto',
    verb: 'del',
    path: `/api/events/${SLUG}/photos/${PHOTO}`,
    invoke: (client) => client.deletePhoto(SLUG, PHOTO),
  },
  {
    name: 'highlightPhoto',
    verb: 'put',
    path: `/api/events/${SLUG}/photos/${PHOTO}/highlight`,
    invoke: (client) => client.highlightPhoto(SLUG, PHOTO),
  },
  {
    name: 'unhighlightPhoto',
    verb: 'del',
    path: `/api/events/${SLUG}/photos/${PHOTO}/highlight`,
    invoke: (client) => client.unhighlightPhoto(SLUG, PHOTO),
  },
  {
    name: 'preselectHighlights',
    verb: 'post',
    path: `/api/events/${SLUG}/highlights/preselect`,
    invoke: (client) => client.preselectHighlights(SLUG, 20),
  },
  {
    name: 'highlights',
    verb: 'get',
    path: `/api/events/${SLUG}/highlights`,
    invoke: (client) => client.highlights(SLUG),
  },
  {
    name: 'albumExport',
    verb: 'get',
    path: `/api/events/${SLUG}/export`,
    invoke: (client) => client.albumExport(SLUG),
  },
  {
    name: 'requestAlbumExport',
    verb: 'post',
    path: `/api/events/${SLUG}/export`,
    invoke: (client) => client.requestAlbumExport(SLUG),
  },
  {
    name: 'albumBook',
    verb: 'get',
    path: `/api/events/${SLUG}/book`,
    invoke: (client) => client.albumBook(SLUG),
  },
  {
    name: 'albumBookPreview',
    verb: 'get',
    path: `/api/events/${SLUG}/book/preview`,
    invoke: (client) =>
      client.albumBookPreview(SLUG, {
        title: 'Mariage',
        subtitle: '',
        style: 'classique',
        selection: { kind: 'all' },
        showAuthors: true,
        showCaptions: true,
        includeGuestbook: false,
        timeZone: 'Europe/Paris',
      }),
  },
  {
    name: 'albumBookPreview with a cover and an opener chosen',
    verb: 'get',
    path: `/api/events/${SLUG}/book/preview`,
    invoke: (client) =>
      client.albumBookPreview(SLUG, {
        title: 'Mariage',
        subtitle: '',
        style: 'classique',
        cover: 'cahier',
        opener: 'hour',
        selection: { kind: 'all' },
        showAuthors: true,
        showCaptions: true,
        includeGuestbook: false,
        timeZone: 'Europe/Paris',
      }),
  },
  {
    name: 'requestAlbumBook',
    verb: 'post',
    path: `/api/events/${SLUG}/book`,
    invoke: (client) =>
      client.requestAlbumBook(SLUG, {
        title: 'Mariage',
        subtitle: '',
        style: 'souvenir',
        selection: { kind: 'best', target: 120 },
        showAuthors: true,
        showCaptions: false,
        includeGuestbook: true,
        printVersion: true,
        timeZone: 'Europe/Paris',
      }),
  },
  {
    name: 'validateBookDraft',
    verb: 'post',
    path: `/api/events/${SLUG}/book`,
    invoke: (client) => client.validateBookDraft(SLUG, 4),
  },
  {
    name: 'deleteAlbumBook',
    verb: 'del',
    path: `/api/events/${SLUG}/book`,
    invoke: (client) => client.deleteAlbumBook(SLUG),
  },
  {
    name: 'bookDraft',
    verb: 'get',
    path: `/api/events/${SLUG}/book/draft`,
    invoke: (client) => client.bookDraft(SLUG, 0),
  },
  {
    name: 'createBookDraft',
    verb: 'post',
    path: `/api/events/${SLUG}/book/draft`,
    invoke: (client) =>
      client.createBookDraft(SLUG, {
        title: 'Mariage',
        subtitle: '',
        style: 'classique',
        selection: { kind: 'all' },
        showAuthors: true,
        showCaptions: true,
        includeGuestbook: false,
        printVersion: true,
        timeZone: 'Europe/Paris',
      }),
  },
  {
    name: 'bookDraftPreview',
    verb: 'get',
    path: `/api/events/${SLUG}/book/draft/preview`,
    invoke: (client) => client.bookDraftPreview(SLUG),
  },
  {
    name: 'editBookDraft',
    verb: 'post',
    path: `/api/events/${SLUG}/book/draft/edits`,
    invoke: (client) => client.editBookDraft(SLUG, 3, { op: 'removePhoto', photoId: 'p1' }),
  },
  {
    name: 'recomposeBookDraft',
    verb: 'put',
    path: `/api/events/${SLUG}/book/draft/options`,
    invoke: (client) =>
      client.recomposeBookDraft(
        SLUG,
        3,
        {
          title: 'Mariage',
          subtitle: '',
          language: 'fr',
          style: 'classique',
          selection: { kind: 'all' },
          showAuthors: true,
          showCaptions: true,
          includeGuestbook: false,
          printVersion: true,
          timeZone: 'Europe/Paris',
        },
        true,
      ),
  },
  {
    name: 'deleteBookDraft',
    verb: 'del',
    path: `/api/events/${SLUG}/book/draft`,
    invoke: (client) => client.deleteBookDraft(SLUG),
  },
  {
    name: 'preparation',
    verb: 'get',
    path: `/api/events/${SLUG}/preparation`,
    invoke: (client) => client.preparation(SLUG),
  },
  {
    name: 'acknowledgePreparation',
    verb: 'post',
    path: `/api/events/${SLUG}/preparation/ack`,
    invoke: (client) => client.acknowledgePreparation(SLUG, 'print'),
  },
  {
    name: 'retractPreparation',
    verb: 'del',
    path: `/api/events/${SLUG}/preparation/ack/invitations`,
    invoke: (client) => client.retractPreparation(SLUG, 'invitations'),
  },
  {
    name: 'startTestSession',
    verb: 'post',
    path: `/api/events/${SLUG}/preparation/test`,
    invoke: (client) => client.startTestSession(SLUG),
  },
  {
    name: 'endTestSession',
    verb: 'del',
    path: `/api/events/${SLUG}/preparation/test`,
    invoke: (client) => client.endTestSession(SLUG),
  },
  {
    name: 'requestReel',
    verb: 'post',
    path: `/api/events/${SLUG}/highlights/reel`,
    invoke: (client) => client.requestReel(SLUG),
  },
  {
    name: 'topPhotos',
    verb: 'get',
    path: `/api/events/${SLUG}/top-photos`,
    invoke: (client) => client.topPhotos(SLUG),
  },

  // guests
  {
    name: 'listGuests',
    verb: 'get',
    path: `/api/events/${SLUG}/guests`,
    invoke: (client) => client.listGuests(SLUG),
  },
  {
    name: 'getEventStats',
    verb: 'get',
    path: `/api/events/${SLUG}/stats`,
    invoke: (client) => client.getEventStats(SLUG),
  },
  {
    name: 'revokeGuest',
    verb: 'post',
    path: `/api/events/${SLUG}/guests/guest-1/revoke`,
    invoke: (client) => client.revokeGuest(SLUG, 'guest-1'),
  },

  // account tokens: the reset and "sign out everywhere" (G2-08), the invitation (G2-09)
  {
    name: 'requestPasswordReset',
    verb: 'post',
    path: '/api/auth/password-reset/request',
    invoke: (client) => client.requestPasswordReset('camille@example.com', 'fr'),
  },
  {
    name: 'confirmPasswordReset',
    verb: 'post',
    path: '/api/auth/password-reset/confirm',
    invoke: (client) => client.confirmPasswordReset(GALLERY_TOKEN, 'une-phrase-de-passe-longue'),
  },
  {
    name: 'revokeOtherSessions',
    verb: 'post',
    path: '/api/auth/sessions/revoke-others',
    invoke: (client) => client.revokeOtherSessions(),
  },
  {
    name: 'markTourSeen',
    verb: 'post',
    path: '/api/auth/tours/eventPage',
    invoke: (client) => client.markTourSeen('eventPage'),
  },
  {
    name: 'invitation',
    verb: 'get',
    path: `/api/invitations/${GALLERY_TOKEN}`,
    invoke: (client) => client.invitation(GALLERY_TOKEN),
  },
  {
    name: 'acceptInvitation',
    verb: 'post',
    path: `/api/invitations/${GALLERY_TOKEN}/accept`,
    invoke: (client) => client.acceptInvitation(GALLERY_TOKEN, { kind: 'signedInAccount' }),
  },

  // self-service signup (spec 31)
  {
    name: 'requestSignup',
    verb: 'post',
    path: '/api/signup',
    invoke: (client) =>
      client.requestSignup({
        email: 'lea@example.org',
        clientName: 'Mariage',
        locale: 'fr',
        website: '',
      }),
  },
  {
    name: 'signupPreview',
    verb: 'get',
    path: `/api/signup/confirm/${GALLERY_TOKEN}`,
    invoke: (client) => client.signupPreview(GALLERY_TOKEN),
  },
  {
    name: 'confirmSignup',
    verb: 'post',
    path: `/api/signup/confirm/${GALLERY_TOKEN}`,
    invoke: (client) => client.confirmSignup(GALLERY_TOKEN),
  },

  // moderators
  {
    name: 'myLimits',
    verb: 'get',
    path: '/api/me/limits',
    invoke: (client) => client.myLimits(),
  },
  {
    name: 'clientAudit',
    verb: 'get',
    path: '/api/client/audit',
    invoke: (client) => client.clientAudit({ clientId: 'client-1', before: 7, limit: 20 }),
  },
  {
    name: 'pendingInvitations',
    verb: 'get',
    path: '/api/client/invitations',
    invoke: (client) => client.pendingInvitations('client-1'),
  },
  {
    name: 'approveInvitation',
    verb: 'post',
    path: '/api/client/invitations/inv-1/approve',
    invoke: (client) => client.approveInvitation('inv-1'),
  },
  {
    name: 'listModerators',
    verb: 'get',
    path: `/api/events/${SLUG}/moderators`,
    invoke: (client) => client.listModerators(SLUG),
  },
  {
    name: 'inviteModerator',
    verb: 'post',
    path: `/api/events/${SLUG}/moderators`,
    invoke: (client) =>
      client.inviteModerator(SLUG, { email: 'moderateur@example.com', locale: 'fr' }),
  },
  {
    name: 'listModeratorInvitations',
    verb: 'get',
    path: `/api/events/${SLUG}/moderators/invitations`,
    invoke: (client) => client.listModeratorInvitations(SLUG),
  },
  {
    name: 'revokeModeratorInvitation',
    verb: 'del',
    path: `/api/events/${SLUG}/moderators/invitations/inv-1`,
    invoke: (client) => client.revokeModeratorInvitation(SLUG, 'inv-1'),
  },
  {
    name: 'changeMemberRole',
    verb: 'patch',
    path: `/api/events/${SLUG}/moderators/user-2`,
    invoke: (client) => client.changeMemberRole(SLUG, 'user-2', 'cohost'),
  },
  {
    name: 'revokeModerator',
    verb: 'del',
    path: `/api/events/${SLUG}/moderators/user-2`,
    invoke: (client) => client.revokeModerator(SLUG, 'user-2'),
  },
  {
    name: 'myMissions',
    verb: 'get',
    path: `/api/events/${SLUG}/missions/mine`,
    invoke: (client) => client.myMissions(SLUG),
  },
  {
    name: 'listMissions',
    verb: 'get',
    path: `/api/events/${SLUG}/missions`,
    invoke: (client) => client.listMissions(SLUG),
  },
  {
    name: 'createMission',
    verb: 'post',
    path: `/api/events/${SLUG}/missions`,
    invoke: (client) => client.createMission(SLUG, { prompt: 'un selfie', scope: 'guest' }),
  },
  {
    name: 'updateMission',
    verb: 'patch',
    path: `/api/events/${SLUG}/missions/mission-1`,
    invoke: (client) =>
      client.updateMission(SLUG, 'mission-1', { prompt: 'un selfie', scope: 'event' }),
  },
  {
    name: 'deleteMission',
    verb: 'del',
    path: `/api/events/${SLUG}/missions/mission-1`,
    invoke: (client) => client.deleteMission(SLUG, 'mission-1'),
  },
  {
    name: 'getChallenge',
    verb: 'get',
    path: `/api/events/${SLUG}/challenge`,
    invoke: (client) => client.getChallenge(SLUG),
  },
  {
    name: 'startChallenge',
    verb: 'post',
    path: `/api/events/${SLUG}/challenge`,
    invoke: (client) =>
      client.startChallenge(SLUG, {
        prompt: 'Un toast',
        missionId: 'mission-1',
        durationSeconds: 120,
      }),
  },
  {
    name: 'stopChallenge',
    verb: 'del',
    path: `/api/events/${SLUG}/challenge`,
    invoke: (client) => client.stopChallenge(SLUG),
  },
  {
    name: 'channels',
    verb: 'get',
    path: `/api/events/${SLUG}/channels`,
    invoke: (client) => client.channels(SLUG),
  },
  {
    name: 'unlinkChannel',
    verb: 'del',
    path: `/api/events/${SLUG}/channels/binding-1`,
    invoke: (client) => client.unlinkChannel(SLUG, 'binding-1'),
  },
  {
    name: 'listAnnouncements',
    verb: 'get',
    path: `/api/events/${SLUG}/announcements`,
    invoke: (client) => client.listAnnouncements(SLUG),
  },
  {
    name: 'createAnnouncement',
    verb: 'post',
    path: `/api/events/${SLUG}/announcements`,
    invoke: (client) =>
      client.createAnnouncement(SLUG, {
        text: 'Le gâteau',
        kind: 'discreet',
        durationSeconds: 900,
      }),
  },
  {
    name: 'updateAnnouncement',
    verb: 'patch',
    path: `/api/events/${SLUG}/announcements/announcement-1`,
    invoke: (client) => client.updateAnnouncement(SLUG, 'announcement-1', { text: 'Le discours' }),
  },
  {
    name: 'launchAnnouncement',
    verb: 'post',
    path: `/api/events/${SLUG}/announcements/announcement-1/launch`,
    invoke: (client) => client.launchAnnouncement(SLUG, 'announcement-1'),
  },
  {
    name: 'wallRemote',
    verb: 'get',
    path: `/api/events/${SLUG}/wall-remote`,
    invoke: (client) => client.wallRemote(SLUG),
  },
  {
    name: 'pauseWallRemote',
    verb: 'put',
    path: `/api/events/${SLUG}/wall-remote/pause`,
    invoke: (client) => client.pauseWallRemote(SLUG),
  },
  {
    name: 'featureWallPhoto',
    verb: 'put',
    path: `/api/events/${SLUG}/wall-remote/featured`,
    invoke: (client) => client.featureWallPhoto(SLUG, { photoId: 'photo-1', seconds: 30 }),
  },
  {
    name: 'clearWallFeatured',
    verb: 'del',
    path: `/api/events/${SLUG}/wall-remote/featured`,
    invoke: (client) => client.clearWallFeatured(SLUG),
  },
  {
    name: 'hideWallQr',
    verb: 'put',
    path: `/api/events/${SLUG}/wall-remote/qr`,
    invoke: (client) => client.hideWallQr(SLUG),
  },
  {
    name: 'launchWallMoment',
    verb: 'put',
    path: `/api/events/${SLUG}/wall-remote/moment`,
    invoke: (client) => client.launchWallMoment(SLUG),
  },
  {
    name: 'showWallQr',
    verb: 'del',
    path: `/api/events/${SLUG}/wall-remote/qr`,
    invoke: (client) => client.showWallQr(SLUG),
  },
  {
    name: 'endAnnouncement',
    verb: 'post',
    path: `/api/events/${SLUG}/announcements/announcement-1/end`,
    invoke: (client) => client.endAnnouncement(SLUG, 'announcement-1'),
  },
  {
    name: 'resumeWallRemote',
    verb: 'del',
    path: `/api/events/${SLUG}/wall-remote/pause`,
    invoke: (client) => client.resumeWallRemote(SLUG),
  },
  {
    name: 'deleteAnnouncement',
    verb: 'del',
    path: `/api/events/${SLUG}/announcements/announcement-1`,
    invoke: (client) => client.deleteAnnouncement(SLUG, 'announcement-1'),
  },
  {
    name: 'shareLink',
    verb: 'get',
    path: `/api/events/${SLUG}/share-link`,
    invoke: (client) => client.shareLink(SLUG),
  },
  {
    name: 'albumMailRound',
    verb: 'get',
    path: `/api/events/${SLUG}/share-link/mail`,
    invoke: (client) => client.albumMailRound(SLUG),
  },
  {
    name: 'createShareLink',
    verb: 'post',
    path: `/api/events/${SLUG}/share-link`,
    invoke: (client) => client.createShareLink(SLUG, { expiresInDays: 30 }),
  },
  {
    name: 'revokeShareLink',
    verb: 'del',
    path: `/api/events/${SLUG}/share-link`,
    invoke: (client) => client.revokeShareLink(SLUG),
  },
  {
    name: 'gallery',
    verb: 'get',
    path: `/api/gallery/${GALLERY_TOKEN}`,
    invoke: (client) => client.gallery(GALLERY_TOKEN),
  },
  {
    name: 'guestInvitePage',
    verb: 'get',
    path: '/api/i/7QX0M4TZ2KD9WB3H',
    invoke: (client) => client.guestInvitePage('7QX0M4TZ2KD9WB3H'),
  },
  {
    name: 'guestMailStop',
    verb: 'post',
    path: '/api/i/mail-stop/7QX0M4TZ2KD9WB3H',
    invoke: (client) => client.guestMailStop('7QX0M4TZ2KD9WB3H'),
  },
  {
    name: 'guestRecoverRequest',
    verb: 'post',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp/recover',
    invoke: (client) =>
      client.guestRecoverRequest('7QX0M4TZ2KD9WB3H', { email: 'lea@example.test' }),
  },
  {
    name: 'guestRecoverConfirm',
    verb: 'post',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp/recover/confirm',
    invoke: (client) => client.guestRecoverConfirm('7QX0M4TZ2KD9WB3H', 'ABCDEFGH12345678'),
  },
  {
    name: 'rsvpForm',
    verb: 'get',
    path: `/api/events/${SLUG}/rsvp-form`,
    invoke: (client) => client.rsvpForm(SLUG),
  },
  {
    name: 'saveRsvpForm',
    verb: 'put',
    path: `/api/events/${SLUG}/rsvp-form`,
    invoke: (client) => client.saveRsvpForm(SLUG, { enabled: true, form: { maybe: false } }),
  },
  {
    name: 'closeRsvps',
    verb: 'post',
    path: `/api/events/${SLUG}/rsvp-form/close`,
    invoke: (client) => client.closeRsvps(SLUG),
  },
  {
    name: 'reopenRsvps',
    verb: 'post',
    path: `/api/events/${SLUG}/rsvp-form/reopen`,
    invoke: (client) => client.reopenRsvps(SLUG),
  },
  {
    name: 'rsvps',
    verb: 'get',
    path: `/api/events/${SLUG}/rsvps`,
    invoke: (client) => client.rsvps(SLUG),
  },
  {
    name: 'addRsvp',
    verb: 'post',
    path: `/api/events/${SLUG}/rsvps`,
    invoke: (client) => client.addRsvp(SLUG, { name: 'Léa Martin', answer: 'yes', adults: 2 }),
  },
  {
    name: 'updateRsvp',
    verb: 'put',
    path: `/api/events/${SLUG}/rsvps/${RSVP_ID}`,
    invoke: (client) => client.updateRsvp(SLUG, RSVP_ID, { name: 'Léa', answer: 'no' }),
  },
  {
    name: 'deleteRsvp',
    verb: 'del',
    path: `/api/events/${SLUG}/rsvps/${RSVP_ID}`,
    invoke: (client) => client.deleteRsvp(SLUG, RSVP_ID),
  },
  {
    name: 'households',
    verb: 'get',
    path: `/api/events/${SLUG}/households`,
    invoke: (client) => client.households(SLUG),
  },
  {
    name: 'addHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/households`,
    invoke: (client) => client.addHousehold(SLUG, { name: 'Famille Martin', places: 4 }),
  },
  {
    name: 'updateHousehold',
    verb: 'put',
    path: `/api/events/${SLUG}/households/${RSVP_ID}`,
    invoke: (client) => client.updateHousehold(SLUG, RSVP_ID, { name: 'Les Martin', places: 2 }),
  },
  {
    name: 'deleteHousehold',
    verb: 'del',
    path: `/api/events/${SLUG}/households/${RSVP_ID}`,
    invoke: (client) => client.deleteHousehold(SLUG, RSVP_ID),
  },
  {
    name: 'importHouseholds',
    verb: 'post',
    path: `/api/events/${SLUG}/households/import`,
    invoke: (client) => client.importHouseholds(SLUG, 'Famille Martin ; 4'),
  },
  {
    name: 'rotateHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/households/${RSVP_ID}/rotate`,
    invoke: (client) => client.rotateHousehold(SLUG, RSVP_ID),
  },
  {
    name: 'remindHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/households/${RSVP_ID}/reminded`,
    invoke: (client) => client.remindHousehold(SLUG, RSVP_ID),
  },
  {
    name: 'fileRsvpUnderHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/rsvps/${RSVP_ID}/household`,
    invoke: (client) => client.fileRsvpUnderHousehold(SLUG, RSVP_ID, null),
  },
  {
    name: 'households',
    verb: 'get',
    path: `/api/events/${SLUG}/households`,
    invoke: (client) => client.households(SLUG),
  },
  {
    name: 'addHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/households`,
    invoke: (client) => client.addHousehold(SLUG, { name: 'Famille Martin', places: 4 }),
  },
  {
    name: 'updateHousehold',
    verb: 'put',
    path: `/api/events/${SLUG}/households/${RSVP_ID}`,
    invoke: (client) => client.updateHousehold(SLUG, RSVP_ID, { name: 'Les Martin', places: 2 }),
  },
  {
    name: 'deleteHousehold',
    verb: 'del',
    path: `/api/events/${SLUG}/households/${RSVP_ID}`,
    invoke: (client) => client.deleteHousehold(SLUG, RSVP_ID),
  },
  {
    name: 'importHouseholds',
    verb: 'post',
    path: `/api/events/${SLUG}/households/import`,
    invoke: (client) => client.importHouseholds(SLUG, 'Famille Martin ; 4'),
  },
  {
    name: 'rotateHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/households/${RSVP_ID}/rotate`,
    invoke: (client) => client.rotateHousehold(SLUG, RSVP_ID),
  },
  {
    name: 'remindHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/households/${RSVP_ID}/reminded`,
    invoke: (client) => client.remindHousehold(SLUG, RSVP_ID),
  },
  {
    name: 'fileRsvpUnderHousehold',
    verb: 'post',
    path: `/api/events/${SLUG}/rsvps/${RSVP_ID}/household`,
    invoke: (client) => client.fileRsvpUnderHousehold(SLUG, RSVP_ID, null),
  },
  {
    name: 'guestAbsentNote',
    verb: 'post',
    path: '/api/i/7QX0M4TZ2KD9WB3H/absent-note',
    invoke: (client) =>
      client.guestAbsentNote('7QX0M4TZ2KD9WB3H', { editToken: 'tok' }, { text: 'Merci' }),
  },
  {
    name: 'pushKey',
    verb: 'get',
    path: '/api/push/key',
    invoke: (client) => client.pushKey(),
  },
  {
    name: 'subscribePush',
    verb: 'post',
    path: `/api/events/${SLUG}/push-subscription`,
    invoke: (client) =>
      client.subscribePush(SLUG, {
        endpoint: 'https://fcm.googleapis.com/x',
        keys: { p256dh: 'a', auth: 'b' },
      }),
  },
  {
    name: 'unsubscribePush',
    verb: 'del',
    path: `/api/events/${SLUG}/push-subscription`,
    invoke: (client) => client.unsubscribePush(SLUG, 'https://fcm.googleapis.com/x'),
  },
  {
    name: 'unsubscribePushEverywhere',
    verb: 'del',
    path: '/api/push-subscriptions',
    invoke: (client) => client.unsubscribePushEverywhere('https://fcm.googleapis.com/x'),
  },
  {
    name: 'setRsvpDigest',
    verb: 'put',
    path: `/api/events/${SLUG}/rsvp-digest`,
    invoke: (client) => client.setRsvpDigest(SLUG, true),
  },
  {
    name: 'myFeedback',
    verb: 'get',
    path: '/api/me/feedback',
    invoke: (client) => client.myFeedback(),
  },
  {
    name: 'submitFeedback',
    verb: 'post',
    path: '/api/me/feedback',
    invoke: (client) =>
      client.submitFeedback({
        eventSlug: SLUG,
        rating: 5,
        text: 'Super',
        publish: false,
        signatureName: null,
        occasion: null,
        locale: 'fr',
      }),
  },
  {
    name: 'decideFeedbackAsk',
    verb: 'put',
    path: '/api/me/feedback/ask',
    invoke: (client) => client.decideFeedbackAsk({ eventSlug: SLUG, choice: 'later' }),
  },
  {
    name: 'unpublishFeedback',
    verb: 'patch',
    path: '/api/me/feedback',
    invoke: (client) => client.unpublishFeedback(),
  },
  {
    name: 'deleteFeedback',
    verb: 'del',
    path: '/api/me/feedback',
    invoke: (client) => client.deleteFeedback(),
  },
  {
    name: 'siteFeedback',
    verb: 'get',
    path: '/api/site/feedback',
    invoke: (client) => client.siteFeedback(),
  },
  {
    name: 'setSiteFeedbackStatus',
    verb: 'patch',
    path: '/api/site/feedback/f-1',
    invoke: (client) => client.setSiteFeedbackStatus('f-1', { status: 'published' }),
  },
  {
    name: 'deleteSiteFeedback',
    verb: 'del',
    path: '/api/site/feedback/f-1',
    invoke: (client) => client.deleteSiteFeedback('f-1'),
  },
  {
    name: 'setMailPreferences',
    verb: 'put',
    path: '/api/me/mail-preferences',
    invoke: (client) => client.setMailPreferences({ event: false }),
  },
  {
    name: 'mailPreferences',
    verb: 'get',
    path: '/api/me/mail-preferences',
    invoke: (client) => client.mailPreferences(),
  },
  {
    name: 'markRsvpsSeen',
    verb: 'post',
    path: `/api/events/${SLUG}/rsvps/seen`,
    invoke: (client) => client.markRsvpsSeen(SLUG),
  },
  {
    name: 'guestRsvpCreate',
    verb: 'post',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp',
    invoke: (client) =>
      client.guestRsvpCreate('7QX0M4TZ2KD9WB3H', { name: 'Léa Martin', answer: 'yes', adults: 2 }),
  },
  {
    name: 'guestInviteAddress',
    verb: 'get',
    path: '/api/i/7QX0M4TZ2KD9WB3H/address',
    invoke: (client) => client.guestInviteAddress('7QX0M4TZ2KD9WB3H', { editToken: 'secret' }),
  },
  {
    name: 'guestHousehold',
    verb: 'get',
    path: '/api/i/7QX0M4TZ2KD9WB3H/household',
    invoke: (client) => client.guestHousehold('7QX0M4TZ2KD9WB3H', 'AAAAAAAAAAAAAAAA'),
  },
  {
    name: 'guestHouseholdRsvpCreate',
    verb: 'post',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp',
    invoke: (client) =>
      client.guestHouseholdRsvpCreate('7QX0M4TZ2KD9WB3H', 'AAAAAAAAAAAAAAAA', {
        name: 'Famille Martin',
        answer: 'yes',
        adults: 2,
      }),
  },
  {
    name: 'guestHouseholdRsvpUpdate',
    verb: 'put',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp',
    invoke: (client) =>
      client.guestHouseholdRsvpUpdate('7QX0M4TZ2KD9WB3H', 'AAAAAAAAAAAAAAAA', {
        name: 'Famille Martin',
        answer: 'no',
      }),
  },
  {
    name: 'guestHouseholdRsvpDelete',
    verb: 'del',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp',
    invoke: (client) => client.guestHouseholdRsvpDelete('7QX0M4TZ2KD9WB3H', 'AAAAAAAAAAAAAAAA'),
  },
  {
    name: 'guestRsvp',
    verb: 'get',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp',
    invoke: (client) => client.guestRsvp('7QX0M4TZ2KD9WB3H', 'edit-token'),
  },
  {
    name: 'guestRsvpUpdate',
    verb: 'put',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp',
    invoke: (client) =>
      client.guestRsvpUpdate('7QX0M4TZ2KD9WB3H', 'edit-token', { name: 'Léa', answer: 'no' }),
  },
  {
    name: 'guestRsvpDelete',
    verb: 'del',
    path: '/api/i/7QX0M4TZ2KD9WB3H/rsvp',
    invoke: (client) => client.guestRsvpDelete('7QX0M4TZ2KD9WB3H', 'edit-token'),
  },
  {
    name: 'guestInvite',
    verb: 'get',
    path: `/api/events/${SLUG}/guest-invite`,
    invoke: (client) => client.guestInvite(SLUG),
  },
  {
    name: 'saveGuestInvite',
    verb: 'put',
    path: `/api/events/${SLUG}/guest-invite`,
    invoke: (client) => client.saveGuestInvite(SLUG, { title: 'Léa fête ses 40 ans' }),
  },
  {
    name: 'getEventMenu',
    verb: 'get',
    path: `/api/events/${SLUG}/menu`,
    invoke: (client) => client.getEventMenu(SLUG),
  },
  {
    name: 'saveEventMenu',
    verb: 'put',
    path: `/api/events/${SLUG}/menu`,
    invoke: (client) =>
      client.saveEventMenu(SLUG, {
        courses: [{ label: 'Plat', dishes: ['Bœuf bourguignon'] }],
        showOnInvite: true,
      }),
  },
  {
    name: 'enableGuestInvite',
    verb: 'post',
    path: `/api/events/${SLUG}/guest-invite/enable`,
    invoke: (client) => client.enableGuestInvite(SLUG),
  },
  {
    name: 'disableGuestInvite',
    verb: 'post',
    path: `/api/events/${SLUG}/guest-invite/disable`,
    invoke: (client) => client.disableGuestInvite(SLUG),
  },
  {
    name: 'guestInviteCancellation',
    verb: 'get',
    path: `/api/events/${SLUG}/guest-invite/cancellation`,
    invoke: (client) => client.guestInviteCancellation(SLUG),
  },
  {
    name: 'cancelGuestInvite',
    verb: 'post',
    path: `/api/events/${SLUG}/guest-invite/cancel`,
    invoke: (client) => client.cancelGuestInvite(SLUG),
  },
  {
    name: 'restoreGuestInvite',
    verb: 'post',
    path: `/api/events/${SLUG}/guest-invite/restore`,
    invoke: (client) => client.restoreGuestInvite(SLUG),
  },
  {
    name: 'rotateGuestInviteToken',
    verb: 'post',
    path: `/api/events/${SLUG}/guest-invite/rotate`,
    invoke: (client) => client.rotateGuestInviteToken(SLUG),
  },
  {
    name: 'unlockGallery',
    verb: 'post',
    path: `/api/gallery/${GALLERY_TOKEN}/unlock`,
    invoke: (client) => client.unlockGallery(GALLERY_TOKEN, 'une phrase de passe'),
  },
  {
    name: 'galleryPhotos',
    verb: 'get',
    path: `/api/gallery/${GALLERY_TOKEN}/photos`,
    invoke: (client) => client.galleryPhotos(GALLERY_TOKEN, null),
  },
  {
    name: 'siteClients',
    verb: 'get',
    path: '/api/site/clients',
    invoke: (client) => client.siteClients(),
  },
  {
    name: 'siteClientEvents',
    verb: 'get',
    path: `/api/site/clients/${CLIENT}/events`,
    invoke: (client) => client.siteClientEvents(CLIENT),
  },
  {
    name: 'siteClientStats',
    verb: 'get',
    path: `/api/site/clients/${CLIENT}/stats`,
    invoke: (client) => client.siteClientStats(CLIENT),
  },
  {
    name: 'siteActivation',
    verb: 'get',
    path: '/api/site/activation',
    invoke: (client) => client.siteActivation('all'),
  },
  {
    name: 'siteDiagnostic',
    verb: 'get',
    path: '/api/site/diagnostic',
    invoke: (client) => client.siteDiagnostic(),
  },
  {
    name: 'siteServer',
    verb: 'get',
    path: '/api/site/server',
    invoke: (client) => client.siteServer(),
  },
  {
    name: 'siteStats',
    verb: 'get',
    path: '/api/site/stats',
    invoke: (client) => client.siteStats('all'),
  },
  {
    name: 'siteAccounts',
    verb: 'get',
    path: '/api/site/accounts',
    invoke: (client) => client.siteAccounts(),
  },
  {
    name: 'siteAudit',
    verb: 'get',
    path: '/api/site/audit',
    invoke: (client) => client.siteAudit(),
  },
  {
    name: 'siteLookupEvents',
    verb: 'get',
    path: '/api/site/events/lookup',
    invoke: (client) => client.siteLookupEvents('mariage-de-camille'),
  },
  {
    name: 'siteEventState',
    verb: 'get',
    path: `/api/site/events/${CLIENT}`,
    invoke: (client) => client.siteEventState(CLIENT),
  },
  {
    name: 'sitePhotoState',
    verb: 'get',
    path: `/api/site/photos/${CLIENT}`,
    invoke: (client) => client.sitePhotoState(CLIENT),
  },
  {
    name: 'siteGuestbookState',
    verb: 'get',
    path: `/api/site/guestbook-entries/${CLIENT}`,
    invoke: (client) => client.siteGuestbookState(CLIENT),
  },
  ...(
    [
      ['siteTakeDownGuestbookEntry', 'guestbook-entries', 'take-down'],
      ['siteRestoreGuestbookEntry', 'guestbook-entries', 'restore'],
      ['siteTakeDownPhoto', 'photos', 'take-down'],
      ['siteRestorePhoto', 'photos', 'restore'],
      ['siteTakeDownEvent', 'events', 'take-down'],
      ['siteRestoreEvent', 'events', 'restore'],
      ['siteHoldEventPurge', 'events', 'purge-hold'],
      ['siteReleaseEventPurge', 'events', 'purge-release'],
    ] as const
  ).map(([name, noun, verb]): EndpointCase => ({
    name,
    verb: 'post',
    path: `/api/site/${noun}/${CLIENT}/${verb}`,
    invoke: (client) => client[name](CLIENT, 'Signalement reçu'),
  })),
  {
    name: 'siteClientDefaults',
    verb: 'get',
    path: '/api/site/client-defaults',
    invoke: (client) => client.siteClientDefaults(),
  },
  {
    name: 'siteProvisionClient',
    verb: 'post',
    path: '/api/site/clients',
    invoke: (client) =>
      client.siteProvisionClient({
        clientName: 'Atelier Alpha',
        ownerEmail: 'camille@example.com',
        locale: 'fr',
      }),
  },
  {
    name: 'siteRenameClient',
    verb: 'patch',
    path: `/api/site/clients/${CLIENT}`,
    invoke: (client) => client.siteRenameClient(CLIENT, 'Atelier Beta'),
  },
  {
    name: 'siteSetCeilings',
    verb: 'put',
    path: `/api/site/clients/${CLIENT}/ceilings`,
    invoke: (client) => client.siteSetCeilings(CLIENT, { maxEvents: 3 }, 'Forfait mis à jour'),
  },
  {
    name: 'siteSuspendClient',
    verb: 'post',
    path: `/api/site/clients/${CLIENT}/suspend`,
    invoke: (client) => client.siteSuspendClient(CLIENT),
  },
  {
    name: 'siteResumeClient',
    verb: 'post',
    path: `/api/site/clients/${CLIENT}/resume`,
    invoke: (client) => client.siteResumeClient(CLIENT),
  },
  {
    name: 'siteInviteToClient',
    verb: 'post',
    path: `/api/site/clients/${CLIENT}/invitations`,
    invoke: (client) =>
      client.siteInviteToClient(CLIENT, {
        email: 'sacha@example.com',
        role: 'member',
        locale: 'fr',
      }),
  },
  {
    name: 'siteOffboardClient',
    verb: 'post',
    path: `/api/site/clients/${CLIENT}/offboard`,
    invoke: (client) => client.siteOffboardClient(CLIENT, 30),
  },
  {
    name: 'siteEraseClient',
    verb: 'post',
    path: `/api/site/clients/${CLIENT}/erase`,
    invoke: (client) => client.siteEraseClient(CLIENT),
  },
  {
    name: 'siteDisableAccount',
    verb: 'post',
    path: `/api/site/accounts/${ACCOUNT}/disable`,
    invoke: (client) => client.siteDisableAccount(ACCOUNT),
  },
  {
    name: 'siteEnableAccount',
    verb: 'post',
    path: `/api/site/accounts/${ACCOUNT}/enable`,
    invoke: (client) => client.siteEnableAccount(ACCOUNT),
  },
  {
    name: 'siteDeleteAccount',
    verb: 'del',
    path: `/api/site/accounts/${ACCOUNT}`,
    invoke: (client) => client.siteDeleteAccount(ACCOUNT),
  },
  {
    name: 'siteResetPassword',
    verb: 'post',
    path: `/api/site/accounts/${ACCOUNT}/password-reset`,
    invoke: (client) => client.siteResetPassword(ACCOUNT, { locale: 'fr' }),
  },
  {
    name: 'siteSignups',
    verb: 'get',
    path: '/api/site/signups',
    invoke: (client) => client.siteSignups('pending'),
  },
  {
    name: 'siteSignupOrigins',
    verb: 'get',
    path: '/api/site/signups/origins',
    invoke: (client) => client.siteSignupOrigins(),
  },
  {
    name: 'siteSignupPages',
    verb: 'get',
    path: '/api/site/signups/pages',
    invoke: (client) => client.siteSignupPages(),
  },
  {
    name: 'siteAnnouncements',
    verb: 'get',
    path: '/api/site/announcements',
    invoke: (client) => client.siteAnnouncements(),
  },
  {
    name: 'siteSendAnnouncement',
    verb: 'post',
    path: '/api/site/announcements',
    invoke: (client) => client.siteSendAnnouncement({ subject: 'Sujet', text: 'Texte' }),
  },
  {
    name: 'siteApproveSignup',
    verb: 'post',
    path: `/api/site/signups/${CLIENT}/approve`,
    invoke: (client) => client.siteApproveSignup(CLIENT),
  },
  {
    name: 'siteRefuseSignup',
    verb: 'post',
    path: `/api/site/signups/${CLIENT}/refuse`,
    invoke: (client) => client.siteRefuseSignup(CLIENT, true),
  },
]

describe('the token of a guest’s own reply (spec 30)', () => {
  const INVITE = '7QX0M4TZ2KD9WB3H'

  it('travels in the X-Rsvp-Token header of the read, the change and the deletion, never in a path', async () => {
    const client = subject()

    await client.guestRsvp(INVITE, 'tok/en')
    await client.guestRsvpUpdate(INVITE, 'tok/en', { name: 'Léa', answer: 'no' })
    await client.guestRsvpDelete(INVITE, 'tok/en')

    expect(calls.map((call) => call.headers)).toEqual([
      { 'X-Rsvp-Token': 'tok/en' },
      { 'X-Rsvp-Token': 'tok/en' },
      { 'X-Rsvp-Token': 'tok/en' },
    ])
    expect(calls.map((call) => call.path).join(' ')).not.toContain('tok')
  })

  it('is not sent with the creation, which has none yet: the server mints it', async () => {
    await subject().guestRsvpCreate(INVITE, { name: 'Léa', answer: 'yes' })

    expect(calls[0]?.headers).toBeUndefined()
  })
})

describe('the preparation checklist’s requests (spec 38)', () => {
  it('sends the key of a fact in the body of the agreement, and nothing else', async () => {
    await subject().acknowledgePreparation(SLUG, 'moderation')

    expect(only()).toMatchObject({
      verb: 'post',
      path: `/api/events/${SLUG}/preparation/ack`,
      body: { key: 'moderation' },
    })
  })
})

describe('the question about a date not saved yet (spec 54)', () => {
  it('sends the date in the query, leaving out what there is not', async () => {
    await subject().eventDateNotice(SLUG, {
      startsAt: null,
      startTimeKnown: false,
      timeZone: null,
      endsAt: null,
    })

    expect(only().query).toEqual({
      startsAt: undefined,
      startTimeKnown: 'false',
      timeZone: undefined,
    })
  })
})

describe('every endpoint addresses the documented method and path', () => {
  it.each(ENDPOINTS)('$name → $verb $path', async ({ verb, path, invoke }) => {
    await invoke(subject())

    expect(only()).toMatchObject({ verb, path })
  })

  it('covers every method the client exposes', () => {
    // A method added without a row here would ship unpinned, which is how the 1.0 QR
    // parameter drifted in the first place.
    const named = new Set(ENDPOINTS.map((endpoint) => endpoint.name))
    const missing = Object.entries(subject())
      .filter(([name, value]) => typeof value === 'function' && !named.has(name))
      .map(([name]) => name)
      .sort()

    // The link builders return a string rather than making a request, so they are
    // pinned in their own block below instead.
    expect(missing).toEqual([
      'albumBookCoverUrl',
      'albumBookPrintUrl',
      'albumBookUrl',
      'albumExportUrl',
      'albumUrl',
      'bestOfUrl',
      'guestFeedStreamUrl',
      'guestbookVoiceUrl',
      'moderationStreamUrl',
      'reelUrl',
      'rsvpExportUrl',
      'streamUrl',
    ])
  })
})

describe('the rehearsal’s guest (spec 38)', () => {
  it('sends the key in the body of the arrival, and nothing for a real guest', async () => {
    await subject().join('H7K2QM', null, 'the-key')
    expect(only().body).toEqual({ joinCode: 'H7K2QM', displayName: null, testToken: 'the-key' })
  })

  it('does not name a key for a real guest', async () => {
    await subject().join('H7K2QM', 'Léa')
    expect(only().body).toEqual({ joinCode: 'H7K2QM', displayName: 'Léa' })
  })
})

describe('the wall’s reader (spec 38)', () => {
  it('says nothing about who reads by default: the server answers a guest’s feed', async () => {
    await subject().wall(SLUG)

    expect(only().query).toBeUndefined()
  })

  it('asks for the room by name when the projector reads', async () => {
    await subject().wall(SLUG, undefined, 'room')

    expect(only().query).toEqual({ audience: 'room' })
  })
})

describe('event scoping', () => {
  it('escapes a slug that contains a path separator', async () => {
    await subject().wall('gala/autre')

    expect(only().path).toBe('/api/events/gala%2Fautre/wall')
  })

  it('escapes a photo id that contains a path separator', async () => {
    await subject().moderate('gala', '../p1', 'publish')

    expect(only().path).toBe('/api/events/gala/photos/..%2Fp1/status')
  })
})

describe('what comes back', () => {
  it('returns the server’s DTO to the caller unchanged', async () => {
    reply = { id: 'event-1', slug: SLUG, name: 'Camille & Sacha' }

    await expect(subject().getEvent(SLUG)).resolves.toEqual(reply)
  })

  it('propagates a refusal as the ApiError the transport raised', async () => {
    // The console branches on `code` and `isClientFault`. A client that wrapped or
    // swallowed the error would leave it with nothing to branch on.
    const refusal = new ApiError(409, 'photo.illegalTransition')

    const failure = await createApi(refuses(refusal))
      .moderate(SLUG, PHOTO, 'publish')
      .catch((cause: unknown) => cause)

    expect(failure).toBe(refusal)
  })
})

describe('the shared gallery’s requests', () => {
  it('posts the gallery password in a body, never in the address', async () => {
    await subject().unlockGallery(GALLERY_TOKEN, 'une phrase de passe')

    expect(only().path).not.toContain('phrase')
    expect(only().body).toEqual({ password: 'une phrase de passe' })
  })

  it('sends only the choices the host made for a new link', async () => {
    await subject().createShareLink(SLUG, { expiresInDays: 7, password: '' })

    // An empty password field is "no password", not a 400 for a string too short.
    expect(only().body).toEqual({ expiresInDays: 7 })
  })

  it('sends a password the host did type', async () => {
    await subject().createShareLink(SLUG, { password: 'une phrase de passe' })

    expect(only().body).toEqual({ password: 'une phrase de passe' })
  })

  it('asks for the mail to the guests only when the host ticked it', async () => {
    await subject().createShareLink(SLUG, { mailGuests: true })
    await subject().createShareLink(SLUG, { mailGuests: false })

    expect(calls.map((call) => call.body)).toEqual([{ mailGuests: true }, {}])
  })

  it('asks for the next page with the cursor the server sealed, and the first without one', async () => {
    await subject().galleryPhotos(GALLERY_TOKEN, 'scellé.1')
    await subject().galleryPhotos(GALLERY_TOKEN, null)

    expect(calls.map((call) => call.query)).toEqual([{ cursor: 'scellé.1' }, undefined])
  })
})

describe('request bodies', () => {
  it('sends the join code and the chosen display name', async () => {
    await subject().join('H7K2QM', 'Léa')

    expect(only().body).toEqual({ joinCode: 'H7K2QM', displayName: 'Léa' })
  })

  it('sends a null display name for a guest who stays anonymous', async () => {
    // Omitting the field would make "anonymous" indistinguishable from "not asked",
    // and the server's schema treats the two differently.
    await subject().join('H7K2QM', null)

    expect(only().body).toEqual({ joinCode: 'H7K2QM', displayName: null })
  })

  it('sends the decision the moderator pressed', async () => {
    await subject().moderate(SLUG, PHOTO, 'hide')

    expect(only().body).toEqual({ decision: 'hide' })
  })

  it('sends the whole selection in one bulk decision', async () => {
    await subject().moderateBulk(SLUG, ['photo-1', 'photo-2'], 'publish')

    expect(only().body).toEqual({ photoIds: ['photo-1', 'photo-2'], decision: 'publish' })
  })

  it('sends only the settings the host changed', async () => {
    // A partial PATCH: sending the untouched fields back would overwrite a change made
    // from another device in the meantime.
    await subject().updateSettings(SLUG, { moderation: 'auto' })

    expect(only().body).toEqual({ moderation: 'auto' })
  })

  it('sends the venue photograph as one multipart part named photo', async () => {
    const file = new File(['bytes'], 'lieu.jpg', { type: 'image/jpeg' })

    await subject().putVenuePhoto(SLUG, file)

    const body = only().body
    expect(body).toBeInstanceOf(FormData)
    expect((body as FormData).get('photo')).toBe(file)
    expect([...(body as FormData).keys()]).toEqual(['photo'])
  })

  it('sends the logo as one multipart part named file', async () => {
    const file = new File(['bytes'], 'logo.png', { type: 'image/png' })

    await subject().putEventLogo(SLUG, file)

    const body = only().body
    expect(body).toBeInstanceOf(FormData)
    expect((body as FormData).get('file')).toBe(file)
    expect([...(body as FormData).keys()]).toEqual(['file'])
  })

  it('sends the address and the page language with an invitation, and no password', async () => {
    // The body that shipped in 2.x carried a temporary password, and `moderatorInvitationBody`
    // is `.strict()`: since 3.0 it refuses one. The invitation is a link the invitee accepts,
    // and the form sends an address and the language of the page, nothing else.
    await subject().inviteModerator(SLUG, { email: 'sacha@example.com', locale: 'en' })

    expect(only().body).toEqual({ email: 'sacha@example.com', locale: 'en' })
  })
})

describe('the signup requests', () => {
  it('sends the whole form, honeypot included, as the one body the server reads', async () => {
    await subject().requestSignup({
      email: 'lea@example.org',
      clientName: 'Mariage de Léa',
      note: 'Cinquante invités',
      eventDate: '2027-06-12',
      locale: 'de',
      website: '',
    })

    expect(only().body).toEqual({
      email: 'lea@example.org',
      clientName: 'Mariage de Léa',
      note: 'Cinquante invités',
      eventDate: '2027-06-12',
      locale: 'de',
      website: '',
    })
  })

  it('sends the confirmation press with no body, the token in the address', async () => {
    await subject().confirmSignup(GALLERY_TOKEN)

    expect(only().body).toBeUndefined()
  })

  it('sends the name, the password and the tick of the terms chosen on the confirmation page (spec 37)', async () => {
    await subject().confirmSignup(GALLERY_TOKEN, {
      displayName: 'Léa',
      password: 'un-mot-de-passe-long',
      acceptTerms: true,
    })

    expect(only().body).toEqual({
      displayName: 'Léa',
      password: 'un-mot-de-passe-long',
      acceptTerms: true,
    })
  })
})

describe('the account-token requests', () => {
  it('sends the address and the language of the page with a reset request', async () => {
    // The language is the one the mail is written in; the server's body is `.strict()`.
    await subject().requestPasswordReset('camille@example.com', 'de')

    expect(only().body).toEqual({ email: 'camille@example.com', locale: 'de' })
  })

  it('sends the token in the body of a reset, never in a URL the client builds', async () => {
    await subject().confirmPasswordReset(GALLERY_TOKEN, 'une-phrase-de-passe-longue')

    expect(only()).toMatchObject({
      path: '/api/auth/password-reset/confirm',
      body: { token: GALLERY_TOKEN, password: 'une-phrase-de-passe-longue' },
    })
  })

  it('sends a name and a password to create an account, and nothing that names one', async () => {
    // `acceptInvitationBody` is `.strict()`: no field can name the account an acceptance
    // attaches, so the client has no way to send one.
    await subject().acceptInvitation(GALLERY_TOKEN, {
      kind: 'newAccount',
      displayName: 'Camille',
      password: 'une-phrase-de-passe-longue',
    })

    expect(only().body).toEqual({ displayName: 'Camille', password: 'une-phrase-de-passe-longue' })
  })

  it('sends an empty body for the account that is already signed in', async () => {
    await subject().acceptInvitation(GALLERY_TOKEN, { kind: 'signedInAccount' })

    expect(only().body).toEqual({})
  })

  it('carries the tick of the terms of use when the page has one to send, for either form (G2-20)', async () => {
    await subject().acceptInvitation(GALLERY_TOKEN, {
      kind: 'newAccount',
      displayName: 'Camille',
      password: 'une-phrase-de-passe-longue',
      acceptTerms: true,
    })
    expect(only().body).toEqual({
      displayName: 'Camille',
      password: 'une-phrase-de-passe-longue',
      acceptTerms: true,
    })
  })

  it('carries the tick alone for the account that is already signed in (G2-20)', async () => {
    await subject().acceptInvitation(GALLERY_TOKEN, { kind: 'signedInAccount', acceptTerms: true })

    expect(only().body).toEqual({ acceptTerms: true })
  })

  it('escapes a token before it becomes a path segment', async () => {
    // The token comes out of the address bar, which is whatever somebody typed.
    await subject().invitation('a/b?c')

    expect(only().path).toBe('/api/invitations/a%2Fb%3Fc')
  })
})

describe('the operator’s console requests', () => {
  it('sends the reason with the ceilings, in one body, as a PUT', async () => {
    await subject().siteSetCeilings(
      CLIENT,
      { maxEvents: 3, maxTotalBytes: null },
      'Forfait mis à jour',
    )

    expect(only()).toMatchObject({
      verb: 'put',
      body: { ceilings: { maxEvents: 3, maxTotalBytes: null }, reason: 'Forfait mis à jour' },
    })
  })

  it('keeps an explicit null in a ceilings patch, because null is how a ceiling is removed', async () => {
    await subject().siteSetCeilings(CLIENT, { maxRetentionDays: null }, 'Plus de limite')

    expect(JSON.stringify(only().body)).toContain('"maxRetentionDays":null')
  })

  it('sends the owner’s language with the invitation, which is the language it is mailed in', async () => {
    await subject().siteProvisionClient({
      clientName: 'Atelier Alpha',
      ownerEmail: 'camille@example.com',
      locale: 'de',
      ceilings: { maxEvents: 1 },
    })

    expect(only().body).toEqual({
      clientName: 'Atelier Alpha',
      ownerEmail: 'camille@example.com',
      locale: 'de',
      ceilings: { maxEvents: 1 },
    })
  })

  it('sends the window of an offboarding as whole days in one key, and nothing else', async () => {
    await subject().siteOffboardClient(CLIENT, 30)

    expect(only().body).toEqual({ graceDays: 30 })
  })

  it('deletes an account by its id alone, with no body', async () => {
    await subject().siteDeleteAccount(ACCOUNT)

    expect(only()).toMatchObject({ verb: 'del', path: `/api/site/accounts/${ACCOUNT}` })
  })

  it('sends an empty body for a suspension that tells the host everything it can', async () => {
    await subject().siteSuspendClient(CLIENT)
    expect(only().body).toEqual({})
  })

  it('carries the notice to the host (spec 32, A4) in the body of every act that may write to them, and nothing when it is not given', async () => {
    const notice = { notifyHost: false }
    await subject().siteSuspendClient(CLIENT, notice)
    expect(only().body).toEqual({ notifyHost: false })

    for (const [call, body] of [
      [
        () => subject().siteResumeClient(CLIENT, { hostReason: 'Levée.' }),
        { hostReason: 'Levée.' },
      ],
      [
        () => subject().siteOffboardClient(CLIENT, 30, notice),
        { graceDays: 30, notifyHost: false },
      ],
      [() => subject().siteEraseClient(CLIENT, notice), { notifyHost: false }],
      [
        () => subject().siteTakeDownPhoto(CLIENT, 'r', { hostReason: 'x' }),
        { reason: 'r', hostReason: 'x' },
      ],
      [
        () => subject().siteTakeDownGuestbookEntry(CLIENT, 'r', notice),
        { reason: 'r', notifyHost: false },
      ],
      [() => subject().siteTakeDownEvent(CLIENT, 'r', notice), { reason: 'r', notifyHost: false }],
    ] as const) {
      await call()
      expect(calls.at(-1)?.body).toEqual(body)
    }
  })

  it('asks for the audit older than a line, for one client, in one page size', async () => {
    await subject().siteAudit({ clientId: CLIENT, before: 17, limit: 50 })

    expect(only().query).toEqual({ clientId: CLIENT, before: 17, limit: 50 })
  })

  it('sends the reason of a takedown, and nothing else, as the body', async () => {
    await subject().siteTakeDownEvent(CLIENT, 'Signalement reçu')

    expect(only().body).toEqual({ reason: 'Signalement reçu' })
  })

  it('sends the lookup as one query parameter, which is what the operator typed', async () => {
    await subject().siteLookupEvents('mariage de camille')

    expect(only().query).toEqual({ q: 'mariage de camille' })
  })

  it('escapes an id before it becomes a path segment', async () => {
    await subject().siteSuspendClient('a/b')

    expect(only().path).toBe('/api/site/clients/a%2Fb/suspend')
  })
})

describe('the operator’s signup requests (spec 31)', () => {
  it('asks for one status at a time, in the query', async () => {
    await subject().siteSignups('refused')

    expect(only()).toMatchObject({
      verb: 'get',
      path: '/api/site/signups',
      query: { status: 'refused' },
    })
  })

  it('sends the page size and the opaque cursor of the page it continues', async () => {
    await subject().siteSignups('pending', { limit: 50, before: 'c3VpdGU' })

    expect(only().query).toEqual({ status: 'pending', limit: 50, before: 'c3VpdGU' })
  })

  it('sends the ceilings the operator changed and nothing else on approval, a null lifting one', async () => {
    await subject().siteApproveSignup(CLIENT, { ceilings: { maxEvents: 2, maxLiveDays: null } })

    expect(JSON.stringify(only().body)).toBe('{"ceilings":{"maxEvents":2,"maxLiveDays":null}}')
  })

  it('sends an empty body on an approval that changes no ceiling', async () => {
    await subject().siteApproveSignup(CLIENT)

    expect(only().body).toEqual({})
  })

  it('sends whether the person is told, as a boolean, on a refusal', async () => {
    await subject().siteRefuseSignup(CLIENT, false)

    expect(only().body).toEqual({ notify: false })
  })

  it('puts an id with a slash in it into one path segment', async () => {
    await subject().siteApproveSignup('a/b')

    expect(only().path).toBe('/api/site/signups/a%2Fb/approve')
  })
})

describe('the moderation queue query', () => {
  it('asks for nothing but the endpoint when no filter is set', async () => {
    await subject().moderationQueue(SLUG)

    expect(only().query).toEqual({})
  })

  it('carries the filter and the page size when they are set', async () => {
    await subject().moderationQueue(SLUG, { status: 'pending', limit: 50 })

    expect(only().query).toEqual({ status: 'pending', limit: 50 })
  })

  it('omits a page size of zero rather than asking for an empty page', async () => {
    await subject().moderationQueue(SLUG, { limit: 0 })

    expect(only().query).toEqual({})
  })

  it('passes the caller’s cancellation through on a read', async () => {
    // Every admin loader aborts on unmount. A signal dropped here leaves a fetch
    // running against a screen that is gone.
    const controller = new AbortController()

    await subject().moderationQueue(SLUG, {}, controller.signal)

    expect(only().signal).toBe(controller.signal)
  })
})

describe('the multipart upload', () => {
  const aFile = (name: string): File => new File(['bytes'], name, { type: 'image/jpeg' })

  it('sends every chosen file under the photos field', async () => {
    await subject().uploadPhotos(SLUG, { files: [aFile('un.jpg'), aFile('deux.jpg')] })

    const names = only()
      .form?.getAll('photos')
      .map((part) => (part instanceof File ? part.name : ''))
    expect(names).toEqual(['un.jpg', 'deux.jpg'])
  })

  it('sends the rehearsal’s key as X-Test-Token, and no header for a real upload', async () => {
    await subject().uploadPhotos(SLUG, { files: [aFile('un.jpg')], testToken: 'the-key' })
    expect(only().headers).toEqual({ 'x-test-token': 'the-key' })
  })

  it('sends no extra header for a real guest’s upload', async () => {
    await subject().uploadPhotos(SLUG, { files: [aFile('un.jpg')] })
    expect(only().headers).toBeUndefined()
  })

  it('sends the caption the guest wrote', async () => {
    await subject().uploadPhotos(SLUG, { files: [aFile('un.jpg')], caption: 'Les confettis' })

    expect(only().form?.get('caption')).toBe('Les confettis')
  })

  it.each([
    ['an untouched field', ''],
    ['a field the guest cleared', null],
  ])('omits the caption for %s, rather than failing validation', async (_case, caption) => {
    // The server distinguishes "no caption" from an invalid one, so an empty string
    // would turn a guest who never opened the field into a 400.
    await subject().uploadPhotos(SLUG, { files: [aFile('un.jpg')], caption })

    expect(only().form?.has('caption')).toBe(false)
  })

  it('forwards the progress handler, so the guest sees the bytes move', async () => {
    const seen: number[] = []

    await subject().uploadPhotos(SLUG, {
      files: [aFile('un.jpg')],
      onProgress: (progress) => seen.push(progress.percent),
    })
    only().onProgress?.({ loaded: 1, total: 4, percent: 25 })

    expect(seen).toEqual([25])
  })

  it('forwards the cancellation signal, so a removed row stops uploading', async () => {
    const controller = new AbortController()

    await subject().uploadPhotos(SLUG, { files: [aFile('un.jpg')], signal: controller.signal })

    expect(only().signal).toBe(controller.signal)
  })
})

describe('the voice message upload', () => {
  const aRecording = (): File => new File(['bytes'], 'message-vocal.webm', { type: 'audio/webm' })

  it('sends the recording under the voice field, the only one the route accepts', async () => {
    // `photos` or `clip` here is `upload.unexpectedField` after a megabyte has gone up a venue's Wi-Fi.
    await subject().leaveVoiceMessage(SLUG, { file: aRecording() })

    const part = only().form?.get('voice')
    expect(part instanceof File ? part.name : null).toBe('message-vocal.webm')
    expect(only().form?.has('photos')).toBe(false)
    expect(only().form?.has('clip')).toBe(false)
  })

  it('sends the caption ahead of the file, and nothing else about the recording', async () => {
    // The route refuses any other part (`request.invalid`): a duration or a size the phone
    // measured is not believed, so it is not sent.
    await subject().leaveVoiceMessage(SLUG, { file: aRecording(), caption: 'Pour vous deux' })

    const names = [...(only().form?.keys() ?? [])]
    expect(names).toEqual(['caption', 'voice'])
    expect(only().form?.get('caption')).toBe('Pour vous deux')
  })

  it.each([
    ['null', null],
    ['an empty line', ''],
  ])('omits the caption for %s', async (_case, caption) => {
    await subject().leaveVoiceMessage(SLUG, { file: aRecording(), caption })

    expect(only().form?.has('caption')).toBe(false)
  })
})

describe('the clip upload', () => {
  const aClip = (name: string): File => new File(['bytes'], name, { type: 'video/mp4' })

  it('sends the recording under the clip field, which is the only one multer accepts', async () => {
    // `photos` here is `LIMIT_UNEXPECTED_FILE` before a line of our code runs, and the
    // guest would see a generic failure after pushing eighty megabytes.
    await subject().uploadClip(SLUG, { file: aClip('premiere-danse.mp4') })

    const part = only().form?.get('clip')
    expect(part instanceof File ? part.name : null).toBe('premiere-danse.mp4')
    expect(only().form?.has('photos')).toBe(false)
  })

  it('sends the caption the guest wrote', async () => {
    await subject().uploadClip(SLUG, { file: aClip('un.mp4'), caption: 'La première danse' })

    expect(only().form?.get('caption')).toBe('La première danse')
  })

  it('sends the mission the clip is for, ahead of the file', async () => {
    await subject().uploadClip(SLUG, { file: aClip('un.mp4'), missionId: 'mission-a' })

    const names = [...(only().form?.keys() ?? [])]
    expect(only().form?.get('missionId')).toBe('mission-a')
    expect(names.indexOf('missionId')).toBeLessThan(names.indexOf('clip'))
  })

  it.each([
    ['null', null],
    ['an empty id', ''],
  ])('omits the mission for %s', async (_case, missionId) => {
    await subject().uploadClip(SLUG, { file: aClip('un.mp4'), missionId })

    expect(only().form?.has('missionId')).toBe(false)
  })

  it.each([
    ['an untouched field', ''],
    ['a field the guest cleared', null],
  ])('omits the caption for %s, rather than failing validation', async (_case, caption) => {
    await subject().uploadClip(SLUG, { file: aClip('un.mp4'), caption })

    expect(only().form?.has('caption')).toBe(false)
  })

  it('forwards the progress handler, because a clip is a minute of venue Wi-Fi', async () => {
    const seen: number[] = []

    await subject().uploadClip(SLUG, {
      file: aClip('un.mp4'),
      onProgress: (progress) => seen.push(progress.percent),
    })
    only().onProgress?.({ loaded: 1, total: 4, percent: 25 })

    expect(seen).toEqual([25])
  })

  it('forwards the cancellation signal', async () => {
    const controller = new AbortController()

    await subject().uploadClip(SLUG, { file: aClip('un.mp4'), signal: controller.signal })

    expect(only().signal).toBe(controller.signal)
  })

  it('encodes a job id into the path rather than into the query', async () => {
    await subject().clipJob(SLUG, 'a/b')

    expect(only().path).toBe(`/api/events/${SLUG}/clips/a%2Fb`)
  })
})

describe('links the app builds rather than requests', () => {
  it('points the album download at the documented ZIP endpoint', () => {
    expect(subject().albumUrl(SLUG)).toBe(`/api/events/${SLUG}/album.zip`)
  })

  it('points the favourites download at the documented ZIP endpoint', () => {
    expect(subject().bestOfUrl(SLUG)).toBe(`/api/events/${SLUG}/best-of.zip`)
  })

  it('posts the book form in a body, never in the address', async () => {
    await subject().requestAlbumBook(SLUG, {
      title: 'Mariage',
      subtitle: '',
      style: 'souvenir',
      selection: { kind: 'best', target: 120 },
      showAuthors: true,
      showCaptions: false,
      includeGuestbook: true,
      printVersion: true,
      timeZone: 'Europe/Paris',
    })

    expect(only().body).toEqual({
      title: 'Mariage',
      subtitle: '',
      style: 'souvenir',
      selection: { kind: 'best', target: 120 },
      showAuthors: true,
      showCaptions: false,
      includeGuestbook: true,
      printVersion: true,
      timeZone: 'Europe/Paris',
    })
    expect(only().path).toBe(`/api/events/${SLUG}/book`)
  })

  it('points the photo book download at the documented PDF endpoint', () => {
    expect(subject().albumBookUrl(SLUG)).toBe(`/api/events/${SLUG}/book.pdf`)
  })

  it('points the printer version at the interior and the cover endpoints', () => {
    expect(subject().albumBookPrintUrl(SLUG)).toBe(`/api/events/${SLUG}/book-print.pdf`)
    expect(subject().albumBookCoverUrl(SLUG)).toBe(`/api/events/${SLUG}/book-cover.pdf`)
  })

  it('points the archive download at the documented ZIP endpoint, not at the streamed one', () => {
    expect(subject().albumExportUrl(SLUG)).toBe(`/api/events/${SLUG}/export.zip`)
    expect(subject().albumExportUrl(SLUG)).not.toBe(subject().albumUrl(SLUG))
  })

  it('points the spreadsheet of the replies at the documented export endpoint', () => {
    expect(subject().rsvpExportUrl(SLUG)).toBe(`/api/events/${SLUG}/rsvps/export?view=all`)
    expect(subject().rsvpExportUrl(SLUG, 'caterer')).toBe(
      `/api/events/${SLUG}/rsvps/export?view=caterer`,
    )
  })

  it('points the montage player at the documented MP4 endpoint', () => {
    expect(subject().reelUrl(SLUG)).toBe(`/api/events/${SLUG}/highlights/reel.mp4`)
  })

  it('points the stream at the documented SSE endpoint', () => {
    // `useEventStream` hands this straight to `EventSource`; a wrong path shows as a
    // wall that never updates rather than as an error anybody sees.
    expect(subject().streamUrl(SLUG)).toBe(`/api/events/${SLUG}/stream`)
  })

  it('points the console at the authorised channel, not at the public one', () => {
    // The console used to open `streamUrl`. Nothing looked broken — the frames are
    // identical — so the only thing that can keep these apart is an assertion that they
    // are different addresses.
    expect(subject().moderationStreamUrl(SLUG)).toBe(`/api/events/${SLUG}/moderation/stream`)
    expect(subject().moderationStreamUrl(SLUG)).not.toBe(subject().streamUrl(SLUG))
  })

  it('points the guests’ feed at its own channel, not at the wall’s', () => {
    expect(subject().guestFeedStreamUrl(SLUG)).toBe(`/api/events/${SLUG}/feed/stream`)
    expect(subject().guestFeedStreamUrl(SLUG)).not.toBe(subject().streamUrl(SLUG))
  })

  it('reads a voice message from its own route, scoped by event and escaped', () => {
    expect(subject().guestbookVoiceUrl(SLUG, 'entry-1')).toBe(
      `/api/events/${SLUG}/guestbook/entry-1/voice`,
    )
    expect(subject().guestbookVoiceUrl('gala/autre', 'a/b')).toBe(
      '/api/events/gala%2Fautre/guestbook/a%2Fb/voice',
    )
  })

  it.each([
    'albumUrl',
    'albumBookUrl',
    'albumBookPrintUrl',
    'albumBookCoverUrl',
    'albumExportUrl',
    'bestOfUrl',
    'reelUrl',
    'rsvpExportUrl',
    'streamUrl',
    'moderationStreamUrl',
    'guestFeedStreamUrl',
  ] as const)('escapes a slug in %s too', (method) => {
    expect(subject()[method]('gala/autre')).toContain('gala%2Fautre')
  })
})

describe('the session answer', () => {
  it('is typed with the operator verdict that GET /api/auth/me sends', async () => {
    reply = {
      authenticated: true,
      user: {
        userId: 'user-1',
        email: 'ops@example.test',
        displayName: null,
        mustChangePassword: false,
        canOperateSite: true,
      },
    }

    const session = await createApi(recorder).session()

    // The assignment compiles only while the web type carries the field the server sends:
    // nothing reads it yet, so without this the type could lose it and no build would say so
    // until the account menu is written. `dtoContract.test.ts` holds the two declarations
    // of the user to each other; this holds the one `session()` answers with to the user.
    const canOperate: boolean | undefined = session.authenticated
      ? session.user.canOperateSite
      : undefined
    expect(canOperate).toBe(true)
  })
})

describe('the instance the app uses', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is wired to the real transport, not to a double left behind', async () => {
    // The app imports `api`, never `createApi`. Comparing its shape to a client built
    // over the recorder would prove only that one factory returns one shape; what has
    // to hold is that a call on `api` reaches the network.
    const urls: string[] = []
    vi.stubGlobal('fetch', (url: string) => {
      urls.push(url)
      return Promise.resolve(new Response('{}', { status: 200 }))
    })

    await api.session()

    expect(urls).toEqual(['/api/auth/me'])
  })
})

describe('the browser notification calls (spec 30, lot 4)', () => {
  it('sends the subscription as the body, and the endpoint alone as the body of the removal', async () => {
    const input = { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'a', auth: 'b' } }

    await subject().subscribePush(SLUG, input)
    expect(only().body).toEqual(input)
  })

  it('names the endpoint in the removal', async () => {
    await subject().unsubscribePush(SLUG, 'https://fcm.googleapis.com/x')

    expect(only()).toMatchObject({
      verb: 'del',
      body: { endpoint: 'https://fcm.googleapis.com/x' },
    })
  })
})

describe('the word of a guest who cannot come (spec 30, lot 4)', () => {
  it('sends the text and the honeypot as the body, and the reply’s own token in its header only', async () => {
    await subject().guestAbsentNote(
      '7QX0M4TZ2KD9WB3H',
      { editToken: 'tok' },
      { text: 'Merci', website: '' },
    )

    expect(only()).toMatchObject({
      verb: 'post',
      path: '/api/i/7QX0M4TZ2KD9WB3H/absent-note',
      body: { text: 'Merci', website: '' },
      headers: { 'X-Rsvp-Token': 'tok' },
    })
    expect(only().path).not.toContain('tok')
  })

  it('uses a household’s link, in its own header, when that is the key', async () => {
    await subject().guestAbsentNote('7QX0M4TZ2KD9WB3H', { household: 'LINK' }, { text: 'Merci' })

    expect(only().headers).toEqual({ 'X-Household-Token': 'LINK' })
  })
})

describe('the operator’s instance statistics', () => {
  it('asks for the period the operator chose, and for nothing else', async () => {
    await subject().siteStats('7d')

    expect(only().query).toEqual({ period: '7d' })
  })
})

describe('the operator’s activation funnel', () => {
  it('asks for the period the operator chose, and for nothing else', async () => {
    await subject().siteActivation('90d')

    expect(only().query).toEqual({ period: '90d' })
  })
})

describe('the co-host role on the wire', () => {
  it('sends the role of a re-roled member and nothing else', async () => {
    await subject().changeMemberRole(SLUG, 'user-2', 'cohost')

    expect(only()).toMatchObject({ body: { role: 'cohost' } })
  })

  it('sends the role of an invitation when one is asked for', async () => {
    await subject().inviteModerator(SLUG, { email: 'a@example.com', locale: 'fr', role: 'cohost' })

    expect(only()).toMatchObject({ body: { email: 'a@example.com', locale: 'fr', role: 'cohost' } })
  })
})
