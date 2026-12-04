import type { FeedbackOccasion, FeedbackRating, FeedbackSubmission } from '../../../lib/api/dto'
import type { Locale } from '../../../lib/i18n/locale'
import type { UiText } from '../../../lib/i18n/translations'

/** The server's ceilings (spec 43, section 5.2), mirrored so the counter and the field stop at them. */
export const FEEDBACK_TEXT_MAX = 2000
export const FEEDBACK_NAME_MAX = 40

export const FEEDBACK_RATINGS: readonly FeedbackRating[] = [1, 2, 3, 4, 5]

export const FEEDBACK_OCCASIONS: readonly FeedbackOccasion[] = [
  'wedding',
  'birthday',
  'family',
  'friends',
  'company',
  'association',
  'other',
]

/** What the host has typed so far: view-state, the server decides what is valid. */
export interface FeedbackDraft {
  readonly rating: FeedbackRating | null
  readonly text: string
  readonly publish: boolean
  readonly signatureName: string
  readonly occasion: FeedbackOccasion | null
}

export const EMPTY_DRAFT: FeedbackDraft = {
  rating: null,
  text: '',
  publish: false,
  signatureName: '',
  occasion: null,
}

/** Publishing needs words: a rating alone says nothing a visitor could read. */
export const hasWords = (draft: FeedbackDraft): boolean => draft.text.trim() !== ''

/** Why the button would be refused, or `null` when the draft can go. Only what the host can fix. */
export const draftProblem = (
  draft: FeedbackDraft,
): 'ratingRequired' | 'publishNeedsText' | null => {
  if (draft.rating === null) return 'ratingRequired'
  if (draft.publish && !hasWords(draft)) return 'publishNeedsText'
  return null
}

/**
 * The line under a published feedback: "Camille, Mariage", "Anonyme, Mariage", "Camille", "Anonyme".
 * The same sentence the preview prints and the site will print.
 */
export const signatureOf = (name: string, occasion: FeedbackOccasion | null, t: UiText): string => {
  const who = name.trim() === '' ? t.feedback.anonymous : name.trim()
  return occasion === null ? who : `${who}, ${t.feedback.occasions[occasion]}`
}

/** The body of `POST /api/me/feedback`. The signature is sent only when the host agreed to publish. */
export const submissionOf = (
  draft: FeedbackDraft & { readonly rating: FeedbackRating },
  eventSlug: string,
  locale: Locale,
): FeedbackSubmission => ({
  eventSlug,
  rating: draft.rating,
  text: draft.text.trim(),
  publish: draft.publish,
  signatureName:
    draft.publish && draft.signatureName.trim() !== '' ? draft.signatureName.trim() : null,
  occasion: draft.publish ? draft.occasion : null,
  locale,
})
