import { describe, expect, it } from 'vitest'
import { fr } from './fr'
import { messageForCode } from './translations'

/**
 * The copy table is the subject here, not a source of expected values, so this is the
 * one file in `web/src` allowed to look at French wording directly. Everywhere else
 * asserts against `fr.*`; a test that did that here would only prove `fr.x === fr.x`.
 *
 * Even so, nothing below pins a sentence. What is pinned is the two properties a copy
 * edit must not silently break: a counted phrase changes wording with its count, and
 * every error code the API can answer with has a sentence of its own.
 */

/**
 * Phrases that agree with a count, reduced to one argument so the rule can be stated
 * once. The second argument of a two-argument phrase is held fixed: it is not the one
 * the agreement depends on.
 */
type CountedPhrase = [name: string, phrase: (count: number) => string]

const COUNTED: readonly CountedPhrase[] = [
  ['upload.sendCount', fr.upload.sendCount],
  ['upload.queueSummary', (count) => fr.upload.queueSummary(count, 3)],
  ['upload.queueFailed', fr.upload.queueFailed],
  // The two counts of the summary line, one at a time: the photos that arrived, then how many of them
  // were already there (a partial overlap, so neither phrase is the all-duplicates one).
  ['upload.queueDone', (count) => fr.upload.queueDone(count, 0)],
  ['upload.queueDone, already there', (count) => fr.upload.queueDone(5, count)],
  ['upload.queueDone, all already there', (count) => fr.upload.queueDone(count, count)],
  ['upload.offlineTitle', fr.upload.offlineTitle],
  ['upload.queueReady', fr.upload.queueReady],
  ['upload.endedThanks', fr.upload.endedThanks],
  // The server's own `Retry-After`, which is one second at its floor: "réessayez dans 1
  // secondes" on the one screen a guest reads while standing in a room.
  ['upload.clipQueueFullRetry', fr.upload.clipQueueFullRetry],
  // The privacy notice (roadmap 5.1): a retention period and a self-delete window are the
  // two numbers a guest is promised, and "1 jours" in a promise reads as carelessness.
  ['upload.noticeRetentionDays', fr.upload.noticeRetentionDays],
  ['upload.noticeRemovalSeconds', fr.upload.noticeRemovalSeconds],
  ['upload.noticeRemovalMinutes', fr.upload.noticeRemovalMinutes],
  ['upload.noticeRemovalHours', fr.upload.noticeRemovalHours],
  // The voice message's notice (spec 25): the same two numbers a guest is promised.
  ['guestbookVoice.noticeVoiceRetentionDays', fr.guestbookVoice.noticeVoiceRetentionDays],
  ['guestbookVoice.noticeVoiceRemovalSeconds', fr.guestbookVoice.noticeVoiceRemovalSeconds],
  ['guestbookVoice.noticeVoiceRemovalMinutes', fr.guestbookVoice.noticeVoiceRemovalMinutes],
  ['guestbookVoice.noticeVoiceRemovalHours', fr.guestbookVoice.noticeVoiceRemovalHours],
  // The voice messages of the console (spec 25): a count of recordings, said in the singular for 0 and 1.
  ['guestbookVoiceHost.processingCount', fr.guestbookVoiceHost.processingCount],
  ['guestbookVoiceHost.keepPending', fr.guestbookVoiceHost.keepPending],
  ['guestbookVoiceHost.kept', fr.guestbookVoiceHost.kept],
  ['moderation.pending', fr.moderation.pending],
  ['moderation.bulkSkipped', fr.moderation.bulkSkipped],
  ['moderation.selected', fr.moderation.selected],
  ['moderation.published', fr.moderation.published],
  ['moderation.refused', fr.moderation.refused],
  ['moderation.removed', fr.moderation.removed],
  ['admin.photos', fr.admin.photos],
  ['admin.guests', fr.admin.guests],
  ['admin.graceSeconds', fr.admin.graceSeconds],
  ['admin.graceMinutes', fr.admin.graceMinutes],
  ['admin.graceHours', fr.admin.graceHours],
  ['admin.shareLinkDays', fr.admin.shareLinkDays],
  ['gallery.photoCount', fr.gallery.photoCount],
  // The deletion band (spec 22): a day count in the headline, a file count in the archive line.
  ['exportPurge.deletesOn', (count) => fr.exportPurge.deletesOn('12 décembre 2026', count)],
  ['exportPurge.ready', (count) => fr.exportPurge.ready(count, '6 Go', '02/12/2026', null)],
  ['exportPurge.incomplete', fr.exportPurge.incomplete],
]

