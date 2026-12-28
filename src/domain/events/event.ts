import type { ClientCeilings } from '../clients/clientCeilings'
import { DEFAULT_NOTICE_TIME_ZONE } from '../notices/quietHours'
import { DomainError } from '../shared/errors'
import { err, ok, type Result } from '../shared/result'
import type { ClientId, EventId, UserId } from '../shared/ids'
import type { JoinCode } from '../shared/joinCode'
import type { Slug } from '../shared/slug'
import type { EveningDate } from './eveningDate'
import type { EventName } from './eventName'
import type { EventSettings } from './eventSettings'
import { fitsInQuota, remainingQuota } from './quota'
import {
  acceptsGuests,
  allowsAnnouncementWrites,
  allowsWallRemote,
  showsAnnouncements,
  acceptsUploads,
  allowsModeration,
  canTransition,
  isMutable,
  retentionApplies,
  servesWall,
  servesWallPreparation,
  acceptsTestGuest,
  acceptsTestUpload,
  type EventStatus,
} from './eventStatus'
import { addDays } from '../shared/time'

export interface EventProps {
  readonly id: EventId
  readonly ownerId: UserId
  readonly name: EventName
  readonly slug: Slug
  readonly joinCode: JoinCode
  readonly status: EventStatus
  readonly settings: EventSettings
  readonly quotaBytes: number
  readonly createdAt: Date
  /**
   * The evening's one date (spec 54), with the three fields below it: the wall, the invitation, the mails
   * and the book all read it. `null` while the host gave none. Written at creation and by
   * `EventRepository.saveDate` alone, **never by `save`**, so a copy read earlier cannot put an old date back.
   */
  readonly startsAt: Date | null
  /** `false`: `startsAt` is noon of the day in `timeZone`, to sort by and never to show. */
  readonly startTimeKnown: boolean
  /** The venue's zone, in which the day is read; `null` only while there is no date. */
  readonly timeZone: string | null
  readonly endsAt: Date | null
  /**
   * When the date was last saved, or `null`: the replies are kept 60 days after the party **or after
   * this**, whichever is later, so a mistyped year erases nothing at once.
   */
  readonly dateSavedAt: Date | null
  /**
   * The client this event belongs to (roadmap §10.2), or `null` for an event with none —
   * every event on a box that has no clients, and the operator's own.
   *
   * **Fixed at creation, and nothing here changes it.** Which ceilings an event answers to
   * is read from this one column (`ClientRepository.contextForEvent`), so moving an event
   * between clients is a handover (roadmap §10.7) with its own use case and its own audit
   * entry, not a setter. `null` is a permanent, legitimate state and not a value awaiting a
   * backfill: ceilings are enforced from the data, never from the `SITE_ADMIN` switch.
   */
  readonly clientId: ClientId | null
  /** When the event stopped running. Starts the retention clock; `null` while it runs. */
  readonly closedAt: Date | null
  /**
   * When the event **first** went live, or `null` if it never has.
   *
   * Recorded for every event, with a client or without, because it is a fact about the
   * event; only an event that belongs to a client has a rule hung on it (`max_live_days`,
   * roadmap §10.5 / G2-05). It is set once and **never moves**: a reopening does not restamp
   * it, and that is the whole point. The live window and the latest purge date are both
   * counted from here, so a host who closes and reopens an event cannot buy a fresh window,
   * and `closedAt` — which a reopening clears — cannot be what decides how long a public
   * wall stays up.
   */
  readonly openedAt: Date | null
  /**
   * When the doors should open by themselves, or `null` for "I will open them".
   *
   * Deliberately **not** `startsAt`. That field is the date of the party: it announces,
   * and changing it must never move the lifecycle, or a host correcting a day would open
   * or close events nobody asked to be opened. So the trigger is its own field, empty by
   * default, and turning it on is a choice.
   */
  readonly scheduledOpenAt: Date | null
  /** When the event should close by itself, or `null` for "I will close it". */
  readonly scheduledCloseAt: Date | null
  /**
   * When a sweep last threw a due instant away because the lifecycle refused it.
   *
   * It exists because spending a refused instant is the right call — retrying an
   * impossible transition every few minutes forever is worse — but it silently deletes
   * something the host configured, and they are not watching the screen when it
   * happens. Without this the settings page reads back "no schedule" with no
   * explanation for why the one they set is gone.
   *
   * Cleared by {@link Event.reschedule}: saving any schedule, the empty one included, is
   * the host answering the notice.
   */
  readonly scheduleDiscardedAt: Date | null
  /**
   * When the client that owns this event was suspended, or `null` while it is not (or the event
   * has no client) — **derived, read-only and never saved** (roadmap §10.7; G2-14).
   *
   * It is the client's fact and not the event's, carried here because every surface that serves
   * an event first loads it, and an event whose client is suspended has to be answered as if it
   * were not there (`isClientSuspended`). The lookups by id, by slug and by join code fill it
   * from the client's row on each read, so a suspension is in force on the very next request and
   * a resumption lifts it as promptly. `save` never writes it, and an event read by any other
   * query (a host's listing, the purge's) carries `null`: those do not ask, and nothing that
   * serves a guest or a projector reads an event any other way.
   */
  readonly clientSuspendedAt?: Date | null
  /**
   * When the operator took this event down, or `null` (the default) while it is up — **read-only
   * here and never saved by `EventRepository.save`** (launch review S5; docs/SECURITY.md §25).
   * An event that is down is answered as an event that does not exist by every surface that
   * serves it, a member's included (`isTakenDown`). Only `EventRepository.setTakenDown` writes it,
   * so a host's `save` of a copy read earlier cannot lift it.
   */
  readonly takenDownAt?: Date | null
  /**
   * When the operator put a purge hold on this event, or `null` (the default) — read-only here
   * and never saved by `save`, for the reason above. A held event is skipped by the retention
   * sweep and is not purged, nor has a photograph deleted, by its host (`isPurgeHeld`).
   */
  readonly purgeHeldAt?: Date | null
}

