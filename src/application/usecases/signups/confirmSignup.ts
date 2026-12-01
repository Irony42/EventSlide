import { AuditEntry } from '../../../domain/audit/auditEntry'
import type { TermsOfUse } from '../../../domain/legal/termsOfUse'
import { DomainError } from '../../../domain/shared/errors'
import { err, ok, type Result } from '../../../domain/shared/result'
import { AccountName } from '../../../domain/users/accountName'
import { Password, passwordContextFor } from '../../../domain/users/password'
import { signupEnabled, type SignupMode } from '../../../domain/signups/signupMode'
import {
  confirmationOutcome,
  signupConfirmationNext,
  type ConfirmationOutcome,
  type SignupConfirmationNext,
} from '../../../domain/signups/signupRequest'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { Logger } from '../../ports/logger'
import type { SecretTokens } from '../../ports/secretTokens'
import type { SignupRepository } from '../../ports/signupRepository'
import type { UserRepository } from '../../ports/userRepository'
import type { AcceptInvitation } from '../auth/acceptInvitation'
import type { IssueInvitation } from '../auth/issueInvitation'
import type { ProvisionClientOwner } from '../clients/provisionClientOwner'
import type { NotifySignupOperator } from './notifySignupOperator'
import { SIGNUP_CONFIRMATION_NOT_FOUND } from './previewSignupConfirmation'
import type { SignupDiskGuardCheck } from './signupDiskGuardCheck'

export interface ConfirmSignupDeps {
  readonly mode: SignupMode
  readonly signups: Pick<SignupRepository, 'peekConfirmation' | 'confirm' | 'release' | 'finalize'>
  readonly secrets: Pick<SecretTokens, 'digestOf'>
  readonly provisionClientOwner: ProvisionClientOwner
  /** Spec 37: the account is born by accepting the invitation the confirmation just made, and by nothing else. */
  readonly acceptInvitation: AcceptInvitation
  /** Spec 37: the catch-up of an acceptance that failed, an invitation by mail like the one `confirmSignup` always sent before. */
  readonly issueInvitation: IssueInvitation
  /** Spec 37: only to know whether the address already has an account. */
  readonly users: Pick<UserRepository, 'findByEmail'>
  /** The disk guard (`makeSignupDiskGuardCheck`): the same reading the preview of the link shows. */
  readonly diskGuard: SignupDiskGuardCheck
  /** `LEGAL_TERMS_URL` with `LEGAL_TERMS_VERSION`, or absent when the box asks for none (G2-20). */
  readonly terms?: TermsOfUse | null
  /** Only the writing half of the log: `signup.opened`. */
  readonly audit: AuditRecorder
  readonly notify: NotifySignupOperator
  readonly clock: Clock
  readonly logger: Logger
}

export interface SignupConfirmed {
  readonly next: SignupConfirmationNext
  /**
   * Present **only** with `next: 'signedIn'`: the account the person has just opened, for the HTTP layer to start
   * the session of. **Not for a response body.**
   */
  readonly signedInAs?: { readonly userId: string; readonly email: string }
  /**
   * Resolves when the operator's notice (if any) has been tried. **Never rejects**; the HTTP layer does not
   * wait for it, so a slow relay cannot slow the answer. A test awaits it.
   */
  readonly completion: Promise<void>
}

export interface ConfirmSignupInput {
  readonly token: string
  /**
   * What the person typed on the confirmation page (spec 37). Read **only** in mode `open`; in mode `review` it is
   * ignored and never judged or hashed. Absent: the invitation goes by mail, as before.
   */
  readonly credentials?: { readonly displayName: string; readonly password: string }
  /** The tick of the terms, owed only on a box that asks for terms. */
  readonly termsAccepted?: boolean
}

export type ConfirmSignup = (
  input: ConfirmSignupInput,
) => Promise<Result<SignupConfirmed, DomainError>>

