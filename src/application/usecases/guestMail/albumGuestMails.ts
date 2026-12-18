import type { Event } from '../../../domain/events/event'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { guestMail, guestMailBase, guestMailDayIn } from '../../../domain/mail/guestMails'
import type { EventId, GuestRsvpId, ShareLinkId } from '../../../domain/shared/ids'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import { albumKey, albumUnsentKey } from './albumKeys'
import {
  groupRecipients,
  sendGroup,
  type GroupRecipient,
  type GroupedMailDeps,
} from './groupedGuestMail'
import { guestMailLinks } from './guestReceipts'

/**
 * **G7, "the photos are online"** (spec 45, sections 3.1 and 5): the gallery link, mailed to the guests who gave an
 * address, **in the request that makes the link**.
 *
 * - **The link is a capability and exists in clear only in that request.** It is handed to {@link GuestAlbumMails.plan},
 *   held by the attempt that follows and by nothing else: never stored, never logged (`deliverGuestMail` logs by code), and
 *   built into the mail text only. Hence **no retry**: what the day's budget or a ceiling holds, or the relay refuses, is
 *   settled and counted as unsent for that link; a new link reaches those guests again.
 * - **Keyed by the link's id** (`album@<linkId>`, `album-unsent@<linkId>`), never by the day nor the token. The audience of
 *   a link is the replies that say `yes` or `maybe`, still kept, with an address and **not yet attempted for this link**,
 *   **one mail per address** (two replies sharing an address are written to once). A reply the host typed has no address.
 *   The gate is `deliverGuestMail`'s, so a cancelled invitation, a box without the feature, a switched-off invitation, a
 *   taken-down event or a suspended client writes to nobody.
 * - **One round at a time per event.** `plan` takes the event's place at once (before anything is awaited), and the place is
 *   given back when the round ends or is abandoned: a second link made meanwhile is told `busy`, so the numbers of a link
 *   are never mixed with another's.
 * - **By batches of ten** (`sendGroup`), the host's act itself so no quiet hours; the budget spent stops the rest. The
 *   ledger is read once per question (the replies already attempted, the counts), never once per recipient.
 * - **Told to the host**: `{ planned, sent, unsent, done }` for the current link: how many guests were attempted, how many
 *   mails left, how many did not, and whether the round is over. Numbers only.
 */

export interface AlbumMailsDeps extends GroupedMailDeps {
  readonly invites: Pick<GuestInviteRepository, 'findByEvent'>
  /** The configured origin, without a trailing slash. */
  readonly publicUrl: string
}

export interface AlbumMailRound {
  /** The id of the link the mails are about: the ledger key. */
  readonly linkId: ShareLinkId
  /** The link to send, plain: it lives in this closure and nowhere else. */
  readonly galleryUrl: string
  readonly expiresAt: Date
  readonly protectedByPassword: boolean
  readonly at: Date
}

/** How the round of a link stands. */
export interface AlbumRound {
  /** The guests attempted (in flight: the guests the round writes to). */
  readonly planned: number
  /** Mails the relay took. */
  readonly sent: number
  /** Guests the budget, a ceiling or the relay kept the mail from. */
  readonly unsent: number
  /** No round of this event is in flight. */
  readonly done: boolean
}

export interface AlbumForecast {
  /** Guests a new link would write to now; 0 when the box would write to nobody. */
  readonly audience: number
  /** The current link's round, or `null` when it has none. */
  readonly round: AlbumRound | null
}

export interface PlannedAlbumMails {
  /** How many guests the round will write to. */
  readonly count: number
  /** Another round of this event is in flight: nothing was planned. */
  readonly busy: boolean
  /** Planning failed (logged by code): nobody is written to, and the host is told neutrally. */
  readonly degraded: boolean
  /** Starts the sending in the background; never throws, never awaited by the host's request. */
  readonly start: () => void
  /** Gives the event's place back when the round will not start (the link could not be made). Idempotent. */
  readonly release: () => void
}

export interface GuestAlbumMails {
  /** Whether a round of this event is in flight (or about to start). */
  busy(eventId: EventId): boolean
  /** The audience now (when asked) and the current link's round; nobody on failure (the panel is a courtesy). */
  forecast(event: Event, linkId: ShareLinkId | null, withAudience: boolean): Promise<AlbumForecast>
  /** Reads the audience once and takes the event's place; `start` sends. Called before the link exists. Never throws. */
  plan(event: Event, round: AlbumMailRound): Promise<PlannedAlbumMails>
  /** Resolves when every round started has finished (tests, shutdown). */
  idle(): Promise<void>
}

const NOBODY: AlbumForecast = { audience: 0, round: null }