/**
 * What a host asked for, as two independent instants.
 *
 * Independent because both halves are real arrangements on their own: "open at 18:00,
 * I will close it when the last guest leaves" and "I will open it myself, close it at
 * 02:00" are both things a host says.
 *
 * They are **instants**, not wall-clock times. The venue's timezone is not modelled —
 * the host picks a local time on their own laptop, the browser resolves it to a UTC
 * instant, and the column stores that. See docs/API.md §6.
 */
export interface EventSchedule {
  readonly scheduledOpenAt: Date | null
  readonly scheduledCloseAt: Date | null
}

/** Which half of a schedule a sweep acted on. */
export type ScheduledTransition = 'open' | 'close'

/**
 * The result of letting a due schedule run. Not a `Result`: a refusal is an outcome the
 * caller reports, not a failure of the sweep — an archived event that will not reopen is
 * exactly what the lifecycle rules are for.
 */
export interface ScheduleApplication {
  /** The event after every due instant has been honoured or spent. */
  readonly event: Event
  readonly applied: readonly ScheduledTransition[]
  /** Due, but the lifecycle refused it. The instant is spent either way. */
  readonly refused: readonly ScheduledTransition[]
}

/** A `Date` built from a malformed string is `NaN`, and would store as `null`-ish text. */
const isRealInstant = (at: Date | null): boolean => at === null || Number.isFinite(at.getTime())

const MS_PER_MINUTE = 60_000

/**
 * Whether an instant names a minute that has already gone by.
 *
 * **Judged to the minute, deliberately.** A host picks a minute — that is the
 * granularity of the control they are given and of the `min` attribute on it — so an
 * instant twenty seconds old is the minute they are standing in, not a mistake, and
 * refusing it would make "close at 21:35", typed at 21:34:55 and submitted at 21:35:02,
 * an error message. A minute of tolerance does nothing to the case this guard exists for:
 * it is 21:30, the host picks 02:00, and means tomorrow.
 */
const namesAPastMinute = (at: Date, now: Date): boolean =>
  at.getTime() < Math.floor(now.getTime() / MS_PER_MINUTE) * MS_PER_MINUTE

export interface NewEvent {
  readonly ownerId: UserId
  readonly name: EventName
  readonly slug: Slug
  readonly joinCode: JoinCode
  readonly settings: EventSettings
  readonly quotaBytes: number
  readonly startsAt: Date | null
  /** Absent is `true`: a start given alone names its hour. */
  readonly startTimeKnown?: boolean
  /** Absent with a date: {@link DEFAULT_NOTICE_TIME_ZONE}. */
  readonly timeZone?: string | null
  /** See {@link EventProps.clientId}. Always stated: "no client" is a decision, not a default. */
  readonly clientId: ClientId | null
}

