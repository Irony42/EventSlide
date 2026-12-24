/**
 * The hosts' feedback (spec 43, ADR 0025), transcribed from docs/API.md.
 *
 * The server decides when an account is asked (`ask`), and the page keeps no rule of its own about it:
 * it shows the card while `ask` is not null.
 */

/** The fixed list of occasions a published feedback may be signed with. Translated by the site, never typed. */
export type FeedbackOccasion =
  'wedding' | 'birthday' | 'family' | 'friends' | 'company' | 'association' | 'other'

/** 1 "Pas du tout" to 5 "Sans hésiter". */
export type FeedbackRating = 1 | 2 | 3 | 4 | 5

/** What the operator decided about a feedback. `withdrawn` is the trace of a published one its author took back. */
export type FeedbackStatus = 'new' | 'published' | 'set_aside' | 'withdrawn'

/** The finished event the account is asked about. */
export interface FeedbackAskDto {
  readonly eventSlug: string
  readonly eventName: string
  /** The guests' photos and clips the evening received, rehearsal excluded. */
  readonly photoCount: number
  /** The event's start time when the host gave one, else `null`. */
  readonly startsAt: string | null
  /** The zone the day of `startsAt` is read in (spec 54). */
  readonly timeZone: string | null
}

/** The account's own feedback, as its author reads it back. */
export interface MyFeedbackDto {
  readonly rating: FeedbackRating
  readonly text: string
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  readonly createdAt: string
}

/** `GET /api/me/feedback`. */
export interface MyFeedbackState {
  /** `HOST_FEEDBACK=on`. When `false`, `ask` and `feedback` are `null` and nothing is shown. */
  readonly enabled: boolean
  /** `HOST_FEEDBACK_SITE`: the site named in the consent box, `null` when disabled. */
  readonly site: string | null
  readonly ask: FeedbackAskDto | null
  readonly feedback: MyFeedbackDto | null
}

/** `POST /api/me/feedback`. `publish: true` requires a non-blank `text`; the signature fields are ignored otherwise. */
export interface FeedbackSubmission {
  readonly eventSlug: string
  readonly rating: FeedbackRating
  /** Up to 2 000 characters, may be empty when `publish` is `false`. */
  readonly text: string
  readonly publish: boolean
  /** Up to 40 characters; `null` or blank: anonymous. */
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  /** The interface language the host wrote in. */
  readonly locale: string
}

/** `PUT /api/me/feedback/ask`. */
export interface FeedbackAskDecision {
  readonly eventSlug: string
  readonly choice: 'later' | 'never'
}

/** `PATCH /api/me/feedback`: the one change an author may make, taking back the publication. */
export interface FeedbackPatch {
  readonly publish: false
}

/** A row of the operator's page, `GET /api/site/feedback`. A `withdrawn` row has an empty `text` and no signature. */
export interface SiteFeedbackDto {
  readonly id: string
  readonly createdAt: string
  readonly rating: FeedbackRating
  readonly text: string
  readonly locale: string
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  readonly status: FeedbackStatus
  /** `null` once the client was erased. */
  readonly clientName: string | null
  /** `null` once the event was purged. */
  readonly photoCount: number
}

export interface SiteFeedbackListDto {
  readonly items: readonly SiteFeedbackDto[]
}

/** `PATCH /api/site/feedback/:id`. `published` requires `publish: true` (else `409 feedback.notPublishable`). */
export interface SiteFeedbackStatusPatch {
  readonly status: 'new' | 'published' | 'set_aside'
}
