import type { TermsOfUse } from '../../../domain/legal/termsOfUse'
import { DomainError } from '../../../domain/shared/errors'
import { err, ok, type Result } from '../../../domain/shared/result'
import { maskEmailAddress } from '../../../domain/signups/maskedEmail'
import {
  confirmationForm,
  type SignupConfirmationForm,
} from '../../../domain/signups/signupConfirmationForm'
import { signupEnabled, type SignupMode } from '../../../domain/signups/signupMode'
import type { Clock } from '../../ports/clock'
import type { SecretTokens } from '../../ports/secretTokens'
import type { SignupRepository } from '../../ports/signupRepository'
import type { SignupDiskGuardCheck } from './signupDiskGuardCheck'

export const SIGNUP_CONFIRMATION_NOT_FOUND = 'signup.confirmationNotFound'

export interface SignupConfirmationPreview {
  readonly state: 'usable' | 'spent' | 'expired'
  /** `l•••@gmail.com`: enough to recognise a mailbox, never the address. */
  readonly maskedEmail: string
  /**
   * What the page shows (spec 37): a form that chooses the password too (`password`: mode `open` and the disk
   * guard satisfied right now), or the button alone (`button`). Computed here, not by the page.
   */
  readonly form: SignupConfirmationForm
  /**
   * The terms the person agrees to by opening their account on this page, `null` on a box that asks for none.
   * The same for every link on the box, and read after the link was found (a dead link answers 404 and never this).
   */
  readonly terms: TermsOfUse | null
}

export interface PreviewSignupConfirmationDeps {
  readonly mode: SignupMode
  readonly signups: Pick<SignupRepository, 'peekConfirmation'>
  readonly secrets: Pick<SecretTokens, 'digestOf'>
  /** The same reading `confirmSignup` decides on, so the page promises what the press can do. */
  readonly diskGuard: SignupDiskGuardCheck
  /** `LEGAL_TERMS_URL` with `LEGAL_TERMS_VERSION`, or absent when the box asks for none. */
  readonly terms?: TermsOfUse | null
  readonly clock: Clock
}

export type PreviewSignupConfirmation = (input: {
  readonly token: string
}) => Promise<Result<SignupConfirmationPreview, DomainError>>

/**
 * What a confirmation link is, **spending nothing** (spec 31 section 3, step 3): a mail scanner opens links
 * before the person does, so opening one acts on nothing. `404 feature.unavailable` while `SIGNUP=off`,
 * `404 signup.confirmationNotFound` for a token no confirmation ever had.
 *
 * Spec 37: it also says which form the page shows. The disk is read only for a link that can still be pressed
 * in mode `open`; a link that is spent or expired shows the button form, which nobody can use.
 */
export const makePreviewSignupConfirmation =
  ({
    mode,
    signups,
    secrets,
    diskGuard,
    terms,
    clock,
  }: PreviewSignupConfirmationDeps): PreviewSignupConfirmation =>
  async ({ token }) => {
    if (!signupEnabled(mode)) return err(DomainError.notFound('feature.unavailable'))
    const now = clock.now()
    const peek = await signups.peekConfirmation(secrets.digestOf(token), now)
    if (peek === null) return err(DomainError.notFound(SIGNUP_CONFIRMATION_NOT_FOUND))
    const diskGuardPassed = mode === 'open' && peek.state === 'usable' && (await diskGuard(now))
    return ok({
      state: peek.state,
      maskedEmail: maskEmailAddress(peek.email),
      form: confirmationForm({ mode: mode === 'open' ? 'open' : 'review', diskGuardPassed }),
      terms: terms ?? null,
    })
  }