/**
 * One event: a wedding, a conference day, a birthday.
 *
 * Immutable — every transition returns a new instance, so a repository is never handed
 * a half-mutated entity and a use case can compare before and after. Time arrives as a
 * parameter, because the clock is a port.
 */
export class Event {
  private constructor(private readonly props: EventProps) {}

  /**
   * A newly created event, always `draft`.
   *
   * The slug and the join code exist from the first second so the host can print the
   * cards days ahead, but neither resolves for a guest until the host opens the doors
   * with {@link Event.goLive}.
   */
  static create(input: NewEvent, id: EventId, now: Date): Result<Event, DomainError> {
    if (!Number.isInteger(input.quotaBytes) || input.quotaBytes <= 0) {
      return err(DomainError.invalid('event.quotaBytesInvalid'))
    }
    return ok(
      new Event({
        id,
        ownerId: input.ownerId,
        name: input.name,
        slug: input.slug,
        joinCode: input.joinCode,
        status: 'draft',
        settings: input.settings,
        quotaBytes: input.quotaBytes,
        createdAt: now,
        startsAt: input.startsAt,
        startTimeKnown: input.startsAt !== null && (input.startTimeKnown ?? true),
        timeZone: input.startsAt === null ? null : (input.timeZone ?? DEFAULT_NOTICE_TIME_ZONE),
        endsAt: null,
        // A date given at creation counts as saved now (spec 54): a mistyped year erases no reply or
        // household for sixty days.
        dateSavedAt: input.startsAt === null ? null : now,
        clientId: input.clientId,
        closedAt: null,
        openedAt: null,
        // Not part of `NewEvent`: a schedule is a decision the host makes on the event
        // they are looking at, not one more field on a form that asks for a name.
        scheduledOpenAt: null,
        scheduledCloseAt: null,
        scheduleDiscardedAt: null,
      }),
    )
  }

  /**
   * Rehydrate from storage. Trusts the row: the values were validated on the way in and
   * the schema's `CHECK` constraints back that up. Anything malformed here is a corrupt
   * database — a bug to surface loudly, not a user error to model.
   */
  static restore(props: EventProps): Event {
    return new Event(props)
  }

  get id(): EventId {
    return this.props.id
  }

  get ownerId(): UserId {
    return this.props.ownerId
  }

  /** See {@link EventProps.clientId}. */
  get clientId(): ClientId | null {
    return this.props.clientId
  }

  get name(): EventName {
    return this.props.name
  }

  get slug(): Slug {
    return this.props.slug
  }

  get joinCode(): JoinCode {
    return this.props.joinCode
  }

  get status(): EventStatus {
    return this.props.status
  }

  get settings(): EventSettings {
    return this.props.settings
  }

  get quotaBytes(): number {
    return this.props.quotaBytes
  }

  get createdAt(): Date {
    return this.props.createdAt
  }

  get startsAt(): Date | null {
    return this.props.startsAt
  }

  get startTimeKnown(): boolean {
    return this.props.startTimeKnown
  }

  get timeZone(): string | null {
    return this.props.timeZone
  }

  get endsAt(): Date | null {
    return this.props.endsAt
  }

  get dateSavedAt(): Date | null {
    return this.props.dateSavedAt
  }

  /** The evening's date, as one value. */
  get date(): EveningDate {
    const { startsAt, startTimeKnown, timeZone, endsAt } = this.props
    return { startsAt, startTimeKnown, timeZone, endsAt }
  }

  get closedAt(): Date | null {
    return this.props.closedAt
  }

  /** See {@link EventProps.openedAt}. */
  get openedAt(): Date | null {
    return this.props.openedAt
  }

  get scheduledOpenAt(): Date | null {
    return this.props.scheduledOpenAt
  }

  get scheduledCloseAt(): Date | null {
    return this.props.scheduledCloseAt
  }

  get scheduleDiscardedAt(): Date | null {
    return this.props.scheduleDiscardedAt
  }

  get clientSuspendedAt(): Date | null {
    return this.props.clientSuspendedAt ?? null
  }

  /**
   * Whether the client this event belongs to is suspended (roadmap §10.7). A suspended client's
   * public surfaces answer **exactly what an unknown event answers**, and its members may read
   * and may not write. See `clientSuspendedAt` for where the fact comes from.
   */
  isClientSuspended(): boolean {
    return this.clientSuspendedAt !== null
  }

  get takenDownAt(): Date | null {
    return this.props.takenDownAt ?? null
  }

  get purgeHeldAt(): Date | null {
    return this.props.purgeHeldAt ?? null
  }