export const makeGuestAlbumMails = (deps: AlbumMailsDeps): GuestAlbumMails => {
  /** The events whose round is planned or in flight, with the guests it writes to. */
  const active = new Map<EventId, { planned: number }>()
  const running = new Set<Promise<void>>()

  /** The invitation when this box may write an album mail for the event now, else null. */
  const writable = async (event: Event): Promise<GuestInvite | null> => {
    if (!deps.mailer.canDeliver) return null
    const invite = await deps.invites.findByEvent(event.id)
    if (invite === null || !invite.enabled) return null
    return (await deps.gate(event.id, 'album')) ? invite : null
  }

  /** The replies written to: `yes` and `maybe` with an address, one per address (the oldest reply). */
  const audienceOf = async (event: Event): Promise<readonly GroupRecipient[]> => {
    const seen = new Set<string>()
    return (await groupRecipients(deps, event.id, 'album')).filter(({ contact }) => {
      if (seen.has(contact.email)) return false
      seen.add(contact.email)
      return true
    })
  }

  const unsentOf = async (eventId: EventId, linkId: ShareLinkId): Promise<number> =>
    (await deps.ledger.countByKey(eventId, 'album', albumUnsentKey(linkId))).skipped

  return {
    busy: (eventId) => active.has(eventId),

    async forecast(event, linkId, withAudience) {
      try {
        const invite = await writable(event)
        if (invite === null) return NOBODY
        const audience = withAudience ? (await audienceOf(event)).length : 0
        if (linkId === null) return { audience, round: null }
        const sent = (await deps.ledger.countByKey(event.id, 'album', albumKey(linkId))).sent
        const unsent = await unsentOf(event.id, linkId)
        const slot = active.get(event.id)
        if (slot === undefined && sent + unsent === 0) return { audience, round: null }
        return {
          audience,
          round: {
            planned: slot?.planned ?? sent + unsent,
            sent,
            unsent,
            done: slot === undefined,
          },
        }
      } catch (error) {
        deps.logger.warn('the album mails state could not be read', {
          eventId: event.id,
          error: error instanceof Error ? error.name : 'unknown',
        })
        return NOBODY
      }
    },

    async plan(event, round) {
      const none = { count: 0, busy: false, degraded: false, start: () => undefined }
      let started = false
      const slot = { planned: 0 }
      /** Gives the place back, if it is still this round's. */
      const give = (): void => {
        if (active.get(event.id) === slot) active.delete(event.id)
      }
      const release = (): void => {
        if (!started) give()
      }
      // The place is taken before anything is awaited: two links made back to back cannot both plan.
      if (active.has(event.id)) return { ...none, busy: true, release }
      active.set(event.id, slot)
      try {
        const invite = await writable(event)
        const everyone = invite === null ? [] : await audienceOf(event)
        const key = albumKey(round.linkId)
        const unsentKey = albumUnsentKey(round.linkId)
        // A fresh link has attempted nobody; the read keeps the rule true for any key it is handed.
        const settled = new Set([
          ...(await deps.ledger.settledRsvps(event.id, 'album', key)),
          ...(await deps.ledger.settledRsvps(event.id, 'album', unsentKey)),
        ])
        const recipients = everyone.filter(({ rsvp }) => !settled.has(rsvp.id))
        if (invite === null || recipients.length === 0) {
          give()
          return { ...none, release }
        }
        slot.planned = recipients.length
        const { at } = round
        // The closing day where the party is, not in UTC.
        const endsOn = guestMailDayIn(
          round.expiresAt,
          invite.content.timeZone,
          invite.content.language,
        )
        const run = async (): Promise<void> => {
          const result = await sendGroup(deps, {
            eventId: event.id,
            kind: 'album',
            key,
            recipients,
            now: at,
            noneSettled: true,
            build: (to, contact) =>
              guestMail(to, {
                ...guestMailBase({
                  content: invite.content,
                  eventName: event.name.value,
                  // The mail does not say when the party is: the start is only the base's, never printed.
                  startsAt: invite.content.startsAt ?? at,
                  links: guestMailLinks(deps.publicUrl, invite.token.value, contact.stopToken),
                }),
                kind: 'album',
                galleryUrl: round.galleryUrl,
                endsOn,
                protectedByPassword: round.protectedByPassword,
              }),
          })
          // Never retried: the guests the day's budget or a ceiling held, or whose mail the relay refused, are the
          // ones the host is told did not get it.
          const unsent: GuestRsvpId[] = [...result.heldRsvps, ...result.refusedRsvps]
          for (const rsvpId of unsent) {
            await deps.ledger.note(rsvpId, event.id, 'album', unsentKey, at, 'skipped')
          }
        }
        const start = (): void => {
          if (started) return
          started = true
          const task = run()
            .catch((error: unknown) => {
              deps.logger.error('the album mails failed', {
                eventId: event.id,
                error: error instanceof Error ? error.name : 'unknown',
              })
            })
            .finally(() => {
              running.delete(task)
              give()
            })
          running.add(task)
        }
        return { count: recipients.length, busy: false, degraded: false, start, release }
      } catch (error) {
        give()
        deps.logger.warn('the album mails could not be planned', {
          eventId: event.id,
          error: error instanceof Error ? error.name : 'unknown',
        })
        return { ...none, degraded: true, release }
      }
    },

    async idle() {
      await Promise.all([...running])
    },
  }
}
