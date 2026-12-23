import type { Event } from '../../../domain/events/event'
import type { EventSettingsPatch } from '../../../domain/events/eventSettings'
import { revealChangeViolation } from '../../../domain/events/eventRevealSettings'
import { can, minimumRoleFor, type EventRole } from '../../../domain/events/eventRole'
import { voiceSettingsViolation } from '../../../domain/events/eventGuestbookVoiceSettings'
import { mergeWallSettings } from '../../../domain/events/eventWallSettings'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, UserId } from '../../../domain/shared/ids'
import { err, ok, type Result } from '../../../domain/shared/result'
import { endMoment, wallRemoteAt } from '../../../domain/slideshow/wallRemote'
import type { Clock } from '../../ports/clock'
import type { ClientRepository } from '../../ports/clientRepository'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { MembershipRepository } from '../../ports/userRepository'
import type { WallRemoteRepository } from '../../ports/wallRemoteRepository'
import { ceilingsOf } from '../clients/clientContextOf'
import { requireEventRole, requireWritable } from '../shared/eventRole'

/**
 * The host changes the event's policy: moderation mode, captions, reactions,
 * self-delete window, retention, per-guest cap.
 *
 * Owner only. A moderator was handed a laptop to approve photos for the evening;
 * letting them turn moderation off, or set retention to a day, would make lending out
 * the console the same thing as handing over the event.
 */

export interface UpdateEventSettingsInput {
  readonly eventId: EventId
  readonly actorId: UserId
  /** Absent fields are left alone; `null` means "no limit". Two different intents. */
  readonly patch: EventSettingsPatch
}

export interface UpdateEventSettingsDeps {
  /** Stamps the mixed wall's anchor. */
  readonly clock: Clock
  readonly events: EventRepository
  /**
   * For the ceilings of the event's client (roadmap §10.5): `max_retention_days` and
   * `clips_allowed`. Read only for an event that has a client — see `clientContextOf`.
   */
  readonly clients: ClientRepository
  readonly memberships: MembershipRepository
  readonly bus: EventBus
  /**
   * The preparation checklist (spec 38): saving `moderation` or `reveal` is the host's word on
   * "who sees the photographs first", and ticks that line. Absent in a composition with no checklist.
   */
  readonly preparation?: Pick<PreparationRepository, 'acknowledge' | 'restate'>
  /**
   * The wall remote's state (spec 40): switching `wall.momentEnabled` off, or changing the ambiance
   * away from the playing moment's, **ends** the host's moment stored there, so switching back within
   * the moment's window does not bring it back halfway through. Absent in a composition with no wall remote.
   */
  readonly wallRemote?: Pick<WallRemoteRepository, 'find' | 'save'>
}

export type UpdateEventSettings = (
  input: UpdateEventSettingsInput,
) => Promise<Result<Event, DomainError>>

/**
 * The patch applied to one reading of the event: validated as a whole (so one field cannot be
 * persisted out of range while its neighbour is refused), the purge hold on the welcome message,
 * and the archived rule, which lives in the entity.
 */
const judge = (
  event: Event,
  patch: EventSettingsPatch,
  nowMs: number,
  actorRole: EventRole,
): Result<Event, DomainError> => {
  const settings = event.settings.with(withMixedAnchor(event, patch, nowMs))
  if (!settings.ok) return settings

  // How long the album is kept is the owner's alone (`setRetention`), yet it travels in the same patch as
  // the appearance a co-host may change. So the rule is on the **change**, not on the key: the settings
  // form sends the whole object back, and a co-host's every save carries the stored value, which passes.
  // Judged on the merged result, so an absent key, `null` and a number all mean what they will mean once stored.
  if (
    settings.value.retentionDays !== event.settings.retentionDays &&
    !can(actorRole, 'setRetention')
  ) {
    return err(
      DomainError.forbidden('auth.forbidden', { required: minimumRoleFor('setRetention') }),
    )
  }

  // The reveal hour is judged here and not in the settings: it needs the clock (spec 23 rules 3
  // and 4), and only when it changes, so the same form sent back whole passes.
  const revealRefusal = revealChangeViolation(
    event.settings.reveal,
    settings.value.reveal,
    new Date(nowMs),
  )
  if (revealRefusal !== null) return err(revealRefusal)
  // An opening time that has already passed is the secret lifted for good (spec 25, rule 10):
  // it cannot be moved into the future. It needs the clock and the stored value, so it is judged
  // here and not by the settings entity.
  const voice = voiceSettingsViolation(
    event.settings.guestbookVoice,
    settings.value.guestbookVoice,
    nowMs,
  )
  if (voice !== null) return err(voice)

  // A purge hold keeps evidence: changing or clearing the welcome message destroys the previous
  // text, so it is refused while the value changes (the same text sent back, as a full form does,
  // passes). Code `saveFailed`, never one that names the hold, like `venuePhoto.saveFailed`.
  if (event.isPurgeHeld() && settings.value.welcomeMessage !== event.settings.welcomeMessage) {
    return err(DomainError.unexpected('eventSettings.saveFailed'))
  }

  // The archived rule lives in the entity: an archived event is a record whose media may have
  // been tiered off, and it says so once for every kind of edit.
  return event.withSettings(settings.value)
}

