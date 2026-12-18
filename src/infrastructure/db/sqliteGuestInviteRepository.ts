import { GuestInvite } from '../../domain/guestInvites/guestInvite'
import {
  restoreContent,
  type GuestInviteContent,
} from '../../domain/guestInvites/guestInviteContent'
import {
  parseTrackedDetails,
  type ChangeTracking,
  type TrackedDetails,
} from '../../domain/guestMail/trackedDetails'
import { GuestInviteToken } from '../../domain/guestInvites/guestInviteToken'
import { restoreRsvpForm } from '../../domain/guestRsvps/rsvpForm'
import type { RsvpSettings } from '../../domain/guestRsvps/rsvpSettings'
import { asEventId, type EventId } from '../../domain/shared/ids'
import type {
  ChangeState,
  GuestInviteRepository,
  GuestMailSettings,
} from '../../application/ports/guestInviteRepository'
import type { Db } from './connection'
import { fromIsoText, fromNullableIsoText, toIsoText, toSqliteBoolean } from './rowMapping'

/**
 * `guest_invites` (spec 29): one row per event, found by event (the primary key) or by token
 * (the unique index). A lookup by token returns the row and **nothing of the event**.
 *
 * The content is read back through `restoreContent`, which never fails: a rule tightened later
 * must not make a printed invitation's page vanish. A stored token that no longer parses is a
 * corrupt row and throws.
 */

const COLUMNS = `event_id, token, enabled, title, starts_at, ends_at, time_zone, venue_name,
                 address, message, language, practical_info, address_after_reply, updated_at`

/** What a read selects: `cancelled_at` is the host's act (spec 45), written by `cancel`/`restore` only, so an INSERT never lists it. */
const READ_COLUMNS = `${COLUMNS}, cancelled_at`

interface GuestInviteRow {
  readonly cancelled_at: string | null
  readonly event_id: string
  readonly token: string
  readonly enabled: number
  readonly title: string | null
  readonly starts_at: string | null
  readonly ends_at: string | null
  readonly time_zone: string | null
  readonly venue_name: string | null
  readonly address: string | null
  readonly message: string | null
  readonly language: string
  readonly practical_info: string | null
  readonly address_after_reply: number
  readonly updated_at: string
}

const toGuestInvite = (row: GuestInviteRow): GuestInvite => {
  const token = GuestInviteToken.create(row.token)
  if (!token.ok) throw new Error(`guest_invites row ${row.event_id} has a corrupt token`)
  return GuestInvite.restore({
    eventId: asEventId(row.event_id),
    token: token.value,
    enabled: row.enabled === 1,
    // The CHECK on the column keeps the language valid; the fallback keeps the read total anyway.
    content: restoreContent(
      {
        title: row.title,
        startsAt: row.starts_at,
        endsAt: row.ends_at,
        timeZone: row.time_zone,
        venueName: row.venue_name,
        address: row.address,
        message: row.message,
        language: row.language,
        // The column carries `CHECK (json_valid(practical_info))`; the restore is lenient on its shape.
        practicalInfo:
          row.practical_info === null ? null : (JSON.parse(row.practical_info) as unknown),
        addressAfterReply: row.address_after_reply,
      },
      'fr',
    ),
    updatedAt: fromIsoText(row.updated_at),
    cancelledAt: row.cancelled_at === null ? null : fromIsoText(row.cancelled_at),
  })
}

const contentParams = (content: GuestInviteContent) => ({
  title: content.title,
  starts_at: content.startsAt === null ? null : toIsoText(content.startsAt),
  ends_at: content.endsAt === null ? null : toIsoText(content.endsAt),
  time_zone: content.timeZone,
  venue_name: content.venueName,
  address: content.address,
  message: content.message,
  language: content.language,
  practical_info: content.practicalInfo.length === 0 ? null : JSON.stringify(content.practicalInfo),
  address_after_reply: toSqliteBoolean(content.addressAfterReply),
})

