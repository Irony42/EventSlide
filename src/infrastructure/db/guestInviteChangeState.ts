import {
  parseTrackedDetails,
  type ChangeTracking,
  type TrackedDetails,
} from '../../domain/guestMail/trackedDetails'
import type { ChangeState } from '../../application/ports/guestInviteRepository'
import type { EventId } from '../../domain/shared/ids'
import type { Db } from './connection'
import { fromNullableIsoText, toIsoText } from './rowMapping'

/**
 * The change tracking of an invitation (spec 45, G4), shared by the two writers that leave a trace: a save of
 * the text (`SqliteGuestInviteRepository`) and a save of the date (`SqliteEventRepository.saveDate`, spec 54).
 */

/** The baseline column back as details: damaged JSON is "no baseline yet", never an error and never a false change. */
const parseMailedDetails = (raw: string | null): TrackedDetails | null => {
  if (raw === null) return null
  try {
    return parseTrackedDetails(JSON.parse(raw))
  } catch {
    return null
  }
}

/** The tracking of the event's invitation, or `null` when it has none. */
export const readChangeState = (db: Db, eventId: EventId): ChangeState | null => {
  const row = db
    .prepare<
      [string],
      {
        readonly mailed_details: string | null
        readonly details_changed_at: string | null
        readonly change_mails_sent: number
        readonly last_change_mail_at: string | null
        readonly change_round_at: string | null
      }
    >(
      `SELECT mailed_details, details_changed_at, change_mails_sent, last_change_mail_at, change_round_at
         FROM guest_invites WHERE event_id = ?`,
    )
    .get(eventId)
  if (row === undefined) return null
  return {
    mailedDetails: parseMailedDetails(row.mailed_details),
    detailsChangedAt: fromNullableIsoText(row.details_changed_at),
    changeMailsSent: row.change_mails_sent,
    lastChangeMailAt: fromNullableIsoText(row.last_change_mail_at),
    changeRoundAt: fromNullableIsoText(row.change_round_at),
  }
}

/**
 * Judges the trace from the state as it is now and writes it. **Called inside the caller's write
 * transaction**, so a sweep cannot settle a round between the two. No invitation row is a no-op.
 */
export const writeChangeTracking = (
  db: Db,
  eventId: EventId,
  track: (state: ChangeState) => ChangeTracking,
): void => {
  const state = readChangeState(db, eventId)
  if (state === null) return
  const tracking = track(state)
  db.prepare<[string, string | null, number, string]>(
    `UPDATE guest_invites
        SET mailed_details = ?, details_changed_at = ?,
            unsent_guest_mails = CASE WHEN ? = 1 THEN 0 ELSE unsent_guest_mails END
      WHERE event_id = ?`,
  ).run(
    JSON.stringify(tracking.mailed),
    tracking.changedAt === null ? null : toIsoText(tracking.changedAt),
    tracking.resetUnsent === true ? 1 : 0,
    eventId,
  )
}
