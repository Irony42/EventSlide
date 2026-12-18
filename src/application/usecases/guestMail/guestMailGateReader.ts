import type { EventId } from '../../../domain/shared/ids'
import type { ClientRepository } from '../../ports/clientRepository'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { GuestMailGateReader } from './guestMailGate'

/**
 * The facts `createGuestMailGate` asks for, read at every send (spec 45, ADR 0030): the event (which carries the
 * operator's take-down and its client's suspension), the invitation's own switch and cancellation, and the client,
 * for the "closing" fact (an erasure is scheduled). An event or an invitation that is gone reads as `null`: closed.
 */
export interface GuestMailGateReaderDeps {
  readonly events: Pick<EventRepository, 'findById'>
  readonly invites: Pick<GuestInviteRepository, 'findMailSettings'>
  readonly clients: Pick<ClientRepository, 'findById'>
}

export const makeGuestMailGateReader =
  ({ events, invites, clients }: GuestMailGateReaderDeps): GuestMailGateReader =>
  async (eventId: EventId) => {
    const event = await events.findById(eventId)
    const settings = await invites.findMailSettings(eventId)
    if (event === null || settings === null) return null
    const client = event.clientId === null ? null : await clients.findById(event.clientId)
    return {
      invitationSwitchOn: settings.guestMails,
      invitationCancelled: settings.cancelled,
      eventTakenDown: event.isTakenDown(),
      clientSuspended: event.isClientSuspended(),
      clientClosing: client !== null && client.isOffboarding(),
    }
  }
