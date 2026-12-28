import { z } from 'zod'
import { bookEditSchema } from '../../../application/schemas/bookSchemas'
import { CLIENT_LOCALES, DEFAULT_CLIENT_LOCALE } from '../../../domain/clients/clientLocale'
import { BOOK_LAYOUTS } from '../../../domain/book/bookLayout'
import {
  BOOK_COVERS,
  BOOK_ENDPAPERS,
  BOOK_GUESTBOOKS,
  BOOK_OPENERS,
  BOOK_STYLES,
} from '../../../domain/book/bookOptionsV2'
import { BOOK_PRINT_PRESETS } from '../../../domain/book/bookPrintPresets'
import { WALL_QR_PLACEMENTS } from '../../../domain/events/wallJoinCard'
import { WALL_SOUND_TONES } from '../../../domain/events/wallSound'
import { WALL_LAYOUTS } from '../../../domain/slideshow/wallLayout'
import { EVENT_LANGUAGES } from '../../../domain/events/eventLanguage'
import { MODERATION_MODES } from '../../../domain/events/eventSettings'
import { EVENT_STATUSES } from '../../../domain/events/eventStatus'
import { EVENT_TEMPLATE_KEYS } from '../../../domain/events/eventTemplate'
import { MAX_PRESELECT_LIMIT } from '../../../domain/highlights/highlightEligibility'
import { MISSION_SCOPES } from '../../../domain/missions/missionScope'
import { MODERATION_DECISIONS } from '../../../domain/moderation/moderationDecision'
import { SERVED_VARIANTS } from '../../../domain/photos/mediaVariant'
import { PHOTO_STATUSES } from '../../../domain/photos/photoStatus'
import { REACTION_KINDS } from '../../../domain/reactions/reactionKind'
import { SIGNUP_ORIGINS } from '../../../domain/signups/signupOrigin'
import { isSiteSignupPage } from '../../../domain/signups/siteSignupPage'
import { EmailAddress } from '../../../domain/users/emailAddress'
import { GUEST_LOCALES } from '../../../domain/stats/statsMetric'
import { GUIDED_TOURS } from '../../../domain/users/guidedTour'
import {
  accentHueRange,
  THEME_FONTS,
  THEME_FRAMES,
  THEME_AMBIANCES,
  THEME_FACES,
  THEME_GROUNDS,
} from '../../../domain/events/eventTheme'

/**
 * Boundary parsing. Every part of a request a route reads is parsed here first.
 *
 * These describe **shape**, never business rules. "The event must not be archived" and
 * "the caption must be at most 140 characters" belong to the domain: a `z.refine` that
 * duplicates a domain rule is a second implementation that will drift, and the domain
 * has the tests. What zod does is guarantee a use case never receives a number where
 * it expected a string.
 *
 * **Unknown keys are decided per schema, on purpose, and the spelling says which.** Every
 * body and every query is `z.strictObject`: an unexpected key usually means the client and
 * this contract disagree, and failing loudly at the boundary beats a silently ignored field
 * that the sender believes took effect. A path-parameter schema is a plain `z.object`, which
 * strips: its keys are the route pattern's own, so there is no key a client could add.
 * (zod 3 spelled the first `z.object({...}).strict()`; zod 4 keeps that method as legacy and
 * the constructor says it where it is read.)
 */

// ------------------------------------------------------------- vocabularies --
//
// Every closed vocabulary a request can name is built **from the domain constant that owns it**,
// once, here. They used to be retyped as literal arrays next to comments saying the vocabulary
// came from the domain (HTTP-M-11): a sixth reaction kind added to the domain would have been
// a `400` for the new kind, with nothing red. `requestSchemas.test.ts` walks each constant, so
// a value the domain gains is accepted at the boundary or a test says so.

const reactionKind = z.enum(REACTION_KINDS)
const moderationDecision = z.enum(MODERATION_DECISIONS)
const servedVariant = z.enum(SERVED_VARIANTS)
/** What a list may be filtered to: one status, or `all`, which is not a status. */
const photoStatusFilter = z.enum([...PHOTO_STATUSES, 'all'] as const)
const eventStatus = z.enum(EVENT_STATUSES)
const moderationMode = z.enum(MODERATION_MODES)

// ------------------------------------------------------------ shared bounds --
//
// A bound that two schemas share is one value, so they cannot drift (HTTP-L-09).

/**
 * An e-mail address as the sign-in, the reset request and the moderator invitation take it: as
 * long as `EmailAddress` lets one be (254, the longest RFC 5321 allows), so the boundary and the
 * domain cannot disagree. Whether it is an address is the domain's.
 */
const emailText = z.string().min(1).max(EmailAddress.maxLength)

/** How many rows a host's list may ask for in one page. */
const pageLimit = z.coerce.number().int().min(1).max(200).default(60)

/** Matches `Slug`'s own rule so a malformed slug is a 400, not a database round-trip. */
const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

/**
 * An id as the routes take it: eight, four, four, four and twelve hexadecimal digits.
 *
 * **`z.guid()`, not `z.uuid()`, and that is a decision rather than a spelling.** zod 3's
 * `.uuid()` was exactly this pattern. zod 4 renamed it `z.guid()` and made `z.uuid()` check
 * the RFC 9562 version and variant digits, which refuses ids this API accepted before the
 * upgrade (`00000000-0000-0000-0000-000000000001` carries no version). Every id this server
 * mints is a v4 and would pass either, but a dependency upgrade should not change which
 * requests the API answers; narrowing to `z.uuid()` is a one-word change that deserves its
 * own argument.
 */
const uuid = z.guid()

/**
 * Deliberately loose: the domain's `JoinCode.create` normalises case, separators and
 * confusable characters, so rejecting them here would undo the typo tolerance that
 * exists for a guest reading a printed card in a dark room. Only the length is bounded,
 * to keep an unbounded string out of the parser.
 */
const joinCode = z.string().min(1).max(32)

/**
 * An instant as a string, in the forms zod 3's `z.string().datetime()` read.
 *
 * zod 4 tightened its own reading to RFC 3339 (seconds required, an offset written `+hh:mm`
 * with real hours and minutes), so `2026-06-20T18:00Z` and `2026-06-20T18:00:00+0200`, which
 * this API has always answered, became refusals. Which forms a request may carry is the API's
 * contract and not the library's, so the pattern is written out here: the library's own
 * calendar-checked date (leap days included), then `HH:MM` with optional seconds and a
 * fraction, then `Z` or, with `offset`, `±hhmm` with an optional colon. Without `offset`
 * every offset is refused, which is the rule that matters: the server does not know what
 * time it is at the venue and must not guess at a wall-clock string.
 *
 * Shape only. Whether the instant is real, and whether it has passed, are the domain's.
 */
const INSTANT_DATE = z.regexes.date.source.slice(1, -1)
const INSTANT_TIME = String.raw`(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?`
const instant = ({ offset }: { readonly offset: boolean }) =>
  z
    .string()
    .regex(
      new RegExp(
        `^${INSTANT_DATE}T${INSTANT_TIME}(?:Z${offset ? String.raw`|[+-]\d{2}:?\d{2}` : ''})$`,
      ),
    )

export const eventSlugParams = z.object({ eventSlug: slug })

/** `DELETE /events/:slug/channels/:bindingId` (spec 27): the binding is resolved inside the event. */
export const channelBindingParams = z.object({ eventSlug: slug, bindingId: uuid })

export const photoParams = z.object({ eventSlug: slug, photoId: uuid })

/**
 * A host's venue photograph is named by the SHA-256 of its stored bytes: 64 lowercase hex
 * characters and nothing else, which is what keeps a path component from ever being a path.
 * Not parsed with `.parse` by the route: a malformed digest is the same 404 as an unknown one.
 */
export const venuePhotoDigest = z.string().regex(/^[0-9a-f]{64}$/)

/**
 * The renditions a client may ask for.
 *
 * `source` — a clip's un-stripped upload, waiting for the transcoder — is deliberately
 * absent, and its absence is a security control rather than an omission. Those bytes
 * still carry whatever the phone wrote into the container, including location, and they
 * live inside the media store so the event's purge and the reconciliation figure reach
 * them. The use case takes a `ServedVariant`, so even if this enum grew the value by
 * accident it would not compile.
 */
