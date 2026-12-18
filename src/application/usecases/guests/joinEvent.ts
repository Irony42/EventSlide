import type { Event } from '../../../domain/events/event'
import { DisplayName } from '../../../domain/guests/displayName'
import { Guest } from '../../../domain/guests/guest'
import type { NoticeForGuest } from '../../../domain/privacy/privacyNotice'
import { DomainError } from '../../../domain/shared/errors'
import type { EventId, GuestId } from '../../../domain/shared/ids'
import { JoinCode } from '../../../domain/shared/joinCode'
import { err, flatMap, ok, type Result } from '../../../domain/shared/result'
import type { GuestLocale } from '../../../domain/stats/statsMetric'
import { guestLocaleMetric } from '../../../domain/stats/statsMetric'
import type { RecordEngagement } from '../stats/recordEngagement'
import type { ClientRepository } from '../../ports/clientRepository'
import type { Clock } from '../../ports/clock'
import type { EventBus } from '../../ports/eventBus'
import type { EventRepository } from '../../ports/eventRepository'
import type { GuestRepository } from '../../ports/guestRepository'
import type { GuestTokenService } from '../../ports/guestTokenService'
import type { IdGenerator } from '../../ports/idGenerator'
import type { PreparationRepository } from '../../ports/preparationRepository'
import type { SecretTokens } from '../../ports/secretTokens'
import { checkTestToken, TEST_TOKEN_INVALID } from '../preparation/testAccess'
import { ceilingsOf } from '../clients/clientContextOf'
import { privacyNoticeUnder } from './privacyNoticeOf'

/**
 * The front door: a guest scans the QR code, lands on `/join/:code`, and walks out with
 * a device token.
 *
 * This is the one endpoint reachable with no credential at all, which shapes two
 * decisions below. First, the code is *normalised* rather than matched literally, so a
 * stranger reading a printed card in a dark room still gets in. Second, an unknown code
 * and an event that is not open to guests get the **same** answer, so the endpoint
 * cannot be used to discover which codes exist.
 *
 * 1.0 put the event name in a query parameter (`?partyname=` on the QR page, `?party`
 * on the upload page), so every guest silently uploaded to a default event. The join
 * code is now resolved server-side to an `EventId` and there is no client-side default
 * to fall back to.
 *
 * ## Joining twice is still one guest
 *
 * A join is idempotent per device: a request that presents a device token this event
 * already issued updates **that** guest rather than minting a second one. The device
 * token is the guest's identity, so one phone is one guest no matter how many times it
 * arrives — and it arrives more than once in practice. A guest re-opens the link from
 * their camera roll an hour later, double-taps *Rejoindre* on venue Wi-Fi, or reloads
 * the join page; every one of those used to hand them a fresh guest row and orphan the
 * old one, which cost them the photos listed on their own screen, the grace window in
 * which they may delete a photo they regret, and their share of `maxPhotosPerGuest` —
 * and left the host counting one person twice in a guest list that is meant to read as
 * "who is in the room".
 *
 * ## A revoked device does not get a second identity
 *
 * The same rule read from the other side: one phone is one guest, so a phone whose guest
 * the host revoked is a revoked guest here too, not a stranger. Letting it fall through
 * to a fresh row made revocation decorative — the QR code is printed on every table, so
 * the guest re-scanned it and was uploading again within seconds, which is exactly the
 * outcome `revokeGuest` exists to prevent.
 *
 * The refusal says nothing. A join that presents a revoked device token is answered with
 * the **same** `event.notFound` an unknown code gets, so the front door never becomes the
 * place that explains why somebody is not welcome: the person reading that answer is a
 * guest who has just been ejected, standing in a room full of people, and "Ce code ne
 * correspond à aucune galerie ouverte" is both what a rotated code says and all they need
 * to stop trying. A distinct `guest.revoked` here would buy a host slightly easier
 * debugging — the moderation console already shows the revoked row — at the price of
 * confirming to a guest, in front of the room, that they were specifically cut off.
 *
 * Know what this does **not** close. Revocation is tied to the device token in the
 * cookie, so a guest who clears cookies, opens a private window, or borrows another phone
 * is a new device and therefore a new guest. That is inherent to anonymous, account-free
 * identity (`docs/SECURITY.md` §12) and pairing revocation with a join-code rotation
 * remains the thorough answer; what is closed here is the trivial re-scan.
 *
 * ## A ceiling on identities (L2 of the 05/12 security review)
 *
 * Anyone holding the join code can arrive without a cookie as often as they like, and every
 * arrival is a row that stays, defeating every per-guest limit (photos, reactions, guestbook).
 * `maxGuestsPerEvent` (`MAX_GUESTS_PER_EVENT`, 10 000 by default) bounds the rows: when the event
 * already holds that many, a **new** identity is refused with `409 event.guestsFull`. Only a new one:
 * a device that already holds a guest of this event (a re-join or a rename) keeps joining, so a
 * ceiling reached mid-party never locks out the people already in the room. Revoked guests do
 * **not** count: a host flooded through the code recovers by revoking the flood, which frees the seats
 * (nothing deletes a row, and a host cannot raise an env). Rows still grow, but only as fast as the
 * per-address creation limiter allows. The count and the save are two steps, so a burst of concurrent
 * arrivals can overshoot by a handful; the ceiling is about order of magnitude, not an exact seat count.
 * The per-address limiter on creations (`joinCreationLimiter`) is what keeps one address from filling it.
 */

