# ADR 0030 — Guest e-mails: an address a guest gives for one party, written to nobody else, never shown to the host, and a mail that carries almost nothing of what anyone typed

## Status

Accepted (2026-12-17). **Amends** [ADR 0017](0017-guest-rsvps.md) (decision 7, "no e-mail address or phone number is held", and the
consequence "nothing is sent by the server and no address enters EventSlide") and [ADR 0019](0019-host-mail-notices.md) ("no
guest is ever written to", and the rejected alternative "a mail to guests with a receipt").

## Date

2026-12-17

## Context

Until now EventSlide never wrote to a guest. The reasons were sound (ADR 0017: no address enters the box; ADR 0019: a mail is a
convenience, nothing of a guest in a mailbox), and they left real holes. A guest who changes phone loses the right to change or
erase their reply (the token exists only in their browser). A guest promoted from the waiting list is not told. A change of hour or
of venue reaches only those who reopen the page. The "maybe" replies are chased by hand. A cancellation is told to nobody. The
host, for their part, is not told that a place was freed while guests wait, and a host who did not tick the daily summary never
learns that it exists.

Spec 45 adds an **optional address**, given by the guest who wants it, for one party, and nine mails. This ADR is the argument
for that data and the rules the mails follow. The mails, the routes and the pages come in the pull requests of the spec.

## Decision

1. **The address is optional, given with the reply, for one party.** A box that unchecks nothing writes to nobody: the field is a
   checkbox, **unchecked**, in the guest's page, and the server receives an address or nothing. Basis: consent. Purpose: the mails of
   this party. Duration: that of the reply at most. It is stored in clear (`guest_rsvp_contacts.email`: the box has to write to it)
   in a row that goes **with its reply** (`ON DELETE CASCADE`: the guest's erasure, the host's, the expiry, the purge, the client's
   erasure). "Stop receiving" erases the address and keeps the reply.
2. **The host never sees an address.** Not in a DTO, not in the CSV, not in a stream, not in the audit log. The host sees **who
   gave one** (an envelope on the reply) and how many, so that they know whom to remind themselves (decision 45-2). A test searches
   every JSON answer of the console for the address.
3. **Nothing a guest typed is in a mail, and almost nothing the host typed.** No name, companion, diet, message, answer or absent
   guest's word. Of the host's words only the **title and the venue's name**, each on one line, 80 characters, replaced by "your
   invitation" or left out when they contain a web address, a domain or a phone number (`guestMailSafeLine`). Never the postal address, the
   programme or the host's word: they stay on the page. The form is public, an address may be typed by a third party, and a host who
   signed up alone must not be able to make the relay carry a text of their choosing. The templates receive `GuestMailFacts` and
   nothing wider; a leak test feeds every one of those texts and asserts none appears in any of the nine mails.
4. **A third party can type an address, and there is no double opt-in** (decision 45-4: a mail to confirm would lose most
   addresses). What the victim receives is therefore limited by construction (decision 3) and by counters that **do not live with the
   reply**: 5 receipts, 3 recovery mails and 10 mails of any kind per address and per day across the whole box (`guest_mail_throttle`, keyed by the
   SHA-256 of the normalised address, no salt), 200 mails per party and per day, 3 address changes per reply and per day (counted in their own table, so erasing the address and giving one again does not start the count over), the
   existing rate limiters, the day's budget, and "stop receiving" in every mail. Erasing a reply and giving it again resets nothing.
5. **Every mail carries two links** (the action and "stop receiving") **and, when the box is served over https, a one-click
   `List-Unsubscribe`** (RFC 8058): the guest has no account where to switch anything off. The stop link is a page with a button, and
   **no GET ever erases** (security scanners follow links); the one-click `POST` is outside the CSRF gate on purpose, as the gallery's
   and the signup's routes are, and the stop token travels in the path (masked in the logs) and in the fragment, never in a query.
6. **Noted before sent, valid for a while, read again just before the send.** The rules of ADR 0019 (decisions 3 and 7) apply: a
   ledger row decides who sends (`guest_mail_notices`), a mail that is late is noted without being sent, and the reply, its address
   and the mail's condition are **read again for each recipient**, and a **gate** is asked before anything (`GUEST_MAILS`, the invitation's switch, its cancellation, the event taken down, the client suspended or closing: a cancelled invitation sends only `cancelled` and `restored`): a reply that became "no", was erased or lost its address receives
   nothing. The ledger row says **how** it was settled (`sent` only once the relay accepted the mail, `skipped` otherwise), and only `sent` counts as a mail; the claim that precedes the relay checks the address still exists. A place taken in a counter is given back when a later step refuses the mail. A queue (promotion, cancellation, reinstatement) is replayed by the hourly sweep until the mail stops being worth sending.
