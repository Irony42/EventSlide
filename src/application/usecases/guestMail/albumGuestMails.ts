import type { Event } from '../../../domain/events/event'
import type { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { guestMail, guestMailBase, guestMailDay } from '../../../domain/mail/guestMails'
import type { GuestRsvpId } from '../../../domain/shared/ids'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import { ALBUM_KEY_PREFIX, albumKey, albumUnsentKey } from './albumKeys'
import { groupRecipients, sendGroup, type GroupedMailDeps } from './groupedGuestMail'
import { guestMailLinks } from './guestReceipts'

/**
 * **G7, "the photos are online"** (spec 45, sections 3.1 and 5): the gallery link, mailed to the guests who gave an
 * address, **in the request that makes the link**.
 *
 * - **The link is a capability and exists in clear only in that request.** It is handed to {@link GuestAlbumMails.plan},
 *   held by the attempt that follows and by nothing else: never stored, never logged (`deliverGuestMail` logs by code), and
 *   built into the mail text only. Hence **no retry**: what the day's budget or a ceiling holds, or the relay refuses, is
 *   settled and counted as unsent for the host, who makes a new link tomorrow to reach those guests.
 * - **Recipients**: the replies that say `yes` or `maybe`, still kept, with an address, **that never received an album
 *   mail** (a sent row under any `album@` key). A reply the host typed has no address. The gate is `deliverGuestMail`'s, so
 *   a cancelled invitation, a box without the feature, a switched-off invitation, a taken-down event or a suspended client
 *   writes to nobody.
 * - **By batches of ten** (`sendGroup`), the host's act itself so no quiet hours; the budget spent stops the rest.
 * - **Told to the host**: `{ audience, sent, unsent }`: how many would be written to now, and for the round of the current
 *   link's creation day how many left and how many did not. Numbers only.
 */

export interface AlbumMailsDeps extends GroupedMailDeps {
  readonly invites: Pick<GuestInviteRepository, 'findByEvent'>
  /** The configured origin, without a trailing slash. */
  readonly publicUrl: string
}

export interface AlbumMailRound {
  /** The link to send, plain: it lives in this closure and nowhere else. */
  readonly galleryUrl: string
  readonly expiresAt: Date
  readonly protectedByPassword: boolean
  readonly at: Date
}

export interface AlbumForecast {
  /** Guests the next mail round would write to. */
  readonly audience: number
  /** Mails of the round of the current link's day that the relay took. */
  readonly sent: number
  /** Guests of that round the budget, a ceiling or the relay kept the mail from. */
  readonly unsent: number
}

export interface PlannedAlbumMails {
  /** How many guests the round will write to. */
  readonly count: number
  /** Starts the sending in the background; never throws, never awaited by the host's request. */
  readonly start: () => void
}

export interface GuestAlbumMails {
  /** The audience now and the last round's numbers; zeros when anything fails (the panel is a courtesy). */
  forecast(event: Event, linkMadeAt: Date | null): Promise<AlbumForecast>
  /** Reads the audience once; `start` sends. Called after the link was made. Never throws: nobody on failure. */
  plan(event: Event, round: AlbumMailRound): Promise<PlannedAlbumMails>
  /** Resolves when every round started has finished (tests, shutdown). */
  idle(): Promise<void>
}

const NOBODY: AlbumForecast = { audience: 0, sent: 0, unsent: 0 }

export const makeGuestAlbumMails = (deps: AlbumMailsDeps): GuestAlbumMails => {
  const inFlight = new Set<Promise<void>>()

  /** The invitation when this box may write an album mail for the event now, else null. */
  const writable = async (event: Event): Promise<GuestInvite | null> => {
    if (!deps.mailer.canDeliver) return null
    const invite = await deps.invites.findByEvent(event.id)
    if (invite === null || !invite.enabled) return null
    return (await deps.gate(event.id, 'album')) ? invite : null
  }

  /** The replies written to: `yes` and `maybe` with an address, who never got an album mail. */
  const audienceOf = async (event: Event) => {
    const served: Awaited<ReturnType<typeof groupRecipients>>[number][] = []
    for (const recipient of await groupRecipients(deps, event.id, 'album')) {
      if (!(await deps.ledger.hasSentWithPrefix(recipient.rsvp.id, 'album', ALBUM_KEY_PREFIX))) {
        served.push(recipient)
      }
    }
    return served
  }

  return {
    async forecast(event, linkMadeAt) {
      try {
        const invite = await writable(event)
        if (invite === null) return NOBODY
        const audience = (await audienceOf(event)).length
        if (linkMadeAt === null) return { audience, sent: 0, unsent: 0 }
        const sent = await deps.ledger.countByKey(event.id, 'album', albumKey(linkMadeAt))
        const unsent = await deps.ledger.countByKey(event.id, 'album', albumUnsentKey(linkMadeAt))
        return { audience, sent: sent.sent, unsent: unsent.skipped }
      } catch {
        return NOBODY
      }
    },

    async plan(event, round) {
      const none: PlannedAlbumMails = { count: 0, start: () => undefined }
      try {
        const invite = await writable(event)
        if (invite === null) return none
        const recipients = await audienceOf(event)
        if (recipients.length === 0) return none
        const { at } = round
        const key = albumKey(at)
        const endsOn = guestMailDay(
          round.expiresAt.toISOString().slice(0, 10),
          invite.content.language,
        )
        const run = async (): Promise<void> => {
          const result = await sendGroup(deps, {
            eventId: event.id,
            kind: 'album',
            key,
            recipients,
            now: at,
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
            await deps.ledger.note(rsvpId, event.id, 'album', albumUnsentKey(at), at, 'skipped')
          }
        }
        const start = (): void => {
          const started = run()
            .catch((error: unknown) => {
              deps.logger.error('the album mails failed', {
                eventId: event.id,
                error: error instanceof Error ? error.name : 'unknown',
              })
            })
            .finally(() => inFlight.delete(started))
          inFlight.add(started)
        }
        return { count: recipients.length, start }
      } catch {
        return none
      }
    },

    async idle() {
      await Promise.all([...inFlight])
    },
  }
}
