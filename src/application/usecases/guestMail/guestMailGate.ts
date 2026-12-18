import { guestMailGateOpen, type GuestMailGateFacts } from '../../../domain/guestMail/guestMailGate'
import type { GuestMailKind } from '../../../domain/guestMail/guestMailKind'
import type { EventId } from '../../../domain/shared/ids'

/**
 * The facts of an event the gate reads, minus the feature switch (which is configuration). `null` for an event that
 * does not exist any more. The composition root builds it from the event, its invitation and its client.
 */
export type GuestMailGateReader = (
  eventId: EventId,
) => Promise<Omit<GuestMailGateFacts, 'featureOn'> | null>

/**
 * `GuestMailDeps.gate` (spec 45, ADR 0030): reads the facts **at every send** and applies `guestMailGateOpen`. With
 * `GUEST_MAILS` off it answers `false` without reading anything. An event that is gone is closed.
 */
export const createGuestMailGate =
  (featureOn: boolean, read: GuestMailGateReader) =>
  async (eventId: EventId, kind: GuestMailKind): Promise<boolean> => {
    if (!featureOn) return false
    const facts = await read(eventId)
    return facts !== null && guestMailGateOpen({ ...facts, featureOn }, kind)
  }
