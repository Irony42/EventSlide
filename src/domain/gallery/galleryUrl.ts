/**
 * The address a host sends (roadmap section 4.1), and the one the album mail to the guests carries (spec 45, G7).
 * A path on `PUBLIC_URL`, so it is the address a phone can reach. The token is a capability: it is built here
 * from the plain token and must never be logged.
 */
export const galleryUrl = (publicUrl: string, token: string): string =>
  `${publicUrl}/g/${encodeURIComponent(token)}`
