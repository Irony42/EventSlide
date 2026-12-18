import type { HttpSummary } from '../../domain/site/httpWindow'

/**
 * The HTTP layer's own tally (spec 44, section 3.2): 5xx answers and response times over the last day,
 * kept in memory by a middleware. Upload bodies and event streams are not recorded: they last as long
 * as a phone's connection does and would bury the median.
 *
 * `record` is called once per finished request; `summary` is a plain read.
 */
export interface HttpMetrics {
  record(status: number, durationMs: number): void
  summary(): HttpSummary
}
