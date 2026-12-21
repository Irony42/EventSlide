/**
 * Which page of the showcase site a signup link sat on (`/signup?lang=fr&page=guides-mur-photo-mariage`): the web's
 * copy of the shape rule in `src/domain/signups/siteSignupPage.ts` (the web does not import the domain;
 * `siteSignupPage.test.ts` reads the server's pattern and limit and fails when the two differ). Lowercase words
 * joined by dashes, at most 80 characters. Not a closed list, because the site's pages come and go; it comes from a
 * public marketing page, never from an event, a slug, a token or a guest.
 */
export const SITE_SIGNUP_PAGE_MAX_LENGTH = 80

const SITE_SIGNUP_PAGE_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The key a `?page=` value names, or `null` for anything else (the signup then counts for no page). */
export const parseSiteSignupPage = (value: string | null): string | null =>
  value !== null &&
  value.length <= SITE_SIGNUP_PAGE_MAX_LENGTH &&
  SITE_SIGNUP_PAGE_PATTERN.test(value)
    ? value
    : null
