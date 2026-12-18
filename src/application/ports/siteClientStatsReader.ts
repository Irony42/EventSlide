import type { ClientId, EventId } from '../../domain/shared/ids'
import type { SiteClientStats } from '../../domain/site/clientStats'
import type { SitePageRequest } from './siteOverview'

/**
 * The operator's figures for one client (spec 44, track C): **counts, never a row of content**.
 * Its answer is declared by `SITE_CLIENT_STATS_SHAPE` (no `label`) and swept with planted content
 * by `sqliteSiteClientStats.test.ts`.
 *
 * Properties every implementation has:
 * - `null` when there is no such client, distinct from a client with no event;
 * - `events` are the very events of the page `SiteOverview.clientEvents` returns for the same
 *   request (newest first, the same keyset, a cursor naming another client's event is an empty
 *   page), so the console can lay the two side by side by id;
 * - the rehearsal's photographs and what the operator took down are in no figure;
 * - read only.
 */
export interface SiteClientStatsReader {
  read(clientId: ClientId, page: SitePageRequest<EventId>): Promise<SiteClientStats | null>
}