/**
 * Pressing the button of the confirmation page (spec 31 and spec 37, ADR 0018 and 0021). The token is spent and the
 * request moves **in one transaction** (`SignupRepository.confirm`), so a spent link never leaves a request
 * unconfirmed and a request is never confirmed twice.
 *
 * - Mode `review`: the request waits (`pending`) and the operator is told. Answer `review`. Whatever the body held
 *   is ignored: no password is judged, hashed or kept.
 * - Mode `open`: first the **disk guard** (`signupDiskAllowsOpening`; see `makeSignupDiskGuardCheck`). If it passes, the
 *   confirmation is the claim (`approving`), then `provisionClientOwner({ createdBy: null })` and `finalize`.
 *   If provisioning fails, the claim is released and the request waits like a held one. If `finalize` fails or says
 *   no after the account exists, or the invitation mail did not leave, the answer is `held` too, the client id is
 *   logged (never the address) and the operator is told (`waiting`): they re-issue the invitation from the client page.
 *
 * ## One mail: the password is chosen on the page (spec 37)
 *
 * In mode `open`, with a name and a password in the body, **the invitation is made and accepted in this request**:
 * `provisionClientOwner({ proof: 'signup' })` writes it with no mail and hands back its token, which this use case
 * gives to `acceptInvitation` at once, so the account is born the way every account is born. Answer `signedIn`.
 *
 * The order is what keeps it safe:
 *
 * 1. The link must be usable (`peekConfirmation`), else `404 signup.confirmationNotFound`.
 * 2. **The name, the password and the terms are judged before the link is spent** (400, the same form still works). The
 *    judgement is the invitation's own (`AccountName`, `Password.create` with `passwordContextFor`), and it does not
 *    depend on whether the address has an account, so the answer is the same for every address.
 * 3. An address that **already has an account** is treated as if no password had come: the client is opened and
 *    the invitation goes **by mail**, which asks the person to sign in (ADR 0018). The password is dropped without
 *    ever being hashed.
 * 4. The disk guard, **before any hashing**: a held request keeps no password (answer `held`).
 * 5. The link is spent and the claim taken in one transaction (`confirm`); only then is anything written.
 * 6. If the acceptance fails after the account's client exists (a storage failure, an address taken in the
 *    meantime), a new invitation goes **by mail** (it revokes the one that was never mailed) and the operator is told
 *    (`waiting`): answer `mail`.
 *
 * The invitation's token never leaves this function: not in the answer, not in a log, not in a mail. Nothing here is
 * logged but the client's id. The operator notices run in `completion`, never on the response path.
 *
 * A link that is unknown, spent, revoked or expired is `404 signup.confirmationNotFound`.
 */
