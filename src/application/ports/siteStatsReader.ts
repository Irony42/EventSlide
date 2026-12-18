import type { SiteStatsRaw, StatsWindow } from '../../domain/site/instanceStats'

export interface SiteStatsQuery {
  /** The period the figures are taken over. */
  readonly window: StatsWindow
  /** The window of the same length right before it, which `previous` totals are taken over; `null` for all time. */
  readonly previousWindow: StatsWindow | null
  /** How many guest photographs make an evening "finished" (`FINISHED_MIN_PHOTOS`), for `eventsHeld`. */
  readonly finishedMinPhotos: number
}

/**
 * The operator's instance statistics (spec 44, section 4), **aggregate only**: numbers and
 * instants, never a row, an id, a name, a path or an address.
 *
 * Properties every implementation has:
 * - the operator's own accounts (`users.site_role = 'operator'`) and the events they own are in
 *   no figure;
 * - a photograph of the rehearsal (`is_test`) or one the operator took down is not a received
 *   photograph (`fate.takenDown` counts the latter, and only there);
 * - a guest who only answered an invitation (`via_rsvp`) and the rehearsal's guest did not arrive;
 * - the answer fits `SITE_STATS_RAW_SHAPE`: no key more, none less, no `label`;
 * - read only, and no table is added for it.
 */
export interface SiteStatsReader {
  read(query: SiteStatsQuery): Promise<SiteStatsRaw>
}