7. **A mail is never the only way to know.** Everything a mail says is on the invitation's page. Without a relay nothing exists: no
   field, no mail, no datum (`Mailer.canDeliver`).
8. **Budget.** Guest mails take their places under `GUEST_MAIL_MAX_PER_DAY`, **lower** than `MAIL_FOLLOWUP_MAX_PER_DAY`, so the hosts'
   mails keep their room (a second counter, `mail_daily_counts.guest_count`, in the same conditional statement); a boot with the guests' ceiling at or above the hosts' is refused. A grouped send takes
   its places by batches of ten and the sweep resumes; the evening before is served last. What the budget refuses and that has become
   stale is counted and told to the host as a number.
9. **Off by default on a self-hosted box** (`GUEST_MAILS=off`): this is a new personal datum, and the operator must have said so in
   their privacy policy. The hosted instance sets it `on`. A host switches it per invitation (`guest_mails`, on by default).
10. **The mails of the host** (H1 "a place was freed", H2 "your first reply arrived") follow ADR 0019 unchanged: figures only,
    family `rsvp`, to the owners.

## Consequences

### Positive

- A guest who changes phone gets their reply back; a promoted guest, a changed hour and a cancellation reach the people they concern.
- The host learns that a place is free, and the data that makes it possible leaves the host's reach.

### Negative

- **A new personal datum**: an address per reply, in clear. The records of processing, the privacy policy (app and site) and the
  hosted terms of use must say so: the operator's, not code's, to write. `docs/SECURITY.md` gains the datum, the route outside CSRF
  and the log rule.
- A third party can make the box write a short, filtered mail to an address they typed. The counters bound it to a handful a day
  per mailbox on the whole box; a victim can stop it in one click.
- Each mail the box writes spends the relay's free quota: the second ceiling keeps the hosts' share.

### Neutral

- **`guest_invites.mailed_details` starts NULL** on the invitations that exist: the hour is read in an IANA zone, which SQL cannot do. PR 5 seeds the baseline from the invitation as it was, on the first save, **before any change mail can be written**: until then `changedFields(null, …)` finds nothing and no false change is ever mailed.
- The household's link, shared by the host (sometimes in a group), lets whoever holds it change the address of that household's
  reply: the link already gives the right to change the reply, and the change count per day is bounded.
- A recovery request made by a third party does not break the guest's access: the old token stops only when the link is opened.
  Three requests per day and address can block recovery for a day for one mailbox (accepted; the guest can ask the host).

## Alternatives considered

- **A double opt-in.** Refused: most addresses would be lost on the way, and what a victim receives is filtered (decision 3).
- **Letting the host see the addresses, to write to them.** Refused: it would turn the box into a mailing-list harvester
  for hosts, and our own promise is that no address is collected for the host (decision 45-2).
- **A free message from the host to all the guests.** Refused: a text the host chooses, carried by our relay, to addresses typed by
  the public.
- **A salt per event for the counters.** Refused: one mailbox would be counted once per party, which is the abuse the ceiling is for.
  The table holds no address and is erased after two days.
- **A `Reply-To` towards the host.** Refused: it exposes the host's address; later, if they ask.
- **Mailing the postal address.** Refused: the page shows it only to replies that may see it (spec 33), and the form is public.

## Related

Spec 45. [ADR 0017](0017-guest-rsvps.md) (guest replies), [ADR 0019](0019-host-mail-notices.md) (host mail notices, whose ledger,
budget and sweep these reuse), `docs/SECURITY.md`, `docs/OPERATING.md`.
