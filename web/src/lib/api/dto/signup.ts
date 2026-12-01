// Self-service signup, as a visitor sees it (spec 31, §5 of the spec).

/**
 * `POST /api/signup`'s answer (`202`). `sent` is the same word for a new address, a known one,
 * one with a request waiting and one over its caps: the form is never an oracle. `busy` is the
 * one exception, and says nothing about an address: the whole box has reached its confirmations
 * for the day.
 */
export interface SignupAnswerDto {
  readonly status: 'sent' | 'busy'
}

/**
 * What a confirmation link is, read without spending it (`GET /api/signup/confirm/:token`).
 * `maskedEmail` is the address with most of its local part hidden (`l•••@gmail.com`).
 */
export interface SignupPreviewDto {
  readonly state: 'usable' | 'spent' | 'expired'
  readonly maskedEmail: string
  /**
   * What the page shows (spec 37): `password` asks for a name and a password and opens the account on the press;
   * `button` is the button alone (mode `review`, or `open` held by the disk guard: the page does not say which).
   */
  readonly form: 'password' | 'button'
  /** The terms agreed to by opening the account here, or `null` on a box that asks for none. */
  readonly terms: { readonly url: string; readonly version: string } | null
}

/**
 * What pressing "Confirm" came to (`POST /api/signup/confirm/:token`). Never a link, an address or a token.
 *
 * - `signedIn` (spec 37): mode `open` with a name and a password in the body; the account is open and the
 *   response carries the session, so the page goes straight to the console.
 * - `signIn`: the account is open and the link is spent, but the session could not be started; the person
 *   signs in with the password they just chose.
 * - `mail`: the account is open and the invitation is on its way (mode `open`, no body or the address
 *   already has an account).
 * - `review`: the request waits for the operator's decision (mode `review`).
 * - `held`: mode `open`, but the request waits for the operator (the disk guard held it back, or opening
 *   the account failed, or the invitation mail could not leave). The operator decides: it does not
 *   open by itself.
 */
export interface SignupConfirmedDto {
  readonly next: 'review' | 'mail' | 'held' | 'signedIn' | 'signIn'
}