export const photoVariantParams = z.object({
  eventSlug: slug,
  photoId: uuid,
  variant: servedVariant,
})

export const clipJobParams = z.object({ eventSlug: slug, clipJobId: uuid })

export const reactionParams = z.object({
  eventSlug: slug,
  photoId: uuid,
  kind: reactionKind,
})

export const moderatorParams = z.object({ eventSlug: slug, userId: uuid })

export const moderatorInvitationParams = z.object({
  eventSlug: slug,
  invitationId: z.string().min(1).max(64),
})

export const guestParams = z.object({ eventSlug: slug, guestId: uuid })

/** `GET /join/:code`. Shape only: the use case normalises the code and decides what it means. */
export const joinCodeParams = z.object({ code: joinCode })

/**
 * The `X-Test-Token` header of an upload (spec 38): the rehearsal's key, or absent. Bounded for the reason the
 * query's is: it is hashed and compared, never stored or echoed.
 */
export const testTokenHeader = z.string().min(1).max(128).optional()

/**
 * `GET /join/:code?testToken=` (spec 38): the rehearsal's key, which lets a draft name itself to the
 * host's own helper. Absent for every real guest. Bounded: the key is checked in constant time against
 * a digest, never echoed, and a longer value is refused before it is hashed.
 */
export const joinCodeQuery = z.strictObject({ testToken: z.string().min(1).max(128).optional() })

/** `POST /api/auth/tours/:tour`: one of the closed vocabulary, nothing else is a tour. */
export const tourParams = z.object({ tour: z.enum(GUIDED_TOURS) })

export const missionParams = z.object({ eventSlug: slug, missionId: uuid })

/** `DELETE /challenge` carries no body and no id: there is at most one running challenge. */
export const challengeParams = z.object({ eventSlug: slug })

/**
 * `GET /guestbook?status=&limit=`: one status or none (every one), and a limit up to the book's own
 * ceiling of 500 rows: a book is bounded, so there is no cursor.
 */
