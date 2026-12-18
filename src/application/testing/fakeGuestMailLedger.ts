import { isGuestMailKind, type GuestMailKind } from '../../domain/guestMail/guestMailKind'
import type { EventId, GuestRsvpId } from '../../domain/shared/ids'
import type { GuestMailLedger, GuestMailOutcome, PendingGuestMail } from '../ports/guestMailLedger'
import type { FakeGuestContactRepository } from './fakeGuestContactRepository'

interface Row {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  readonly kind: GuestMailKind
  readonly key: string
  readonly dueUntil: Date | null
  readonly sentAt: Date | null
  readonly outcome: GuestMailOutcome | null
}

const rowKey = (rsvpId: GuestRsvpId, kind: string, key: string): string =>
  JSON.stringify([rsvpId, kind, key])

const assertKnown = (kind: string): void => {
  if (!isGuestMailKind(kind)) throw new Error(`unknown guest mail kind: ${kind}`)
}

/**
 * In-memory `GuestMailLedger`. The foreign key on the reply is mirrored by {@link FakeGuestMailLedger.withReplies}: a
 * fake that noted a mail for a reply that does not exist would pass tests the real table would fail. A kind the domain
 * does not know is refused, as the adapter does.
 */
export class FakeGuestMailLedger implements GuestMailLedger {
  private readonly rows = new Map<string, Row>()
  private readonly replies = new Map<GuestRsvpId, EventId>()
  private contacts: Pick<FakeGuestContactRepository, 'has'> | undefined
  /** Every `note` that settled a row, in order, so a test reads what was sent when. */
  readonly noted: {
    readonly rsvpId: GuestRsvpId
    readonly kind: GuestMailKind
    readonly key: string
  }[] = []

  /** The replies that exist, with their event, for the foreign key. */
  withReplies(
    ...replies: readonly { readonly rsvpId: GuestRsvpId; readonly eventId: EventId }[]
  ): this {
    for (const reply of replies) this.replies.set(reply.rsvpId, reply.eventId)
    return this
  }

  /** The store of the addresses, which `claim` reads as the adapter's `EXISTS` does. */
  withContacts(contacts: Pick<FakeGuestContactRepository, 'has'>): this {
    this.contacts = contacts
    return this
  }

  /** `ON DELETE CASCADE` from the reply. */
  cascade(rsvpId: GuestRsvpId): void {
    this.replies.delete(rsvpId)
    for (const [id, row] of this.rows) if (row.rsvpId === rsvpId) this.rows.delete(id)
  }

  /** When the mail was noted, or `undefined`. For a test to look at. */
  notedAt(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Date | undefined {
    return this.rows.get(rowKey(rsvpId, kind, key))?.sentAt ?? undefined
  }

  async note(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
    outcome: GuestMailOutcome,
  ): Promise<boolean> {
    assertKnown(kind)
    return this.settle(rsvpId, eventId, kind, key, at, outcome, false)
  }

  async claim(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
  ): Promise<boolean> {
    assertKnown(kind)
    return this.settle(rsvpId, eventId, kind, key, at, 'skipped', true)
  }

  async confirmSent(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean> {
    const id = rowKey(rsvpId, kind, key)
    const held = this.rows.get(id)
    if (held === undefined || held.sentAt === null || held.outcome !== 'skipped') return false
    this.rows.set(id, { ...held, outcome: 'sent' })
    return true
  }

  private settle(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    at: Date,
    outcome: GuestMailOutcome,
    needsAddress: boolean,
  ): boolean {
    if (this.replies.get(rsvpId) !== eventId) return false
    if (needsAddress) {
      if (this.contacts === undefined) throw new Error('no contact store linked')
      if (!this.contacts.has(rsvpId)) return false
    }
    const id = rowKey(rsvpId, kind, key)
    const held = this.rows.get(id)
    if (held?.sentAt != null) return false
    this.rows.set(id, {
      rsvpId,
      eventId,
      kind,
      key,
      dueUntil: held?.dueUntil ?? null,
      sentAt: at,
      outcome,
    })
    this.noted.push({ rsvpId, kind, key })
    return true
  }

  async enqueue(
    rsvpId: GuestRsvpId,
    eventId: EventId,
    kind: GuestMailKind,
    key: string,
    dueUntil: Date,
  ): Promise<boolean> {
    assertKnown(kind)
    if (this.replies.get(rsvpId) !== eventId) return false
    const id = rowKey(rsvpId, kind, key)
    if (this.rows.has(id)) return false
    this.rows.set(id, { rsvpId, eventId, kind, key, dueUntil, sentAt: null, outcome: null })
    return true
  }

  async isSettled(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean> {
    return this.rows.get(rowKey(rsvpId, kind, key))?.sentAt != null
  }

  async hasSent(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean> {
    return this.rows.get(rowKey(rsvpId, kind, key))?.outcome === 'sent'
  }

  async pending(now: Date, limit: number, offset = 0): Promise<readonly PendingGuestMail[]> {
    return [...this.rows.values()]
      .filter((row) => row.sentAt === null && row.dueUntil !== null && row.dueUntil >= now)
      .sort(
        (a, b) =>
          (a.dueUntil as Date).getTime() - (b.dueUntil as Date).getTime() ||
          (rowKey(a.rsvpId, a.kind, a.key) < rowKey(b.rsvpId, b.kind, b.key) ? -1 : 1),
      )
      .slice(Math.max(0, offset), Math.max(0, offset) + Math.max(0, limit))
      .map((row) => ({
        rsvpId: row.rsvpId,
        eventId: row.eventId,
        kind: row.kind,
        key: row.key,
        dueUntil: row.dueUntil as Date,
      }))
  }

  async settleQueued(
    rsvpId: GuestRsvpId,
    kind: GuestMailKind,
    keyPrefix: string,
    exceptKey: string,
    at: Date,
  ): Promise<number> {
    let settled = 0
    for (const [id, row] of this.rows) {
      if (
        row.rsvpId === rsvpId &&
        row.kind === kind &&
        row.sentAt === null &&
        row.key.startsWith(keyPrefix) &&
        row.key !== exceptKey
      ) {
        this.rows.set(id, { ...row, sentAt: at, outcome: 'skipped' })
        settled += 1
      }
    }
    return settled
  }

  async hasSentWithPrefix(
    rsvpId: GuestRsvpId,
    kind: GuestMailKind,
    keyPrefix: string,
  ): Promise<boolean> {
    return [...this.rows.values()].some(
      (row) =>
        row.rsvpId === rsvpId &&
        row.kind === kind &&
        row.outcome === 'sent' &&
        row.key.startsWith(keyPrefix),
    )
  }

  async closeExpired(
    now: Date,
  ): Promise<readonly { readonly eventId: EventId; readonly closed: number }[]> {
    const counts = new Map<EventId, number>()
    for (const [id, row] of this.rows) {
      if (row.sentAt === null && row.dueUntil !== null && row.dueUntil < now) {
        this.rows.set(id, { ...row, sentAt: now, outcome: 'skipped' })
        counts.set(row.eventId, (counts.get(row.eventId) ?? 0) + 1)
      }
    }
    return [...counts].map(([eventId, closed]) => ({ eventId, closed }))
  }
}
