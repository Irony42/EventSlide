import type { ClipJobId, EventId, GuestId, PhotoId } from '../../domain/shared/ids'
import type { EventStatus } from '../../domain/events/eventStatus'
import type { PhotoStatus } from '../../domain/photos/photoStatus'
import type { ReactionKind } from '../../domain/reactions/reactionKind'
import type { DomainError } from '../../domain/shared/errors'
import type { Result } from '../../domain/shared/result'

/**
 * What happened, as facts. Every event carries its `eventId`, because every subscriber
 * is scoped to one event — the SSE hub must never deliver a wedding's activity to a
 * corporate gala's projector, and 1.0's single global `EventEmitter` with a
 * `partyName === updatedPartyId` comparison inside the listener was one typo away from
 * exactly that.
 *
 * Names are past tense: a bus carries facts, not commands.
 */
export type DomainEvent =
  | { readonly type: 'photo.uploaded'; readonly eventId: EventId; readonly photoId: PhotoId }
  | {
      readonly type: 'photo.moderated'
      readonly eventId: EventId
      readonly photoId: PhotoId
      readonly status: PhotoStatus
    }
  | { readonly type: 'photo.deleted'; readonly eventId: EventId; readonly photoId: PhotoId }
  | { readonly type: 'photo.captionChanged'; readonly eventId: EventId; readonly photoId: PhotoId }
  | { readonly type: 'guest.joined'; readonly eventId: EventId; readonly guestId: GuestId }
  | { readonly type: 'guest.erased'; readonly eventId: EventId; readonly guestId: GuestId }
  | {
      readonly type: 'reaction.added'
      readonly eventId: EventId
      readonly photoId: PhotoId
      readonly kind: ReactionKind
    }
  | {
      readonly type: 'event.statusChanged'
      readonly eventId: EventId
      readonly status: EventStatus
    }
  | { readonly type: 'event.settingsChanged'; readonly eventId: EventId }
  /**
   * The host's mission list is not what it was: a prompt added, corrected or removed
   * (roadmap §2.1).
   *
   * One type for all three, because this is an invalidation signal and not data — every
   * subscriber refetches the whole list, and none of them could do anything different
   * with "added" than with "removed". A projector is showing that list, which is why it
   * is a fact on the bus at all rather than something a host has to reload to see.
   *
   * It carries no `MissionId` for the same reason: a client that learned which row moved
   * would still have to refetch to find out what it now says.
   */
  | { readonly type: 'mission.changed'; readonly eventId: EventId }
  /**
   * The guestbook is not what it was: a message written, decided on, taken back by its author,
   * erased with its guest, or removed or restored by the operator (spec 01).
   *
   * An invalidation signal without data, like `mission.changed`: the host's panel, the wall and
   * the guest's own list refetch, and none could do anything different with "written" than with
   * "removed". It carries no entry id for the same reason, and a duplicate send publishes
   * nothing, because nothing changed.
   */
  | { readonly type: 'guestbook.changed'; readonly eventId: EventId }
  /**
   * A timed photo challenge started or was stopped (spec 10). An invalidation signal without data,
   * like `mission.changed`: the wall and the console re-read. **Public**: the wall is a public
   * surface and shows the challenge (`signalAudience.ts` keeps its default). The end of a challenge
   * is derived from the clock and announces nothing.
   */
  | { readonly type: 'challenge.changed'; readonly eventId: EventId }
  /**
   * An announcement was scheduled, edited, launched or deleted (spec 21). An invalidation signal
   * without data, like `challenge.changed`: the wall and the console re-read. **Public**: the wall
   * is a public surface and shows the announcement (`signalAudience.ts` keeps its default), and
   * the signal carries no text, no moment and no identifier, so a surprise stays one. Published
   * only when something changed. The start and the end of an announcement are derived from the
   * clock and announce nothing.
   */
  | { readonly type: 'announcement.changed'; readonly eventId: EventId }
  /**
   * The wall remote control moved (spec 40, ADR 0023): a pause, a featured photograph or the QR card was
   * set or lifted, or the featuring ended because the photograph left the wall. An invalidation signal
   * without data, like `announcement.changed`: every projector and every open remote re-read. **Public
   * and moderation both** (`signalAudience.ts` keeps its default): the wall is the one that obeys, and
   * the signal carries no photograph and no name. Published only when something changed.
   */
  | { readonly type: 'wall.remoteChanged'; readonly eventId: EventId }
  /**
   * A clip has been staged and is waiting for the transcoder.
   *
   * Two subscribers care, for different reasons. The guest's own view refetches, so
   * "en cours de traitement" appears without polling. And the worker wakes: a clip
   * uploaded at 22:03 must not wait for the next tick of a timer sized for an idle
   * evening. There is no `photos` row behind this fact, which is why it names a
   * `ClipJobId` and not a `PhotoId`.
   */
  | { readonly type: 'clip.queued'; readonly eventId: EventId; readonly clipJobId: ClipJobId }
  /**
   * A clip will never become a photo. Announced so the guest's own view stops saying
   * "en cours" for the rest of the evening; the wall learns nothing, because there was
   * never anything on it.
   */
  | { readonly type: 'clip.failed'; readonly eventId: EventId; readonly clipJobId: ClipJobId }
  /**
   * The photo book of the event moved: asked for, started, finished, failed or voided. An
   * invalidation signal with no data, like `mission.changed`: the console refetches. **For the
   * host's console only**: `signalAudience.ts` keeps it off the public wall's stream, live and on
   * replay. The book worker also wakes on it, to pick up a request without waiting for its tick.
   */
  | { readonly type: 'book.changed'; readonly eventId: EventId }
  /**
   * The host's draft of the photo book moved (spec 47): written by an edit, a recomposition or a
   * repair, created or deleted (`revision` 0). Another tab or another organiser reloads the draft.
   * **For the host's console only**, like `book.changed`; the stream sends the type alone, the page
   * compares the revision it reads with its own.
   */
  | { readonly type: 'book.draftChanged'; readonly eventId: EventId; readonly revision: number }
  /**
   * The verified archive of the event moved (spec 22): asked for, started, sealed, failed, voided,
   * sent in full or gone. An invalidation signal with no data, like `book.changed`: the console
   * refetches. **For the host's console only**: `signalAudience.ts` keeps it off the public wall's
   * stream. The archive worker wakes on it, to pick up a request without waiting for its tick.
   */
  | { readonly type: 'export.changed'; readonly eventId: EventId }
  /**
   * A voice message of the guestbook was staged and waits for the transcoder (spec 25): wakes the
   * worker, as `clip.queued` does, and **is never for a screen**. `signalAudience.ts` keeps it off
   * the public wall's stream: the wall re-reads on every public signal, so a voice announced there
   * would make every room read its playlist for a recording nobody on the wall will ever hear.
   */
  | { readonly type: 'voice.queued'; readonly eventId: EventId }
  /**
   * A voice message became `ready` or failed, or its secret lifted (spec 25): an invalidation with
   * no data, like `book.changed`, for the host's console alone (the Messages tab re-reads).
   * `signalAudience.ts` keeps it off the public wall's stream and nothing sends it to a phone.
   */
  | { readonly type: 'guestbook.voice'; readonly eventId: EventId }
  /**
   * A media posted in a connected group was queued and waits to be downloaded (spec 27): wakes the channel
   * worker, as `clip.queued` wakes the transcoder. **Never for a screen**: `signalAudience.ts` keeps it off the
   * public wall's stream, which re-reads its playlist on every public signal.
   */
  | { readonly type: 'channel.mediaQueued'; readonly eventId: EventId }
  /**
   * A group was connected to the event or disconnected from it, or its identifier moved (spec 27): an
   * invalidation signal with no data, like `book.changed`, for the host's console alone (the list of groups
   * re-reads). Kept off the public wall's stream by `signalAudience.ts`.
   */
  | { readonly type: 'channel.bindingChanged'; readonly eventId: EventId }
  /**
   * A guest's reply to the invitation was written, changed or deleted, or the host closed or reopened the replies
   * (spec 30): an invalidation signal with **no content**, for the host's replies page alone, which re-reads its
   * list. Kept off the public wall's stream by `signalAudience.ts`: a room must not learn from the wall's stream
   * that replies are coming in, and the wall re-reads its playlist on every public signal.
   */
  | { readonly type: 'rsvp.changed'; readonly eventId: EventId }

  /**
   * Something about the rehearsal changed (spec 38, ADR 0022): its photograph arrived, was decided,
   * or was erased. **A fact of its own, and not `photo.uploaded` or `photo.moderated`**, so that no
   * subscriber that exists (push, the host's mail, Telegram, statistics, the book, the archive) can
   * handle a test photograph by omission: none of them knows this type. Only the event's stream
   * relays it, as a "change" signal, so that the wall and the moderation queue read again.
   */
  | { readonly type: 'preparation.testChanged'; readonly eventId: EventId }

  /**
   * The host asked for a highlight reel (spec 08): wakes the worker, as `clip.queued` does. Never
   * relayed to a browser: the event's stream goes to every guest, and the host's panel polls.
   */
  | { readonly type: 'reel.queued'; readonly eventId: EventId }
  /** A montage will never be made (the log's business, and nobody's screen). */
  | { readonly type: 'reel.failed'; readonly eventId: EventId; readonly code: string }