export const guestbookQueueQuery = z.strictObject({
  status: z.enum(PHOTO_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
})

export const guestbookEntryParams = z.object({ eventSlug: slug, entryId: uuid })

// ------------------------------------------------------------------- public --

export const joinBody = z.strictObject({
  joinCode,
  // `null` and `''` both mean "stay anonymous", which is what an untouched field
  // sends. Anonymity is a supported choice, not a validation failure.
  displayName: z.string().max(120).nullish(),
  // The rehearsal's key (spec 38). Absent for every real guest.
  testToken: z.string().min(1).max(128).optional(),
  // The language the phone shows (spec 44): counted for a new guest, stored nowhere. An unknown tag is
  // dropped, not refused (a statistic never fails an arrival), and an old client that sends none is the ordinary case.
  locale: z.enum(GUEST_LOCALES).optional().catch(undefined),
})

// -------------------------------------------------------------------- guest --

/**
 * The caption on an upload. Bounded generously here — the exact limit and the
 * character sanitising are the `Caption` value object's job — but bounded, so a
 * multi-megabyte field cannot reach the domain.
 */
export const uploadFields = z.strictObject({
  caption: z.string().max(1_000).nullish(),
  /**
   * Which of the host's prompts the guest tapped (roadmap §2.1).
   *
   * Strictly a uuid rather than "any string the phone had", because this is the one
   * identifier in an upload that the *client* chose: rejecting a malformed one here
   * turns it into a `400` before it reaches a query, and a well-formed one that names
   * another event's row is refused by the use case's scoped lookup.
   *
   * Absent means "no mission", which is what the overwhelming majority of uploads at
   * an event are. `nullish` for the same reason `caption` has it: a client that spells
   * "none" as `null` and one that omits the part are saying the same thing.
   */
  missionId: uuid.nullish(),
  /**
   * The timed challenge the guest answers (spec 18): sent only with "Je participe au défi"
   * checked. A uuid for the reason `missionId` is, and `nullish` for the same one. The use
   * case decides whether it names this event's running challenge; a miss drops the tag only.
   */
  challengeId: uuid.nullish(),
})

/**
 * The text parts a clip upload carries. Same bound and same reasoning as
 * {@link uploadFields}: the exact limit is `Caption`'s, this only keeps a multi-megabyte
 * field out of the domain.
 *
 * `startMs` and `endMs` (spec 16) are the part of a too-long recording the guest kept.
 * Multipart text is text, so they are digit strings, at most nine of them (about eleven
 * days: nothing a header can claim is larger and nothing here can overflow). Whether the
 * range is a valid one — at least a second, at most the cap — is `ClipTrim`'s, answered
 * `clip.trimInvalid` / `clip.tooShort` / `clip.tooLong`. What is structural and belongs
 * here is that they come as a pair: one without the other is not a range.
 */
export const clipUploadFields = z
  .strictObject({
    caption: z.string().max(1_000).nullish(),
    /** The mission selected when the clip was picked: a uuid, as `uploadFields.missionId` is. */
    missionId: uuid.nullish(),
    startMs: z
      .string()
      .regex(/^\d{1,9}$/)
      .optional(),
    endMs: z
      .string()
      .regex(/^\d{1,9}$/)
      .optional(),
  })
  .refine((fields) => (fields.startMs === undefined) === (fields.endMs === undefined), {
    message: 'startMs and endMs go together',
  })

/**
 * The text parts of a voice message upload (`POST /guestbook/voice`, spec 25): the caption and
 * nothing else, `strict` so a part the sender believes took effect (a duration, a size, a name) is a
 * `400` and never silently ignored: **nothing a phone says about its recording is believed**, the
 * server measures it. The 140-character rule is the domain's (`Caption`).
 */
export const voiceUploadFields = z.strictObject({
  caption: z.string().max(1_000).nullish(),
})

/**
 * A guestbook message. The 500-character rule is the domain's (`GuestbookText`), which answers
 * `guestbook.tooLong`; the bound here is only a sanity ceiling against a body that is not a
 * message at all, answered `request.invalid`.
 */
export const guestbookBody = z.strictObject({
  text: z.string().max(4_000),
})

export const captionBody = z.strictObject({
  caption: z.string().max(1_000).nullable(),
})

/**
 * `PATCH /guests/:guestId`: **required and nullable**, like the caption. `null` or blank takes
 * the name off the wall, and `{}` is a `400`: "leave it as it was" is not an intent this
 * endpoint has. The bound is the join body's; `DisplayName` says what a name may be.
 */
export const renameGuestBody = z.strictObject({
  displayName: z.string().max(120).nullable(),
})

export const reactionBody = z.strictObject({
  kind: reactionKind,
})

/**
 * The privacy notice revision a guest's screen showed when they pressed "J'ai compris"
 * (roadmap §5.1).
 *
 * Bounded, not parsed: a revision is the server's own opaque text, and the only thing done
 * with this one is to compare it with the notice in force. The ceiling is several times the
 * longest revision the domain can produce today, so a notice that grows a clause (the
 * shared gallery of §4.1) does not start answering 400 to the guests who read it.
 */
export const noticeAcknowledgementBody = z.strictObject({
  revision: z.string().min(1).max(512),
})

// --------------------------------------------------------------------- auth --

export const loginBody = z.strictObject({
  email: emailText,
  // Not length-checked: the policy applies when a password is *chosen*, and an
  // account whose password predates a policy change must still be able to sign in.
  // A minimum here would also leak which passwords are plausible.
  password: z.string().min(1).max(1_000),
})

export const changePasswordBody = z.strictObject({
  currentPassword: z.string().min(1).max(1_000),
  newPassword: z.string().min(1).max(1_000),
})

/**
 * "I forgot my password". The address is bounded and nothing else: whether it is plausible,
 * whether it is an account, whether the box can mail it are all answered by the same 202, so
 * a stricter shape here would only be a second way to answer differently.
 *
 * `locale` is the language of the page the person asked from, and the language the mail is
 * written in. Optional because a client that does not send one is not wrong; French is the
 * product's source language.
 */
export const passwordResetRequestBody = z.strictObject({
  email: emailText,
  locale: z.enum(CLIENT_LOCALES).default(DEFAULT_CLIENT_LOCALE),
})

/**
 * The link's token and the password chosen with it. The token is bounded far above the 43
 * characters a real one has and far below anything that makes hashing it costly; the password
 * is bounded like every other and judged by the policy, which is the use case's business.
 */
export const passwordResetConfirmBody = z.strictObject({
  token: z.string().min(1).max(256),
  password: z.string().min(1).max(1_000),
})

// ---------------------------------------------------------- second factor --

/**
 * What a person types for a second factor: the six digits from their app, or one recovery
 * code. Both are optional *in the schema* and **exactly one is required by the handler**
 * (`secondFactorProofOf`): the contract test that holds the client's requests to these schemas
 * reads an object's fields, and a union of two objects is not one.
 *
 * Bounded in length only. Whether six digits are six digits is `parseTotpCode`'s, and whether
 * a recovery code is one is `canonicalRecoveryCode`'s: both answer the same neutral
 * `auth.invalidSecondFactor` for text of the wrong shape, so the shape of a code is not
 * something this layer tells a caller about.
 */
export const secondFactorLoginBody = z.strictObject({
  code: z.string().min(1).max(32).optional(),
  recoveryCode: z.string().min(1).max(64).optional(),
})

/**
 * The password again, for the act that adds a factor: a session cookie alone must not be
 * enough to attach a stranger's phone to an operator's account.
 */
export const enrollSecondFactorBody = z.strictObject({ password: z.string().min(1).max(1_000) })

export const confirmSecondFactorBody = z.strictObject({ code: z.string().min(1).max(32) })

/**
 * A step-up: the password, and the proof of the factor if the account has one. The proof is
 * optional because an account without a factor proves itself with the password alone — the
 * use case decides which it needs, and answers `auth.invalidSecondFactor` when it needed one
 * that is missing. At most one of the two is sent (`secondFactorProofOf`).
 */
export const stepUpBody = z.strictObject({
  password: z.string().min(1).max(1_000),
  code: z.string().min(1).max(32).optional(),
  recoveryCode: z.string().min(1).max(64).optional(),
})

/**
 * Erasing one's own account: the confirmation of a step-up (the password, and a code or a recovery
 * code when the account has an authenticator), and nothing else: the account is the session's.
 * Declared after {@link stepUpBody}, whose shape it is.
 */
export const deleteOwnAccountBody = stepUpBody

/**
 * The proof a body carries: `{ code }`, `{ recoveryCode }`, or `null` for neither. `'both'`
 * is a body that names two, which no client sends and which is refused rather than guessed
 * at — the one place a request could be read two ways.
 */
export const secondFactorProofOf = (body: {
  readonly code?: string | undefined
  readonly recoveryCode?: string | undefined
}): { readonly code: string } | { readonly recoveryCode: string } | null | 'both' => {
  if (body.code !== undefined && body.recoveryCode !== undefined) return 'both'
  if (body.code !== undefined) return { code: body.code }
  if (body.recoveryCode !== undefined) return { recoveryCode: body.recoveryCode }
  return null
}

// ------------------------------------------------------------------- events --

export const createEventBody = z.strictObject({
  name: z.string().min(1).max(200),
  // Optional: derived from the name by the same function the UI previews with.
  slug: slug.optional(),
  startsAt: instant({ offset: false }).nullish(),
  // Spec 54: whether that start names an hour (absent is **yes**: a client that only knows `startsAt` keeps
  // the hour it sent, docs/UPGRADING.md), and the venue's zone (absent: Europe/Paris, or the source's on a copy). The domain judges the zone.
  startTimeKnown: z.boolean().optional(),
  timeZone: z.string().max(100).nullish(),
  quotaBytes: z.number().int().positive().nullish(),
  /**
   * Which preset the event's settings start from (roadmap 3.5).
   *
   * `.optional()` and deliberately **not** `.nullish()`, unlike the two fields above
   * it. Those carry a "no limit" or "no printed start" intent that `null` spells; this
   * one does not — "no template" is the absence of a choice, and offering two spellings
   * of it would mean a client sending `null` and a client sending nothing having to be
   * shown to mean the same thing by a test rather than by the type.
   *
   * The vocabulary comes from the domain rather than a second `z.enum(['wedding', …])`
   * here: a fifth template would otherwise be accepted by the use case and refused at
   * the boundary, with nothing in either build noticing. A name outside it is
   * `400 request.invalid`, which is the answer every unknown enum value in this file
   * already gets — no new error code, and nothing for roadmap 1.5 to translate.
   */
  template: z.enum(EVENT_TEMPLATE_KEYS).optional(),
  /**
   * The ambiance the event starts in, on top of the template's own (the in-season row of the create
   * form). `.optional()` like `template`: absent is the absence of a choice. The drawn ambiances
   * only: `custom` needs its object, which only its own page makes, so it is `400 request.invalid`
   * here rather than an error code of its own.
   */
  ambiance: z.enum(THEME_AMBIANCES).exclude(['custom']).optional(),
  /**
   * The language the room's screen will speak, read from the creator's browser at the
   * moment they create the event (roadmap 1.5).
   *
   * On the **create** body because that moment is the whole design of the default: the
   * one signal about a screen nobody will be holding is the language the person setting
   * it up is reading. **A snapshot, never a subscription** — nothing re-reads that
   * preference, so a host who switches their own browser next month has not moved a
   * projector in a room. `createEvent.test.ts` asserts it as an absence.
   *
   * `.optional()` and not `.nullish()`, like `template`: "no opinion" is the absence of
   * a choice, and the domain answers it with French.
   */
  wallLanguage: z.enum(EVENT_LANGUAGES).optional(),
  /**
   * The client the event is for (roadmap §10.2 / P3-05), which only an account that
   * belongs to **several** clients ever needs to say: a member of one is attached to it, and
   * the operator and an account with no client to none.
   *
   * A uuid, as every id on this surface is, so a malformed one is `400 request.invalid` —
   * a fact about the string, true whether or not a client exists. Whether it names one of
   * the caller's own is the use case's question and its answer is `404 client.notFound`,
   * the same for a client that does not exist and one that belongs to somebody else.
   * `.optional()`, not `.nullish()`: "no client" is the absence of a choice.
   */
  clientId: uuid.optional(),
})

/**
 * Starting a new event from one of the host's own (`POST /events/:eventSlug/duplicate`): the three
 * things only the host can say, taken from the create form's own fields so the two cannot drift.
 * **Strict**, and that is the design: the language and look come from the source, the quota is the
 * box's default and the client is the source's, so `template`, `ambiance`, `wallLanguage`,
 * `clientId` and `quotaBytes` are `400 request.invalid` here rather than ignored.
 */
export const duplicateEventBody = createEventBody
  .pick({ name: true, slug: true, startsAt: true, startTimeKnown: true, timeZone: true })
  .strict()

/**
 * `PATCH /events/:slug/date` (spec 54): the whole date, all four keys, `null` for what there is not.
 * Strings the domain reads (ISO 8601 with an offset, the invitation's bounds), so each refusal has its code.
 */
export const eventDateBody = z.strictObject({
  startsAt: z.string().max(64).nullable(),
  startTimeKnown: z.boolean(),
  timeZone: z.string().max(100).nullable(),
  endsAt: z.string().max(64).nullable(),
})

/** `GET /events/:slug/date/notice`: the date about to be saved, an absent key for what there is not. */
export const eventDateNoticeQuery = z.strictObject({
  startsAt: z.string().max(64).optional(),
  startTimeKnown: z.enum(['true', 'false']),
  timeZone: z.string().max(100).optional(),
})

export const renameEventBody = z.strictObject({ name: z.string().min(1).max(200) })

/**
 * A partial update: an absent key means "leave it alone", which is why every field is
 * optional and why `exactOptionalPropertyTypes` matters downstream — `undefined` and
 * "cleared" are different intents. `retentionDays: null` clears retention;
 * `retentionDays` absent leaves it as it was.
 */
export const updateSettingsBody = z.strictObject({
  moderation: moderationMode.optional(),
  allowCaptions: z.boolean().optional(),
  allowReactions: z.boolean().optional(),
  allowClips: z.boolean().optional(),
  allowTelegram: z.boolean().optional(),
  allowGuestbook: z.boolean().optional(),
  allowGuestSave: z.boolean().optional(),
  guestbookOnWall: z.boolean().optional(),
  guestSignupInvite: z.boolean().optional(),
  allowGuestSelfDelete: z.boolean().optional(),
  guestSelfDeleteGraceSeconds: z.number().int().min(0).max(86_400).optional(),
  retentionDays: z.number().int().min(1).max(3_650).nullable().optional(),
  maxPhotosPerGuest: z.number().int().min(1).max(10_000).nullable().optional(),
  /**
   * The event's look (roadmap 2.2). One object with its choices as
   * required keys, which is not the partial-update shape its neighbours use.
   *
   * Same argument as `eventScheduleBody` below: this is one decision made on one form,
   * and the legibility rule in `src/domain/events/eventTheme.ts` judges them
   * together. Sending an accent without saying which font it goes with would make the
   * server merge half a theme, which is a palette nobody chose.
   *
   * The bounds and the vocabularies come from the domain rather than being restated —
   * a second copy of `0-359` here is a second thing to forget. What this schema does
   * *not* do is decide legibility: `z.number().int().min(0).max(359)` is the shape of a
   * hue, and whether a hue can be read at ten metres is a rule, not a shape.
   */
  theme: z
    .strictObject({
      accentHue: z.number().int().min(accentHueRange.min).max(accentHueRange.max),
      fonts: z.enum(THEME_FONTS),
      frame: z.enum(THEME_FRAMES),
      // **Read and ignored.** The glass material was retired (ADR 0012), but a tab left open across
      // the deploy still sends `material` with the theme and must not be answered 400 for it. The
      // route never forwards it, so it can reach neither the domain nor the stored JSON.
      material: z.enum(['glass', 'plain']).optional(),
      ambiance: z.enum(THEME_AMBIANCES),
      // The host's own ambiance (ADR 0011). Optional here, and the domain pairs it with
      // `ambiance: 'custom'`: required then, refused otherwise (`eventTheme.customRequired`,
      // `eventTheme.customNotAllowed`). Shape only; no legibility is judged.
      custom: z
        .strictObject({
          ground: z.enum(THEME_GROUNDS),
          groundHue: z.number().int().min(accentHueRange.min).max(accentHueRange.max),
          faces: z.enum(THEME_FACES),
        })
        .optional(),
      // **Read and ignored.** It is what `GET` answers in the theme (the host's own venue photograph,
      // ADR 0010), so a client that sends the theme back as it received it, such as a tab left open
      // across the deploy, must not be answered 400 for it. It names nothing: the route forwards the
      // fields above and never this one, and the photograph has routes of its own.
      groundUrl: z.string().max(200).nullable().optional(),
    })
    .optional(),
  /**
   * The language the projected wall speaks (roadmap 1.5).
   *
   * A scalar beside the theme's object rather than folded into it: `eventTheme.ts`
   * weighs its four values against each other for legibility at ten metres and a
   * language takes part in none of that, and `theme` is required-whole on purpose — so
   * folding it in would make a host who changes only the language resend a palette.
   *
   * The vocabulary comes from the domain rather than a second `z.enum(['fr', …])`, for
   * the reason `template` does: a language added to the build would otherwise be
   * accepted by the use case and refused here, with neither build noticing.
   */
  wallLanguage: z.enum(EVENT_LANGUAGES).optional(),
  /**
   * The host's welcome message (spec 03). Absent leaves it alone, `null` clears it. The wire bound is
   * wide on purpose: the real rule (280 characters, 4 lines) is the domain's, and answers with its own codes.
   */
  welcomeMessage: z.string().max(2_000).nullable().optional(),
  /**
   * How the wall behaves for every screen (spec 13). Partial and strict: only the keys sent are
   * written, merged field by field into the stored group, so the wall's panel and the settings
   * page (each sending only what it changed) cannot erase each other. A key outside the group is
   * a 400. The interval's bounds are `SlideInterval`'s (`slideInterval.tooShort` / `tooLong`).
   */
  wall: z
    .strictObject({
      layout: z.enum(WALL_LAYOUTS).nullable().optional(),
      slideIntervalMs: z.number().int().nullable().optional(),
      // The mixed wall (spec 09). The anchor is deliberately absent: only the use case sets it.
      // The bounds are the domain's, with its own codes (`wallMixed.wallTooShort`, ...).
      mixedEnabled: z.boolean().optional(),
      mixedWallSeconds: z.number().optional(),
      mixedSlideshowSeconds: z.number().optional(),
      souvenirCounter: z.boolean().optional(),
      newPhotoSignal: z.boolean().optional(),
      freshLane: z.boolean().optional(),
      tilt: z.boolean().optional(),
      showTime: z.boolean().optional(),
      // Spec 14. The scale's range and grid are the domain's (`eventSettings.wallQrScaleInvalid`).
      qrVisible: z.boolean().optional(),
      qrScale: z.number().optional(),
      qrPlacement: z.enum(WALL_QR_PLACEMENTS).optional(),
      // The QR alone on the populated wall, without its words.
      qrOnly: z.boolean().optional(),
      // Spec 12. The volume's bounds (a whole 0..100) are the domain's.
      soundEnabled: z.boolean().optional(),
      soundTone: z.enum(WALL_SOUND_TONES).optional(),
      soundVolume: z.number().optional(),
      // The ambiance's moment on or off (default on).
      momentEnabled: z.boolean().optional(),
    })
    .optional(),
  /**
   * The reveal gate of the disposable-camera mode (spec 23). Partial and strict, like `wall`: only
   * the keys sent are written, merged into the stored group, so a save that names `film` cannot
   * forget the hour. `at` is an instant with its offset (the browser resolves the host's local
   * hour before sending), or `null` to reveal with the button. That it is a future hour, and that a
   * reveal already done cannot be moved back, are the domain's (`eventSettings.revealInPast`,
   * `eventSettings.revealDone`): they need the clock, which is a port.
   */
  reveal: z
    .strictObject({
      enabled: z.boolean().optional(),
      at: instant({ offset: true }).nullable().optional(),
      film: z.boolean().optional(),
    })
    .optional(),
  /**
   * What the host decides about voice messages in the guestbook (spec 25). Partial and strict, like
   * `wall`: only the keys sent are written, merged field by field into the stored group, so the
   * switch and the "open now" button cannot erase each other's choice. A key outside the group is a
   * 400. `opensAtMs` is an instant in milliseconds (`null` clears it); that a time which has already
   * passed cannot move into the future is the domain's rule (`eventSettings.voiceOpenDone`).
   */
  guestbookVoice: z
    .strictObject({
      enabled: z.boolean().optional(),
      sealed: z.boolean().optional(),
      opensAtMs: z.number().int().nullable().optional(),
    })
    .optional(),
  /**
   * **Read and ignored.** `GET` answers the brand in `settings`, so a tab that sends settings back
   * as it received them must not get a 400. The route never forwards it: it cannot set a logo.
   */
  brand: z
    .strictObject({
      welcomeMessage: z.string().nullable().optional(),
      logoUrl: z.string().max(200).nullable().optional(),
    })
    .optional(),
})

export const eventStatusBody = z.strictObject({
  status: eventStatus,
})

/**
 * The scheduled opening and closing, as **instants**.
 *
 * Both keys are required and nullable, which is not the partial-update shape
 * `updateSettingsBody` uses directly above. The difference is deliberate: this is one
 * form with two fields that are read together, and "open at 18:00" with `closesAt`
 * absent is ambiguous in a way the settings form's fields are not — it could mean
 * "leave the closing alone" or "there is no closing". Sending both every time makes the
 * host's screen and the stored row the same thing, and `null` says "I will do this one
 * myself" without a second spelling.
 *
 * **`{ offset: true }` is load-bearing.** Without it an instant accepts `Z` and
 * *rejects* every other offset, so `2026-06-20T18:00:00+02:00` — a perfectly ordinary
 * instant, and what a third-party client in Paris would naturally send — was answered
 * `400 request.invalid` while this comment and docs/API.md both promised it worked. With
 * the option on, any RFC-3339 offset is accepted and a string with **no** offset still is
 * not, which is the rule that matters: the server does not know what time it is at the
 * venue and must not guess at a wall-clock string.
 *
 * The browser resolves the host's local 18:00 to an instant before sending. Whether the
 * closing comes after the opening, and whether either has already gone by, are
 * `Event.reschedule`'s rules and not a `z.refine` — the second one needs the clock, which
 * is a port.
 */
export const eventScheduleBody = z.strictObject({
  scheduledOpenAt: instant({ offset: true }).nullable(),
  scheduledCloseAt: instant({ offset: true }).nullable(),
})

export const inviteModeratorBody = z.strictObject({
  email: emailText,
})

// --------------------------------------------------------------------- missions --

/**
 * One prompt as the host writes it (roadmap §2.1).
 *
 * The same body for creating and for replacing, and both fields are required on both —
 * the shape `eventScheduleBody` uses and for the same reason. A prompt and who it is
 * asked of are one decision made on one row of one form, and a partial update would let
 * a scope be persisted beside a prompt the domain refused.
 *
 * The bound is generous and is not the limit: `MissionPrompt` decides what a projector
 * can carry, sanitises what is invisible, and owns the error codes. What this does is
 * keep a multi-kilobyte field out of the domain. The vocabulary comes from the domain
 * rather than a second `z.enum(['guest', 'event'])`, so a third scope could not be
 * accepted by the use case and refused at the boundary with nothing noticing.
 */
export const missionBody = z.strictObject({
  prompt: z.string().max(1_000),
  scope: z.enum(MISSION_SCOPES),
})

/**
 * `POST /challenge` (spec 10). The duration is any number here: **the domain owns the bounds**
 * (15 s to 30 min), so a value out of them is the use case's `400 challenge.durationInvalid`,
 * not a second copy of the rule in a schema.
 */
export const challengeBody = z.strictObject({
  /**
   * The challenge's own text (spec 18). Bounded here so a huge field never reaches the domain;
   * the 60-character, one-line rule is `MissionPrompt`'s. Absent: the mission's text is used.
   */
  prompt: z.string().max(200).optional(),
  /** Optional since spec 18: a mission the text may come from. */
  missionId: uuid.optional(),
  durationSeconds: z.number(),
})

/** The announcement routes that name one: its id is a uuid, resolved inside the event. */
export const announcementParams = z.object({ eventSlug: slug, announcementId: uuid })

/**
 * `POST /announcements` and `PATCH /announcements/:id` (spec 21). Every bound a host can break
 * is **the domain's**: the text (80 characters, one line), the kind, the moment, the durations and
 * the countdown each answer their own `400 announcement.*Invalid` with the limits, so a form
 * can say what is wrong. What is checked here is only that a field has the shape of its type and
 * that a request cannot be arbitrarily large. `at` and `kind` are strings the domain reads, so a
 * badly written moment is `announcement.atInvalid` and not a second kind of refusal.
 */
const announcementFields = {
  text: z.string().max(200),
  kind: z.string().max(32),
  at: z.string().max(64),
  durationSeconds: z.number(),
  countdownSeconds: z.number(),
}

/** Absent `at` is a launch; absent `kind` is `fullscreen`; absent durations are the kind's own. */
/** `POST /events/:slug/preparation/ack` (spec 38): which fact. Whether it is one a host may state is the use case's `400`. */
/** `DELETE /events/:slug/preparation/ack/:key` (spec 41): whether the key is one a host may take back is the use case's `400`. */
export const preparationAckKeyParams = z.object({ eventSlug: slug, key: z.string().max(64) })

export const preparationAckBody = z.strictObject({ key: z.string().max(32) })

export const announcementCreateBody = z.strictObject({
  text: announcementFields.text,
  kind: announcementFields.kind.optional(),
  at: announcementFields.at.optional(),
  durationSeconds: announcementFields.durationSeconds.optional(),
  countdownSeconds: announcementFields.countdownSeconds.optional(),
})

/** Every field optional: one that is absent is left as it was. */
export const announcementPatchBody = z.strictObject({
  text: announcementFields.text.optional(),
  kind: announcementFields.kind.optional(),
  at: announcementFields.at.optional(),
  durationSeconds: announcementFields.durationSeconds.optional(),
  countdownSeconds: announcementFields.countdownSeconds.optional(),
})

// ---------------------------------------------------------- wall remote control --

/**
 * `PUT /events/:slug/wall-remote/featured` (spec 40): which photograph, and for how many seconds. The
 * duration is a number here and **the domain's** to judge (15, 30, 60 or 600): a refused one answers its own
 * `400 wallRemote.durationInvalid` with the allowed values, like the announcements' bounds.
 */
export const wallRemoteFeaturedBody = z.strictObject({
  photoId: uuid,
  seconds: z.number(),
})

// ----------------------------------------------------------- guest invitation --

/**
 * `PUT /events/:slug/guest-invite` (spec 29). Every bound a host can break is **the domain's**
 * (`guestInvite.*TooLong`, `*TooManyLines`, `badTimeZone`, `endBeforeStart`...), each with its own
 * code and its limits, so the form can say what is wrong. What is checked here is that a field has
 * the shape of its type and that a request cannot be arbitrarily large. **An absent field is left
 * as it was and `null` clears it.** The instants are strings the domain reads (ISO 8601 with an
 * offset), so a badly written one is `guestInvite.startsAtInvalid` and not a second kind of refusal.
 * `startsAt`, `endsAt` and `timeZone` are only what a tab older than spec 54 still sends: compared with
 * the event's date, never written (`409 guestInvite.dateBelongsToEvent` when they differ).
 */
export const guestInviteBody = z.strictObject({
  title: z.string().max(400).nullable().optional(),
  startsAt: z.string().max(64).nullable().optional(),
  endsAt: z.string().max(64).nullable().optional(),
  timeZone: z.string().max(100).nullable().optional(),
  venueName: z.string().max(400).nullable().optional(),
  address: z.string().max(2_000).nullable().optional(),
  message: z.string().max(8_000).nullable().optional(),
  language: z.string().max(16).optional(),
  // Spec 33: the blocks are judged one by one by the domain; only the size of the list is bounded here.
  practicalInfo: z.array(z.unknown()).max(20).optional(),
  addressAfterReply: z.boolean().optional(),
  // Spec 45: the invitation's own switch for the mails to guests.
  guestMails: z.boolean().optional(),
})

/**
 * `PUT /events/:eventSlug/menu` (spec 52): the whole menu. Each course, label and dish is judged by the domain, one
 * code each; only the size of the list is bounded here (the domain keeps seven, but a row the editor left empty is dropped).
 */
export const eventMenuBody = z.strictObject({
  courses: z.array(z.unknown()).max(20),
  showOnInvite: z.boolean().optional(),
})

/**
 * `POST /api/i/mail-stop/:stopToken` (spec 45): only the **shape** of the token is bounded; whether it opens
 * anything is never told. The body is ignored (RFC 8058 posts List-Unsubscribe=One-Click as a form).
 */
export const mailStopParams = z.object({ stopToken: z.string().min(1).max(128) })

/**
 * The token of a public invitation link. Only its **shape** is bounded here (a request cannot
 * carry an arbitrarily long path segment to the lookup); what a token is and whether it opens
 * anything is the domain's, and every failure, this one included, is the same `404`.
 */
export const guestInviteTokenParams = z.object({ token: z.string().min(1).max(64) })

/** `POST /guest-invite/enable|disable|rotate`: the act is the path, so the body is empty. */
export const guestInviteActBody = z.strictObject({})

// --------------------------------------------------------------- moderation --

export const moderationDecisionBody = z.strictObject({
  decision: moderationDecision,
  /**
   * A precondition (spec 39): the decision applies only if the photograph is in this status right now,
   * otherwise `409 moderation.statusChanged` and nothing changes. An undo sends the status it is
   * undoing from, so it never brings back what another actor has moved since.
   */
  ifStatus: z.enum(PHOTO_STATUSES).optional(),
})

export const bulkModerationBody = z.strictObject({
  // Bounded: a bulk action is a screenful, not an entire album. An unbounded array
  // would let one request hold a transaction open across four thousand rows.
  photoIds: z.array(uuid).min(1).max(200),
  decision: moderationDecision,
})

// ------------------------------------------------------------------ queries --

/** `z.coerce` because query values arrive as strings. */
export const photoListQuery = z.strictObject({
  status: photoStatusFilter.default('all'),
  limit: pageLimit,
  cursor: z.string().max(512).optional(),
})

/**
 * Deliberately **no `cursor`**, unlike `photoListQuery` directly above.
 *
 * This queue is not cursor-paged and cannot be: the domain orders the whole filtered
 * set *before* applying `limit`, precisely so the oldest pending photo cannot be pushed
 * off the page by newer arrivals. A cursor names a position in a stable order, and this
 * order is recomputed against live uploads on every read — the same request would
 * resume from a row that has moved. The host's paged surface is the gallery,
 * `GET /events/:eventSlug/photos`, which is newest-first and stable and is what
 * `photoListQuery` is for.
 *
 * The field used to be accepted here, bounded, and read by nothing, which is the one
 * thing strictness exists to prevent: a refused field teaches the caller something, an
 * accepted one that changes no answer lies to them. Sending `?cursor=` is now a
 * `400 request.invalid`.
 */
export const moderationQueueQuery = z
  .strictObject({
    status: photoStatusFilter.default('pending'),
    limit: pageLimit,
    /**
     * `published` (spec 39): the newest **publication** first instead of the newest upload, for the
     * published tab only. It is the one order a client may ask for: the pending tab's oldest-first rule
     * stays the domain's.
     */
    by: z.enum(['published']).optional(),
  })
  .refine((query) => query.by === undefined || query.status === 'published', {
    path: ['by'],
    message: 'by=published only applies to status=published',
  })

/**
 * The host's guest list takes **no parameter at all**, and the empty schema is still
 * parsed so that sending one is a `400 request.invalid`.
 *
 * It used to declare `activeWithinMinutes`, integer 1..1440, default 30, and the route
 * threw the parsed value away: `listGuests` has always answered with its own five-minute
 * window. A host asking for "active in the last two hours" was given five minutes, with
 * no error and nothing in the response to say so.
 *
 * Removed rather than threaded through, because **what counts as "at the party" is one
 * rule, not a caller's choice**. `activeCount` is rendered as a single number labelled
 * *présents* on a console that is read across a room; a window the caller picks makes
 * the same field mean something different to the console, to a second screen, and to the
 * tests, with nothing on the wire saying which. It is the same call this file already
 * makes for `layout` on `wallQuery` below, and the one `moderationRoutes` makes by not
 * reading an order off the query string. `listGuests.ts` holds the window and the reason
 * it is five minutes.
 *
 * Keeping the empty object rather than dropping the parse is what preserves the promise
 * in docs/API.md §1 that query strings are strict too: `?activeWithinMinutes=120`
 * is now told it had no effect instead of appearing to have had one.
 */
export const guestListQuery = z.strictObject({})

/** The statistics page takes no parameter; sending one is a 400, as for the guest list. */
export const eventStatsQuery = z.strictObject({})

/**
 * The display timing overrides the Playwright suite drives, so a visual test does not
 * wait ten real seconds per slide.
 *
 * **This server reads neither.** They are honoured in the browser, by
 * `web/src/features/wall/hooks/useTimingOverrides.ts`, off the *display* URL — the wall
 * route passes `slideIntervalMs: null` unconditionally and `publicRoutes.test.ts` pins
 * that with both states of the `E2E_HOOKS` flag, because a config flag must not be what
 * protects the room. This comment used to claim the route honoured them under
 * `E2E_HOOKS=1`, which described a design that is not here; the two fields themselves
 * are still accepted by nothing that reads them, and that is docs/API.md §9.5.
 *
 * There is deliberately no `layout` here. The wall's layout is a presentation choice
 * made at the screen — the host's `L` shortcut and `?layout=` on the *display* URL,
 * both read in the browser by `web/src/features/wall/` — so accepting one on a read
 * endpoint would only have the server hold the client's own view state for the length
 * of one request. The strict object therefore answers `400 request.invalid` for it, which is
 * the same answer every other unknown parameter gets.
 */
export const wallQuery = z.strictObject({
  // The room (the projector) says so, and only then sees the rehearsal; no parameter is a guest's feed (spec 38).
  audience: z.enum(['room', 'guests']).optional(),
  e2e_interval: z.coerce.number().int().min(50).max(600_000).optional(),
  e2e_transition: z.coerce.number().int().min(0).max(10_000).optional(),
})

// ------------------------------------------- moderation routes --

/**
 * "Photo de la soirée". Bounded low on purpose: the panel is projected, and a podium
 * of forty photos is not a podium. The default is what the client asks for when it
 * sends no query at all.
 */
export const preselectHighlightsBody = z.strictObject({
  limit: z.number().int().min(1).max(MAX_PRESELECT_LIMIT),
})

/**
 * `POST /events/:eventSlug/book` (spec 04): what the host chose in the dialog. Strict: a field
 * this route does not know is a 400, not silently dropped. The title and subtitle are measured and
 * cleaned by the domain (`parseBookTitle`), so a length decided here could drift from it; the
 * schema only bounds what a body may carry.
 */
/** Asking for the verified archive takes no option (spec 22): a body that carries one is a `400`. */
export const requestExportBody = z.strictObject({})

/** The 3.14 body (spec 26, section 5): accepted for the whole of 3.15 and read as a Classique book. */
const requestBookBodyV1 = z.strictObject({
  title: z.string().max(400),
  subtitle: z.string().max(400).optional(),
  language: z.enum(EVENT_LANGUAGES).optional(),
  layout: z.enum(BOOK_LAYOUTS),
  showAuthors: z.boolean(),
  showCaptions: z.boolean(),
})

/** The body of the new panel: a style, a selection, the guest book, the printer version, the zone. */
const requestBookBodyV2 = z.strictObject({
  title: z.string().max(400),
  subtitle: z.string().max(400).optional(),
  language: z.enum(EVENT_LANGUAGES).optional(),
  style: z.enum(BOOK_STYLES),
  selection: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('all') }),
    z.strictObject({
      kind: z.literal('best'),
      target: z.union([z.literal(60), z.literal(120), z.literal(200)]),
    }),
  ]),
  showAuthors: z.boolean(),
  showCaptions: z.boolean(),
  includeGuestbook: z.boolean(),
  printVersion: z.boolean(),
  // Spec 46: the design choices, each optional (absent is the default).
  cover: z.enum(BOOK_COVERS).optional(),
  opener: z.enum(BOOK_OPENERS).optional(),
  endpapers: z.enum(BOOK_ENDPAPERS).optional(),
  guestbook: z.enum(BOOK_GUESTBOOKS).optional(),
  timeline: z.boolean().optional(),
  hourFooter: z.boolean().optional(),
  emptyCases: z.boolean().optional(),
  autoRetouch: z.boolean().optional(),
  missions: z.boolean().optional(),
  // Spec 48: the printer preset; absent is `standard`.
  printPreset: z.enum(BOOK_PRINT_PRESETS).optional(),
  /** The browser's zone; the domain keeps it only if `Intl` reads it, else Paris. Never logged. */
  timeZone: z.string().min(1).max(64).optional(),
})

