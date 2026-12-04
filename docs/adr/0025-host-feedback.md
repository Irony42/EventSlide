# ADR 0025 — The hosts' feedback: when the box asks, what is agreed to, what survives

## Status

Accepted (2026-12-04).

## Date

2026-12-04

## Context

The maintainer wants to know what hosts think of the box once an evening went well, and to be able to quote the ones who
agree on the product's site (spec 43). That touches three things the product has been careful about: the host's account (a
person's words, signed), the purge (an album and its client disappear on a schedule, and a client can be erased at once), and
the mails (spec 32: one mailbox, notices that stay worth sending, never a campaign).

The feedback is **not** content of the event: it is written by the host, about the box, to its operator. It is also the only
text on the box that may legitimately outlive the account that wrote it, because the author chose to publish it elsewhere.
That is why it gets its own tables, its own erasure rule and its own audit action, instead of hanging off an event or a client.

## Decision

### When the box asks

- **An evening counts as finished** (`src/domain/feedback/finishedEvent.ts`) when it was opened, received at least **10**
  photographs or clips from its guests (rehearsal photographs, taken-down ones and the host's own are not counted), and it is
  either closed or archived, or its last photograph is **36 hours** old or more. Nobody closes a wall, so an evening that
  lived and went quiet is finished. Rules of the domain, not of a query: the repository returns the evenings that may be
  finished with a loose date bound, `finishedAt` decides.
- **An evening stays worth asking about for 60 days** after it finished (`OFFER_WINDOW_MS`, also the freshness of the mail).
- **Who is asked**: the owner of the client the evening belongs to, **one evening at a time** (the most recent finished one),
  and nobody who already gave a feedback or said "never". "Later" hides the card until another evening finishes. The server
  chooses the evening; a request never names one that is not the current ask (`404 feedback.notAsked`), so an account cannot
  write about another account's evening.
- **One mail, once per account, ever** (`host_feedback_mailed`): a notice of the `event` family of spec 32 (same order:
  stale, quiet hours, the account's switch, the day's budget, noted before it is sent), key `ask:<userId>`. The ledger of spec 32
  is per event and goes with the event, so a table of its own says that the account was written to. It is in the client's
  language. "Later" sends no second mail: the card in the console is the reminder.
- `HOST_FEEDBACK=off` (the default) hides the asking: the card, the `POST` and `PUT /ask` routes (404), the sweep, the operator
  page. Reading, taking back and deleting a feedback already given stay open: a consent cannot hang on a setting.
- "Later" is about one evening: that evening is never offered again, even when a late photograph moves its end. Deleting one's
  own feedback writes a "never", so the card does not come back once the row that said "answered" is gone.

### What is agreed to

A feedback is a rating (1 to 5) and a text of at most 2 000 characters, private by default. Publishing is a separate, explicit
choice (`publish`) that needs a text and carries a **consent** (`consent_version` 1, `consented_at`) naming the site
(`HOST_FEEDBACK_SITE`) where it may appear. The author may add a signature (at most 40 characters, otherwise anonymous) and an
occasion from a closed list. The operator may publish **only** what its author agreed to publish (`409
feedback.notPublishable`); the operator's status (`new`, `published`, `set_aside`) never leaks to the author.

### What survives a purge

The feedback table has **no foreign key to the event or the client**: the purge of an album and the erasure of a client do not
cascade into it. The author's own foreign key is `ON DELETE SET NULL`. So a feedback outlives the evening it is about and the
page of the operator shows the client's name while it exists (`clientName`, `null` once gone). Not the evening's name: the
console shows shapes and sizes, never what a client made.

### The tombstone

Taking back what was agreed must be possible without the box keeping the words, and the operator must learn that something
has to come off the site.

- **Stop publishing** (`PATCH /api/me/feedback {publish:false}`): the author keeps their feedback (text private, signature and
  occasion dropped, consent cleared). One that **may be on the site** becomes `withdrawn` (a **trace**) and the operator is
  mailed to remove it. "May be on the site" is leave to publish with status `new` or `published`: "Copy for the site" is offered
  before "Mark published", so an entry can be online while still `new`.
- **Erasure** (the author deleting it, deleting the account, or the erasure of the client): one that cannot be on the site is
  deleted. One that may be, or that is already `withdrawn`, becomes a **tombstone**: no author, empty text, no signature, no occasion, no
  consent, status `withdrawn`, publish off. It keeps its id, its rating, its date and its evening's identifiers so the operator
  can find it on the site, and the operator is mailed unless a withdrawal already told it.
- The operator's page never says the text or the signature of a `withdrawn` row, whatever is stored (the author may still hold
  theirs), and may clear the trace once removed from the site (`DELETE`): a trace nobody holds is deleted, one its author
  still holds is only set aside, anything else is `409 feedback.notWithdrawn`.

### Audit and mail

One new audit action, `account.feedbackStatusSet` (details: `published`, `setAside`, never the text). The operator is mailed in
French about a new feedback and about a published one taken back, to `FEEDBACK_NOTIFY_EMAIL` when set; a box with no relay or
no address says nothing, and a mail that cannot be sent never blocks what it is about.

## Consequences

### Positive

- A host's words can outlive the evening and the account, and still be taken back: the operator is told, and what the box
  keeps is a trace with no text.
- The mail is bounded: one per account, ever, with the spec 32 rules (quiet hours, the account's switch, the day's budget).
- Off by default: a box that sets nothing keeps its behaviour.

### Negative

- The retention sweep gets one more step (`askForFeedback`, run by the timer and by `npm run purge`), and erasing an account
  or a client touches one more table (`FeedbackErasure`).
- The operator's page is the one operator answer that carries words, so the content-free sweep of `/api/site` has one
  documented exception.

### Neutral

- `HOST_FEEDBACK=on` requires `SITE_ADMIN=on` (the operator reads the answers in its console) and `HOST_FEEDBACK_SITE`.
- One new audit action, `account.feedbackStatusSet`.

## Alternatives considered

- **A column on the event or the client**: it would go with the purge, which is the opposite of what a published quote needs.
- **Keeping the text in the tombstone** "to find it on the site": the text is the personal data; the id, rating and date are
  enough to locate it.
- **Asking at the end of every evening**: a host with ten events would be asked ten times. One card, one mail, the rest is
  the host's choice.
- **Reusing the per-event notice ledger for "once per account"**: it cascades on the purge, so the account would be written to
  again after its first evening was purged.

## Related

- ADR 0019 (host e-mail notices), ADR 0007 (the hosted instance).
- Spec 43.
