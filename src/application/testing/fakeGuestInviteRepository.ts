import type { EveningDate } from '../../domain/events/eveningDate'
import { GuestInvite } from '../../domain/guestInvites/guestInvite'
import type { GuestInviteToken } from '../../domain/guestInvites/guestInviteToken'
import { DEFAULT_RSVP_SETTINGS, type RsvpSettings } from '../../domain/guestRsvps/rsvpSettings'
import type { EventId } from '../../domain/shared/ids'
import type { ChangeTracking, TrackedDetails } from '../../domain/guestMail/trackedDetails'
import type {
  ChangeState,
  GuestInviteRepository,
  GuestMailSettings,
} from '../ports/guestInviteRepository'

/**
 * In-memory `GuestInviteRepository`: one row per event, a token that no two events share (the
 * SQLite adapter's unique index), and writes that each change one thing, as the adapter's
 * statements do. The shared contract suite holds both.
 *
 * The SQLite adapter joins the event's date on every read. Here a row reads the date it was seeded or created
 * with, and `FakeEventRepository.saveDate` pushes a new one into it (`applyEventDate`).
 */
export class FakeGuestInviteRepository implements GuestInviteRepository {
  private readonly rows = new Map<string, GuestInvite>()
  private readonly rsvp = new Map<string, RsvpSettings>()
  private readonly mails = new Map<string, boolean>()
  private readonly changes = new Map<string, ChangeState>()
  private readonly unsent = new Map<string, number>()

  /** Puts a row in without any check, for a test that needs a state the rules would refuse. */
  seed(...invites: readonly GuestInvite[]): this {
    for (const invite of invites) this.rows.set(invite.eventId, invite)
    return this
  }

  /** The event's date changed: the row reads it, and `track` judges the trace in the same step. */
  applyEventDate(
    eventId: EventId,
    date: EveningDate,
    track?: (state: ChangeState) => ChangeTracking,
  ): void {
    const held = this.rows.get(eventId)
    if (held === undefined) return
    this.rows.set(
      eventId,
      GuestInvite.restore({ ...held.toProps(), content: { ...held.content, ...date } }),
    )
    if (track !== undefined) this.writeTracking(eventId, track)
  }

  private writeTracking(eventId: EventId, track: (state: ChangeState) => ChangeTracking): void {
    const tracking = track(this.changeOf(eventId))
    this.changes.set(eventId, {
      ...this.changeOf(eventId),
      mailedDetails: tracking.mailed,
      detailsChangedAt: tracking.changedAt,
    })
    if (tracking.resetUnsent === true) this.unsent.set(eventId, 0)
  }

  private assertTokenFree(eventId: EventId, token: GuestInviteToken): void {
    for (const held of this.rows.values()) {
      if (held.eventId !== eventId && held.token.equals(token)) {
        throw new Error('UNIQUE constraint failed: guest_invites.token')
      }
    }
  }

  async findByEvent(eventId: EventId): Promise<GuestInvite | null> {
    return this.rows.get(eventId) ?? null
  }

  async findByToken(token: GuestInviteToken): Promise<GuestInvite | null> {
    for (const invite of this.rows.values()) {
      if (invite.token.equals(token)) return invite
    }
    return null
  }

  async create(invite: GuestInvite): Promise<void> {
    if (this.rows.has(invite.eventId)) {
      throw new Error('UNIQUE constraint failed: guest_invites.event_id')
    }
    this.assertTokenFree(invite.eventId, invite.token)
    this.rows.set(invite.eventId, invite)
  }

  async saveContent(
    invite: GuestInvite,
    track?: (state: ChangeState) => ChangeTracking,
  ): Promise<void> {
    const held = this.rows.get(invite.eventId)
    if (held === undefined) return
    if (track !== undefined) this.writeTracking(invite.eventId, track)
    const { startsAt, startTimeKnown, endsAt, timeZone } = held.content
    this.rows.set(
      invite.eventId,
      GuestInvite.restore({
        ...held.toProps(),
        // The date is not the text's: the stored one stays.
        content: { ...invite.content, startsAt, startTimeKnown, endsAt, timeZone },
        updatedAt: invite.updatedAt,
      }),
    )
  }