  /**
   * Whether the operator took this event down (launch review S5). Unlike a suspension it ends
   * **every** surface, a member's included: nobody who is not the operator reads, writes or is
   * told anything about it, and the answer is the one an unknown event gets.
   */
  isTakenDown(): boolean {
    return this.takenDownAt !== null
  }

  /**
   * Whether this event reaches its guests at all: the operator took neither the event down nor
   * its client's account away. Written here once; every "dead end, as if it were not there" check
   * (guest sign-in, invitation preview, gallery links, guestbook, books, reels) asks it, so a
   * third operator lever is added in one place.
   */
  isReachable(): boolean {
    return !this.isTakenDown() && !this.isClientSuspended()
  }

  /**
   * Whether the operator holds this event's purge, to preserve evidence. Asked by the retention
   * sweep's query (in SQL, so a held event is never even listed) and by every use case that
   * would destroy something of the event's: the host's purge and the deletion of a photograph.
   */
  isPurgeHeld(): boolean {
    return this.purgeHeldAt !== null
  }

  // ----------------------------------------------------------------- lifecycle --

  goLive(at: Date, ceilings: ClientCeilings | null = null): Result<Event, DomainError> {
    return this.transitionTo('live', at, ceilings)
  }

  close(at: Date, ceilings: ClientCeilings | null = null): Result<Event, DomainError> {
    return this.transitionTo('closed', at, ceilings)
  }

  archive(at: Date, ceilings: ClientCeilings | null = null): Result<Event, DomainError> {
    return this.transitionTo('archived', at, ceilings)
  }

  /**
   * The single gate for every status change. A no-op transition succeeds, so a host
   * who clicks the close button twice gets a success rather than a confusing conflict.
   *
   * `ceilings` is the client's, for an event that has one, and `null` for an event with
   * none — which is **every event on a box that has no clients, and then nothing below runs
   * at all**: the same legality table, the same `closedAt`, the same result as before
   * there were ceilings. What it adds is one more way to say no, and only to going **live**:
   *
   * - `403 client.liveNotAllowed` — the client may not be live (`live_allowed = 0`);
   * - `403 client.liveWindowOver` — `opened_at + max_live_days <= at`. This is what closes
   *   the hole `closed → live` leaves: reopening clears `closedAt`, so a host pressing one
   *   button a month would otherwise keep a public wall, and the photographs behind it, for
   *   ever. `openedAt` is stamped once and a reopening does not move it, so the window
   *   cannot be renewed from here.
   *
   * It is asked **after** the lifecycle table, so an archived event is still the
   * `409 event.illegalTransition` it has always been, and **only for a real change of
   * state**: an event already live that is told to go live succeeds unchanged, because
   * refusing a double click would answer an idempotent request with an error about a
   * window it did not touch. Closing and archiving are never refused here — taking a wall
   * down is what every ceiling wants.
   */
  transitionTo(
    next: EventStatus,
    at: Date,
    ceilings: ClientCeilings | null = null,
  ): Result<Event, DomainError> {
    if (!canTransition(this.props.status, next)) {
      return err(
        DomainError.conflict('event.illegalTransition', {
          from: this.props.status,
          to: next,
        }),
      )
    }

    const opening = next === 'live' && this.props.status !== 'live'
    if (opening && ceilings !== null) {
      const refusal = ceilings.openingRefusal(this.props.openedAt, at)
      if (refusal !== null) return err(DomainError.forbidden(`client.${refusal}`))
    }

    return ok(
      this.with({
        status: next,
        closedAt: this.closedAtAfter(next, at),
        openedAt: opening ? (this.props.openedAt ?? at) : this.props.openedAt,
      }),
    )
  }

  /**
   * Whether this event is live past its client's live window, and so is due to be closed
   * by the sweep. `false` for an event with no client (`ceilings` is `null`) — no window,
   * so nothing to take down — and for any status but `live`, because only a live event has a
   * wall to take down and a closed one is already on the retention clock.
   */
  isLiveWindowOver(now: Date, ceilings: ClientCeilings | null): boolean {
    return (
      this.props.status === 'live' &&
      ceilings !== null &&
      ceilings.liveWindowOver(this.props.openedAt, now)
    )
  }

