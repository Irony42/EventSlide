import { carriedOverSettings } from '../../../domain/events/eventDuplicate'
import type { Event } from '../../../domain/events/event'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { DEFAULT_RSVP_FORM, rsvpFormEquals } from '../../../domain/guestRsvps/rsvpForm'
import type { ContentHash } from '../../../domain/photos/contentHash'
import { EVENT_LOGO, VENUE_GROUND, type MediaVariant } from '../../../domain/photos/mediaVariant'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventMenuRepository } from '../../ports/eventMenuRepository'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestInviteRepository } from '../../ports/guestInviteRepository'
import type { IdGenerator } from '../../ports/idGenerator'
import type { Logger } from '../../ports/logger'
import type { MediaStore } from '../../ports/mediaStore'
import type { MissionRepository } from '../../ports/missionRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import { requireEventRole, requireWritable } from '../shared/eventRole'
import { mintGuestInviteToken } from '../guestInvites/guestInviteAccess'
import type { CreateEvent } from './createEvent'

/**
 * "Repartir d'une de vos soirées": the owner starts a new draft event from one of theirs.
 *
 * **Serves the host**, usually after a first evening or for a yearly party. Guests and the room
 * are untouched: the copy is a draft with a new join code and a new address, and nothing reaches a
 * wall until its host opens it.
 *
 * **Creation is not forked.** The settings are decided by `carriedOverSettings` (a pure table, one
 * decision per field) and handed to `createEvent` as `startFrom`, so the client's suspension,
 * membership, ceilings, quota, slug rules, join code and the atomic `createWithOwner` run exactly
 * as for any new event. This use case only does what `createEvent` must not know about: the order
 * of authorization, then the files, missions and invitation of the source.
 *
 * Authorization order, and why:
 *
 * 1. the source must exist (`404 event.notFound`);
 * 2. the caller must be its owner (`requireEventRole(..., 'duplicateEvent')`: a stranger is a 404, a
 *    moderator a 403), read from the membership **on this call**, never from a token;
 * 3. the source must be reachable (`requireWritable`: taken down is a 404, a suspended client a 403);
 * 4. only then `createEvent`, **for the source's client** (`clientId: source.clientId`): the copy
 *    cannot be attached to a client the caller no longer belongs to (`404 client.notFound`).
 *
 * It does **not** ask `requireEditable`: an archived evening is the main thing a host repeats.
 *
 * What is copied: the settings (see `eventDuplicate.ts`), the logo and venue photograph (bytes
 * first, under the **new** event's scope, then the row that names them), the missions (prompt,
 * scope, order; never a completion), the menu (spec 52), and the invitation's practical information and RSVP form
 * with a fresh token, switched off. What is never copied, and never read here: photographs, clips,
 * guests, reactions, the guestbook and its voices, RSVP replies and households, invitation tokens
 * and sends, share links, channel bindings, announcements, challenges, moderators, the schedule,
 * the preparation facts and the quota.
 *
 * **All or nothing, from the host's side.** If anything after the creation fails, the new event
 * and its files are deleted and the answer is `500 event.duplicateFailed`. The client's creation
 * counter (which never goes down, by design) and the creation rate limit have already counted the
 * attempt; that cost is accepted and documented in docs/SECURITY.md.
 */

export interface DuplicateEventInput {
  readonly sourceId: EventId
  readonly actorId: UserId
  readonly name: string
  readonly slug?: string
  readonly startsAt?: Date | null
  /** As on create: absent is `false`. */
  readonly startTimeKnown?: boolean
  /** Absent: the source's zone (spec 54), the copy being most often held in the same place. */
  readonly timeZone?: string | null
}

export interface DuplicateEventDeps {
  readonly events: EventRepository
  readonly memberships: MembershipRepository
  readonly createEvent: CreateEvent
  readonly media: MediaStore
  readonly missions: MissionRepository
  readonly guestInvites: GuestInviteRepository
  readonly menus: Pick<EventMenuRepository, 'find' | 'save'>
  readonly ids: IdGenerator
  readonly clock: Clock
  readonly logger: Logger
}

export type DuplicateEvent = (input: DuplicateEventInput) => Promise<Result<Event, DomainError>>

/**
 * A step that cannot fail on valid state: its refusal is thrown. After the event exists the one
 * catch below compensates it once; before, it is the defect it looks like.
 */
const mustBeOk = <T>(result: Result<T, DomainError>): T => {
  if (!result.ok) throw new Error(result.error.code)
  return result.value
}