/** The baseline column back as details: damaged JSON is "no baseline yet", never an error and never a false change. */
const parseMailedDetails = (raw: string | null): TrackedDetails | null => {
  if (raw === null) return null
  try {
    return parseTrackedDetails(JSON.parse(raw))
  } catch {
    return null
  }
}

export class SqliteGuestInviteRepository implements GuestInviteRepository {
  constructor(private readonly db: Db) {}

  async findByEvent(eventId: EventId): Promise<GuestInvite | null> {
    const row = this.db
      .prepare<[string], GuestInviteRow>(
        `SELECT ${READ_COLUMNS} FROM guest_invites WHERE event_id = ?`,
      )
      .get(eventId)
    return row === undefined ? null : toGuestInvite(row)
  }

  async findByToken(token: GuestInviteToken): Promise<GuestInvite | null> {
    const row = this.db
      .prepare<[string], GuestInviteRow>(
        `SELECT ${READ_COLUMNS} FROM guest_invites WHERE token = ?`,
      )
      .get(token.value)
    return row === undefined ? null : toGuestInvite(row)
  }

  async create(invite: GuestInvite): Promise<void> {
    const { eventId, token, enabled, content, updatedAt } = invite.toProps()
    this.db
      .prepare(
        `INSERT INTO guest_invites (${COLUMNS})
              VALUES (@event_id, @token, @enabled, @title, @starts_at, @ends_at, @time_zone,
                      @venue_name, @address, @message, @language, @practical_info,
                      @address_after_reply, @updated_at)`,
      )
      .run({
        event_id: eventId,
        token: token.value,
        enabled: toSqliteBoolean(enabled),
        ...contentParams(content),
        updated_at: toIsoText(updatedAt),
      })
  }

  /** Content and `updated_at` only: the statement does not name `token` or `enabled`. */
  async saveContent(
    invite: GuestInvite,
    track?: (state: ChangeState) => ChangeTracking,
  ): Promise<void> {
    const { eventId, content, updatedAt } = invite.toProps()
    this.db
      .transaction(() => {
        const result = this.db
          .prepare(
            `UPDATE guest_invites
                SET title = @title, starts_at = @starts_at, ends_at = @ends_at, time_zone = @time_zone,
                    venue_name = @venue_name, address = @address, message = @message,
                    language = @language, practical_info = @practical_info,
                    address_after_reply = @address_after_reply, updated_at = @updated_at
              WHERE event_id = @event_id`,
          )
          .run({ event_id: eventId, ...contentParams(content), updated_at: toIsoText(updatedAt) })
        if (track === undefined || result.changes === 0) return
        const state = this.readChangeState(eventId)
        if (state === null) return
        const tracking = track(state)
        this.db
          .prepare<[string, string | null, number, string]>(
            `UPDATE guest_invites
                SET mailed_details = ?, details_changed_at = ?,
                    unsent_guest_mails = CASE WHEN ? = 1 THEN 0 ELSE unsent_guest_mails END
              WHERE event_id = ?`,
          )
          .run(
            JSON.stringify(tracking.mailed),
            tracking.changedAt === null ? null : toIsoText(tracking.changedAt),
            tracking.resetUnsent === true ? 1 : 0,
            eventId,
          )
      })
      .immediate()
  }

  async setEnabled(eventId: EventId, enabled: boolean, at: Date): Promise<void> {
    this.db
      .prepare<[number, string, string]>(
        `UPDATE guest_invites SET enabled = ?, updated_at = ? WHERE event_id = ?`,
      )
      .run(toSqliteBoolean(enabled), toIsoText(at), eventId)
  }

