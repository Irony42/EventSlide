import type { DailyDiskReading } from '../../domain/site/diskProjection'

/**
 * One reading of the media disk a day (`site_metrics_daily`, migration 051), the only history of the
 * server monitor that survives a restart. It feeds the 30-day trend and the "full in N days"
 * projection.
 */
export interface SiteMetricsDaily {
  /** Writes the day's reading; a second call for the same day replaces it. `day` is `YYYY-MM-DD`, UTC. */
  record(reading: DailyDiskReading, recordedAt: Date): Promise<void>
  /** The most recent `days` readings, oldest first. */
  recent(days: number): Promise<readonly DailyDiskReading[]>
  /** Removes the readings of days strictly before `day`; the number removed. */
  purgeBefore(day: string): Promise<number>
}