/**
 * Either body, strictly: a v1 body that carries a v2 field (or the other way round) matches neither
 * and is a `400 request.invalid`, so nobody believes a choice was taken that was dropped.
 */
/**
 * Spec 47: validate the host's draft at the revision the page saw. `acknowledged` must be `true` (the validation dialog's
 * yes), and nothing else rides along: the options and the pages are the draft's own.
 */
const requestBookBodyFromDraft = z.strictObject({
  fromDraft: z.strictObject({ revision: z.number().int().min(1) }),
  acknowledged: z.literal(true),
})

export const requestBookBody = z.union([
  requestBookBodyV2,
  requestBookBodyV1,
  requestBookBodyFromDraft,
])

/**
 * The host's draft of the photo book (spec 47). `POST …/book/draft` takes the settings of the dialog, the v2 body of
 * `POST …/book`, and nothing else.
 */
export const createBookDraftBody = requestBookBodyV2

/** `GET …/book/draft`: the tray lists sixty photographs at a time, from `tray`. */
export const bookDraftQuery = z.strictObject({
  tray: z.coerce.number().int().min(0).max(100_000).default(0),
})

/** `POST …/book/draft/edits`: one operation, at the revision the page saw. */
export const bookDraftEditBody = z.strictObject({
  revision: z.number().int().min(1),
  edit: bookEditSchema,
})

