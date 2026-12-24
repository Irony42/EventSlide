import { secondsUntilNextUtcDay } from '../../../domain/guestMail/guestMailLimits'
import { formForHousehold, householdReply } from '../../../domain/guestRsvps/household'
import {
  GuestRsvp,
  parseRsvpInput,
  retainExtras,
  type RawRsvpInput,
  type RsvpInput,
} from '../../../domain/guestRsvps/rsvp'
import { rsvpAdmissionFor, type RsvpRefusal } from '../../../domain/guestRsvps/rsvpLimits'
import type { Event } from '../../../domain/events/event'
import type { GuestRsvpId } from '../../../domain/shared/ids'
import { DomainError } from '../../../domain/shared/errors'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { GuestHouseholdRepository } from '../../ports/guestHouseholdRepository'
import type { GuestRsvpRepository } from '../../ports/guestRsvpRepository'
import type { IdGenerator } from '../../ports/idGenerator'
import type { SecretTokens } from '../../ports/secretTokens'
import {
  findHouseholdByLink,
  openPublicRsvp,
  requireWritable,
  stateOfOpened,
  type PublicRsvpDeps,
} from './publicRsvpAccess'
import { announceRsvpsChanged } from './rsvpAccess'
import { askContact, type ContactAsk, type GuestMailReceipts } from '../guestMail/guestReceipts'

/**
 * A guest answers on the invitation's page (spec 30): the first public write nobody is signed in
 * for.
 *
 * - Judged by the **same form** the host's replies are, `source: 'open'`;
 * - only while the window is open (`409 rsvp.closed`, `409 rsvp.off`), after the page's own
 *   refusal (`404 guestInvite.notAvailable`);
 * - the **thousand-reply ceiling** is decided inside the repository's write (`409 rsvp.tooMany`);
 * - **the token is minted here and handed back once**: only its SHA-256 is stored. It gives read,
 *   change and deletion of this one reply, and nothing else;
 * - **the honeypot**: a filled `website` field is a script. It gets **every refusal a real reply
 *   would** (the window, the form, the thousand-reply ceiling, the places: the ceilings are judged
 *   read-only, by the same function, from two counts), so no status code gives the trap away. When
 *   nothing refuses it: the same `201` shape and a token that opens nothing, and nothing is written
 *   or announced. A real browser that keeps the token finds `404` on its next read and forgets it.
 *
 * - **With a household's link** (`householdToken`, lot 3) the reply is the household's one: judged
 *   by the household's form (its places are the ceiling), `source: 'household'`, **no token of its
 *   own** (the link is the key, every device of the household shares it), and a household that
 *   already answered has its reply **changed**, not doubled (`created: false`). An unknown link is
 *   `404 rsvp.notFound`, in the honeypot's order too.
 *
 * A guest's reply is not audited (volume, and no value as proof), but the host's page is told that
 * something changed (`rsvp.changed`, no content, moderation stream only).
 */

export interface SubmitRsvpInput extends RawRsvpInput {
  readonly token: unknown
  /** The hidden field of the form: a person leaves it empty. */
  readonly website?: unknown
  /** The address the guest gives to be written to (spec 45): absent or `null` gives none. */
  readonly email?: unknown
  /** The household's link, from the `X-Household-Token` header (lot 3). */
  readonly householdToken?: unknown
}

export interface SubmittedRsvp {
  readonly rsvp: GuestRsvp
  /** Shown once, never stored: its digest is. */
  /** `null` for a household's reply: its link is its key. */
  readonly editToken: string | null
  /** `false` when the household's existing reply was changed. */
  readonly created: boolean
  /** G1 is on its way (`sending`: also said to the honeypot, which sends nothing) or the call gave no address. */
  readonly receipt: 'sending' | 'none'
  /** The address the reply holds, masked, for the page to say where the mail goes. */
  readonly mail: string | null
}

export interface SubmitRsvpDeps extends PublicRsvpDeps {
  readonly rsvps: Pick<GuestRsvpRepository, 'admit' | 'count' | 'yesPeople' | 'findByHousehold'>
  readonly households: Pick<GuestHouseholdRepository, 'findByToken'>
  readonly secrets: SecretTokens
  readonly ids: IdGenerator
  readonly bus: EventBus
  readonly clock: Clock
  /** Spec 45: the door of an address and of G1. Absent, the box takes no address. */
  readonly guestMail?: GuestMailReceipts
}

/** The address the page says the mail goes to: the one in the call, or the one the reply already holds. */
const mailOf = async (
  receipts: GuestMailReceipts | undefined,
  event: Event,
  rsvpId: GuestRsvpId,
  asked: ContactAsk,
): Promise<string | null> => {
  if (asked.kind === 'address') return asked.masked
  if (asked.change !== undefined || receipts === undefined) return null
  return receipts.maskedOf(event, rsvpId)
}

const refused = (refusal: RsvpRefusal): DomainError =>
  DomainError.conflict(refusal === 'full' ? 'rsvp.full' : 'rsvp.tooMany')

export type SubmitRsvp = (input: SubmitRsvpInput) => Promise<Result<SubmittedRsvp, DomainError>>

