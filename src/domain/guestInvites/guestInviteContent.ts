import { restoreEveningDate } from '../events/eveningDate'
import { isEventLanguage, type EventLanguage } from '../events/eventLanguage'
import { DomainError } from '../shared/errors'
import { characterCount, toParagraphs, toSingleLine } from '../shared/plainText'
import { err, ok, type Result } from '../shared/result'
import {
  applyPracticalInfo,
  practicalInfoEquals,
  restorePracticalInfo,
  type PracticalInfoItem,
} from './practicalInfo'

/**
 * What a host writes on a guest invitation (spec 29): the title, the moment, the place, the word.
 *
 * Plain text everywhere. **Content, not interface**: written in the guests' language, kept as
 * typed after cleaning, never translated, never rendered as a link or as markup (a host's text
 * must not become a phishing link), the same stance as the welcome message.
 */

export const TITLE_MAX_CHARS = 80
export const VENUE_MAX_CHARS = 80
export const ADDRESS_MAX_CHARS = 160
export const ADDRESS_MAX_LINES = 2
export const MESSAGE_MAX_CHARS = 500
export const MESSAGE_MAX_LINES = 8

export interface GuestInviteContent {
  /** `null`: the event's name is shown instead (not stored twice). */
  readonly title: string | null
  /**
   * The evening's date (spec 54): read from the event, never written with the text. See `EveningDate`.
   */
  readonly startsAt: Date | null
  readonly startTimeKnown: boolean
  readonly endsAt: Date | null
  /** An IANA identifier. Present whenever `startsAt` is. */
  readonly timeZone: string | null
  readonly venueName: string | null
  readonly address: string | null
  readonly message: string | null
  readonly language: EventLanguage
  /** The practical information blocks (spec 33), in the host's order; empty for none. */
  readonly practicalInfo: readonly PracticalInfoItem[]
  /**
   * Keep the address for those who answer "yes" or "maybe" (spec 33): the public page leaves it out
   * while replies are on (`addressHeldBack`). The venue's name stays.
   */
  readonly addressAfterReply: boolean
}

/**
 * The fields of a save, as they arrive. **An absent field is left as it was; `null` clears it.**
 * The domain parses every one, so each refusal carries its own code and limits.
 */
export interface GuestInviteContentPatch {
  readonly title?: unknown
  readonly venueName?: unknown
  readonly address?: unknown
  readonly message?: unknown
  readonly language?: unknown
  readonly practicalInfo?: unknown
  readonly addressAfterReply?: unknown
}

/** What a stored row holds, before the lenient read back. */
export interface RawGuestInviteContent {
  readonly title: unknown
  readonly startsAt: unknown
  readonly startTimeKnown: unknown
  readonly endsAt: unknown
  readonly timeZone: unknown
  readonly venueName: unknown
  readonly address: unknown
  readonly message: unknown
  readonly language: unknown
  /** The JSON column, already parsed (`null` when empty). */
  readonly practicalInfo: unknown
  readonly addressAfterReply: unknown
}

// ------------------------------------------------------------------------ one field each --

const parseSingleLine = (
  raw: unknown,
  max: number,
  field: 'title' | 'venue',
): Result<string | null, DomainError> => {
  if (raw === null) return ok(null)
  if (typeof raw !== 'string') return err(DomainError.invalid(`guestInvite.${field}Invalid`))
  const cleaned = toSingleLine(raw)
  if (cleaned.length === 0) return ok(null)
  if (characterCount(cleaned) > max) {
    return err(DomainError.invalid(`guestInvite.${field}TooLong`, { max }))
  }
  return ok(cleaned)
}

const parseLines = (
  raw: unknown,
  limits: { readonly maxChars: number; readonly maxLines: number },
  field: 'address' | 'message',
): Result<string | null, DomainError> => {
  if (raw === null) return ok(null)
  if (typeof raw !== 'string') return err(DomainError.invalid(`guestInvite.${field}Invalid`))
  const cleaned = toParagraphs(raw)
  if (cleaned.length === 0) return ok(null)
  if (cleaned.split('\n').length > limits.maxLines) {
    return err(
      DomainError.invalid(`guestInvite.${field}TooManyLines`, { maxLines: limits.maxLines }),
    )
  }
  if (characterCount(cleaned) > limits.maxChars) {
    return err(DomainError.invalid(`guestInvite.${field}TooLong`, { max: limits.maxChars }))
  }
  return ok(cleaned)
}

