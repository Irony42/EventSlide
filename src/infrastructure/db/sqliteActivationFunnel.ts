import type {
  ActivationFunnelReader,
  ActivationQuery,
} from '../../application/ports/activationFunnelReader'
import type { ActivationCounts } from '../../domain/site/activationFunnel'
import type { Db } from './connection'
import { toIsoText } from './rowMapping'

/**
 * `ActivationFunnelReader` over SQLite (docs/ROADMAP.md §10.4): two aggregate statements over
 * tables the product already writes. **No column and no table is added for it**, and neither
 * statement selects anything but a count, so no id, name or address can leave this file.
 *
 * Semantics, step by step (`created_at` is ISO text, so `>=` against an ISO bound is a date test):
 *
 * Accounts, cohort = `users.created_at >= since`:
 * - **created**: accounts that own a client (`client_members.role = 'owner'`: the people a signup
 *   or an operator's invitation made, not the teammates they invited later) and are not the
 *   operator (`site_role <> 'operator'`);
 * - **withEvent**: of those, accounts with at least one row in `events` where `owner_id` is theirs.
 *
 * Events, cohort = `events.created_at >= since`, owner not an operator:
 * - **created**: every such event, whatever its status;
 * - **withGuestPhoto**: at least one photograph or clip in `photos` written by a guest
 *   (`author_guest_id IS NOT NULL`), not the rehearsal's (`is_test = 0`) and not taken down;
 * - **finished**: at least `finishedMinPhotos` of them (same predicate);
 * - **shared**: finished and with a `share_links` row (revoked or expired included: it was shared)
 *   or an `event_exports` row that was sealed (`sealed_at IS NOT NULL`).
 */

const ACCOUNTS_SQL = `
SELECT COUNT(*) AS created,
       COALESCE(SUM(EXISTS (SELECT 1 FROM events e WHERE e.owner_id = u.id)), 0) AS with_event
  FROM users u
 WHERE u.site_role <> 'operator'
   AND EXISTS (SELECT 1 FROM client_members m WHERE m.user_id = u.id AND m.role = 'owner')
   AND (:since IS NULL OR u.created_at >= :since)`

const EVENTS_SQL = `
WITH per_event AS (
  SELECT (SELECT COUNT(*) FROM photos p
           WHERE p.event_id = e.id AND p.author_guest_id IS NOT NULL
             AND p.is_test = 0 AND p.taken_down_at IS NULL) AS photos,
         (EXISTS (SELECT 1 FROM share_links s WHERE s.event_id = e.id)
          OR EXISTS (SELECT 1 FROM event_exports x
                      WHERE x.event_id = e.id AND x.sealed_at IS NOT NULL)) AS shared
    FROM events e
    JOIN users o ON o.id = e.owner_id
   WHERE o.site_role <> 'operator'
     AND (:since IS NULL OR e.created_at >= :since)
)
SELECT COUNT(*) AS created,
       COALESCE(SUM(photos >= 1), 0) AS with_guest_photo,
       COALESCE(SUM(photos >= :finishedMinPhotos), 0) AS finished,
       COALESCE(SUM(photos >= :finishedMinPhotos AND shared), 0) AS shared
  FROM per_event`

interface AccountRow {
  readonly created: number
  readonly with_event: number
}

interface EventRow {
  readonly created: number
  readonly with_guest_photo: number
  readonly finished: number
  readonly shared: number
}

export class SqliteActivationFunnel implements ActivationFunnelReader {
  constructor(private readonly db: Db) {}

  async read({ since, finishedMinPhotos }: ActivationQuery): Promise<ActivationCounts> {
    if (!Number.isSafeInteger(finishedMinPhotos) || finishedMinPhotos < 1) {
      throw new RangeError(`finishedMinPhotos must be a positive integer, got ${finishedMinPhotos}`)
    }
    const bound = since === null ? null : toIsoText(since)
    const accounts = this.db
      .prepare<{ since: string | null }, AccountRow>(ACCOUNTS_SQL)
      .get({ since: bound })
    const events = this.db
      .prepare<{ since: string | null; finishedMinPhotos: number }, EventRow>(EVENTS_SQL)
      .get({ since: bound, finishedMinPhotos })
    if (accounts === undefined || events === undefined) throw new Error('an aggregate has no row')
    return {
      accounts: { created: accounts.created, withEvent: accounts.with_event },
      events: {
        created: events.created,
        withGuestPhoto: events.with_guest_photo,
        finished: events.finished,
        shared: events.shared,
      },
    }
  }
}