export interface JoinEventInput {
  /** As typed or scanned. Case, separators and confusables are folded by the domain. */
  readonly joinCode: string
  /** Absent, `null` or blank all mean an anonymous guest, which is allowed. */
  readonly displayName?: string | null
  /**
   * The device token this phone already holds, verbatim from its cookie. Absent on a
   * first join, and untrusted: it is verified here, and honoured only when it names
   * *this* event and a guest row that still exists. One that names a guest the host
   * revoked is neither honoured nor ignored — it refuses the join.
   */
  readonly deviceToken?: string
  /**
   * The rehearsal's key (spec 38, `/join/<code>?test=<token>`). With it the arrival is **the
   * rehearsal's guest**: marked, never counted, the one guest a draft lets in, once.
   */
  readonly testToken?: string
  /**
   * The language the guest's phone showed on arrival (spec 44, section 5.1). Counted once, for a **new** guest,
   * as an integer per event and day; stored nowhere on the guest. Absent or unknown: nothing is counted.
   */
  readonly locale?: GuestLocale
}

export interface JoinEventOutput {
  /** For the `HttpOnly; SameSite=Lax` cookie. The use case never sees a cookie. */
  readonly token: string
  readonly guestId: GuestId
  /**
   * Whether this join **created** a guest row (a re-join and a rename did not). The HTTP layer reads it to
   * count creations only against the per-address budget; the rehearsal's arrival is never one.
   */
  readonly created: boolean
  /** As stored, so the guest sees the name the wall will show. `null` if anonymous. */
  readonly displayName: string | null
  /** Narrowed to what a guest may know by the presenter; a use case owns no wire format. */
  readonly event: Event
  /**
   * Whether a guest may send a video here (`Event.acceptsClips`): the host's switch **and** the
   * client's plan. The presenter reads `allowClips` from this and not from the event's own
   * setting, so the upload screen does not offer a control the box will refuse (G2-16 / P3-17).
   */
  readonly clipsAccepted: boolean
  /**
   * The privacy notice the upload screen shows before a first photo, and where this
   * device stands with it (roadmap §5.1).
   *
   * On the join because the upload screen renders from what the join left in
   * `sessionStorage` and must not wait on a round trip to know whether to show the
   * picker. A returning device that already read the notice in force is answered
   * `current` here and never sees it again; one that read an older notice is answered
   * `outdated`.
   */
  readonly privacyNotice: NoticeForGuest
}