describe('counted French copy', () => {
  it.each(COUNTED)('%s is worded differently for one than for several', (_name, phrase) => {
    // Substituting the digit isolates the wording: if swapping 2 for 1 in the plural
    // reproduces the singular exactly, then nothing but the number changed and the
    // phrase reads "2 photo en attente" somewhere in the UI.
    expect(phrase(2).replace('2', '1')).not.toBe(phrase(1))
  })
})

/**
 * What the guest is told when the evening is over: a way forward, never a dead end (INV-4).
 * Pinned as properties and not as sentences, like the rest of this file.
 */
describe('French copy for the end of the evening', () => {
  it('sends a guest on an archived feed to the organisers for the album', () => {
    expect(fr.feed.unavailableHint).toMatch(/album/i)
    expect(fr.feed.unavailableHint).toMatch(/organisateurs/i)
  })

  it('thanks the guest and says who will share the album', () => {
    expect(fr.upload.endedThanks(12)).toContain('12')
    expect(fr.upload.endedAlbum).toMatch(/organisateurs/i)
  })
})

/**
 * "En attente" meant three things on the guest's phone (INV-7). The word now belongs to the one
 * state that is the host's to resolve: the validation of a photo that has arrived.
 */
describe('French copy for the states of a photo', () => {
  it('keeps the word "attente" for the host’s validation', () => {
    expect(fr.upload.statusPending).toMatch(/attente/i)
    expect(fr.upload.itemPending).not.toMatch(/attente/i)
    expect(fr.upload.itemQueued).not.toMatch(/attente/i)
  })
})

/**
 * Numbered per-row copy from the upload queue. Each label is the accessible name of a
 * control that exists once per photo, so the number is what separates one row's button
 * from the next one's for anybody not looking at the thumbnails.
 */
const NUMBERED: readonly [name: string, label: (position: number) => string][] = [
  ['upload.itemAlt', fr.upload.itemAlt],
  ['upload.itemProgress', fr.upload.itemProgress],
  ['upload.removeItem', fr.upload.removeItem],
  ['upload.retryItem', fr.upload.retryItem],
  ['upload.deleteOwnNumbered', fr.upload.deleteOwnNumbered],
  // One row of five reaction buttons per published photograph.
  ['upload.reactionsGroup', fr.upload.reactionsGroup],
  // One per tile of the shared gallery's grid (roadmap §4.1), which is sixty at a time.
  ['gallery.openPhoto', fr.gallery.openPhoto],
  ['gallery.photoAlt', fr.gallery.photoAlt],
]

describe('numbered French copy', () => {
  it.each(NUMBERED)('%s names the photo it belongs to', (_name, label) => {
    // A label that dropped its argument would read "Retirer la photo" on all four rows,
    // and a guest on a screen reader would have no way to tell which photo they are
    // about to remove.
    expect(label(2)).not.toBe(label(3))
    expect(label(2)).toContain('2')
  })
})

/**
 * Every code a client can receive, transcribed rather than imported: lint forbids the
 * web app importing the server, the same reason `dto.ts` transcribes the wire format.
 * Taken from `docs/API.md` **and** from the refusals the use cases return, some of which
 * the document names only in passing — see the second group below. Adding a code to the
 * API means adding a row here, and the row fails until the code has French copy.
 */
