import { budgetDayOf } from '../../../domain/notices/mailPreferences'
import type { HistoryBuffer } from '../../../domain/site/serverHistory'
import type { Clock } from '../../ports/clock'
import type { ServerProbe } from '../../ports/serverProbe'
import type { SiteMetricsDaily } from '../../ports/siteMetricsDaily'

/**
 * One minute of the box's pulse (spec 44, sections 3.5 and 3.6): the sample the timer of the composition
 * root takes. It pushes the application's memory, the 1-minute load and the event loop's 99th percentile
 * into the 24-hour ring, and, **at the first sample of each UTC day**, writes the day's reading of the
 * media disk (used and free) into `site_metrics_daily` and forgets the readings older than 400 days.
 *
 * A box that restarts mid-day writes the day again: the reading replaces the earlier one, so a day is
 * never in the table twice. A media disk that could not be read leaves the day unwritten (it is tried
 * again at the next sample) rather than recording a zero the projection would take for a trend.
 */

/** Daily readings are kept this long; the page shows the last 30. */
export const DAILY_RETENTION_DAYS = 400

export interface RecordServerSampleDeps {
  readonly probe: ServerProbe
  readonly history: HistoryBuffer
  readonly daily: SiteMetricsDaily
  readonly clock: Clock
}

export type RecordServerSample = () => Promise<void>

export const makeRecordServerSample = ({
  probe,
  history,
  daily,
  clock,
}: RecordServerSampleDeps): RecordServerSample => {
  let recordedDay: string | null = null

  return async () => {
    const reading = await probe.read()
    const now = clock.now()
    history.push({
      at: now.getTime(),
      memoryBytes: reading.memory.appBytes,
      load1x100: reading.cpu.load1x100,
      loopP99Ms: reading.loop.p99Ms,
    })

    const day = budgetDayOf(now)
    if (day === recordedDay || reading.media === null) return
    await daily.record(
      {
        day,
        usedBytes: Math.max(0, reading.media.totalBytes - reading.media.freeBytes),
        freeBytes: reading.media.freeBytes,
      },
      now,
    )
    await daily.purgeBefore(
      budgetDayOf(new Date(now.getTime() - DAILY_RETENTION_DAYS * 86_400_000)),
    )
    recordedDay = day
  }
}
