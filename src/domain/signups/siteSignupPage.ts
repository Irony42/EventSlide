import type { SignupOriginFigures } from './signupOrigin'

/**
 * Which page of the showcase site (eventslide.fr) a signup link sat on (`/signup?lang=fr&page=guides-mur-photo-mariage`).
 *
 * The key is the page's path without its language prefix, slashes turned into dashes, lowercased; the home page is
 * `accueil`. Unlike `SignupOrigin` it is **not** a closed list: the pages of the site come and go, and a list here
 * would drop every new guide until the next release. That is acceptable because the key only ever comes from a
 * public marketing page, never from an event, a slug, a join code, a token or a guest, and because its growth is
 * bounded by the signup rate limits (40 confirmations a day), so the counters cannot grow faster than that. What
 * is not a well-formed key (missing, too long, other characters) is no page: the signup works as before and is
 * counted nowhere.
 */
export const SITE_SIGNUP_PAGE_MAX_LENGTH = 80

const SITE_SIGNUP_PAGE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** A well-formed page key (see above). */
export type SiteSignupPage = string

export const isSiteSignupPage = (value: unknown): value is SiteSignupPage =>
  typeof value === 'string' &&
  value.length <= SITE_SIGNUP_PAGE_MAX_LENGTH &&
  SITE_SIGNUP_PAGE_PATTERN.test(value)

/** The key a `?page=` value names, or `null` for anything else. */
export const parseSiteSignupPage = (value: unknown): SiteSignupPage | null =>
  isSiteSignupPage(value) ? value : null

/** The operator's list shows the busiest pages only. */
export const SITE_SIGNUP_PAGES_LISTED = 20

/** One line of the operator's "site pages" list. Numbers only: no address, no id, no event. */
export interface SiteSignupPageCount {
  readonly page: SiteSignupPage
  readonly last30: SignupOriginFigures
  readonly allTime: SignupOriginFigures
}
