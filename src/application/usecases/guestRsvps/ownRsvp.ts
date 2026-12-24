import { secondsUntilNextUtcDay } from '../../../domain/guestMail/guestMailLimits'
import type { Event } from '../../../domain/events/event'
import {
  formForHousehold,
  householdReply,
  type GuestHousehold,
} from '../../../domain/guestRsvps/household'
import {
  parseRsvpInput,
  retainExtras,
  type GuestRsvp,
  type RawRsvpInput,
} from '../../../domain/guestRsvps/rsvp'
import { asGuestHouseholdId } from '../../../domain/shared/ids'
import { DomainError } from '../../../domain/shared/errors'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import type { SecretTokens } from '../../ports/secretTokens'
import type { GuestHouseholdRepository } from '../../ports/guestHouseholdRepository'
import {
  findHouseholdByLink,
  findOwnRsvp,
  openPublicRsvp,
  requireWritable,
  stateOfOpened,
  type PublicRsvpDeps,
} from './publicRsvpAccess'
import type { InvalidateBook } from '../book/invalidateAlbumBook'
import type { InvalidateExport } from '../exports/invalidateAlbumExport'
import { afterNotesErased, beforeNotesErased } from './absentNoteErasure'
import { announceRsvpsChanged } from './rsvpAccess'
import { askContact, type GuestMailReceipts } from '../guestMail/guestReceipts'

/**
 * A guest reads, changes and deletes **their own** reply with the token they were given (spec 30,
 * section 4.3), the page's door first (`404 guestInvite.notAvailable`) and then the token, bound
 * to this event (`404 rsvp.notFound`).
 *
 * - **Read and delete: always, for as long as the invitation page is served** (an `over` page
 *   included): the right to erase one's own reply does not end with the window or with the party.
 * - **Change: only while the window is open** (`409 rsvp.closed` / `409 rsvp.off`).
 *
 * **With a household's link** (`householdToken`, lot 3) the same three acts are the household's, on
 * its **one** reply: the link is the key, there is no reply token (the household's devices share
 * it), and a change is judged by the household's form. A link that opens nothing is the same
 * `404 rsvp.notFound`, and no reply yet is `404` as well (the first answer is a `POST`). When both
 * keys are sent, the household's link is the one used.
 *
 * A change is a change **only**: if the reply was deleted a moment earlier (the guest's other tab,
 * the host), the write finds nothing and answers `404` instead of putting it back
 * (`admit(…, { changeOnly: true })`).
 */

export interface OwnRsvpDeps extends PublicRsvpDeps {
  readonly rsvps: Pick<
    GuestRsvpRepository,
    'findByEditTokenHash' | 'findByHousehold' | 'admit' | 'delete' | 'yesPeople'
  >
  readonly households: Pick<GuestHouseholdRepository, 'findByToken' | 'findById'>
  readonly secrets: SecretTokens
  readonly bus: EventBus
  readonly clock: Clock
  /** Spec 45: the door of an address and of G1. Absent, the box takes no address. */
  readonly guestMail?: GuestMailReceipts
  /** What prints the guestbook, retired when an erased reply takes its note with it (lot 4). */
  readonly invalidateBook?: InvalidateBook
  readonly invalidateExport?: InvalidateExport
}

export interface OwnRsvpInput {
  readonly token: unknown
  readonly editToken: unknown
  /** The household's link (`X-Household-Token`), lot 3; absent for a guest's own token. */
  readonly householdToken?: unknown
}

/** A change of the reply may also say what to do with its address (spec 45): absent leaves it, `null` erases it. */
export interface UpdateOwnRsvpInput extends OwnRsvpInput, RawRsvpInput {
  readonly email?: unknown
}

export type GetOwnRsvp = (input: OwnRsvpInput) => Promise<Result<GuestRsvp, DomainError>>
export type UpdateOwnRsvp = (input: UpdateOwnRsvpInput) => Promise<Result<GuestRsvp, DomainError>>
export type DeleteOwnRsvp = (input: OwnRsvpInput) => Promise<Result<void, DomainError>>

/** The reply the caller holds the key to, and the household when the key is one's link. */
export interface OwnReply {
  readonly rsvp: GuestRsvp
  readonly household: GuestHousehold | null
}

/** What finding the reply a caller holds the key to reads: the two keys' stores and the digest. */
export interface OwnReplyDeps {
  readonly rsvps: Pick<GuestRsvpRepository, 'findByEditTokenHash' | 'findByHousehold'>
  readonly households: Pick<GuestHouseholdRepository, 'findByToken' | 'findById'>
  readonly secrets: SecretTokens
}