const DOCUMENTED_CODES: readonly string[] = [
  'request.invalid',
  'request.csrfMissing',
  'request.csrfMismatch',
  'rate.limited',

  // The rehearsal (spec 38).
  'preparation.keyInvalid',
  'preparation.testNotAllowed',
  'preparation.testTokenInvalid',
  'preparation.testAlreadySent',
  'preparation.testSingleFile',

  'auth.invalidCredentials',
  'auth.required',
  'auth.forbidden',

  'event.notFound',
  'event.notAcceptingUploads',
  // MAX_GUESTS_PER_EVENT reached: a new device cannot join (L2 of the 05/12 review).
  'event.guestsFull',
  'event.quotaExceeded',
  // Replaces event.slugTaken: a slug collision is neutral everywhere now (P4-09,
  // "collision neutre"), with no slug echoed back in either the code or its details.
  'event.slugUnavailable',
  // ALLOW_CUSTOM_SLUGS=false (the hosted instance): a caller supplying their own slug
  // is refused outright rather than silently overridden.
  'event.customSlugNotAllowed',
  // The per-account, per-hour creation limit (P4-09).
  'event.creationRateLimited',
  'event.quotaAboveCeiling',
  // EVENT_CREATION=clientMembers: an account that belongs to no client may not create (P3-05).
  'event.creationNotAllowed',
  // A client the caller named is not one of theirs, or does not exist: the same answer.
  'client.notFound',
  // The client's total or per-period event ceiling stopped a creation (P3-05 / P3-06).
  'client.ceilingReached',
  // The client's ceilings on a write (P3-06 / G2-05): its total bytes (a guest meets this one on
  // an upload, or as the failureCode of a clip), whether it may be live at all, the window it
  // may stay live in, the retention an edit may ask for, and whether it may have video.
  'client.storageFull',
  'client.liveNotAllowed',
  'client.liveWindowOver',
  'client.retentionAboveCeiling',
  'client.clipsNotAllowed',
  'event.immutable',
  'event.illegalTransition',
  'event.captionsNotAllowed',
  'event.reactionsDisabled',
  'event.guestSelfDeleteDisabled',

  'guest.revoked',
  'guestToken.expired',
  'guestToken.malformed',
  'guestToken.badSignature',

  'photo.notFound',
  'photo.illegalTransition',
  'moderation.statusChanged',
  'highlight.notPublished',
  'highlight.empty',
  // The photo book (spec 04).
  'book.alreadyRunning',
  'book.empty',
  'book.draftExists',
  'book.draftConflict',
  'book.proofBlocking',
  'book.editInvalid',
  'book.dailyLimitReached',
  'book.unavailable',
  'book.notAllowed',
  'book.notFound',
  'book.titleEmpty',
  'book.titleTooLong',
  'book.subtitleTooLong',
  'reel.notEnoughPhotos',
  'reel.tooManyPhotos',
  'reel.alreadyRunning',
  'reel.queueFull',
  'reel.notAllowed',
  'reel.transcoderUnavailable',
  'reel.notReady',
  'reel.eventUnavailable',
  'reel.renderFailed',
  'reel.storageFailed',
  'reel.timedOut',
  'reel.cancelled',
  'photo.captionEditForbidden',
  'photo.deleteForbidden',

  'image.unsupportedFormat',
  'image.corrupt',
  'image.animated',
  'image.renderFailed',
  'image.renderUnavailable',

  'upload.noFiles',
  'upload.tooLarge',
  'upload.tooManyFiles',
  'upload.unexpectedField',

  'caption.tooLong',
  'caption.empty',

  'reaction.alreadyExists',
  'reaction.notPublished',
  'reaction.notFound',
  'reaction.ownPhoto',
  'reaction.rateLimited',

  'password.tooShort',
  'password.tooLong',
  'password.tooCommon',
  'password.sameAsEmail',
  'password.sameAsName',
  'password.tooRepetitive',
  'password.unchanged',

  'eventName.empty',
  'eventName.tooShort',
  'eventName.tooLong',
  'slug.tooShort',
  'slug.tooLong',
  'slug.malformed',
  'slug.reserved',
  'displayName.tooLong',
  'joinCode.wrongLength',
  'joinCode.malformed',

  'email.malformed',
  'user.notFound',
  'membership.alreadyExists',
  'membership.notFound',
  'membership.lastOwner',
  'guest.notFound',

  // Answered by a use case and named by docs/API.md only in passing, or not at all.
  // `event.photoLimitReached` is the per-guest cap.
  'event.photoLimitReached',
  'event.notModeratable',
  'photo.pixelBudgetExceeded',
  'upload.rejected',

  // Short video clips (docs/API.md §3). A guest meets the first three on the upload
  // itself; the rest arrive later as the `failureCode` of a clip the worker gave up on,
  // which is the only thing that stops "en cours de traitement" showing for the rest of
  // the evening.
  'event.clipsNotAllowed',
  'clip.queueFull',
  'clip.unsupportedFormat',
  'clip.sourceByteSizeInvalid',
  'clip.stageFailed',
  'clip.transcoderUnavailable',
  'clip.corrupt',
  'clip.noVideoStream',
  'clip.durationUnknown',
  'clip.tooShort',
  'clip.tooLong',
  'clip.trimInvalid',
  'clip.trimOutOfRange',
  'clip.transcodeFailed',
  'clip.transcodeTimedOut',
  'clip.transcodeCancelled',
  'clip.probeUnreadable',
  'clip.pixelBudgetExceeded',
  'clip.storageFailed',
  'clip.sourceMissing',
  'clip.abandoned',
  'clipJob.notFound',
  'clipJob.illegalTransition',
  'photo.rangeNotSatisfiable',

  // Per-event theming (roadmap 2.2). The host's picker cannot produce any of these —
  // every option in it is one the domain accepts — so they are what a request made
  // outside the console is answered with, and each has to name the way out.
  'eventTheme.accentHueInvalid',
  'eventTheme.accentUnreadable',
  'eventTheme.accentTooCloseToStatus',

  // The shared gallery (roadmap §4.1). The first is every dead link, whatever killed it.
  'export.alreadyRunning',
  'export.notClosed',
  'export.noRoom',
  'export.tooLarge',
  'export.dailyLimitReached',
  'export.unavailable',
  'export.notFound',

  'gallery.notAvailable',
  'gallery.passwordRequired',
  'gallery.wrongPassword',
  'gallery.tooManyAttempts',
  'gallery.cursorInvalid',
  'shareLink.lifetimeInvalid',
  'shareLink.mailing',
]