/** `PUT …/book/draft/options`: new settings at the revision the page saw; `dryRun` only says what would be lost. */
export const bookDraftOptionsBody = z.strictObject({
  revision: z.number().int().min(1),
  options: requestBookBodyV2,
  dryRun: z.boolean().default(false),
})

export const topPhotosQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(50).default(10),
})

// ------------------------------------------------ event routes --

/**
 * The invitation form: an address, and the language of the page it was written from, which is
 * the language the invitation is mailed in (default French, the product's source language).
 *
 * **Strict, and that is the point of the break of 3.0.0.** A client written for 2.x still
 * sends the temporary password and a display name; an unknown key is a `400 request.invalid`
 * rather than a field silently ignored, so nobody believes an account was made with the
 * password they typed.
 */
export const moderatorInvitationBody = z.strictObject({
  ...inviteModeratorBody.shape,
  locale: z.enum(CLIENT_LOCALES).default(DEFAULT_CLIENT_LOCALE),
  /**
   * What accepting grants. Absent means `moderator`, which is what every client written before the
   * co-host role meant; `cohost` is the owner's alone (the use case refuses it to anybody else).
   * `owner` is not a value: an event has the owner it was created with.
   */
  role: z.enum(['moderator', 'cohost']).default('moderator'),
})