export const findOwnReply = async (
  deps: OwnReplyDeps,
  event: Event,
  { editToken, householdToken }: Omit<OwnRsvpInput, 'token'>,
): Promise<Result<OwnReply, DomainError>> => {
  if (householdToken === undefined) {
    const own = await findOwnRsvp(deps, event, editToken)
    if (!own.ok) return own
    // A reply the host filed under a household is the household's: its places are the ceiling of a
    // change made with the reply's own token too (scoped to the event). A household that is no longer
    // there (deleted: the use case detaches the reply first, so this is a defensive read) leaves the
    // general form.
    const filed = own.value.householdId
    const household =
      filed === null ? null : await deps.households.findById(event.id, asGuestHouseholdId(filed))
    return ok({ rsvp: own.value, household })
  }
  const household = await findHouseholdByLink(deps, event, householdToken)
  if (!household.ok) return household
  const rsvp = await deps.rsvps.findByHousehold(event.id, household.value.id)
  if (rsvp === null) return err(DomainError.notFound('rsvp.notFound'))
  return ok({ rsvp, household: household.value })
}

export const makeGetOwnRsvp =
  (deps: OwnRsvpDeps): GetOwnRsvp =>
  async ({ token, ...key }) => {
    const opened = await openPublicRsvp(deps, token)
    if (!opened.ok) return opened
    const own = await findOwnReply(deps, opened.value.event, key)
    return own.ok ? ok(own.value.rsvp) : own
  }

export const makeUpdateOwnRsvp =
  (deps: OwnRsvpDeps): UpdateOwnRsvp =>
  async ({ token, editToken, householdToken, email, ...raw }) => {
    const opened = await openPublicRsvp(deps, token)
    if (!opened.ok) return opened
    const { event, settings } = opened.value
    const own = await findOwnReply(deps, event, { editToken, householdToken })
    if (!own.ok) return own
    const form =
      own.value.household === null
        ? settings.form
        : formForHousehold(settings.form, own.value.household)

    const now = deps.clock.now()
    const writable = requireWritable(await stateOfOpened(opened.value, deps.rsvps, now))
    if (!writable.ok) return writable
    // The household's own name, and the name the reply already holds: a household since renamed must
    // not stop the guest from changing the rest.
    const held = own.value.rsvp.name
    const judged = parseRsvpInput(form, raw, {
      householdName: raw.name === held ? held : (own.value.household?.name ?? null),
    })
    if (!judged.ok) return judged

    // What the form no longer asks stays (a removed question keeps its answers). A household's reply
    // named as the household is never shown among "who comes".
    const reply = householdReply(
      {
        ...judged.value,
        extras: retainExtras(
          form,
          own.value.rsvp.details,
          judged.value.extras,
          judged.value.answer,
        ),
      },
      own.value.household,
    )
    const changed = own.value.rsvp.withGuestReply(reply, now)
    const asked = await askContact(deps.guestMail, event.id, email)
    if (!asked.ok) return asked
    // A receipt is due for a first address or a different one, never for the one the reply already holds.
    const alreadyHeld =
      asked.value.kind === 'address' &&
      (await asked.value.receipts.holds(event, own.value.rsvp.id, asked.value.change.email))
    const admission = await deps.rsvps.admit(changed, {
      capacity: settings.form.capacity,
      changeOnly: true,
      ...(asked.value.change === undefined ? {} : { contact: asked.value.change }),
    })
    if (admission.kind === 'gone') return err(DomainError.notFound('rsvp.notFound'))
    // The address would change a fourth time today: nothing was written.
    if (admission.kind === 'addressRefused') {
      return err(
        DomainError.rateLimited('rsvp.emailTooManyChanges', {
          retryAfterSeconds: secondsUntilNextUtcDay(now),
        }),
      )
    }
    if (admission.kind === 'refused') {
      return err(DomainError.conflict(admission.refusal === 'full' ? 'rsvp.full' : 'rsvp.tooMany'))
    }
    announceRsvpsChanged(deps.bus, event.id)
    if (asked.value.kind === 'address' && !alreadyHeld) {
      // Not awaited: the reply is written, and the mail goes on its own (it never throws).
      void asked.value.receipts.send({
        event,
        invite: opened.value.invite,
        rsvpId: admission.rsvp.id,
        inviteToken: opened.value.invite.token.value,
        secret:
          own.value.household === null
            ? { kind: 'reply', token: editToken as string }
            : { kind: 'household', token: own.value.household.token.value },
        now,
      })
    }
    // What was stored: a yes the places could not hold is a waiting-list entry.
    return ok(admission.rsvp)
  }

export const makeDeleteOwnRsvp =
  (deps: OwnRsvpDeps): DeleteOwnRsvp =>
  async ({ token, ...key }) => {
    const opened = await openPublicRsvp(deps, token)
    if (!opened.ok) return opened
    const { event } = opened.value
    const own = await findOwnReply(deps, event, key)
    // **Idempotent**: a reply that is already gone (a double tap, the other tab, the host) or a token
    // that opens nothing is the guest's wish already done, `204`, and the answer cannot tell which.
    if (!own.ok) return ok(undefined)
    // A reply that holds a note takes a guestbook message with it: what prints the guestbook hears of it.
    const holdsNote = own.value.rsvp.absentNoteGuestId !== null
    if (holdsNote) await beforeNotesErased(deps, event.id)
    if (await deps.rsvps.delete(event.id, own.value.rsvp.id)) {
      announceRsvpsChanged(deps.bus, event.id)
      if (holdsNote) await afterNotesErased(deps, event.id)
    }
    return ok(undefined)
  }