export const makeConfirmSignup = ({
  mode,
  signups,
  secrets,
  provisionClientOwner,
  acceptInvitation,
  issueInvitation,
  users,
  diskGuard,
  terms,
  audit,
  notify,
  clock,
  logger,
}: ConfirmSignupDeps): ConfirmSignup => {
  const describe = (error: unknown): string =>
    error instanceof Error ? error.message : String(error)

  return async ({ token, credentials, termsAccepted }) => {
    if (!signupEnabled(mode)) return err(DomainError.notFound('feature.unavailable'))
    const effective = mode === 'open' ? 'open' : 'review'
    const openMode = effective === 'open'
    const digest = secrets.digestOf(token)
    const now = clock.now()

    /** The notices this call owes; they run behind `completion`, whatever happens. */
    const notices: Promise<void>[] = []
    const tell = (kind: 'opened' | 'waiting'): void => {
      notices.push(notify(kind))
    }
    const answer = (
      next: SignupConfirmationNext,
      signedInAs?: { readonly userId: string; readonly email: string },
    ) =>
      ok({
        next,
        ...(signedInAs === undefined ? {} : { signedInAs }),
        completion: Promise.all(notices).then(() => undefined),
      })

    const peek = await signups.peekConfirmation(digest, now)
    if (peek === null || peek.state !== 'usable') {
      return err(DomainError.notFound(SIGNUP_CONFIRMATION_NOT_FOUND))
    }

    // Judged before the link is spent, and before the address is looked at: a refusal is the same for every address.
    // Only in mode open: in review a body is ignored, whatever it holds.
    if (openMode && credentials !== undefined) {
      const name = AccountName.create(credentials.displayName)
      if (!name.ok) return name
      const password = Password.create(
        credentials.password,
        passwordContextFor(peek.email, name.value.value),
      )
      if (!password.ok) return password
      if (terms !== null && terms !== undefined && termsAccepted !== true) {
        return err(DomainError.invalid('terms.notAccepted'))
      }
    }

    // An address that has an account takes the invitation by mail: the password is dropped, never hashed.
    const chosen =
      openMode && credentials !== undefined && (await users.findByEmail(peek.email)) === null
        ? credentials
        : undefined

    const outcome: ConfirmationOutcome = openMode
      ? confirmationOutcome('open', await diskGuard(now))
      : 'pending'
    // A password is kept only if the box is about to open the account with it: a held request keeps none.
    const withPassword = outcome === 'approving' ? chosen : undefined

    const confirmed = await signups.confirm({ tokenDigest: digest, now, outcome })
    if (confirmed.kind === 'invalid')
      return err(DomainError.notFound(SIGNUP_CONFIRMATION_NOT_FOUND))

    const request = confirmed.request
    if (request.status === 'pending') {
      tell('waiting')
      return answer(signupConfirmationNext(effective, 'pending'))
    }

    // The claim is ours (`approving`, stamped `now`): open the account, or give the claim back.
    const giveBack = async (): Promise<void> => {
      try {
        await signups.release(request.id, now)
      } catch (error) {
        logger.error('a signup claim could not be given back', { error: describe(error) })
      }
      tell('waiting')
    }

    let provisioned: Awaited<ReturnType<ProvisionClientOwner>>
    try {
      provisioned = await provisionClientOwner({
        clientName: request.clientName.value,
        ownerEmail: request.email.value,
        locale: request.locale,
        createdBy: null,
        ...(withPassword === undefined ? {} : { proof: 'signup' as const }),
      })
    } catch (error) {
      logger.error('a signup could not be opened', { error: describe(error) })
      await giveBack()
      return answer(signupConfirmationNext('open', 'pending'))
    }
    if (!provisioned.ok) {
      logger.warn('a signup could not be opened', { code: provisioned.error.code })
      await giveBack()
      return answer(signupConfirmationNext('open', 'pending'))
    }

    const { clientId, invitation } = provisioned.value
    let finalized = false
    try {
      finalized = await signups.finalize(request.id, {
        decidedBy: null,
        clientId,
        invitationTokenId: invitation.invitationId,
        now: clock.now(),
        claimedAt: now,
      })
    } catch (error) {
      logger.error('a signup account was opened but its request could not be finalized', {
        clientId,
        error: describe(error),
      })
    }
    if (!finalized) {
      // The account exists and the request is not marked: the claim is left to the sweep (one hour), and the
      // operator is told, because the client is real and the visitor has been told "held".
      logger.error('a signup account was opened but its request was not finalized', { clientId })
      tell('waiting')
      return answer(signupConfirmationNext('open', 'pending'))
    }

    /** `signup.opened`: a line that fails to be written never undoes an account that is open. */
    const recordOpened = async (withPasswordRoute: boolean): Promise<void> => {
      try {
        const line = AuditEntry.create({
          at: clock.now(),
          actor: { kind: 'system', label: 'signup-confirmation' },
          action: 'signup.opened',
          subject: { type: 'access_request', id: request.id },
          clientId: null,
          details: { withPassword: withPasswordRoute },
        })
        if (!line.ok) throw new Error(line.error.code)
        await audit.record(line.value)
      } catch (error) {
        logger.error('a signup was opened but its audit line was not written', {
          clientId,
          error: describe(error),
        })
      }
    }

    if (withPassword !== undefined) {
      let accepted: Awaited<ReturnType<AcceptInvitation>> | null = null
      // Only an invitation that came back `proven` carries a token; anything else is a composition that did not
      // honour the proof, and is caught up by mail below like a failed acceptance.
      if (invitation.delivery === 'proven') {
        try {
          accepted = await acceptInvitation({
            token: invitation.token,
            credentials: withPassword,
            ...(termsAccepted === undefined ? {} : { termsAccepted }),
          })
        } catch (error) {
          logger.error('a signup account could not be accepted', {
            clientId,
            error: describe(error),
          })
        }
      }
      if (accepted?.ok === true) {
        await recordOpened(true)
        tell('opened')
        return answer(signupConfirmationNext('open', 'approved', { signedIn: true }), {
          userId: accepted.value.userId,
          email: accepted.value.email,
        })
      }
      if (accepted !== null && !accepted.ok) {
        logger.warn('a signup account could not be accepted', {
          clientId,
          code: accepted.error.code,
        })
      }

      // The client is open and the person has no account: the invitation goes by mail after all. Issuing it
      // revokes the one that was never mailed, and the operator is told, because something failed.
      tell('waiting')
      try {
        const caughtUp = await issueInvitation({
          email: request.email.value,
          locale: request.locale,
          place: {
            kind: 'client',
            clientId,
            role: 'owner',
            name: request.clientName.value,
          },
          createdBy: null,
        })
        if (caughtUp.ok && caughtUp.value.delivery === 'mail') {
          await recordOpened(false)
          return answer(signupConfirmationNext('open', 'approved'))
        }
        logger.warn('a signup was opened but its invitation mail did not leave', { clientId })
      } catch (error) {
        logger.error('a signup was opened but its invitation could not be written', {
          clientId,
          error: describe(error),
        })
      }
      return answer(signupConfirmationNext('open', 'pending'))
    }

    // The invitation was not mailed (the relay refused it): the account exists and the visitor has no link.
    // The operator re-issues the invitation from the client page. Never a link in the answer.
    if (invitation.delivery !== 'mail') {
      logger.warn('a signup was opened but its invitation mail did not leave', { clientId })
      tell('waiting')
      return answer(signupConfirmationNext('open', 'pending'))
    }

    await recordOpened(false)
    tell('opened')
    return answer(signupConfirmationNext('open', 'approved'))
  }
}
