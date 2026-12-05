/**
 * The fixed list of occasions a published feedback may be signed with (spec 43). A closed list, never typed: the site
 * translates each one, and nothing a host writes goes into the signature but a first name.
 */
export const FEEDBACK_OCCASIONS = [
  'wedding',
  'birthday',
  'family',
  'friends',
  'company',
  'association',
  'other',
] as const

export type FeedbackOccasion = (typeof FEEDBACK_OCCASIONS)[number]

export const isFeedbackOccasion = (value: unknown): value is FeedbackOccasion =>
  typeof value === 'string' && (FEEDBACK_OCCASIONS as readonly string[]).includes(value)
