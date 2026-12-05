import { ok, type Result } from '../../../domain/shared/result'
import type { DomainError } from '../../../domain/shared/errors'
import { type DiagnosticItem, evaluateDiagnostic } from '../../../domain/site/diagnostic'
import type { BoxFactsReader } from '../../ports/boxFactsReader'

/**
 * The operator's diagnostic (`GET /api/site/diagnostic`): each optional capability with a state.
 * The caller is the operator, behind `requireOperator`. **Booleans and enums only.**
 * `requestSecure` is the route's `req.secure`, after the trust-proxy setting.
 */

export interface GetDiagnosticInput {
  readonly requestSecure: boolean
}

export interface Diagnostic {
  readonly checks: readonly DiagnosticItem[]
}

export interface GetDiagnosticDeps {
  readonly facts: BoxFactsReader
}

export type GetDiagnostic = (input: GetDiagnosticInput) => Promise<Result<Diagnostic, DomainError>>

export const makeGetDiagnostic =
  ({ facts }: GetDiagnosticDeps): GetDiagnostic =>
  async ({ requestSecure }) =>
    ok({ checks: evaluateDiagnostic(facts.read(), requestSecure) })