  /**
   * `closedAt` is when the event stopped running, and it is what starts the retention
   * clock. Archiving stamps it too: an event archived straight from `live` would
   * otherwise have no clock at all and keep its media forever, which is the
   * disk-filling case retention exists to prevent. Reopening clears it, so a party that
   * restarts after the speeches is not purged on the strength of its first ending — and
   * stamping only when unset keeps a repeated close from moving the purge date.
   */
  private closedAtAfter(next: EventStatus, at: Date): Date | null {
    if (next === 'live') return null
    if (retentionApplies(next)) return this.props.closedAt ?? at
    return this.props.closedAt
  }

  /**
   * The event with its opening recorded, for a **live** event that has none; `null` when there
   * is nothing to record.
   *
   * Such an event exists: `openedAt` is stamped by the transition to live, and an event made live
   * before the column was written (a client's event between `client_id` and this rule) has
   * none. Left as it is, it would have no window at all — {@link ClientCeilings.liveWindowOver}
   * is `false` for an event that never opened — and would stay up for ever, which is the very
   * outcome the window is for. So the sweep gives it one **starting now**. Not at `createdAt`:
   * that is when a draft was made, perhaps months ago, and counting from it would close a wall
   * during the party it was opened for.
   */
  recordOpening(now: Date): Event | null {
    if (this.props.status !== 'live' || this.props.openedAt !== null) return null
    return this.with({ openedAt: now })
  }

  /**
   * The event after the sweep took it down because its client's live window ran out, or
   * `null` when the window has not run out (or the event has no window to run out).
   *
   * Closed, not archived: the album stays readable and the host keeps the export, and the
   * retention clock starts here exactly as it does for any other closing. It goes straight to
   * the `closed` state instead of through {@link Event.transitionTo} because the only way to
   * get past {@link Event.isLiveWindowOver} is to be live, and `live → closed` is a row of
   * the lifecycle table that no ceiling can refuse — taking a wall down is what every
   * ceiling wants.
   *
   * `closedAt` is `now`, the moment the sweep acted, not the deadline: the box may have been
   * down, and the retention clock starts when the event actually stopped. The latest purge
   * date does not move with it — `purgeDeadline` counts the live-window bound from
   * `openedAt`, which this leaves alone.
   */
  expireLiveWindow(now: Date, ceilings: ClientCeilings | null): Event | null {
    if (!this.isLiveWindowOver(now, ceilings)) return null
    return this.with({ status: 'closed', closedAt: this.closedAtAfter('closed', now) })
  }

  // ------------------------------------------------------------------- schedule --

  /**
   * Set or clear the two instants. `null` on either half means "I will do it myself".
   *
   * Goes through {@link whenMutable}, so an archived event refuses a schedule for the
   * same reason it refuses a rename: it is a record, and arming a timer on it would
   * promise a transition the lifecycle will never make.
   *
   * `now` is what makes the past-instant guard below possible, and it is a parameter
   * because the clock is a port.
   */
  reschedule(schedule: EventSchedule, now: Date): Result<Event, DomainError> {
    const { scheduledOpenAt, scheduledCloseAt } = schedule

    if (!isRealInstant(scheduledOpenAt) || !isRealInstant(scheduledCloseAt)) {
      return err(DomainError.invalid('event.scheduleInvalid'))
    }

    /**
     * An instant that has already gone by is refused **at the moment it is set**.
     *
     * This is the likeliest mistake a host makes with this feature, not a corner case.
     * It is 21:30 and the party is running; the host arms the automatic closing, picks
     * `02:00`, and leaves the date on today rather than advancing it to tomorrow. Every
     * layer would otherwise say yes, and within one sweep the evening ends: uploads
     * refused, `closedAt` stamped, the retention clock started. The mirror case opens a
     * draft event before the host meant anyone in.
     *
     * It does **not** contradict the "deadlines, not appointments" rule that lets a
     * missed 18:00 still open at 18:07. That rule is about an instant that *aged* past
     * while nothing was running, and a stored instant is never re-validated: it is
     * judged once, here, against the clock the host set it by.
     */
    const past = [scheduledOpenAt, scheduledCloseAt].some(
      (at) => at !== null && namesAPastMinute(at, now),
    )
    if (past) return err(DomainError.invalid('event.scheduleInPast'))

    // An event that closes before it opens is not a schedule anybody meant. Refused
    // rather than reordered: guessing which of the two the host mistyped is how a party
    // ends at 02:00 on the wrong night.
    if (
      scheduledOpenAt !== null &&
      scheduledCloseAt !== null &&
      scheduledCloseAt.getTime() <= scheduledOpenAt.getTime()
    ) {
      return err(DomainError.invalid('event.scheduleOutOfOrder'))
    }

    // Saving a schedule — the empty one included — is the host answering the notice that
    // a previous one was thrown away, so it goes with the same write.
    return this.whenMutable({ scheduledOpenAt, scheduledCloseAt, scheduleDiscardedAt: null })
  }

