import { AuditEntry } from '../../../domain/audit/auditEntry'
import { galleryUrl } from '../../../domain/gallery/galleryUrl'
import { ShareLink } from '../../../domain/gallery/shareLink'
import { ShareLinkLifetime } from '../../../domain/gallery/shareLinkLifetime'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import { Password } from '../../../domain/users/password'
import type { PasswordHash } from '../../../domain/users/user'
import type { AuditRecorder } from '../../ports/auditLog'
import type { Clock } from '../../ports/clock'
import type { EventRepository } from '../../ports/eventRepository'
import type { GallerySigner } from '../../ports/gallerySigner'
import type { IdGenerator } from '../../ports/idGenerator'
import type { PasswordHasher } from '../../ports/passwordHasher'
import type { ShareLinkRepository } from '../../ports/shareLinkRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { GuestAlbumMails } from '../guestMail/albumGuestMails'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * The host makes the link they will send after the event (docs/ROADMAP.md §4.1).
 *
 * **Owner only.** Sending the album to people outside the room is a decision about the
 * whole event, the same grant as its settings and its join code — a moderator handed a
 * laptop for the evening cannot publish the photographs to the internet.
 *
 * **Making a link replaces the current one, in the same transaction.** One link per
 * event keeps the host's mental model to one sentence — "the link I sent" — and it is the
 * lever for a link that has gone further than meant: make a new one, and the old one
 * stops opening at that instant.
 *
 * **Any status.** A link is about the album, and the album outlives the evening: a host
 * archives the event and *then* sends the photographs, which is the likeliest order of
 * all. Nothing about uploads, the wall or moderation is touched by a link existing.
 *
 * **One round of mails at a time per event**: while the guests' mails of the previous link are leaving, a new link is
 * `409 shareLink.mailing` (the numbers of one link would otherwise mix with another's).
 *
 * The token is returned **once**, here, and never again: only its digest is stored, so the
 * console cannot show it a second time. A host who loses it makes a new one.
 */

export interface CreateShareLinkInput {
  readonly eventId: EventId
  readonly actorId: UserId
  /** Whole days. Absent (or `null`) is the default month. */
  readonly lifetimeDays?: number | null
  /** Absent, `null` or empty is "no password". */
  readonly password?: string | null
  /** Also mail the link to the guests who gave an address (spec 45, G7). Absent is no. */
  readonly mailGuests?: boolean
}

export interface CreatedShareLink {
  readonly link: ShareLink
  /** The secret for the URL. The only time it exists outside the host's message. */
  readonly token: string
  /** Set when the host asked to mail the guests: how many the round is written to (it leaves in the background). */
  readonly guestMail: { readonly sending: number; readonly degraded: boolean } | null
}

export interface CreateShareLinkDeps {
  readonly events: EventRepository
  readonly shareLinks: ShareLinkRepository
  readonly memberships: MembershipRepository
  readonly hasher: PasswordHasher
  readonly signer: GallerySigner
  readonly ids: IdGenerator
  readonly clock: Clock
  readonly audit: AuditRecorder
  readonly albumMails: Pick<GuestAlbumMails, 'plan' | 'busy'>
  /** The configured origin, without a trailing slash. */
  readonly publicUrl: string
}

export type CreateShareLink = (
  input: CreateShareLinkInput,
) => Promise<Result<CreatedShareLink, DomainError>>

export const makeCreateShareLink =
  ({
    events,
    shareLinks,
    memberships,
    hasher,
    signer,
    ids,
    clock,
    audit,
    albumMails,
    publicUrl,
  }: CreateShareLinkDeps): CreateShareLink =>
  async ({ eventId, actorId, lifetimeDays, password, mailGuests }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    if (albumMails.busy(eventId)) return err(DomainError.conflict('shareLink.mailing'))

    const lifetime = ShareLinkLifetime.create(lifetimeDays ?? undefined)
    if (!lifetime.ok) return lifetime

    let passwordHash: PasswordHash | null = null
    if (password !== undefined && password !== null && password !== '') {
      // The account policy, and the account hasher: a gallery password protects a family's
      // photographs from whoever the link was forwarded to, which is no smaller a thing
      // than a moderator's login. The event's name is refused as a password for the reason
      // an account's email is.
      const parsed = Password.create(password, { displayName: event.name.value })
      if (!parsed.ok) return parsed
      passwordHash = await hasher.hash(parsed.value)
    }

    const minted = signer.mintToken()
    const now = clock.now()
    const link = ShareLink.create(
      {
        eventId,
        tokenDigest: minted.digest,
        passwordHash,
        createdBy: actorId,
        lifetime: lifetime.value,
      },
      ids.shareLinkId(),
      now,
    )
    if (!link.ok) return link

    // G7: the plain link is in this request and nowhere else, so the mails are planned here and leave in the background,
    // once the link exists. The audit line comes first: an act the log cannot take changes nothing.
    let guestMail: CreatedShareLink['guestMail'] = null
    let start: () => void = () => undefined
    /** What gives the event's place back: nothing unless a round was planned. */
    const places: (() => void)[] = []
    const release = (): void => places.forEach((give) => give())
    if (mailGuests === true) {
      const planned = await albumMails.plan(event, {
        linkId: link.value.id,
        galleryUrl: galleryUrl(publicUrl, minted.token),
        expiresAt: link.value.expiresAt,
        protectedByPassword: link.value.requiresPassword,
        at: now,
      })
      places.push(planned.release)
      if (planned.busy) return err(DomainError.conflict('shareLink.mailing'))
      if (planned.count > 0) {
        const line = AuditEntry.create({
          at: now,
          actor: { kind: 'member', userId: actorId },
          action: 'event.albumMailed',
          subject: { type: 'event', id: event.id },
          clientId: event.clientId,
          details: { planned: planned.count },
        })
        if (!line.ok) {
          release()
          return line
        }
        // Audit before act, on purpose: an act the log cannot take changes nothing. The line therefore says what was
        // planned; if the link cannot be saved after it, the line stands for a round that never started.
        try {
          await audit.record(line.value)
        } catch (error) {
          release()
          throw error
        }
        start = planned.start
      }
      guestMail = { sending: planned.count, degraded: planned.degraded }
    }

    try {
      await shareLinks.replaceCurrent(link.value, now)
    } catch (error) {
      release()
      throw error
    }
    start()

    return ok({ link: link.value, token: minted.token, guestMail })
  }