/** The owner re-roles a member: between moderator and co-host, and nothing else. */
export const changeMemberRoleBody = z.strictObject({
  role: z.enum(['moderator', 'cohost']),
})

/**
 * The public signup form (spec 31). Shape only: the lengths, the date's range and the name's rules
 * are the domain's (`createSignupRequest`) and answer `400` with their own code. The bounds here
 * are a ceiling a person never reaches, so a body cannot be large (the route also reads 4 KB at most).
 * `website` is the honeypot and is required, so a script that omits it is refused like any other
 * malformed body, and a person's browser (which sends it empty) is not.
 */
export const signupRequestBody = z.strictObject({
  email: emailText,
  clientName: z.string().max(400),
  note: z.string().max(1000).optional(),
  eventDate: z.string().max(32).optional(),
  locale: z.enum(CLIENT_LOCALES).default(DEFAULT_CLIENT_LOCALE),
  website: z.string().max(400),
  /**
   * Which kind of page the visitor came from (`/signup?from=gallery`): one of three constants, **never** an
   * identifier. An unknown or malformed value is dropped silently rather than answered `400`: a stale or tampered
   * link must still sign up, and the answer must not depend on it.
   */
  from: z.enum(SIGNUP_ORIGINS).optional().catch(undefined),
  /**
   * Which page of the showcase site the link sat on (`/signup?page=guides-mur-photo-mariage`): a short slug of the
   * site's own pages, never an identifier. Not a closed list (the site grows), so it is checked for shape; anything
   * else, or a value of the wrong type, is dropped silently like `from`: the signup still goes through.
   */
  page: z.string().refine(isSiteSignupPage).optional().catch(undefined),
})