export type Unsubscribe = () => void

/**
 * What the bus knows about one announcement that a subscriber cannot work out alone.
 *
 * `sequence` is minted **once per delivered publish** and handed unchanged to every
 * subscriber of that fact. It exists because the SSE hub has to number the frames it
 * writes, and only the bus knows that one fact was announced once: numbering inside
 * each subscriber's callback produced N different ids for N connected clients, so
 * `Last-Event-ID` was not a shared id space and the replay ring was consumed N times
 * faster than its size suggested.
 *
 * Monotonic and unique for the life of the process, across every event — never reused
 * and never reset, so a client that reconnects after the last subscriber for its event
 * left still holds a cursor that is strictly behind whatever comes next.
 */
export interface Delivery {
  readonly sequence: number
}

export type EventListener = (event: DomainEvent, delivery: Delivery) => void

export interface EventBus {
  /**
   * Announce a fact. Never throws and never awaits a subscriber: a slow projector must
   * not be able to fail a guest's upload.
   */
  publish(event: DomainEvent): void

  /**
   * Listen to one event's activity. The `eventId` is a hard filter applied by the hub,
   * not a suggestion the listener is trusted to honour.
   *
   * **Fallible on purpose.** An implementation bounds how many subscribers one event
   * may hold, and refusing is an expected outcome rather than a bug — so it is a
   * `Result`, like every other port. It was an `Unsubscribe` alone, and the adapter
   * answered a refusal with a no-op unsubscribe function that no caller could tell
   * from a live subscription: past the cap a projector was served `200` and a
   * heartbeat for the rest of the evening and never one signal, while reporting itself
   * connected. The intention was written in a comment — "the HTTP layer decides
   * whether to answer 503" — and that intention was inexpressible in the signature,
   * which is exactly how it was lost.
   *
   * A caller must therefore decide: the HTTP layer answers `503` **before** it writes
   * a header, because once an event stream has started there is no longer any way to
   * say no.
   */
  subscribe(eventId: EventId, listener: EventListener): Result<Unsubscribe, DomainError>

  /**
   * Listen to **every** event's activity, for an in-process worker rather than a client.
   *
   * The clip worker needs this and nothing else does: it drains one queue for the whole
   * box, so it cannot name the event it is waiting for — the next clip may be staged by
   * a guest at an event that had no subscriber a second ago.
   *
   * Not a `Result`, unlike {@link EventBus.subscribe}. The cap that makes that one
   * fallible exists because the wall's channel needs no authentication and a stranger can
   * open two hundred sockets against it; there is no such pressure here, because there is
   * no way to reach this from outside the process. The composition root subscribes once
   * at boot and unsubscribes at shutdown.
   *
   * A listener here is called for facts about every event, so it must **never** be used
   * to serve one — that is exactly 1.0's single global `EventEmitter`, where each
   * subscriber was trusted to compare party names inside its own callback.
   */
  subscribeAll(listener: EventListener): Unsubscribe
}