export const makeDuplicateEvent =
  ({
    events,
    memberships,
    createEvent,
    media,
    missions,
    guestInvites,
    menus,
    ids,
    clock,
    logger,
  }: DuplicateEventDeps): DuplicateEvent =>
  async (input) => {
    const source = await events.findById(input.sourceId)
    if (source === null) return err(DomainError.notFound('event.notFound'))

    const role = await requireEventRole(memberships, source.id, input.actorId, 'duplicateEvent')
    if (!role.ok) return role

    const writable = requireWritable(source)
    if (!writable.ok) return writable

    // Stored settings came out of `EventSettings.restore`, so restoring them again cannot fail: if it
    // ever does, that is a defect to see as a 500, not an answer to give a host.
    const carried = mustBeOk(carriedOverSettings(source.settings))

    const created = await createEvent({
      ownerId: input.actorId,
      name: input.name,
      ...(input.slug === undefined ? {} : { slug: input.slug }),
      ...(input.startsAt === undefined ? {} : { startsAt: input.startsAt }),
      ...(input.startTimeKnown === undefined ? {} : { startTimeKnown: input.startTimeKnown }),
      timeZone: input.timeZone ?? source.timeZone,
      ...(source.clientId === null ? {} : { clientId: source.clientId }),
      startFrom: carried,
    })
    if (!created.ok) return created
    const copy = created.value

    /** One file, from the source's scope into the copy's. A file that is gone is a copy without it. */
    const copyFile = async (
      hash: ContentHash | null,
      variant: MediaVariant,
    ): Promise<ContentHash | null> => {
      if (hash === null) return null
      const bytes = await media.read(source.id, hash, variant)
      if (bytes === null) {
        logger.warn('a file named by the source event is missing; the copy goes without it', {
          eventId: source.id,
          variant,
        })
        return null
      }
      await media.put(copy.id, hash, variant, bytes)
      return hash
    }

    try {
      // Bytes first, row second: a row never names a file that is not on disk.
      const logo = await copyFile(source.settings.logo, EVENT_LOGO)
      const venuePhoto = await copyFile(source.settings.venuePhoto, VENUE_GROUND)
      let result = copy
      if (logo !== null || venuePhoto !== null) {
        // `copy` is what `createEvent` just stored and nobody else has the address yet, so there is no
        // newer row to re-read (as `setEventLogo` must). One save, after the bytes are on disk.
        result = mustBeOk(
          copy.withSettings(copy.settings.withLogo(logo).withVenuePhoto(venuePhoto)),
        )
        await events.save(result)
      }

      for (const { mission } of await missions.listWithProgress(source.id)) {
        await missions.save(mission.copyTo(copy.id, ids.missionId()))
      }

      // The menu (spec 52) goes with the evening, shown or not as it was; it has its own row, so it is
      // carried whether or not an invitation exists. Erased with the copy if a later step fails.
      const menu = await menus.find(source.id)
      if (menu !== null) await menus.save(copy.id, menu, clock.now())

      const invite = await guestInvites.findByEvent(source.id)
      if (invite !== null) {
        // A row with no settings reads as the default form: nothing the host edited.
        const form = (await guestInvites.findRsvpSettings(source.id))?.form ?? DEFAULT_RSVP_FORM
        const practicalInfo = invite.content.practicalInfo
        const formEdited = !rsvpFormEquals(form, DEFAULT_RSVP_FORM)
        if (practicalInfo.length > 0 || formEdited) {
          const now = clock.now()
          const token = mustBeOk(mintGuestInviteToken(ids))
          const blank = GuestInvite.blank(copy.id, token, invite.content.language, now, copy.date)
          await guestInvites.create(mustBeOk(blank.withContent({ practicalInfo }, now)))
          // Switched off, with no deadline or closing: the host sets those on the new evening. The
          // date is the copy's own.
          await guestInvites.saveRsvpSettings(copy.id, {
            enabled: false,
            deadline: null,
            closedAt: null,
            form,
          })
        }
      }

      return ok(result)
    } catch (cause) {
      logger.error('could not finish copying an event; removing the new one', {
        sourceId: source.id,
        eventId: copy.id,
        cause: String(cause),
      })
      // Best effort, and each half on its own: a failed delete must not skip the other.
      await events.delete(copy.id).catch((failure: unknown) => {
        logger.error('could not remove the half-copied event', {
          eventId: copy.id,
          cause: String(failure),
        })
      })
      await media.deleteEvent(copy.id).catch((failure: unknown) => {
        logger.error('could not remove the half-copied event files', {
          eventId: copy.id,
          cause: String(failure),
        })
      })
      return err(DomainError.unexpected('event.duplicateFailed'))
    }
  }
