import type { SiteFeedbackDto } from '../../../lib/api/dto'

/**
 * One entry of the site's testimonials file (spec 43, section 4.2), as "Copier pour le site" writes
 * it: the author's own words in the language they wrote, the signature they chose, the month and not
 * the day. The site's pull request translates it; the `id` is what a withdrawal names.
 */
export interface SiteTestimonialEntry {
  readonly id: string
  readonly lang: string
  readonly rating: number
  readonly text: string
  readonly name: string | null
  readonly occasion: string | null
  readonly month: string
}

export const siteEntryOf = (feedback: SiteFeedbackDto): SiteTestimonialEntry => ({
  id: feedback.id,
  lang: feedback.locale,
  rating: feedback.rating,
  text: feedback.text,
  name: feedback.signatureName,
  occasion: feedback.occasion,
  month: feedback.createdAt.slice(0, 7),
})

/** Ready to paste into the site's data file: one object, indented, a trailing comma. */
export const siteEntryText = (feedback: SiteFeedbackDto): string =>
  `${JSON.stringify(siteEntryOf(feedback), null, 2)},`

/** What may be copied: an entry the author agreed to publish and has not taken back. */
export const isCopyable = (feedback: SiteFeedbackDto): boolean =>
  feedback.publish && feedback.status !== 'withdrawn' && feedback.text.trim() !== ''