  /**
   * `>=`, not `===`. The instant is a deadline that has passed, not an appointment to
   * be kept: the server may well have been down at 18:00, and an event that stayed shut
   * because nobody was listening at exactly the right minute is the failure this
   * feature exists to remove. A sweep at 18:07 opens it.
   */
  isDueToOpen(now: Date): boolean {
    const at = this.props.scheduledOpenAt
    return at !== null && now.getTime() >= at.getTime()
  }

  isDueToClose(now: Date): boolean {
    const at = this.props.scheduledCloseAt
    return at !== null && now.getTime() >= at.getTime()
  }

  /** What a repository narrows on to find the events a sweep has anything to do with. */
  hasDueSchedule(now: Date): boolean {
    return this.isDueToOpen(now) || this.isDueToClose(now)
  }

  /**
   * Let every instant that has come due run, in the order the evening happens in.
   *
   * Open first, then close, so a server that was down from 17:00 to 03:00 catches up on
   * both in one pass and lands where the host said it would — `closed` — rather than
   * opening a party that finished an hour ago.
   *
   * Every transition goes through {@link transitionTo}, so a scheduled open is refused
   * for exactly the reasons a manual one is. An archived event does not quietly reopen
   * because a timestamp passed — and neither does one whose client may not be live, or
   * whose live window is over: that opening is reported `refused`, the instant is spent, and
   * the host is left the notice below.
   *
   * **A due instant is spent whether or not it was honoured.** Clearing it is what makes
   * the sweep idempotent — the second run finds nothing due and changes nothing — and it
   * is also what stops a schedule the lifecycle will never accept being retried every
   * few minutes for the rest of the installation's life. A refusal is recorded on
   * `scheduleDiscardedAt` rather than only in the server's log, because the thing that
   * was thrown away is something the host typed and they are not watching the screen.
   */
  applySchedule(now: Date, ceilings: ClientCeilings | null = null): ScheduleApplication {
    const outcome: { applied: ScheduledTransition[]; refused: ScheduledTransition[] } = {
      applied: [],
      refused: [],
    }

    const afterOpen = this.isDueToOpen(now)
      ? // A no-op when the event is already live: the transition table allows it, and
        // reporting the schedule as honoured is truer than silently dropping it.
        this.runScheduled('open', 'live', now, outcome, { scheduledOpenAt: null }, ceilings)
      : this

    const afterClose = afterOpen.isDueToClose(now)
      ? afterOpen.runScheduled(
          'close',
          'closed',
          now,
          outcome,
          { scheduledCloseAt: null },
          ceilings,
        )
      : afterOpen

    const event =
      outcome.refused.length > 0 ? afterClose.with({ scheduleDiscardedAt: now }) : afterClose

    return { event, applied: outcome.applied, refused: outcome.refused }
  }

  /** One half of {@link applySchedule}: try the transition, then spend the instant. */
  private runScheduled(
    transition: ScheduledTransition,
    to: EventStatus,
    now: Date,
    outcome: { applied: ScheduledTransition[]; refused: ScheduledTransition[] },
    spent: Partial<EventProps>,
    ceilings: ClientCeilings | null,
  ): Event {
    const moved = this.transitionTo(to, now, ceilings)
    if (moved.ok) outcome.applied.push(transition)
    else outcome.refused.push(transition)
    return (moved.ok ? moved.value : this).with(spent)
  }

  // -------------------------------------------------------------------- editing --

  rename(name: EventName): Result<Event, DomainError> {
    return this.whenMutable({ name })
  }

  withSettings(settings: EventSettings): Result<Event, DomainError> {
    return this.whenMutable({ settings })
  }

  /** The evening's new date (spec 54), saved at `now`. A closed event may still be corrected. */
  withDate(date: EveningDate, now: Date): Result<Event, DomainError> {
    return this.whenMutable({ ...date, dateSavedAt: now })
  }

  /** For a host who finds the join link circulating outside the venue. */
  rotateJoinCode(joinCode: JoinCode): Result<Event, DomainError> {
    return this.whenMutable({ joinCode })
  }