  async findRsvpSettings(eventId: EventId): Promise<RsvpSettings | null> {
    const row = this.db
      .prepare<
        [string],
        {
          readonly rsvp_enabled: number
          readonly rsvp_deadline: string | null
          readonly rsvp_closed_at: string | null
          readonly rsvp_form: string | null
        }
      >(
        `SELECT rsvp_enabled, rsvp_deadline, rsvp_closed_at, rsvp_form
           FROM guest_invites WHERE event_id = ?`,
      )
      .get(eventId)
    if (row === undefined) return null
    return {
      enabled: row.rsvp_enabled === 1,
      deadline: row.rsvp_deadline,
      closedAt: fromNullableIsoText(row.rsvp_closed_at),
      // The column carries `CHECK (json_valid(rsvp_form))`; the restore is lenient on its shape.
      form: restoreRsvpForm(row.rsvp_form === null ? null : (JSON.parse(row.rsvp_form) as unknown)),
    }
  }

  /** The switch, the deadline and the form: the statement names neither the closing nor the text. */
  async saveRsvpSettings(eventId: EventId, settings: RsvpSettings): Promise<void> {
    this.db
      .prepare<[number, string | null, string, string]>(
        `UPDATE guest_invites SET rsvp_enabled = ?, rsvp_deadline = ?, rsvp_form = ? WHERE event_id = ?`,
      )
      .run(
        toSqliteBoolean(settings.enabled),
        settings.deadline,
        JSON.stringify(settings.form),
        eventId,
      )
  }

  async eventsWithRsvpDeadlineBetween(fromDay: string, toDay: string): Promise<readonly EventId[]> {
    return this.db
      .prepare<[string, string], { readonly event_id: string }>(
        `SELECT event_id FROM guest_invites
          WHERE rsvp_enabled = 1 AND rsvp_closed_at IS NULL
            AND rsvp_deadline IS NOT NULL AND rsvp_deadline BETWEEN ? AND ?
          ORDER BY rsvp_deadline, event_id`,
      )
      .all(fromDay, toDay)
      .map((row) => asEventId(row.event_id))
  }

  async eventsWithRsvpCapacity(startingAfter: Date): Promise<readonly EventId[]> {
    return this.db
      .prepare<[string], { readonly event_id: string }>(
        `SELECT event_id FROM guest_invites
          WHERE rsvp_enabled = 1 AND rsvp_closed_at IS NULL
            AND starts_at IS NOT NULL AND starts_at > ?
            AND rsvp_form IS NOT NULL AND json_extract(rsvp_form, '$.capacity') IS NOT NULL
          ORDER BY event_id`,
      )
      .all(startingAfter.toISOString())
      .map((row) => asEventId(row.event_id))
  }

  async findMailSettings(eventId: EventId): Promise<GuestMailSettings | null> {
    const row = this.db
      .prepare<
        [string],
        {
          readonly guest_mails: number
          readonly cancelled_at: string | null
          readonly unsent_guest_mails: number
        }
      >(
        `SELECT guest_mails, cancelled_at, unsent_guest_mails FROM guest_invites WHERE event_id = ?`,
      )
      .get(eventId)
    return row === undefined
      ? null
      : {
          guestMails: row.guest_mails === 1,
          cancelled: row.cancelled_at !== null,
          unsentGuestMails: row.unsent_guest_mails,
        }
  }

  async findChangeState(eventId: EventId): Promise<ChangeState | null> {
    return this.readChangeState(eventId)
  }