/**
 * The mixed wall's phases restart when the host turns the mode on or changes a duration, so the
 * host who ticks the box sees the wall first. Any other save (a layout, a caption policy, the
 * same form sent back whole) leaves the anchor where it was and the rooms in step. The anchor is
 * the server's: a patch's own value is overwritten, and no route carries one.
 */
const withMixedAnchor = (
  event: Event,
  patch: EventSettingsPatch,
  nowMs: number,
): EventSettingsPatch => {
  const before = event.settings.wall
  const after = mergeWallSettings(before, patch.wall)
  const restarts =
    after.mixedEnabled &&
    (!before.mixedEnabled ||
      after.mixedWallSeconds !== before.mixedWallSeconds ||
      after.mixedSlideshowSeconds !== before.mixedSlideshowSeconds)
  return {
    ...patch,
    wall: { ...patch.wall, mixedAnchorMs: restarts ? nowMs : before.mixedAnchorMs },
  }
}

export const makeUpdateEventSettings =
  ({
    clock,
    events,
    clients,
    memberships,
    bus,
    preparation,
    wallRemote,
  }: UpdateEventSettingsDeps): UpdateEventSettings =>
  async ({ eventId, actorId, patch }) => {
    const event = await events.findById(eventId)
    if (event === null) return err(DomainError.notFound('event.notFound'))

    const allowed = await requireEventRole(memberships, eventId, actorId, 'manageEvent')
    if (!allowed.ok) return allowed

    const writable = requireWritable(event)
    if (!writable.ok) return writable

    // Judged on the entity read at the top, so the answers to a bad request come before the
    // awaits below, in the order they always did.
    const nowMs = clock.now().getTime()
    const judged = judge(event, patch, nowMs, allowed.value)
    if (!judged.ok) return judged

    // The client's ceilings (roadmap §10.5 / G2-05): the rule, and why it asks only of what this
    // save changes, are `ClientCeilings.settingsRefusal`'s.
    const ceilings = await ceilingsOf(clients, event)
    const refusal = ceilings?.settingsRefusal(event.settings, patch) ?? null
    if (refusal !== null) return err(refusal)

    // **Read again, and saved with no await between.** The copy read at the top is older than the
    // awaits above (the role, the client's ceilings), and `events.save` rewrites the whole row: saving
    // that copy would erase a logo a `setEventLogo` wrote in between. The patch is applied to the
    // fresh entity instead (the ceilings were judged on what this save changes, which is the same).
    const current = await events.findById(eventId)
    if (current === null) return err(DomainError.notFound('event.notFound'))
    const updated = judge(current, patch, nowMs, allowed.value)
    if (!updated.ok) return updated

    await events.save(updated.value)
    // The host chose who sees the photographs first (spec 38, line 2): the date of the agreement, kept once.
    // Only a value that actually changed is the host's word: a form that sends the whole settings back
    // (the custom ambiance page) carries the unchanged moderation and chose nothing.
    const before = current.settings
    const after = updated.value.settings
    if (
      after.moderation !== before.moderation ||
      JSON.stringify(after.reveal) !== JSON.stringify(before.reveal)
    ) {
      await preparation?.acknowledge(eventId, 'moderation', clock.now())
      // A real change makes the creation's own agreement the host's: no longer "set by the model" (spec 54, 5.14).
      await preparation?.restate(eventId, 'moderation', current.createdAt, clock.now())
    }
    // Moments switched off or on, or another ambiance worn: the host's moment stored by the remote is
    // over, not merely hidden. The readers hide it meanwhile (`momentShownFor`); ending it keeps it
    // from coming back halfway through when the host switches back within its window. Switched on,
    // nothing can be playing (a launch is refused while off), except a row stored before this rule.
    if (
      wallRemote !== undefined &&
      (before.wall.momentEnabled !== after.wall.momentEnabled ||
        before.theme.ambiance !== after.theme.ambiance)
    ) {
      const remote = await wallRemote.find(eventId)
      const playing = wallRemoteAt(remote, nowMs).moment
      if (playing !== null) {
        await wallRemote.save(eventId, endMoment(remote), clock.now())
        bus.publish({ type: 'wall.remoteChanged', eventId })
      }
    }
    bus.publish({ type: 'event.settingsChanged', eventId: updated.value.id })

    return ok(updated.value)
  }