  /**
   * An archived event is a record, not a live object: its media may have been tiered
   * off, and rotating the join code of an event nobody can join would only print a QR
   * code that leads nowhere.
   */
  private whenMutable(changes: Partial<EventProps>): Result<Event, DomainError> {
    if (!isMutable(this.props.status)) {
      return err(DomainError.conflict('event.immutable', { status: this.props.status }))
    }
    return ok(this.with(changes))
  }

  // --------------------------------------------------------------- capabilities --

  /**
   * Whether a guest's upload is taken: the status says so **and the client is not suspended**
   * (roadmap §10.7). A suspended client's guests are answered as if the event were not there
   * (`requireGuest`), so this is the second line, for a caller that reaches a use case another way.
   */
  acceptsUploads(): boolean {
    return this.isReachable() && acceptsUploads(this.props.status)
  }

  /**
   * Whether a join code opens the event: the status says so **and the client is not suspended**.
   * One expression feeds `joinEvent` and `resolveJoinCode`, which answer
   * `event.notFound` to anything that is false, so a suspended client's printed QR code is the same
   * dead end as a code nobody ever issued, and says nothing that confirms the event exists.
   */
  acceptsGuests(): boolean {
    return this.isReachable() && acceptsGuests(this.props.status)
  }

  /**
   * Whether the rehearsal's guest may arrive (spec 38): a draft or a live event, **and** reachable
   * (neither taken down nor suspended). A token is not a way around either.
   */
  acceptsTestGuest(): boolean {
    return this.isReachable() && acceptsTestGuest(this.props.status)
  }

  /** Whether the rehearsal's photograph may be sent: the same door as {@link Event.acceptsTestGuest}. */
  acceptsTestUpload(): boolean {
    return this.isReachable() && acceptsTestUpload(this.props.status)
  }

  /**
   * Whether the wall is served in preparation mode: a draft, reachable. One definition, asked when
   * a public request opens and again at every heartbeat of a stream already open, so an event that
   * goes `live` switches to the normal wall and an archived one cuts.
   */
  servesWallPreparation(): boolean {
    return this.isReachable() && servesWallPreparation(this.props.status)
  }

  /** The lifecycle serves the wall **and the operator has not taken the event down**. */
  servesWall(): boolean {
    return !this.isTakenDown() && servesWall(this.props.status)
  }

  /**
   * Whether an anonymous caller may be served this event's wall: the lifecycle serves it **and** its
   * client is not suspended (roadmap §10.7), the refusal everyone but a member gets as an event that
   * is not there.
   *
   * One definition, asked when a public request opens (`resolvePublicEvent`) and again at every
   * heartbeat of a stream that is already open, so the second cannot be weaker than the first: a
   * wall stream opened while the event was live used to stay open after the host archived it.
   */
  servesPublicWall(): boolean {
    return !this.isClientSuspended() && this.servesWall()
  }

  /** Whether announcements may be written: `draft` to prepare, `live` to run (spec 21). */
  allowsAnnouncementWrites(): boolean {
    return allowsAnnouncementWrites(this.props.status)
  }

  /** Whether the wall remote control applies: `live` only (spec 40). */
  allowsWallRemote(): boolean {
    return allowsWallRemote(this.props.status)
  }

  /** Whether the wall shows announcements: `live` only (spec 21, rule 10). */
  showsAnnouncements(): boolean {
    return showsAnnouncements(this.props.status)
  }

  allowsModeration(): boolean {
    return allowsModeration(this.props.status)
  }

  /**
   * Whether the event's own configuration may still be changed.
   *
   * The same rule `rename`, `withSettings` and `rotateJoinCode` already apply through
   * `whenMutable`, exposed as a question for the things an event owns that are **not**
   * fields on it — the mission list of roadmap §2.1 is the first. Without this, a
   * mission use case would have to restate "archived is a record" in its own words, and
   * a fifth spelling of one rule is how the four in 1.0's route handlers drifted.
   */
  allowsEditing(): boolean {
    return isMutable(this.props.status)
  }

  // ---------------------------------------------------------------------- quota --

