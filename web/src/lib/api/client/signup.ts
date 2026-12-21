import type { Transport } from '../../http'
import type { Locale } from '../../i18n/locale'
import type { SignupAnswerDto, SignupConfirmedDto, SignupPreviewDto } from '../dto'
import type { SignupOrigin } from '../../signupOrigin'
import { encode } from './shared'

/** What the signup form sends (`POST /api/signup`). */
export interface SignupInput {
  readonly email: string
  readonly clientName: string
  readonly note?: string
  /** `YYYY-MM-DD`. */
  readonly eventDate?: string
  /** The language of the page, which is the language of the mails. */
  readonly locale: Locale
  /** The honeypot: always `''` from a person, since nobody can see the box. */
  readonly website: string
  /** Which kind of page the visitor came from (`?from=`): one of three constants, sent only when valid. */
  readonly from?: SignupOrigin
  /** Which page of the showcase site the visitor came from (`?page=`): a well-formed key, sent only when valid. */
  readonly page?: string
}

/**
 * What the confirmation press may carry (spec 37): the name and the password chosen on the page that
 * proves the mailbox. Absent, the press is the button alone and the invitation goes by mail.
 */
export interface SignupConfirmInput {
  readonly displayName: string
  readonly password: string
  /** The tick of the terms, sent only on a box that asks for them. */
  readonly acceptTerms?: boolean
}

// Self-service signup (spec 31). Every route answers `404 feature.unavailable` while `SIGNUP=off`.
export const signupApi = (transport: Transport) => ({
  /** `202 {status}`: `sent` whatever the address, `busy` only when the day's cap is reached. */
  requestSignup: (input: SignupInput): Promise<SignupAnswerDto> =>
    transport.post('/api/signup', input),

  /** What the mailed link is, spending nothing: an antivirus may open it before the person does. */
  signupPreview: (token: string, signal?: AbortSignal): Promise<SignupPreviewDto> =>
    transport.get(`/api/signup/confirm/${encode(token)}`, undefined, signal),

  /**
   * Spends the link and confirms the address. Only the person pressing the button gets here. With a
   * name and a password (spec 37) the account opens in the same request and the response starts the
   * session (`next: 'signedIn'`); with none, nothing else changes.
   */
  confirmSignup: (token: string, input?: SignupConfirmInput): Promise<SignupConfirmedDto> =>
    input === undefined
      ? transport.post(`/api/signup/confirm/${encode(token)}`)
      : transport.post(`/api/signup/confirm/${encode(token)}`, input),
})