  private readChangeState(eventId: EventId): ChangeState | null {
    const row = this.db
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

  async setChangeTracking(eventId: EventId, tracking: ChangeTracking): Promise<void> {
    this.db
      .prepare<[string, string | null, string]>(
        `UPDATE guest_invites SET mailed_details = ?, details_changed_at = ? WHERE event_id = ?`,
      )
      .run(
        JSON.stringify(tracking.mailed),
        tracking.changedAt === null ? null : toIsoText(tracking.changedAt),
        eventId,
      )
  }

  async markChangeRound(eventId: EventId, roundAt: Date, at: Date): Promise<boolean> {
    return (
      this.db
        .prepare<[string, string, string]>(
          `UPDATE guest_invites
              SET change_round_at = ?, change_mails_sent = change_mails_sent + 1, last_change_mail_at = ?
            WHERE event_id = ? AND change_round_at IS NULL`,
        )
        .run(toIsoText(roundAt), toIsoText(at), eventId).changes === 1
    )
  }

  async completeChange(
    eventId: EventId,
    expectedChangedAt: Date,
    mailed: TrackedDetails,
    unsent: number,
  ): Promise<boolean> {
    return (
      this.db
        .prepare<[string, number, string, string]>(
          `UPDATE guest_invites
              SET mailed_details = ?, details_changed_at = NULL, change_round_at = NULL,
                  unsent_guest_mails = unsent_guest_mails + ?
            WHERE event_id = ? AND details_changed_at = ?`,
        )
        .run(JSON.stringify(mailed), Math.max(unsent, 0), eventId, toIsoText(expectedChangedAt))
        .changes === 1
    )
  }

  async eventsWithPendingChange(): Promise<readonly EventId[]> {
    return this.db
      .prepare<[], { readonly event_id: string }>(
        `SELECT event_id FROM guest_invites WHERE details_changed_at IS NOT NULL
          ORDER BY details_changed_at, event_id`,
      )
      .all()
      .map((row) => asEventId(row.event_id))
  }

  async eventsStartingBetween(after: Date, until: Date): Promise<readonly EventId[]> {
    return this.db
      .prepare<[string, string], { readonly event_id: string }>(
        `SELECT event_id FROM guest_invites
          WHERE starts_at IS NOT NULL AND starts_at > ? AND starts_at <= ?
          ORDER BY starts_at, event_id`,
      )
      .all(after.toISOString(), until.toISOString())
      .map((row) => asEventId(row.event_id))
  }

  async addUnsentGuestMails(eventId: EventId, n: number): Promise<void> {
    if (n < 1) return
    this.db
      .prepare<[number, string]>(
        `UPDATE guest_invites SET unsent_guest_mails = unsent_guest_mails + ? WHERE event_id = ?`,
      )
      .run(n, eventId)
  }

  async cancel(eventId: EventId, at: Date): Promise<boolean> {
    const text = toIsoText(at)
    return (
      this.db
        .prepare<[string, string, string]>(
          `UPDATE guest_invites
              SET cancelled_at = ?, rsvp_closed_at = COALESCE(rsvp_closed_at, ?)
            WHERE event_id = ? AND cancelled_at IS NULL`,
        )
        .run(text, text, eventId).changes > 0
    )
  }

  async restore(eventId: EventId): Promise<Date | null> {
    // Read then clear **only that value**: of two concurrent restores one gets the instant, the other `null`.
    const row = this.db
      .prepare<[string], { readonly cancelled_at: string | null }>(
        `SELECT cancelled_at FROM guest_invites WHERE event_id = ?`,
      )
      .get(eventId)
    if (row === undefined || row.cancelled_at === null) return null
    const cleared = this.db
      .prepare<[string, string]>(
        `UPDATE guest_invites SET cancelled_at = NULL WHERE event_id = ? AND cancelled_at = ?`,
      )
      .run(eventId, row.cancelled_at)
    return cleared.changes > 0 ? fromIsoText(row.cancelled_at) : null
  }

  async setGuestMails(eventId: EventId, on: boolean): Promise<void> {
    this.db
      .prepare<[number, string]>(`UPDATE guest_invites SET guest_mails = ? WHERE event_id = ?`)
      .run(on ? 1 : 0, eventId)
  }

  async setRsvpClosedAt(eventId: EventId, closedAt: Date | null): Promise<void> {
    this.db
      .prepare<[string | null, string]>(
        `UPDATE guest_invites SET rsvp_closed_at = ? WHERE event_id = ?`,
      )
      .run(closedAt === null ? null : toIsoText(closedAt), eventId)
  }

  async rotateToken(eventId: EventId, token: GuestInviteToken, at: Date): Promise<void> {
    this.db
      .prepare<[string, string, string]>(
        `UPDATE guest_invites SET token = ?, updated_at = ? WHERE event_id = ?`,
      )
      .run(token.value, toIsoText(at), eventId)
  }
}