export interface JoinEventDeps {
  readonly events: EventRepository
  /** For the retention a client's ceiling makes of the notice. See `privacyNoticeOf`. */
  readonly clients: ClientRepository
  readonly guests: GuestRepository
  readonly tokens: GuestTokenService
  readonly ids: IdGenerator
  readonly clock: Clock
  readonly bus: EventBus
  /**
   * `OPERATOR_NAME`, or `null` on a box whose operator said nothing (roadmap G2-17). Part of
   * the notice, and so of its revision: the same value must reach every use case that
   * derives the notice, or a guest's acknowledgement would be compared with a text the
   * guest never saw.
   */
  readonly operatorName: string | null
  /** `MAX_GUESTS_PER_EVENT`: how many guest rows an event may hold before a new device is refused. */
  readonly maxGuestsPerEvent: number
  /** What the rehearsal's arrival needs (spec 38). Absent: a key is refused as an expired link. */
  /** Counts the arrival's language. Absent: nothing is counted (a swallowed failure never refuses a join). */
  readonly engagement?: RecordEngagement
  readonly rehearsal?: {
    readonly preparation: Pick<PreparationRepository, 'findTestSession'>
    readonly secretTokens: Pick<SecretTokens, 'verify'>
  }
}

/**
 * What the front door says to a code that does not let anybody in.
 *
 * Everything is `event.notFound` (an unknown code, a closed or archived event, a revoked
 * device) except one case: a code that names a **draft**. A guest who scans the QR code a host
 * printed before opening was told, in red, that a correct code matched nothing, and was left
 * with two buttons that led nowhere. A draft now answers `404 event.notOpenYet`, with the
 * scheduled opening (`opensAt`, ISO 8601) when the host set one that is still ahead.
 *
 * The privacy trade, taken on purpose: the answer now tells whoever holds a code that it
 * belongs to an event that exists and has not opened. A code is six characters of a 32-symbol
 * alphabet (about a billion values) behind a per-address limiter, and it is a capability
 * already printed on every card, so confirming a *draft* leaks neither the name nor any
 * content, nor lets codes be harvested at a useful rate. Closed and archived events, and a draft the operator took down or whose client is suspended,
 * stay indistinguishable from an unknown code: nobody holding a card for them needs the answer.
 */
const closedDoor = (event: Event | null, now: Date): DomainError => {
  if (event === null || event.status !== 'draft' || !event.isReachable())
    return DomainError.notFound('event.notFound')
  const opensAt = event.scheduledOpenAt
  return DomainError.notFound(
    'event.notOpenYet',
    opensAt !== null && opensAt.getTime() > now.getTime() ? { opensAt: opensAt.toISOString() } : {},
  )
}

export type JoinEvent = (input: JoinEventInput) => Promise<Result<JoinEventOutput, DomainError>>

/**
 * What the device token a request presented amounts to at this event.
 *
 * Three cases rather than `Guest | null`, because the two ways of holding no usable
 * identity call for opposite answers. A token that names nothing this event knows is an
 * ordinary first join; a token that names a guest the host revoked is a refusal, and
 * collapsing them into one `null` is precisely how revocation used to be undone by the
 * QR code on the table.
 */
type PresentedDevice =
  /** Absent, unreadable, issued for another event, or naming a row that is gone. */
  | { readonly kind: 'unknown' }
  /** A guest of this event who is still allowed in. */
  | { readonly kind: 'known'; readonly guest: Guest }
  /** A guest of this event the host cut off. */
  | { readonly kind: 'revoked' }