/**
 * Pressing the button of a signup confirmation page (spec 37, ADR 0021). The body is **optional**:
 *
 * - `{}` (or none): the button alone, which is the whole of what the route took before. In mode `open` the
 *   invitation then goes by mail ("I would rather get a link by e-mail"); in mode `review` it is the only form.
 * - `{ displayName, password, acceptTerms? }`: the person chooses their name and password on the page that proves
 *   their mailbox. Bounded in length only; the rules are the domain's (the invitation's own). `strictObject`:
 *   an unknown field is a malformed body, not a thing to ignore.
 */
export const signupConfirmBody = z.union([
  z.strictObject({ acceptTerms: z.boolean().optional() }),
  z.strictObject({
    password: z.string().min(1).max(1_000),
    displayName: z.string().min(1).max(200),
    acceptTerms: z.boolean().optional(),
  }),
])

/**
 * The token of an invitation link, from the path. Bounded far above the 43 characters a real
 * one has and far below anything that costs to hash. **Parsed with `safeParse` by the routes,
 * which answer anything else with the same `invitation.notFound` an unknown link gets**: a
 * malformed link and a dead one must be indistinguishable too.
 */
export const invitationTokenParams = z.object({ token: z.string().min(1).max(256) })

/**
 * Accepting an invitation, either way.
 *
 * - `{ password, displayName }`: a person choosing how to sign in, for an address that has no
 *   account. Bounded in length only; the password policy and the name's rules are the domain's.
 * - `{}`: the signed-in account whose address the link was written to, which the **session**
 *   names. No field here can name an account, and none may: an id the client could send would
 *   attach any account to any link.
 *
 * Either form may also carry `acceptTerms`, the tick of "I accept the terms of use" (G2-20). It is
 * **a boolean and nothing else, and not required here**: whether the box asks for it is the
 * use case's rule (`400 terms.notAccepted`), so a form with no tick, or an unticked one, is a
 * refusal that names the terms and not a generic `request.invalid`. It names no version: the
 * version recorded is the box's own, never one a request could choose.
 */
export const acceptInvitationBody = z.union([
  z.strictObject({ acceptTerms: z.boolean().optional() }),
  z.strictObject({
    password: z.string().min(1).max(1_000),
    displayName: z.string().min(1).max(200),
    acceptTerms: z.boolean().optional(),
  }),
])

// ----------------------------------------------------------- shared gallery --

/**
 * The host's link (roadmap §4.1): how many days it lasts, and whether it asks for a
 * password. Both optional — a month and no password is a link — and the bounds are the
 * domain's (`ShareLinkLifetime`), not repeated here: `.int()` is shape, "at most ninety"
 * is policy. The password is bounded only so an unbounded string never reaches bcrypt.
 */
export const shareLinkBody = z.strictObject({
  expiresInDays: z.number().int().optional(),
  password: z.string().max(200).nullable().optional(),
  /** Also mail the link to the guests who gave an address (spec 45, G7). */
  mailGuests: z.boolean().optional(),
})

/**
 * A 256-bit token, base64url: exactly 43 characters. Parsed with `safeParse` by the
 * routes, which answer anything else with the same `gallery.notAvailable` an unknown
 * token gets — a malformed link and a dead one must be indistinguishable too.
 */
export const galleryTokenParams = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })

export const galleryUnlockBody = z.strictObject({ password: z.string().min(1).max(200) })

/** Sealed by the server; bounded here so an unbounded string never reaches the MAC. */
export const galleryPhotosQuery = z.strictObject({ cursor: z.string().min(1).max(1024).optional() })

/** One signed media URL: the path names what, the query proves it was granted. */
export const galleryMediaParams = z.object({
  linkId: uuid,
  photoId: uuid,
  variant: servedVariant,
})

export const galleryArchiveParams = z.object({ linkId: uuid })

/**
 * `e` is the grant's expiry in epoch milliseconds, `s` its signature — 43 base64url
 * characters, the length of an HMAC-SHA256. Short names because they travel on every
 * thumbnail of a grid. `z.strictObject`, so a URL carrying anything else was not one of ours.
 */
export const galleryGrantQuery = z.strictObject({
  e: z.coerce.number().int().positive(),
  s: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
})

/** A boolean in a query string: the two words, nothing else. */
const queryFlag = z.enum(['true', 'false']).transform((value) => value === 'true')

/** The compact flag of a design option in a query string (spec 46): `1` or `0`, nothing else. */
const queryBit = z.enum(['0', '1']).transform((value) => value === '1')

/**
 * `GET /events/:eventSlug/book/preview` (spec 26): the options of `POST …/book`, as a query, so that
 * the preview is planned from what the host has chosen. Strict like every query. The title and
 * subtitle are bounded here and cleaned by the domain (`pdfSafeText`); the printer version is not a
 * preview option (the screen book is what is drawn).
 */
