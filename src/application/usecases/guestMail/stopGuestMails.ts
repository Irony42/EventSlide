import { ok, type Result } from '../../../domain/shared/result'
import type { DomainError } from '../../../domain/shared/errors'
import type { EventBus } from '../../ports/eventBus'
import type { GuestContactRepository } from '../../ports/guestContactRepository'
import { announceRsvpsChanged } from '../guestRsvps/rsvpAccess'

/**
 * "Ne plus recevoir" (spec 45): erases the address whose stop token this is, the reply stays. **Idempotent and
 * oracle-free**: a token that opens nothing (never issued, already used, an address changed since) is the same `ok` as
 * one that did, and the caller learns nothing. The credential is the token alone (it carries no event): all it can do
 * is erase one address. Only when something was erased is the host's page told (`rsvp.changed`, no content), so the
 * envelope goes.
 */
export interface StopGuestMailsDeps {
  readonly contacts: Pick<GuestContactRepository, 'removeByStopToken'>
  readonly bus: EventBus
}

export type StopGuestMails = (input: {
  readonly stopToken: unknown
}) => Promise<Result<void, DomainError>>

/** A stop token is ours: a URL-safe word of 128 characters at most. Anything else cannot have been issued. */
const STOP_TOKEN_SHAPE = /^[A-Za-z0-9_-]{1,128}$/

export const makeStopGuestMails =
  ({ contacts, bus }: StopGuestMailsDeps): StopGuestMails =>
  async ({ stopToken }) => {
    if (typeof stopToken === 'string' && STOP_TOKEN_SHAPE.test(stopToken)) {
      const erased = await contacts.removeByStopToken(stopToken)
      if (erased !== null) announceRsvpsChanged(bus, erased.eventId)
    }
    return ok(undefined)
  }
