# ADR 0020 — The invitation's practical information: one host-written link, and an address kept for those who come

## Status

Accepted (2026-11-30).

## Date

2026-11-30

## Context

Spec 29 made the guest invitation plain text throughout: a host's title, place, address and word are never rendered as a
link or as markup, so that a host's text cannot become a phishing link on a page that carries the event's colours and
the box's name. Spec 33 adds what wedding sites hold on one page (Joy, Zola, Appy Couple, Riley & Grey): the programme
hour by hour, the dress code, where to sleep, how to come, and **the gift list or the kitty**, which is a link by nature.
It also adds what WhatsApp Events and Apple Invites do: keep the address for the guests who said they come.

Two questions follow. May a host's text carry a link at all, and if so under what rule? And how does a guest who
answered read an address the page no longer sends, with no account and no stored contact (ADR 0017)?

## Decision

1. **One field makes a link, and only that one.** A practical block has `text` (plain, never scanned for links) and an
   optional `url`. The page renders `url` as a button, opened in a new tab with `rel="noopener noreferrer nofollow ugc"`,
   and **shows the link's host name in clear** beside it (`www.leetchi.com`), so the reader sees where it goes before
   pressing. Nothing is ever drawn out of the text.
2. **`https://` only, judged by one pattern** (`src/domain/shared/httpsLink.ts`): a host name made of labels ending in a
   letters-only top-level domain (no IP address, no `localhost`), an optional port and path, no space, **no credentials**
   (`user:pass@` never matches). It is the rule the operator's announcements already used (spec 32, A8), extracted so the
   two cannot drift apart; 300 characters at most.
3. **The link leaves with the party.** Practical information is dropped from the public page once the event is `over`,
   with the address and the word (spec 29): a link that outlives the evening by years is a link nobody watches.
4. **Abuse is the operator's to stop.** The page is unlisted and `noindex`; a host who uses it to send guests elsewhere is
   handled like any other content, by the operator's take-down (spec 25), which ends the page at once.
5. **The address kept for those who come is withheld by the server, not hidden by the page.** While the host's switch is
   on **and a guest may still answer** (the window `open`, or `full` where a yes waits), `GET /api/i/:token` does not send `address` at all and says `addressHidden: true`.
   A guest whose reply is "yes" or "maybe" reads it at `GET /api/i/:token/address` with **the key they already hold to
   that reply** (their reply token, or their household's link, in a header): no new secret, no account, no contact. A
   "no" or a place on the waiting list is refused; a page that is `over` answers the same neutral 404 as for an address
   that was never there. Once nobody can answer (replies off, closed by the host or the deadline, the party begun) the
   address is shown: keeping it back would keep it from every guest who had not answered in time, on the evening itself.
   **What it protects, said plainly**: the address of a link that circulates (a forwarded message, a link preview, a
   casual reader). Anyone holding the link can still answer "yes" with any name; the host sees that reply and may delete
   it. A punycode host (`xn--…`) is accepted by the link rule and printed as such, so a look-alike shows as what it is.
6. **Only the page is concerned.** The e-mail and the printed card go to the guests the host chose and keep the address;
   the share text already hides it by default (spec 29).

## Consequences

### Positive

- A host can point guests to a kitty, a hotel's booking page or a shuttle timetable without pasting a bare address
  into the word, where it would stay text.
- The phishing surface is one field per block, `https` only, with its destination printed in clear and a life no longer
  than the party's.
- The address of a party whose link circulates beyond the guests stays with the guests who answered.

### Negative

- A guest who answered "yes" on one phone and opens the page on another, with neither the reply token nor a household
  link, does not see the address: the host can resend the household link, or the guest can copy their private link, as
  for changing a reply (ADR 0017).
- A moment's place and the practical text are shown as written: a host who types the street into them shows it, whatever
  the switch. The editor says so beside the switch.
- The common link still sends every moment's programme (labels, hours and place names), as it already sent the labels:
  a host who invites some households to some moments only must send them their own links, which show only their moments.

### Neutral

- The e-mail, the printed card and the share text are unchanged by the address switch.
- No migration of existing rows is needed: the switch is off and the list empty for every invitation that exists.

## Alternatives considered

- **Turning URLs in the text into links** (autolinking): any text becomes a link, and the page cannot show the reader a
  destination it did not choose to show.
- **A list of allowed sites** (Leetchi, Lydia, the big registries): it would refuse the local caterer's or the hotel's own
  page, and keep the operator maintaining a list.
- **Hiding the address with CSS or in the page's script**: the address would still be in the answer, readable by anyone
  who holds the common link.
- **Sending the address inside every reply answer** (`GET | POST | PUT …/rsvp`): it spreads the rule over five answers
  and their tests; one read, asked when the page needs it, keeps it in one place.

## Related

- ADR 0017 (guest replies: no guest contact, keys in a header or a fragment).
- Spec 29 (invitations), spec 30 (replies), spec 32 (the operator's announcements, whose link rule is shared), spec 33.