const parseLanguage = (raw: unknown): Result<EventLanguage, DomainError> =>
  isEventLanguage(raw) ? ok(raw) : err(DomainError.invalid('guestInvite.languageInvalid'))

// ---------------------------------------------------------------------------- the whole --

/** `current` with `patch` applied, every changed field judged. The date is not the text's: it stays. */
export const applyContentPatch = (
  current: GuestInviteContent,
  patch: GuestInviteContentPatch,
): Result<GuestInviteContent, DomainError> => {
  const title =
    patch.title === undefined
      ? ok(current.title)
      : parseSingleLine(patch.title, TITLE_MAX_CHARS, 'title')
  if (!title.ok) return title
  const venueName =
    patch.venueName === undefined
      ? ok(current.venueName)
      : parseSingleLine(patch.venueName, VENUE_MAX_CHARS, 'venue')
  if (!venueName.ok) return venueName
  const address =
    patch.address === undefined
      ? ok(current.address)
      : parseLines(
          patch.address,
          { maxChars: ADDRESS_MAX_CHARS, maxLines: ADDRESS_MAX_LINES },
          'address',
        )
  if (!address.ok) return address
  const message =
    patch.message === undefined
      ? ok(current.message)
      : parseLines(
          patch.message,
          { maxChars: MESSAGE_MAX_CHARS, maxLines: MESSAGE_MAX_LINES },
          'message',
        )
  if (!message.ok) return message
  const language =
    patch.language === undefined ? ok(current.language) : parseLanguage(patch.language)
  if (!language.ok) return language
  const practicalInfo =
    patch.practicalInfo === undefined
      ? ok(current.practicalInfo)
      : applyPracticalInfo(patch.practicalInfo)
  if (!practicalInfo.ok) return practicalInfo
  const addressAfterReply =
    patch.addressAfterReply === undefined
      ? ok(current.addressAfterReply)
      : typeof patch.addressAfterReply === 'boolean'
        ? ok(patch.addressAfterReply)
        : err(DomainError.invalid('guestInvite.addressAfterReplyInvalid'))
  if (!addressAfterReply.ok) return addressAfterReply

  return ok({
    title: title.value,
    startsAt: current.startsAt,
    startTimeKnown: current.startTimeKnown,
    endsAt: current.endsAt,
    timeZone: current.timeZone,
    venueName: venueName.value,
    address: address.value,
    message: message.value,
    language: language.value,
    practicalInfo: practicalInfo.value,
    addressAfterReply: addressAfterReply.value,
  })
}

/** Whether two contents say the same thing (a save that changes nothing is not an edit). */
export const contentEquals = (a: GuestInviteContent, b: GuestInviteContent): boolean =>
  a.title === b.title &&
  a.venueName === b.venueName &&
  a.address === b.address &&
  a.message === b.message &&
  a.language === b.language &&
  practicalInfoEquals(a.practicalInfo, b.practicalInfo) &&
  a.addressAfterReply === b.addressAfterReply

const valueOr = <T>(result: Result<T, DomainError>, fallback: T): T =>
  result.ok ? result.value : fallback

/**
 * A stored row read back, **never failing**: a rule tightened later must not make a printed
 * invitation's page vanish, and a cosmetic field must not fail a read. A piece the rules refuse
 * becomes `null` (the page then simply shows less); the date is read by `restoreEveningDate`.
 */
export const restoreContent = (
  raw: RawGuestInviteContent,
  fallbackLanguage: EventLanguage,
): GuestInviteContent => {
  const date = restoreEveningDate(raw)

  return {
    title: valueOr(parseSingleLine(raw.title ?? null, TITLE_MAX_CHARS, 'title'), null),
    ...date,
    venueName: valueOr(parseSingleLine(raw.venueName ?? null, VENUE_MAX_CHARS, 'venue'), null),
    address: valueOr(
      parseLines(
        raw.address ?? null,
        { maxChars: ADDRESS_MAX_CHARS, maxLines: ADDRESS_MAX_LINES },
        'address',
      ),
      null,
    ),
    message: valueOr(
      parseLines(
        raw.message ?? null,
        { maxChars: MESSAGE_MAX_CHARS, maxLines: MESSAGE_MAX_LINES },
        'message',
      ),
      null,
    ),
    language: valueOr(parseLanguage(raw.language), fallbackLanguage),
    practicalInfo: restorePracticalInfo(raw.practicalInfo),
    // The column's CHECK keeps it 0 or 1; anything else reads as the default, "show the address".
    addressAfterReply: raw.addressAfterReply === true || raw.addressAfterReply === 1,
  }
}
