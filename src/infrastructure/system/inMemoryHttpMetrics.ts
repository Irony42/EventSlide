import type { Clock } from '../../application/ports/clock'
import type { HttpMetrics } from '../../application/ports/httpMetrics'
import { createHttpWindow } from '../../domain/site/httpWindow'

/** The HTTP tally of the server monitor, kept in memory (the window is `domain/site/httpWindow.ts`). */
export const createInMemoryHttpMetrics = (clock: Clock): HttpMetrics => {
  const window = createHttpWindow()
  return {
    record: (status, durationMs) => window.record(status, durationMs, clock.now().getTime()),
    summary: () => window.summary(clock.now().getTime()),
  }
}
