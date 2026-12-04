import { DomainError } from '../shared/errors'
import type { ClientId, EventId, UserId } from '../shared/ids'
import { err, ok, type Result } from '../shared/result'
import { characterCount, toMultiLine, toSingleLine } from '../shared/plainText'
import { isClientLocale, type ClientLocale } from '../clients/clientLocale'
import { isFeedbackOccasion, type FeedbackOccasion } from './feedbackOccasion'

/**
 * A host's feedback (spec 43, ADR 0025): a rating, a few words, and, only if the host said yes, the leave to publish
 * them on the site under a first name and an occasion.
 *
 * - **Validation**: a rating 1 to 5, a text of at most {@link TEXT_MAX} characters, a first name of at most
 *   {@link SIGNATURE_MAX}, an occasion from the closed list. **Publishing needs a text.** When the host does not
 *   publish, the signature and the occasion are not kept.
 * - **Status**: `new` until the operator decides, `published` or `set_aside` by the operator (`published` only with
 *   the leave to publish), `withdrawn` for a published feedback its author took back.
 * - **Taking back**: the author's "stop publishing" keeps their feedback and turns a `published` one into `withdrawn`,
 *   so the operator knows what to remove from the site; erasing (the author's, their account's, their client's) deletes
 *   a feedback that was never published and leaves, of a published one, a trace with no text and no signature.
 * - **`consentVersion`** is the version of the text of the consent box, set by the server.
 */

export const TEXT_MAX = 2000
export const SIGNATURE_MAX = 40
export const CONSENT_VERSION = 1

export const FEEDBACK_STATUSES = ['new', 'published', 'set_aside', 'withdrawn'] as const
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number]

export type FeedbackRating = 1 | 2 | 3 | 4 | 5

export interface HostFeedback {
  readonly id: string
  /** The author; `null` for the trace of an erased feedback. */
  readonly userId: UserId | null
  readonly clientId: ClientId
  readonly eventId: EventId
  /** The photographs and clips the evening had received when the feedback was given. */
  readonly eventPhotoCount: number
  readonly rating: FeedbackRating
  readonly text: string
  readonly locale: ClientLocale
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  readonly status: FeedbackStatus
  readonly consentVersion: number
  /** When the host agreed to a publication, `null` without it. */
  readonly consentedAt: Date | null
  readonly createdAt: Date
  readonly updatedAt: Date
}

export interface FeedbackSubmissionInput {
  readonly rating: unknown
  readonly text: unknown
  readonly publish: unknown
  readonly signatureName: unknown
  readonly occasion: unknown
  readonly locale: unknown
}

export interface ValidFeedback {
  readonly rating: FeedbackRating
  readonly text: string
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  readonly locale: ClientLocale
}

const isRating = (value: unknown): value is FeedbackRating =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 5

export const parseFeedback = (
  input: FeedbackSubmissionInput,
): Result<ValidFeedback, DomainError> => {
  if (!isRating(input.rating)) return err(DomainError.invalid('feedback.ratingInvalid'))
  if (typeof input.text !== 'string') return err(DomainError.invalid('feedback.textInvalid'))
  const text = toMultiLine(input.text)
  if (characterCount(text) > TEXT_MAX) return err(DomainError.invalid('feedback.textTooLong'))
  if (typeof input.publish !== 'boolean') return err(DomainError.invalid('feedback.publishInvalid'))
  if (!isClientLocale(input.locale)) return err(DomainError.invalid('feedback.localeInvalid'))
  if (input.publish && text === '') return err(DomainError.invalid('feedback.textRequired'))

  let signatureName: string | null = null
  let occasion: FeedbackOccasion | null = null
  if (input.publish) {
    if (input.signatureName !== null && typeof input.signatureName !== 'string') {
      return err(DomainError.invalid('feedback.signatureInvalid'))
    }
    const signature = toSingleLine(input.signatureName ?? '')
    if (characterCount(signature) > SIGNATURE_MAX) {
      return err(DomainError.invalid('feedback.signatureTooLong'))
    }
    signatureName = signature === '' ? null : signature
    if (input.occasion !== null && !isFeedbackOccasion(input.occasion)) {
      return err(DomainError.invalid('feedback.occasionInvalid'))
    }
    occasion = input.occasion
  }
  return ok({
    rating: input.rating,
    text,
    publish: input.publish,
    signatureName,
    occasion,
    locale: input.locale,
  })
}