export const makeSubmitRsvp =
  (deps: SubmitRsvpDeps): SubmitRsvp =>
  async ({ token, website, householdToken, email, ...raw }) => {
    const opened = await openPublicRsvp(deps, token)
    if (!opened.ok) return opened
    const { event, settings } = opened.value
    const now = deps.clock.now()
    // The household's link comes first: a wrong one is `404` whatever else is wrong with the call.
    const household =
      householdToken === undefined ? null : await findHouseholdByLink(deps, event, householdToken)
    if (household !== null && !household.ok) return household
    const kept = household === null ? null : household.value
    const minted = kept === null ? deps.secrets.mint() : null
    const form = kept === null ? settings.form : formForHousehold(settings.form, kept)
    const build = (reply: RsvpInput): GuestRsvp =>
      GuestRsvp.create({
        id: deps.ids.guestRsvpId(),
        eventId: event.id,
        householdId: kept === null ? null : kept.id,
        editTokenHash: minted === null ? null : minted.digest,
        reply,
        source: kept === null ? 'open' : 'household',
        now,
      })
    const editToken = minted === null ? null : minted.token

    // The same refusals, in the same order, whatever the honeypot says: a script must not tell the
    // trap by a status code. The window, the form, then the two ceilings.
    const writable = requireWritable(await stateOfOpened(opened.value, deps.rsvps, now))
    if (!writable.ok) return writable
    // A household has one reply: when it already answered, this is a change of that reply, which
    // keeps what the form no longer asks (as a guest's own change does).
    const existing = kept === null ? null : await deps.rsvps.findByHousehold(event.id, kept.id)
    // The household's own name, and the name the reply already holds (a household since renamed).
    const judged = parseRsvpInput(form, raw, {
      householdName:
        existing !== null && raw.name === existing.name ? existing.name : (kept?.name ?? null),
    })
    if (!judged.ok) return judged
    // A reply named as its household names no person: it is never shown among "who comes".
    const rsvp =
      existing === null
        ? build(householdReply(judged.value, kept))
        : existing.withGuestReply(
            householdReply(
              {
                ...judged.value,
                extras: retainExtras(
                  form,
                  existing.details,
                  judged.value.extras,
                  judged.value.answer,
                ),
              },
              kept,
            ),
            now,
          )

    // An address the box would not write to is refused in the honeypot's order too: a script is told nothing by it.
    const asked = await askContact(deps.guestMail, event.id, email)
    if (!asked.ok) return asked
    const receipt = asked.value.kind === 'address' ? 'sending' : 'none'

    if (typeof website === 'string' && website.length > 0) {
      // Judged **read-only**, by the very function `admit` decides with: counts, no write.
      const decision = rsvpAdmissionFor({
        isNew: existing === null,
        heldInEvent: await deps.rsvps.count(event.id),
        answer: rsvp.answer,
        heldAnswer: existing === null ? null : existing.answer,
        heldPeople: existing !== null && existing.answer === 'yes' ? existing.people : 0,
        people: rsvp.people,
        yesPeopleElsewhere:
          (await deps.rsvps.yesPeople(event.id)) -
          (existing !== null && existing.answer === 'yes' ? existing.people : 0),
        capacity: settings.form.capacity,
      })
      if (decision === 'tooMany' || decision === 'full') return err(refused(decision))
      // The same `201` a real reply gets, the waiting list included: no answer gives the trap away.
      return ok({
        rsvp: decision === 'waitlist' ? rsvp.withAnswer('waitlist') : rsvp,
        editToken,
        created: existing === null,
        receipt,
        // What a real reply says, read-only: a household's held address included, so the trap is no tell.
        mail: await mailOf(deps.guestMail, event, rsvp.id, asked.value),
      })
    }

    // A receipt is due for a first address or a different one, never for the one the reply already holds.
    const alreadyHeld =
      asked.value.kind === 'address' &&
      existing !== null &&
      (await asked.value.receipts.holds(event, existing.id, asked.value.change.email))
    const admission = await deps.rsvps.admit(rsvp, {
      capacity: settings.form.capacity,
      ...(asked.value.change === undefined ? {} : { contact: asked.value.change }),
    })
    // `gone` is only answered to a change that asked for it (`changeOnly`): never here, so it shares
    // the refusal rather than a branch nothing can reach.
    if (admission.kind === 'refused') return err(refused(admission.refusal))
    if (admission.kind === 'gone') return err(refused('tooMany'))
    // The address would change a fourth time today: nothing was written.
    if (admission.kind === 'addressRefused') {
      return err(
        DomainError.rateLimited('rsvp.emailTooManyChanges', {
          retryAfterSeconds: secondsUntilNextUtcDay(now),
        }),
      )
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
          kept === null
            ? { kind: 'reply', token: editToken as string }
            : { kind: 'household', token: kept.token.value },
        now,
      })
    }
    const mail = await mailOf(deps.guestMail, event, admission.rsvp.id, asked.value)
    // What was stored: a yes the places could not hold is a waiting-list entry.
    return ok({
      rsvp: admission.rsvp,
      editToken,
      created: admission.kind === 'added',
      receipt,
      mail,
    })
  }
