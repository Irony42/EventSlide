import { parseGuestAddress } from '../../../domain/guestMail/guestAddress'
import { RECOVER_LINKS_MAX, RECOVER_TOKEN_TTL_MS } from '../../../domain/guestMail/guestMailLimits'
import { guestMailRecipients } from '../../../domain/guestMail/guestMailRecipients'
import { guestMail, guestMailBase } from '../../../domain/mail/guestMails'
import { DomainError } from '../../../domain/shared/errors'
import { asGuestHouseholdId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestContactRepository } from '../../ports/guestContactRepository'
import type { GuestHouseholdRepository } from '../../ports/guestHouseholdRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import type { SecretTokens } from '../../ports/secretTokens'
import { openPublicRsvp, type OpenedPublicRsvp } from '../guestRsvps/publicRsvpAccess'
import { guestMailLinks } from './guestReceipts'
import { deliverGuestMail, type GuestMailDeps } from './deliverGuestMail'

/**
 * G2, "Vous avez déjà répondu ? Recevoir mon lien" (spec 45, ADR 0030): a guest who lost their link types the address
 * they gave, and gets one mail.
 *
 * **{@link GuestRecover.request}** answers the same `ok` whatever the address is: one the event knows, one it does not,
 * one that is not an address, a honeypot's. The invitation's door is the only refusal (`404 guestInvite.notAvailable`,
 * the page's own: it says nothing about an address). Everything that depends on the address (the lookup, the counters,
 * the mail) runs **after** the answer, in a completion nobody awaits, so the time the call takes says nothing either.
 *
 * - **One mail** lists up to five links, one per reply that holds the address, oldest first. A reply of a household gets
 *   the household's own link (the household's devices share one key, there is nothing to renew); any other reply gets a
 *   **recovery link** (`#k=`) that works **one hour, once**.
 * - A recovery link is armed **right before the relay is asked** (`beforeSend`, so a mailed link is always armed) and
 *   taken back if the relay refuses; a request that the counters or the budget refused arms nothing. Links **add up**
 *   (three per reply, the oldest dropped): a new request never kills a link still valid, so a stranger who spends the
 *   address's three mails of the day cannot kill the link the guest holds. **Nothing changes for the guest until a link
 *   is opened**: the reply's own token keeps working until then.
 * - It goes through `deliverGuestMail` as `recover`: the gate, 3 a day for the address (and the 10 of any kind), 200 for
 *   the event, the guests' budget, the claim. Each request is its own mail (`recover@<nonce>`), carried by the first
 *   reply's ledger row.
 *
 * **{@link GuestRecover.confirm}** opens a link: `404 rsvp.recoverExpired` for a link that is unknown, expired, already
 * opened or another event's, else a **new edit token** (the link consumed and the token rotated in one transaction) for the reply, given once. The old one stops that instant.
 * Reading and erasing one's own reply never end with the window, so neither does this.
 *
 * Nothing is logged with an address, a link or a token.
 */

export interface GuestRecoverDeps extends GuestMailDeps {
  readonly events: EventRepository
  readonly invites: Pick<GuestInviteRepository, 'findByToken' | 'findRsvpSettings'>
  readonly rsvps: Pick<GuestRsvpRepository, 'findById' | 'consumeRecoverAndRotate'>
  readonly households: Pick<GuestHouseholdRepository, 'findById'>
  readonly contacts: Pick<
    GuestContactRepository,
    'findByRsvp' | 'findByEmail' | 'armRecover' | 'disarmRecover'
  >
  readonly secrets: SecretTokens
  readonly clock: Clock
  /** The configured origin, without a trailing slash. */
  readonly publicUrl: string
}

export interface RecoverRequest {
  readonly token: unknown
  readonly email?: unknown
  /** The honeypot: a filled field is a script. It is answered like anyone and nothing is done. */
  readonly website?: unknown
}

export interface GuestRecover {
  request(input: RecoverRequest): Promise<Result<void, DomainError>>
  confirm(input: {
    readonly token: unknown
    readonly recoverToken: unknown
  }): Promise<Result<{ readonly editToken: string }, DomainError>>
  /** Resolves when every request started has finished (tests, shutdown). */
  idle(): Promise<void>
}

/** A recovery token is ours: 43 URL-safe characters. Anything much longer was not issued. */
const RECOVER_TOKEN_MAX = 128

const expired = (): DomainError => DomainError.notFound('rsvp.recoverExpired')

