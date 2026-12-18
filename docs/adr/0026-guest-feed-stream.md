# ADR 0026 — The guests' feed stream: a channel of its own, a closed allow-list, a gate on the signal

## Status

Accepted (2026-12-17).

## Date

2026-12-17

## Context

"Les photos de la soirée" (`/e/:slug/photos`) was a page you reloaded. The guests wanted it to move by itself, like the wall
does. A stream for a guest looked free: the wall already has `GET /events/:slug/stream`. It is not, for three reasons found in
the code:

- **The cap is per address.** `MAX_STREAMS_PER_CLIENT` (12) is counted on the client's address, and a room behind one venue
  Wi-Fi has one. Two hundred phones would meet `429`, and the 12 places would take the **projector's** own stream away
  (docs/API.md already said so: "no stream for a guest").
- **Each connection takes a subscriber slot of the bus**, 200 per event. A large evening would answer `503` to the projector.
- **That channel says too much for a phone**: `photo.uploaded`, `reaction.added`, `challenge.*`. It is public by default (an
  unlisted type is heard), which is right for a wall and wrong for the room.

The reveal gate (ADR 0013, spec 23) adds the sharp edge: on a disposable-camera evening the wall read answers an empty list
until the hour. A stream that signalled each approval would tell the room, by its timing and its count, what the read hides
(point 7 of ADR 0013: signals carry no photo id; this one must also carry no timing).

## Decision

1. **A route of its own**, `GET /api/events/:slug/feed/stream`, behind the guest cookie (`requireGuest`), limited **per guest**
   (2 open streams: a reload that overlaps its old socket), with counters of its own (1 000 on the box) so that phones cannot
   fill the places of the wall's or the console's streams. 600 per event inside the fan-out. All constants, not settings: they
   have to be checked against the container's file-descriptor limit and the proxy's connection limit before they move. A
   refusal is written before any header, like the wall's.
2. **One bus subscription per event, however many phones.** A channel per event holds the set of responses, a replay ring of
   64, one 15 s heartbeat and one check that the event is still served. The channel is released with its last connection, and
   its responses are in the hub's `openConnections`, so shutdown drains them.
3. **A closed allow-list.** `SignalAudience` gains `'guest'`, and `GUEST_FEED_SIGNALS` (`photo.moderated`, `photo.deleted`,
   `photo.captionChanged`, `guest.erased`, `event.statusChanged`, `event.settingsChanged`) is the only thing it hears. The
   public channel's default is the opposite (open), and stays so. `photo.uploaded` is out on purpose: it never shows a photo
   by itself (`photo.moderated` does), and a guest would learn that something waits in moderation.
4. **One collapsed frame**, `feed.changed`, without photo, count, author or moderation vocabulary. The phone re-reads
   `GET /wall`, which stays the only source of data and applies the gate itself. No use case reads photographs for this, so
   `publicReaders.guard.test.ts` is untouched (rule 11).
5. **The gate, on the signal.** Facts are gathered for 250 ms (twelve approvals give one frame). At the flush the channel reads
   the event (one `findById` per event per window) and, **while the evening is held, drops the photo facts**: no frame, nothing
   in the ring. `event.settingsChanged` and `event.statusChanged` carry nothing about photos and still go (the hour moved, the
   evening closed). The state is read at every flush and never cached: a host who moves the hour must not meet a stale answer.
   A failed read sends nothing (it never fails open) and tries again a second later.
6. **On the phone, a pure reconciler decides what moves.** `reconcileFeed` adopts the answer when the guest is at the top of a
   visible page (or asked: a tap, "Actualiser"), and otherwise keeps the cards where they are: new photos are counted for a
   sticky pill (the number comes from the answer's ids, never from frames), and a removed photo becomes a placeholder of the
   same height with no image, caption, reactions or save button (iOS Safari has no `overflow-anchor`). The scalars of the
   answer (the save switch, the reactions, the reveal) apply at once; only the list is held back.
7. **Battery and bad networks.** The stream stays open while the page is visible and 60 s after it is hidden, then is closed
   (its place is freed); a hidden page only marks the feed dirty and reads once on return if something happened. A reconnection
   reads after a draw of 0 to 3 s. A stream down for 20 s on a visible page is replaced by a read every 30 s, so that a
   refused stream (429, 503, a proxy that buffers) is a slower feed and never a frozen one.

## Consequences

### Positive

- A guest sees a photo approved by the host within about a second at the top of the feed, and a pill when scrolled.
- The wall's channel, the console's and their limits are unchanged.
- A new bus type is not heard by guests until it is listed. That is the point, and it costs one line to change.

### Negative

- A revoked guest keeps an open stream until it ends; the wall it re-reads is public, so nothing is lost. It is refused at the
  next connection (`403 guest.revoked`) and falls back to the poll and the manual refresh.
- The numbers (2 / 1 000 / 600) are not measured on the hosted box: the container's file-descriptor limit and the proxy's
  connection limit are to be checked before they ship.
- The 250 ms window and the client's 500 ms debounce delay an update by about a second.

### Neutral

- The behaviour of `EventSource` in a background tab of iOS Safari needs a real-phone check (the dirty flag, the 60 s close
  and the read on return are the answer on paper).
- No migration, no environment variable.

## Alternatives considered

- **Reusing `/events/:slug/stream` for guests**: the three reasons above.
- **A per-address cap raised for guests**: a number that is right for a room is wrong for a person.
- **Pushing the photos**: two code paths for one state, and an authorisation decision on the push side.
- **Caching the reveal state in the channel**: a host moving the hour would open a window in which a stale cache leaks.
- **An "En direct" indicator**: not asked for; the "Actualiser" button stays the one visible control.

## Related

- ADR 0013 (the reveal gate, point 7: signals carry no photo id), ADR 0023 (the wall remote).
- docs/API.md §7, docs/SECURITY.md §5.