  async setEnabled(eventId: EventId, enabled: boolean, at: Date): Promise<void> {
    const held = this.rows.get(eventId)
    if (held === undefined) return
    this.rows.set(eventId, GuestInvite.restore({ ...held.toProps(), enabled, updatedAt: at }))
  }

  async findRsvpSettings(eventId: EventId): Promise<RsvpSettings | null> {
    if (!this.rows.has(eventId)) return null
    return this.rsvp.get(eventId) ?? DEFAULT_RSVP_SETTINGS
  }

  async saveRsvpSettings(eventId: EventId, settings: RsvpSettings): Promise<void> {
    if (!this.rows.has(eventId)) return
    const held = this.rsvp.get(eventId) ?? DEFAULT_RSVP_SETTINGS
    this.rsvp.set(eventId, { ...settings, closedAt: held.closedAt })
  }

  async eventsWithRsvpDeadlineBetween(fromDay: string, toDay: string): Promise<readonly EventId[]> {
    return [...this.rows.keys()]
      .filter((id) => {
        const settings = this.rsvp.get(id) ?? DEFAULT_RSVP_SETTINGS
        return (
          settings.enabled &&
          settings.closedAt === null &&
          settings.deadline !== null &&
          settings.deadline >= fromDay &&
          settings.deadline <= toDay
        )
      })
      .sort((a, b) => {
        const da = (this.rsvp.get(a) ?? DEFAULT_RSVP_SETTINGS).deadline ?? ''
        const db = (this.rsvp.get(b) ?? DEFAULT_RSVP_SETTINGS).deadline ?? ''
        return da < db ? -1 : da > db ? 1 : a < b ? -1 : 1
      }) as EventId[]
  }

  async eventsWithRsvpCapacity(startingAfter: Date): Promise<readonly EventId[]> {
    return [...this.rows.entries()]
      .filter(([id, invite]) => {
        const settings = this.rsvp.get(id) ?? DEFAULT_RSVP_SETTINGS
        const startsAt = invite.content.startsAt
        return (
          settings.enabled &&
          settings.closedAt === null &&
          settings.form.capacity !== null &&
          startsAt !== null &&
          startsAt.getTime() > startingAfter.getTime()
        )
      })
      .map(([id]) => id)
      .sort() as EventId[]
  }

  async findMailSettings(eventId: EventId): Promise<GuestMailSettings | null> {
    if (!this.rows.has(eventId)) return null
    return {
      guestMails: this.mails.get(eventId) ?? true,
      cancelled: this.rows.get(eventId)?.cancelledAt != null,
      unsentGuestMails: this.unsent.get(eventId) ?? 0,
    }
  }

  async cancel(eventId: EventId, at: Date): Promise<boolean> {
    const held = this.rows.get(eventId)
    if (held === undefined || held.cancelledAt !== null) return false
    this.rows.set(eventId, GuestInvite.restore({ ...held.toProps(), cancelledAt: at }))
    const settings = this.rsvp.get(eventId) ?? DEFAULT_RSVP_SETTINGS
    if (settings.closedAt === null) this.rsvp.set(eventId, { ...settings, closedAt: at })
    return true
  }

  async restore(eventId: EventId): Promise<Date | null> {
    const held = this.rows.get(eventId)
    if (held === undefined || held.cancelledAt === null) return null
    this.rows.set(eventId, GuestInvite.restore({ ...held.toProps(), cancelledAt: null }))
    return held.cancelledAt
  }

  async setGuestMails(eventId: EventId, on: boolean): Promise<void> {
    if (this.rows.has(eventId)) this.mails.set(eventId, on)
  }

