import type { GuestMailKind } from './guestMailKind'

/**
 * What decides whether the box may write to the guests of an event at all, read at every send (spec 45, ADR 0030).
 * Plain facts: the application reads them from the event, its invitation and its client.
 */
export interface GuestMailGateFacts {
  /** `GUEST_MAILS=on`. */
  readonly featureOn: boolean
  /** The invitation's own switch (`guest_invites.guest_mails`): the host can turn the mails to guests off. */
  readonly invitationSwitchOn: boolean
  /** The invitation was cancelled (`guest_invites.cancelled_at` is set). */
  readonly invitationCancelled: boolean
  /** The operator took the event down (it ends every surface). */
  readonly eventTakenDown: boolean
  /** The client is suspended. */
  readonly clientSuspended: boolean
  /** The client is closing: its erasure is scheduled (`purgeAfter` is set). */
  readonly clientClosing: boolean
}

/** The two kinds a cancelled invitation still sends: the news that it is cancelled, and that it is back. */
const AFTER_CANCELLATION: ReadonlySet<GuestMailKind> = new Set(['cancelled', 'restored'])

/**
 * Whether a mail of this kind may go to a guest of the event now. **Every** condition must hold: the feature on, the
 * host's switch on, the event and its client neither taken down, suspended nor closing, and an invitation that was
 * cancelled sends only `cancelled` and `restored`. Anything that is not allowed is **settled without a mail**, so a
 * mail never waits for the gate to reopen.
 */
export const guestMailGateOpen = (facts: GuestMailGateFacts, kind: GuestMailKind): boolean =>
  facts.featureOn &&
  facts.invitationSwitchOn &&
  !facts.eventTakenDown &&
  !facts.clientSuspended &&
  !facts.clientClosing &&
  (!facts.invitationCancelled || AFTER_CANCELLATION.has(kind))