describe('messageForCode', () => {
  it.each(DOCUMENTED_CODES)('says something specific about %s', (code) => {
    // The generic sentence is a fallback, not an answer: a guest told only "une erreur
    // est survenue" cannot tell a disabled feature from a dropped connection.
    expect(messageForCode(code, fr)).not.toBe(fr.errors.unknown)
  })

  it('falls back to a generic sentence for a code this build has never heard of', () => {
    // A newer server is allowed to grow codes, and `event.somethingNew` rendered raw on
    // a phone would be worse than a vague sentence.
    expect(messageForCode('event.somethingNew', fr)).toBe(fr.errors.unknown)
  })

  it('falls back when the failure carried no code at all', () => {
    expect(messageForCode(undefined, fr)).toBe(fr.errors.unknown)
  })

  it('refuses a code that names an inherited property instead of a message', () => {
    // A bare lookup resolves `constructor` to `Object` and `__proto__` to a prototype,
    // neither of which is a sentence — and the code comes from whatever answered the
    // request, which behind a misconfigured proxy is not necessarily this server.
    expect(messageForCode('constructor', fr)).toBe(fr.errors.unknown)
    expect(messageForCode('__proto__', fr)).toBe(fr.errors.unknown)
    expect(messageForCode('toString', fr)).toBe(fr.errors.unknown)
  })
})

describe('the line under a guest’s first photo', () => {
  it.each([
    ['Alice', 'Première photo d’Alice'],
    ['Élodie', 'Première photo d’Élodie'],
    ['Hugo', 'Première photo d’Hugo'],
    ['Julie', 'Première photo de Julie'],
  ])('elides before a vowel or a mute h, and only there: %s', (name, line) => {
    expect(fr.wall.firstPhotoOf(name)).toBe(line)
  })

  it('leaves a name that is not a word alone', () => {
    expect(fr.wall.firstPhotoOf('4 Jeanne')).toBe('Première photo de 4 Jeanne')
  })
})