  private changeOf(eventId: EventId): ChangeState {
    return (
      this.changes.get(eventId) ?? {
        mailedDetails: null,
        detailsChangedAt: null,
        changeMailsSent: 0,
        lastChangeMailAt: null,
        changeRoundAt: null,
      }
    )
  }

  async findChangeState(eventId: EventId): Promise<ChangeState | null> {
    return this.rows.has(eventId) ? this.changeOf(eventId) : null
  }

  async setChangeTracking(eventId: EventId, tracking: ChangeTracking): Promise<void> {
    if (!this.rows.has(eventId)) return
    this.changes.set(eventId, {
      ...this.changeOf(eventId),
      mailedDetails: tracking.mailed,
      detailsChangedAt: tracking.changedAt,
    })
  }

  async markChangeRound(eventId: EventId, roundAt: Date, at: Date): Promise<boolean> {
    const held = this.changeOf(eventId)
    if (!this.rows.has(eventId) || held.changeRoundAt !== null) return false
    this.changes.set(eventId, {
      ...held,
      changeRoundAt: roundAt,
      changeMailsSent: held.changeMailsSent + 1,
      lastChangeMailAt: at,
    })
    return true
  }

  async completeChange(
    eventId: EventId,
    expectedChangedAt: Date,
    mailed: TrackedDetails,
    unsent: number,
  ): Promise<boolean> {
    const held = this.changeOf(eventId)
    if (
      !this.rows.has(eventId) ||
      held.detailsChangedAt === null ||
      held.detailsChangedAt.getTime() !== expectedChangedAt.getTime()
    ) {
      return false
    }
    this.changes.set(eventId, {
      ...held,
      mailedDetails: mailed,
      detailsChangedAt: null,
      changeRoundAt: null,
    })
    await this.addUnsentGuestMails(eventId, unsent)
    return true
  }

  async eventsWithPendingChange(): Promise<readonly EventId[]> {
    const pending = [...this.rows.keys()].flatMap((id) => {
      const at = this.changes.get(id)?.detailsChangedAt
      return at == null ? [] : [{ id, at }]
    })
    return pending
      .sort((a, b) => a.at.getTime() - b.at.getTime() || (a.id < b.id ? -1 : 1))
      .map((entry) => entry.id as EventId)
  }

  async eventsStartingBetween(after: Date, until: Date): Promise<readonly EventId[]> {
    const startOf = (invite: GuestInvite): number => invite.content.startsAt?.getTime() ?? 0
    return (
      [...this.rows.entries()]
        .filter(([, invite]) => {
          const startsAt = invite.content.startsAt
          return (
            startsAt !== null &&
            startsAt.getTime() > after.getTime() &&
            startsAt.getTime() <= until.getTime()
          )
        })
        // The soonest party first, then by id: the day's budget goes to the most pressed.
        .sort(([a, x], [b, y]) => startOf(x) - startOf(y) || (a < b ? -1 : a > b ? 1 : 0))
        .map(([id]) => id as EventId)
    )
  }

  async addUnsentGuestMails(eventId: EventId, n: number): Promise<void> {
    if (n < 1 || !this.rows.has(eventId)) return
    this.unsent.set(eventId, (this.unsent.get(eventId) ?? 0) + n)
  }

  async setRsvpClosedAt(eventId: EventId, closedAt: Date | null): Promise<void> {
    if (!this.rows.has(eventId)) return
    this.rsvp.set(eventId, { ...(this.rsvp.get(eventId) ?? DEFAULT_RSVP_SETTINGS), closedAt })
  }

  async rotateToken(eventId: EventId, token: GuestInviteToken, at: Date): Promise<void> {
    const held = this.rows.get(eventId)
    if (held === undefined) return
    this.assertTokenFree(eventId, token)
    this.rows.set(eventId, held.rotate(token, at))
  }
}