export const makeGuestRecover = (deps: GuestRecoverDeps): GuestRecover => {
  const inFlight = new Set<Promise<void>>()

  const complete = async (opened: OpenedPublicRsvp, address: string): Promise<void> => {
    try {
      const { event, invite } = opened
      const { startsAt } = opened.served.schedule
      const now = deps.clock.now()
      const pageUrl = `${deps.publicUrl}/i/${invite.token.value}`

      // Oldest first, at most five, and only replies this mail is written to.
      const replies = []
      for (const contact of await deps.contacts.findByEmail(event.id, address)) {
        if (replies.length === RECOVER_LINKS_MAX) break
        const rsvp = await deps.rsvps.findById(event.id, contact.rsvpId)
        if (rsvp !== null && guestMailRecipients('recover', rsvp)) replies.push(rsvp)
      }
      const carrier = replies[0]
      if (carrier === undefined) return

      const links: string[] = []
      const armed: { rsvpId: (typeof replies)[number]['id']; digest: string }[] = []
      for (const rsvp of replies) {
        const household =
          rsvp.householdId === null
            ? null
            : await deps.households.findById(event.id, asGuestHouseholdId(rsvp.householdId))
        if (household !== null) {
          links.push(`${pageUrl}#f=${household.token.toString()}`)
        } else {
          const minted = deps.secrets.mint()
          links.push(`${pageUrl}#k=${minted.token}`)
          armed.push({ rsvpId: rsvp.id, digest: minted.digest })
        }
      }

      await deliverGuestMail(deps, {
        eventId: event.id,
        rsvpId: carrier.id,
        kind: 'recover',
        // Each request is a mail of its own (the address's own ceiling bounds how many).
        key: `recover@${deps.secrets.mint().digest}`,
        fresh: true,
        quiet: false,
        now,
        // Armed right before the relay is asked, so a mailed link is always armed; a refused mail takes back only its
        // own links, and the ones mailed earlier stay (arming adds, up to three per reply).
        beforeSend: async () => {
          const expiresAt = new Date(now.getTime() + RECOVER_TOKEN_TTL_MS)
          for (const { rsvpId, digest } of armed) {
            await deps.contacts.armRecover(event.id, rsvpId, digest, expiresAt, now)
          }
        },
        afterNotSent: async () => {
          for (const { digest } of armed) await deps.contacts.disarmRecover(event.id, digest)
        },
        build: (to, contact) =>
          guestMail(to, {
            ...guestMailBase({
              content: invite.content,
              eventName: event.name.value,
              startsAt,
              links: guestMailLinks(deps.publicUrl, invite.token.value, contact.stopToken),
            }),
            kind: 'recover',
            links,
          }),
      })
    } catch (error) {
      // By name only: the message of a store may carry an address or a link.
      deps.logger.error('a recovery mail failed', {
        error: error instanceof Error ? error.name : 'unknown',
      })
    }
  }

  return {
    async request({ token, email, website }) {
      const opened = await openPublicRsvp(deps, token)
      if (!opened.ok) return opened
      const address = parseGuestAddress(email)
      // A honeypot, or something that is not an address: the same answer, and nothing is done.
      if (address.ok && !(typeof website === 'string' && website.length > 0)) {
        // After the answer: `setImmediate` runs once the caller has had its `ok` and the 202 is flushed, so not even
        // the first lookup is on the response's path (the time of the call says nothing about the address).
        const started: Promise<void> = new Promise<void>((resolve) => setImmediate(resolve))
          .then(() => complete(opened.value, address.value))
          .finally(() => inFlight.delete(started))
        inFlight.add(started)
      }
      return ok(undefined)
    },

    async confirm({ token, recoverToken }) {
      const opened = await openPublicRsvp(deps, token)
      if (!opened.ok) return opened
      if (
        typeof recoverToken !== 'string' ||
        recoverToken.length === 0 ||
        recoverToken.length > RECOVER_TOKEN_MAX
      ) {
        return err(expired())
      }
      const { event } = opened.value
      const minted = deps.secrets.mint()
      // One transaction: the link is consumed and the token rotated together, or neither (a reply that is gone consumes
      // nothing).
      const rsvpId = await deps.rsvps.consumeRecoverAndRotate(
        event.id,
        deps.secrets.digestOf(recoverToken),
        deps.clock.now(),
        minted.digest,
      )
      if (rsvpId === null) return err(expired())
      return ok({ editToken: minted.token })
    },

    async idle() {
      await Promise.all([...inFlight])
    },
  }
}