export const previewBookQuery = z.strictObject({
  title: z.string().max(400).default(''),
  subtitle: z.string().max(400).optional(),
  language: z.enum(EVENT_LANGUAGES).optional(),
  style: z.enum(BOOK_STYLES),
  selection: z.enum(['all', 'best']),
  target: z.coerce
    .number()
    .pipe(z.union([z.literal(60), z.literal(120), z.literal(200)]))
    .optional(),
  showAuthors: queryFlag,
  showCaptions: queryFlag,
  includeGuestbook: queryFlag,
  // Spec 46: the design choices. Enumerations by name, flags as `0`/`1`; absent is the default.
  cover: z.enum(BOOK_COVERS).optional(),
  opener: z.enum(BOOK_OPENERS).optional(),
  endpapers: z.enum(BOOK_ENDPAPERS).optional(),
  guestbook: z.enum(BOOK_GUESTBOOKS).optional(),
  timeline: queryBit.optional(),
  hourFooter: queryBit.optional(),
  emptyCases: queryBit.optional(),
  autoRetouch: queryBit.optional(),
  missions: queryBit.optional(),
  timeZone: z.string().min(1).max(64).optional(),
})

// ------------------------------------------------------- guests' replies (30) --

/**
 * `PUT /events/:slug/rsvp-form`. Only the top-level **shape** is checked here (no stray key); every value is
 * judged by the domain, one code each (`rsvp.enabledInvalid`, `rsvp.deadlineInvalid`,
 * `rsvp.formInvalid`, `rsvp.partyMaxInvalid`), so a wrong type is the same refusal as a wrong day.
 * An absent field is left as it was.
 */
export const rsvpFormBody = z.strictObject({
  enabled: z.unknown().optional(),
  deadline: z.unknown().optional(),
  // Judged whole by the domain (`rsvp.formInvalid`): a wrong type, a key the form does not know.
  form: z.unknown().optional(),
})

/**
 * `POST` and `PUT /events/:slug/rsvps`: a reply typed by the host. The same fields a guest sends,
 * judged by the same domain function against the form of the moment.
 */
export const rsvpReplyBody = z.strictObject({
  name: z.unknown().optional(),
  answer: z.unknown().optional(),
  adults: z.unknown().optional(),
  kids: z.unknown().optional(),
  diet: z.unknown().optional(),
  message: z.unknown().optional(),
  companions: z.unknown().optional(),
  meals: z.unknown().optional(),
  answers: z.unknown().optional(),
  moments: z.unknown().optional(),
})

export const rsvpParams = z.strictObject({ eventSlug: slug, rsvpId: uuid })

/**
 * `POST /events/:slug/households` and `PUT …/households/:householdId` (spec 30, lot 3): a household
 * of the guest list. Judged whole by the domain (`household.nameInvalid`, `household.placesInvalid`).
 */
export const householdBody = z.strictObject({
  name: z.unknown().optional(),
  places: z.unknown().optional(),
  // Lot 4: `null` for all the form's moments, else a list of their ids; judged by the domain.
  moments: z.unknown().optional(),
})

/**
 * `POST /events/:slug/households/import`: the pasted list. 300 lines of 80-odd characters fit in
 * 40 000; the use case judges the lines, this only bounds what is read.
 */
export const householdImportBody = z.strictObject({
  text: z.string().max(40_000),
})

export const householdParams = z.strictObject({ eventSlug: slug, householdId: uuid })

/** `POST /events/:slug/rsvps/:rsvpId/household`: file the reply under a household, or `null` to detach it. */
export const rsvpHouseholdBody = z.strictObject({
  householdId: z.union([uuid, z.null()]),
})

/** `POST /rsvp-form/close|reopen` and `POST /rsvps/seen`: the act is the path, the body is empty. */
export const rsvpActBody = z.strictObject({})

export const rsvpExportQuery = z.strictObject({
  view: z.enum(['all', 'caterer']).default('all'),
})

/**
 * `PUT /api/i/:token/rsvp`: what a guest changes. The same fields the host's reply takes, every
 * value judged by the domain; nothing else is accepted (no source, no household, no token).
 */
export const guestRsvpBody = z.strictObject({
  name: z.unknown().optional(),
  answer: z.unknown().optional(),
  adults: z.unknown().optional(),
  kids: z.unknown().optional(),
  diet: z.unknown().optional(),
  message: z.unknown().optional(),
  companions: z.unknown().optional(),
  meals: z.unknown().optional(),
  answers: z.unknown().optional(),
  moments: z.unknown().optional(),
  showName: z.unknown().optional(),
  // Spec 45: the address the guest gives to be written to. `null` erases it; the domain judges the address itself.
  email: z.string().max(320).nullable().optional(),
})

/**
 * `POST /api/i/:token/rsvp`: the same, plus the **honeypot**, a hidden field of the form that a
 * person leaves empty and a script fills (`website`). Anything may be in it: the use case only asks
 * whether it holds text.
 */
export const guestRsvpCreateBody = guestRsvpBody.extend({ website: z.unknown().optional() })

/**
 * `POST /api/i/:token/rsvp/recover` (spec 45, G2): the address the guest gave with their reply. **Any value is accepted
 * here** (a value that is not an address is answered like one that matches nothing: the status and the body must not
 * tell), the use case judges it. The honeypot is the creation's.
 */
export const guestRecoverBody = z.strictObject({
  email: z.unknown().optional(),
  website: z.unknown().optional(),
})

/** `POST /api/i/:token/rsvp/recover/confirm`: the one-hour link's token, judged by the use case. */
export const guestRecoverConfirmBody = z.strictObject({ recoverToken: z.unknown().optional() })

/**
 * `POST /i/:token/absent-note` (spec 30, lot 4): the word of a guest who cannot come. The text is the
 * guestbook's own and is judged by its rules in the use case (one code each); the honeypot is the
 * creation's. A strict body: no author, no status, no reply id.
 */
export const absentNoteBody = z.strictObject({
  text: z.unknown(),
  // Who signs it: judged like a guest's name by the domain (absent: the first word of the reply's name).
  signature: z.unknown().optional(),
  website: z.unknown().optional(),
})

// ------------------------------------------------------- browser notifications (30) --

/**
 * `POST /events/:slug/push-subscription` (spec 30, lot 4): what a browser's `PushSubscription.toJSON()` holds.
 * Only the **shape** is checked here (no stray key, the sizes bounded); the domain judges every value, one
 * code each: the endpoint against the push-service allowlist, the keys by length.
 */
export const pushSubscribeBody = z.strictObject({
  endpoint: z.unknown(),
  keys: z.unknown(),
  // `expirationTime` is part of `toJSON()`: accepted and ignored, never stored.
  expirationTime: z.unknown().optional(),
})

/** `DELETE /events/:slug/push-subscription`: which browser to forget. */
export const pushUnsubscribeBody = z.strictObject({ endpoint: z.unknown() })

/**
 * `PUT /me/mail-preferences` (spec 32): the two switches of the account's "E-mails" section, each optional, both
 * real booleans (a string or a number is a refusal, not a guess), no other key. The account is the session's.
 */
export const mailPreferencesBody = z.strictObject({
  rsvp: z.boolean().optional(),
  event: z.boolean().optional(),
})

/** `PUT /events/:slug/rsvp-digest` (spec 32): the owner ticks or unticks the daily summary. A real boolean, no other key. */
export const rsvpDigestBody = z.strictObject({ on: z.boolean() })

/**
 * `POST /me/feedback` (spec 43). Only the shape is checked here: the domain owns each bound and answers with a
 * specific code (`400 feedback.ratingInvalid`, `textTooLong`, `textRequired`, ...), so there is one rule and one answer
 * for each. No other key.
 */
export const feedbackSubmissionBody = z.strictObject({
  eventSlug: z.string().min(1).max(200),
  rating: z.unknown(),
  text: z.unknown(),
  publish: z.unknown(),
  signatureName: z.unknown(),
  occasion: z.unknown(),
  locale: z.unknown(),
})

/** `PUT /me/feedback/ask`: the answer "later" or "never", for the evening the account was asked about. */
export const feedbackAskBody = z.strictObject({
  eventSlug: z.string().min(1).max(200),
  choice: z.enum(['later', 'never']),
})

/** `PATCH /me/feedback`: the one change an author may make, taking back the publication. */
export const feedbackPatchBody = z.strictObject({ publish: z.literal(false) })
