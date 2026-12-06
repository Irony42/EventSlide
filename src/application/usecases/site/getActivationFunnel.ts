import type { DomainError } from '../../../domain/shared/errors'
import { ok, type Result } from '../../../domain/shared/result'
import { FINISHED_MIN_PHOTOS } from '../../../domain/feedback/finishedEvent'
import {
  activationSince,
  DEFAULT_ACTIVATION_PERIOD,
  type ActivationCounts,
  type ActivationPeriod,
} from '../../../domain/site/activationFunnel'
import type { ActivationFunnelReader } from '../../ports/activationFunnelReader'
import type { Clock } from '../../ports/clock'

/**
 * The operator's activation funnel over a period (`GET /api/site/activation`; roadmap §10.4).
 * The caller is the operator: the route sits behind `requireOperator`, like every read of `/api/site`.
 * Aggregate counts only; the threshold of a "finished" evening is the one spec 43 uses.
 */

export interface GetActivationFunnelInput {
  readonly period?: ActivationPeriod
}

export interface ActivationFunnel extends ActivationCounts {
  readonly period: ActivationPeriod
  /** Start of the period, `null` for all time. */
  readonly since: Date | null
  /** When the counts were taken. */
  readonly asOf: Date
  readonly finishedMinPhotos: number
}

export interface GetActivationFunnelDeps {
  readonly funnel: ActivationFunnelReader
  readonly clock: Clock
}

export type GetActivationFunnel = (
  input: GetActivationFunnelInput,
) => Promise<Result<ActivationFunnel, DomainError>>

export const makeGetActivationFunnel =
  ({ funnel, clock }: GetActivationFunnelDeps): GetActivationFunnel =>
  async ({ period = DEFAULT_ACTIVATION_PERIOD }) => {
    const asOf = clock.now()
    const since = activationSince(period, asOf)
    const counts = await funnel.read({ since, finishedMinPhotos: FINISHED_MIN_PHOTOS })
    return ok({ ...counts, period, since, asOf, finishedMinPhotos: FINISHED_MIN_PHOTOS })
  }