  /**
   * The control that stops a public upload endpoint filling the disk. Arithmetic, not a
   * query: the caller sums the event's bytes once and asks here, so the decision is
   * testable without a database and identical on every path that accepts a photo.
   *
   * It is *not* the last word, though. A total read before a batch is rendered can be
   * stale by the time that batch is written, so the check that enforces the quota is
   * the one the repository takes inside the write transaction. Both call the same
   * arithmetic in `./quota` so the answer a guest is given and the answer the database
   * acts on cannot differ.
   *
   * `ceilings` is the event's client's, when it has one: the quota is then the
   * {@link Event.effectiveQuotaBytes}, not the stored number. Left out, it is the stored number.
   */
  hasQuotaFor(
    additionalBytes: number,
    usedBytes: number,
    ceilings: ClientCeilings | null = null,
  ): boolean {
    return fitsInQuota(this.effectiveQuotaBytes(ceilings), usedBytes, additionalBytes)
  }

  /**
   * The quota an upload is judged against: the event's own, **lowered** to its client's
   * `max_event_quota_bytes` when that is smaller, and never raised.
   *
   * `createEvent` refuses a quota above the ceiling, so for an event created under it this
   * is the event's own number. It is not redundant: an operator can lower the ceiling later,
   * and an event created before that keeps the larger number it was given. The downgrade rule
   * is that **new writes** are refused past the ceiling, so every write path asks this
   * instead of reading `quotaBytes`, and nothing already stored is touched.
   *
   * `null` is no client, and no client is no ceiling: the answer is `quotaBytes` itself.
   */
  effectiveQuotaBytes(ceilings: ClientCeilings | null): number {
    return ceilings === null ? this.props.quotaBytes : ceilings.clampQuota(this.props.quotaBytes)
  }

  /** What is left of the quota, never negative. See `./quota`, and `hasQuotaFor` for `ceilings`. */
  remainingQuota(usedBytes: number, ceilings: ClientCeilings | null = null): number {
    return remainingQuota(this.effectiveQuotaBytes(ceilings), usedBytes)
  }

  /**
   * Whether a guest may be offered, and may send, a video here: the host's switch **and** the
   * client's plan (`clips_allowed`), the same two conditions `uploadClip` refuses on.
   *
   * It is the rule behind the `allowClips` a guest reads when they join. Without it the join
   * answered from the host's switch alone, and a downgraded client's guest was offered a video
   * control that said no only after the upload (G2-05's review, finding 4; G2-16). `null` is no
   * client, and no client has no plan to refuse with: the host's switch decides.
   */
  acceptsClips(ceilings: ClientCeilings | null): boolean {
    return this.props.settings.allowClips && (ceilings === null || ceilings.clipsAllowed)
  }

  /**
   * Whether a messaging channel may send photographs here: the host's switch (`allowTelegram`) **and**
   * the client's plan (`channels_allowed`), the shape of {@link Event.acceptsClips}. `null` is no client, and no
   * client has no plan to refuse with: the host's switch decides.
   */
  acceptsChannels(ceilings: ClientCeilings | null): boolean {
    return this.props.settings.allowTelegram && (ceilings === null || ceilings.channelsAllowed)
  }

  /**
   * When this event's live window closes, for a host who wants to know: `opened_at +
   * max_live_days`, or `null` when there is none to know — no client, no `max_live_days`, or an
   * event that has never opened (its window has not started).
   *
   * It asks `ClientCeilings.liveDeadline`, the arithmetic the sweep and `liveWindowOver` use,
   * so the date a host is shown is the date the box acts on.
   */
  liveWindowEnd(ceilings: ClientCeilings | null): Date | null {
    if (ceilings === null || this.props.openedAt === null) return null
    return ceilings.liveDeadline(this.props.openedAt)
  }

  // ------------------------------------------------------------------ retention --

  /**
   * When this event's media becomes eligible for deletion, or `null` if it never does.
   *
   * The clock starts when the event ends, not when it was created, so a wedding booked
   * six months ahead is not purged before it happens. No `retentionDays` means keep the
   * album forever, which is the default. A closed row with no `closedAt` can only come
   * from a hand-edited database; it yields no deadline rather than a wrong one.
   */
  retentionDeadline(): Date | null {
    const retentionDays = this.props.settings.retentionDays
    if (retentionDays === null) return null
    if (!retentionApplies(this.props.status)) return null

    const closedAt = this.props.closedAt
    if (closedAt === null) return null
    return addDays(closedAt, retentionDays)
  }

  // -------------------------------------------------------------------- helpers --

  equals(other: Event): boolean {
    return this.props.id === other.props.id
  }

  /** Snapshot for a repository to map into a row. */
  toProps(): EventProps {
    return this.props
  }

  private with(changes: Partial<EventProps>): Event {
    return new Event({ ...this.props, ...changes })
  }
}
