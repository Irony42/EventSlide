import { isGuestMailKind, type GuestMailKind } from '../../domain/guestMail/guestMailKind'
import type { EventId, GuestRsvpId } from '../../domain/shared/ids'
import type { GuestMailLedger, PendingGuestMail } from '../ports/guestMailLedger'

interface Row {
  readonly rsvpId: GuestRsvpId
  readonly eventId: EventId
  readonly kind: GuestMailKind
  readonly key: string
  readonly dueUntil: Date | null
  readonly sentAt: Date | null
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
  ): Promise<boolean> {
    assertKnown(kind)
    if (this.replies.get(rsvpId) !== eventId) return false
    const id = rowKey(rsvpId, kind, key)
    const held = this.rows.get(id)
    if (held?.sentAt != null) return false
    this.rows.set(id, { rsvpId, eventId, kind, key, dueUntil: held?.dueUntil ?? null, sentAt: at })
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
    this.rows.set(id, { rsvpId, eventId, kind, key, dueUntil, sentAt: null })
    return true
  }

  async hasSent(rsvpId: GuestRsvpId, kind: GuestMailKind, key: string): Promise<boolean> {
    return this.rows.get(rowKey(rsvpId, kind, key))?.sentAt != null
  }

  async pending(now: Date, limit: number): Promise<readonly PendingGuestMail[]> {
    return [...this.rows.values()]
      .filter((row) => row.sentAt === null && row.dueUntil !== null && row.dueUntil >= now)
      .sort(
        (a, b) =>
          (a.dueUntil as Date).getTime() - (b.dueUntil as Date).getTime() ||
          (rowKey(a.rsvpId, a.kind, a.key) < rowKey(b.rsvpId, b.kind, b.key) ? -1 : 1),
      )
      .slice(0, Math.max(0, limit))
      .map((row) => ({
        rsvpId: row.rsvpId,
        eventId: row.eventId,
        kind: row.kind,
        key: row.key,
        dueUntil: row.dueUntil as Date,
      }))
  }

  async closeExpired(now: Date): Promise<number> {
    let closed = 0
    for (const [id, row] of this.rows) {
      if (row.sentAt === null && row.dueUntil !== null && row.dueUntil < now) {
        this.rows.set(id, { ...row, sentAt: now })
        closed += 1
      }
    }
    return closed
  }
}
