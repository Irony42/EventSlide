# ADR 0031 — The event's menu: a table of its own, not the invitation and not the settings

## Status

Accepted (2026-12-21).

## Date

2026-12-21

## Context

Spec 52 lets a host write the menu of a meal once and use it in two places: printed on the tables (the console reads it
and the browser prints it) and shown on the guest invitation page under "Au menu". The menu is a list of courses, each
with an optional label and one to six dishes, at most seven courses and sixteen dishes in all (the limits live in
`src/domain/events/eventMenu.ts`). Two places already hold host-written content of an event, and both were considered
first.

## Decision

1. **The menu has a table of its own, `event_menus`** (migration 060): `event_id` as primary key with
   `ON DELETE CASCADE`, the courses as JSON checked by `json_valid`, `show_on_invite` and `updated_at`. One row per
   event that has a menu; a menu with no course has no row. Reads are lenient (`restoreEventMenu`): a stored menu that a
   later rule refuses is read with less, never failing, as the practical information is.
2. **Not in `guest_invites`.** `PUT /events/:slug/guest-invite` **creates the invitation row** on its first change, and
   the invitation screens (editor, households page, link) turn to "configured" from then on. A host who only wrote a
   menu for the table cards would find an invitation that exists, with a link and a token, and nothing to say. The menu
   is useful with no invitation at all (printed cards), so it cannot live in the row that stands for one.
3. **Not in `events.settings`.** The settings are a flat list of switches and small values, each decided field by field
   in `EventSettings` and carried over by `carriedOverSettings`. A list of courses of free text, with its own limits and
   its own error codes, does not belong in that object, and the settings are sent whole to every reader of the event
   (the wall, the guest feed): the menu is the host's console's and the invitation's, and nobody else's.
4. **Who reads it.** The host's routes (`GET`, `PUT /events/:slug/menu`) are `manageEvent`: the owner and a
   co-organiser. A moderator is refused, since the menu will sit next to the guests' replies in the table printouts,
   which are `manageEvent` data. The guests read it only through `GET /api/i/:token`, which carries the courses (never
   the switch) when `showOnInvite` is on, the invitation is switched on and the party is neither over nor cancelled,
   exactly as the practical information is (ADR 0020).
5. **One audit line per real change**, `event.menuSaved`, never a word of the menu (the dishes are the host's own text).
   A save that changes nothing writes and audits nothing.
6. **Copied by `duplicateEvent`**, switch included, whether or not an invitation exists. Nothing else about it is
   copied through the invitation.
7. **No live event on the bus.** Only the host who writes it and the public page read the menu; neither needs a push.

## Consequences

### Positive

- Saving a menu touches nothing of the invitation, and the menu works with no invitation at all.
- Deleting an event deletes its menu through the foreign key; there is no separate purge path.
- A later field of the menu (allergens, a price) is a change of the JSON and of the domain, with no migration, as long
  as the lenient reader keeps ignoring what it does not know.

### Negative

- One more table and one more port (`EventMenuRepository`) for a short list of strings.
- The copy of an event has one more thing to carry (`duplicateEvent`).

### Neutral

- The menu is not translated. The dishes are the host's words; only the heading of the section follows the invitation's
  language.
- Nothing new to back up: the table is in the database file.

## Alternatives considered

- **A `menu` column of `guest_invites`.** Rejected: its first write would create the invitation row (point 2).
- **A `menu` key of `events.settings`.** Rejected: a flat object of switches, sent whole to every reader of the event (point 3).
- **Menu text inside the practical information blocks.** Rejected: it would exist only with an invitation, be limited to six
  blocks of 300 characters, and could not be laid out as courses and dishes on a printed card.

## Related

- [ADR 0016](0016-guest-invitations.md), [ADR 0020](0020-invitation-practical-info.md): the invitation and what its page may show.
- Spec 52 (the table workshop), which prints the menu.
