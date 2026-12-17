/**
 * Where a signup link came from (the "Create your wall" line): a **closed** list of three constants, the web's
 * copy of `src/domain/signups/signupOrigin.ts` (the web does not import the domain; `signupOrigin.test.ts` reads
 * the server's list and fails when the two differ). Nothing derived from an event, a slug, a token or a guest
 * ever becomes one.
 */
export const SIGNUP_ORIGINS = ['gallery', 'invitation', 'feed'] as const

export type SignupOrigin = (typeof SIGNUP_ORIGINS)[number]

/** The origin a `?from=` value names, or `null` for anything else (a stale or tampered link signs up as "direct"). */
export const parseSignupOrigin = (value: string | null): SignupOrigin | null =>
  SIGNUP_ORIGINS.find((origin) => origin === value) ?? null

/** The address the line links to: built from a constant, never from the page's data. */
export const signupLinkFor = (origin: SignupOrigin): string => `/signup?from=${origin}`
