/**
 * Who may be told that a fact happened.
 *
 * Every fact of the bus reaches both SSE channels of an event (the public wall's and the
 * moderation console's), because most of them are for everybody: a photo appeared, the event
 * closed. A few are for the host's console alone, and a room full of strangers must not learn
 * from the wall's stream that "the host is preparing a book". They are listed here, closed, and
 * **the public channel is the default**: a type that is not named is public, and a new private
 * type has to be added to this list to stay private (the test pins every member).
 */
export type SignalAudience = 'public' | 'moderation' | 'guest'

export const MODERATION_ONLY_SIGNALS: readonly string[] = [
  'book.changed',
  // The host's draft of the book (spec 47): a screen of the console, never of a room.
  'book.draftChanged',
  'export.changed',
  // A voice message of the guestbook (spec 25). The wall re-reads its playlist on every public
  // signal, so a type left off this list would make every room read for a sound it never plays.
  'guestbook.voice',
  'voice.queued',
  // The messaging channels (spec 27): a group linked or unlinked is the host's list; a media queued wakes a
  // worker. Neither is anything the room should read its playlist for.
  'channel.mediaQueued',
  'channel.bindingChanged',
  // The guests' replies to the invitation (spec 30): the host's list re-reads. Nothing for a screen.
  'rsvp.changed',
  // A guest arrived (or renamed): the host's guest list and stats re-read (`useEventStats`). Nothing for a
  // screen, and public it let anyone holding the join code make every wall re-read its playlist by
  // joining without a cookie (L2 of the 05/12 review).
  'guest.joined',
]

/**
 * What a guest's phone is told on the feed's own stream (docs/adr/0026-guest-feed-stream.md). The
 * opposite default to the public channel: **closed**. A type that is not named here is not heard by
 * a guest, so a fact added to the bus tomorrow stays silent for the room until someone lists it.
 * `photo.uploaded` and `reaction.added` are left out on purpose: the first would tell a guest that
 * something waits in moderation (an upload never shows by itself, `photo.moderated` does), the
 * second is the wall's business and would wake every phone for each tap.
 */
export const GUEST_FEED_SIGNALS: readonly string[] = [
  'photo.moderated',
  'photo.deleted',
  'photo.captionChanged',
  'guest.erased',
  'event.statusChanged',
  'event.settingsChanged',
]

/**
 * `preparation.testChanged` (spec 38) is deliberately **not** in the list above: the wall and the
 * moderation console both read again on it, and it is the only way they learn that the rehearsal's
 * photograph came, was decided or went. It carries no data.
 */
export const canReceiveSignal = (type: string, audience: SignalAudience): boolean => {
  if (audience === 'guest') return GUEST_FEED_SIGNALS.includes(type)
  return audience === 'moderation' || !MODERATION_ONLY_SIGNALS.includes(type)
}