export const makeJoinEvent = ({
  events,
  clients,
  operatorName,
  maxGuestsPerEvent,
  guests,
  tokens,
  ids,
  clock,
  bus,
  rehearsal,
  engagement,
}: JoinEventDeps): JoinEvent => {
  /**
   * What the device token a request presented stands for at this event.
   *
   * Every reason to answer `unknown` ends the same way — a new guest — so none of them
   * is reported: a stranger posting a guessed token learns nothing beyond what an empty
   * cookie jar would have told them. The event scope is the load-bearing check. A token
   * issued for the gala must not reach a wedding guest row, which is the same rule the
   * guest middleware enforces as `event.notFound` (HTTP-M-03); here there is no principal to
   * refuse, so the token is simply not this device's identity at this event — and that
   * scoping is what keeps a guest revoked at one party welcome at the next.
   *
   * `revoked` is answered only for a guest of **this** event, because only a token this
   * event issued names one. The caller decides what to say about it; this function still
   * reports nothing.
   */
  const presentedDevice = async (
    eventId: EventId,
    presented: string | undefined,
    now: Date,
  ): Promise<PresentedDevice> => {
    if (presented === undefined) return { kind: 'unknown' }

    const claims = tokens.verify(presented, now)
    if (!claims.ok || claims.value.eventId !== eventId) return { kind: 'unknown' }

    // The row may be gone — the event was purged and recreated — and a signed token
    // outliving its guest grants nothing.
    const guest = await guests.findById(eventId, claims.value.guestId)
    if (guest === null) return { kind: 'unknown' }
    return guest.isRevoked() ? { kind: 'revoked' } : { kind: 'known', guest }
  }

  /**
   * The rehearsal's arrival (spec 38). A draft or a live event, reachable (no way round a suspension or a
   * take-down); a key that is the event's own and still open; and **one** guest, once: the device that
   * already holds the rehearsal's guest is that guest again, any other device with the same key is a used
   * link (`410`). Announced as `preparation.testChanged`, not `guest.joined`: no subscriber that exists
   * knows it.
   */
  const joinRehearsal = async (
    event: Event | null,
    input: JoinEventInput,
  ): Promise<Result<JoinEventOutput, DomainError>> => {
    if (event === null || !event.acceptsTestGuest()) {
      return err(DomainError.notFound('event.notFound'))
    }
    // A draft that refuses the key answers as an unknown code does (the same `404`), so no key can tell a
    // draft from nothing; a live event is public anyway and may say the link is gone.
    const refused = (): Result<never, DomainError> =>
      event.status === 'draft'
        ? err(DomainError.notFound('event.notFound'))
        : err(DomainError.gone(TEST_TOKEN_INVALID))
    if (rehearsal === undefined) return refused()
    const checked = await checkTestToken({ ...rehearsal, clock }, event.id, input.testToken)
    if (!checked.ok) return refused()

    const now = clock.now()
    const existing = await guests.findTest(event.id)
    // Already arrived: the same phone coming back is the same guest, anybody else is a used link.
    const returning = (guest: Guest): Result<Guest, DomainError> => {
      const claims = input.deviceToken === undefined ? null : tokens.verify(input.deviceToken, now)
      return claims !== null && claims.ok && claims.value.guestId === guest.id
        ? ok(guest.touch(now))
        : err(DomainError.gone(TEST_TOKEN_INVALID))
    }
    const arrived: Result<Guest, DomainError> =
      existing === null
        ? Guest.create({ eventId: event.id, displayName: null, isTest: true }, ids.guestId(), now)
        : returning(existing)
    if (!arrived.ok) return arrived
    const guest = arrived.value

    const ceilings = await ceilingsOf(clients, event)
    const notice = privacyNoticeUnder(event, ceilings, operatorName)
    // The host's own helper is not asked to read the guests' notice before a test photograph.
    const acknowledged = guest.acknowledgeNotice(notice, notice.revision, now)
    if (!acknowledged.ok) return acknowledged
    const saved = acknowledged.value
    try {
      await guests.save(saved)
    } catch (cause) {
      // Two phones racing on one key: the database allows one rehearsal guest per event, and the loser is a
      // used link, exactly as if it had arrived a moment later.
      if (existing === null && (await guests.findTest(event.id)) !== null) {
        return err(DomainError.gone(TEST_TOKEN_INVALID))
      }
      throw cause
    }
    bus.publish({ type: 'preparation.testChanged', eventId: event.id })

    return ok({
      token: tokens.issue({ eventId: event.id, guestId: saved.id, issuedAt: now }),
      guestId: saved.id,
      created: false,
      displayName: saved.label(),
      event,
      clipsAccepted: false,
      privacyNotice: { notice, acknowledgement: saved.noticeAcknowledgementFor(notice) },
    })
  }

  return async (input) => {
    const code = JoinCode.create(input.joinCode)
    // The *shape* of a code is safe to report: `joinCode.wrongLength` tells a guest to
    // count the characters again, and a string that could never be stored says nothing
    // about the codes that are.
    if (!code.ok) return code

    const event = await events.findByJoinCode(code.value)
    if (input.testToken !== undefined) return joinRehearsal(event, input)
    // One answer for "no such code" and for "closed, archived, or not open to guests",
    // in one expression so the cases cannot drift apart. The single exception is a
    // **draft**, answered `event.notOpenYet` (UX pass 07/12, G8b): see below.
    if (event === null || !event.acceptsGuests()) {
      return err(closedDoor(event, clock.now()))
    }

    const now = clock.now()
    const device = await presentedDevice(event.id, input.deviceToken, now)

    // The host already cut this device off, and the QR code is printed on every table:
    // minting a fresh identity here is what made revocation decorative. Refused with the
    // unknown-code answer, and refused *before* the name is parsed, so the front door
    // neither explains the refusal nor grades what was typed alongside it.
    if (device.kind === 'revoked') {
      return err(DomainError.notFound('event.notFound'))
    }
    const returning = device.kind === 'known' ? device.guest : null

    // Only a new identity meets the ceiling: a returning device is a row that exists already. Before the
    // name is parsed and the id drawn, so a refusal consumes nothing.
    if (returning === null && (await guests.countActiveByEvent(event.id)) >= maxGuestsPerEvent) {
      return err(DomainError.conflict('event.guestsFull'))
    }

    // Chained rather than narrowed twice: neither `Guest.create` nor a rename of a
    // guest already known to be active can fail today, and an `if` on a `Result` that
    // is always `ok` is a branch no test can reach — while the shape still carries a
    // future rule out of the entity unchanged. Chaining also means a rejected name
    // consumes no guest id.
    const joined = flatMap(DisplayName.createOptional(input.displayName), (displayName) => {
      if (returning === null) {
        return Guest.create({ eventId: event.id, displayName }, ids.guestId(), now)
      }
      // No name in the request means the guest did not say, not that they want the
      // name they already gave taken off the wall. The join page re-submits the code
      // on its own to resolve the event, so reading silence as "anonymous" would
      // un-sign a returning guest's photos without anybody asking for it. Going
      // anonymous on purpose is a rename.
      return displayName === null ? ok(returning) : returning.rename(displayName)
    })
    if (!joined.ok) return joined

    // Joining is itself an activity: a guest who scans the code and never uploads still
    // belongs in the host's count of who is in the room. A no-op on a guest created a
    // line ago, and the whole point of a re-join for one who arrived an hour ago.
    const guest = joined.value.touch(now)

    await guests.save(guest)
    const token = tokens.issue({ eventId: event.id, guestId: guest.id, issuedAt: now })
    // After the row exists: a host must never be shown a guest who failed to persist.
    // Announced on a re-join too — the stream carries invalidations rather than deltas,
    // and a name added on a second join has to reach the console that is showing the
    // guest list right now.
    bus.publish({ type: 'guest.joined', eventId: event.id, guestId: guest.id })
    // A new identity only: a re-join is the same guest, and the count is of people who arrived.
    if (returning === null && input.locale !== undefined && engagement !== undefined) {
      await engagement({ eventId: event.id, metric: guestLocaleMetric(input.locale), delta: 1 })
    }

    const ceilings = await ceilingsOf(clients, event)
    const notice = privacyNoticeUnder(event, ceilings, operatorName)
    return ok({
      token,
      guestId: guest.id,
      created: returning === null,
      displayName: guest.label(),
      event,
      clipsAccepted: event.acceptsClips(ceilings),
      privacyNotice: { notice, acknowledgement: guest.noticeAcknowledgementFor(notice) },
    })
  }
}