export interface NewFeedbackInput {
  readonly id: string
  readonly userId: UserId
  readonly clientId: ClientId
  readonly eventId: EventId
  readonly eventPhotoCount: number
  readonly feedback: ValidFeedback
  readonly now: Date
}

export const newFeedback = ({
  id,
  userId,
  clientId,
  eventId,
  eventPhotoCount,
  feedback,
  now,
}: NewFeedbackInput): HostFeedback => ({
  id,
  userId,
  clientId,
  eventId,
  eventPhotoCount,
  ...feedback,
  status: 'new',
  consentVersion: CONSENT_VERSION,
  consentedAt: feedback.publish ? now : null,
  createdAt: now,
  updatedAt: now,
})

/** What the operator may set. */
export type OperatorStatus = 'new' | 'published' | 'set_aside'

/** The operator's decision. A trace is not theirs to change, and `published` needs the leave to publish. */
export const withOperatorStatus = (
  feedback: HostFeedback,
  status: OperatorStatus,
  now: Date,
): Result<HostFeedback, DomainError> => {
  if (feedback.status === 'withdrawn') return err(DomainError.conflict('feedback.withdrawn'))
  if (status === 'published' && !feedback.publish) {
    return err(DomainError.conflict('feedback.notPublishable'))
  }
  return ok({ ...feedback, status, updatedAt: now })
}

/**
 * The author stops the publication. A feedback that is not published and carries no leave to publish is left as it is.
 * Whether the operator must be told is `wasPublished`.
 */
export const withPublicationWithdrawn = (
  feedback: HostFeedback,
  now: Date,
): { readonly feedback: HostFeedback; readonly wasPublished: boolean } => {
  if (!feedback.publish) return { feedback, wasPublished: false }
  const wasPublished = feedback.status === 'published'
  return {
    feedback: {
      ...feedback,
      publish: false,
      signatureName: null,
      occasion: null,
      consentedAt: null,
      status: wasPublished ? 'withdrawn' : feedback.status,
      updatedAt: now,
    },
    wasPublished,
  }
}

export type Erasure =
  | { readonly kind: 'delete' }
  | { readonly kind: 'trace'; readonly feedback: HostFeedback; readonly wasPublished: boolean }

/**
 * What erasing a feedback leaves. A feedback that was never published goes entirely; one that was (or that its author
 * took back after it was) leaves a trace with no author, no text and no signature, so the operator can remove it from
 * the site. `wasPublished` is true only when it was still published at that moment: a withdrawal already told it.
 */
export const erase = (feedback: HostFeedback, now: Date): Erasure => {
  if (feedback.status !== 'published' && feedback.status !== 'withdrawn') return { kind: 'delete' }
  return {
    kind: 'trace',
    wasPublished: feedback.status === 'published',
    feedback: {
      ...feedback,
      userId: null,
      text: '',
      publish: false,
      signatureName: null,
      occasion: null,
      consentedAt: null,
      status: 'withdrawn',
      updatedAt: now,
    },
  }
}

export type Dismissal =
  { readonly kind: 'delete' } | { readonly kind: 'keep'; readonly feedback: HostFeedback }

/** Dismissing a trace from the operator's page: a trace with no author goes, one whose author still holds it is set aside. */
export const dismissTrace = (feedback: HostFeedback, now: Date): Result<Dismissal, DomainError> => {
  if (feedback.status !== 'withdrawn') return err(DomainError.conflict('feedback.notWithdrawn'))
  if (feedback.userId === null) return ok({ kind: 'delete' })
  return ok({ kind: 'keep', feedback: { ...feedback, status: 'set_aside', updatedAt: now } })
}
