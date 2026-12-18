import type { SiteStats } from '../../../domain/site/instanceStats'
import type { SiteStatsDto } from './dto'

const wire = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(wire)
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, wire(item)]))
  }
  return value
}

/** The statistics as the wire carries them: the same figures, every instant an ISO string. */
export const toSiteStatsDto = (stats: SiteStats): SiteStatsDto => wire(stats) as SiteStatsDto
