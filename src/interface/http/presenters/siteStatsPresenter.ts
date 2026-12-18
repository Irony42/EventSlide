import type { Change, SizeBucket, SiteStats } from '../../../domain/site/instanceStats'
import type { SiteStatsDto, StatsChangeDto, StatsSizeBucketDto, Wire } from './dto'

const wire = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(wire)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, wire(item)]))
  }
  return value
}

/** The statistics as the wire carries them: the same figures, every instant an ISO string. */
export const toSiteStatsDto = (stats: SiteStats): SiteStatsDto => wire(stats) as Wire<SiteStats>

/**
 * The nested shapes of the answer are written out in `dto.ts` (the web pairs them in `dtoContract.test.ts`):
 * each must accept what the domain produces, or the constant below stops compiling (a branch that is
 * `never` cannot hold `true`). `toSiteStatsDto`'s return already covers them as parts of the whole; this names
 * the two shapes the answer repeats.
 */
type NestedShapesAcceptTheDomain = readonly [
  Wire<Change> extends StatsChangeDto ? true : never,
  Wire<SizeBucket<string>> extends StatsSizeBucketDto ? true : never,
]
export const nestedShapesAcceptTheDomain: NestedShapesAcceptTheDomain = [true, true]
