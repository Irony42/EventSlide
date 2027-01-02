# API — EventSlide 2.0

The HTTP contract. This document is the specification the server implements and the web
client consumes; when they disagree, this file is right and one of them is a bug.

Maintained by hand. An undocumented endpoint is an incomplete one — see
`.claude/skills/eventslide-http-endpoint/SKILL.md`.

> **Status.** Every route below is implemented, merged to `main` (the `deuxpointzero`
> branch it shipped on is gone from `origin`); nothing is marked **(planned)** any more.
> Last audited end to end against `src/interface/http/routes/*.ts`,
> `schemas/requestSchemas.ts` and `presenters/dto.ts`. Where this document and the code
> still disagree, §9 says so by name rather than leaving the reader to find out from a 400.

---

## 1. Conventions

|                 |                                                                    |
| --------------- | ------------------------------------------------------------------ |
| Base path       | `/api`                                                             |
| Encoding        | JSON, UTF-8. Uploads are `multipart/form-data`.                    |
| Timestamps      | ISO-8601 UTC strings, e.g. `2026-06-20T21:04:11.031Z`              |
| Ids             | Opaque UUIDv4 strings. Never assume order or meaning.              |
| Empty success   | `204 No Content` with no body                                      |
| Path parameter  | Written `:slug` here; the Express router spells it `:eventSlug`    |
| JSON body limit | 64 KB. Over it: `413 request.tooLarge`. Uploads go through multer. |

### Request validation

Every body, query string and path parameter is parsed by zod before it reaches a use
case (`src/interface/http/schemas/requestSchemas.ts`). Two consequences are part of this
contract:

- **Every body and every query schema is strict** (`z.strictObject`). An unexpected field is a **400**,
  not a silently ignored key. A client that sends `{ "name": …, "colour": … }` to an
  endpoint that knows nothing about `colour` is told so, rather than believing the value
  took effect. This applies to query strings too — including the wall's, which is why a
  projector URL must not carry tracking parameters.
- **A schema failure is always `400 request.invalid`**, never a per-field code.
  `details.fields` names up to ten offending paths, comma-separated, each once however many
  rules it broke, and never echoes the values:

  ```json
  {
    "error": {
      "code": "request.invalid",
      "message": "…",
      "details": { "fields": "joinCode" }
    }
  }
  ```

  The per-field codes documented under each endpoint (`joinCode.wrongLength`,
  `caption.tooLong`, `displayName.tooLong`, …) come from the **domain**, one layer
  further in. The two limits are deliberately layered: zod bounds the string loosely so
  an unbounded payload cannot reach the parser, and the value object applies the real
  rule and names it. A 120-character `displayName` is `400 displayName.tooLong`
  (the limit is 40); a 121-character one never reaches the domain and is
  `400 request.invalid`.

- **A body the server cannot read is the caller's `400`, never a `500`.** A JSON body that is not
  JSON, or whose `Content-Encoding` (`gzip`, `deflate`, `br`, `zstd`) it does not decompress
  under, is `400 request.invalid`. A multipart body that cannot be parsed (no boundary, cut short,
  a malformed part header, a part with no name, a multipart type other than `form-data`) is
  `400 upload.rejected` on every upload route. A disk that refuses the bytes stays a
  `500 server.unexpected`.

- **A path that is not valid percent-encoding is `400 request.invalid` too**, with no
  `details`: `/api/events/%E0%A4%A/wall`, `/g/%E0%A4%A`, a link copied with its last escape
  cut in half. The router refuses it when it matches the address to a route, before that
  route's handlers and before any lookup, so it is the same answer for every address and
  tells the caller nothing about whether the thing it names exists. (The gates mounted ahead
  of the routers — CSRF on a state-changing method, the session and the password-change
  gate — still answer first, as they do for any path.) It never echoes the parameter, which
  on a gallery, invitation or password-reset address is the credential, and it is not
  written to the log as a failure. On an address that carries a credential it goes out with
  the gallery's three headers (below). Two surfaces answer it in their own voice, because
  their contract is one refusal for every dead link: the shared gallery's API, below, and the
  invitation API.

- **`Permissions-Policy` is decided by the path of the page, and opens the microphone for the
  guest** (spec 25, voice messages). Every response carries `geolocation=(), payment=(), usb=(),
magnetometer=()` and one of two answers for the microphone: **`microphone=(self)`** on every
  page a guest can enter by (`/`, `/join`, `/join/<code>`, `/e/<slug>`, `/e/<slug>/upload`,
  `/e/<slug>/photos`, and anything else that is not named below), and **`microphone=()`** on the pages
  that never carry a guest: `/admin/**`, `/login`, `/g/**`, `/invite/**`, `/password/**`, the wall
  (`/e/<slug>/display`) and `/api/**`. The list names what is **closed**, because a document keeps the
  policy of the URL it was loaded from: `/` and `/e/<slug>` are doors a guest enters by before the
  client sends them on, and the service worker's offline fallback answers a failed navigation with
  the cached `/` and the headers stored for it. The match ignores case, empty and `.` segments and
  percent-encoding (`/%61dmin` is the console), and a path that does not decode is closed. A test
  keeps every call that asks for the microphone under `web/src/features/guest-upload/`.

### Errors

Every failure has the same body:

```json
{ "error": { "code": "photo.notFound", "message": "…", "details": {} } }
```

`code` is a **stable machine string** and part of this contract; renaming one is a
breaking change. `message` is for logs and developers — the client picks the sentence
from `code` via `web/src/lib/i18n/`, in the language the reader is in, and must never
display `message`. `details`
carries structured context (`{ "max": 140 }`) and never a path, a SQL fragment, or
personal data.

Status codes come from the domain error kind, mapped in one place
(`src/interface/http/presenters/send.ts`):

| Kind              | Status | Meaning here                                                                   |
| ----------------- | ------ | ------------------------------------------------------------------------------ |
| `invalid`         | 400    | The request could not be parsed into valid values                              |
| `unauthenticated` | 401    | No principal, or an invalid/expired credential                                 |
| `forbidden`       | 403    | A principal, but not one allowed to do this                                    |
| `notFound`        | 404    | Absent, **or** present but outside the caller's scope                          |
| `conflict`        | 409    | Collides with existing state, or an illegal transition                         |
| `gone`            | 410    | It was there and is gone for good: an expired or used rehearsal link (spec 38) |
| `timedOut`        | 408    | The client did not finish sending its request in time                          |
| `quotaExceeded`   | 413    | A deliberate limit stopped the action                                          |
| `rateLimited`     | 429    | Too many attempts. `Retry-After` is set                                        |
| `unexpected`      | 500    | A bug or an unavailable dependency                                             |

**Caching.** Everything under `/api` is `Cache-Control: no-store` unless its own entry says otherwise:
the media of a photograph (§4, `immutable`, because its name is its content hash) and the event
streams (§7) set their own. A route does not have to remember to say it, and one that forgot used to
answer the host's list of moderators, with their e-mail addresses, with no header at all.

**404 and 403 are used deliberately.** A photo, guest or reaction belonging to another
event returns **404**, not 403 — a 403 would confirm the resource exists and turn the
endpoint into an enumeration oracle. **So does a guest token that names another event**: it is
`404 event.notFound` too, whatever the status of the event asked about. 403 is only for a principal
who is genuinely in scope but lacks the role.

Concretely, in `middleware/authz.ts`: no session on an event-scoped route is
`401 auth.required` **before** the slug is looked up, so an anonymous request cannot be
used to discover which events exist; a session with no membership of that event is
`404 event.notFound`; and a member whose role is too weak for the route is
`403 auth.forbidden` with `details.required`. The use cases repeat the same three
answers, so the rule holds even when one of them is called from somewhere else.

### `mustChangePassword` — enforced server-side

A signed-in account whose `mustChangePassword` is set gets `403
auth.passwordChangeRequired` on **every** mounted `/api` route except three:

- `GET /api/auth/me` — so the client can still learn the flag is set at all
- `POST /api/auth/password` — the only way to clear it
- `POST /api/auth/logout` — leaving is never refused

`GET /api/health` and `GET /api/ready` are mounted ahead of the whole session stack and
carry no principal to ask about, so this does not apply to them either — not an
exemption, since there is nothing here for it to exempt. Every other route, including
ones that would otherwise be reachable by anyone (the wall, `POST /api/join`), is refused
the moment the caller is signed in with the flag set: the flag is about the account, not
about the route. `middleware/authz.ts`'s `requirePasswordCurrent` is the gate, mounted on
`/api` ahead of every router; `docs/SECURITY.md` §2 has the fuller argument, including why
the flag is read from storage on every request rather than carried in the session cookie.
Today only `web/src/features/auth/MustChangePasswordGate.tsx` — a client-side redirect —
enforced this; the gate above is what makes it authoritative rather than a courtesy to a
cooperating browser.

### Cross-cutting error codes

These are not attached to one endpoint and every client must handle them. Each has copy
in `web/src/lib/i18n/fr.ts` — and, because `errors` is one of the translated sections,
in the other four tables too, which the build enforces. A code with none renders the
generic fallback sentence to a guest, which is why the lists are kept in step.

| Code                          | Status | When                                                                             |
| ----------------------------- | ------ | -------------------------------------------------------------------------------- |
| `request.invalid`             | 400    | A zod failure, an unreadable JSON body or cursor, or a mis-encoded path          |
| `request.tooLarge`            | 413    | A JSON body over 64 KB                                                           |
| `request.csrfMissing`         | 403    | No `es_csrf` cookie, or no `X-CSRF-Token` header                                 |
| `request.csrfMismatch`        | 403    | The header does not equal the cookie                                             |
| `auth.required`               | 401    | A route needs a principal and there is none                                      |
| `auth.forbidden`              | 403    | In scope for the event, role too weak; or not the site operator                  |
| `auth.passwordChangeRequired` | 403    | Signed in, `mustChangePassword` set, and the route is not one of the three below |
| `auth.invalidToken`           | 400    | A password-reset link that is dead for any reason (see `confirm`)                |
| `auth.secondFactorRequired`   | 403    | An operator's session has not passed the second factor and the box requires it   |
| `auth.stepUpRequired`         | 403    | An irreversible action without a password-and-code confirmation made in 5 min    |
| `auth.invalidSecondFactor`    | 401    | A code or recovery code that is wrong, spent, or of the wrong shape              |
| `auth.secondFactorExpired`    | 401    | The half-finished sign-in is over (see `login/2fa`)                              |
| `feature.unavailable`         | 404    | A feature this box is not configured for (today: reset by mail, with no relay)   |
| `guestToken.expired`          | 401    | The device token is past its 36 hours                                            |
| `guestToken.badSignature`     | 401    | The device token does not verify                                                 |
| `guestToken.malformed`        | 401    | The token is unreadable, or its guest row no longer exists                       |
| `route.notFound`              | 404    | No such `/api` endpoint — answered in the API's own error shape                  |
| `server.unexpected`           | 500    | A bug. `details.requestId` matches the `X-Request-Id` header                     |

The one `server.unexpected` with an empty `details` is the answer for a route mounted without its authorization middleware (a wiring bug the server's own routes cannot reach): the error handler stamps `requestId` only into the failures it did not expect.

### Principals

| Principal            | Credential                                                                        | Established by         |
| -------------------- | --------------------------------------------------------------------------------- | ---------------------- |
| **Host / moderator** | `es_session` cookie, `HttpOnly` `SameSite=Lax`                                    | `POST /api/auth/login` |
| **Guest**            | `es_guest` cookie, `HttpOnly` `SameSite=Lax`, HMAC-signed and scoped to one event | `POST /api/join`       |
| **Link holder**      | a gallery token in the path; for a protected link, an `es_gallery` unlock cookie  | a host, §6 share link  |
| **Public**           | none                                                                              | —                      |

Two cookies are not credentials. `es_csrf` is the CSRF value (below). **`es_device`** is set by a
completed `POST /api/auth/login` (and by `POST /api/auth/password`) and is a key for the sign-in throttle's bucket, not a principal:
it authenticates nobody and skips no step of a sign-in (see `POST /api/auth/login` and
docs/SECURITY.md §5). `HttpOnly`, `SameSite=Strict`, `Secure` behind TLS, `Path=/api/auth`, 90
days, renewed by every successful sign-in and kept across a sign-out.

A guest token grants: upload to **that one event** while it is `live`, deletion of
**their own** photo inside the grace window, a caption on their own pending photo, a
reaction, changing **their own** display name, **erasing everything they sent to that event** (`DELETE …/guests/me`), and reading and acknowledging the event's privacy
notice for **that device**.
Nothing else. It is checked against the event in the URL on every request,
and the named guest row must not be revoked.

A gallery token grants one thing: reading the **published** photographs of one event, in
full resolution, while the link is open and its creator still owns the event. It is not a
guest token and carries no event in the URL; §2's shared gallery routes resolve everything
from it.

### `/api/site` and `/api/site/*` — reserved for the box's operator

The namespace for running one box for other people (roadmap §10.9): `/api/site` itself and
every path below it, at a segment boundary — `/api/sites` is not in it and answers as any
unknown path does. What it carries is below: the box's **reads** (clients, a client's events, accounts,
the audit log, the defaults a new client starts with) and the operator's **acts on a client and its
owner** (open one, rename it, change its ceilings, invite into it, reset a password). Its suspension and resumption are here as well;
The operator's acts on **accounts** (switch off, switch on, delete) and on the **end of an engagement**
(offboard) are here too.

A state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`) without a valid token meets
CSRF (below) first, in both modes — `403 request.csrfMissing` or `request.csrfMismatch` —
before this table applies. What is already contract is how the namespace itself answers
once a request is past that gate:

| `SITE_ADMIN`                      | Caller                                                           | Answer, on `/api/site` or any `/api/site/*` path                                   |
| --------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `off` _(default)_                 | anybody, signed in or not, operator or not                       | `404 route.notFound` — status, body and headers exactly as for a path nobody wrote |
| `on`                              | no session                                                       | `401 auth.required`                                                                |
| `on`                              | signed in, not the operator — or an operator now disabled        | `403 auth.forbidden`, `details: { "required": "operator" }`                        |
| `on`, `REQUIRE_OPERATOR_2FA=true` | the operator, whose session has **not** passed the second factor | `403 auth.secondFactorRequired` — see "The second factor" in §5                    |
| `on`                              | the operator, on a path no route claims                          | `404 route.notFound`, as anywhere else under `/api`                                |

Off, the namespace is **not mounted**, rather than mounted and refusing, so a box that never
asked for administration exposes no operator surface at all. That does not hide the mode,
and is not meant to: the table answers an anonymous caller `401` in one mode and `404` in
the other, and `features.siteAdmin` on `GET /api/about` (§2) states it outright. On, `requireOperator` is
applied to the namespace as a whole, so every route that lands under it inherits the check
without restating it. The operator is the account whose site role is `operator`, read from
storage on every request, and the role grants nothing inside any event — docs/SECURITY.md §2.

The web client does not probe this namespace to learn the mode. It reads
`features.siteAdmin` from the public instance-information endpoint, `GET /api/about` (§2),
which is derived from the very setting that decides whether the namespace is mounted, so
the two cannot disagree. The operator's console, `/admin/site` (G2-15, docs/SECURITY.md §23),
is registered only where that flag is true, and offered only to an account whose
`GET /api/auth/me` says `canOperateSite`: two flags, two questions, and neither is an
authorisation, since every request below is judged by the gate described here.

**What the namespace is.** Every route below is behind `requireOperator` and, where the box asks for
one, the second factor (the table above). **Every route that changes something is also behind
`requireStepUp`** (§5): the session must have confirmed the person with their password, and a fresh code
where they have an authenticator, within the last five minutes, or the answer is **403
`auth.stepUpRequired`** — **before the body is read**, so a body is never parsed for a caller who may not
send it. That is stricter than the plan's table, which names the irreversible acts only; a console prompts
once before a session of writes. The reads ask for none. A state-changing request meets CSRF first.

| Route                                                 | What it is                                                        | Step-up | Audit line(s)                                            |
| ----------------------------------------------------- | ----------------------------------------------------------------- | :-----: | -------------------------------------------------------- |
| `GET /api/site/clients`                               | every client with its ceilings and what it uses                   |    —    | —                                                        |
| `GET /api/site/clients/:clientId/events`              | one client's events as shapes and sizes                           |    —    | —                                                        |
| `GET /api/site/clients/:clientId/stats`               | one client's figures: totals and one entry per event              |    —    | —                                                        |
| `GET /api/site/accounts`                              | every account, by address                                         |    —    | —                                                        |
| `GET /api/site/activation`                            | the activation funnel: counts over a period                       |    —    | —                                                        |
| `GET /api/site/stats`                                 | the instance statistics: counts, sizes and instants over a period |    —    | —                                                        |
| `GET /api/site/diagnostic`                            | which optional capabilities work: a state each                    |    —    | —                                                        |
| `GET /api/site/server`                                | the box's room, pulse, load and services (server monitor)         |    —    | —                                                        |
| `GET /api/site/audit`                                 | the audit log                                                     |    —    | —                                                        |
| `GET /api/site/client-defaults`                       | the ceilings a new client starts with                             |    —    | —                                                        |
| `POST /api/site/clients`                              | open a client and invite its owner                                |   yes   | `client.created`, `invitation.issued`                    |
| `PATCH /api/site/clients/:clientId`                   | rename a client                                                   |   yes   | `client.renamed`                                         |
| `PUT /api/site/clients/:clientId/ceilings`            | change a client's ceilings, **with a reason**                     |   yes   | `client.ceilingsChanged` (and `client.periodReset`)      |
| `POST /api/site/clients/:clientId/suspend`            | freeze a client                                                   |   yes   | `client.suspended`                                       |
| `POST /api/site/clients/:clientId/resume`             | lift a suspension                                                 |   yes   | `client.resumed`                                         |
| `GET /api/site/events/lookup?q=`                      | which event a slug, code, address or exact name names             |    —    | —                                                        |
| `GET /api/site/events/:eventId`                       | one event's takedown state                                        |    —    | —                                                        |
| `GET /api/site/photos/:photoId`                       | where a photograph is, and whether it is down                     |    —    | —                                                        |
| `POST /api/site/photos/:photoId/take-down`            | take a photograph down by its id, **with a reason**               |   yes   | `photo.takenDown`                                        |
| `POST /api/site/photos/:photoId/restore`              | put it back                                                       |   yes   | `photo.restored`                                         |
| `GET /api/site/guestbook-entries/:entryId`            | where a guestbook message is, and whether it is down              |    —    | —                                                        |
| `POST /api/site/guestbook-entries/:entryId/take-down` | take a guestbook message down by its id, **with a reason**        |   yes   | `guestbook.takenDown`                                    |
| `POST /api/site/guestbook-entries/:entryId/restore`   | put it back                                                       |   yes   | `guestbook.restored`                                     |
| `POST /api/site/events/:eventId/take-down`            | take a whole event down, **with a reason**                        |   yes   | `event.takenDown`                                        |
| `POST /api/site/events/:eventId/restore`              | put it back                                                       |   yes   | `event.restored`                                         |
| `POST /api/site/events/:eventId/purge-hold`           | hold an event's purge (evidence), **with a reason**               |   yes   | `event.purgeHeld`                                        |
| `POST /api/site/events/:eventId/purge-release`        | release the hold                                                  |   yes   | `event.purgeReleased`                                    |
| `POST /api/site/clients/:clientId/invitations`        | invite somebody into a client's account                           |   yes   | `invitation.issued`                                      |
| `POST /api/site/accounts/:userId/password-reset`      | reset an account's password                                       |   yes   | `account.resetRequested`, `account.resetIssued`          |
| `POST /api/site/clients/:clientId/offboard`           | end an engagement                                                 |   yes   | `client.offboarded`                                      |
| `POST /api/site/clients/:clientId/erase`              | delete a client at once, with everything it holds                 |   yes   | `client.erased`, `account.deleted`, `client.finalized`   |
| `POST /api/site/accounts/:userId/disable`             | switch an account off                                             |   yes   | `account.disabled` (one line per client)                 |
| `POST /api/site/accounts/:userId/enable`              | switch an account back on                                         |   yes   | `account.enabled` (one line per client)                  |
| `DELETE /api/site/accounts/:userId`                   | delete an account (erasure request)                               |   yes   | `account.deleted` (one line per client)                  |
| `GET /api/site/signups`                               | the confirmed signup requests of one state (spec 31)              |    —    | —                                                        |
| `POST /api/site/signups/:signupId/approve`            | approve a request: open the client, invite its owner              |   yes   | `signup.approved`, `client.created`, `invitation.issued` |
| `POST /api/site/signups/:signupId/refuse`             | refuse a request, with no reason                                  |   yes   | `signup.refused`                                         |
| `GET /api/site/announcements`                         | the announcements to the hosts and how far they went              |    —    | —                                                        |
| `POST /api/site/announcements`                        | write an announcement to every host (spec 32, A8)                 |   yes   | `account.hostAnnouncementSent` (a number)                |
| `GET /api/site/feedback`                              | the hosts' feedback, at most 200 rows (spec 43)                   |    —    | —                                                        |
| `PATCH /api/site/feedback/:feedbackId`                | publish, set aside or reopen a feedback (spec 43)                 |   yes   | `account.feedbackStatusSet` (two booleans)               |
| `DELETE /api/site/feedback/:feedbackId`               | clear the trace of a published feedback taken back                |   yes   | —                                                        |

**The reads show shapes and sizes, never what a client or a guest made.** A client row is an id, a name,
its ceilings, the instants it was created, suspended and set to be purged, and four counts and a byte sum;
an event row is an id, a status, instants, a quota and what is used; an account row is an id, an address, a
role on the box, instants, whether it must change its password, the number of events it owns and the
clients it belongs to. There is **no** event name, slug or join code, no photograph or caption, no guest or
guest's name, no mission prompt, no account display name, no contact address and no hash or token of any
kind in any answer of the namespace (docs/SECURITY.md §18 and §22). Every read is `Cache-Control: no-store`.

**Pages** are keyset pages, newest first. `limit` is 1 to 200 (50 by default); `after` is the `next` of
the previous page and is an id. A page ends with `"next": null`. A cursor that names nobody is an **empty
page**, not the first one again; so is a cursor that names another client's event. The audit log pages with
`before` (the `next` of the previous page, a number), which is **a bound and not a pointer**: every line
older than it, so a `before` past the newest line answers the newest page and not an empty one. A key a
query does not have is `400 request.invalid`.

#### `GET /api/site/clients`

`?after=<clientId>&limit=<1..200>`. **200**

```json
{
  "items": [
    {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "name": "Camille et Sacha",
      "signupNote": "Notre mariage en juin",
      "createdAt": "2026-06-20T21:00:00.000Z",
      "suspendedAt": null,
      "purgeAfter": null,
      "ceilings": {
        "maxEvents": 3,
        "maxTotalBytes": null,
        "maxEventQuotaBytes": null,
        "maxRetentionDays": null,
        "clipsAllowed": true,
        "booksAllowed": true,
        "channelsAllowed": false,
        "liveAllowed": true,
        "maxLiveDays": null,
        "maxEventsPerPeriod": null,
        "periodStartedAt": null
      },
      "eventsCreatedInPeriod": 0,
      "usage": {
        "eventCount": 1,
        "liveEventCount": 1,
        "memberCount": 3,
        "usedBytes": 0,
        "lastPhotoAt": null
      }
    }
  ],
  "next": null
}
```

`usedBytes` is the figure the upload paths enforce `maxTotalBytes` against (photographs of every status
plus the staged source of every clip still waiting to be transcoded), so the number the operator reads is
the number a guest is refused against.

`lastPhotoAt` is when the newest photograph still in any of the client's albums arrived, whatever its
status, the rehearsal's (spec 38) aside; `null` when there is none. A clip counts once it is transcoded:
one still waiting in the queue has no photograph row yet. It is an instant, never what the photograph shows
or who sent it, and a photograph deleted since is not counted.

`signupNote` is the occasion the person gave on the signup form that opened the client ("Pour quelle occasion ?",
spec 31), read from that request while it is kept: 30 days after the account opened. `null` for a client an
operator created, once the request is erased, or when the field was left empty. Never the request's address or
the name it asked for.

#### `GET /api/site/clients/:clientId/events`

`?after=<eventId>&limit=<1..200>`. **200** `{ "items": [ { "id", "status", "createdAt", "startsAt",
"openedAt", "closedAt", "quotaBytes", "usedBytes", "photoCount" } ], "next" }`. **404 `client.notFound`** for
a client that does not exist, which is **not** a client with no event (an empty page).

#### `GET /api/site/clients/:clientId/stats`

Spec 44. `?after=<eventId>&limit=<1..200>`, the same keyset as `/events`: `events` answers for exactly the page `/events`
returns for the same query (so the two are laid side by side by `eventId`), `totals` for every event of the client.
**200**, `Cache-Control: no-store`:

```
{ "totals": { "photos", "hostPhotos", "clips", "hostClips", "clipDurationMs", "guests", "telegramGuests", "senders", "reactions",
              "guestLocales": { "fr", "en", "de", "es", "it", "nl", "pt" } | null },
  "events": [ { "eventId", "clips", "guests", "senders", "reactions", "peakPerMinute",
                "invitationLanguage": "fr" | … | null, "rhythmStart": <instant> | null, "rhythm": [ <count> ] } ] }
```

Counts only, and the rehearsal's photographs and what the operator took down are in none. `photos` and `clips` are
separate (`photoCount` of `/events` counts both); `hostPhotos` are the photographs the host sent; `guests` came by the
link or a channel (an RSVP's guest does not count), `telegramGuests` of them through Telegram; `senders` are guests who came (the same population as `guests`) with
a send. `peakPerMinute` is the most sends in one minute. `rhythm` is the sends per 15-minute UTC slot from
`rhythmStart`, empty slots as `0`, at most 96 values (a longer evening is cut around its busiest slot). `guestLocales` is
`null` while no `guestLocale:<code>` counter exists for the client. **404 `client.notFound`**; **400** for a bad id, cursor,
limit or key. Operator only, behind the second factor like the rest of `/api/site`.

#### `GET /api/site/accounts`

`?after=<userId>&limit=<1..200>`. **200** `{ "items": [ { "id", "email", "siteRole", "createdAt",
"lastLoginAt", "disabledAt", "mustChangePassword", "ownedEventCount", "clients": [ { "clientId", "role" } ],
"termsVersion", "termsAcceptedAt" } ], "next" }`. `termsVersion` and `termsAcceptedAt` are the **proof of acceptance** of the
terms of use: the version (`LEGAL_TERMS_VERSION` as it was) and the instant of the account's latest acceptance, both
`null` when none is on record. They are kept as long as the account lives, unlike the audit line, and go with it when it
is deleted, or cut (spec 40). `wall.remoteChanged` (spec 40) is the same kind: public, no data, published only when the remote control's state really changed (an order that changes nothing sends nothing, and a photograph leaving `published` or an event leaving `live` ends the state with one).

#### `GET /api/site/activation`

`?period=7d|30d|90d|all` (absent is `30d`; any other value or key is **400**). **200**, `Cache-Control: no-store`

```json
{
  "period": "30d",
  "since": "2026-11-05T12:00:00.000Z",
  "asOf": "2026-12-05T12:00:00.000Z",
  "finishedMinPhotos": 10,
  "accounts": { "created": 12, "withEvent": 7 },
  "events": { "created": 9, "withGuestPhoto": 5, "finished": 3, "shared": 1 }
}
```

**Counts only, from what the database already holds** (no tracking, no new column): no id, name or address is in the
answer. `since` is `null` for `all`. The operator's own accounts and the events they own are in no count. Each count is
a subset of the one before it **within its block**; the two blocks count different things and are not compared.
Accounts (cohort: `users.created_at >= since`): `created` = accounts that own a client (`client_members.role = 'owner'`);
`withEvent` = of those, owning at least one event. Events (cohort: `events.created_at >= since`): `created` = all of
them, whatever their status (an event the operator took down included); `withGuestPhoto` = at least one photograph or clip sent by a guest, the rehearsal's (`is_test`) and the ones an
operator took down excluded, whatever the moderation status of the others; `finished` = at least `finishedMinPhotos` of them (`FINISHED_MIN_PHOTOS`, the threshold
of spec 43); `shared` = finished, and with a shared-gallery link (revoked or expired included) or a sealed ZIP archive.

#### `GET /api/site/stats`

`?period=7d|30d|90d|all` (absent is `30d`; any other value or key is **400**). **200**, `Cache-Control: no-store`. The operator's statistics of the instance
(spec 44), in the closed vocabulary of the overview (`SITE_STATS_SHAPE`): **counts, sizes and instants only, no free text**, no
id, name, slug, caption or address. Every instant is ISO 8601. The operator's own accounts and the events they own are in no figure; a photograph of the
rehearsal or one the operator took down is not a received photograph (`fate.takenDown` counts the latter, and only there).

| Key                                            | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `period`, `since`, `asOf`, `finishedMinPhotos` | as `/activation`; `since` is `null` for `all`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `activity`                                     | photographs, clips, `clipSeconds`, guests who arrived (`guestsArrived`, of which `guestsChannel`: Telegram), `senders`, `reactions`, `eventsHeld` (evenings that reached `finishedMinPhotos` guest sends in the period), `medianPhotosPerEvent` (`null` with none), `bytesReceived`, `averagePhotoBytes`, `averageClipBytes` (`null` with none), `highlighted`, and `changes`: for seven of them `{ previous, percent, direction }` against the period of the same length before (`percent` is the size of the move, `null` from zero; `direction` is `up`, `down` or `same`); `changes` is `null` for `all` |
| `daily`                                        | `[{ day, photos, clips }]`, one entry per **local** day (the box's own time zone, `TZ` of the container), `day` being the first instant of that day the series covers; at most the last 366 days. The box counts media by UTC hour and the local day is worked out from that                                                                                                                                                                                                                                                                                                                                 |
| `heatmap`                                      | 168 cells `{ weekday (0 is Monday), hour (local), average100 }`: media received per such weekday and hour, on average over the days of the series, times 100                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `load`                                         | `peakPerMinute` and `peakAt` (the busiest minute, `null` with none), and the refusals of the period: `busy` (`429 upload.busy` but for a guest's own share, a full clip queue), `tooLarge`, `quotaReached` (a file refused for want of room in the event or in its client; counted per file)                                                                                                                                                                                                                                                                                                                 |
| `origin`, `fate`, `moderation`                 | where the media came from (`app`, `channel`, `host`); what became of them (`published`, `pending`, `rejected`, `hidden`, `takenDown`); evenings created in the period by the moderation their host chose (`manual`, `auto`)                                                                                                                                                                                                                                                                                                                                                                                  |
| `sizes`                                        | histograms of the evenings that received guest media in the period, by number of guest sends (`1-49`, `50-199`, `200-499`, `500-999`, `1000+`) and by number of guests (`1-24`, `25-74`, `75-149`, `150+`), and `smallEvenings` (`events` under 10 GiB out of `of`)                                                                                                                                                                                                                                                                                                                                          |
| `languages`                                    | per language (`fr en de es it nl pt`): `hosts` (clients created, their mail language), `invitations` (evenings created with an invitation), `guests` (arrivals counted, **`null` while none has ever been counted**: the counter dates from 3.26), `signups` (requests)                                                                                                                                                                                                                                                                                                                                      |
| `evenings`, `albums`, `accounts`               | reactions by kind, missions, guestbook words and voices, invitations, replies, households, announcements, remote-controlled evenings; share links, link opens, archive downloads, books, souvenir films, purge holds; clients, accounts, 2FA, evenings, hosts' ratings (`averageRating10`: the mean times ten), promised and used bytes, signup requests by status                                                                                                                                                                                                                                           |

**What is not here, because the database cannot answer it reliably:** the bytes an archive download served, the events purged in a period and the bytes that
freed (nothing journals a purge), and the evenings due to be purged within a week (the retention is a client ceiling and an event setting, not a column).
No migration: the refusals and the guests' languages are counters in `event_stats_counters`, per event and UTC day, and **go with the event** when it is purged.
**Granularity:** a counter cannot be cut inside a day, so a window covers the whole UTC days it ends in and the first day is left out when the window starts part-way through it (the figures are then slightly short of the media figures, never longer). `albums.usedBytes` deliberately includes taken-down media: it is disk use, not what was received. The answer is kept for 60 seconds per period, so a reload inside that minute shows the same figures and `asOf`.

#### `GET /api/site/diagnostic`

No parameter. **200**, `Cache-Control: no-store`

```json
{
  "checks": [
    { "id": "ffmpeg", "state": "ok" },
    { "id": "voice", "state": "off" },
    { "id": "https", "state": "ok" },
    { "id": "publicUrl", "state": "ok" },
    { "id": "microphone", "state": "ok" },
    { "id": "push", "state": "missing" },
    { "id": "mail", "state": "ok" },
    { "id": "telegram", "state": "missing" }
  ]
}
```

**Closed ids and states, never a value**: no host name, address, key, token or password is in the answer, and a test sweeps
its keys and strings. `state` is `ok`, `missing` (a dependency or a setting nobody gave) or `off` (the operator's own switch;
only `voice`, `GUESTBOOK_VOICE_ENABLED=false`). Nothing is probed per request and nothing leaves the box: `ffmpeg` and
`voice` are the boot probe's answer (the one clips, voice messages and the reel already use); `https` is `req.secure` of this
very request after the `TRUST_PROXY_HOPS` setting; `publicUrl` is `PUBLIC_URL` being an https address; `microphone` is the
guest pages' `Permissions-Policy` granting `microphone=(self)`, what the app itself grants, read from the function that builds the header (a proxy that rewrites the header is not seen); `push` is the
three `VAPID_*` settings; `mail` is `SMTP_URL` with `MAIL_FROM` (no mail is sent to find out); `telegram` is `TELEGRAM_BOT_TOKEN`
being set (not that Telegram accepts it).

#### `GET /api/site/server`

No parameter (one is a `400`). **200**, `Cache-Control: no-store`. What the operator's **server monitor** reads (spec 44). The
console asks again every ten seconds while the page is visible; each answer is one reading of the box.

```json
{
  "health": "ok",
  "identity": {
    "appVersion": "3.28.0",
    "nodeVersion": "v22.11.0",
    "appStartedAt": "2026-12-17T09:07:00.000Z",
    "machineUptimeSeconds": 864000,
    "cores": 4
  },
  "disk": {
    "media": { "freeBytes": 41000000000, "totalBytes": 100000000000 },
    "database": {
      "freeBytes": 41000000000,
      "totalBytes": 100000000000,
      "sameDiskAsMedia": true
    }
  },
  "memory": {
    "appBytes": 734003200,
    "appLimitBytes": 1073741824,
    "heapBytes": 90000000,
    "rssBytes": 420000000,
    "machineTotalBytes": 8000000000,
    "machineFreeBytes": 3000000000
  },
  "cpu": { "load1x100": 20, "load5x100": 30, "load15x100": 40 },
  "loop": { "p99Ms": 12, "maxMs": 40 },
  "database": { "fileBytes": 50000000, "walBytes": 4000000 },
  "temp": { "usedBytes": 1000, "totalBytes": 64000000 },
  "http": {
    "serverErrors24h": 0,
    "lastServerErrorAt": null,
    "medianMs": 10,
    "p95Ms": 100
  },
  "signupReserve": { "requiredBytes": 22000000000, "allows": true },
  "now": {
    "uploads": {
      "photosInFlight": 1,
      "photosMax": 12,
      "clipsInFlight": 0,
      "clipsMax": 3
    },
    "photoProcessing": { "running": 1, "limit": 2, "waiting": 0 },
    "clips": { "converting": 1, "queued": 2, "averageSeconds": 45, "failed24h": 0 },
    "streams": { "open": 5, "wallScreens": 2 },
    "walls": [
      {
        "eventId": "3f0f8a52-6c1e-4c0e-9a55-0b8a5f6d2c11",
        "clientId": "b7d9c6a4-12f3-4a8e-8f60-9d2c1e7a5b33",
        "clientName": "Camille et Sacha",
        "startsAt": "2026-12-17T18:00:00.000Z",
        "screens": 2
      }
    ],
    "liveEvents": 3
  },
  "services": {
    "mailsToday": 4,
    "mailDailyCap": 100,
    "pushSubscriptions": 7,
    "telegramGroups": 2,
    "telegramLate": 0,
    "checks": [{ "id": "ffmpeg", "state": "ok" }]
  },
  "history": [
    {
      "at": "2026-12-17T09:00:00.000Z",
      "memoryBytes": 700000000,
      "load1x100": 20,
      "loopP99Ms": 12
    }
  ],
  "diskTrend": {
    "days": [
      {
        "at": "2026-12-16T00:00:00.000Z",
        "usedBytes": 59000000000,
        "freeBytes": 41000000000
      }
    ],
    "growthBytesPerDay": 1000000000,
    "daysToFull": 41
  }
}
```

**The closed vocabulary of the overview** (`overviewShape.ts`): counts, instants, flags, ids and closed words, plus **three**
free texts: `identity.appVersion` and `identity.nodeVersion`, written by the build and the runtime, and `now.walls[].clientName`,
the client's name the clients page already prints. No path (the media folder, the database file), no host name, no address, no
event name, slug, code or guest is in the answer, and `serverStatusShape.test.ts` pins the three labels by name. `now.walls` is
`streams.wallScreens` event by event, the most screens first: the event is its id and its `startsAt`, never its name, and
`clientId` and `clientName` are both `null` when it answers to no client or was erased while its wall was still connected. `health` is `ok`, `watch` or `alert`, computed from fixed
thresholds in the domain: `alert` when the photographs' disk is below `MIN_FREE_DISK_BYTES` or the application's memory is at
or above 90 % of its ceiling; `watch` below twice that floor, from 75 % of the memory ceiling, with a 1-minute load at or above
the number of cores, an event-loop 99th percentile of 200 ms or more, or a 5xx in the last hour. A disk the box could not read
is `null` (and `watch`).

Where each figure comes from: the disks are `statfs` (`bavail`, what the application can use, and `blocks` for the total;
`sameDiskAsMedia` compares the two folders' device ids); `memory.appBytes` and `appLimitBytes` are cgroup v2
`memory.current` minus the `inactive_file` line of `memory.stat` (the reclaimable page cache, as `docker stats` shows it) and `memory.max` when the process runs in a container (`max` means no ceiling and is `null`), the resident set and
`null` otherwise; `cpu` is `os.loadavg()` times 100; `loop` is `monitorEventLoopDelay()` over the last minute, in ms;
`database` is the size of the SQLite file and of its `-wal`; `temp` is `statfs` of the temporary folder when it is a tmpfs mount of its own (read from `/proc/mounts`; `null` otherwise, the folder then being on a disk the other figures already count); `http` is a counter in memory over the last 24 hours that **leaves out the three upload routes, the event
streams, the long downloads (photograph and video reads, archives, books, the reel, voice messages), the health probes and
the client's static files** (they last as long as a connection, or are not the server's own work); `now` reads the existing gates without taking a permit
(`photosInFlight`/`clipsInFlight` the two upload limiters, `photoProcessing` the photograph gate, `streams` the SSE hub, `clips`
the `clip_jobs` table, `liveEvents` the live events whose owner is not the operator); `services` counts the mails sent today
against `MAIL_FOLLOWUP_MAX_PER_DAY`, the push subscriptions, the bound Telegram groups and the Telegram media queued for more than
five minutes, and carries the eight pills of the diagnostic (the same states as `GET /api/site/diagnostic`, whose route stays).
`history` is the last 24 hours of one-minute samples (application memory, 1-minute load, loop 99th percentile) averaged per
quarter of an hour, at most 96 points, **kept in memory and lost at every restart**; `diskTrend` is the last 30 daily readings
of `site_metrics_daily`, the growth in bytes per day (never negative) and `daysToFull`, `null` with a flat or shrinking disk or
fewer than seven readings.

#### `GET /api/site/audit`

`?before=<seq>&limit=<1..200>&clientId=<clientId>`. The **whole log** when no `clientId` is named, which is
the operator's view and not a client's, and one client's lines when one is. **200**

```json
{
  "items": [
    {
      "seq": 17,
      "at": "2026-06-20T21:00:00.000Z",
      "action": "client.ceilingsChanged",
      "actor": {
        "kind": "operator",
        "userId": "11111111-1111-4111-8111-111111111111",
        "label": null
      },
      "subject": { "type": "client", "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
      "clientId": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      "details": {
        "before": { "maxEvents": null },
        "after": { "maxEvents": 3 },
        "reason": "Forfait mis à jour"
      }
    }
  ],
  "next": 16
}
```

`details` holds numbers, switches, instants and, **at the top level and under the key `reason`, the
operator's own sentence**: the one free text the log holds. A row stored under an older allow-list is read
again at the door and anything else in text is dropped. Unlike the client's own view (`GET /api/client/audit`,
§6), this one names the account behind an `operator` or a `member` actor and carries the reason.

#### `POST /api/site/clients`

`{ "clientName": string, "ownerEmail": string, "locale"?: "fr"|"en"|"de"|"es"|"it"|"nl"|"pt", "ceilings"?: { … } }`.
Opens a client **with no member and no event** and invites its owner; the owner's account exists only once
the invitation is accepted. `ceilings` is the operator's own: a ceiling it names is kept, `null` included
(it lifts the box's `NEW_CLIENT_*` default for this client), and one it leaves out takes the default.
**201**, `Cache-Control: no-store`

```json
{
  "clientId": "…",
  "invitation": {
    "id": "…",
    "delivery": "mail",
    "expiresAt": "2026-06-27T21:00:00.000Z",
    "pendingApproval": false
  }
}
```

`delivery` is `mail` or `link`. **`link` — the invitation's URL — is in the answer only where no mail went
out** (a box with no relay, or a relay that failed), because there is then no other way to get it to the
owner. Where a mailer delivers, **the answer holds no token and no link**: it is in the owner's inbox and
nowhere else. `pendingApproval` is `false` by construction.

**400** `request.invalid` (a missing or unknown key, a locale outside the catalogue); `email.malformed`;
`email.tooLong` (an address over 254 characters); `clientName.empty` and the other name refusals; `clientCeilings.*Invalid`. Nothing is created and no line is
written for any of them.

#### `GET /api/site/signups`, `POST /api/site/signups/:signupId/approve` and `/refuse` (spec 31)

The operator's side of the self-service signup (docs/adr/0018-self-service-signup.md). The routes are mounted
with the rest of `/api/site` (`SITE_ADMIN=on`); a box with `SIGNUP=off` has no requests, so the list is empty.

**`GET /api/site/signups?status=pending|approved|refused&limit=50&before=<cursor>`**: the **confirmed**
requests of one state, newest first (`status` defaults to `pending`; an address nobody proved is never listed
and `unconfirmed` is not a status). `limit` is 1 to 100 (default 50). Approved and refused requests are the
last 30 days; pending ones are not windowed by date, but one older than 30 days can no longer be decided and is neither listed nor counted. Limited per account,
300 a minute, each of the three signup listings (this one, `/origins`, `/pages`) with its own counter: far above what browsing
the console spends, and **429** `rate.limited` past it. **200**, `Cache-Control: no-store`

```json
{
  "items": [
    {
      "id": "…",
      "email": "camille@example.org",
      "clientName": "Mariage de Léa et Hugo",
      "note": "un mariage",
      "eventDate": "2027-06-12",
      "locale": "fr",
      "status": "pending",
      "createdAt": "2026-12-01T10:00:00.000Z",
      "confirmedAt": "2026-12-01T10:01:00.000Z",
      "decidedAt": null,
      "clientId": null,
      "existingAccount": false
    }
  ],
  "pendingCount": 1,
  "next": null
}
```

`note` and `eventDate` are `null` when left empty; `decidedAt` and `clientId` are set once the request is
approved or refused (`clientId` only when approved). `existingAccount` is read at the moment of listing: an
account already answers to the address, so the person will have to sign in to accept the invitation.
`pendingCount` is the badge: all pending requests, whatever the page. `next` is **an opaque cursor** for `before`
(or `null` at the end): a value this server did not write is **400** `request.invalid`, as is a `status` or a
`limit` outside the lists, and a query key the contract does not have.

**`POST /api/site/signups/:signupId/approve`**: `{}` or `{ "ceilings": { … } }`, the same patch, parsed the
same way, as `POST /api/site/clients` (a ceiling it names is kept, `null` included; one it leaves out takes
the box's `NEW_CLIENT_*` default). Opens the client named in the request, with no member and no event, and
sends its owner the invitation, exactly as `POST /api/site/clients` does: **201**, the same body
(`{ clientId, invitation }`, and the invitation's link only where no mail went out). The request is **claimed
first** (`pending` to `approving`), so two approvals provision one client; if the provisioning fails (the
address is over its hourly invitation cap, a ceiling is refused) the claim is given back, the request is
`pending` again and the failure is the answer. Limited like an invitation (`INVITATION_RATE_LIMIT_PER_HOUR` per
account): **stricter than `POST /api/site/clients`**, which has no limiter, so an operator may approve at most 30 requests an hour (the default of that variable); a request refused for the cap stays pending. If the request was lost between the provisioning and the decision (the stale-claim sweep gave it back), the answer is **409** `signup.notPending` and a warning names the orphan client in the log. The line `signup.approved` (subject `access_request`, the request's id; never the address) is written
beside `client.created` and `invitation.issued`.

**`POST /api/site/signups/:signupId/refuse`**: `{ "notify": boolean }`, required. `pending` to `refused`, with no
reason asked or kept. `notify: true` sends the person a neutral mail, with no reason, pointing to the
self-hosting guide, in the language they chose; a mail that fails is logged without the address and does not undo
the refusal. **204**, and it stays 204 if the audit line cannot be written or the mail throws (both are logged, without the address): once committed, a refusal is not undone. The line `signup.refused { notified }` is written.

**Errors of both writes.** **409** `signup.notPending` (decided, or being approved by another call, or past its
retention window), **404** `signup.notFound` (an id nobody holds, or a request nobody confirmed: an operator is
never shown an unproven address, so it cannot name one), **400** `request.invalid` (a missing or unknown key, a
`notify` that is not a boolean, an id that is not one), **403** `auth.stepUpRequired` (before the body is read).

#### `GET /api/site/signups/origins` (the "Create your wall" line)

Where signup requests come from, for the operator's card on the signups page. Limited like the signup listing above, `Cache-Control: no-store`. **200**:

```json
{
  "origins": [
    {
      "origin": "gallery",
      "last30": { "requested": 3, "opened": 2 },
      "allTime": { "requested": 7, "opened": 5 }
    }
  ]
}
```

Always the four buckets, in this order, zeros included: `gallery`, `invitation`, `feed`, `direct` (a request that came from none of the three). **Numbers
only**: no address, no name, no id. `requested` counts a request once, when it is first admitted (a resend does not count); `opened` counts an account once,
when the request moves to `approved`. `last30` is the 30 UTC days ending today. The counters live in their own table (`signup_origin_counts`, migration 055),
keyed by day and origin, because the requests are erased after 60 days at most and a client's erasure removes its request: erasing either leaves the counts.

#### `GET /api/site/signups/pages` (which page of the site)

Which pages of the showcase site the signup requests start from, for the operator's "site pages" list. Limited like the signup listing above, `Cache-Control: no-store`. **200**:

```json
{
  "pages": [
    {
      "page": "guides-mur-photo-mariage",
      "last30": { "requested": 3, "opened": 2 },
      "allTime": { "requested": 7, "opened": 5 }
    }
  ]
}
```

Only the pages that brought at least one request, **at most twenty**, sorted by `last30.requested` (then `allTime.requested`, then the key); empty until a request carried a
page. **Numbers only**, no address, no name, no id; the page key is the site's own address. `requested` and `opened` count as for the origins. The counters live in their own
table (`signup_site_page_counts`, migration 061), keyed by day and page, and are kept when the requests are erased.

#### `PATCH /api/site/clients/:clientId`

`{ "name": string }`. **204**. **404** `client.notFound`; **400** `request.invalid` (a key the contract does not
have, an id that is not one) or `clientName.*`. Renaming a client to the name it has changes and writes nothing.

#### `PUT /api/site/clients/:clientId/ceilings`

`{ "ceilings": { … }, "reason": string }`. **A patch, not a replacement**: a key left out keeps the client's
value and an explicit `null` removes that ceiling, so raising one number cannot silently lift the other
eight. The keys are the nine ceilings of `GET /api/me/limits` (§6) (`periodStartedAt` an ISO-8601 UTC instant); a renewal (a
`periodStartedAt` that moves) resets the counter of events created in the period, and **a lowered
`maxRetentionDays` starts the notice clock** (docs/SECURITY.md §5). **200**, `Cache-Control: no-store`

```json
{
  "ceilings": { "maxEvents": 3, "maxTotalBytes": null, "…": "…" },
  "eventsCreatedInPeriod": 0
}
```

**The reason is mandatory** (decided 2026-10-23). A body without one is **400 `request.invalid`**; a blank or
malformed one is **400 `audit.reasonInvalid`** with `details: { "max": 200 }`, **before the client is read or
anything is written**, even for a patch that would change nothing. A reason is one line of at most 200
characters, trimmed and NFC-normalised, with no control or invisible character and **no `@`**. It is written
to the log as `client.ceilingsChanged { before, after, reason }` — the operator's view shows it, **the client's
owner is not shown it** — and is never echoed back in an error. On the hosted instance only non-financial
reasons are admitted (the size of an event, capacity, abuse: a policy of the operator and not something the
route can check).

**404** `client.notFound`; **400** `clientCeilings.*Invalid` for a value the catalogue refuses (`0`, a retention
outside its bounds). Nothing moves for any of them.

#### `POST /api/site/clients/:clientId/suspend` and `.../resume`

No body. **204**. Suspension is **one column** (`clients.suspended_at`) and one audit line
(`client.suspended` / `client.resumed`, carrying the client id and no detail): no account is disabled, no event
changes status, no photograph is touched, and the ceilings are as they were when it is lifted. Both are
idempotent: freezing a frozen client keeps its first instant and writes no second line, and lifting a client that is
not frozen writes nothing. The line is written before the column, so a failure to record leaves the client as it
was. **404** `client.notFound`. `resume` refuses a client whose engagement has ended (`offboard`) with **409** `client.offboarding`.

What a suspended client is told, per surface (docs/SECURITY.md §22):

| Surface                                                                                                               | Answer                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| join by code, guest upload, guest photographs, missions, privacy notice                                               | the answer an event that does not exist gets (`404`), whatever the event's status                                                                  |
| the wall, its playlist and its live feed; a published photograph by slug; a gallery link and its media                | the same `404` as an unknown event or a dead link                                                                                                  |
| an open live feed                                                                                                     | closed at the next heartbeat, told to retry in 60 s, and answered with the `404` when it does                                                      |
| a member of the client, on any event route                                                                            | **reads** its account and its event as before; every **write** is `403 client.suspended`                                                           |
| a member reading **photographs**: the grid, the moderation queue, the album download, the top photos, the media route | `403 client.suspended` (since 3.3: they used to read); **the album download alone stays open while the client is being offboarded** (spec 22)      |
| the voice messages of the guestbook (spec 25), a guest: `POST …/guestbook/voice`, `GET …/guestbook/mine`              | the `404 event.notFound` an unknown event gets; an event the operator took down answers the same                                                   |
| the voice messages, a member: listening, the book's reading, `…/voice/open`, `…/voice/keep-pending`                   | `403 client.suspended` (all four, reads included, as for photographs); an event the operator took down is `404 event.notFound` to a member too     |
| a member's moderation feed                                                                                            | stays open (it carries signals, never content), and only an event that is gone ends it                                                             |
| a malformed photograph id or variant on the media route                                                               | the same `404`, answered before the ids are judged                                                                                                 |
| an invitation into the client, or a moderator invitation to one of its events                                         | `404 invitation.notFound`, to preview and to accept, until the client is resumed                                                                   |
| a member creating an event, or attaching one to the client                                                            | `403 client.suspended`, under either `EVENT_CREATION` policy                                                                                       |
| an owner approving an operator's invitation or reset request                                                          | `403 client.suspended`; a stranger is still told `404`                                                                                             |
| `GET /api/me/limits`                                                                                                  | `suspended: true`, so the screen can say so                                                                                                        |
| `GET /api/events` and `GET /api/events/:slug`, a member                                                               | `suspended: true` on the event, for the owner and the invited moderator alike: the dashboard and every page of the event leave out what is refused |

#### The notice to the host on an operator act (spec 32, A4)

The three **take-down** routes (photograph, guestbook message, event) and the client routes `suspend`, `resume`, `offboard` and `erase` take two
more **optional** body fields: `notifyHost` (boolean; **absent means yes**) and `hostReason` (text, the reason **the host** is given,
at most 500 characters once folded to lines: `400 takedown.hostReasonInvalid`, judged before anything is read or written, whether or not
the host is to be told; a request may carry up to 4000 characters of it). `suspend` and `resume` otherwise take an empty body (an
absent one is read as `{}`); `offboard` takes `{ graceDays, notifyHost?, hostReason? }`, `erase` `{ notifyHost?, hostReason? }` (its
audience is read before the client and its accounts are deleted, and the mail leaves once everything went). `restore` and `purge-*` take no notice: lifting
a take-down and holding a purge tell nobody. When the box can deliver mail, an act that really changed something (an act that changes
nothing is a no-op: no line, no mail) and was not silenced writes **one mail per address** to the event's active owners (a removal) or to
the client's active owners **and** its contact address (a client act): the event's name (the space's for a client act), the day, `hostReason`
and how to contest it (answer the mail when `OPERATOR_CONTACT_EMAIL` is set, which is also its `Reply-To`). **It never carries a guest's
name or the removed content, and no link.** It has no family and no switch, `HOST_MAIL_NOTICES` does not stop it, and the day's mail
ceiling counts it and never refuses it. The audit `reason` is a separate field the host never reads, and the act's answer is unchanged
(**204**).

#### The operator's announcements to the hosts (spec 32, lot 2, A8)

`GET /api/site/announcements` (operator, `no-store`) answers `{ "recipients": number, "items": [...] }`: how many accounts an
announcement written now would be owed to (the **active** accounts that own **at least one client**, **once per address**: two
accounts whose addresses differ only by case are one), and the past announcements, newest first, at most 50, each
`{ id, subject, text, link, createdAt, finishedAt, delivered, owed }` (`finishedAt` is `null` while it goes out; `delivered` and
`owed` are counts of accounts, never who and never an address: `owed` is what the announcement is owed to in all while it goes
out, so the page says "12 sur 40 envoyés", and equals `delivered` once it finished).

`POST /api/site/announcements` (operator, second factor and step-up) takes `{ "subject": string, "text": string, "link"?: string }`,
**the operator's own words, untranslated**, and answers **`202`** `{ "id": string, "recipients": number }` (accepted: nothing is sent yet). The rules are the domain's: a
subject of 1 to 150 characters on one line (`400 hostAnnouncement.subjectInvalid`), a text of 1 to 5000 characters, line breaks kept
(`400 hostAnnouncement.textInvalid`), an optional `https://` link of at most 500 characters with no space or credentials
(`400 hostAnnouncement.linkInvalid`); a body with another key or beyond what a request may carry is `400 request.invalid`.
`409 hostAnnouncement.mailerRequired` on a box that cannot mail (an announcement nobody could receive would wait for ever),
`409 hostAnnouncement.noRecipients` when nobody would receive it, and **`409 hostAnnouncement.duplicate`** when an announcement with exactly
the same subject, text and link was written in the last ten minutes or is still going out (a double click, a retry after a timeout, a
second tab: every host would be mailed twice). It writes the announcement and **sends nothing itself**: one mail per
address goes out **by batches** (the retention sweep reads 100 at a time and **keeps going within one pass** until the day's ceiling refuses, nobody is
left, or two minutes are over; the first pass is started at once, and an announcement written during a pass starts right after it),
**within the day's mail ceiling**
(`MAIL_FOLLOWUP_MAX_PER_DAY`: a day that is full holds the rest back to the next), to each active owner **once** (a restart resumes from
the record of who was reached; a mail the relay refuses, or that fails, is logged by its code or the error's name and not retried: one address never fails the announcement), `Reply-To` the operator's contact
address when it is set. One audit line, `account.hostAnnouncementSent`, written once the announcement exists, with the **number** of accounts: never the text, never an address.
The record of who was reached is erased **30 days after the announcement finished**, the announcement itself (the operator's text,
proof that hosts were told) **365 days after it was written**.

#### The operator's "remove without viewing" routes (launch review S5, G8-03)

`POST /api/site/photos/:photoId/take-down` and `/restore`, `POST /api/site/events/:eventId/take-down` and `/restore`,
`POST /api/site/events/:eventId/purge-hold` and `/purge-release`. Body `{ "reason": string }`, **mandatory** (at most
200 characters on one line, no `@`: the same bounded sentence a ceiling's change carries). **204**, with **no body**:
the operator is never handed a photograph, a thumbnail, a caption, a name or a slug, and names the target by its id
alone (`:photoId` and `:eventId` are ids, never slugs). Each needs the second factor and a step-up like every write here.

- **`take-down` (photograph)**: the photograph is left out of the wall and its playlist, the guest's feed, a gallery
  link, the host's grid, the moderation queue, the album download and the media route, at once, and every screen is told
  (a neutral `photo.deleted` signal, ids only, which never says why). The row, its bytes and its quota charge stay. A host cannot moderate it
  back and a guest cannot delete it: both are `404 photo.notFound`. The same bytes uploaded again are a duplicate of it.
  `restore` brings it back with the status the host had given it.
- **`take-down` (event)**: every surface that serves the event answers as for an event that does not exist, **a member's
  and the host's own included**: the wall, its feed (an open one ends at its next heartbeat), the join, a guest's routes,
  a gallery link and every `/api/events/:slug/**` route (`404 event.notFound`). It is off the host's dashboard. It does
  **not** stop the retention clock and touches no photograph: **a takedown does not imply a hold**, so to keep the content as
  evidence the operator sets both (`take-down` and `purge-hold`). `restore` lifts all of it.
- **`purge-hold`**: the retention sweep skips the event, the host's purge, the deletion of a photograph (a host's, a moderator's or the guest's own)
  and the replacement or removal of the venue photograph are refused with **a failure the caller can already get**
  (`500 event.mediaPurgeFailed`, `500 photo.deleteFailed`, `500 venuePhoto.saveFailed`), never with a code that exists only
  under a hold, and an unknown photograph id is still `404`: the host is not told why. The purge is also **hard**: the retention
  sweep and the host's purge delete the row with a statement that refuses a held event, and touch the bytes only after it
  succeeded, so a hold set while a sweep was running still wins. It hides nothing. `purge-release` makes the event due again at its own deadline,
  which may have passed, so the next sweep purges it.
- **Audit**: one line per change (`photo.takenDown`, `photo.restored`, `guestbook.takenDown`, `guestbook.restored`, `event.takenDown`, `event.restored`,
  `event.purgeHeld`, `event.purgeReleased`), subject the photograph's or the event's id, `details: { reason }`, and
  **no client id**, so it is in the operator's own view of the log and **not** in the client's (`GET /api/client/audit`):
  the host is not warned. Idempotent: doing what is already done is `204` and writes nothing. The line is written
  before the lever moves.
- **Errors**: **400** `audit.reasonInvalid` (blank, a line break, an `@`, too long) or `request.invalid` (no `reason`, an
  extra key); **404** `photo.notFound` or `event.notFound` for an id nobody holds.

**Reads, so the operator can act without a SQL step** (launch review S5). All three are `no-store`, operator-only and
return **ids, a status and instants, never a name, a slug, a join code or a photograph**:

- `GET /api/site/events/lookup?q=` — `q` is what a report quoted: a slug, a join code, an address (`…/e/<slug>`,
  `…/events/<slug>`, `…/join/<code>`) or an **exact** name (case-insensitive; a part of a name finds nothing, so the
  lookup cannot be used to browse names). **200** `{ "items": [ { "id", "clientId" | null, "status", "createdAt",
"takenDownAt" | null, "purgeHeldAt" | null } ] }`, at most 20, empty for no match. **400** `siteLookup.queryInvalid`
  for a blank or over-long (300 characters) query. **429** `rate.limited` past ten lookups a minute per account or thirty
  per client address (not configurable): a join code is a bearer credential. Each lookup logs the operator and the
  **length** of `q`, never `q`.
- `GET /api/site/events/:eventId` — the same row for one id; **404** `event.notFound`.
- `GET /api/site/photos/:photoId` — `{ "id", "eventId", "takenDownAt" | null }`; **404** `photo.notFound`. It never
  reads the photograph: the answer is an event id and an instant.
- `GET /api/site/guestbook-entries/:entryId` — the same shape for a guestbook message (spec 01); **404**
  `guestbook.notFound`. It never reads the text.
- **`take-down` (guestbook message)**: `POST /api/site/guestbook-entries/:entryId/take-down` and `/restore`, the
  photograph's contract: a mandatory `reason`, a step-up, `204`, idempotent, one audit line (`guestbook.takenDown` /
  `guestbook.restored`, subject type `guestbook`, no client id) written **before** the lever moves. The message is left
  out of the wall, the host's queue, the guest's own list and the album text; every screen is told by a neutral
  `guestbook.changed` signal. The row stays, **still counts toward its guest's three** (taking it down frees no
  place), is skipped by that guest's erasure (which then keeps the guest row, without its name) and cannot be
  decided on by the host or taken back by the guest (`404 guestbook.notFound`). Only on a box with `SITE_ADMIN=on`.

The operator console has a screen for all of it, **Retrait** (`/admin/site/takedown`, docs/SECURITY.md §23 and §25).

#### `POST /api/site/clients/:clientId/invitations`

`{ "email": string, "role": "owner"|"member", "locale"?: … }`. Invites somebody into the client's **account** —
never into an event (docs/SECURITY.md §20, R1 and R4). **201**, `Cache-Control: no-store`

```json
{
  "invitation": {
    "id": "…",
    "delivery": "mail",
    "expiresAt": "…",
    "pendingApproval": true
  }
}
```

`pendingApproval` is **`true` for a client that has an event, a member or another invitation waiting**: the invitation is written, mailed
and shown as for any other, and **opens nothing until an owner of the client approves it**
(`POST /api/client/invitations/:id/approve`, §6); the invitee cannot tell it from a link that never existed.
It is `false` for a client that holds nothing, which is the one case the operator handles alone: **an empty
client admits exactly one live operator invitation** (the first owner's, which `POST /api/site/clients`
writes), a second to another address waits, and a person re-sent their own link is not a second one. The operator
is read **from storage on this call**, not on the route's word. `link` is in the answer **only where no mail went out**:
a box with no relay, **or a relay that refused this mail**. **404** `client.notFound`; **400** `email.malformed`, `email.tooLong` or `request.invalid`; **429**
`invitation.tooManyForAddress` once an address has had its five an hour.

#### `POST /api/site/clients/:clientId/offboard`

`{ "graceDays": 1..365 }`, whole days, and nothing else. **204**. Ends an engagement: the client's **live events are
closed and its drafts archived** (an event already closed or archived is left as it is, because its album is what the
client may still export), the client is **suspended** as by `suspend`, and its albums are given a **purge date**
`graceDays` from now. The retention sweep that already runs purges every event of a client whose date has passed, and
then finalises the client (docs/SECURITY.md §22): the accounts that were nothing but its own are deleted, the others
are only removed from it, and the client row goes. One audit line, `client.offboarded`, carries the window and how many
events were closed and archived, never which. Idempotent: a client already being offboarded keeps its first date,
whatever the second request asks for, and writes nothing. The purge date is an **upper bound**: an event's own retention, or a ceiling on the client, purges it sooner, and the earliest deadline wins. **400** `client.graceInvalid` outside the range (and
`request.invalid` for a body that is not exactly one number), **404** `client.notFound`. A suspended client
that is offboarding cannot be resumed.

#### `POST /api/site/clients/:clientId/erase`

`{ notifyHost?, hostReason? }` (the notice above; an absent body is `{}`). **204**. Deletes a client **at once**, with no window
to export: every event of the client is deleted with its media, its photo book and its archive (live or not; the wall remote of a
live one is erased), the signup request that opened it is erased, then the client is finalised as the retention sweep finalises
an offboarded one: the accounts that were nothing but its own are deleted (an account invited to one of its events without being a
member of the client included, when it holds nothing else), the others are only removed from it, and the client row goes. Other
signup requests from the same address (refused, expired, a new one) are not this client's and keep their own retention (60 days
at most). One `client.erased` line with the number of events (never which) is written **before** anything is deleted, then the
finalisation's own `account.deleted` and `client.finalized` lines, all under the operator. Not undoable. **409**
`client.purgeHeld` while one of its events is under a purge hold, before anything is written (lift the hold first); **404**
`client.notFound`; **400** `takedown.hostReasonInvalid` / `request.invalid`; **500** `client.eraseIncomplete` when it could not
reach the end (a hold or a member that arrived in between): what was deleted stays deleted, the client stays suspended with a purge
date of now, no mail is sent, and asking again or the next retention sweep finishes it. Also offered while a client is offboarding.

#### `POST /api/site/accounts/:userId/disable` and `.../enable`

No body. **204**. `disable` switches an account off and ends every session it has; `enable` switches it back on, and the
sessions it had **stay ended** (the person signs in again). Both are idempotent and write **one line per client the
account belongs to**, each carrying that client's id (one with no client for an account that belongs to none), so the
owner's own trail says that a member's account was switched off. **403** `account.operatorProtected` for an
operator's account, another one's or the caller's own, which `disable` refuses and no route can switch off; **404**
`user.notFound`.

#### `DELETE /api/site/accounts/:userId`

No body. **204**. Deletes an account for a person's **erasure request** (GDPR). Its memberships, the invitations written
to it, its second factor and the share links it created go with it, and the actor pointer on every audit line it wrote is
set to null by the foreign key, which is the whole erasure on the log's side: the lines stay and nothing on them says who.
One `account.deleted` line per client it belonged to is written first. **What it does not erase**: the address is also in
the account's live sessions (until they expire, seven days at most) and in the invitation and reset links ever written to
it (until the opportunistic expiry sweep removes them). Refused with **403** `account.operatorProtected` (an operator's
account, switched off or not), **409** `account.holdsEvents` (it **owns** an event: hand it over or purge it first),
**409** `account.holdsMedia` (it **wrote** photographs or clips, whose files would stay on disk), **409**
`account.holdsReviews` (it **reviewed** photographs, whose rows name the reviewer and which the schema refuses to leave
with none) and **409** `account.lastClientOwner` (it is the only owner of a client that still has other members or an
event, which would be orphaned: add an owner first, or offboard the client); **404** `user.notFound`, including the
second time. A person can ask for the same erasure for themselves: `POST /api/auth/account/delete` (§ Auth).

#### `POST /api/site/accounts/:userId/password-reset`

`{ "locale"?: …, "approvalId"?: string }`. **200**, `Cache-Control: no-store`

| `delivery`        | When                                                                     | What the answer holds                                                                                                                                |
| ----------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mail`            | the box can mail (either mode)                                           | `expiresAt`. The one-hour link went **to the account's own address and nowhere else**: **no token, no link, no address**                             |
| `pendingApproval` | no relay, `OPERATOR_RESET_LINKS=copyLinkWithOwnerApproval`, first call   | `approvalId` (an id, not a secret) and `expiresAt`. The request holds no secret anywhere; **another owner of the account's client** is to approve it |
| `link`            | the same box, second call carrying `approvalId`, **after** that approval | `link` and `expiresAt`: the one link this route ever returns, spent once                                                                             |

A box with no relay and the default `OPERATOR_RESET_LINKS=mailOnly` answers **409 `reset.mailerRequired`** and
issues nothing. **409** `reset.mailNotSent` (the relay refused; still no link), `reset.approverUnavailable`
(the account is in no client or in two: whose consent would it be?), `account.disabled`; **404**
`user.notFound`, `reset.requestNotFound` (an `approvalId` that is not this operator's approved request for
this account); **429** `reset.tooManyForAddress` (three an hour to one inbox, however asked for). The
owner's half is `POST /api/client/password-resets/:requestId/approve` (§6).

#### `GET /api/site/client-defaults`

The ceilings a new client is created with when its operator names none: the `NEW_CLIENT_*`
settings of `.env.example`, read once at boot. The console pre-fills the form that provisions a
client with it, so what the form shows is what a form left blank would provision. It is the box's
own configuration and reads no storage: it names no client, no event and no account.

Behind the namespace's gate like everything under `/api/site`: `404 route.notFound` with
`SITE_ADMIN=off`, `401 auth.required`, `403 auth.forbidden` for an account that does not operate the
box, and `403 auth.secondFactorRequired` where a second factor is required and not yet given.

**200**, `Cache-Control: no-store`

```json
{
  "ceilings": {
    "maxEvents": 1,
    "maxEventsPerPeriod": 6,
    "maxTotalBytes": 5000000000,
    "maxEventQuotaBytes": 5000000000,
    "maxRetentionDays": 30,
    "maxLiveDays": 3,
    "clipsAllowed": true,
    "booksAllowed": true,
    "channelsAllowed": false
  }
}
```

A number is a ceiling and `null` is none; `clipsAllowed` is `true` unless `NEW_CLIENT_CLIPS_ALLOWED`
says otherwise, and `booksAllowed` (the photo book) unless `NEW_CLIENT_BOOKS_ALLOWED` does. `channelsAllowed`
(messaging channels, spec 27) is `false` unless `NEW_CLIENT_CHANNELS_ALLOWED` says otherwise. A box that set
no `NEW_CLIENT_*` answers `null` for the six numbers, `true` for the first two switches and `false` for the channels,
which is what every client of such a box has but for the channels. These are nine of
a client's eleven ceilings: `liveAllowed` has no default (a new client may open), and the period's
start is the day the client is provisioned.

### CSRF

Every state-changing request (`POST`, `PUT`, `PATCH`, `DELETE`) must echo the readable
`es_csrf` cookie in an `X-CSRF-Token` header. `SameSite=Lax` alone is insufficient: it
still permits a cross-site top-level POST, and the guest surface is reached by scanning
a QR code, so following a link from outside the app is the normal case here.

A missing cookie or header → `403 request.csrfMissing`; a value that does not match →
`403 request.csrfMismatch`. The two are separate codes because the remedies differ in
the client: the first usually means the page has been open long enough to lose the
cookie and needs a reload.

`GET`, `HEAD` and `OPTIONS` are exempt. So are `/api/health` and `/api/ready`, which are
mounted ahead of the whole cookie and session stack — a liveness probe is a machine with
no cookie jar. `GET /api/about` is mounted in the same position and answers with no cookie
at all (§2).

### Rate limits

Per minute, configurable, `429` with `Retry-After` when exceeded — **except event
creation**, which is per **hour** and per **account** (see the row below and the
paragraph beneath the table).

**Every** `429` carries `Retry-After`, in seconds, whichever layer answers it. A limiter that counts
requests says how long until its window turns over. A use case that counts what was done (a guest's
reaction budget, invitations to one address, resets for one inbox) says **the length of its
window**, the longest anyone is asked to wait: the count does not say when the oldest item ages
out, and an upper bound is true. The stream cap below answers `30`. The wait is **also** repeated
as `error.details.retryAfterSeconds` in the body for the stream cap, `429 upload.busy` and the three
use-case refusals (`invitation.tooManyForAddress`, `reset.tooManyForAddress`,
`reaction.rateLimited`), because a client that cannot read response headers can read the body; the
other limiters' bodies carry the header only.

| Endpoint                                                                                                                                                                             | Default       | Bucket                              | Code                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | ----------------------------------- | ----------------------------------- |
| `POST /api/join`                                                                                                                                                                     | 200           | client IP                           | `rate.limited`                      |
| `GET /api/join/:code`                                                                                                                                                                | 200           | client IP, same as join             | `rate.limited`                      |
| `POST /api/auth/login` †                                                                                                                                                             | 10            | client IP                           | `rate.limited`                      |
| `POST /api/auth/password-reset/request` †                                                                                                                                            | 10            | client IP, own bucket               | `rate.limited`                      |
| `POST /api/auth/password-reset/confirm`                                                                                                                                              | 10            | client IP, own bucket               | `rate.limited`                      |
| `POST /api/signup`                                                                                                                                                                   | 10 / hour     | client IP                           | `rate.limited`                      |
| `GET /api/signup/confirm/:token`, `POST …`                                                                                                                                           | 10            | client IP, own bucket each          | `rate.limited`                      |
| `GET /api/invitations/:token`, `POST …/accept`                                                                                                                                       | 10            | client IP, own bucket each          | `rate.limited`                      |
| `POST /api/auth/login/2fa`, `step-up`, `2fa/enroll`, `2fa/confirm`                                                                                                                   | 10            | client IP, own bucket each          | `rate.limited`                      |
| `POST /api/auth/password`, `POST /api/auth/account/delete`                                                                                                                           | 10            | client IP, own bucket each          | `rate.limited`                      |
| the same four, and those two ◊                                                                                                                                                       | 10 / 15 min   | **account**, failures only          | `auth.tooManySecondFactorAttempts`  |
| `POST /api/events` (create) and `POST /api/events/:slug/duplicate`, **one bucket**                                                                                                   | 20 / **hour** | account                             | `event.creationRateLimited`         |
| `POST /api/events/:slug/moderators` (invite)                                                                                                                                         | 30 / **hour** | account                             | `rate.limited`                      |
| `GET /api/i/:token`, `GET …/logo`, `GET …/rsvp`, `GET …/household`, `GET …/address` (spec 29, 30, 33)                                                                                | 200           | client IP, one bucket for all       | `rate.limited`                      |
| `POST …/rsvp/recover` (spec 45, on top of the next row's budgets)                                                                                                                    | 10            | client IP, its own bucket           | `rate.limited`                      |
| `POST /api/i/mail-stop/:stopToken` (spec 45)                                                                                                                                         | 120           | client IP, its own bucket           | `rate.limited`                      |
| `POST`, `PUT`, `DELETE /api/i/:token/rsvp`, `POST …/rsvp/recover`, `POST …/rsvp/recover/confirm` and `POST /api/i/:token/absent-note` (guest replies and a household's, spec 30, 45) | 30            | client IP, one bucket for the three | `rate.limited`                      |
| the same three, from every address together                                                                                                                                          | 300           | **invitation**, fixed               | `rate.limited`                      |
| `PUT`, `DELETE …/wall-remote/…` (spec 40)                                                                                                                                            | 60            | account, fixed                      | `rate.limited`                      |
| `POST`, `PATCH`, `DELETE …/announcements…` (spec 21, the cut of spec 40 included) ♯                                                                                                  | 60            | account, fixed                      | `rate.limited`                      |
| `POST /api/events/:slug/photos`, `…/clips` (flood ceiling) §                                                                                                                         | 300           | client IP **and** event             | `rate.limited`                      |
| the same two, photos and clips together §                                                                                                                                            | 12            | **guest** and event                 | `rate.limited`                      |
| `POST /api/events/:slug/photos/:id/reactions` (flood ceiling) §                                                                                                                      | 600           | client IP **and** event             | `reaction.rateLimited`              |
| the same reaction §                                                                                                                                                                  | 30            | **guest** and event                 | `reaction.rateLimited`              |
| the five other guest writes ‡                                                                                                                                                        | 300           | client IP **and** event             | `rate.limited`                      |
| `POST …/guestbook` and `DELETE …/guestbook/:id` ¶                                                                                                                                    | 6             | **guest** and event, fixed          | `rate.limited`                      |
| `POST …/guestbook/voice` (the upload bucket of §, then ¶)                                                                                                                            | 300, 12, 6    | IP + event, **guest**, **guest**    | `rate.limited`                      |
| `GET …/photos/:id/save` (flood ceiling) ☆                                                                                                                                            | 600, fixed    | client IP **and** event             | `rate.limited`                      |
| the same save ☆                                                                                                                                                                      | 40, fixed     | **guest** and event                 | `rate.limited`                      |
| the same save, open at once ☆                                                                                                                                                        | 2 / 64        | **guest** / the box                 | `rate.limited` / `service.notReady` |
| `GET /api/gallery/:token`, `…/photos`, unlock                                                                                                                                        | 120           | client IP                           | `rate.limited`                      |
| `GET /api/gallery-media/…`                                                                                                                                                           | 3000          | client IP                           | `rate.limited`                      |
| `POST /api/gallery/:token/unlock`                                                                                                                                                    | 10 / 50       | IP / link, per 15 min               | `gallery.tooManyAttempts`           |

◊ One budget for all six doors (a guess at one is spent at the others). On `POST /api/auth/password` a failure is **only** `401 auth.invalidCredentials`, the wrong current password: a `400` (a new password the policy refuses, `password.unchanged`, a malformed body) spends nothing, so a person who is learning the policy, an invited moderator who must choose a password included, cannot lock themselves out. The other five doors count every answer of 400 or more.

§ **Two stages**, since 3.2. The first is a flood ceiling per client address and event
(`UPLOAD_RATE_LIMIT_PER_IP_PER_MINUTE`, `REACTION_RATE_LIMIT_PER_IP_PER_MINUTE`), checked before the
device token is verified; a venue is one address, so it sits far above what a room sends. The second is
the guest's own budget (`UPLOAD_RATE_LIMIT_PER_MINUTE`, `REACTION_RATE_LIMIT_PER_MINUTE`), keyed by the
guest the token proves and checked right after it, before the body of an upload is read: two guests
on one Wi-Fi each have their own. Both answer the same code with the same `Retry-After`. Through 3.1
the two variables counted per client address and event.

♯ **Announcements** (spec 21). The four writes of the host (`POST …/announcements`, `PATCH`, `POST …/launch`, `DELETE`) share one budget of **60 a minute per account**, a constant in the code and not a setting (the feature adds no environment variable). The event's own ceiling is fifty rows; this one only stops a loop from making every open wall read again.

¶ **Guestbook, two stages** (spec 01). Both routes first spend the guest-write bucket of ‡ (client address and event, before the token is verified), then a second budget of **6 a minute per guest** that writing and taking back share. That number is a constant in the code, not a setting: the ceiling of three messages per guest does not bound the abuse by itself, because writing then removing in a loop never holds more than three rows yet announces a `guestbook.changed` each turn, and every open wall re-reads on it.

**A voice message spends the same budget** (spec 25): `POST …/guestbook/voice` is a file upload, so its first stage is the **upload** bucket of § (the address-and-event flood ceiling shared with photographs and clips, **not** the guest-write bucket of ‡), then the per-guest **upload** budget of §, then this **same per-guest budget of 6** that `POST …/guestbook` and `DELETE …/guestbook/:id` spend: a guest who writes a word, leaves a voice and takes one back is one guest with one budget, so the one instance is built once by the server and handed to both routers.

☆ **Saving a photograph from the feed** (spec 24). Three bounds, **constants in the code and not settings** (the feature adds no environment variable), and **starting values that were not measured on a real box**: a flood ceiling of 600 a minute per client address and event, checked before the device token is verified (a venue is one address); 40 a minute per **guest**, checked right after it; and the number of saves **open at once**, counted **per guest, never per address** (two) with a ceiling for the box (64). A whole room shares the venue's address, so a ceiling per address would refuse most of two hundred guests at the end of the evening. The counters are the route's own, apart from the shared gallery's ZIP and the host's exports. The concurrency refusals carry `Retry-After: 30`: `429 rate.limited` for a guest over their two, `503 service.notReady` when the box is full. A client must **not** retry on its own. A save whose reader takes nothing for five minutes is ended, the connection closed, and its place given back, as for the archives (§4).

‡ **One bucket, six routes**: `PATCH …/photos/:id/caption`, `DELETE …/photos/:id` (a guest taking
their photo back), `DELETE …/photos/:id/reactions/:kind`, `PATCH …/guests/:guestId` (a guest renaming themself), `DELETE …/guests/me` (a guest erasing what they sent) and
`POST …/privacy-notice/acknowledgement` all spend the same allowance, `GUEST_WRITE_RATE_LIMIT_PER_MINUTE`.
The device token costs nothing to get (`POST /api/join` is public), and a caption edit is announced
to every screen that has the wall or a console open, so a guest token is not by itself a reason to
answer. The limiter runs before the token is verified, as the upload and reaction ones do. The
number is a backstop sized for a room, not a tuned figure: a venue shares one address, and what it
legitimately sends is bounded by the upload (12) and join (20) budgets, a few dozen a minute. A
moderator's `DELETE` of the same path is dispatched to §6 first, whatever `es_guest` cookie the
browser also holds, and spends nothing here.

† **Also throttled per account, with no lockout** (G3-04 / P4-07). The first five wrong
passwords for an address from one network are free; from the sixth the answer is
`429 rate.limited` with a `Retry-After` of 1 second, doubling with each further failure up
to 15 minutes. A `429` is not a failure, so asking again during the wait does not lengthen
it, and the right password signs in once the wait is over (it is refused while the wait runs).
Another network, and another address from the same network, have their own count; a
success, a malformed body and a server failure spend nothing. Beyond a hundred failures in an
hour on one address from everywhere together, an attempt is **held two seconds** and still
answered normally: it is never refused. The answer is the same for an address that is an
account, one that is not, a switched-off account and a malformed one, at every step.
`password-reset/request` counts every request the same way, in a bucket of its own, and is
answered `202` (or `429`, or `404` on a box with no relay) identically for every address; it sits ahead of the cap of three
mails an hour per address and does not replace it. A browser that has signed in to the account
before presents the `es_device` cookie its last login set and is counted in a bucket of its own,
so a stranger who shares the owner's network no longer delays it; every other limit applies to it
unchanged. See docs/SECURITY.md §5.

The gallery unlock is the one row counted per **quarter hour** and per **failure**: a
successful unlock spends none of that allowance, so a family opening one album on the
morning after is never locked out, and ten wrong passwords from one address — or fifty
against one link, from anywhere — are. Every unlock, right or wrong, also spends one
request of the page budget above, which is what bounds the hash verifications somebody who
knows the password can ask for; a request that budget refuses is not counted as a guess. The archive (`album.zip` under `gallery-media`) is bounded by
concurrency instead, two per client, three per link and four for the box, because one request is minutes
of disk reads.

The guest write endpoints (uploads, reactions and the five of the ‡ row) key on IP **and** event on purpose: a whole table of
guests shares one access point and therefore one public IP, so a per-IP-only limit would
throttle the venue rather than an abuser, and a burst on one event must not close
another event running on the same box. IPv6 addresses are collapsed to their /56 subnet,
because a per-address limit on a /64 residential allocation is no limit at all.

Event creation keys on **account**, the opposite choice, for the opposite reason: an
office or a venue's own guest Wi-Fi is one address shared by several hosts, and one
host's burst of event creation must not spend a colleague's allowance. The window is an
hour, not a minute — creating an event is rare by nature, one per occasion, so the
window matches the behaviour it bounds rather than every other endpoint's minute.

Photos and clips share **one** bucket, not two: a guest sending both is one guest, and
two independent allowances would be twice the limit. Clips are additionally bounded by
the depth of the transcode queue, which answers **429 `clip.queueFull` with a
`Retry-After`** and deliberately never the quota's `413` — the gallery is not full, the
machine is busy for a minute. See §3.

Uploads are additionally bounded per event by a byte quota, which closes uploads rather
than filling the disk.

The SSE routes are bounded differently, by **how many connections are open at once**
rather than how many are made per minute, because a stream holds its socket for the whole
evening. The numbers and the codes are in §7 (the guests' feed stream has its own counters:
2 per guest, 1 000 on the box, 600 per event).

**Uploads carry two more guards, neither a per-minute rate** (G3-06 / P4-10). A
process-wide semaphore, `MAX_CONCURRENT_UPLOAD_REQUESTS` (default 4), bounds how many
photo upload requests — and voice messages, which share that bucket — may be in flight at once (the body arriving, then the wait for the
photograph gate below, then the processing), and `MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT` (default one
less than that, never below 1) bounds how many one event may hold, so that one event cannot
take every slot from the others. One guest holds at most 3 places of a bucket and never all of their
event's (2 at the defaults). Past any of the three, **429** `upload.busy` with a short
`Retry-After`, because a slot frees the moment one of the requests ahead of it finishes,
seconds away rather than the clip queue's "about a minute". **Clips have their own bucket**
(`MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS` and `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT`; with both unset they are
the two figures above, and with only the total set the per-event figure is the photo one, held below that total): a clip takes minutes to arrive, and a clip in flight never takes a photograph's slot
nor the reverse. The refusal is the same `429 upload.busy`; the per-minute rate limits above stay shared.
**The slots bound what arrives, not what is processed**: since 3.24 a process-wide gate, `MAX_CONCURRENT_PHOTO_PROCESSING`
(a whole number, 1 to 16, default 2), lets at most that many photographs be read and rendered at a time, first come first served and per file,
the web route and the Telegram worker sharing it. A photograph that waits its turn makes its request answer later (the request keeps its slot
while it waits; the web app waits up to 3 minutes for the answer once the last byte has left); the logo, the venue photo and the book are not behind it. A slot is taken only by a request
that carries a valid guest token, after that token is checked and before the body is read.
**A second 429 `upload.busy`, for the photograph route only**: while twice `MAX_CONCURRENT_UPLOAD_REQUESTS` requests (8 by
default, no setting of its own) are already waiting for their turn at the gate, a new photograph upload is refused before
its body is read, with `Retry-After: 20` (a queue that long drains in tens of seconds, not the two of a slot). A slot is
freed when a response closes, but a request whose client hung up after sending its body keeps waiting at the gate, so the
slots alone do not bound them. **The unit is a request, not a photograph**: it counts once while it waits, whatever its
number of files, and takes its place again after each file. Requests admitted and not finished are at most the bound plus
the slots plus the gate (8 + 4 + 2 = 14 at the defaults). The Telegram worker's photographs count in the queue and are
never refused. Clips and voice messages are not refused by it. The web app waits and sends again on its own (about two
minutes of patience), then shows the refusal with a retry button.
A slot is held while the body arrives, which must be complete within
`UPLOAD_BODY_TIMEOUT_SECONDS` (default 600): past it, or as soon as a body stops arriving (under 16 KiB over
the last minute; a slow one that keeps sending has the whole deadline), the request is answered **408**
`upload.timedOut` with `Connection: close`, its slot is freed and the client may send
again. The deadline covers reception only, never the processing that follows. And below
`MIN_FREE_DISK_BYTES` free — `statfs` on the directory holding `DATABASE_PATH` and on
`MEDIA_ROOT` — a request answers **413** `storage.boxFull` instead, before a single byte
of it is read. Neither is a 503: an upload refused for either reason is a refusal of that
request, not a state of the service, so `GET /api/ready` reports the disk margin without
ever acting on it (§2).

---

## 2. Public

### `GET /api/health`

Liveness. No authentication, no body validation, and it must not touch the database —
a health check that fails when the database is busy causes the restart it was meant to
prevent.

```json
{ "status": "ok", "version": "3.28.0", "uptimeSeconds": 4821 }
```

### `GET /api/ready`

Readiness. Verifies the database answers (one `SELECT 1`) and that the media root is
writable — actually writing and removing a probe file, because `access(W_OK)` reports a
read-only bind mount and a full disk as writable and then fails on the first upload.

**200**

```json
{
  "status": "ready",
  "checks": {
    "database": "ok",
    "media": "ok",
    "video": "ok",
    "disk": { "sufficient": true }
  }
}
```

**503** `service.notReady` when the database or the media root fails, with `details`
naming which:

```json
{
  "error": {
    "code": "service.notReady",
    "message": "A dependency is unavailable",
    "details": {
      "database": "ok",
      "media": "unavailable",
      "video": "ok",
      "disk": { "sufficient": true }
    }
  }
}
```

503 rather than 500: this is a correct answer about an incorrect state, and an
orchestrator distinguishes the two.

`video` is `"ok"` or `"unavailable"` and is **reported, never acted on**: it appears in
both bodies and takes no part in the ready/not-ready decision. A box with no video
encoder still serves a photo wall, and taking a venue out of service over a missing codec
would be a far worse outage than the one it reports — clip uploads are refused by name
instead (§3). It is decided once at boot, so this route starts no subprocess of its own.

`disk` is the same (G3-06 / P4-10): **reported, never acted on**, for the matching
reason — the free-disk-space guard already refuses the one request that would have
minded (§1), so a tight margin here must never flip this route's own status and take a
whole venue's wall out of service over headroom no request currently needs. `sufficient`
is the verdict on the tighter of the two checked paths, and is `false` when either could
not be read. **The route says nothing more about the disk**: it is unauthenticated, and the
exact free bytes of the volume the albums live on would let anyone watch an event fill the box.
The margin is a log line instead (`readiness: free disk space`, with `sufficient` and `freeBytes`), a
`warn` when it is too thin or could not be read and a `debug` otherwise.

**Once a shutdown signal has been received, this always answers 503** —
`{ "database": "unavailable", "media": "unavailable", "video": <as above> }` — whatever
the database and the media root would otherwise say (docs/ARCHITECTURE.md "Graceful
shutdown"). An orchestrator stops sending new traffic the moment this is true, ahead of
the connections it is about to lose. `disk` is left out of that body: it takes an
asynchronous probe, and this answer is given without awaiting anything.

### `GET /api/about`

What this box is, which licence it is under, and **where its source is** — the
machine-readable half of the offer AGPL-3.0 section 13 requires of a network service. No
authentication, no parameters, and **no cookie**: it is mounted beside `/api/health`,
ahead of the body parser, the cookie parser, the session and the CSRF gate, so it is
answered with no cookie jar, sets neither `es_session` nor `es_csrf`, and is served even
when the session store is unusable.

**200**, `Cache-Control: public, max-age=300`

```json
{
  "name": "EventSlide",
  "version": "3.28.0",
  "license": "AGPL-3.0-only",
  "sourceUrl": "https://github.com/Irony42/EventSlide/tree/v3.28.0",
  "links": {},
  "features": {
    "siteAdmin": false,
    "forgotPassword": false,
    "signup": "off",
    "hostMail": false,
    "guestMail": false,
    "customSlugs": true,
    "slugSuffix": "none"
  }
}
```

An instance whose operator set `DONATION_URL` and `BUDGET_URL` answers, for example:

```json
{
  "links": {
    "donate": "https://opencollective.com/eventslide",
    "budget": "https://opencollective.com/eventslide/budget"
  }
}
```

An instance run for other people, whose operator named themselves and set their pages, answers
for example (the other fields are as above):

```json
{
  "operator": {
    "name": "Association Les Photographes",
    "contactEmail": "contact@example.org"
  },
  "links": {
    "terms": "https://example.org/legal/terms",
    "privacy": "https://example.org/legal/privacy",
    "legalNotice": "/legal/notice",
    "support": "/legal/help",
    "report": "/legal/report"
  }
}
```

| Field                | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`               | The product, `EventSlide`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `version`            | The running build, from `package.json` — the same value `GET /api/health` reports and the backup manifest records.                                                                                                                                                                                                                                                                                                                                                                                             |
| `license`            | An SPDX identifier, `AGPL-3.0-only`, held to `package.json`'s `license`.                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `sourceUrl`          | An **https** address of the complete source of this build. Resolved at boot, in order, from `SOURCE_CODE_URL`; from `SOURCE_REF`, as `https://github.com/Irony42/EventSlide/tree/<ref>`; else `…/tree/v<version>`.                                                                                                                                                                                                                                                                                             |
| `operator`           | Who runs the instance (roadmap G2-17 / P3-18): `name` (`OPERATOR_NAME`) and, when set, `contactEmail` (`OPERATOR_CONTACT_EMAIL`). **The key is absent** on a box that named nobody, which is every self-hosted box; the address never appears without a name. Plain text, never markup.                                                                                                                                                                                                                        |
| `links`              | Operator links, each **present only when the operator set it** — a box that set nothing answers `{}`, never a key with `null` or an empty string. `terms` (`LEGAL_TERMS_URL`), `privacy` (`LEGAL_PRIVACY_URL`), `legalNotice` (`LEGAL_NOTICE_URL`), `support` (`SUPPORT_URL`: help for a host) and `report` (`REPORT_URL`: where to report a content), each an **https** address or a **path on this site** (see below); and `donate` (`DONATION_URL`) and `budget` (`BUDGET_URL`), each an **https** address. |
| `features.siteAdmin` | `true` when `SITE_ADMIN=on`, that is, when the operator's namespace `/api/site` is mounted (see above). Derived from the same setting as the mount, so it cannot disagree with it.                                                                                                                                                                                                                                                                                                                             |

| `features.signup` | `SIGNUP` (spec 31): `off` (the default), `review` or `open`. The sign-in page offers "Create an account" unless it is `off`; while it is `off` the three signup routes answer `404 feature.unavailable`. Always present; a client that cannot read it treats it as `off`. |
| `features.guestMail` | `true` when the box writes to the guests who gave an address (spec 45, ADR 0030): its mailer can deliver (`SMTP_URL` and `MAIL_FROM`) **and** `GUEST_MAILS` is `on` (default `off`). The invitation's page offers its optional address field only then. Always present; a client that cannot read it treats it as `false`. |
| `features.hostMail` | `true` when the box writes the follow-up mails to its hosts (spec 32): its mailer can deliver (`SMTP_URL` and `MAIL_FROM`) **and** `HOST_MAIL_NOTICES` is not `off`. The account's "E-mails" switches are offered only then. Always present; a client that cannot read it treats it as `false`. |
| `features.forgotPassword` | `true` when the box can mail (`SMTP_URL` is set), that is, when `POST /api/auth/password-reset/request` is not `404 feature.unavailable`. Derived from the mailer's own `canDeliver`, so it cannot disagree with the route. A client that cannot read it treats it as `false`. |
| `features.customSlugs` | `ALLOW_CUSTOM_SLUGS` (P4-09 / D-14): `true` when a host may type the event's address. While it is `false`, a create that sends a `slug` is refused with `400 event.customSlugNotAllowed`, and the creation form does not offer the field. Always present; a client that cannot read it treats it as `false` and sends no slug. |
| `features.slugSuffix` | `EVENT_SLUG_SUFFIX` (P4-09 / D-14): `none` (an address derived from the name is the bare folded name) or `random` (six random characters are always appended to it). The creation form's preview shows that ending. Always present; a client that cannot read it treats it as `none`. |

`features` is **additive**: a client ignores a flag it does not know, and later items add
one per capability a client would otherwise discover by trying.

**The source offer has no switch.** `SOURCE_CODE_URL` changes where the link points and
nothing hides it: every guest and host screen of the web app carries a "Code source
(AGPL-3.0)" link built from this response (the wall, which is projected for a room, does
not), and `/about` shows the version, the licence and the source. The default is the
upstream tag of the running version, which is the source of exactly that build **only when
the build is an unmodified copy of that tagged release.** A deployment of a modified build,
a fork, or a commit no tag names **must** set `SOURCE_CODE_URL` to where its source is
published. `SOURCE_REF` (the image's build argument, `docker build --build-arg
SOURCE_REF=<tag-or-commit>`) is only for an **unmodified upstream** tag or commit: it always
points into the upstream repository, so for anything modified it would offer code that lacks
the modification.

`SOURCE_CODE_URL` accepts an https URL and nothing else: `javascript:`, `data:` and `http:`
addresses, and addresses carrying credentials, stop the boot (exit 78) naming the variable.
It is read by the server at boot, not by the bundle, so a browser shows the upstream tag of
the build's version from its first paint and **replaces it with `sourceUrl` as soon as this
endpoint answers** — and keeps the upstream tag if it never does (an installed app opened
offline).

**The support links, and what they promise.** `DONATION_URL` and `BUDGET_URL` are optional and
**empty by default**, so a self-hosted box says nothing about money. They accept an https URL
and nothing else, exactly as `SOURCE_CODE_URL` does: `javascript:`, `data:` and `http:` addresses,
and addresses carrying credentials, stop the boot (exit 78) naming the variable. Where the web
app shows them, when set: a "Soutenir le projet" link in the footer of the **host** screens
(`/login`, `/admin/**`), a section on `/about`, and **one** card, which the host can close, on
the page of an event after it is closed — closing it is remembered by the browser (`localStorage`,
per event) and nowhere else. They are **never** shown on the projected wall, on the guest screens
(`/join`, `/e/:slug/upload`, `/g/:token`) or in e-mails; `/about`, which anyone may open, is the
one public page that carries them. There is no modal, countdown or repeated prompt. **A donation unlocks nothing:** no tier, badge, priority or other counterpart
exists, nothing in this API says who gave, and the screens that carry the link say it is the same
service for everyone.

**The operator's identity and pages (roadmap G2-17 / P3-18).** `OPERATOR_NAME`,
`OPERATOR_CONTACT_EMAIL`, `LEGAL_TERMS_URL`, `LEGAL_PRIVACY_URL`, `LEGAL_NOTICE_URL`,
`SUPPORT_URL` and `REPORT_URL` are optional and **empty by default**: a self-hosted box that sets
none of them answers exactly what it answered before, and its screens and its guests' privacy
notice are unchanged. The name is at most 100 characters with no control character, line break
or bidirectional override; the address is one plain e-mail address and **needs a name beside it**
(the boot refuses an address on its own). Each of the five links accepts an **https URL with no
credentials, or a path on this site** that starts with one `/` (as in `/legal/report`), for pages
the instance's reverse proxy serves itself; `javascript:`, `data:` and `http:` addresses,
protocol-relative addresses (`//host`), backslashes and relative paths stop the boot (exit 78)
naming the variable, and the web app checks the same rule again where an address becomes an
`href`. A path is published as the path, never expanded to an origin. Where the web app shows
them, when set: the terms, the privacy policy and the legal notice in the footer of **every**
screen that has one and on `/about`; `support` in the footer of the host screens (`/login`,
`/admin/**`) and on `/about`; `report` as "Signaler un contenu" in the footer of the **guest**
screens (`/join`, `/e/:slug/upload`, `/g/:token`) — the DSA article 16 entry point. None is shown
on the projected wall or printed with the QR card. The name is also said in the guest's privacy
notice (§3), and `links.privacy` is linked from it.

### `POST /api/join`

The front door. Resolves a join code, creates a guest, and sets the `es_guest` cookie.

```json
{ "joinCode": "H7K2QM", "displayName": "Léa" }
```

`joinCode` is normalised server-side: case, separators, and the confusable characters
`I`/`L` → `1` and `O` → `0`, so a guest reading a printed card in a dark room still
gets in. `displayName` is optional — absent, `null` or blank means an anonymous guest,
which is allowed.

`locale` (optional, one of `fr en de es it nl pt`, spec 44) is the language the phone shows. The box counts it **once per arrival of a new guest**
(a re-join on the same phone counts nothing; a phone that lost its cookie arrives as a new guest and counts again, so this is arrivals, not people), as an integer per event and UTC day (`guestLocale:<code>` in `event_stats_counters`), and stores it nowhere on the guest. An absent or
unknown value counts nothing and never fails the join.

**200**

```json
{
  "guestId": "…",
  "displayName": "Léa",
  "event": {
    "slug": "camille-et-sacha",
    "name": "Camille & Sacha",
    "startsAt": "2026-12-12T18:30:00.000Z",
    "allowCaptions": true,
    "allowReactions": true,
    "maxUploadBytes": 25000000,
    "maxFilesPerUpload": 20,
    "allowClips": true,
    "allowGuestbook": false,
    "guestbookMaxLength": 500,
    "maxClipBytes": 80000000,
    "maxClipSeconds": 15,
    "theme": {
      "accentHue": 345,
      "fonts": "serif",
      "frame": "round",
      "ambiance": "guinguette",
      "groundUrl": null
    }
  },
  "privacyNotice": {
    "notice": {
      "revision": "publication=afterReview;audiences=wall+guestFeed+organisers+sharedGallery;retention=30;selfRemoval=900;selfErase=phone",
      "publication": "afterReview",
      "audiences": ["wall", "guestFeed", "organisers", "sharedGallery"],
      "retentionDays": 30,
      "selfRemovalSeconds": 900
    },
    "acknowledgement": "none"
  }
}
```

Only what a guest may know before joining. The owner, the quota, the counts and the
settings that are none of their business are absent.

`theme.custom` (`{ground, groundHue, faces}`, ADR 0011) is present only when `theme.ambiance` is
`custom`, and absent otherwise.

`event.startsAt` (spec 42) is the event's printed start (`events.starts_at`), an ISO-8601 instant, so the
guest screens can date the evening. **It is absent, not `null` and not an empty string, when the host gave
none**, and it is never accompanied by a venue or an address: those belong to the invitation alone.

`theme.groundUrl` is the host's own photograph of the venue (§7, `PUT /venue-photo`): a path on this
origin naming the photograph's digest, or `null` for the ambiance's bundled ground, and always `null`
on the shared gallery. A client takes it only if it matches
`/api/events/<slug>/venue-photo/<64 hex>`.

`theme` is not a permission like the two switches above it — it is what the host's event
_looks_ like (§7), and the guest's phone is one of the three screens it looks like it on.
It rides here because there is deliberately no readable "event by slug", so the upload
screen learns it from the session the join wrote: a `sessionStorage` read is synchronous,
which is what puts the right colour on the first frame instead of repainting one round
trip later under a guest's thumb. A client that has never heard of it renders the
product's own look. It is a snapshot: a host's later change reaches a guest who already
joined on `GET /api/events/:slug/photos/mine` (below) and on the wall.

`allowClips` here is **the host's switch, the client's plan (`clips_allowed`) and the box's capability
together** — it answers
"may a guest send a video to this event, on this deployment", which is a different
question from `EventSettingsDto.allowClips` in §7, where the host sees their own setting
exactly as they left it. A box with no video encoder answers `false` however the host set
it, because `POST /clips` refuses with `500 clip.transcoderUnavailable` **after** multer
has written the upload to disk: without the conjunction every guest pays a full
eighty-megabyte upload, every time they try, until somebody redeploys.

`privacyNotice` is what the upload screen shows before a first photo (roadmap §5.1), and
where **this device** stands with it — the same body `GET /events/:slug/privacy-notice`
answers (§3), described there. It rides on the join so the upload screen knows before its
first frame whether to show the picker or the notice, with no second round trip. A new
device is `none`; a phone re-joining with a device token whose guest already read the
notice in force is `current` and is not shown it again.

`allowClips`, `maxClipBytes` and `maxClipSeconds` are here so that a refusal can happen
**before the bytes do**. A phone can read a recording's size and, usually, its duration
before sending it, and a guest told "cette vidéo est trop longue" at the picker has lost
nothing — where the same refusal after four minutes of venue Wi-Fi has cost them the
upload and, on a phone that slept halfway, the attempt. `maxClipBytes` is
`MAX_CLIP_BYTES` and deliberately not `maxUploadBytes`, which is the photo path's; both
are deployment configuration, which is why they travel rather than being compiled into
the client.

**Errors** — `404 event.notOpenYet` for a code that names a **draft** (UX pass G8b): the guest
holding a printed card is told the event has not opened, instead of a red "no such code". The
body carries `details.opensAt` (ISO 8601) only when the host scheduled an opening that is still
ahead, and nothing else about the event (no name, no slug). The cost, accepted on purpose: a draft's
code is confirmed to exist for whoever holds it (codes are 32^6 values behind the per-address
limiter, so this is not harvestable). `404 event.notFound` for an unknown code, for an event that is
`closed` or `archived`, for a draft the operator took down or whose client is suspended, **and** for a request whose `es_guest` cookie names a guest of
this event the host has revoked. All deliberately indistinguishable: a distinguishable
"event is over" would let someone enumerate which codes exist, and a distinguishable
"you were removed" would make the front door the place that tells an ejected guest so.
The revoked case sets no cookie and creates no guest — that refusal is what keeps a
revocation from being undone by re-scanning the QR code on the table (`docs/SECURITY.md`
§11). `400 joinCode.wrongLength`, `400 joinCode.malformed`, `400 displayName.tooLong`,
`409 event.guestsFull` (the event already holds `MAX_GUESTS_PER_EVENT` guests that are not revoked, and
this device would be a new one: a device that already joined still gets `200`), `429 rate.limited` (also
once an address has created 500 guests at one event within an hour; re-joins do not count).

### The rehearsal's arrival (spec 38): `testToken` on `POST /api/join` and `GET /api/join/:code`

Both take an optional **`testToken`** (the body field of the join, the query parameter of the lookup): the key of
"Tester mon événement", at most 128 characters (a longer one is `400`). With it, a **draft or a live event** names
itself to the host's own helper (`GET`: `acceptsGuests` is `true`, the captions and reactions switches are `false`) and
`POST` creates **the rehearsal's guest**: marked, anonymous, with the privacy notice already read, never counted,
listed or credited, and the one guest a draft lets in. It is answered like any join (the event, `clipsAccepted: false`) **but the cookie is its own: `es_guest_test`**, `HttpOnly`
`SameSite=Lax`, at most twenty minutes (the session's length), never `es_guest`: a phone that is already a real guest of a live
event keeps that identity. Only the rehearsal's upload (with its `X-Test-Token` header) reads `es_guest_test`; every other
route reads `es_guest` alone. The same phone coming back is the same guest; any other device with the same key is a used
link.

A refusal of the key (wrong, empty, too long, expired (the session ends **at** its expiry), another event's, or a box that
has no rehearsal) is, for a **draft**, **the same `404 event.notFound` as an unknown code** (no key can tell a draft from
nothing), and for a **live** event `410 preparation.testTokenInvalid`. A used link (the right key from another device) is
`410` on both. An event that is
`closed`, `archived`, suspended, taken down or unknown is the usual `404 event.notFound`. The rehearsal's guest holds a
token that is good for **the upload and nothing else**: every other guest route answers it as a token that names nobody.

### `GET /api/join/:code`

Which event a join code names, **before** the phone commits to it. `POST /api/join` creates a
guest and sets the `es_guest` cookie, so without this lookup the only way to learn which wedding a
printed card belongs to is to join it. Public, like the join: the holder of a printed card has no
credential but the card. The code is normalised exactly as the join's is, so `h7k2-qm` is
`H7K2QM`.

**200**

```json
{
  "slug": "camille-et-sacha",
  "name": "Camille & Sacha",
  "acceptsGuests": true,
  "allowCaptions": true,
  "allowReactions": true
}
```

Everything a guest needs to confirm "yes, this is the wedding I am at", and nothing else: no
owner, quota, count, id, theme or upload limit, and never the code back. `acceptsGuests` is true
whenever this answers at all; it is stated rather than implied, so the page shows its form
because the server said the doors are open. The lookup **creates no guest, sets no cookie and
announces nothing**: looking is not joining (the response sets no `es_guest` cookie). `Cache-Control:
no-store` on **every** answer, because rotating the join code (§6) or opening the event changes
what a code names, and a stored refusal would be as stale as a stored name.

**Errors** — `404 event.notFound` for an unknown code and for an event that is `draft`, `closed`
or `archived`: the answer `POST /api/join` gives, except that the join now says `event.notOpenYet`
for a draft (see there); `GET /api/join/:code`, which no screen of the app calls, stays the strict one. `400 joinCode.wrongLength`,
`400 joinCode.malformed`, `400 request.invalid` (more than 32 characters), `429 rate.limited` with
a `Retry-After`. It spends **the same per-address budget as `POST /api/join`** (§1 "Rate limits"):
looking and joining answer one question, so they get one allowance, and exposing the lookup does
not make codes testable any faster than they were. It also means a client that looks a code up and
then joins spends **two** hits of that budget per guest, which the default (200 a minute for an
address, and a venue is one address) allows for a hundred guests a minute: size `JOIN_RATE_LIMIT_PER_MINUTE`
for it before a client does. At 200 a minute one address needs about ten years to try every code of the
default length (32^6 = 1,073,741,824).

### `GET /api/events/:slug/wall`

The projected wall. Public read of **published** photos only — the read path is
structurally incapable of returning a pending photo.

The guest's phone reads it too, for "Les photos de la soirée" (§3, reactions): the same
photographs the room sees, and `reactionsEnabled` as the host's switch stands now. `guestSaveEnabled` (spec 24) is the value of the
host's `allowGuestSave` at the time of the read: additive, public, and read again at the feed's next refresh. `signupInvite` ("Create your wall") is the host's `guestSignupInvite` in the same way, a boolean that the guest feed reads; the projected wall reads the same payload and **never renders the line**. The gallery payload (`GET /api/gallery/:token`) and the invitation page payload (`GET /api/i/:token`) carry the same boolean.

**The only query parameter is `audience`** (spec 38): `guests` (the default: a phone's feed, which never sees the
rehearsal's photograph, and for which a draft is a `404`) or `room` (a projector, which asks for it by name and sees the
rehearsal's photograph). The safe answer is the default, so a reader that forgets to say who it is cannot leak it. Any other value, and any other parameter,
is a `400`. In particular there is no `layout`: the
layout a room sees is a presentation choice belonging to the screen showing it, not a
property of the event, so it is chosen in the browser and this endpoint neither accepts
nor stores one. The `layout` in the response is the domain's default, which is what the
display starts on unless that browser says otherwise (see below).

The query schema is `.strict()` like every other, so **any parameter other than the two
e2e hooks below is a `400 request.invalid`**. That matters more here than anywhere else:
this is the URL a projector is left on for eight hours, and a tracking parameter appended
by whatever pasted the link turns the wall into an error page. The exceptions are
`e2e_interval` and `e2e_transition`, which the schema accepts and **nothing on this server
reads**: the handler passes `slideIntervalMs: null` whatever the `E2E_HOOKS` flag says,
and the overrides that make the Playwright suite fast are applied in the browser, off the
_display_ URL. They are accepted here and inert, which is a defect and not a feature —
§9.5.

**200**

```json
{
  "event": {
    "slug": "camille-et-sacha",
    "name": "Camille & Sacha",
    "startsAt": "2026-12-12T18:30:00.000Z"
  },
  "joinCode": "H7K2QM",
  "joinUrl": "https://photos.example.com/join/H7K2QM",
  "acceptsGuests": true,
  "revision": "1f3k9a2",
  "items": [
    {
      "id": "…",
      "displayUrl": "/api/events/camille-et-sacha/photos/…/display",
      "thumbUrl": "/api/events/camille-et-sacha/photos/…/thumb",
      "width": 2560,
      "height": 1707,
      "caption": "Les confettis",
      "authorName": "Léa",
      "createdAt": "2026-06-20T21:04:11.031Z",
      "firstFromGuest": false,
      "kind": "photo",
      "videoUrl": null,
      "durationMs": null
    }
  ],
  "slideIntervalMs": 8000,
  "kenBurnsDurationMs": 8800,
  "layout": "spotlight",
  "layoutChosen": false,
  "serverNowMs": 1790000000000,
  "mixed": null,
  "freshLane": true,
  "tilt": true,
  "joinCard": {
    "visible": true,
    "scale": 1,
    "placement": "bottom-end",
    "qrOnly": true
  },
  "sound": { "enabled": false, "tone": "chime", "volume": 50 },
  "reveal": {
    "enabled": false,
    "revealed": true,
    "atMs": null,
    "serverNowMs": 1782000000000,
    "film": false,
    "readyCount": null
  },
  "momentEnabled": true,
  "reactionsEnabled": true,
  "guestSaveEnabled": true,
  "theme": {
    "accentHue": 345,
    "fonts": "serif",
    "frame": "round"
  },
  "missions": [
    {
      "id": "…",
      "prompt": "un selfie avec les mariés",
      "scope": "guest",
      "achieved": true,
      "completedByGuests": 12
    }
  ],
  "guestbook": {
    "everyNth": 6,
    "messages": [
      { "id": "…", "text": "Une belle soirée", "authorName": "Léa", "displayMs": 6600 }
    ]
  },
  "wallLanguage": "fr",
  "serverNowMs": 1782000000000,
  "challenge": {
    "id": "…",
    "prompt": "un selfie avec votre voisin",
    "startedAt": "2026-06-20T21:00:00.000Z",
    "endsAt": "2026-06-20T21:02:00.000Z",
    "state": "running",
    "answers": null
  },
  "announcements": {
    "items": [
      {
        "id": "…",
        "text": "Gâteau",
        "kind": "fullscreen",
        "at": "2026-06-20T22:00:00.000Z",
        "durationSeconds": 30,
        "countdownSeconds": 300
      }
    ],
    "nextReadAtMs": 1782000900000
  },
  "remote": {
    "paused": false,
    "featured": null,
    "qrHiddenUntil": null,
    "moment": null
  }
}
```

`remote` is the **wall remote control** (spec 40, ADR 0023), always present: `paused` (every screen of the event holds its
slide), `featured` (`{ "photoId", "until" }`: the one photograph every screen shows until the ISO 8601 instant `until`, or
`null`) and `qrHiddenUntil` (the ISO instant until which the join card is hidden, or `null`) and `moment` (`{ "kind", "startedAt", "until" }`: the host's moment every screen plays together until `until`, or `null`, and `null` too while `momentEnabled` is `false`; see the remote's section). `momentEnabled` (top level, default `true`) is the host's switch for the ambiance's moment, date-driven ones included. It is read at the server's
clock, so an elapsed deadline is already `null`. **A `featured` photograph is served only if it is in the playlist this
very read returns** (published, revealed, not a rehearsal photograph, inside the window): it is never a way to learn a
photograph the wall does not carry. An event that is not `live` and the rehearsal's wall (`audience=room` on a draft) read
the empty state `{ "paused": false, "featured": null, "qrHiddenUntil": null, "moment": null }`. It carries no instant at which a
moderator acted and no name. The `wall.remoteChanged` signal (public, no data) makes a screen read again.

`serverNowMs` is the server's clock when it answered, in milliseconds (the same field the mixed mode
shares): a client keeps the offset between that and its own clock and counts down against it, so two
projectors with different clocks show the same time. `challenge` is the **timed photo challenge** (spec
10): `null` when none runs, otherwise the frozen prompt, two instants and a `state` of `running`, then
`ended` for twenty seconds after the end (and nothing after). `answers` is the number of **published**
photographs that answer **this challenge** (spec 18: the phone's "Je participe au défi" box sets it at the upload,
inside the window from the start to a minute after the end, not by the mission); it is
`null` while the challenge runs and when nobody answered, and it never counts a pending, refused,
hidden or taken-down photograph. No name and no identifier appears in it.

`announcements` carries the **scheduled announcements** of spec 21 and is **absent** (the key is not there) when
the event is not `live` or has none left to come or to finish: a wall that does not use the feature is exactly the
wall it was. `items` are the announcements whose text the wall may read now; each is `{ id, text, kind, at,
durationSeconds, countdownSeconds, endedAt }` with `kind` `fullscreen` or `discreet` and `at` an ISO 8601 UTC instant. No
phase is sent: the wall works out `upcoming`, `counting` (the countdown, fullscreen only), `showing` and `over` from
`at`, the two integers and `serverNowMs`, so two projectors agree to the second. **A text leaves the server only
from 60 seconds before its countdown starts** (before it, `items` does not hold it, nor its id or its moment; this is
a public URL and an announcement may be a surprise) **until it ends**. `nextReadAtMs` is a server instant, at most
fifteen minutes after `serverNowMs`: the wall reads again then. It is thirty seconds before the first announcement
still to come appears when that is sooner, and otherwise the fifteen-minute cap, so the response does not say when
the next one is. `endedAt` (spec 40) is the ISO instant at which a host cut the announcement, or `null`: from it on
the phase is `over`. A cut announcement is **no longer served at all** (its text leaves `items` at the cut, and it no longer asks for an early read), so in practice a wall sees `endedAt` only before its next read. `revision` does **not** cover `announcements`: a wall compares it field by field. The
`announcement.changed` signal (public, no data) makes it read again.

**`reveal` is the reveal gate of the disposable-camera mode** (spec 23), the same block the guest's phone and the
shared gallery carry (without `readyCount`), built by one presenter from the event and one read of the server's clock:
`enabled` is the host's switch, `revealed` whether the evening is shown at `serverNowMs` (always `true` with the mode
off; a stored hour is inclusive, so at the exact instant it is revealed), `atMs` the hour as an instant or `null` while
the host reveals with the button, `film` the film look on screen (`true` only with the mode on; it never touches a byte).
`event.startsAt` (spec 42) is the event's printed start, an ISO-8601 instant: **absent** (never `null`, never an empty string) when the host gave none.

**Before the reveal the wall serves no photograph: `items` is empty, no photograph identifier, address or credit
appears anywhere in the response, and `souvenirCount` is `null`** (so the souvenir counter and the new-photo signal
of specs 11 and 12 have nothing to show or compare, and stay silent). `readyCount` is the one thing it says of the
evening: how many published photographs of this event are waiting (the `published` count the counter reads: nothing
pending, hidden, refused, taken down or from another event; an aggregate with no author), and `null` once revealed or with
the mode off. No signal announces the hour: nothing sweeps, so each client counts down against `serverNowMs` and reads
again (`event.settingsChanged` announces "Révéler maintenant"). The guests' feed (`/e/:slug/photos`) is this same
read: an empty wall is an empty feed. The moderation console is not a public reader and sees everything as it arrives.

`layout` is the **effective** layout: the one the host chose for the event (spec 13) when there is one, the
default `spotlight` otherwise. `layoutChosen` says which: true when the host chose it, so the wall lets the
event's choice beat the ambiance's suggestion (a screen's own `L` key or `?layout=` still beats both).
`slideIntervalMs` is the event's rhythm when the host set one (`wall.slideIntervalMs`), 8000 otherwise, and
`kenBurnsDurationMs` is still derived from it, never read from the settings. The handler still passes no
screen-level value, so a request cannot change either.

`serverNowMs` is the server's time in whole milliseconds at the read (spec 09; the same field and meaning as on
`/missions/mine`): the browser derives a clock offset from it, so two projectors agree on a phase whatever their
own clocks say. It changes on every read. `mixed` is `null` unless the host turned the mixed wall on (the
response then says nothing of it); otherwise `{ wallMs, slideshowMs, layout, anchorMs }`: the phase
durations in milliseconds, the layout of the "wall" phase (the event's layout, or `mosaic` when it has none or
chose `spotlight`; the other phase is always `spotlight`), and the server time at which the phases last
restarted. The phase is `(serverNow - anchorMs) mod (wallMs + slideshowMs) < wallMs`.
`sound` (spec 12) is what the wall may play when a photo or clip joins it: `enabled` (off unless the host turned it on), `tone` (`chime`, `bell`, `drop` or `pop`) and `volume` (whole number 0..100). Public and free of secrets; absent from an older server, which means silent. The browser also needs a gesture on that screen before it plays anything.

`joinCard` (spec 14) is the invitation card's setting, public like the rest and free of secrets: `visible`
(false hides the card on a populated wall for good; the empty wall keeps its large QR, and `joinCode` and
`joinUrl` stay present), `scale` (0.8 to 1.5 in steps of 0.05, 1 is the card as it always was),
`placement` (`bottom-end`, `bottom-start`, `top-end` or `top-start`) and `qrOnly` (true draws the spotlight's
corner card as its QR alone, without the prompt, the code and the address; the other layouts and the empty wall
keep their words). Defaults: `true`, `1`, `bottom-end`, `true`.
Optional for a client: an older server sends none and the wall takes the defaults.

`missions` is the host's prompt list (roadmap §2.1) and is **empty for most events**, which
is what stops the wall drawing a panel at all. It rides here rather than behind a second
request for the reason `theme` does: a projector runs unattended, and one fetch that either
arrives or does not beats two that can half-arrive.

`guestbook` (spec 01) is **absent** unless the host switched the guestbook on **and** its messages for the
wall, and at least one message is published. It is `{ "everyNth": 6, "messages": [{ "id", "text", "authorName",
"displayMs" }] }`: the newest 100 published messages, oldest first. A `pending`, `rejected` or `hidden` message,
one the operator took down, and another event's never appear, and no guest id does either. `authorName` is `null`
for a guest who gave no name (the wall words that). `everyNth` and each `displayMs` are the server's: the wall
shows a card after that many photograph changes, for that long (6 s plus 60 ms a character, at most 20 s), and
holds the photographs while it is up. `revision` does **not** cover it, so a wall compares `guestbook` message by
message, like `missions`; a `guestbook.changed` signal makes it read again.

Each row carries what the room draws and nothing else. `achieved` is true once **one
published photograph** names the mission — counted on every read, never stored, so a
photograph the host takes down stops counting on the next refresh. `scope` decides how a
row is drawn: `event` is a prompt answered once for the room and shows a tick, `guest` is
answered once per guest and shows `completedByGuests`. There is deliberately no "answered
at", so nothing here can drive a per-completion celebration — see §2.1's entry in the
roadmap for why that was declined.

`wallLanguage` is the language **this screen renders its own words in** (roadmap §1.5) —
one of `"fr" | "de" | "en" | "es" | "it" | "nl" | "pt"`. It is a setting on the event, and it is here
for the same reason `theme` is: the projector must not paint a frame in one language and
repaint in another.

It is the one surface that is **told** rather than asked. A guest's phone and a host's
browser each negotiate their own language; a projector has nobody in front of it, its
`navigator.languages` is the language of whichever machine the venue had in a cupboard,
and a stored preference there belongs to one phone out of two hundred. Unlike `layout`,
which genuinely belongs to the screen and is chosen with `?layout=`, this must not differ
between two projectors in one room — so there is deliberately **no `?lang=`**.

What it does **not** describe is the language of the event's _content_. The captions, the
display names and the mission prompts on this same response are what people wrote, and
nothing translates them: a wall set to `de` prints German labels around French prompts,
which is the right way round.

`theme` is here and not behind a second request for the reason the timings are: the wall
must not paint a frame in the product's colours and then repaint in the host's. A
projector that blinks on every reload is a defect two hundred people notice, and arriving
on this response the theme and the photos it themes are rendered together. Unlike
`layout` it is a property of the **event** rather than of the screen — two projectors in
one room must agree about the colour even when one is showing a mosaic and the other a
spotlight — so nothing in the browser may override it.

`revision` is an order-sensitive fingerprint of `items`. The client refetches when an
SSE signal arrives and compares revisions to decide whether the playlist actually
changed — which is what stops the wall jumping on every unrelated event.

`layout` is where a wall **starts**, not where it stays, and from there on it is a
client-side concern. The projector reads `?layout=` off its own _display_ URL —
`/e/:slug/display?layout=mosaic`, which is what a kiosk's autostart line can hold — and
the host's `L` key cycles the same thing at the screen; both live in the browser
(`web/src/features/wall/hooks/useLayoutParam.ts`) and neither is sent here. Names are
`spotlight | mosaic | polaroid | filmstrip | collage | split | clothesline`, and an unknown or
malformed one is ignored in favour of this response's value rather than raising
anything: a projector rendering nothing for eight hours is the one failure this screen
may not have. All seven render themselves; none falls back to a neighbour. Without `?layout=`, the wall opens on the layout the event's settings name: no ambiance chooses one (ADR 0010). `L` walks them
in the order above and wraps.

`joinCode` is present because the wall is also the invitation: it shows the code and a
QR while it is empty, and keeps a small corner reminder afterwards, so a guest arriving
late can join from the screen alone. It is the only host-side value the wall carries,
and it is exactly the value already printed on the tables.

`joinUrl` is the absolute link that QR encodes, built here from `PUBLIC_URL` — the same
builder behind `joinUrl` on `GET /api/events/:slug` (§4), so the two surfaces cannot
disagree about where a scan lands. **The projector must not rebuild it.** It did, from
`window.location.origin`, which is the address _that screen_ was opened on: a wall on a
venue mini-PC printed a QR for a hostname no guest's phone resolves, and a box behind a
TLS-terminating proxy printed plain `http`, on which the `Secure` guest cookie is never
sent. Both cases read correctly on screen — the six characters underneath were right the
whole time — which is §9 trap 1 of CLAUDE.md with a different mismatch. A client that
receives `joinCode` without `joinUrl` shows no QR rather than inventing one.

`acceptsGuests` says whether the room may still be **invited**: `true` while the event is `live`, `false`
once it is `closed`, and on a draft served in preparation mode (`preparation: true`), which the projector greets rather
than thanks: the end screen is the closed evening's only (an archived event is not served at all).
It is the domain's `acceptsGuests(status)`, the rule `POST /api/join` applies, so the screen and the
join cannot disagree. A closed event keeps its wall, but a QR on it leads to "not open": on a closed event
the projector draws **neither the join card and its code, nor the host's missions** (they ask
for a photograph that can no longer be sent), and `joinCode` and `joinUrl` stay on the response
unchanged (a draft's empty wall does draw the invitation). It is compared like every setting, so a host closing the evening reaches a running projector
on the `event.statusChanged` refetch without a reload. A client that does not receive the field treats
the event as open.

`authorName` is the name the guest typed at `POST /api/join` — the one thing they
supplied for exactly this purpose — and it is `null` whenever there is nobody to name: an
anonymous guest, or a photo the host uploaded from the venue's own camera. `null` means
**show no credit**, never a stand-in; "Invité" is French UI copy and belongs to the
client. Nothing else about the guest crosses: no guest id, no presence, no photo count.
The name is resolved event-scoped, like every other read here.

`firstFromGuest` is `true` on the one **photograph** that is the first thing its **named** sender
has published to the wall, and the projector then adds "Première photo de Léa" (before a vowel,
"Première photo d’Alice") the first time it shows that slide. "First" is the earliest upload of that guest among the published photos (ties
by id, so two projectors agree), and a guest whose first published item was a clip has none: the
line is about a photograph. It is `false` for a clip, an anonymous sender and a host's own upload,
and **`false` on every item when the wall read was cut short** (more published photos than the
500-photo candidate read holds), because an earlier photo of the same guest may be missing from
it and the answer would then be a guess. A boolean about the photograph; it carries nothing else
about the guest. Optional for a client: a build that predates it shows no line.

The line is drawn by the layouts that caption **one** photo: the spotlight, the polaroid, the
clothesline and the split, under the photo the slide clock has just brought in. The mosaic, the
filmstrip and the collage show no caption for a single photo by design (a tile carries the credit
only), so they carry no line. The flag is read with the wall's playlist, whose revision is made of
the photo ids alone: while the ids do not change, a `firstFromGuest` that would change (a guest's
earlier photo hidden or published) stays as the client last read it, as `authorName` does.

**The order is the client's to walk.** `items` is newest first and the client rotates through it
towards older photos, but a photo that appears in `items` after the wall started is shown on the
**next** slide rather than a lap later (at most three of them in a row, then one photo of the
rotation, an author on screen giving way to another waiting author), and two projectors that
read the same list from the same cursor walk it the same way; walls with different histories
differ at most by the fresh lane, and then re-converge. The rule is `src/domain/slideshow/slideOrder.ts`; the
client holds a verbatim copy, pinned by `slideOrderContract.test.ts`. Nothing on the wire
announces it: a photo published late shows up as one more item, wherever the upload time puts it.

**Errors** — `404 event.notFound` when the event does not exist or is `draft` or
`archived`. A `closed` event still serves its wall: the projector is usually still on
while people say goodbye.

### The shared gallery (roadmap §4.1)

The link a host makes in §6 and sends after the event: `<PUBLIC_URL>/g/<token>`, where
the token is 43 base64url characters (256 random bits). The page at that address is the
SPA shell, served with the headers below; the five routes here are what it calls.

**One refusal for every dead link.** A malformed token, an unknown one, an expired or
revoked link, a link whose creator has been switched off or is no longer an owner of the
event, and a purged event all answer **`404 gallery.notAvailable`**, byte for byte, on
every route here. The host's console is where the reason is shown. A path that cannot be
percent-decoded at all — a link cut in the middle of an escape, `/api/gallery/<token>%E2%80` —
is one more malformed token: the same `404 gallery.notAvailable`, from the gallery's router,
with no lookup behind it. (The page at `/g/<token>%E2%80` is not one of these five routes. It
is the `400 request.invalid` of §1, with the three headers below.)

**Headers on every response, refusals included:** `Referrer-Policy: no-referrer`,
`X-Robots-Tag: noindex, nofollow`, and `Cache-Control: no-store` — relaxed only for an
inline rendition, to `private, max-age=<seconds until its URL expires>`. The SPA shell at
`/g/*` carries the same three.

**What is shown**: `published` photographs and clips of the link's event, never
`pending`, `rejected` or `hidden` — narrower than the host's own `album.zip` (§4),
which keeps hidden ones. Status is read on every request, so a photograph unpublished
after the page loaded is refused although its URL is correctly signed.

**Before the reveal of a disposable-camera evening (spec 23) the link opens and shows nothing.** `GET
/api/gallery/:token` and `GET /api/gallery/:token/photos` answer **200** with `reveal` (the block of `GET /wall`, without
`readyCount`), `photoCount: 0` and no item, no signed address and no cursor; a media URL signed before the hour is refused
`404 gallery.notAvailable` by the media route (the status is read on every request), and the ZIP is empty. **No error
code was added**: `gallery.notAvailable` stays reserved for dead links, so a holder learns nothing a valid link did not
say. The gallery follows the same hour as the wall.

#### `GET /api/gallery/:token`

**200**

```json
{
  "eventName": "Camille & Sacha",
  "startsAt": "2026-12-12T18:30:00.000Z",
  "theme": { "accentHue": 305, "fonts": "…", "frame": "…" },
  "photoCount": 124,
  "expiresAt": "2026-07-20T21:00:00.000Z",
  "archiveUrl": "/api/gallery-media/<linkId>/album.zip?e=<ms>&s=<signature>"
}
```

**401 `gallery.passwordRequired`** for a protected link this browser has not unlocked —
with no body but the error, so a forwarded link does not even say whose wedding it is: not the name, not the
look, not the date (spec 42). `startsAt` (an ISO-8601 instant) is on the open album's answer only, and **absent**
when the host gave none (never `null`, never an empty string).

#### `POST /api/gallery/:token/unlock`

`{ "password": "…" }`, **`.strict()`**. The password travels in a body and never in a
URL. **204**, setting `es_gallery`: `HttpOnly`, `SameSite=Strict`, `Secure` behind TLS,
`Path=/api/gallery`, `Max-Age` two hours or the link's remaining life, whichever is
shorter. Its value is an expiry and a MAC over the link's id — not the password, and not
the token. A link with no password answers 204 too.

**Errors** — `401 gallery.wrongPassword`; `404 gallery.notAvailable` for a dead link,
decided **before** any hash is compared; `429 gallery.tooManyAttempts` (§1);
`400 request.invalid` for a body without a password; `403 request.csrfMissing` without
the CSRF pair.

#### `GET /api/gallery/:token/photos?cursor=…`

One page of sixty, newest first. `cursor` is the `nextCursor` of the previous page, sealed
by the server for this link; anything else is **`400 gallery.cursorInvalid`**.

```json
{
  "items": [
    {
      "id": "…",
      "kind": "photo",
      "width": 4032,
      "height": 3024,
      "caption": "Les confettis !",
      "previewUrl": "/api/gallery-media/<linkId>/<photoId>/thumb?e=<ms>&s=<signature>",
      "viewUrl": "/api/gallery-media/<linkId>/<photoId>/display?e=<ms>&s=<signature>",
      "downloadUrl": "/api/gallery-media/<linkId>/<photoId>/original?e=<ms>&s=<signature>"
    }
  ],
  "nextCursor": null
}
```

A clip's `previewUrl` and `viewUrl` are its `poster` and its `downloadUrl` its `video`.
No author name: a guest's first name was shown in the room, and a forwarded link is a
wider audience. Same `401` as above for a protected link.

#### `GET /api/gallery-media/:linkId/:photoId/:variant?e=…&s=…`

The bytes behind one signed URL. `e` is the expiry in epoch milliseconds and `s` an
HMAC-SHA256 over the link id, the photo id, the rendition and `e` — so a URL altered in
any of the four, or signed for another link, is refused. URLs live **one hour**, never
past the link's own expiry. They carry the link's **id**, never its token.

The signature is checked before anything is read; then the expiry; then **the link, on
this request** — so revoking a link kills every URL it ever issued at once rather than
when their hour is up; then the photograph, looked up in the link's own event.

The download rendition (`original` for a photograph — the ingest re-encode, EXIF and GPS
already stripped — and `video` for a clip) is `Content-Disposition: attachment;
filename="<slug>-<digest>.<jpg|mp4>"` with `Cache-Control: no-store`; the others are
`inline`. `X-Content-Type-Options: nosniff` on both.

**Errors** — `404 gallery.notAvailable` for every refusal; `404 photo.mediaMissing` for a
correctly signed URL whose bytes are gone.

#### `GET /api/gallery-media/:linkId/album.zip?e=…&s=…`

Every published photograph and clip, as their downloads, in one streamed ZIP:
`Content-Disposition: attachment; filename="<slug>-album.zip"`, `Cache-Control:
no-store`. The link is re-checked **before every entry**: revoked mid-download, the
response is aborted rather than ended cleanly, because a well-formed ZIP that stops early
looks exactly like a complete album. The photographs are written one at a time, and a
client that disconnects part-way leaves nothing open on the server. **Concurrency**: at most
2 archives at once per client address, 3 per link and 4 on the box; past the first two of these,
`429 rate.limited`, past the box's, `503 service.notReady`, each with `Retry-After: 30`. A
client that takes nothing for 5 minutes has its connection closed and its place given back. `404 gallery.notAvailable`
otherwise.

**`HEAD`** on the same address is the question the gallery's page asks before it hands the link to the browser,
so that a refusal reaches the guest as a sentence and not as a saved JSON file: `204` when the download would
start, else the same `429` / `503` with its `Retry-After`, or `404` for an address that grants nothing (signature,
expiry, link). It takes no place, reads no photograph and counts no download. As any check made before an act, a
place can be taken or the link revoked between the two, and the `GET` is then refused as before.

---

### Guest invitation, the page a guest opens (spec 29): `GET /api/i/:token`, `GET /api/i/:token/logo`

**Public**: no session, no device token, no cookie of its own (the box-wide CSRF cookie is the only one it can set). The
token is the whole credential, and it is the last segment of the address a guest opens (`/i/<token>`, the page; this is
its data). Sixteen characters of Crockford's base32, read the way a join code is (case, `I`/`L`/`O` folded).

**One refusal for everything**: `404 guestInvite.notAvailable`, the same body for a token that is unknown, malformed or
too long to be one, an invitation switched off or with no date, an event that is archived or taken down by the operator,
and a client that is suspended. Nothing in the answer tells a stranger which. Every answer, the refusal included, carries
`Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex, nofollow` and `Cache-Control: no-store`, ahead of the body
parser, and the page's HTML shell (`/i/<token>`) carries the same three. The token is masked in the access log.
Limited per client address by `GUEST_INVITE_RATE_LIMIT_PER_MINUTE` (200 by default, like the join lookup: guests behind
one venue's Wi-Fi open the invitation together when the party starts); the page and its logo share one bucket.

`200` answers:

```json
{
  "rsvp": {
    "state": "open",
    "deadline": "2026-12-01",
    "form": {
      "maybe": true,
      "partySize": { "enabled": true, "max": 4 },
      "kidsSeparate": true,
      "diet": true,
      "companionNames": false,
      "meals": { "enabled": false, "options": [] },
      "questions": [],
      "visibility": "off",
      "moments": []
    }
  },
  "state": "joinable",
  "title": "Léa fête ses 40 ans",
  "when": {
    "startsAt": "2026-12-12T18:00:00.000Z",
    "endsAt": "2026-12-13T01:00:00.000Z",
    "timeZone": "Europe/Paris"
  },
  "venueName": "La Guinguette du Port",
  "address": "12 quai de la Loire\n44000 Nantes",
  "message": "Apéro à 19 h.",
  "language": "fr",
  "accentHue": 345,
  "theme": {
    "accentHue": 345,
    "fonts": "serif",
    "frame": "round",
    "ambiance": "guinguette"
  },
  "logoUrl": "/api/i/7QX0M4TZ2KD9WB3H/logo",
  "joinUrl": "/join/H7K2QM"
}
```

- `state` is the **server's** and the page never recomputes it: `upcoming` (the event is still a draft),
  `joinable` (the event is live), `over` (the event is closed), `cancelled` (the host cancelled the party, spec 45: it wins over
  `upcoming` and `joinable` but not over `over`; `rsvp.state` is `off`, `address`, `message`, `practicalInfo`, `menu` and `joinUrl` are absent, a guest can still read and erase their own reply). It follows the event's **status**, never the hour of the
  party: a party whose hour has passed but that its host has not opened stays `upcoming`.
- `title` is the invitation's, or the event's name when the host wrote none. `when` is read in `timeZone`, the place's.
  `venueName` is `null` when there is none.
- **`joinUrl` (a path, `/join/<code of the moment>`) is present only while `joinable`**: the join code is not exposed at
  any other time, and a re-read after a rotation answers the new one.
- **`address`, `message`, `practicalInfo` and `menu` are absent (the keys are not there) once the state is `over`**: a closed
  event may be kept for years, and its address and the host's words have no business staying readable behind a link.
- **The address kept for those who come** (spec 33): while the host's `addressAfterReply` is on **and a guest may still
  answer** (`rsvp.state` is `open` or `full`), `address` is absent and `addressHidden: true` is present (the key is absent
  otherwise); `venueName` stays. A guest whose reply is "yes" or "maybe" reads it with `GET /api/i/:token/address`
  (below). Once nobody can answer (replies off, closed by the host or the deadline, the party begun) the address is shown:
  keeping it back would keep it from every guest who had not answered yet. It keeps the address off a link that
  circulates, not from a holder of the link who answers "yes"; a moment's `place` and the practical text are shown as
  written, so a host who types the street there shows it.
- **`practicalInfo`** (spec 33) is the host's list of 0 to 6 blocks `{ kind, title, text, url }`: `kind` is `dress`,
  `stay`, `travel`, `kids`, `gifts` or `other`; `title` is the host's own for `other` and `null` for the others (the
  page names them in the invitation's language); `text` is plain text; `url` is an `https://` link or `null`, the only
  host-written link the page carries (ADR 0020).
- **`menu`** (spec 52) is the host's menu as a list of courses `{ label, dishes }`: `label` is the host's own words (`""` when the course has none) and `dishes` 1 to 6 lines of plain text, the host's own words too (never translated; the page only names its heading in the invitation's language). **The key is absent** when the host has no menu, when the host switched it off for the invitation (`showOnInvite: false`, never sent), and once the state is `over` or `cancelled`.
- **`rsvp.form.moments`** carries each moment's programme when the host gave it (spec 33): `day` (1 to 6, days after the
  invitation's first; absent on the first), `time` (`HH:MM` in `timeZone`) and `place` (a venue's name, shown even when
  the address is kept back), each key absent when unset.
- `accentHue` (0 to 359) is the event's accent, as `data-event-accent`; it equals `theme.accentHue`.
- `theme` (spec 42) is the event's look, so the page wears its ambiance: `{ accentHue, fonts, frame, ambiance }` and, only
  for the `custom` ambiance, `custom: { ground, groundHue, faces }`, the shape of the join's `theme` (§3). **It has no
  `groundUrl`, and the response carries no venue photograph at all**: that photograph is served under a path that
  contains the event's slug, which a page reached by a token must never reveal. The page shows the ambiance's bundled
  ground, or none.
- `logoUrl` (a path) is present only when the event has a logo.
- `language` is the invitation's, one of `fr`, `de`, `en`, `es`, `it`, `nl`, `pt`: the page reads in it, whatever the browser says.
- **`rsvp`** (spec 30) is on every served page, the `over` one included: `state` is `off` (replies are not asked, or the party is over), `open`, `closed` (the deadline day has ended in the invitation's zone, the party has started, or the host closed it) or `full`; `deadline` is a local day or `null`; `form` is **only what the guest must see** (never the closing instant, never the lots to come); `proof` (`{ count, names }`) is present only when the host chose to show who comes, counts the people of the `yes` replies and names (first word, at most three) **only guests who ticked "show my first name"**: never a `no`, a `maybe`, a diet or a word. With `state: "off"` the page shows no block.

`GET /api/i/:token/logo` serves the event's logo (ranges, `ETag` of the digest, `no-store`) for as long as the page is
served, **a draft's included** (the usual logo route serves a logo only while the wall is served, which would leave the
weeks before the party without one), and answers the same `404 guestInvite.notAvailable` for an event with no logo or a
token that no longer opens the page.

### The address kept for those who come (spec 33): `GET /api/i/:token/address`

The key to a reply, as for that reply's own routes: **`X-Rsvp-Token`** (a guest's own token) or **`X-Household-Token`**
(a household's link), never a path or a query. It answers `200 { "address": "…" }` (`null` when the host wrote none)
for a reply that is **"yes" or "maybe"**, whether or not the host still keeps the address back. Refusals, in order:
`404 guestInvite.notAvailable` (the page's one neutral answer, **and a page that is `over`**: a closed event has no
address for anyone), `404 rsvp.notFound` (no key, or one that opens nothing in this event), `403
guestInvite.addressForReplies` (a "no", or a reply on the waiting list: the guest knows their own answer, nothing more is
told). The page's headers and its read limiter.

### The address a guest gives with a reply, and the stop route (spec 45, PR 2)

Nothing here exists unless the box says `features.guestMail: true` (`GUEST_MAILS=on` and a mailer that can deliver) **and** the invitation's own
switch is on (`PUT …/guest-invite { guestMails }`, on by default).

- **`email`** is an optional field of the strict bodies of `POST` and `PUT /api/i/:token/rsvp`: a text (`400 request.invalid` for anything else, 320 characters
  at most), or `null` to erase the address. Absent on a `PUT` leaves the address as it is. A bad address is `400 rsvp.emailInvalid`; an address sent while
  the box or the invitation does not send mail is `409 rsvp.emailOff`; a fourth different address on one reply in a UTC day is
  `429 rsvp.emailTooManyChanges` (with `retryAfterSeconds`). The address is stored with the reply, never returned: nothing below carries it.
- **`POST`** answers `201 { "rsvp", "editToken", "mail", "receipt" }`: `mail` is `{ "masked" } | null`, `receipt` is `"sending"` when the first mail (the link to the
  reply) is on its way (it leaves after the answer, never awaited) and `"none"` otherwise. **The honeypot** answers `receipt: "sending"` and a masked `mail` like a real
  reply and writes and sends nothing.
- **`GET` and `PUT …/rsvp`** answer `200 { "rsvp", "mail" }` (`mail` as above); **`GET …/household`** answers `200 { "household", "mail" }` (`mail` is `null` while the household has no reply).
- **The page**: `GET /api/i/:token` carries `rsvp.mailOffered`, the invitation's switch; the page shows the field only with `mailOffered` and `features.guestMail`.
- **`POST /api/i/mail-stop/:stopToken`** erases the address the token belongs to. **No session, no cookie and no CSRF token** (a mail client posts it by itself, RFC 8058:
  it is mounted ahead of the CSRF gate), the form body `List-Unsubscribe=One-Click` or a JSON body of up to 1 KB, the replies' write limiter per client address. It answers
  `204` **for every token, known or not, malformed or already used**: it is an erasure and says nothing about what existed. A `GET` of the same path erases nothing (a scanner
  that follows links changes nothing): the link of the mail opens the page `/i/:token/stop#s=<stop token>`, which asks first. The token is masked in the access log
  (`/api/i/mail-stop/:token`). It announces the content-free `rsvp.changed` signal when something was erased.

### Getting the link back by e-mail (spec 45, PR 3): `POST /api/i/:token/rsvp/recover` and `…/recover/confirm`

Both are under the replies' write limiters and the CSRF gate, behind the invitation's door (the one neutral `404 guestInvite.notAvailable`), with a strict body.

- **`POST …/rsvp/recover`** `{ "email", "website"? }` answers **`202 { "requested": true }` always**: for an address the event knows, one it does not, one that is not an address, a honeypot
  (`website` filled) and a box that sends no mail. The lookup and the mail run after the answer, so neither the status, the body nor the time says whether the address is known. When it is,
  **one mail** goes to it with a link per reply that holds the address (five at most, oldest first): `/i/<invite>#k=<token>` for a reply, valid **one hour, once**, and the household's own
  link (`#f=`) for a household's reply. Three recovery mails per address and UTC day across the box (and the ten of any kind); a refused one arms nothing (or takes back its own links), and a new request never kills a link still valid (three live links per reply, the oldest dropped).
  The reply's own token is **not touched** by a request: whoever asks, the holder keeps their access until a link is opened.
- **`POST …/rsvp/recover/confirm`** `{ "recoverToken" }` answers `200 { "editToken" }`: a **new** edit token (shown once; only its digest is stored) and **the old one stops at once**. `404 rsvp.recoverExpired`
  for a token that is unknown, expired, already opened, malformed or another event's. Not bound to the window: reading and erasing one's own reply never end with it.
- The page reads `#k=` like `#r=`: opens the link, keeps the new token, removes the fragment from the address bar. The token is stored hashed and is never in a DTO, a log line or the query string.

### The guests' replies, the guest's side (spec 30): `POST`, `GET`, `PUT`, `DELETE /api/i/:token/rsvp`

The first public write nobody is signed in for. The credential is the invitation's token in the path (as above) and, for a reply
that exists, **the reply's own token in the `X-Rsvp-Token` header: never in a path or a query** (those reach access logs). The token
is minted by the box (256 random bits), handed back **once**, and only its SHA-256 is stored; a token valid for another event is the same
`404 rsvp.notFound` as an unknown one. The same `Referrer-Policy`, `X-Robots-Tag` and `Cache-Control: no-store` as the page.

- **`POST`** (`{ name, answer, adults?, kids?, diet?, message?, companions?, meals?, answers?, moments?, showName?, website? }`) answers `201 { "rsvp", "editToken" }`, where `rsvp` is
  `{ name, answer, adults, kids, diet, message, companions, meals, answers, moments, showName, updatedAt }` (no id, no source; `answers` is `{ questionId, label, value }[]`). The form is the host's, judged by the same function as the host's own add:
  `400` with the `rsvp.*` codes (`rsvp.nameEmpty`, `rsvp.nameInvalid`, `rsvp.nameTooLong`, `rsvp.answerInvalid`, `rsvp.maybeNotOffered`,
  `rsvp.adultsRequired`, `rsvp.partyTooBig`, `rsvp.countInvalid`, `rsvp.dietInvalid`, `rsvp.dietTooLong`, `rsvp.messageInvalid`,
  `rsvp.messageTooLong`, `rsvp.messageTooManyLines`, and the lot 2 ones below). Only while the window is open: `409 rsvp.closed` once it stopped, `409 rsvp.off` while replies are not asked.
  `409 rsvp.tooMany` at **1 000 replies per event** (decided inside the write, so it holds when requests overlap).
- **`GET`** (header `X-Rsvp-Token`) answers `200 { "rsvp" }`; **`PUT`** (the whole reply again, no `website`) answers `200 { "rsvp" }`, **only while the window is open**
  (`409 rsvp.closed|off`); **`DELETE`** answers `204`, **idempotent**: a reply already gone (a double tap, the other tab, the host) and a token that opens nothing answer the same `204`, so the answer says nothing about what exists. `GET` and `DELETE` work **for as long as the invitation page is served** (closed window, party over included): the
  right to erase one's own reply does not end with either. A `PUT` whose reply was deleted a moment earlier (another tab, the host) answers `404 rsvp.notFound`
  and **does not store it again**.
- **Refusals**: `404 guestInvite.notAvailable` (the one neutral answer of the page, a malformed token included) first, then `404 rsvp.notFound` (no token, an empty,
  oversized or unknown one, another event's, one a host-typed reply cannot have; `GET` and `PUT` only: `DELETE` answers `204`), then `409`, then `400`.
- **Body**: JSON of **8 KB at most** (the largest legitimate reply is about 6.7 KB in UTF-8 at four bytes a character) (`413 request.tooLarge`: `/api/i` has its own parser, mounted ahead of the 64 KB one), **strict**: a key other than the eleven above
  is `400 request.invalid` (no `source`, `householdId`, id or token field is a guest's to send). **CSRF** like every write of the instance (`403 request.csrfMissing|csrfMismatch`):
  the page's own client already echoes the cookie, which identifies nobody.
- **The honeypot**: `website` is a field of the form a person never sees. When it holds text, the request gets **every refusal a real one would**, in the same order (`409 rsvp.closed|off`, the `400` of the form, `409 rsvp.tooMany`; the ceiling and the places are judged read-only from two counts, by the same function: a yes the places could not hold gets the same `201` with `answer: "waitlist"`, and a household's held yes that grows too far the same `409 rsvp.full`), so no status code gives it away;
  when nothing refuses it, the same `201` with a token that opens nothing, and **nothing is stored or announced**.
- **Limits**: `POST`, `PUT` and `DELETE` share **one bucket per client address** (`GUEST_RSVP_RATE_LIMIT_PER_MINUTE`, 30 by default) **and one per invitation**
  (300 a minute from every address together, a constant); both answer `429 rate.limited`. The reads share the page's own bucket.
- A change publishes the content-free `rsvp.changed` signal on the moderation stream, and **a guest's reply is not audited** (volume, and no value as proof). Replies
  are erased by the retention sweep, as described for the host's side.

### The word of those who cannot come (spec 30, lot 4): `POST /api/i/:token/absent-note`

A guest who answered "no" leaves a written message in the **guestbook**, through the guestbook's own door: `{ "text", "signature"?, "website"? }` (a strict body, under the 8 KB parser that `/api/i` has for every body: `413 request.tooLarge` beyond), with **the reply's own token in `X-Rsvp-Token`** (or a household's link in `X-Household-Token`), CSRF like every write, and the replies' write limiter (one bucket with `POST`, `PUT` and `DELETE …/rsvp`). It answers **`201 { "absentNoteSent": true }`**.

- **When**: the reply is a "no", the host allows it (`form.absentNote`, on by default, a switch of the settings) and the guestbook takes entries (`allowGuestbook`, and the event live or closed for less than seven days): otherwise `409 rsvp.absentNoteUnavailable`. The invitation page says it with **`rsvp.absentNoteAvailable`** (the same conditions, the guest's own "no" aside) and a guest's own reply carries **`absentNoteSent`**. A refusal midway (a store failing, the guestbook's ceiling) takes back the claim and the author, so the guest may try again.
- **One per reply**: a reply that already has one is `409 rsvp.absentNoteSent` (decided in the write, so two taps make one note).
- **The guestbook's rules**: the text goes through `GuestbookText` (`400 guestbook.empty|tooLong|tooManyLines|invalid`), the ceilings (3 notes per author, 500 per event: `409 guestbook.limitReached|eventFull`) and the event's moderation (held in `manual`), and the host's console hears the guestbook's own signal. A refusal leaves nothing behind. **The erasure tells what prints the guestbook**: before and after a reply holding a note is erased the photo book and the archive are retired and the guestbook's own signal is published.
- **Always held**: the message is `pending` for the host **whatever the event's moderation mode** (a word from outside the room), and the guest is told only that it will be read by the organiser.
- **The author** is a `guests` row made for the note (`via_rsvp = 1`): no device token, signed with the **signature the guest edited** (prefilled by the page with the **first word of the reply's name**, or the household's **whole name** when the reply is named as its household; absent: the same; empty: anonymous; judged like a guest's name, 40 characters at most, `400 displayName.tooLong`), and **in no count of guests** (the host's list, the people present, the statistics, the dashboard).
- **Erasure**: deleting the reply (the guest's, the host's, the retention sweep) deletes the author and the entry in the same write; the event's purge takes them with it.
- **Refusals**: as the reply's own (`404 guestInvite.notAvailable`, `404 rsvp.notFound`), then `409`, then `400`. A filled honeypot `website` gets the same answers and **writes nothing**. Nothing a guest typed is in a log line.

### A household's personal link (spec 30, lot 3): `GET /api/i/:token/household`, and `POST`, `GET`, `PUT`, `DELETE /api/i/:token/rsvp` with `X-Household-Token`

A household of the host's guest list has a **link of its own**, `/i/<invitation>#f=<household token>`. The token is 16 characters of
Crockford's base32 (80 bits, the invitation's own alphabet: case, separators and look-alike characters are tolerated). It travels in
the URL's **fragment**, so it reaches no access log and no `Referer`, and to the API **in the `X-Household-Token` header: never in a path or a
query**. It is a bearer key to **one thing**: the household's one reply (read, make, change, delete), and it is bound to the event of the
invitation: another event's household token, an unknown, a malformed or an oversized one, or none at all, is `404 rsvp.notFound`.
The invitation page's own refusal (`404 guestInvite.notAvailable`) comes first, as for every route of the page. The same
`Referrer-Policy`, `X-Robots-Tag` and `Cache-Control: no-store` as the page.

- **`GET /api/i/:token/household`** answers `200 { "household": { "name", "places", "moments", "rsvp"? } }`: what the household needs to fill the same form
  as the common link, pre-filled. `rsvp` (the shape of `GET …/rsvp`) is present once the household has answered. No id, no token, no other
  household. `moments` is the list `{ id, label }[]` the household is invited to **among the form's today** (every one of them by default; empty while the host has no moments): the household's own form is asked only those. It works **for as long as the page is served**, the window closed and the party over included. It shares the page's read limiter.
- **`POST …/rsvp`** with the header makes the household's reply: `source: "household"`, filed under the household, **no reply token** (the answer is
  `201 { "rsvp" }` with no `editToken`: the link is the key, and every device of the household shares it). A household has **one**
  reply: when it already answered, the call **changes** that reply and answers `200 { "rsvp" }`, so a second tap or a second phone never
  doubles it (a reply the host filed under the household by hand is the one changed). **The household's places are the ceiling**
  of the party (`400 rsvp.partyTooBig`, `details.max` = the places), the form's own maximum does not apply, and "how many" is always asked even
  when the form does not ask it. **The household's own name is accepted as the reply's name up to its 80 characters** (the page sends it
  when no first name is typed), and so is the name the reply already holds, once the household is renamed; any other name stops at 60, `rsvp.nameTooLong`. The rest of the form is judged as for any guest, with the same `409 rsvp.closed|off` and `409 rsvp.tooMany`; **a household counts against the places by its people**, and its yes is a waiting-list entry when they do not fit. The honeypot keeps its every-refusal rule, an unknown household token included.
- **`GET`, `PUT`, `DELETE …/rsvp`** with the header act on the household's reply: `GET` and `DELETE` for as long as the page is served, `PUT` only
  while the window is open. `DELETE` is idempotent as for a reply token (`204` whatever the link or the reply). `GET` and `PUT` with no reply
  yet are `404 rsvp.notFound` (the first answer is a `POST`), and a `PUT` never makes a reply. When both `X-Household-Token` and `X-Rsvp-Token` are sent, the
  household's is the one used.
- A change made with a reply's **own token** to a reply the host filed under a household is judged by that household's places too. The write limiter is the replies' own (one bucket per address and one per invitation, shared with the three writes above). A household's reply is
  announced like any other (`rsvp.changed`) and not audited. It is erased with the replies and the households, by the retention sweep.

## 3. Guest

All of these require the `es_guest` cookie, scoped to the event in the path. **A token that names another
event is answered `404 event.notFound`**, exactly as an event that is not there is: a `403` would have told a
guest of any event which slugs exist, drafts and archived events included, where the public wall answers
`404` for all three. The reason (`guest.wrongEvent`) is written to the log and is on no response.

### `POST /api/events/:slug/photos`

**The rehearsal's photograph (spec 38)** takes this same route: the rehearsal's guest sends **one** photograph with the
header **`X-Test-Token`** (the key, at most 128 characters). Both the header and the rehearsal's guest are required: either
alone is `410 preparation.testTokenInvalid`. The door is a **draft or a live** event (`409 event.notAcceptingUploads`
otherwise, and no way round a suspension), one photograph per session (`409 preparation.testAlreadySent` for a second,
`400 preparation.testSingleFile` for several files at once). It answers no prompt and carries no caption, is subject to
the event's moderation like any photograph, is counted nowhere (not the album, the quota, the cap, the statistics), and is
announced as `preparation.testChanged`, never as `photo.uploaded`.

`multipart/form-data`:

| Field         |                                                                                                                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `photos`      | 1..`maxFilesPerUpload` files                                                                                                                                                                                                                                 |
| `caption`     | optional, applies to every file in the request                                                                                                                                                                                                               |
| `missionId`   | optional uuid, applies to every file in the request (§2.1)                                                                                                                                                                                                   |
| `challengeId` | optional uuid, applies to every file in the request (spec 18): the timed challenge answered; kept only for this event's latest challenge and an upload received from its start to a minute after its end, otherwise dropped and the photographs stored plain |

**201** — a per-file outcome, so a guest whose third photo failed is told which one
rather than handed one opaque error for the batch:

```json
{
  "results": [
    { "index": 0, "status": "accepted", "photoId": "…" },
    { "index": 1, "status": "duplicate", "photoId": "…" },
    { "index": 2, "status": "rejected", "code": "photo.pixelBudgetExceeded" }
  ]
}
```

`duplicate` is a **success**: the same bytes already exist in this event, so a
double-tapped submit or a retry after a dropped connection is a no-op rather than the
same photo twice on the wall.

The `code` on a `rejected` entry is **per file** and never becomes the response's own
status. These are the ones a guest can provoke:

| Per-file `code`             | Why                                                                                                                                                      |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image.unsupportedFormat`   | The magic bytes are not JPEG, PNG, HEIC or WebP                                                                                                          |
| `image.corrupt`             | The header will not decode                                                                                                                               |
| `image.animated`            | An animated image; the wall is stills                                                                                                                    |
| `image.renderFailed`        | `sharp` could not re-encode it                                                                                                                           |
| `image.renderUnavailable`   | The server could not render it for its own reasons (a full disk, an I/O fault, no memory): not the file's fault, so a client keeps the photo and retries |
| `photo.pixelBudgetExceeded` | Over the pixel budget (`MAX_IMAGE_PIXELS`), judged from the header alone, before any decode                                                              |
| `event.quotaExceeded`       | This file would overrun the event's byte quota                                                                                                           |
| `client.storageFull`        | This file would take the host's events past the account's total (`max_total_bytes`, roadmap §10.5)                                                       |

`event.quotaExceeded` is on that list and **not** in the whole-request list below: the
quota is charged file by file as the batch is written, so a guest sending five photos
into an almost-full event gets the first three accepted and the last two rejected,
rather than one 413 for the lot.

`client.storageFull` is the same refusal one level up, and it is judged in the **same
write transaction**. An event that belongs to a client (roadmap §10.2) is held to the
client's `max_total_bytes` across **all its events** — photographs of every status plus the
staged source of every clip still waiting — as well as to its own quota, and is refused by
whichever it reaches first, its own named first when both are reached. The event's own quota is
also lowered to the client's `max_event_quota_bytes` when that is smaller, for an event created
before an operator lowered it. The refusal carries **no `remaining`**: it is what the client's other events have left too, and a
guest of one event is not told how full its neighbours are. A photograph refused file by file is an
entry in `rejected` with the code alone; a clip, which is one file, answers a whole-request
`413 client.storageFull` whose `details` are `{ required }`. An event with no client is held to its own quota only, as it
always was.

**Whole-request errors** — `401 auth.required` / `401 guestToken.*` for a missing or
invalid token; `404 event.notFound` when the token names another event (see the
introduction of this section); `403 guest.revoked`; `409 event.notAcceptingUploads`; `413 upload.tooLarge` (one file
over `maxUploadBytes`, refused by multer before any of our code runs);
`400 upload.tooManyFiles`; `400 caption.tooLong`; `403 event.captionsNotAllowed` when a
caption is sent to an event with captions off; `413 event.photoLimitReached` when the
guest is already at the event's `maxPhotosPerGuest` (a batch that only partly fits stores what fits and
refuses the rest file by file, with the same code, since a duplicate creates no row); `429 rate.limited`;
**`429 upload.busy` with `Retry-After`** when the box's upload concurrency cap is
spent (the photographs' bucket, shared with voice messages and not with clips, §1), or the event's own share of it, or this
guest's (at most 3 places and never all of the event's); **`408 upload.timedOut`** when the
body was not fully received within `UPLOAD_BODY_TIMEOUT_SECONDS`, or stopped arriving (under 16 KiB over a minute);
both are worth sending again; **`413 storage.boxFull`** when the box is nearly out of
disk space, decided before multer reads a byte (G3-06 / P4-10).
`400 upload.noFiles` when the request carries no `photos` part at all — a 201 with an
empty `results` array would tell a guest whose picker silently failed that their upload
worked. `400 upload.unexpectedField` when a file arrives under any other field name, and
`400 upload.rejected` for multer's remaining refusals (too many text fields, an
oversized field name or value) and for a multipart body that cannot be parsed (§1).
`400 request.invalid` when `missionId` is not a uuid.
`413 upload.tooLarge` (with `details.max`) is also the answer when the files of one request together exceed the per-request bound
(150 MB, never below `MAX_UPLOAD_BYTES`): it is checked while the body is read, and the request is cut off at the chunk that crosses it.
`500 photo.stagedReadFailed` when a file the server had staged for the request cannot be read back (a server fault, not a refusal of
the guest's photograph): nothing of that request is stored, as for `photo.mediaWriteFailed`.

The files of the request are written to disk under `MEDIA_ROOT/.uploads` as the body arrives and read back one at a time, so that a
slow body does not hold every photograph in memory; the response says nothing of it, and every request removes what it staged.

A well-formed `missionId` that names no prompt **of this event** is **not** an error: the
photographs are stored **untagged** and the tag is dropped, with a line in the server's
log. The bytes were never the problem — the identical request is accepted with the tag
left off — and a refusal does not stay in the guest's hands: an upload queued on venue
Wi-Fi replays through the outbox, where a refusal on its merits removes the entry from the
device. A host correcting a typo on the mission list would otherwise have deleted three
photographs off a phone whose owner had put it away. Nothing is silently lost either: the
guest's checklist is re-read after every settled batch, and the row the tag named is gone
from it.

> Until this audit the per-guest cap was documented here as `403 photo.tooManyForGuest`.
> The server has never sent that code: it sends `event.photoLimitReached`, and the
> `quotaExceeded` kind maps to **413**, not 403. The spelling above is the one on the
> wire. See §9.

### `GET /api/events/:slug/photos/mine`

The guest's own photos, **whatever the host decided** — being told a photo is awaiting
moderation beats wondering whether the upload worked. `acceptingUploads` is the upload rule's own
answer (`false` once the event is closed or archived; a suspended client's guests are answered `404` before this), so the upload screen can say
the evening is over instead of offering a form the server would refuse with `409 event.notAcceptingUploads`.

```json
{
  "items": [
    {
      "id": "…",
      "status": "pending",
      "thumbUrl": "…",
      "caption": null,
      "createdAt": "…",
      "canDelete": true,
      "missionPrompt": null,
      "answeredChallenge": false,
      "awaitsReveal": false,
      "kind": "photo",
      "videoUrl": null,
      "durationMs": null
    }
  ],
  "acceptingUploads": true,
  "theme": { "accentHue": 305, "fonts": "sans", "frame": "soft" },
  "shots": null,
  "reveal": {
    "enabled": false,
    "revealed": true,
    "atMs": null,
    "serverNowMs": 1782000000000,
    "film": false
  }
}
```

`theme` is the event's look **as it is now**, in the shape `POST /api/join` (§3) and the wall (§4)
carry, read per request. It is here because the join's copy is a snapshot: a host who changes the
colour after a guest joined has not changed what that guest's session holds, and the upload screen
has no readable "event by slug" to ask. This is the read it already makes, so the first frame is
still painted from the stored copy and a changed theme costs one repaint when this answers, never
a request. The client writes the new theme back into the session it keeps, so the next visit's
first frame is the new one. A client that predates the field keeps the join's theme.

**The disposable camera (spec 23).** `reveal` is the block of `GET /wall` (without `readyCount`). `awaitsReveal` is `true` on a
photograph whose `status` is `published` while the evening is not revealed: the phone draws it undeveloped and says it will
be developed at the reveal. **`status` stays exact** (a `rejected` photograph is still shown as declined, a `pending` one as
waiting): the server never lies about what the host decided, and the guest's own photographs are listed before and after
the reveal, because the secret is against the others and not against oneself. `shots` is `null` for an event with no cap,
otherwise `{ "max", "taken" }`: `max` is `maxPhotosPerGuest` and `taken` is **the count the upload cap itself uses**
(`countByAuthor`: every photograph and clip row of this guest, whatever its status, refused ones included; a clip still
being transcoded is not a row yet), so a pose given back by a deletion or an erasure is given back here. It is read by the
guest about themselves only. Both fields are absent from a server build that predates them.

`canDelete` is computed server-side from the grace window, the current status **and the
event's `allowGuestSelfDelete` switch**, so the client does not re-implement the rule and
then disagree with the server: it is exactly what `DELETE` below would allow.

`missionPrompt` is the prompt of the mission the photo was filed under, in the host's words (never
translated), or `null` for none, including a mission the host has since deleted. `answeredChallenge` is
`true` when the photo was sent for a timed challenge (spec 18). Both are the guest's own claim, not a
verdict: a refused photo still carries its mission. They are read per request, so a renamed mission
reads with its new words. Absent from a server build that predates them, and a client then draws no label.

`kind`, `videoUrl` and `durationMs` are the clip facet, present on every row of this
shape and `null`-valued on a photograph rather than absent — so no client tests for a
missing key. When `kind` is `"clip"`, **`thumbUrl` points at the poster frame**, which is
what lets a client that has never heard of video render a still rather than a broken
image; `videoUrl` is the mp4, and it is the URL that answers `Range` requests (§4).

**Re-reading while a photo waits.** The upload screen has no stream: the public event stream is capped
per IP, and a room behind one address would take the projector's own feed away. (The feed of the
evening has its own, per guest: `GET /api/events/:slug/feed/stream`, §7.) The upload screen
re-reads this list about every nine seconds, give or take two so that a room of phones does
not ask in step (every thirty after five minutes without a new waiting photo; a photo that starts
waiting brings the nine seconds back), **only while at least one photo is `pending` and the tab is
visible**, once more each time the tab comes back to the front, and not at all otherwise. A poll
that has not answered after fifteen seconds is given up in silence, and coming back to the tab
replaces a poll that has been in the air for three seconds or more. The route has no rate limit of
its own; the jitter and the slow-down are the whole of the mitigation, and it has not been
load-tested at the size of a large room. A photo that goes from `pending` to `published` is announced
("Validée ! Elle passe à l'écran dans un instant : levez les yeux."), with a short vibration where
the browser has one; found on coming back to the tab, it reads "Passée à l'écran". This is a poll
of an unchanged route, not a push notification, which ROADMAP §2.1 rules out.

### `GET /api/events/:slug/missions/mine`

The guest's checklist (roadmap §2.1): the host's prompts, and which of them **this guest**
has left to do. One read, because the screen that says there is something to do is fetched
on a saturated access point before the guest has taken a single photograph.

`Cache-Control: no-store`, for the reason `photos/mine` carries it: this is the view a
guest reloads to find out whether their photograph counted.

**200**

```json
{
  "items": [
    {
      "id": "…",
      "prompt": "un selfie avec les mariés",
      "scope": "guest",
      "done": false
    },
    { "id": "…", "prompt": "la première danse", "scope": "event", "done": true }
  ],
  "serverNowMs": 1782000000000,
  "challenge": {
    "id": "…",
    "missionId": "…",
    "prompt": "un selfie avec votre voisin",
    "endsAt": "2026-06-20T21:02:00.000Z",
    "state": "running"
  }
}
```

`serverNowMs` and `challenge` are the timed photo challenge of spec 10, with the server's clock to count it
down against (see `GET /wall`). `challenge` is `null` when none runs or one ended more than twenty seconds
ago, and **carries no count of answers**: a phone has no use for a scoreboard. `missionId` is the mission
the challenge was launched from (`null` when the host typed its text, or if the mission was deleted). Since spec 18
the challenge is read **even when the list is empty**: it has its own text and needs no mission.

`done` is the only computed field and `scope` is what computes it. A `guest` prompt is done
once **this guest's own** published photograph names it — a checklist that ticked itself
because somebody across the room had already sent a selfie would remove the only thing this
feature adds. An `event` prompt is done for everybody once **anybody's** published
photograph names it, because "la première danse" happens once and leaving a hundred and
ninety-nine checklists open for it asks the room to photograph a moment that is over.

Only a **published** photograph counts, on both. A photograph a guest tagged and a
moderator then refused, hid or deleted was never counted and needs nothing to un-count it.

What is **not** here: any count of what other guests have done. A guest needs to know
whether there is something left for them; how many other people have done it is a
scoreboard, and §7 of the roadmap rules out social features between guests. The wall
carries `completedByGuests` because the room draws a number there; a phone does not.

Empty for the overwhelming majority of events, which set no prompts.

**Errors** — `401 auth.required` / `401 guestToken.*`; `403 guest.revoked`;
`404 event.notFound` (which includes a token for another event).

### `POST /api/events/:slug/guestbook`

A guest leaves a written message (spec 01): plain text, at most **500 characters** (counted in code points,
so an emoji is one) and **eight line breaks**. It follows the event's moderation, like a photograph: `pending`
until a moderator publishes it on a moderated event, `published` on arrival with an `automatic` review on an
`auto` one. The author is the `es_guest` token and never the request; nothing is read from the body but the text.

```json
{ "text": "Merci pour cette belle soirée !" }
```

**201** (also for a duplicate)

```json
{
  "id": "…",
  "text": "Merci pour cette belle soirée !",
  "status": "pending",
  "createdAt": "2026-06-20T21:00:00.000Z",
  "duplicate": false
}
```

`duplicate: true` answers a message identical to one the same guest wrote **less than a minute ago**: it is that
message again (a double tap, a retry on bad Wi-Fi), nothing is stored and no signal is sent. The same words later
are a new message. The check comes before the ceilings, so a guest at their limit who double-taps is told "sent".

The text is cleaned first: normalised to NFC, line breaks folded to `\n`, invisible and control characters
removed, runs of spaces folded, at most one blank line in a row, the ends trimmed. It is never HTML, Markdown or a
link: a URL stays text, and it is rendered as a text node only.

**When a guest may write**: the host switched `allowGuestbook` on, and the event is `live`, or `closed` for
**seven days after it closed** (a guestbook is what people write the next morning; a reopening clears the closing
instant, a new closing starts a new window). A draft and an archived event do not take messages.

Ceilings, decided inside one write transaction: **3 messages per guest**, counting every row they wrote, refused
and operator-removed ones included, so being refused frees nothing; and **500 messages per event**, counting the
ones the host can still act on (`pending`, `published`, `hidden`) and **not** refused ones, so nobody can fill
the book with text that is then turned down. No byte quota applies and no `NEW_CLIENT_*` setting exists.

**Errors** — `400 request.invalid` (a key other than `text`), `400 guestbook.empty`, `400 guestbook.invalid`,
`400 guestbook.tooLong` (`details.max` 500), `400 guestbook.tooManyLines` (`details.max` 8);
`409 guestbook.disabled`; `409 event.notAcceptingUploads` (`details.status`); `409 guestbook.limitReached`
(`details.max` 3); `409 guestbook.eventFull` (`details.max` 500); `401 auth.required` / `401 guestToken.*`;
`403 guest.revoked`; `404 event.notFound` (a token for another event, a suspended client, an event the operator
took down); `429 rate.limited` with a `Retry-After` (both stages of §1).

### `GET /api/events/:slug/guestbook/mine`

The guest's own messages, newest first, at most three, every status but what the operator took down.
`Cache-Control: no-store`. `mine`, like `photos/mine`: whose list it is comes from the token.

**200**

```json
{
  "items": [
    {
      "id": "…",
      "text": "Merci pour cette belle soirée !",
      "status": "pending",
      "createdAt": "2026-06-20T21:00:00.000Z",
      "canDelete": true,
      "voice": null
    }
  ],
  "accepting": true,
  "onWall": true,
  "voiceAvailable": false,
  "voiceMaxSeconds": 60
}
```

**A voice message** (spec 25) is a row of the same list, **in any state, a failed one included** (this is where its author learns the recording did not save), with `text: null` and `"voice": { "state": "queued", "durationMs": null, "caption": null }`: `state` is `reserved`, `queued`, `running`, `ready` or `failed`, `durationMs` is the duration **measured on the server's output** (`null` until `ready`: nothing the phone sent is believed) and `caption` is the optional line the guest wrote (140 characters, content). Never a digest, a path or a size. `voiceAvailable` is the rule the voice route applies before it reads a byte: `accepting`, the host's voice switch **and** an audio encoder on this box, so the phone offers the button only when it would work. `voiceMaxSeconds` is the box's `MAX_VOICE_SECONDS` (10 to 180, default 60): the phone stops a recording at the smaller of it and 60 s, since a recording the server refused as `voice.tooLong` would be one the guest has lost. A voice's `canDelete` follows its own rule (spec 25, rule 1 bis): the host's veto, then the grace window **whatever the status**, and a `failed` one without condition.

`canDelete` is the server's verdict (`GuestbookEntry.deletionVerdict`) and the phone never recomputes it: it is
the photograph's rule, not one of its own — the host's `allowGuestSelfDelete` switch, then the author, inside
`guestSelfDeleteGraceSeconds`, while the message is `pending` or `rejected`. `accepting` is the rule the
write route applies (`allowGuestbook`, the event's state, the seven-day window), so the card can disappear
instead of offering a form the server will refuse. `onWall` is `guestbookOnWall`: when false the author is
told a published message is "published, not shown on the screen".

**Errors** — `401 auth.required` / `401 guestToken.*`; `403 guest.revoked`; `404 event.notFound`.

### `DELETE /api/events/:slug/guestbook/:entryId`

A guest takes one of their own messages back. The rule is the photograph's (see `canDelete` above); a guest who
wants a **published** written message gone uses `DELETE /guests/me`, which this rule does not gate. **A voice message has a rule
of its own** (spec 25): inside the grace window **whatever its status** (it is never on a screen), and a failed one without
condition. Its **bytes go first** (the output, and the source while a transcode still holds it), then the entry and its voice;
the verified archive is retired first when the recording is in it. Writing and taking
back share one per-guest budget (§1).

**204**. **Errors** — `404 guestbook.notFound` (also for another guest's message, another event's, an unknown id
and a message the operator took down: a guest learns nothing about a message that is not theirs);
`403 event.guestSelfDeleteDisabled` (the host switched self-delete off); `403 guestbook.deleteForbidden`;
`500 guestbook.deleteFailed` (the operator holds the event's purge: the generic failure a photograph gets,
answered after the lookup so an unknown id stays a 404); `400 request.invalid` (an id that is not a UUID);
`401`, `403 guest.revoked`, `404 event.notFound`, `429 rate.limited` as above.

Every change to the guestbook (a message written, removed, erased with its guest) announces one
`{ "type": "guestbook.changed" }` signal on the event's stream: an invalidation without data, like
`mission.changed`, that makes the host's panel and the wall re-read. **A voice message** is announced on `guestbook.voice`
instead, which only the console hears (the wall re-reads on every public signal and has nothing to read for a recording).

### `GET /api/events/:slug/guestbook`

The host's reading of the guestbook. **Any moderator** of the event (a moderator of another event, a guest and an
anonymous caller are refused like every moderator route). Query: `limit` (default 500, at most 500). Not paged: a
book holds 500 messages at most.

**200** — `{ "items": [...], "pendingCount": 2, "voiceProcessing": 0, "voiceSealed": false, "voiceOpensAtMs": null, "serverNowMs": 1782000000000 }`. Items are ordered **pending first**, then newest first; each is
`{ id, text, authorName, status, createdAt, allowedDecisions, voice }`. `authorName` is `null` when the guest gave none or
their row is gone. `allowedDecisions` is the status machine's answer for this message (`publish`, `hide`,
`reject`): the panel offers those buttons and works out nothing. `pendingCount` is the whole book's, not the page's.
A message the operator took down is not listed. `Cache-Control: no-store`.

**Voice messages** (spec 25). A voice is listed **only once `ready`**, with `text: null` and `"voice": { "state": "ready", "durationMs": 23000, "bytes": 187000, "caption": null }`; its `allowedDecisions` never holds `hide` (a voice is never on a screen, so hiding it would change nothing visible and keep it in the album). The ones still being processed are **left out of `items` and of `pendingCount`** (there is nothing to listen to or decide yet) and counted in `voiceProcessing`. `voiceSealed` says the secret is on (the console shows no player), `voiceOpensAtMs` the instant the host set it to lift (or `null`: when the event ends) and `serverNowMs` the server's clock, so a countdown never trusts the console's. `voice` is `null` on a written message.

### `PATCH /api/events/:slug/guestbook/:entryId/status`

Decide on a message. Any moderator. Body `{ "decision": "publish" | "hide" | "reject" }`, the photograph's vocabulary
and the photograph's transitions.

**204**. **Errors** — `404 guestbook.notFound` (another event's id included); the status machine's conflict for a
move it does not allow; `409 event.notModeratable` (an archived event); `400 request.invalid`; and, for a voice message, `409 guestbook.voiceCannotHide` (`hide`) and `409 guestbook.voiceNotReady` (a recording still being processed, or that failed: nothing to decide yet). One `guestbook.changed` signal on success, or `guestbook.voice` for a voice message (the console hears it, the wall does not).

### `POST /api/events/:slug/guestbook/voice`

A guest leaves a **voice message** (spec 25): a line of the guestbook that carries a recording, with the same ceilings (**3 per guest**, 500 per event, counted with the written messages), the same moderation and the same window as a written one, plus **200 voice messages per event**. `multipart/form-data`: the file in the field `voice` (one file, at most `MAX_VOICE_BYTES`, 4 MB) and, optionally, `caption` (140 characters). **Any other part is `400 request.invalid`**: nothing a phone says about its recording (a duration, a size, a name, a type) is believed. The recording is identified by its **bytes** (`voice.unsupportedFormat` for anything that is not WebM, MP4 or Ogg audio, **whatever type the client claims**), re-encoded by the server and only then heard; the author is the `es_guest` token. The route is behind the **upload** bucket of §1 and spends the guestbook's per-guest budget (¶).

**202** — nothing exists yet that a moderator could act on: the recording is `queued`.

```json
{
  "entry": {
    "id": "…",
    "text": null,
    "status": "pending",
    "createdAt": "2026-06-20T21:00:00.000Z",
    "duplicate": false,
    "voice": { "state": "queued", "durationMs": null, "caption": null }
  }
}
```

`duplicate: true` answers the same bytes sent again (a retry after a dropped upload): that entry, no new row, no new signal. The guest follows it through `GET …/guestbook/mine`. `Cache-Control: no-store`.

**Errors** — `400 upload.noFiles`; `400 upload.unexpectedField` (a file under another field); `400 request.invalid`; `400 voice.unsupportedFormat`, `voice.notAudio`, `voice.corrupt`, `voice.tooLong`, `voice.tooShort`; `400 caption.*`; `409 guestbook.disabled`; `409 guestbook.voiceDisabled`; `409 event.notAcceptingUploads`; `409 guestbook.limitReached` (`details.max` 3); `409 guestbook.eventFull` (500); `409 guestbook.voiceEventFull` (`details.max` 200); `413 upload.tooLarge` (over `MAX_VOICE_BYTES`, stopped by the parser) and the quota's `413`s; `429 voice.queueFull` (the queue is full, `Retry-After`); `429 upload.busy`; `429 rate.limited`; `500 voice.transcoderUnavailable` (this box has no audio encoder: the button is not offered, `voiceAvailable`); `401 auth.required` / `401 guestToken.*`; `403 guest.revoked`; `404 event.notFound` (a token for another event, a suspended client, an event the operator took down).

### `GET /api/events/:slug/guestbook/:entryId/voice`

**The one door a recording has.** A moderator of the event (a guest's device token is `401`, like on every host route: the phone listens to its recording before it sends it, never after). `200` or `206` (`Range`, which Safari requires for an `<audio>`) with `Content-Type: audio/mp4`, `X-Content-Type-Options: nosniff`, `Accept-Ranges: bytes`, a strong `ETag` (the digest of the output) and `Cache-Control: private, no-cache`: the console revalidates on every play and a `304` costs no byte. Everything is judged again **on every request**, a player's range requests included.

**Errors** — `403 guestbook.voiceSealed`, to **everybody**, the owner included, while the host keeps the voices secret until the end of the evening (the secret lifts by itself when the event is closed or archived, **on a disposable-camera evening when it is revealed** (spec 25 section 7: `reveal.enabled` and the reveal hour reached or `POST …/reveal`, with nothing written for the voices), or at `…/voice/open`); `403 client.suspended`; **one single `404 guestbook.notFound`** for an id nobody holds, another event's message, one the operator took down, a written message, a recording not `ready` and a row whose file is gone, so the status says nothing about which; `404 event.notFound` (not a member, or taken down by the operator); `401`; `400 request.invalid` (an id that is not a UUID); `416` for a range beyond the file. Every refusal is `no-store`.

### `POST /api/events/:slug/guestbook/voice/open`

"Ouvrir maintenant": the **owner** lifts the secret over the voice messages for good (it writes `opensAt = now`, the server's). **A moderator is `403 auth.forbidden`**: a delegated moderator (a DJ, a witness) must not spoil the surprise. **200** with no body, and the same **200** when it was already open (nothing is written, audited or announced the second time). One audit line `event.voiceOpened` (the event, the account, no content), the verified archive retired before the change, and one `guestbook.voice` signal. **Errors** — `401` (a guest's token, no session), `403 auth.forbidden`, `403 client.suspended`, `404 event.notFound`, `409 event.immutable` (the event was archived between the two reads).

### `POST /api/events/:slug/guestbook/voice/keep-pending`

"Garder les N messages en attente": any moderator publishes every voice message that is **ready and `pending`**, in one act (a refused one stays refused, a written message is not touched, a recording still processing is not decidable). **200** `{ "kept": 37 }`, `0` when there was nothing to keep, which writes no audit line, retires no archive and announces nothing. Otherwise one audit line `event.voicesKept` (the number, never which), the archive retired first, one `guestbook.voice` signal. **Errors** — `401`, `403 client.suspended`, `404 event.notFound`, `409 event.notModeratable` (an archived event).

### `GET /api/events/:slug/privacy-notice`

The privacy notice in force at this event, and whether **this device** has read it
(roadmap §5.1). The upload screen reads it when it opens and whenever it comes back into
view, because the copy the join left in the tab is a snapshot and the host may have changed
a setting since. `Cache-Control: no-store`.

**200**

```json
{
  "notice": {
    "revision": "publication=afterReview;audiences=wall+guestFeed+organisers+sharedGallery;retention=30;selfRemoval=900;selfErase=phone",
    "publication": "afterReview",
    "audiences": ["wall", "guestFeed", "organisers", "sharedGallery"],
    "retentionDays": 30,
    "selfRemovalSeconds": 900
  },
  "acknowledgement": "none"
}
```

**Values, never sentences.** Every field but `operator` is derived from the event's settings (and,
for `retentionDays`, its client's ceiling) by `src/domain/privacy/privacyNotice.ts` on every read, and the client words them in the
guest's language, so the notice cannot promise something the configuration contradicts:

| Field                 | Derived from                                                                | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `publication`         | `moderation`                                                                | `afterReview`: a person decides before the wall. `immediate`: published on arrival                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `audiences`           | nothing: the same on every event                                            | `wall` (the projected wall, once published — the room, and anyone its public link reaches), `guestFeed` (the other guests, on their phones, in the page of the published photos, with the first name and caption), `organisers` (host and moderators: everything, and the album) and `sharedGallery` (whoever the host may send the album's private link to, and whoever it is forwarded to: published only, in full resolution, until it expires or is withdrawn — §2) Spec 12 adds `soundEnabled` (boolean, off by default), `soundTone` (`chime`, `bell`, `drop` or `pop`) and `soundVolume` (integer 0..100; **400** `eventSettings.wallSoundVolumeInvalid` otherwise), all optional; `momentEnabled` (boolean, **on by default**: the ambiance's full-wall moment may play; off, none plays and the remote offers none), optional |
| `retentionDays`       | `retentionDays`, lowered to the client's `max_retention_days` — see below   | days after the gallery **closes**; `null` — nothing deletes the album on its own                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `selfRemovalSeconds`  | `allowGuestSelfDelete`, `guestSelfDeleteGraceSeconds`, `moderation`         | how long a guest may take a photo back; `null` when they cannot — including under `auto`, where nothing is ever off the wall to take back                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `operator`            | `OPERATOR_NAME` (not the event)                                             | who hosts the photograph, said as "Hébergé par <name>" (roadmap G2-17). **Absent** — the key is not there, and the revision is unchanged — on a box whose operator set none, which is every self-hosted box                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `guestbook`           | `allowGuestbook`                                                            | **Present (`true`) only when guests may leave guestbook messages** (spec 01): the notice then reads for a message too, and `revision` gains `guestbook=on;guestbookBook=print` (from 3.15: the notice also says the host may put a guest's words and first name in the photo book and have it printed, so every guest of an event with a guestbook reads it again). Absent otherwise, so a box without a guestbook asks nobody to read the notice again                                                                                                                                                                                                                                                                                                                                                                                |
| `reveal`              | `reveal.enabled`                                                            | **Present (`true`) only on a disposable-camera evening** (spec 23): the guests' photographs are not shown to the other guests and the room until the host reveals them, and the host and moderators see them as they arrive. Revision `reveal=on`. **Never the hour**: it is the reveal block's, so moving it, or revealing now, asks nobody to read the notice again                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `shotLimit`           | `maxPhotosPerGuest`, only with the mode on                                  | **Present only on that evening, with a cap**: how many poses a guest has. Revision `shots=<n>`. A plain cap on an ordinary event is not a clause (it would ask every such event's guests to read again)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `film`                | `reveal.film`, only with the mode on                                        | **Present (`true`) only on that evening with the film look**: it exists on screen only and the original is kept as it is. Revision `film=on`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `guestSave`           | `allowGuestSave`                                                            | **Present (`true`) only when the other guests may save a photograph from the feed onto their phone** (spec 24): the notice then says so, and says a saved copy cannot be taken back; `revision` gains `guestSave=on`. Absent otherwise, so an event that predates the switch (which reads it off) produces the revision it always produced and asks nobody to read the notice again                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `voice`               | `allowGuestbook` **and** `guestbookVoice.enabled`                           | **Present (`true`) only when guests may leave voice messages** (spec 25): the notice then says who hears them (the organiser and their team, never the room or the other guests), what the moderation does with them, how long they are kept, that the microphone only runs while recording, and how to take one back; `revision` gains `voice=on`. Absent otherwise, so an event without voice produces the revision it always produced and asks nobody to read the notice again. It does **not** read the box's capability (an audio encoder): that is a fact about the box, not a promise to a guest                                                                                                                                                                                                                                |
| `voiceSealed`         | `guestbookVoice.sealed`, read only with `voice`                             | **Present (`true`) only with `voice`, when the host keeps the voices secret until the end of the evening** (the notice says so, "unless the organiser decides otherwise"); `revision` gains `voiceSealed=on` after `voice=on`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `voiceRemovalSeconds` | `allowGuestSelfDelete`, `guestSelfDeleteGraceSeconds`, **not** `moderation` | **Present only with `voice`, when a guest may take a voice message back themselves**: the window in seconds. **Not `selfRemovalSeconds`**: a voice is never on a screen, so its author may take it back inside the window whatever its status, under `auto` too, where a photograph cannot. Absent: they cannot, and the notice says to ask the organiser. `revision` always gains `voiceRemoval=<seconds>` or `voiceRemoval=none` with `voice=on`                                                                                                                                                                                                                                                                                                                                                                                     |
| `channels`            | `allowTelegram`                                                             | **Present only when a Telegram group may send its photographs to the event** (spec 27): `["telegram"]`. The notice then says they pass through Telegram first and that only a first name and a fingerprint of the account are kept; `revision` gains `channels=telegram`. Absent otherwise, so an event with no channel produces the revision it always produced and asks nobody to read the notice again                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `revision`            | all of the above                                                            | opaque; two notices with the same revision say the same thing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

**The retention is the one the box applies.** For an event that belongs to a client, `retentionDays`
is the host's setting **clamped** by the client's `max_retention_days` (roadmap §10.5): an album
kept "for ever" under a thirty-day ceiling is told to the guest as thirty days, and so is one whose
host asked for ninety. The join, this read and the acknowledgement all use the same number, so the
revision a guest acknowledges is the one every read hands back. An event with no client is the notice
of its own settings, as before.

`audiences` is a list, and the shared gallery link of roadmap §4.1 was the first member
added to it. It is on every event rather than only on one with a live link: a notice is
read before an upload, a host makes the link after the event, and a guest is not asked
again once the event has closed — so the true statement at the moment of reading is that
the host _may_ share the album. A client must treat an audience it has no
sentence for as a notice it cannot show, not as a shorter one — this one shows no notice and
keeps the picker, as for a tab older than the feature, until a newer bundle loads.

**`selfErase=phone` is a constant clause** (roadmap §5.2): every notice now says the guest can delete everything they sent from their own phone, so every guest who acknowledged an earlier revision is asked once more.

**The voice clauses follow `guestSave=on` and come before the operator** (`…;guestbook=on;guestbookBook=print;guestSave=on;voice=on;voiceSealed=on;voiceRemoval=900;operator=<name>`), and are in the revision only when voice is on. `voiceSealed` appears only when the book is kept secret. Moving the host's secret or the removal window changes the revision (the notice reads differently), and an event without voice is byte for byte the revision it was.

**`guestSave=on` follows `guestbook=on;guestbookBook=print` and comes before the operator**, and is in the revision only when the switch is on. **The revision is derived from the configuration with no memory**, so the host turning the switch on _or off_ in the middle of the evening shows the notice once more to every guest who had read the other one, before their next photograph: a guest reads it twice if the host switches on, then off.

**The operator is the last clause of `revision`, and only when there is one**
(`…;selfRemoval=900;selfErase=phone;operator=<name>`). A box that sets no `OPERATOR_NAME` produces the revision
it always produced, character for character, so installing a version with this field asks no
guest to read the notice again; a box that starts naming an operator, changes the name or stops
does ask them, once, because the notice then reads differently. The name is at most 100
characters, which keeps the longest revision well under the 512 the acknowledgement route
accepts.

`acknowledgement` is `none` (never read one here), `current` (read exactly this one) or
`outdated` (read one the host has since changed). **`outdated` is shown again before the
next upload**, whatever changed: retention, moderation or the self-delete window. Settings
the notice does not mention — captions, reactions, clips, the per-guest cap, the theme, the
wall language — leave every acknowledgement valid.

Nothing here gates the upload routes: the notice is shown by the upload screen, which does
not offer the picker until it is read. The reasons are on `privacyNoticeRoutes.ts`.

**Errors** — `401 auth.required` / `401 guestToken.*`; `403 guest.revoked`;
`404 event.notFound` (which includes a token for another event).

### `POST /api/events/:slug/privacy-notice/acknowledgement`

"J'ai compris": records on the guest's own row that this device read the notice.

```json
{
  "revision": "publication=afterReview;audiences=wall+guestFeed+organisers+sharedGallery;retention=30;selfRemoval=900;selfErase=phone"
}
```

`revision` is the one the screen showed, echoed back as received. **200** with the same
body as the read above, now `current`. Idempotent: a second tap for the same revision keeps
the first instant.

**Errors** — `409 privacyNotice.outdated` when `revision` is no longer the notice in force
(the host changed a setting while the guest was reading): nothing is recorded, and the
client shows the new notice. `400 request.invalid` for a missing, empty or non-string
`revision`, or any other key. `401 auth.required` / `401 guestToken.*`;
`403 guest.revoked`; `404 event.notFound` (which includes a token for another event);
`429 rate.limited` with a
`Retry-After` (§1 "Rate limits", the guest-write bucket).

### `POST /api/events/:slug/clips`

A short video clip. `multipart/form-data`, **exactly one** file under the field `clip`,
optional `caption`, and optionally the part of a too-long recording to keep: `startMs` and `endMs` (digits,
milliseconds from the start of the file sent; **both or neither**, `400 request.invalid` otherwise). A range must be
at least one second and at most `MAX_CLIP_SECONDS`; the source itself may then be longer than the cap (at most
30 minutes declared, and at most `MAX_CLIP_BYTES`). The job carries the range and the worker applies it while it
re-encodes (never `-c copy`); a range that ends past the end of the source fails the job, `failureCode` `clip.trimOutOfRange`.
Sending the same bytes again returns the first job whatever the range.
Optional `missionId` (uuid, else `400 request.invalid`): the mission the guest had selected when they picked the clip, as for a photo (`POST …/photos`).
It is checked against **this** event; a mission that is unknown, deleted or another event's stores the clip **untagged** (a warning in the log, never a refusal). The job carries it and the worker files the finished photo under it (re-checked then, so a mission deleted meanwhile also yields an untagged clip). A tagged clip counts for the mission's progress once published, and appears in `GET …/photos/mine` with `missionPrompt` like a tagged photo. Guest token required.

A separate route with its own `multer`, its own byte limit and its own storage, and none
of that is incidental: the photo path's `MAX_UPLOAD_BYTES` feeds a per-request ceiling (what one
request may stage on disk) that the deployment's disk and memory limits were reasoned against, and a clip
streams to **disk** because the request that carries it is slow by nature. Photographs stage on disk too,
under the same directory.

**202 Accepted** — and the status code is the contract. Nothing has been created that a
moderator can see: **a clip that is still transcoding has no `photos` row at all**, which
is what makes a half-encoded clip on the projector unrepresentable rather than filtered
out. What comes back is the job to watch and the id of the row it will become.

```json
{
  "clipJobId": "…",
  "status": "queued",
  "photoId": "…",
  "failureCode": null
}
```

`photoId` is fixed when the clip is staged, so a client can start watching for that row
immediately; it names an existing photo only once `status` is `"done"`. A retried upload
of the same bytes answers `202` with the **same** `clipJobId` rather than queueing a
second transcode — the digest of the source is the job's idempotency key, which is what
makes a dropped upload on venue Wi-Fi safe to repeat.

| `status`   | Meaning                                                                                                                     |
| ---------- | --------------------------------------------------------------------------------------------------------------------------- |
| `reserved` | Admitted, and its bytes are still arriving. A window of milliseconds that only a second upload of the same file can observe |
| `queued`   | Waiting for the worker. This is what a fresh upload answers                                                                 |
| `running`  | Being transcoded now                                                                                                        |
| `done`     | `photoId` exists, `pending` like any other upload until a host decides                                                      |
| `failed`   | Given up on. `failureCode` says why, the client words it in French, **and sending the same file again starts a fresh job**  |

A `failed` job never blocks a re-upload. Its codes `event.quotaExceeded`, `event.photoLimitReached`
and `client.storageFull` are verdicts about the **album** rather than about the bytes,
and an album empties: the host deletes fifty photographs and the same clip now fits. The
old row stays, so the first `clipJobId` still resolves and still says why that attempt
ended; the new upload gets a new job. The same applies after a clip is deleted — the job
that produced it is retired with it.

**Errors** — `400 clip.trimInvalid` (a range that is not whole, ordered, positive numbers), `400 clip.tooShort` and
`400 clip.tooLong` for a range under one second or over the cap; `400 clip.unsupportedFormat` when the bytes are not a container this server
opens, decided from the **signature** before anything is written;
`400 clip.sourceByteSizeInvalid` for an empty file; `400 upload.noFiles` when the request
carries no `clip` part; `403 event.clipsNotAllowed` when the host turned video off for
this event **or** the event's client has no clips (`clips_allowed = 0`, roadmap §10.5) — checked
even when the event's own setting says yes, which is the case of a client moved to a plan without
video, and answered the same way so a guest is not told which of the two it was;
`403 event.captionsNotAllowed`; `409 event.notAcceptingUploads`;
`413 upload.tooLarge` past `MAX_CLIP_BYTES`; `413 event.quotaExceeded`;
`413 client.storageFull` when the client's events together have no room for the source
(`max_total_bytes`), decided in the same transaction as the event's own quota and before a byte
is written;
**`429 clip.queueFull` with `Retry-After`** when the box has more clips waiting than it
will accept — a condition that clears in about a minute, and deliberately not the
quota's `413`, which tells a guest the gallery is full and to go and find the organiser;
**`408 upload.timedOut`** when the body was not fully received within
`UPLOAD_BODY_TIMEOUT_SECONDS` (§1), or stopped arriving (under 16 KiB over a minute);
**`429 upload.busy` with `Retry-After`** when the box's upload concurrency cap, or the event's share
of it, or this guest's (at most 3 places and never all of the event's), is spent (the clips' own bucket, not shared with photos, §1; a slot is held until a clip has
fully arrived, which on venue Wi-Fi can be minutes) — a different condition from the queue (`clip.queueFull`); **`413 storage.boxFull`** when the box is
nearly out of disk space, decided before anything is written to it (G3-06 / P4-10);
`500 clip.stageFailed`; and `500 clip.transcoderUnavailable` when this deployment has no
video encoder at all — decided on the request, so a box with no ffmpeg refuses here
rather than accepting the upload and failing the job minutes later.

The quota and the queue depth are decided **once**, inside the transaction that reserves
the queue row — before any byte of the upload is written. Two requests in flight cannot
both be admitted, and the loser has spent nothing.

A refused clip leaves **nothing** on the disk: the row is written first, so the refusal
happens before a byte is spent. That ordering is also what makes the quota mean what it
says — the quota is computed from rows, so an upload whose bytes landed before its row
was charged to nobody.

### `GET /api/events/:slug/clips/:clipJobId`

"Where is my clip?" — the one question a guest has during the window between the upload
and the transcode, when `GET /photos/mine` has nothing to show them. Guest token
required, and the token must be for **this event** — authorship is deliberately not the
check. The dedupe is event-scoped, so two guests sending the same video from the group
chat share one job and the second is handed the first's id in the `202`; an authorship
check answered their next poll with `404` about an upload just accepted. A clip job id
is an unguessable v4 uuid given only to the client that staged those bytes, and this view
carries no author, no caption and no bytes.

Answers the same body as the upload above. `Cache-Control: no-store`: this is the one
view whose purpose is to change.

**Errors** — `404 clipJob.notFound` for a job that does not exist and for one in another
event. Never `403`: a 403 would confirm that the id names a real clip, and these ids are
handed out to phones.

The `failureCode` on a `failed` job is one of `clip.unsupportedFormat`, `clip.corrupt`,
`clip.noVideoStream`, `clip.durationUnknown`, `clip.tooShort`, `clip.tooLong`,
`clip.pixelBudgetExceeded`, `clip.probeUnreadable`, `clip.transcodeFailed`,
`clip.transcodeTimedOut`, `clip.transcodeCancelled`, `clip.storageFailed`,
`clip.sourceMissing`, `clip.transcoderUnavailable`, `clip.abandoned`,
`event.quotaExceeded`, `event.photoLimitReached`, `client.storageFull` (the transcoded output no longer
fits the client's total) or `client.clipsNotAllowed` (the client's plan stopped including video while
the clip was queued; given up on without encoding it). Each has French copy, because a clip
that silently stays "en cours" for the rest of the evening is the failure this endpoint
exists to prevent.

### `DELETE /api/events/:slug/photos/:photoId`

A guest taking back a photo they regret. Permitted only for their own photo, only while
`pending` or `rejected`, only inside `guestSelfDeleteGraceSeconds`, and only when the
event allows self-deletion. Pulling a photo off the wall mid-slideshow is the host's
call.

**204**. **Errors** — `403 photo.deleteForbidden`,
`403 event.guestSelfDeleteDisabled`, `404 photo.notFound`, `429 rate.limited` with a
`Retry-After` (the guest-write bucket of §1; a moderator's request is dispatched to §6 first and is not
counted in it).

This path is **shared with the moderator endpoint of the same name** in §6. The request
is dispatched on **membership first, then the credential presented**: a session that holds a
moderator-level role in this event is answered as a moderator whatever `es_guest` cookie it
also carries (a host who scanned their own QR code in the browser they moderate from is a
guest of the event for 36 hours, and is still a host), the cookie of another event included.
Otherwise, with an `es_guest` cookie the guest rules above apply, and without one it is
handled as the moderator endpoint — so a caller with neither credential gets
`401 auth.required` from the role check, and a signed-in account with no role here that holds a
guest cookie is a guest.

### `PATCH /api/events/:slug/photos/:photoId/caption`

```json
{ "caption": "Les confettis" }
```

`caption` is **required and nullable**, not optional: `null` clears the caption, and an
empty body `{}` is a `400 request.invalid`. "Leave it as it was" is not an intent this
endpoint has — a PATCH with nothing to apply is a client bug worth hearing about.

Author-only, while pending, inside the grace window. **204**.

**Errors** — `403 photo.captionEditForbidden`, `403 event.captionsNotAllowed`,
`404 photo.notFound`, `400 caption.tooLong` (the limit is 140 characters; `details.max`
carries it), `429 rate.limited` with a `Retry-After` (the guest-write bucket of §1).

### `POST /api/events/:slug/photos/:photoId/reactions`

```json
{ "kind": "love" }
```

`kind` ∈ `love | laugh | wow | cheers | clap` — a closed set, because arbitrary emoji
projected in front of a family is not acceptable. One of each kind per guest per photo.
Only on a **published** photo: you react to what is on the wall. **Before the reveal of a disposable-camera evening
(spec 23) nothing is on any screen, so a reaction is `404 photo.notFound`** (which says nothing of the photograph's status).

Not on one's **own** photograph: the photo of the night is the one the room liked most, and
a guest voting for their own is not the room. ("Own" is the guest the token names: a guest
who cleared their cookies is a new guest, and nothing here can tell.) A photograph the host took has no guest author
and can be reacted to by anyone. Withdrawing is not refused for the same reason, so a
reaction given before the rule keeps its way out.

**204**. **Errors** — `409 reaction.alreadyExists`, `409 reaction.notPublished`,
`403 event.reactionsDisabled`, `403 reaction.ownPhoto`, `429 reaction.rateLimited`.

### `DELETE /api/events/:slug/photos/:photoId/reactions/:kind`

Withdraw one's own reaction. **204**. **Errors** — `404 reaction.notFound`, which is also
the answer for another guest's reaction: the row is addressed by
`(event, photo, guest, kind)`, so it is not forbidden, it is simply not there;
`429 rate.limited` with a `Retry-After` (the guest-write bucket of §1, not the reaction one).

### `GET /api/events/:slug/photos/:photoId/reactions`

```json
{
  "counts": { "love": 12, "laugh": 3, "wow": 0, "cheers": 5, "clap": 1 },
  "mine": ["love"]
}
```

Every kind is always present and zeroed, so the client never handles a missing key.
`Cache-Control: no-store`: a count is stale the instant it is read. The wall pulses on the
next SSE signal (`reaction.added`) without reading anything; the phone reads the row when
its list opens and again only when a refusal says its screen was out of date (below).

Note the consequence of this living in §3 rather than §2: it needs a guest token, so the
**projector cannot read reaction counts**. The wall response carries `reactionsEnabled`
and nothing else about reactions. A guest reads the counts of their own photograph, and
otherwise of one the wall shows now: `404 photo.notFound`, as for an unknown id, for a photo
outside this event, one not published, any before the reveal of a disposable-camera evening
(spec 23), and any once the event no longer serves its wall.

**Who calls these three.** The guest's phone, from "Les photos de la soirée"
(`/e/:slug/photos`, `web/src/features/guest-feed/`): the photographs `GET /api/events/:slug/wall`
returns (§2) — public, published only, newest first, at most the wall's window of the newest
200, twelve shown at a time — with the five
reaction buttons under every one that is **not the guest's own**. Whether the buttons are drawn
is the `reactionsEnabled` the wall says _now_, not what the join said; which photographs are
the guest's own comes from `GET …/photos/mine` (§3), and only decides what is drawn, because
this route refuses it anyway (`403 reaction.ownPhoto`). Per photograph the phone reads the
row once with the `GET` — `mine` says which buttons to show pressed, `counts` the number shown
beside each face (the phone's own taps are laid over it until a re-read) — and then:

- **sends or withdraws before the server has answered**, so the button moves under the
  thumb; a refusal (`403 event.reactionsDisabled`, `403 reaction.ownPhoto`,
  `409 reaction.notPublished`, `429 reaction.rateLimited` — the limiter and the per-guest
  budget answer with the same code) or a dropped connection takes that one tap back and says
  why, in the guest's language, from the code alone;
- **reads the row again after `409 reaction.alreadyExists`, `404 reaction.notFound` and a
  dropped connection**, because each leaves the phone not knowing what the server holds — a
  reply lost on venue Wi-Fi leaves the server with a reaction the phone thinks it never
  sent. The buttons rest until the read has answered, and the read starts only once no
  other tap is still in the air, so its answer cannot be older than a tap it would undo;
- **never sends before the `GET` has answered**, so a tap cannot be refused for a reaction
  the guest was never shown.

The list is a snapshot, read when the page opens and again on "Actualiser": a photograph
approved or taken down afterwards is noticed at the next read, or at the next refusal
(`409 reaction.notPublished`, said in words). A row whose first read answers
`404 photo.notFound` says the photo is no longer there and offers no retry. A withdrawal is accepted whatever the host's
switch says, because the setting governs sending, not undoing.

**This is a new place for a published photograph to appear**, on the phone of every guest of
the event. It is the same public read the projector makes, so nothing new leaves the box, and
the notice's `wall` audience already reads "anyone who watches the evening's screen, in the room
or through its link, once the photo is shown" (§3). It does not say "on every guest's phone" in
so many words; whether it should is a decision about the notice's revision, which every guest
would then be asked to read again.

---

### `GET /api/events/:slug/photos/:photoId/save`

A guest keeping a photograph from the feed (spec 24), one at a time. The `es_guest` cookie is the whole
credential: **no signed address, no token in the URL**, so the address is of no use to anyone who pastes
it elsewhere, and revoking a guest ends it on the next request. It sits in this section, and is mounted
before the media routes of §4, so that `save` is never read as a `:variant`.

It serves the **`display` rendition** (2560 px at most, EXIF, GPS and device serial already stripped on
ingest) of a photograph, **never the `original`**, which only a moderator and the shared gallery
(§2) read. A clip has no rendition to save in this version.

**200** (or **206** to a `Range`, which a phone's download manager sends to resume; **416** outside the file)

```
Content-Type: image/jpeg
Content-Length: <size of the display file>
Content-Disposition: attachment; filename="<slug>-<short digest>.jpg"
Cache-Control: private, no-store
ETag: "<digest>-display"
X-Content-Type-Options: nosniff
```

The file name is the server's: the event's slug and the first characters of the digest, never a first
name, a caption or a date.

**The photograph must be one the public wall shows right now**: `published`, not taken down by the
operator, in this event, and, on a disposable-camera evening (spec 23), **revealed**: before the reveal nothing is
saveable (`404 photo.notFound`, the same answer as an unknown identifier), and an author does not get their own
photograph through this route either (the media route lets them see it, this one never does). A photograph awaiting moderation, hidden or refused is not saveable, **its
author included**. **Nothing is kept**: no table, no file, no cache, no real-time signal.

**Errors**

| Status | Code                                    | When                                                                                                                                                                                                                |
| ------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400    | `request.invalid`                       | an identifier that is not one (checked first, whatever the event's state)                                                                                                                                           |
| 401    | `auth.required`, `guestToken.malformed` | no cookie, or a token that does not verify (one older than 36 hours included)                                                                                                                                       |
| 403    | `guest.revoked`                         | the host removed this guest: the host's lever against someone who abuses the feature                                                                                                                                |
| 403    | `save.disabled`                         | the host switched `allowGuestSave` off. **The one refusal that says what it is**: a feed whose stream is down when the host switches it off (a live one has already dropped its buttons) learns it from this answer |
| 404    | `event.notFound`                        | another event's token, an unknown, draft or archived event, one the operator took down, a suspended client                                                                                                          |
| 404    | `photo.notFound`                        | unknown; another event's; not `published`; **held back by the reveal gate**; a clip; taken down by the operator. **All the same answer**: the route is no oracle for which identifiers exist                        |
| 404    | `photo.mediaMissing`                    | the row points at a file that is gone (a corruption the operator should see in the log)                                                                                                                             |
| 429    | `rate.limited`                          | a bound of §1 ☆, with `Retry-After`                                                                                                                                                                                 |
| 503    | `service.notReady`                      | the box is serving its ceiling of saves, with `Retry-After: 30`                                                                                                                                                     |

**The switch is not an access control.** `display` is already served to the public by §4, so
`allowGuestSave` governs what the product offers and promises to guests (a button, a sentence in the
notice, this route), not what a determined script can fetch from a public address. A closed event is
served as long as the guest's token lives (36 hours); the day after, the shared gallery's link is the
way to the album.

---

### `PATCH /api/events/:slug/guests/:guestId`

A guest changing the name their photos are signed with. **Their own, and nobody else's**:
`:guestId` must be the guest the `es_guest` token names. The name is projected in front of a room,
so being able to edit another guest's would be a way to put words under somebody else's photo.

```json
{ "displayName": "Léa D." }
```

`displayName` is **required and nullable**, as the caption is: `null` or a blank string takes the
name off the wall, and `{}` is a `400 request.invalid`, because "leave it as it was" is not an
intent this endpoint has. A name follows the join's rules: one line, invisible characters
removed, at most 40 characters once folded. The boundary's own bound is 120, so a name of 41 to
120 characters is `400 displayName.tooLong` (with `details.max`) and one longer is
`400 request.invalid`.

**200**

```json
{ "guestId": "…", "displayName": "Léa D." }
```

`displayName` is the name **as stored**, trimmed and folded: what the wall will print, `null` for
no name. `Cache-Control: no-store`. A rename announces nothing, so a wall or a console that is
already open shows the new name when it next reloads what it shows, not at once. **Only while the event is `live`**, the rule an upload is held to: once the host
closes the event the name printed under approved photographs is fixed, where an unmoderated guest could
otherwise change it for the room after the host had finished moderating.

**Errors** — `403 auth.forbidden` when `:guestId` is not the guest the token names, **and equally
for an id that names nobody**: the comparison is made before any row is read, so the route cannot
be used to learn which guest ids exist. `403 guest.revoked`,
`401 auth.required` / `401 guestToken.*` (a host's or moderator's session is not a guest token, and
there is no host route that renames a guest), `404 event.notFound`, **`409 event.notAcceptingUploads`**
once the event is closed or archived (the answer an upload gets), `400 request.invalid`,
`400 displayName.tooLong`, `429 rate.limited` with a `Retry-After` (the guest-write bucket of §1).

### `DELETE /api/events/:slug/guests/me`

"Delete everything I sent" (roadmap §5.2): a guest erasing their own contribution to this event, from their own
phone. **The path names no guest**: it is always the one the `es_guest` token proves, so there is no id to tamper
with and no other guest this could reach. Nothing is read from the body.

What goes, in one operation: every photograph and clip the guest sent (the files in every rendition, the
thumbnails and the rows, with the caption and the moderation decision that live on the row), every clip of theirs
still waiting to be transcoded together with its staged source, every reaction they left on any photograph, every guestbook message they wrote (**a voice message's bytes first, its output and the
source a transcode still holds, then its row**: a delete that fails leaves the rows, so pressing the button again finishes), and the
guest row itself, which is where their display name and device identity live. It is **independent of the
moderation state** (a photograph on the wall goes too), of `allowGuestSelfDelete` and of the grace window
(`DELETE …/photos/:photoId` above keeps both rules; this does not), and of the event's lifecycle: it works on a
`closed` or `archived` event, because erasing is not uploading. It is not audited: the audit log is about accounts and
clients and is content-free, and a guest has no account to attribute it to.

**200**

```json
{ "photos": 3, "clips": 1, "messages": 2 }
```

**A revoked guest may call this route** and no other: the host's decision about them (`guest.revoked` everywhere else) does not take the right to erase away. The signature, the event in the path, the guest row and the client's suspension are checked as for anyone, so a forged or other-event token is still `401` / `404`.

The counts of what was removed, `clips` including those that were still in the queue and `messages` the guestbook messages the guest wrote (spec 01). `Cache-Control: no-store`. The
response **clears the `es_guest` cookie**: the guest row is gone, so the token would only be answered
`401 guestToken.malformed` from now on, which the phone already treats as "forget this session". Every open screen is
told at once: each photograph announces `photo.deleted` and the operation ends with one `guest.erased` signal (the
wall re-reads on any signal but a reaction, the moderation queue on each `photo.*`), so a slide leaves the projector
and the host's queue without a reload; the guest list and the guest feed show it on their next read.

**What it reaches**: the event's photo book, a file the server keeps (it goes stale and is deleted before the bytes of the photographs).

**What it cannot reach**, (the phone's confirmation names the first and the screenshots): a copy the host already exported (the album archive is
streamed, never kept; a downloaded book PDF is the same), a download from the shared gallery link, a screenshot, and the hourly backup, which holds a deleted
photograph for the retention the privacy notice states. A queued clip whose bytes another guest also sent shares one job (the dedupe is per event), so erasing the first sender removes it for both. A photograph that was a **duplicate** of an earlier one in the
same event (the same bytes sent twice) is one row owned by its first sender, so the second sender's erasure does not
remove it and the first one's does.

**A photograph or a guestbook message the operator took down is never touched**: it is neither deleted nor counted, its bytes stay, and because its row hangs from the guest row by a cascading foreign key the guest row is kept, **without its display name**, rather than deleted. Messages announce one `guestbook.changed` signal when any were removed.

**Retryable.** Photographs go one at a time (bytes, then row), then the queued clips, the reactions and the guest row. A
process that dies half way leaves the guest row, so the token still verifies and pressing the button again finishes. A
clip transcoding at that very moment finishes against a row that is gone, and the final sweep removes whatever it inserted (a row landing in the instant after that read leaves orphan files for the media sweep).

**Errors** — `401 auth.required` / `401 guestToken.*` (a lost token is the reason to ask the organiser, who can delete
any photograph: there is deliberately no identity check here), `404 event.notFound` (a token for another event, or an event the operator took down, as everywhere in
this section), **`500 photo.deleteFailed` on an event whose purge the operator holds** (the generic failure a photograph deletion gets there, so the host is not told why; nothing is touched), `429 rate.limited` with a `Retry-After` (the guest-write bucket of §1).

## 4. Media

### `GET /api/events/:slug/photos/:photoId/:variant`

`variant` ∈ `thumb | display | original` for a photograph, `video | poster` for a clip. **`save` is not a variant**: `GET …/photos/:photoId/save` is the guest's own route (§3), mounted before this one.

Asking a row for a rendition its **kind** does not have is `404 photo.notFound` — the
miss is on the row, not on the disk, because `photo.mediaMissing` is the code that means
"a row points at bytes that are gone" and that is a corruption worth an operator's
attention.

**Before the reveal of a disposable-camera evening (spec 23)** a photograph of someone else is `404 photo.notFound`, as an
unknown id is, for the public and for the other guests: the gate is on the bytes and the metadata, not on the identifiers
(which the public signals may carry). The photograph's own author and the event's moderators keep reading it.

There is deliberately no spelling that reaches a clip's **staged upload**. Those bytes
still carry whatever the phone wrote into the container, including location; they are
stored inside the media store so the event's purge reaches them, and they are outside the
set of servable renditions entirely — the media use case's own parameter type excludes
them, so no route can parse a value that would return one.

Served by a controller, never `express.static`, so authorization and event scoping
apply to every byte. 1.0 served media from a path built out of the session's `partyId`
and the client's filename.

| Caller           | May read                                                     |
| ---------------- | ------------------------------------------------------------ |
| Public           | `thumb`, `display`, `poster`, `video` of a **published** row |
| Guest            | the above, plus any rendition of **their own** row           |
| Moderator, owner | any rendition of any row in that event                       |

`original` is the one rendition a non-moderator never receives, whatever the status.

**The event must serve its wall, whoever is asking.** This route resolves the event
through the same public gate the wall uses, so a `draft` or `archived` event serves no
media **to anyone — a moderator and the owner included**, and answers
`404 event.notFound`. That is deliberate rather than an oversight of the role check: the
album export below is the archived event's read path, and it is the one a host is sent
to after the party. A moderator who cannot see thumbnails on a draft event is looking at
an event that has no photos yet.

Response headers: `Cache-Control: private, max-age=31536000, immutable`, a strong
`ETag` (the content hash **and** the variant, since `thumb` and `display` share a hash
while being different bytes), `X-Content-Type-Options: nosniff` and
`Content-Disposition: inline` — never `attachment`, because every surface renders these
in an `<img>`. Year-long caching is safe because the name is the content hash: different
bytes are a different URL. `If-None-Match` is honoured and answers **304** with the
validator still set, so a projector does not re-download a slide it showed an hour ago.

#### Range requests

`Accept-Ranges: bytes` is on **every** response from this route, and a `Range` header is
honoured with a **206** carrying `Content-Range` and the length of the part.

This is not an optimisation. A `<video>` element issues a range request before it will
let anyone scrub, and Safari will not begin playback **at all** against a handler that
answers `200` with the whole body — so a clip that is served without this simply does not
play. The failure is invisible to CSP and to every test that does not actually send the
header.

| Request                           | Answer                                                                |
| --------------------------------- | --------------------------------------------------------------------- |
| no `Range`                        | `200`, whole body, `Content-Length` of the object                     |
| `bytes=0-`, `bytes=200-499`, `-4` | `206`, `Content-Range: bytes <first>-<last>/<size>`                   |
| a last byte past the end          | `206`, clamped to the end of the object, as RFC 9110 requires         |
| a first byte past the end         | `416 photo.rangeNotSatisfiable` with `Content-Range: bytes */<size>`  |
| a multi-range request             | `200`, the whole object — permitted, and what every player copes with |

The `416` carries the real size, which is what lets a player correct itself instead of
retrying the same impossible range for the rest of the evening. It is written at the
route rather than through the error-kind table: `416` is a property of one representation
and of the header that asked for it, not a class of business failure, and the taxonomy in
§1 is worth keeping small enough to hold in your head.

**Errors** — `404 photo.notFound`, including for a photo in another event, for a
rendition the caller may not read, and for a rendition this row's kind does not have.
`404 photo.mediaMissing` when the row exists but its bytes do not — distinguishable in
the logs from a scoping miss, and identical on the wire.

### `GET /api/events/:slug/album.zip`

Streams the album. Moderator or above. Includes only statuses the domain's `isInAlbum`
accepts — `published` and `hidden`, **never** `rejected`. 1.0's ZIP shipped every row
regardless of status, so a host who carefully rejected a photo handed it out anyway.

Each photograph is archived as its stored original (`.jpg`) and each clip as its transcode
(`.mp4`, the transcode: a clip's upload is never kept), the same file the shared gallery's own archive carries; a row whose
file is gone is skipped with a warning rather than aborting the download.

**`<slug>/MANIFEST.sha256` closes the archive** (spec 22): one line per file, `<sha-256 in 64 hex>  <name>` (two
spaces, names relative to the folder: what `sha256sum -c MANIFEST.sha256` reads), the guestbook included, and a last
comment line `# missing: N` counting the rows whose file was not on the server's disk and which the archive therefore
does not carry (`0` when none), a lost recording included. The digest is of the bytes that went by, computed as they were streamed. A clip's
file (and a **recording's**) that is not what its stored digest says aborts the stream (`export.corrupt` in the log, the socket destroyed, no
manifest written) instead of being handed over; a photograph's **original** cannot be held against its stored
digest, which is taken over its _display_ rendition, so it is listed in the manifest and not verified by the server.

**Voice messages** (spec 25) come after the photographs and before `guestbook.txt`: one `voice/NNNN-<digest>.m4a` per recording that
is `ready` and in the album (`isInAlbum`: published and hidden, never pending, refused, still being processed, failed or taken down
by the operator), named by a counter, the first twelve characters of the digest and the validated slug, never by anything a guest
sent, and listed in the manifest like the rest. A recording whose file is gone is skipped and counted in `# missing: N`.
**While the secret holds** (`guestbookVoice.sealed`, not yet opened, event still live) **no recording is in the archive**, or unzipping it
would lift what the console keeps: `guestbook.txt` ends with `N messages vocaux scellés, non inclus` and says nothing else about
them. `guestbook.txt` carries a block per message, written ones and recordings together, oldest first; a recording is
`[message vocal, 0:23, voice/0007-<digest>.m4a]` followed by the guest's caption if there is one. The ZIP is the same loop as
the verified archive's, so the two cannot disagree.

**Who may**: the same refusals as before (`401`, `404 event.notFound` for a non-member and for an event the
operator took down), with one change in the suspension rule. A suspended client's members get
`403 client.suspended` **except while the client is being offboarded** (`clients.purge_after` is set): offboarding
suspends the client _and_ promises `graceDays` to export, and the export used to be refused for the whole window. A
suspension without an offboarding keeps the `403`; an event the operator took down is `404` whatever else is true.

`Content-Disposition: attachment; filename="<slug>-album.zip"`, from the resolved event's
canonical slug and never from the path, so the download cannot be called something the
wall and the printed card do not. `Cache-Control: no-store` and no `Content-Length`: the
size is unknown until the archive is written, and a four-thousand-photo wedding is
several gigabytes. Streamed, never buffered.

**Concurrency.** At most **2** exports open at once per account and **4** on the box, counting `album.zip` and
`best-of.zip` together: past the account's two, `429 rate.limited` with `Retry-After: 30`; with the box's four
open, `503 service.notReady` with `Retry-After: 30`. A slot is given back when the response ends, however it ends.
A client that takes nothing for 5 minutes has its connection closed, so the file arrives incomplete (the same holds
for the replies spreadsheet).

**`HEAD /api/events/:slug/album.zip`** (and `best-of.zip`) is the question the console's link asks before it
starts the download, so that a refusal reaches the host as a sentence and not as a saved JSON file. Same role
check as the `GET` (`401` / `404`). Then `204` with no body and `Cache-Control: no-store` when the `GET` would
start, or exactly the refusal the `GET` would give (`429 rate.limited` / `503 service.notReady`, each with its
`Retry-After`). It **takes no slot** and **runs no use case**: what only the use case can refuse (an event the
operator took down, `409 highlight.empty`) is still the `GET`'s to say. It is check-then-act: a slot can be taken
between the `204` and the `GET`, which is then refused as before.

Unlike the media route above, this one is behind `requireCapability('moderate')` and so
**does** serve an archived event: `401 auth.required` with no session,
`404 event.notFound` for a caller with no membership, `403 auth.forbidden` never
(both roles may export). A failure part-way through the stream destroys the socket
rather than appending JSON — a truncated ZIP that looked complete is how a host deletes
an album they do not actually hold. The photographs are written one at a time, and a host
who closes the tab part-way leaves nothing open on the server.

### Best-of: the host's favourites (spec 08)

A favourite is a **published** photograph the host starred (`photos.highlighted_at`). Moderator or
above on every route below: `401 auth.required` with no session, `404 event.notFound` for a caller
with no membership (and for an event the operator took down), `403 client.suspended` for a suspended
client.

- `PUT` / `DELETE /api/events/:slug/photos/:photoId/highlight`: `204`, idempotent.
  `404 photo.notFound` (a photo of another event included), `409 highlight.notPublished` when the
  photo is not `published`, `409 event.notModeratable` on an archived event (starring is a
  moderation decision). A photo that leaves `published` loses its star.
- `POST /api/events/:slug/highlights/preselect` with `{ "limit": 1..120 }`: stars the most
  reacted-to published photos, never removes a star, answers `{ "added": n }`.
- `GET /api/events/:slug/highlights`: `{ "count": n, "photos": [{ "id", "thumbUrl", "caption" }],
"reel": ReelDto | null }`, the same predicate as the ZIP. `photos` is the first 24 favourites in the
  ZIP's order (oldest first); `count` counts them all. No author and no file name travels. Readable on
  an archived event.
- `POST /api/events/:slug/highlights/reel`: no body; asks for the montage of the favourites as they
  are now. `202` with `ReelDto`. `409 reel.alreadyRunning`, `409 reel.notEnoughPhotos` (details
  `count`, `min`), `409 reel.tooManyPhotos` (`count`, `max`), `403 reel.notAllowed`, `429
reel.queueFull`, `500 reel.transcoderUnavailable`.
- `GET /api/events/:slug/highlights/reel.mp4`: the finished montage, `Range` supported,
  `Cache-Control: no-store`. Every request re-checks the photographs first: a montage that lost one
  is retired and answers `404 reel.notReady`.

`ReelDto` is `{ status: queued|running|done|failed|stale, photoCount, durationMs?, byteSize?,
failureCode?, updatedAt }`; no photograph id travels.

- `GET /api/events/:slug/best-of.zip`: streamed like `album.zip` (same headers, filename
  `<slug>-best-of.zip`), oldest photo first, one folder `<slug>-best-of/`. `409 highlight.empty`
  before any header when there is no favourite. Counted with `album.zip` in one concurrency allowance (2 per
  account, 4 on the box: `429 rate.limited` / `503 service.notReady`, both with `Retry-After`).
  `HEAD` on it is the preflight described under `album.zip` (`204` or the same `429` / `503`, no slot taken).

The moderation rows (`GET /moderation`, `GET /photos`) carry `highlighted: boolean`; no guest, wall
or gallery payload does.

### The photo book (spec 04, spec 26)

A PDF of the published album, made in the background (one at a time, behind video transcodes) and
kept for `BOOK_TTL_DAYS`. Every route is a moderator of the event, like `album.zip`; none is
reachable by a guest or the public, and nothing in them names a path.

| Method   | Path                                   | Answers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST`   | `/api/events/:slug/book`               | `202` + the book (`queued`) with its counts. Body, strict, **3.15**: `title` (1 to 80 once cleaned), `subtitle` (0 to 80), `style` (`classique`/`magazine`/`souvenir`/`noir`, Album noir, `planche`, Planche-contact, `gazette`, La Gazette, `collection`, Collection, `riso`, Riso, spec 46), `selection` (`{"kind":"all"}`, or `{"kind":"best","target":120}` with a `target` of `60`, `120` or `200`), `showAuthors`, `showCaptions`, `includeGuestbook`, `printVersion` (made without it when `BOOK_PRINT_ENABLED=false`), optional `language` (the event's wall language by default), the **design choices of spec 46**, each optional and absent meaning its default: `cover` (`auto`/`plain`/`photoFull`/`cloth`/`masthead`/`typeBig`/`cahier`/`roll`), `opener` (`auto`/`hour`/`contact`/`bandeau`/`glassine`/`tab`/`flat`), `endpapers` (`none`/`colour`/`mosaic`/`pattern`), `guestbook` (`auto`/`postcards`/`letters`/`columns`/`cards`/`pencil`/`back`), and the booleans `timeline` (spec 49: the evening's curve, from the arrival times of every published photograph; none for an album spread over more than twenty days), `hourFooter` (spec 49: the hour of the first photograph to arrive in the foot of a page of photographs), `emptyCases`, `missions` (spec 49: one opening and one contact sheet per mission answered at least three times, six at most; the stale reason `missionChanged` retires a book when a prompt is reworded or a mission deleted) and `autoRetouch` (spec 48: `false` turns off the automatic retouch of the photographs, a gentle lift of the really dark ones in both PDFs and a light output sharpening in the printer version; Riso, which retones every photograph itself, is never retouched; **absent means on**, for a book requested before it too). They are stored and echoed in `options`; `cover` and `opener` replace the style's own on any style. `timeZone` (an IANA name, at most 64 characters; `Europe/Paris` when absent or unreadable) counts for an event without a date: one with a date is written in its own zone (spec 54). **The 3.14 body** (`layout` `one`/`four`, `showAuthors`, `showCaptions`) is still accepted and read as `classique`, every photograph, no guest book; a body mixing the two is `400 request.invalid`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET`    | `/api/events/:slug/book`               | `200` `{ "status": "none", "albumCounts", "offer" }` or the book: `status` (`queued`, `running`, `done`, `failed`, `stale`), `options` (the v2 options; the 3.14 `layout` is gone from the answer), `requestedAt`, `doneAt`, `photoCount`, `skippedCount`, `pageCount` (the inside pages, as the folios count them: the covers are apart, here and in the preview), `byteSize`, `selectedCount`, `version` (books finished for the event so far, `0` before the first), `fromDraftRevision` (the draft revision a validated book was made from, `null` for an automatic book), `publishedSince` (photographs sent or approved after a finished book was made, `0` for any other state), `messagesSince` (the same for the written messages a book with a guest book would print), `files` (a finished book: `screen.byteSize`, and `printInterior` / `printCover` with their `byteSize` when a printer version was made), `printSkipped` (`tooManyPages`, `tooLarge` or `null`: why a printer version asked for was not made), `expiresAt`, `failureCode`, `staleReason`, `albumCounts` `{ photos, messages }` (the published photographs, clips left out, and the published written messages **now**) and `offer` `{ maxPhotos, maxMessages, printVersion }` (`BOOK_MAX_PHOTOS`, above which "every photograph" is refused, `BOOK_MAX_MESSAGES`, the most guest-book messages one book prints, and whether the box offers the printer version), for the form, `requestsLeftToday` (books the host may still ask for in the rolling day: a request a guest's removal or a failure voided is not counted, spec 47) and `draft` (`{ revision, updatedAt }` of the host's draft, `null` when there is none). `Cache-Control: no-store`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `GET`    | `/api/events/:slug/book/preview`       | `200` the plan a book of these options would have, for the host's live preview (spec 26): `style`, `colours`, `cover` (with `front`, the boxes of a title, rule and date drawn as one block, `roll`, the photographs of a film-strip cover, and `back`, the layout of a back cover; each `null` or empty where the style has none), `pages` (each: `template`, `span`, `chapter`, `lead` (La Gazette's section opening, its photograph's shape and words; `null` elsewhere), `messagePhoto` (the photograph beside a guest book message, when there is one), `photos` with `thumbUrl` / `displayUrl` and the caption, first name and mission printed with them, `messages`, `firstMessages`, and for a guest book drawn as an object (spec 49: `guestbook` other than `auto`, `look.guestbook` names it) `guestbookPlaces`, the frame, message and author boxes of each message in percent of the page), `guestbookPlain` (plain look: the layout of `messages` and `quote` pages, boxes in percents, sizes in points), `pageCount` (the inside pages, the covers apart), `photoCount`, `albumPhotos`, `chapters` (each with its `hour`, two digits in the book's zone, and in La Gazette a `gridSubtitle`: its hours and count without the place), `contents`, `stats`, `texts` (with `cahier` and `hourSuffix`), `thanks` (spec 53: `heading`, `headingBox`, the `names` sorted in the book's language with no count, and the `lines` they are set on with their `size` and `align`), `closing` (spec 53: the last page with the last photograph of the evening, its `focal` and `autoFocal` crop points, its box, foot and text rows; `null` without one big enough), `closingNotes`, and, **since spec 49**, `curve` (the evening's curve as the style draws it: `bars`, `ticks`, its words, `shapes` in percent of the page and the `palette`; `null` without the `timeline` option), `hourFooter`, on each page `hourFoot` (the hour) and `folio` (spec 53: the folio), or `null`, on each slot of a page of several photographs of `classique` and `magazine` an `under` (spec 53: `photo`, `caption` and `credit` boxes in percent of the page, with their text and size in points), on the photographs of a `souvenir` page with a name `nameAdvances` (the width of each letter at 1 pt, to lay the name in the print's margin), `namesOnly` (`true` on a page that writes first names only under its photographs: no caption, mission or hearts; absent otherwise), `hero` (spec 53, on a `bleedPage` or `bleedSpread` page of Classique and Album noir: `contain` for a photograph shown whole, and the `caption` and `author` boxes in percent of the template's width; `credited` when the facing opening writes the first name instead; `look.heroPages` says the style has them), `opening` (spec 53, on a `chapter` page of Classique and Album noir: the `layout` boxes in percent of the page, `meta`, the hours, place and count a line each, and `credit`, the facing photograph's, or `null`), a `contents` or `stats` page of the day carries `day` (its `texts` name their `chapter` index on a chapter’s name and page number, its photographs their `id`), `endpapers` (`null` without them, else `{ kind, variant, flat, ink, tileUrls }`: a mosaic's tiles are `thumb` URLs of the published photographs the book may show, at most 441) with, on each `endpaper` page, `endpaper: { leaf, cells }` (`leaf` 0 and 1 at the front, 2 and 3 at the back; `cells`, for a mosaic, the 441 indexes into `tileUrls`). Query, strict: `title`, `subtitle`, `language`, `style`, `selection` (`all`/`best`) with `target` (`60`/`120`/`200`, `120` when absent), `showAuthors`, `showCaptions`, `includeGuestbook` (`true`/`false`), the design choices of spec 46 (`cover`, `opener`, `endpapers`, `guestbook` by name; `timeline`, `hourFooter`, `emptyCases`, `missions`, `autoRetouch` as `0` or `1`; any other value is `400`; `autoRetouch` changes nothing in the plan), `timeZone` (the reader's, for an evening without a date: one with a date is written in its own zone, spec 54, and so are the PDF and the draft made from these options). It plans as the build does, on the photographs published **now**, and writes nothing. `409 book.empty`, `413 book.tooLarge` for every photograph above `BOOK_MAX_PHOTOS` (judged after the album is read), `403 book.notAllowed` and `503 book.unavailable` like the request. The bytes ceilings of the build are not applied. A moderator of the event; carries guest words. `no-store`. |
| `GET`    | `/api/events/:slug/book.pdf`           | `200 application/pdf` as an attachment named `<slug>-livre.pdf` (the slug, never the title), `Content-Length` known, `Range` accepted (`206`, `416`), `no-store`, `nosniff`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `GET`    | `/api/events/:slug/book-print.pdf`     | The printer version's interior, `<slug>-livre-imprimeur-interieur.pdf`. Same headers and rules as `book.pdf`; `404 book.notFound` for a book that has no printer version.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `GET`    | `/api/events/:slug/book-cover.pdf`     | The printer version's cover (back then front), `<slug>-livre-imprimeur-couverture.pdf`. Same rules.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `POST`   | `/api/events/:slug/book/draft`         | `201` the draft (below), made from the settings sent: the v2 body of `POST …/book` (strict, the same fields). The plan `composeBook` makes, its chapters named from the invitation's programme as the automatic book's are, its pages named (`p1`, `p2`…), nothing edited, `revision` 1. Leaves the book as it is. `409 book.draftExists`, `409 book.empty`, `413 book.tooLarge` (every photograph above `BOOK_MAX_PHOTOS`), `403 book.notAllowed`, `503 book.unavailable`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `GET`    | `/api/events/:slug/book/draft`         | `200` the draft (below). `404 book.notFound` with no draft. Query, strict: `tray` (offset of the tray, `0` by default). **Fail closed**: the draft is cut against what is published now before it is shown, whether or not a repair ran; the read writes nothing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `GET`    | `/api/events/:slug/book/draft/preview` | `200` the draft's pages as `GET …/book/preview` draws them (same `BookPreviewDto`), plus what only a draft has: `pages[].id`, `hiddenMissions` (spec 49: `{ id, prompt }` of the missions the host took out, for `restoreMission`; a mission page also carries `mission`: `kicker`, `prompt`, `answers`, `others`), `textOrigins` (where each text comes from, by proof key: `host`, `programme`; a key absent is automatic) and `fits` (`{ texts, captions }`: `ok`, `smaller` or `overflow`, a key absent fits, `ok` may also be sent). The host's words are applied, and the draft is cut against what is published now first (fail closed). Reads and writes nothing; `Cache-Control: no-store`; counted with the other draft reads. `404 book.notFound` with no draft, `409 book.empty` when no photograph is left in it, `403 book.notAllowed`, `503 book.unavailable`. A `contents` or `stats` page has `day` (spec 53: its timeline or list, or `null`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `POST`   | `/api/events/:slug/book/draft/edits`   | Body `{ revision, edit }`, strict; `edit` is one operation (`op`: `setText`, `setChapterText`, `setDedication`, `setCaption`, `setFocal`, `setGuestbook`, `setQuote`, `swapSlots`, `replacePhoto`, `removePhoto`, `restorePhoto`, `setTemplate`, `setCover`, `addPhotoPage`, `deletePage` (on a mission page it takes the mission out, both pages), `restoreMission` (`{ missionId }`, puts it back), `resetPage`, `ackProof`, `restore`). `200` the draft at the next revision plus `inverse` (the operation that undoes it, page ids included: undo sends it, redo sends the `inverse` the undo was answered, never the first operation again, whose new pages would take other ids; an undo may carry fields a host never writes, `blanks` in a `setDedication`, `opening` (the page that opens the chapter, which counts before its number) in a `setChapterText`, `chapters` and `openings` in a `restore`). `409 book.draftConflict` when `revision` moved or a `restore` no longer fits, `400 book.editInvalid` (`details.reason`) when the operation breaks an invariant or names an id outside the event (without saying whether it exists elsewhere). A draft holds at most two pages a published photograph plus 400, and a `restore` no more openings, mission pages, quotes, messages or repeated photographs than a book of the album can (`reason: "pages"`), 200 pages of text (`"textPage"`), and a page brought back by a `restore` no more than its template shows (`"page"`), `404 book.notFound`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `PUT`    | `/api/events/:slug/book/draft/options` | Body `{ revision, options, dryRun? }`, strict (`options`: the v2 body). Recomposes the draft (the style alone keeps the plan when every page stays valid; the host's texts, captions, focal points, cover and dedication are put back, the pages arranged by hand are made again, and the chapters take their names from the programme as it stands; a title the host wrote stays). `200` the draft plus `dryRun` and `report` `{ lostChapterTitles, rearrangedPages, planKept }`; with `dryRun: true` nothing is written and the draft is the one that **would** be. `409 book.draftConflict`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `DELETE` | `/api/events/:slug/book/draft`         | `204`, idempotent: only the draft (« Revenir au livre automatique »). The book, a finished PDF included, is left as it is, and `DELETE …/book` leaves the draft.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `DELETE` | `/api/events/:slug/book`               | `204`, idempotent: the row and the file.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

The preview's `cover` is `title`, `subtitle`, `photo` and, since spec 53, `front` (the geometry of the style's own front cover
where it changed), `roll` (the photographs of the roll of film, at most twelve) and `back` (`{ photo, layout }`, the back
cover's photograph); each is `null` or empty when not drawn. Every photograph of `roll` and `back` carries `focal` and `autoFocal`,
the points it is cropped on, as `cover` does.

Refusals of `POST`: `400 request.invalid` (or `book.titleEmpty` / `book.titleTooLong` / `book.subtitleTooLong`),
`401`, `404 event.notFound` (not a member, or taken down by the operator), `403 client.suspended`,
`403 book.notAllowed` (the client's `booksAllowed` switch is off), `409 book.alreadyRunning`,
`409 book.empty` (nothing published), `429 book.dailyLimitReached` (three books per event per
rolling day, counted apart from the book so deleting it does not reset it; `Retry-After` is the
wait until the oldest request leaves the day), `429 rate.limited` (twenty requests an hour per
account by default, `BOOK_REQUEST_RATE_LIMIT_PER_HOUR`), `503 book.unavailable` (`BOOK_ENABLED=off`). A book too large (`BOOK_MAX_PHOTOS`,
`BOOK_MAX_BYTES`) is decided by the worker, which reads the album: it ends `failed` with
`failureCode: "tooLarge"`, because the count at request time includes videos the book leaves out.

**La Gazette's section opening (spec 53, P14).** On such a `chapter` page, the preview's `pages[].lead` (else `null`) places
the print, its two lines and the columns in millimetres of the page, with the whole `words` (`text`, `author`, `column`) the
columns carry: captions the book shows elsewhere and guest-book messages. The boxes of the headline and
the facts, the frame width and the text sizes (in points, measured in the faces the PDF uses) come with them.

**The host's draft (spec 47).** The six `…/book/draft` routes are a moderator's (owner, co-host or moderator of the event: whoever may
ask for the book may edit it), `no-store`, and refuse a guest. A draft holds **ids, numbers and the host's own words, never a guest's text**
(captions, names and messages are read again when a page is drawn). The answer of the routes above is:

```json
{
  "revision": 3,
  "options": { "title": "…", "style": "classique", "…": "the v2 options" },
  "plan": {
    "pages": [{ "id": "p3", "template": "heroTwo", "slots": [{ "photoId": "…" }] }],
    "chapters": [],
    "…": "the plan"
  },
  "edits": {
    "texts": {},
    "dedication": null,
    "chapters": {},
    "captions": {},
    "removedPhotos": [],
    "coverPhoto": null,
    "focal": {},
    "guestbook": { "excluded": [], "quote": null },
    "textPages": [],
    "hiddenMissions": []
  },
  "acks": [],
  "notices": [{ "key": "refreshed:p3", "kind": "pageRefreshed", "pageId": "p3" }],
  "composedAt": "2026-12-19T10:00:00.000Z",
  "proof": { "block": [], "check": [], "acked": [], "ok": [], "info": [] },
  "tray": {
    "photos": [{ "id": "…", "thumbUrl": "/api/events/…/photos/…/thumb" }],
    "total": 12
  }
}
```

The dedication's words, an added page's words and the closing words (`endNote`) keep their line breaks in the preview, in the
fit verdicts and in the PDF (any way of writing a new line counts, at most one blank line in a row). Every other text is one line.

A book does not print every chapter text: one of a single part names it in few styles. Each entry of the preview's `chapters`
carries `printed: { title, subtitle }`; the editor offers those texts only, and a chapter text the book prints nowhere never
blocks the validation. The text stays stored, and shows again with a style or a plan that prints it.

`revision` starts at 1 and grows by one at every write (an edit, a recomposition, a repair); every write names the revision it read and
is refused with `409 book.draftConflict` when it moved, so two organisers never overwrite each other in silence. `proof` is the proof of the
draft read against what is published now (red points `block` the validation, `check` may be left as they are by an `ackProof`).
A `check` of kind `hostLettersDropped` names one text of the host's that loses letters in print, by `textKey`: a key of the draft (`title`, `subtitle`, `back`, `thanksTitle`, `endNote`, `dedication`, `dedicationSignature`, `textPageTitle:<id>`, `textPage:<id>`, `chapter:<i>:title`, `chapter:<i>:subtitle`), `mission` (a prompt), or `programme:<i>:label` and `programme:<i>:place` (the invitation's moment that names chapter `<i>`). A text the book prints nowhere is not named (`back` only with the printer version). It carries a `pageId` for a mission (a page that prints its prompt) or a moment, never the words.
`tray` lists the published photographs the plan does not place, most loved first, sixty at a time (`?tray=60` for the next sixty).
A photograph that leaves the evening (deleted, hidden, rejected, taken down, erased with its guest) is taken out of the draft by the removal
path itself, with up to five tries when the revision moves meanwhile, and a failure is logged without any text; the fail-closed read is the net.
That repair adds one notice, `{ "key": "photo:removed", "kind": "photoRemoved" }` (no page, no id), once, whatever the number of photographs that left (a photograph the host took out of the book herself raises none).
Changing the template of a page to one that would crop its photographs too far is accepted: the photographs the host has not framed get a centre `focal` point `{x: 0.5, y: 0.5}` (the undo puts the entries back), so `book.editInvalid` with `reason: "crop"` is no longer answered to `setTemplate`.

`setFocal` carries `focal: {x, y, zoom?} | null` (`x`, `y` from 0 to 1: the centre of the frame the host dragged; `zoom` from 1 to 3, absent = 1, so older drafts and validated books crop as they always did; `null`: no point of the host's, so a box that crops takes the photograph's automatic point, else the centre; a print held whole is never cropped by the automatic point). `400 book.editInvalid` with `reason: "focal"` when a value is out of range. The frame is the largest region of the box's shape that fits the photograph, divided by `zoom`, centred as near `(x, y)' as the photograph's edges allow: it never leaves the photograph. The page preview (`slots[].focal`, now with `zoom`) and the PDF show exactly that region (`src/domain/book/bookFocal.ts`). The automatic point (spec 53) is computed once from the thumbnail, when the photograph arrives or by a background pass, and tempered; the previews send it apart from the host's, as `slots[].autoFocal`and`cover.autoFocal` (`null`: the centre), with `cover.focal`for the host's crop of the cover and`endpapers.tileCrops` (`{ width, height, focal }`, one per `tileUrls`) for a mosaic.

Rate limits, per account and per minute, with a counter of their own that shares nothing with the book request limiter: **120 writes**
(`…/draft/edits`, `…/draft/options`, `POST` and `DELETE …/draft`) and **60 reads** (`GET …/draft` and `GET …/book/preview`, which counts
with them): `429 rate.limited`. The signal `book.draftChanged` (`{ eventId, revision }` on the bus, the type alone on the host's stream, never on the
wall's) follows every write and every repair, and `revision` 0 a deletion: another tab reloads the draft. `POST …/book` with no
`fromDraft` while a draft exists is `409 book.draftExists`. The page view model of a draft (its pages as the preview presents them) is not served yet.

The printer version is two more downloads, `GET /api/events/:slug/book-print.pdf` and `GET /api/events/:slug/book-cover.pdf`.

`GET book.pdf`, `book-print.pdf` and `book-cover.pdf` answer **one** `404 book.notFound` for every reason there is nothing to give (never
made, not finished, stale, expired, file gone, a draft), `403 client.suspended` with the file kept,
and `404 event.notFound` for an event the operator took down. Thirty downloads a minute per account
(`429`).

**Privacy.** The book is a copy, so a photograph that leaves the evening retires it: a deletion by
the host or by a guest within the grace window, a guest's erasure, a moderation to `rejected` or
`hidden` of a published photograph, the operator's takedown of a photograph, and a caption edit when
the book prints captions. **A book that prints the guest book** (`includeGuestbook`) is retired too, with `staleReason: "messageRemoved"`, when a published message leaves the evening: a guest taking back a published recording, a guest's erasure of what they sent, the host hiding or refusing a published message (refusing one that was already hidden changes nothing), and the operator taking a message down. A book that prints no messages, and a message that was never published, leave it alone. The row goes `stale` and the file is deleted **before** the photograph's
bytes (the hook is awaited, not a signal on the bus), and the host rebuilds it. A book being
rendered at that moment ends `stale` instead of `done`. The purge of an event deletes the file
(it lives in `MEDIA_ROOT/.books/`, outside the event's folder, so the hourly backup never holds
one). A copy the host already downloaded is out of reach, as with the ZIP.

`book.changed` is a signal for the host's screen only: the moderation stream carries it, the
wall's stream never does, replay included.

### The verified archive (spec 22)

One ZIP of the album, prepared on the box (one at a time, behind video transcodes), checked, and kept
until the first of `EXPORT_TTL_DAYS` after it was made, 48 hours after it was sent in full and the album's
deletion date. Every route is a moderator of the event, like `album.zip`; none is reachable by a guest or the
public, and nothing in them names a path. The archive holds the album as `album.zip` does (published and hidden
photographs, clips as their transcode, the voice messages unless they are still kept secret, `guestbook.txt`) and ends with `MANIFEST.sha256`, one line per file in the
format `sha256sum -c` reads, plus a `# missing: N` comment.

| Method | Path                           | Answers                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/events/:slug/export`     | `202` + the archive (`queued`). The body is **strictly empty**: a key is a `400`. `Cache-Control: no-store`. Asking again replaces the archive.                                                                                                                                                                                                                                                                |
| `GET`  | `/api/events/:slug/export`     | `200` the archive: `status` (`queued`, `running`, `sealed`, `stale`, `failed`), `requestedAt`, `sealedAt`, `expiresAt`, `entries`, `skipped`, `bytes`, `sha256`, `servedAt`, `staleReason`, `failure`, `canDeleteWithoutConfirmation`. `404 export.notFound` when there is none (or it expired). `no-store`.                                                                                                   |
| `GET`  | `/api/events/:slug/export.zip` | `200 application/zip` as an attachment named `<slug>-album.zip` (the slug), `Content-Length` known, `ETag: "<sha256>"` (strong; `304` on a match), `Range` accepted (`206`, `416`), `no-store`, `nosniff`. Passes through the **same concurrency bound as `album.zip`** (2 per account, 4 on the box: `429 rate.limited` / `503 service.notReady`, `Retry-After`); a `HEAD` is the preflight (`204`, no slot). |

`status` is `sealed` only for an archive whose **four checks all passed** (each file against its digest as it was
written, the rows of the album against the files, the finished file read again from the disk, the room on the
disk); anything else is no archive. `skipped` counts the rows whose file was missing from the disk: such an archive is
**verified but not complete**, and `canDeleteWithoutConfirmation` is the domain's verdict, true only for a sealed
archive with `skipped = 0` that was **sent in full after it was sealed** (`servedAt >= sealedAt`). `servedAt` is
stamped only by a `200` whose every byte reached the socket: not a `206`, a `304`, a refusal or a download the client
abandoned. The server sees the last byte leave and cannot know the host's disk received it: say "sent", never
"received". `failure` is a closed code (`corrupt`, `noRoom`, `tooLarge`, `unavailable`, `unverified`, `unexpected`)
and `staleReason` another (`photoRemoved`, `guestErased`, `guestbookChanged`, `takenDown`, `reopened`,
`albumChanged`, `fileMissing`), neutral on purpose: neither says who acted.

**Voice messages count in the room it is judged on** (spec 25): the estimate behind `409 export.noRoom` and `413 export.tooLarge`
adds the stored bytes and one zip entry per `ready` recording (a secret one included: refusing early is cheap), in the host's
request, in the box's own build and in the operator's copy to a folder alike. A recording that becomes `ready` after the archive was
written, one that is taken back by its guest, erased with its guest, refused by the host or taken down by the operator retires the
archive as `guestbookChanged` (or `takenDown`), before any byte goes.

Refusals of `POST`: `400 request.invalid`, `401`, `404 event.notFound` (not a member, or taken down by the operator,
whatever else is true), `403 client.suspended` (a suspended client **that is not being offboarded**: a client in its
offboarding grace period may export), `409 export.notClosed` (the event is a draft or still live),
`409 export.alreadyRunning`, `409 export.noRoom` (the free disk cannot take it and still leave `MIN_FREE_DISK_BYTES`,
an unreadable disk, or the box's `EXPORT_MAX_TOTAL_BYTES`), `413 export.tooLarge` (`EXPORT_MAX_BYTES`),
`429 export.dailyLimitReached` (three per event per rolling day, `EXPORT_MAX_PER_EVENT_PER_DAY`, counted apart from the
archive so replacing it does not reset it; `Retry-After`), `429 rate.limited` (twenty an hour per account),
`503 export.unavailable` (`EXPORT_ENABLED=false`). Every refusal is answered before anything is written.

`GET export.zip` answers **one** `404 export.notFound` for every reason there is nothing to give (never made, not
sealed, stale, expired, file gone), `403 client.suspended` with the file kept, and `404 event.notFound` for an event the
operator took down.

**Privacy.** The archive is a copy of the album on the same disk, so it never outlives it and never holds what was removed:
a deletion, a rejection of a published photograph or a batch, a guest's erasure (photographs, clips, messages), the operator's
takedown of a photograph, a message or the event, a rejection of a published message and the reopening of the event each
retire it. The row goes `stale` and the file is deleted **before** the bytes of the content (the hook is awaited, not a
signal on the bus). An archive being written at that moment ends `stale`. The purge of an event deletes the file whatever
state the archive is in (it lives in `MEDIA_ROOT/.exports/`, outside the event's folder, so the hourly backup never holds
one), and the purge never waits for one. A copy the host already downloaded is out of reach.

`export.changed` is a signal for the host's screen only, like `book.changed`: the moderation stream carries it, the wall's
stream never does, replay included.

---

## 5. Authentication

Six of these thirteen take no principal, and each for its own reason: a login is where a
principal comes from, a logout can only ever destroy the one it was handed — answering
401 to a client whose session has just expired would leave the stale cookie in the
browser — and `/auth/me` exists to answer whether there is a principal at all. Stated
here so that an absent authorization middleware in `routes/authRoutes.ts` is a
documented decision rather than an omission a reader has to judge. The two password-reset
routes take none for the reason a login does: the person asking has lost the credential. The two
invitation routes (below) take none because the link is the credential.

| Method | Path                               | Principal                                                               |
| ------ | ---------------------------------- | ----------------------------------------------------------------------- |
| `POST` | `/api/auth/login`                  | none                                                                    |
| `POST` | `/api/auth/logout`                 | none                                                                    |
| `GET`  | `/api/auth/me`                     | none                                                                    |
| `POST` | `/api/auth/password`               | any signed-in user whose account is still enabled; no event, so no role |
| `POST` | `/api/auth/account/delete`         | any signed-in user, and the password again; only with `SITE_ADMIN=on`   |
| `POST` | `/api/auth/sessions/revoke-others` | same: any signed-in user whose account is still enabled, for itself     |
| `POST` | `/api/auth/tours/:tour`            | same: any signed-in user whose account is still enabled, for itself     |
| `POST` | `/api/auth/password-reset/request` | none: the person asking has no credential                               |
| `POST` | `/api/auth/password-reset/confirm` | none: the mailed link is the credential                                 |
| `POST` | `/api/auth/login/2fa`              | none: the half-finished sign-in the password bought is the credential   |
| `POST` | `/api/auth/2fa/enroll`             | any signed-in operator, and the password again                          |
| `POST` | `/api/auth/2fa/confirm`            | the same operator, with the code the app shows                          |
| `POST` | `/api/auth/step-up`                | any signed-in user whose account is still enabled; password, and code   |
| `POST` | `/api/auth/2fa/recovery-codes`     | any signed-in user, behind a fresh step-up                              |
| `POST` | `/api/auth/2fa/disable`            | any signed-in user, behind a fresh step-up                              |

### `POST /api/auth/login`

```json
{ "email": "host@example.com", "password": "…" }
```

Regenerates the session id on success, to defeat fixation. Every failure returns the
same `401 auth.invalidCredentials` — unknown email, wrong password and disabled account
are indistinguishable, and an unknown email costs the same time as a known one. Beyond the
per-client limit, a network that has failed five times for one address is answered
`429 rate.limited` with a `Retry-After` for a growing wait of at most 15 minutes, the same
for every address, real or not (§1, "Rate limits"). A `401` is the only answer that counts as a
failure.

A completed login also sets **`es_device`**: `HttpOnly`, `SameSite=Strict`, `Secure` behind TLS,
`Path=/api/auth`, `Max-Age` 90 days, renewed by every login (and by a password change, below) and
left alone by a logout. It holds an opaque device id, the account id and the
instant, signed; no e-mail address. A login that presents a valid one for the address being tried
is counted in a bucket of its own, per account and device, in place of the network's; one that
is missing, forged, expired, issued for another address or older than the account's last change
of credentials is ignored and answered exactly as a login with no cookie. It grants nothing and
skips no step. See docs/SECURITY.md §5.

**200**

```json
{
  "userId": "…",
  "email": "host@example.com",
  "displayName": "Camille",
  "mustChangePassword": false
}
```

**200, when the account has an authenticator** — the password was right and **no session was
started**:

```json
{ "secondFactorRequired": true }
```

The response names no one. The caller asks for a code and sends it to
[`POST /api/auth/login/2fa`](#post-apiauthlogin2fa). Everything above about failure still
holds: an unknown address, a wrong password and a disabled account are one `401`, and a wrong
password costs an enrolled account exactly what it costs any other — the second factor is asked
for only after the password is proven.

### `POST /api/auth/logout`

Destroys the session and clears the cookie. **204**. Idempotent.

### `GET /api/auth/me`

```json
{
  "authenticated": true,
  "user": {
    "userId": "…",
    "email": "…",
    "displayName": null,
    "mustChangePassword": false,
    "canOperateSite": false,
    "secondFactor": {
      "available": true,
      "enrolled": false,
      "verified": false,
      "required": false
    },
    "toursSeen": ["eventPage"]
  }
}
```

`{ "authenticated": false }` with **200** when there is no session — the client asks
this on every page load, and a 401 in the console on first visit is noise.

**`displayName` is always `null` here**, and that is the contract rather than a gap. The
response is built from the session principal, which holds only a user id and an address: a
name in the session would be a copy that goes stale the moment the account is renamed, and
reading the row would make a controller touch a repository. The fresh name comes from the
login response; this endpoint answers the question it is actually asked, which is whether
the caller is signed in. A client that needs a name on a page load has to keep the one
`POST /api/auth/login` returned.

**`mustChangePassword` is not from the session either.** It is read from storage on this
request (`UserRepository.authStateFor`, P3-03) — the same single read
`requirePasswordCurrent` already made before this handler ran, reused rather than asked
twice. A value copied into the cookie at login would still say `false` for an account
flagged afterwards, and would still say `true` for one that cleared the flag from a
different tab.

**`canOperateSite` is the account's authority over the box**: `true` when its site role is
`operator` (docs/ROADMAP.md §10.1), `false` for everyone else, read from storage on this
request like the two fields above — an account demoted after it signed in stops saying
`true` on its next call. It is the same question `requireOperator` asks of `/api/site/*`
(one predicate, `canOperateSite` in `domain/users/siteRole.ts`), and it grants nothing
by itself: a request to `/api/site/*` is judged by the gate, not by what this reported.

It is **not** whether the operator's console exists on this instance. That is
`features.siteAdmin` on [`GET /api/about`](#get-apiabout) (`SITE_ADMIN`), and this field does
not change with it: an operator on a box with `SITE_ADMIN=off` still reads `true`, and a
client that offers the console must require both. A disabled account is told
`{ "authenticated": false }` and nothing else, so this is never reported for one. The login
response (`POST /api/auth/login`) does not carry it.

**`secondFactor`** is where this account stands with the second factor (G2-13), and nothing a
caller could use against it: `available` — this box has a `MFA_ENCRYPTION_KEY`, so an operator can
enrol; `enrolled` — the account has a confirmed authenticator (storage, this request); `verified`
— **this session** has passed the second factor (the session's own stamp); `required` — the box
sets `REQUIRE_OPERATOR_2FA` and the account operates it. A console that reads
`required && !verified` sends the account to enrol when `!enrolled` and to the code prompt
otherwise. It grants nothing: `/api/site/*` is judged by its gate.

**`toursSeen`** lists the console's guided tours this account was already shown or skipped (`eventPage`), read from storage on this request, so a tour is offered by itself once per account and not once per browser. Empty for an account that was shown none. It grants nothing; `POST /api/auth/tours/:tour` adds to it.

`Cache-Control: no-store`, always. The body is an identity and a rolling session
re-sends its cookie alongside it, so a shared cache holding this response would hand
one host's session to whoever asks next.

### `POST /api/auth/password`

```json
{ "currentPassword": "…", "newPassword": "…" }
```

**204**, and **every other session of the account is signed out** (the credentials epoch, SECURITY.md
§2): a cookie that was stolen before the change stops working on its next request. The reset links
still waiting for the account are revoked, and its browser-notification subscriptions are deleted. The
response replaces the caller's own session — a new `es_session` and a new `es_csrf`, so the
client must read the CSRF cookie again — and the caller stays signed in. The response also sets a fresh
`es_device` (the sign-in throttle's trusted-device cookie, `POST /api/auth/login`), because the request
has just proved the current password; the previous one is older than the change and no longer counts.
The route has the second-step limiters of a sign-in, because a wrong current password here is a guess like any other: `429 rate.limited` from the eleventh attempt in a minute from one address, and `429 auth.tooManySecondFactorAttempts` (with `Retry-After`) once the account's shared budget of 10 wrong attempts per quarter of an hour is spent. Only a wrong current password spends that budget; a refused new password (`400`) and a correct change spend nothing. A `mustChangePassword` account reaches the route as before.
**Errors** — `401 auth.invalidCredentials`, `429 rate.limited`, `429 auth.tooManySecondFactorAttempts`, `400 password.*`,
`400 password.unchanged`, and `401 auth.required` when the session outlived the account it
names or that account has been disabled. Both are refused by `requireUser` before the
handler runs, and they are one answer on purpose: the id comes from the session, so either
case means the session no longer names anybody, and a browser holding a dead session should
be sent back to the login form rather than told the route is missing. (It used to answer
`404 user.notFound` here; the use case still returns that code, and nothing routes to it.)

### `POST /api/auth/account/delete`

```json
{ "password": "…", "code": "123456" }
```

`code` (or `recoveryCode`, never both: `400 request.invalid`) is required **only** when the account has an authenticator, and is checked as `POST /api/auth/step-up` checks it; without one the password alone confirms. The route has the second-step limiters of a sign-in (`rate.limited`, 429, from the eleventh attempt in a minute, and the per-account failure budget), because a wrong password here is a guess whose prize is an erasure.

A person erases **their own account** (GDPR art. 17). Mounted only on a box that runs for other people
(`SITE_ADMIN=on`); elsewhere it is an unknown route (`404 route.notFound`), because a self-hosted box has one owner. The
account is the session's, never the body's (the body is strict: a `userId` is `400 request.invalid`). It is the operator's
erasure (`DELETE /api/site/accounts/:userId`) asked by the person behind their password, with the same refusals and the same
effect: memberships, invitations written to the account, second factor and share links go; the actor pointer of every audit
line it wrote becomes `NULL` (the lines stay, pseudonymous: an id that points at nobody); the `account.deleted` line is
written first, as the account itself (`actor.kind = member`). **204**, and the session and its cookies are cleared as for a
logout. **Errors** — `401 auth.invalidCredentials` (wrong password, nothing touched), `401 auth.invalidSecondFactor` (an account with an authenticator and no or a wrong code), `429 rate.limited`, `401 auth.required`, `403
account.operatorProtected` (an operator's account is not deleted from here), `409 account.holdsEvents` (the person still
**owns** an event: delete it or hand it over first), `409 account.holdsMedia`, `409 account.holdsReviews`, `409
account.lastClientOwner`, `400 request.invalid`. **What it does not erase**: the sessions already open on other devices
(seven days at most, and they grant nothing once the account is gone) and the invitation and reset links written to the
address (until the expiry sweep).

### `POST /api/auth/sessions/revoke-others`

No body. **204**, and every session of this account issued before now is refused from its next
request on — the lost laptop, the shared office machine, the cookie someone else may hold.
The caller's own session is replaced (a new `es_session`, a new `es_csrf`) and stays signed
in. The account's browser-notification subscriptions are deleted. It changes nothing else: not the
password, not the flags. **Errors** — `401 auth.required`
(no session, or the account is switched off), `403 auth.passwordChangeRequired` while the
account must still choose a password.

### `POST /api/auth/tours/:tour`

No body. `:tour` is one of the closed vocabulary of `domain/users/guidedTour.ts` (today only
`eventPage`, the first visit to an event's page). **204**, and the tour is recorded for the account
in the session, so `GET /api/auth/me` lists it in `toursSeen` on every device from then on and the
console no longer offers it by itself. Idempotent: a second call keeps the first instant. It grants
nothing. **Errors** — `400 request.invalid` for a tour outside the vocabulary, `401 auth.required`
(no session, or the account is switched off), `403 auth.passwordChangeRequired` while the account
must still choose a password.

### `POST /api/auth/password-reset/request`

```json
{ "email": "camille@example.org", "locale": "fr" }
```

`locale` is optional (`fr`, `en`, `de`, `es`, `it`; default `fr`): the language of the page the
person asked from, and the language the mail is written in. Unknown keys are refused.

**202** with the body `{}`, **for every address**: an account, an address nobody uses, a
malformed one, a switched-off account, one that has already been mailed three times this hour.
The status, the body and the headers are the same, and the answer does not wait for the mail
to be sent, so the time is the same too. If an enabled account uses the address it is mailed a
plain-text message with a link to `/password/reset/<token>` on `PUBLIC_URL`, good for **an
hour** and **once**; asking again revokes the earlier link.

**`404 feature.unavailable`** when the box can send no mail (`SMTP_URL` unset), whatever the
address. There is no self-service reset on such a box and `features.forgotPassword` on
`GET /api/about` is `false`. The link is never returned in a response. **Errors** — `400
request.invalid`, `429 rate.limited` (the sign-in budget, its own bucket, and the per-address
throttle of §1 "Rate limits", whose `Retry-After` is the wait; both answer every address alike),
and the CSRF codes like every write. Responses are `Cache-Control: no-store`.

### `POST /api/auth/password-reset/confirm`

```json
{ "token": "…", "password": "…" }
```

`token` is the last segment of the mailed link. **204**: the password is set, a forced change
is cleared, **every session the account had is signed out**, its browser-notification subscriptions
are deleted, and no session is started — the person signs in with the password they chose. The link
works once.

**Errors** — `400 auth.invalidToken` for every way a link can be dead (never issued, expired,
already used, replaced by a newer one, revoked by a password change, issued for another purpose, for an account that is now
switched off or uses another address), always the same answer. `400 password.*` for a password
the policy refuses — and **the link is not spent by it**, so the form can be corrected and
resubmitted. `400 request.invalid`, `429 rate.limited` and the CSRF codes. Responses are
`Cache-Control: no-store`.

### Invitations (roadmap §10.3, G2-09 / P3-10)

Two public routes: the link is the credential, so neither takes a principal to authorize. The token
is the last segment of `/invite/<token>`, 256 random bits; the box stores only its SHA-256. A token
that is unknown, malformed, already used, replaced by a newer link, expired, waiting for an
approval, or for an event or client that is gone is **always the same `404 invitation.notFound`**.
Responses are `Cache-Control: no-store`. Each route has a rate-limit bucket of its own (§1).

| Method | Path                             | Principal                                                            |
| ------ | -------------------------------- | -------------------------------------------------------------------- |
| `GET`  | `/api/invitations/:token`        | none: the link is the credential                                     |
| `POST` | `/api/invitations/:token/accept` | none to choose a password; the signed-in account whose address it is |

### `GET /api/invitations/:token`

What the link offers, for the page that asks its holder to accept it. **200**

```json
{
  "kind": "event",
  "role": "moderator",
  "targetName": "Camille & Sacha",
  "expiresAt": "2026-06-27T21:00:00.000Z"
}
```

`kind` is `event` (role `moderator`) or `client` (role `owner` or `member`). **Nothing else**: not who
invited, not the address, and not whether the address already has an account — the person holding
a link may be the one who wrote it, and a preview that said "sign in" for some addresses and
"choose a password" for others would be an oracle for who is on the box. It spends nothing, so
a mail client that fetches links to preview them cannot use one up.

On a box that asks for its terms of use (`LEGAL_TERMS_URL` **and** `LEGAL_TERMS_VERSION` both set,
G2-20) the answer has one more key, **present only then**, so a self-hosted box answers the four above
byte for byte:

```json
{ "terms": { "url": "https://hosted.example.org/legal/cgu", "version": "2027-01" } }
```

`url` is an https address or a path on this site. It is the same for every link on the box, so it says
nothing about this one, and a dead link answers the same `404` it always did. **Errors** —
`404 invitation.notFound`, `409 event.immutable` (the event was archived), `429 rate.limited`.

### `POST /api/invitations/:token/accept`

Two forms, one route.

**A person choosing how to sign in**, for an address that has no account:

```json
{ "password": "…", "displayName": "Camille" }
```

Creates the account **at the address the link was written to** (never one from the request), with
the password and name chosen, no authority over the box, and nothing to change on first sign-in;
grants the role; spends the link; and **signs the new account in** with a fresh session (the same
session and CSRF token a login gets). The account's address is marked verified only if the link
came by mail. The password is judged — and a refusal costs nothing, the same link still works —
before the address is looked at.

**The account the link was written to, already signed in**, with an empty body:

```json
{}
```

Attaches that account (from the **session**, never from the request) and spends the link. Its
password, name and authority on the box are not touched, and a role it already holds there is not
lowered.

**The terms of use (G2-20).** Either body may carry `"acceptTerms": true`, the tick of "I accept the
terms of use". It is a boolean and the only key besides the credentials: **no key can name a version**,
because the version recorded is the box's own. It is read only on a box that asks for terms (the
preview above says so): there, anything but `true` is `400 terms.notAccepted`, a form error and
not a dead link; it is judged right after the link is found and before anything about who is accepting,
so it is the same `400` for an address that has an account as for one that has none, and a dead link
is the same `404` with or without it. Nothing is created and nothing is spent by that refusal. When the
acceptance goes through, the version and the instant are also written onto the account (`users.terms_version`,
`terms_accepted_at`, the durable proof the operator reads in `GET /api/site/accounts`; the latest acceptance stands), and
the audit entry `account.termsAccepted {version}` is written in the same
transaction, as the account that accepted and filed under the invitation's client (or the client that
owns its event), for an existing account's acceptance as for a new one's. On a box that asks for no
terms the key is accepted and ignored, nothing is recorded, and nothing is refused for want of it.

**200**, both forms

```json
{
  "status": "accepted",
  "kind": "event",
  "role": "moderator",
  "targetName": "Camille & Sacha",
  "eventSlug": "camille-et-sacha"
}
```

`eventSlug` is `null` for a client. The answer carries neither the address nor an account id.

**Errors** — `404 invitation.notFound`; `409 invitation.signInRequired` when the address already
has an account and a password was sent: **nothing is created and the link is not spent**, the
person signs in as that account and accepts with the empty body; `403 invitation.wrongAccount`
when the signed-in account is not the one the link was written to; `400 invitation.credentialsRequired`
when the empty body is sent with no session; `400 terms.notAccepted` on a box that asks for its terms,
without the tick; `400 password.*` and `400 accountName.*` for a
password or a name the rules refuse; `400 request.invalid` (an unknown key — no field can name an
account); `409 event.immutable`; `429 rate.limited`; `403 auth.passwordChangeRequired` for a signed-in account that must
first choose a password (§1); and the CSRF codes. A path whose token cannot be decoded
(`/api/invitations/%`) is a `404 invitation.notFound` like any other dead link.

> **Who learns that an address has an account.** Only the holder of a link, and only by sending a
> name and a password the policy accepts, and then not without creating the account when it is free.
> The invitee needs the answer; a link that came by mail is theirs alone. Where the host was handed
> the link (a box with no relay) the host holds it too, and can accept it first: that creates an
> account with a password the host chose, never marked verified (docs/SECURITY.md, "Invitations").

---

### Self-service signup (spec 31, ADR 0018): `POST /api/signup`, `GET` and `POST /api/signup/confirm/:token`

A stranger asks for an account, proves their address by mail, and the account is opened by the existing
invitation. In `SIGNUP=open` the person chooses their name and password on the confirmation page itself and the
account opens in that request (spec 37, ADR 0021); otherwise an invitation link in a second mail lets them choose a
password. **A request, not an account**: until the link is pressed nothing here writes a user, a client or a password. No authentication; the confirmation link is the
credential. **While `SIGNUP=off` every one of the three answers `404 feature.unavailable`**, whatever the body.
Every answer is `Cache-Control: no-store` and carries `Referrer-Policy: no-referrer` and
`X-Robots-Tag: noindex, nofollow` (the body parser and CSRF refusals included); the token in the path of the two confirmation routes is replaced by `:token` in the access log, and the token in their path is replaced by `:token` in the access log.
The page that opens the link, `/signup/confirm/<token>`, has the same headers.

#### `POST /api/signup`

```json
{
  "email": "lea@example.org",
  "clientName": "Mariage de Léa et Hugo",
  "note": "Mariage, 120 invités",
  "eventDate": "2027-06-12",
  "locale": "fr",
  "website": ""
}
```

`note` (300 characters at most) and `eventDate` (`YYYY-MM-DD`, from yesterday to two years ahead) are optional.
`from` is optional too: the kind of page the signup link sat on, one of `gallery`, `invitation`, `feed` (the "Create your wall" line). It is a **closed
enum**: any other value (an event, a token, a longer string, a non-string) is dropped, never refused, so the answer stays the same for every body. It is
kept on the request and counted per origin (`GET /api/site/signups/origins`); it names no event and no guest.
`page` is optional too: which page of the showcase site (eventslide.fr) the link sat on, the page's address without its language prefix, slashes turned into dashes and
lowercased (`/guides/mur-photo-mariage/` is `guides-mur-photo-mariage`, the home page is `accueil`). It must match `^[a-z0-9]+(?:-[a-z0-9]+)*$` and be 80 characters at most; any
other value (a longer string, other characters, a non-string) is dropped, never refused, so the answer stays the same for every body. Unlike `from` it is **not a closed list** (the
site's pages come and go): the site only ever sends the address of one of its own public pages, never an event, a slug, a token or a guest; the server checks the shape, not the provenance, and its growth is bounded by the confirmation rate limit.
It is kept on the request and counted per page (`GET /api/site/signups/pages`); the two parameters are independent.
`clientName` is the name of the space (80 characters at most, the same rules as a client's name). `locale`
(`fr`, `en`, `de`, `es`, `it`; default `fr`) is the language of the mail. `website` is the honeypot: **required**, and
`""` from a person (nobody sees the field). Unknown keys are refused. The body is read up to **4 KB** (`413` beyond).

**202** `{ "status": "sent" }` **for every address**: a new one, one that already has an account, one with a request
waiting, one refused in the last 30 days, one over its cap of 3 confirmations a day, and a filled honeypot (nothing
is written then). The status, body and headers are the same, and the admission and the mail happen after the response (see
SECURITY section 30 for what a caller can and cannot measure). The one exception is **`{ "status": "busy" }`**, which says nothing about an address: the whole box
has already issued `SIGNUP_MAX_PER_DAY` (50) confirmation links in the last 24 hours. The first time it happens in a UTC day
the audit log gets one `signup.dailyCeilingReached` line.

**Errors** — `400 request.invalid` (a stray or missing field), `400` with the domain's code for a value that is wrong
(`email.*`, `signup.clientName.*`, `signup.note.tooLong`, `signup.eventDate.invalid`, `signup.eventDate.outOfRange`),
`404 feature.unavailable`, `413`, `429 rate.limited` (per hour, every request counts whatever the answer), and the
CSRF codes like every write.

#### `GET /api/signup/confirm/:token`

What the mailed link is, **spending nothing** (a mail scanner opens links before the person does).

**200** `{ "state": "usable" | "spent" | "expired", "maskedEmail": "l•••@gmail.com", "form": "password" | "button", "terms": { "url", "version" } | null }`.
`form` is what the page shows: `password` (a name and a password; `SIGNUP=open` and the disk guard satisfied at this instant) or `button` (the button
alone: `SIGNUP=review`, or `open` held back; it never says which). `terms` is the box's terms of use, or `null`. **404
`signup.confirmationNotFound`** for a token no confirmation ever had, and for a path that is not a token at all.

#### `POST /api/signup/confirm/:token`

The body is **optional**. `{}` (or none) is the button alone. `{ "displayName", "password", "acceptTerms"? }` (strict: a stray field or a half form is
`400 request.invalid`; the body is read up to 4 KB) chooses the password on the page. Spends the link and confirms the address in one transaction.
In `SIGNUP=review` a body is ignored: nothing is judged, hashed or kept.

**200** `{ "next": "review" | "mail" | "held" | "signedIn" | "signIn" }`, and **never a link, an address or a token**:

- `review`: `SIGNUP=review`; the request waits for an operator, who is told (at most one mail an hour, to `SIGNUP_NOTIFY_EMAIL`);
- `signedIn` (spec 37): `SIGNUP=open` with a body; the account is open **and the response carries the session cookie and a fresh CSRF token**, as
  `POST /api/invitations/:token/accept` does for a new account. No other answer starts a session;
- `signIn` (spec 37): the account is open and the link is spent, but the session could not be started (a rare server fault): no session cookie, and the page
  tells the person to sign in with the password they just chose;
- `mail`: `SIGNUP=open`; the account is open and the invitation is on its way (no body, the address already has an account, or the acceptance failed and a
  new invitation was mailed);
- `held`: `SIGNUP=open`, but the request waits for an operator: the free space of the media disk is under
  `MIN_FREE_DISK_BYTES` + 5 GB × `SIGNUP_DISK_HEADROOM_CLIENTS` (4 by default), or the database's disk is under
  `MIN_FREE_DISK_BYTES`, or a disk cannot be read, or opening the
  account failed, or the invitation mail could not leave.

**400** with the codes of the invitation form for a body the rules refuse, **before the link is spent** (the same link still works): `accountName.*`
(the name), `password.tooShort`, `password.tooLong`, `password.tooCommon`, `password.sameAsEmail`, `password.sameAsName`, `password.tooRepetitive`, and
`terms.notAccepted` on a box that asks for terms. Judged in `open` only and the same for every address. **404 `signup.confirmationNotFound`** for a link that
is unknown, spent, revoked or expired (a second press of the button included), `404 feature.unavailable`, `429 rate.limited` (own bucket), and the CSRF codes.

### The second factor (roadmap §10.1, G2-13 / P3-15)

An operator account may enrol a TOTP authenticator (RFC 6238: HMAC-SHA1, six digits, thirty seconds,
one step of drift either way) and ten recovery codes. It exists only on a box with an
`MFA_ENCRYPTION_KEY`: with none, `enroll` and `confirm` answer `404 feature.unavailable`, and
nothing about signing in changes. Enrolment is the operator's alone (`403 auth.forbidden` for any
other account).

**The secret is stored encrypted** (AES-256-GCM under the key, a fresh IV per row), the recovery
codes as SHA-256 digests. Both are shown **once**, in a response that is `Cache-Control: no-store`.

### `POST /api/auth/2fa/enroll`

```json
{ "password": "…" }
```

The password again — a session cookie alone must not be enough to attach a stranger's phone to an
account. Mints a secret and stores it **unconfirmed**: nothing about signing in changes until the
next call proves the app produces the right code. Calling it again replaces an unconfirmed secret.

**200**

```json
{
  "otpauthUri": "otpauth://totp/EventSlide:host%40example.com?secret=…&issuer=EventSlide&algorithm=SHA1&digits=6&period=30",
  "secret": "JBSWY3DPEHPK3PXP…"
}
```

The URI is what the QR code carries and `secret` is the same secret for an app that cannot scan.
**401** `auth.invalidCredentials` for a wrong password; **403** `auth.forbidden` for an account that
is not the operator; **409** `auth.secondFactorAlreadyEnrolled` while a confirmed authenticator
stands (remove it first, behind a step-up); **404** `feature.unavailable` with no key.

### `POST /api/auth/2fa/confirm`

```json
{ "code": "123456" }
```

Proves the app shows the right code (the steps either side of now are accepted). In one gesture the
authenticator is confirmed, **the step that proved it is spent**, ten recovery codes are minted,
**every session of the account issued before now is ended** (a thief who held the password is signed
out; the caller's own session is renewed and stamped as having passed the second factor), and the
enrolment is audited (`account.secondFactorEnrolled`).

**200** `{ "recoveryCodes": ["K7QM-2XTR-9PHD-4VNB", …] }` — ten, shown once, 80 random bits each.
**401** `auth.invalidSecondFactor` (wrong code, or a step already spent); **400**
`auth.totpCodeInvalid` for text that is not six digits (the sign-in answers the neutral
`auth.invalidSecondFactor` for the same text, so the shape of a code is not something it tells a
caller); **409** `auth.noEnrolmentInProgress` when nothing was begun.

### `POST /api/auth/login/2fa`

```json
{ "code": "123456" }
```

or `{ "recoveryCode": "K7QM-2XTR-9PHD-4VNB" }` — **exactly one** of the two (a body naming both, or
neither, is `400 request.invalid`). Finishes the sign-in that `POST /api/auth/login` began. Until it
does, the caller holds a half-finished sign-in in the session, **with no `userId`**: every gate keys
on that, so the session is anonymous to `requireUser`, `requireCapability` and `requireOperator` alike and
reaches nothing else. It lives **five minutes**, allows **five wrong codes**, and is void if the
account's credentials changed (a reset, a password change, a switch-off) after the password was typed.
The five are counted as the codes are **tried**, not as the answers come back: codes sent at the same
moment share them, and the sixth to start, and every one after it, is refused unread, so a right code
that arrives behind five others is not accepted either.

On success the session is regenerated (new id, new CSRF token) and stamped as having passed the
second factor. **200** is the same body as the login's, and the response sets `es_device` (see
`POST /api/auth/login`): the sign-in is complete only here, so the password step sets none. The cookie
is a key for the sign-in throttle and skips nothing: the next login from that browser asks for the
password and the code again.

- **401** `auth.invalidSecondFactor` — a code that matches no step, one for a step **already spent**
  (the replay refusal), a recovery code never issued or already used, and text that is neither: one
  answer, so what separates them stays the owner's to know.
- **401** `auth.secondFactorExpired` — no half-finished sign-in, one past its five minutes, one that
  used its five wrong codes (the fifth wrong one is answered this way, not `auth.invalidSecondFactor`),
  or one the account's credentials outlived. Start again with the password.
- **429** `auth.tooManySecondFactorAttempts` — the account's budget of wrong attempts is spent
  (below).
- **500** `auth.secondFactorUnavailable` — the stored secret will not open under the
  configured key. A recovery code still works, because it never needed the key.

A recovery code is **single use**, decided by one conditional statement, and spending one is audited
(`account.recoveryCodeUsed`, with the number left and never a code).

### `POST /api/auth/step-up`

```json
{ "password": "…", "code": "123456" }
```

`code` may be `recoveryCode` instead; **at most one**, and neither for an account with no
authenticator, which proves itself with the password alone. Stamps the session, for **five minutes**,
as having confirmed the person at the keyboard. Two routes of the account ask for it — `2fa/recovery-codes` and
`2fa/disable`, below — and **so does every route of `/api/site` that changes something** (G2-14, §1), and each
answers **403 `auth.stepUpRequired`** without a fresh stamp. **204**. The code must be of a step **later than
the last one spent**, so the code that signed in cannot be reused here: the person waits for the
app's next one. The stamp is not carried across a renewal of the session id (a password change).

**401** `auth.invalidCredentials` / `auth.invalidSecondFactor`; **429** as above.

### `POST /api/auth/2fa/recovery-codes` and `POST /api/auth/2fa/disable`

Both need a fresh step-up (**403** `auth.stepUpRequired`). The first replaces **every** recovery code,
spent or not, and answers **200** `{ "recoveryCodes": [...] }` (**409** `auth.secondFactorNotEnrolled`
for an account with nothing to recover; audited as `account.recoveryCodesRegenerated`). The second
removes the authenticator and its codes (**204**, idempotent, audited as
`account.secondFactorDisabled`), ends every session of the account, and renews the caller's **without**
the second-factor stamp: on a box that requires one, removing a factor never opens `/api/site`, it
closes it.

### The gate on `/api/site`, and what a session carries

With `REQUIRE_OPERATOR_2FA=true`, `siteRoutes` applies `requireSecondFactor` **after**
`requireOperator`: an account that does not operate the box is told `403 auth.forbidden` and nothing
about second factors; an operator whose session has no `secondFactorAt` is told `403
auth.secondFactorRequired`. The stamp is written into the server-side session by a passed second
step or a confirmed enrolment and nowhere else, kept across a renewal, and dropped when the factor
is removed. Off — the default — the gate does nothing at all.

**Rate limits.** (`POST /api/auth/password` and `POST /api/auth/account/delete` take the same two limiters, and the same account budget; see §1.) The four doors that take a secret — `login/2fa`, `step-up`, `2fa/enroll` and `2fa/confirm` — have
the sign-in budget per client address (own bucket each, `rate.limited`), **and** one budget per
**account** of 10 wrong attempts per quarter of an hour from every address together
(`auth.tooManySecondFactorAttempts`, failures only: the owner who types it right spends nothing).
The account budget is what bounds a distributed guesser against six digits.

## 6. Host and moderator

`:slug` scopes the role check: `requireCapability('moderate')` means _a member of this event who
may moderate_, never "is logged in".

**Roles (ADR 0028).** An event has three: `owner`, `cohost` and `moderator`. In the table below the
column **Role** names the lowest role a route accepts: `moderator` means any of the three, `owner`
means **owner or co-host** (the capability `manageEvent`), except for the five owner-only doors listed
after the table. A refusal is `403 auth.forbidden` with `details.required` naming the lowest role
that holds the capability: `cohost` for the host console, `owner` for an owner-only door. **`required`
used to say `owner` for every host route; a client that read it now gets `cohost` there.**

| Method   | Path                                          | Role      | OK  |                                                 |
| -------- | --------------------------------------------- | --------- | --- | ----------------------------------------------- |
| `GET`    | `/api/events`                                 | any       | 200 | Dashboard summaries                             |
| `POST`   | `/api/events`                                 | any       | 201 | Create; the creator becomes owner               |
| `GET`    | `/api/events/:slug`                           | moderator | 200 | Full event including settings                   |
| `PATCH`  | `/api/events/:slug`                           | owner     | 200 | Rename; answers the full event                  |
| `PATCH`  | `/api/events/:slug/settings`                  | owner     | 200 | Settings; answers the full event                |
| `PATCH`  | `/api/events/:slug/date`                      | owner     | 200 | The event's one date; answers the full event    |
| `GET`    | `/api/events/:slug/date/notice`               | owner     | 200 | Who saving a date would mail                    |
| `PUT`    | `/api/events/:slug/venue-photo`               | owner     | 200 | Own venue photograph; answers the full event    |
| `DELETE` | `/api/events/:slug/venue-photo`               | owner     | 200 | Back to the bundled one; answers the full event |
| `PUT`    | `/api/events/:slug/logo`                      | owner     | 200 | Own logo; answers the full event                |
| `DELETE` | `/api/events/:slug/logo`                      | owner     | 200 | Take the logo down; answers the full event      |
| `POST`   | `/api/events/:slug/status`                    | owner     | 200 | `{ "status": "live" }`; answers the full event  |
| `PATCH`  | `/api/events/:slug/schedule`                  | owner     | 200 | Scheduled open/close; answers the full event    |
| `POST`   | `/api/events/:slug/join-code`                 | owner     | 200 | Rotate; answers the full event, new code        |
| `DELETE` | `/api/events/:slug`                           | owner     | 204 | Purge: media first, then rows                   |
| `GET`    | `/api/events/:slug/photos`                    | moderator | 200 | Paginated, filterable                           |
| `GET`    | `/api/events/:slug/moderation`                | moderator | 200 | Queue + `pendingCount`                          |
| `PATCH`  | `/api/events/:slug/photos/:photoId/status`    | moderator | 204 | `{ "decision": "publish" }`                     |
| `POST`   | `/api/events/:slug/moderation/bulk`           | moderator | 200 | `{ "photoIds": [...], "decision": "reject" }`   |
| `DELETE` | `/api/events/:slug/photos/:photoId`           | moderator | 204 | Delete any photo                                |
| `GET`    | `/api/events/:slug/guests`                    | moderator | 200 | Guest list + active count                       |
| `POST`   | `/api/events/:slug/guests/:guestId/revoke`    | moderator | 204 | Remove a disruptive guest; idempotent           |
| `GET`    | `/api/events/:slug/moderators`                | owner     | 200 | Memberships                                     |
| `POST`   | `/api/events/:slug/moderators`                | owner     | 201 | Invite **by link**; `{ "email", "role"? }`      |
| `PATCH`  | `/api/events/:slug/moderators/:userId`        | **owner** | 200 | `{ "role": "cohost" \| "moderator" }`           |
| `DELETE` | `/api/events/:slug/moderators/:userId`        | owner     | 204 | Remove a member; see the rules below            |
| `GET`    | `/api/events/:slug/top-photos`                | moderator | 200 | Photo of the night                              |
| `PUT`    | `/api/events/:slug/photos/:photoId/highlight` | moderator | 204 | Star a published photo (best-of); idempotent    |
| `DELETE` | `/api/events/:slug/photos/:photoId/highlight` | moderator | 204 | Take the star off; idempotent                   |
| `POST`   | `/api/events/:slug/highlights/preselect`      | moderator | 200 | Star the `limit` most liked; `{ added }`        |
| `GET`    | `/api/events/:slug/highlights`                | moderator | 200 | `{ count, photos, reel }`: the favourites       |
| `POST`   | `/api/events/:slug/highlights/reel`           | moderator | 202 | Ask for the highlight video; `ReelDto`          |
| `GET`    | `/api/events/:slug/highlights/reel.mp4`       | moderator | 200 | The highlight video (Range)                     |
| `GET`    | `/api/events/:slug/best-of.zip`               | moderator | 200 | The favourites as a ZIP                         |
| `GET`    | `/api/events/:slug/stats`                     | moderator | 200 | Statistics of the evening, derived              |
| `POST`   | `/api/events/:slug/book`                      | moderator | 202 | Ask for the photo book (PDF)                    |
| `GET`    | `/api/events/:slug/book`                      | moderator | 200 | The book's state, or `none`                     |
| `GET`    | `/api/events/:slug/book/preview`              | moderator | 200 | The plan of a book of these options (spec 26)   |
| `GET`    | `/api/events/:slug/book.pdf`                  | moderator | 200 | The finished book, Range accepted               |
| `GET`    | `/api/events/:slug/book-print.pdf`            | moderator | 200 | The printer version's interior (spec 26)        |
| `GET`    | `/api/events/:slug/book-cover.pdf`            | moderator | 200 | The printer version's cover (spec 26)           |
| `DELETE` | `/api/events/:slug/book`                      | moderator | 204 | Throw the book away; idempotent                 |
| `POST`   | `/api/events/:slug/book/draft`                | moderator | 201 | Start the host's draft of the book (spec 47)    |
| `GET`    | `/api/events/:slug/book/draft`                | moderator | 200 | The draft, repaired, with its proof and tray    |
| `GET`    | `/api/events/:slug/book/draft/preview`        | moderator | 200 | The draft's pages with `fits` and text origins  |
| `POST`   | `/api/events/:slug/book/draft/edits`          | moderator | 200 | One operation on the draft, with its inverse    |
| `PUT`    | `/api/events/:slug/book/draft/options`        | moderator | 200 | New settings (`dryRun` says what is lost)       |
| `DELETE` | `/api/events/:slug/book/draft`                | moderator | 204 | Back to the automatic book; idempotent          |
| `POST`   | `/api/events/:slug/export`                    | moderator | 202 | Ask for the verified archive (empty body)       |
| `GET`    | `/api/events/:slug/export`                    | moderator | 200 | The archive's state; `404` when there is none   |
| `GET`    | `/api/events/:slug/export.zip`                | moderator | 200 | The sealed archive: Range, ETag, one allowance  |

Five routes answer the **whole event** rather than `204`, and that is worth stating
because it is not obvious from the verb: rename, settings, status, schedule and
join-code rotation all end in the same `EventDto` that `GET /api/events/:slug` returns,
so a console never has to refetch to redraw a header, a QR code or a settings form after
saving it.

### Errors across this section

`401 auth.required` with no session; `404 event.notFound` for an unknown slug **and** for
a caller with no membership of it; `403 auth.forbidden` — `details.required` naming
`owner` or `moderator` — for a moderator on an owner-only route. Beyond the
cross-cutting codes in §1:

| Code                           | Status | Where                                                                                                                               |
| ------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| `event.slugUnavailable`        | 409    | Create, when the slug is in use — custom or derived, never echoed                                                                   |
| `event.customSlugNotAllowed`   | 400    | Create, with a `slug` when `ALLOW_CUSTOM_SLUGS=false`                                                                               |
| `event.creationRateLimited`    | 429    | Create, beyond the account's hourly allowance                                                                                       |
| `event.quotaAboveCeiling`      | 400    | Create, when `quotaBytes` exceeds `MAX_EVENT_QUOTA_BYTES` or the client's `max_event_quota_bytes` (`details.maxBytes`: the smaller) |
| `client.retentionAboveCeiling` | 400    | Settings, when `retentionDays` is above the client's `max_retention_days`, or `null` while one exists (`details.maxDays`)           |
| `client.clipsNotAllowed`       | 400    | Settings, switching `allowClips` on for a client with `clips_allowed = 0`                                                           |
| `client.channelsNotAllowed`    | 400    | Settings, switching `allowTelegram` on for a client with `channels_allowed = 0` (spec 27)                                           |
| `client.liveNotAllowed`        | 403    | Status, going live for a client with `live_allowed = 0`                                                                             |
| `client.liveWindowOver`        | 403    | Status, reopening an event once `opened_at + max_live_days` has passed                                                              |
| `event.creationNotAllowed`     | 403    | Create, under `EVENT_CREATION=clientMembers`, by an account with no client                                                          |
| `client.notFound`              | 404    | Create, naming a client that is not the caller's, or not saying which of several                                                    |
| `client.ceilingReached`        | 409    | Create, when the client has used its events (`details.ceiling`: `events` or `eventsPerPeriod`)                                      |
| `event.immutable`              | 409    | Rename, settings or schedule on an `archived` event                                                                                 |
| `event.illegalTransition`      | 409    | A status change the lifecycle does not allow                                                                                        |
| `event.scheduleInPast`         | 400    | A scheduled instant whose minute has already gone by                                                                                |
| `event.scheduleOutOfOrder`     | 400    | A scheduled closing at or before the scheduled opening                                                                              |
| `event.notModeratable`         | 409    | A single or bulk decision on an `archived` event                                                                                    |
| `photo.illegalTransition`      | 409    | A decision the photo's status machine does not allow                                                                                |
| `moderation.statusChanged`     | 409    | A decision with `ifStatus` (an undo) on a photo that is no longer in that status; nothing changed                                   |
| `guest.notFound`               | 404    | Revoking a guest id that is not in this event                                                                                       |
| `membership.alreadyExists`     | 409    | Inviting someone who already moderates this event                                                                                   |
| `invitation.tooManyForAddress` | 429    | An address already written to five times in the last hour, by anybody                                                               |
| `membership.notFound`          | 404    | Revoking a membership that is not there                                                                                             |
| `membership.lastOwner`         | 409    | Revoking the only remaining owner                                                                                                   |
| `event.joinCodeExhausted`      | 500    | Creating an event or rotating its join code could not find a free code — a bug, not a client error                                  |
| `event.slugExhausted`          | 500    | `EVENT_SLUG_SUFFIX=random` could not find a free suffix — likewise                                                                  |
| `event.mediaPurgeFailed`       | 500    | A purge that could not remove the bytes; rows are left alone                                                                        |

### `GET /api/events`

**200** `{ "items": [ EventSummaryDto, … ] }`, every event the caller owns or moderates.
An empty dashboard is a 200 with an empty list — a 404 would make "no events yet" look
like a broken page on a host's first login.

```json
{
  "items": [
    {
      "id": "…",
      "slug": "camille-et-sacha",
      "name": "Camille & Sacha",
      "status": "live",
      "photoCount": 312,
      "pendingCount": 12,
      "publishedCount": 300,
      "guestCount": 74,
      "usedBytes": 1840293012,
      "createdAt": "2026-06-20T17:00:00.000Z",
      "startsAt": "2026-12-12T18:30:00.000Z",
      "scheduledOpenAt": "2026-12-12T16:00:00.000Z",
      "theme": {
        "accentHue": 345,
        "fonts": "serif",
        "frame": "round",
        "ambiance": "guinguette",
        "groundUrl": null
      },
      "role": "owner"
    }
  ]
}
```

A summary carries no join code and no settings. `GET /api/events/:slug` is where those
live, and it needs a role in the event to answer.

`scheduledOpenAt` is when the doors open by themselves (Réglages › Horaires), an ISO-8601 instant, likewise absent when none is set: the card dates itself with it when there is no printed start.

`startsAt` (spec 42) is the event's printed start, an ISO-8601 instant, **absent** (never `null`) when the host gave
none. `theme` is the event's look, in the shape of `POST /api/join` (§3): what the guest screens already receive, so
it is not private, and it lets each card of the dashboard wear its own ambiance as a preview. Its `groundUrl` is
**always `null` here**: a card paints no photograph.

`role` is **what the caller is in that event** (`owner` or `moderator`), the same word
`EventDto.role` carries. It is the caller's own membership of that event: another account's
membership of it, or the caller's of another event, never colours a row, and no event outside
the caller's own list appears whatever role is asked about. A row the caller reaches through
the `owner_id` column with no membership row (not something `POST /api/events` produces: it always
writes the owner's membership) is listed as the owner's, though the event's own routes decide by
membership alone and would answer it `404`. The console reads it to leave
out the lifecycle buttons (go live, close, archive) that a moderator's request would be
refused with `403 auth.forbidden`; the server still decides every one of those requests.

`suspended` is `true` while the client that owns the event is suspended, and **absent** otherwise. The event's
`EventDto` carries it too. The console reads it to say so. It leaves out the lifecycle buttons, the join code, the queue, the wall and its
remote, and from the event's menu the pages whose reads are refused (guestbook, announcements, challenge,
invitations, best-of, photo book, share, figures) as well as, unless the client is being offboarded, the album
download. Other pages may still show a control the server refuses: it decides every one of those requests.

`usedBytes` is **the same sum the upload paths enforce the event's quota against**:
photographs of every status **plus** the staged sources of clips still waiting to be
transcoded (`reserved`, `queued`, `running`; a `done` or `failed` clip holds no bytes). It
used to count photographs alone, so a host could be shown room that an upload then
refused as full. The same number appears in every `EventDto`.

### `POST /api/events`

The request body — and `template` is the one field here that is **not** echoed back, for
the reason below:

```json
{
  "name": "Camille & Sacha",
  "slug": "camille-et-sacha",
  "startsAt": null,
  "quotaBytes": null,
  "template": "wedding",
  "ambiance": "veillee",
  "wallLanguage": "fr"
}
```

`slug` is optional and derived from `name` when absent, by the same function the UI
previews with — a second implementation in the client is how "the slug I saw is not the
slug I got" happens. `startsAt` is an ISO-8601 string or `null`; `quotaBytes` is a
positive integer or `null`, and `null` or absent takes the configured default. **201**
with the full event including its join code.

Two optional fields go with `startsAt` (spec 54). `startTimeKnown` is a boolean, **absent meaning `true`**:
`startsAt` is kept as sent. With `false` only its day is kept, stored at noon where the party is. `timeZone` is the venue's `UTC` or `Area/Location` IANA identifier
(`400 guestInvite.badTimeZone`), absent meaning `Europe/Paris`.

An explicit `quotaBytes` is bounded by `MAX_EVENT_QUOTA_BYTES` (roadmap §10.5 / G3-02),
the box-wide ceiling nobody's request may cross: above it, refused with
**400 `event.quotaAboveCeiling {maxBytes}`**, never silently reduced to the ceiling. A
box that never set `MAX_EVENT_QUOTA_BYTES` has none, which is every self-hosted
install's behaviour before this existed. For an event that belongs to a client the bound is the
**smaller** of that and the client's `max_event_quota_bytes`, and `maxBytes` names the one that applied;
a request that names **no** quota is given the client's ceiling when that is below the box default,
rather than refused — an event created with no opinion has nothing for a refusal to correct.

`wallLanguage` is optional, one of `"fr" | "de" | "en" | "es" | "it" | "nl" | "pt"`, and absent means
French. The host console sends the language its operator is reading at that moment, which
is the only signal anybody has about a screen nobody will be holding — and it is a
**snapshot**: nothing re-reads that preference afterwards, so a host who later switches
their own browser has not moved a projector in a room. `PATCH /settings` is where it
changes deliberately.

**Who may create, and the client an event belongs to (roadmap §10.2, P3-05 / G2-04).**
`EVENT_CREATION` is `anyAccount` (the default, and every box's behaviour before it existed:
any signed-in account, an invited moderator included) or `clientMembers`, which a box run
for other people sets and which **boot refuses unless `SITE_ADMIN=on`** (exit 78, roadmap
§10.9). Under `clientMembers` an account that belongs to no client is refused
**403 `event.creationNotAllowed`**, before the name or the slug is looked at, so a refused
account learns nothing about other tenants from a validation error or a slug collision. The
box's operator is allowed, and so is a member of a client.

The new event is attached to a client, fixed at creation:

- a member of **one** client: that client, with nothing to send;
- a member of **several**: the body must carry `"clientId"` (a uuid) naming one of theirs;
  without it, **404 `client.notFound`**;
- the operator: no client, unless they name one of their own (`clientId`) — their events are
  never counted against anybody's ceilings by default; an account with no client under
  `anyAccount`: no client either (`client_id` is null in storage, which is what every event
  on a box that never had clients has).

`clientId` is optional, and naming a client that is not the caller's — whether it exists or
not — is the same **404 `client.notFound`**, so the field is not a way to enumerate clients.
A value that is not a uuid is `400 request.invalid`. The id is **never echoed**: nothing in
the `EventDto` carries it.

The event, its owner's membership and — for a client's event — the client's creation counter
are written **in one transaction**. Two ceilings of the client are checked in that same
transaction: its events now, of every status (`max_events`), and the events it has created
this period (`max_events_per_period`). A creation they refuse is
**409 `client.ceilingReached`** with `details: { ceiling, used, max }`, and nothing is
written. The per-period counter **never decreases**: deleting an event
(`DELETE /api/events/:slug`) frees a slot of the first ceiling and none of the second, so
create, delete, recreate cannot walk around it. The other
§10.5 ceilings are enforced on every write path:

- **What the event is made with** (roadmap §10.5 / G2-05). Reductions, never refusals, because an
  event being created has no value the host chose to override: `settings.retentionDays` is
  **clamped** to the client's `max_retention_days` — and "keep for ever" (`null`, the default,
  which no template turns off) **becomes the ceiling itself** — and `settings.allowClips` is
  switched **off** when the client has `clips_allowed = 0`. The host reads both back in the
  event's settings. An event with no client is made exactly as before: the template's retention,
  clips as the template says.
- **What it may become** — `PATCH /settings` and `POST /status`, below; **what it may hold** —
  uploads, §3; **what it keeps** — the retention purge, below.

On a box that sets `clientMembers`, an account can create an event once it belongs to a client: the operator
opens one (`POST /api/site/clients`, §1) and its owner accepts the invitation; the operator itself is exempt.

**The slug (roadmap G3-05 / P4-09, decision D-14).** Three environment variables govern
it, all backward-compatible by default:

- `EVENT_SLUG_SUFFIX` (`none` default, `random` on the hosted instance): when `random`, a
  derived slug (`slug` absent from the body) **always** carries a random six-character
  suffix, `camille-sacha-h7k2qm` — never only on a collision, which would prove the bare
  slug exists. `GET /api/about` publishes it as `features.slugSuffix`.
- `ALLOW_CUSTOM_SLUGS` (`true` default, `false` on the hosted instance): when `false`, a
  body that sends a well-formed `slug` is refused with `400 event.customSlugNotAllowed`,
  rather than the field being silently dropped. A malformed `slug` — wrong shape or
  length — never reaches that check: the shared `slug` schema in
  `requestSchemas.ts` validates it first, regardless of this flag, and answers
  `400 request.invalid` instead. `GET /api/about` publishes it as `features.customSlugs`,
  and the creation form offers no address field while it is `false`.
- A slug collision — custom or derived — is always `409 event.slugUnavailable`, with
  **no slug in the response**. This replaces `event.slugTaken`, which echoed the
  computed slug back and so let a caller who only ever sent a free-text `name` learn
  another tenant's literal, already-normalised address.

**The join code.** `JOIN_CODE_LENGTH` (6 to 10, default 6) sets how many characters a
newly minted code has; an existing event's code keeps whatever length it was minted
with.

**The creation limit.** Beyond `EVENT_CREATION_RATE_LIMIT_PER_HOUR` (default 20)
creations from one **account** in an hour, `429 event.creationRateLimited`. See §1's
rate limit table.

**Errors** — `409 event.slugUnavailable`, `400 event.customSlugNotAllowed`,
`429 event.creationRateLimited`, `400 eventName.*`, `400 slug.*`,
`400 event.quotaAboveCeiling {maxBytes}` for a `quotaBytes` above `MAX_EVENT_QUOTA_BYTES`,
`403 event.creationNotAllowed` under `EVENT_CREATION=clientMembers`,
`404 client.notFound`, `409 client.ceilingReached {ceiling, used, max}`,
`400 request.invalid` for a language outside the seven or a `clientId` that is not a uuid.
A quota above a **client's** `max_event_quota_bytes` is the same `400 event.quotaAboveCeiling`, with
`maxBytes` naming the smaller bound.

#### `ambiance` — the look the event starts in

One of the drawn ambiances (`THEME_AMBIANCES` without `custom`), optional. The create form offers the ones
that are in season (Noël, Nouvel An, Saint-Valentin, Halloween) under the templates. It is applied **after**
`template` and replaces nothing of it but its `theme.ambiance`: the template's accent hue, fonts and frame
stay, so the event is made in one request with the right theme. Absent keeps the template's ambiance, or the
product's. Like `template` it is **not nullable** (`"ambiance": null` is `400 request.invalid`), a name
outside the vocabulary is the same refusal, and so is `custom`: that ambiance needs its own object, which
only its page makes (`PATCH /settings`). Nothing stores that it was chosen at creation, and the response has
no `ambiance` key beside `settings.theme.ambiance`.

#### `template` — what the settings start from

`"wedding" | "birthday" | "conference" | "party" | "disposable"`, optional. Absent means the product
defaults, which is what every event created before this field existed has. Unlike
`startsAt` and `quotaBytes` it is **not nullable**: there is no "no template" value to
send, only the absence of one, and `"template": null` is `400 request.invalid` like any
other unexpected shape. A name outside the five is the same refusal — no error code of its
own, because an unknown enum value already has one.

**The template is applied once and then does not exist.** The response carries the
settings it produced and no `template` key, nothing stores which template an event came
from, and no later request re-applies one. That is the design rather than an omission: a
host who picks `wedding` and then changes `moderation` on the settings page has changed
their event, not departed from something that will argue back. `src/domain/events/eventTemplate.ts`
holds the reasoning and the alternative it rejects.

What each one sets — and it sets **only** these, leaving every other setting at its
default:

| Template     | Changes                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `wedding`    | `guestSelfDeleteGraceSeconds: 3600`, `retentionDays: 365`, `guestbookVoice: { enabled: true }`, theme rose / serif / round                                                                                                                                                                                                                                                                       |
| `birthday`   | `moderation: "auto"`, `retentionDays: 90`, theme violet / sans / round                                                                                                                                                                                                                                                                                                                           |
| `conference` | `allowClips: false`, `retentionDays: 30`, `maxPhotosPerGuest: 25`, theme azure / sans / square                                                                                                                                                                                                                                                                                                   |
| `party`      | `moderation: "auto"`, `retentionDays: 30`, theme teal / sans / soft                                                                                                                                                                                                                                                                                                                              |
| `disposable` | the disposable camera (spec 23): `moderation: "auto"`, `allowClips: false`, `allowGuestSelfDelete: false`, `maxPhotosPerGuest: 27`, `retentionDays: 90`, `reveal: { "enabled": true, "film": true }` (no hour: the host reveals with the button), `guestbookVoice: { "enabled": true, "sealed": true }` (the voices open at the reveal), theme violet / sans / square on the Guinguette ambiance |

Nothing here restates a default, which is why `wedding` and `conference` say nothing about
`moderation`: `manual` is already the default and both want it. `guestbookVoice` is a **patch of its
own** (the group is merged key by key): the wedding turns on the one switch it changes and says nothing of
`sealed`, which is the couple's choice and not a preset. Only the wedding and the disposable camera turn voice messages on (the second also keeps them secret, see `guestbookVoice`): an open
microphone in a room of colleagues is a privacy risk with no gain, and a wedding keeps `moderation: "manual"`,
so every voice is a decision of the host who asked for it. Every accent is one of the
four hues the console's picker names, so the settings page can show a host what their own
event is set to — and every one passes the legibility rule in §8, asserted rather than
assumed.

Two of these values are worth reading twice before copying them into a client.

`retentionDays` is a **deletion**, and its clock starts at `closedAt` rather than at
creation: `Event.expiresAt` answers `null` until the event is closed, so a template's
retention is inert on an event the host never closes and a real countdown on one they
close that night. When it passes, `purgeExpiredEvents` removes the media tree and the
event row. Nothing in the product notifies anybody beforehand, so a client that surfaces
these templates must say what the number does rather than printing the duration alone.

`moderation: "auto"` publishes without review, and that covers **clips as well as
photographs** — `transcodeNextClip` stamps a finished clip with an `automatic` reviewer
under `auto` exactly as photo ingest does, and `birthday` and `party` leave `allowClips` alone (`disposable` turns it off). The
console discloses this on the three cards that set it, in the same words the settings page
uses when a host selects `auto` there.

There is no `layout` in this table although the roadmap entry names one: no event stores a
wall layout at all, here or anywhere (§8).

### `POST /api/events/:slug/duplicate` — start a new event from one of your own

**`owner`** of the source. The new event is an ordinary draft, made as `POST /api/events` makes one (its own slug, its own
join code, the caller as owner, the same client, ceilings, per-hour limit and `EVENT_CREATION` policy), but its settings start
from the source's instead of a template's.

```json
{
  "name": "Noces de Jade, la suite",
  "slug": "noces-2",
  "startsAt": "2027-06-12T16:00:00.000Z"
}
```

Only `name` is required; `slug`, `startsAt` and `startTimeKnown` mean what they mean on create, and `timeZone` absent takes
the source's. Anything else is **400 `request.invalid`**
(the body is strict: no `template`, `ambiance`, `clientId` or language, the copy takes the source's). **201** answers the new event as
create does, with `role: "owner"`.

**What is carried**: the look (theme, custom ambiance included), moderation and retention, the wall's layout and rules, the
missions, the guestbook and voice messages, the disposable camera (without its reveal instant), the welcome message, the
logo and the venue photo (the bytes are copied under the new event), the invitation's practical information and its RSVP
questions (switched off, with a new token), and the menu (spec 52, switch included).

**What is not**: photographs, guests, replies, share links and tokens, moderators, the Telegram connection (`allowTelegram`
starts off), and every instant (`reveal.at`, `guestbookVoice.opensAtMs`, `wall.mixedAnchorMs`, the dates).

**Errors** — `404 event.notFound` for an unknown event **and** for one the caller has no role on (the same answer, so the
route is no oracle), `403 forbidden` for a moderator, `404` for a taken-down event and `403 client.suspended` for a suspended
client (as any write), `409 client.ceilingReached`, `409 event.slugUnavailable`, `400 event.customSlugNotAllowed`,
`400 eventName.*` / `slug.*`, `429 event.creationRateLimited` (the create bucket), and `500 event.duplicateFailed` when
the copy of a file or of a row failed: whatever was made is then removed (the event row and its media directory) and nothing
is left, but the attempt has spent one creation of the hour. The removal is best effort: if it fails too (it is
logged), a half-copied draft stays in the host's list and can be deleted like any event.

### `PATCH /api/events/:slug/date` — the event's date (spec 54)

**`owner`** or co-host (`manageEvent`), CSRF, strict body, **all four keys required**:

```json
{
  "startsAt": "2027-06-12T18:00:00+02:00",
  "startTimeKnown": true,
  "timeZone": "Europe/Paris",
  "endsAt": null
}
```

`200` answers the full event. `startsAt: null` removes the date. With `startTimeKnown: false` only the day of `startsAt` in
`timeZone` is kept (stored at noon there) and there is no end. The end is taken as written.

**Errors**: `400 guestInvite.startsAtInvalid` / `endsAtInvalid` (ISO 8601 **with** an offset, years 2000 to 2100),
`guestInvite.badTimeZone`, `guestInvite.timeZoneRequired` (a start needs a zone), `guestInvite.endNeedsStart`,
`event.endNeedsTime` (an end needs a known hour), `guestInvite.endBeforeStart`, `guestInvite.tooLong` (7 days),
`guestInvite.needsDate` (an invitation that is switched on cannot lose its date), `409 event.immutable` (archived),
`403 client.suspended`, `404 event.notFound`.

A save that changes nothing writes and audits nothing. Otherwise: audit `event.dateSaved` (no content), the invitation's
change tracking (spec 45: guests who replied are told of another day or hour; **removing only the hour tells nobody**, and putting back the hour they were last told tells nobody either), and
the signal `event.settingsChanged`. Nothing else moves: the scheduled opening, the reveal and the reply deadline stay.
Guest replies and households are kept at least 60 days after the date was last saved, except for a closed event: they
still go 30 days after it closed.

`GET /api/events/:slug/date/notice` (same roles, `no-store`) takes the date about to be saved in its query
(`startTimeKnown=true|false`, and `startsAt`, `timeZone` when there is one) and answers
`{ "willMail": 12, "reason": null, "sendsAt": null }`: how many guests saving it would mail, and from when if later than
the usual two hours (the one mail a day, or the quiet hours). Never an address. At `willMail: 0`, `reason` says why:
`needsDate` (the invitation is on: the save would be refused), `noRelay`, `inviteOff`, `cancelled`, `mailsOff`,
`unchanged` (nothing the guests were not already told), `noAddress`, `capReached` (three per event already sent),
`past` (the new start is behind us) or `tooClose` (the evening begins before the mail could leave). The answer is
judged against the details last mailed, not the date saved: a change still pending is still announced, and a date put
back to what the guests know announces nothing.

### `GET /api/events/:slug` — the event

The shape every route in the table that answers `200` returns.

```json
{
  "id": "…",
  "slug": "camille-et-sacha",
  "name": "Camille & Sacha",
  "status": "live",
  "photoCount": 312,
  "pendingCount": 12,
  "publishedCount": 300,
  "guestCount": 74,
  "usedBytes": 1840293012,
  "createdAt": "2026-06-20T17:00:00.000Z",
  "joinCode": "H7K2QM",
  "joinUrl": "https://photos.example/join/H7K2QM",
  "quotaBytes": 21474836480,
  "purge": {
    "at": null,
    "notice": null,
    "offboarding": false,
    "serverNowMs": 1782000000000
  },
  "settings": {
    "moderation": "manual",
    "allowCaptions": true,
    "allowReactions": true,
    "allowClips": true,
    "allowTelegram": false,
    "allowGuestbook": false,
    "allowGuestSave": true,
    "guestbookOnWall": true,
    "guestbookVoice": { "enabled": false, "sealed": false, "opensAtMs": null },
    "allowGuestSelfDelete": true,
    "guestSelfDeleteGraceSeconds": 900,
    "retentionDays": 30,
    "maxPhotosPerGuest": null,
    "theme": {
      "accentHue": 305,
      "fonts": "sans",
      "frame": "soft"
    },
    "wallLanguage": "fr"
  },
  "startsAt": null,
  "endsAt": null,
  "timeZone": null,
  "startTimeKnown": false,
  "closedAt": null,
  "scheduledOpenAt": null,
  "scheduledCloseAt": null,
  "scheduleDiscardedAt": null,
  "reveal": {
    "enabled": false,
    "revealed": true,
    "atMs": null,
    "serverNowMs": 1782000000000,
    "film": false,
    "readyCount": null
  },
  "role": "owner"
}
```

`reveal` is the reveal gate of the disposable-camera mode (spec 23) as the host's console reads it: the block of `GET
/wall` (see there), built by the same presenter from one read of the server's clock. The console draws its band from it
and counts down against `serverNowMs`, never the laptop's. `readyCount` is the published photographs the gate holds back,
read **only** while the evening is held (mode on, not yet revealed) and `null` otherwise; the photographs waiting for a
decision are `pendingCount`, which stay hidden after the reveal. Every answer that carries an event carries it, so
`POST .../reveal` and `PATCH .../settings` hand the console the new state.

`publishedCount` is the photographs a shared gallery shows (status `published`, not taken down, no rehearsal photo): `photoCount`
also counts the pending, rejected and hidden ones. The console's "send the album" card reads it.

**One date per event** (spec 54): `startsAt`, `endsAt`, `timeZone` and `startTimeKnown`, saved by
`PATCH /api/events/:slug/date` and read by the dashboard, the wall, the invitation and its mails. Every day is the day **in
`timeZone`**, never the reader's; wherever another answer carries `startsAt` (the list, the wall, the gallery, the public
page), `timeZone` comes beside it (`Europe/Paris` when none is stored). With `startTimeKnown: false`, `startsAt` only names
the day: show no hour. `scheduledOpenAt` and `scheduledCloseAt` are the automatic lifecycle, a separate thing that does not
follow the date: an event with a `startsAt` and no `scheduledOpenAt` opens when the host presses the button.

`joinUrl` is built server-side from `PUBLIC_URL` so the QR code and the printed card
cannot disagree — 1.0's central defect was exactly two client-side spellings of one link.
`role` is the **caller's** role in this event, not a property of the event. The four
counts are those of **this** event (one read, `getEventView`): the same four numbers its
row on `GET /api/events` carries, and not a read of the caller's whole dashboard.

**`quotaBytes` is the quota the event's uploads are judged against**, not the number it was created
with (G2-16): the stored quota, lowered to the client's `max_event_quota_bytes` when that is smaller, as
`Event.effectiveQuotaBytes` computes it for every write path. An operator can lower the ceiling after an
event was created, and a meter drawn against the stored number would promise room the box refuses. For an
event with no client — every event on a box without clients — it is the stored quota exactly as before.
`liveWindowEnd` (an ISO-8601 instant) is the end of the event's live window, `opened_at + max_live_days`;
it is **absent**, not `null`, when there is none to announce (no client, no `max_live_days`, an event that
has never opened), so a box without clients answers byte for byte as it did.

**`purge` (spec 22) is when the album will be deleted**, on the host's answer and on no other: not on a
guest's, not on the public view, not on `/wall` (a test fails the build if another shape declares it).
`at` is an ISO-8601 instant, the date the retention sweep acts on (`purgeDeadline`: the earliest of the host's
retention, the client's ceilings and an offboarding's `purge_after`), and **`null`** when the album is not on
a clock: the event is not closed yet, or it is kept until a person deletes it. `notice` is the threshold of the
last warning e-mail sent to the owners (`14`, `3` or `1` day(s) before), or `null` when none was sent (and always
when `at` is `null`). It says **nothing** about the operator's hold on a purge (`purge_held_at`): that is invisible to
a host, who may be the person concerned, and `at` is shown whether or not the album is held. `offboarding` is `true`
when the event's client is being offboarded (it has a `purge_after`): the console then shows the deletion band from
the first day, however far `at` is, and `false` otherwise. `serverNowMs` is the
server's clock when it answered, in milliseconds: the console counts `at` down against it (the offset between the two
clocks, as for the timed challenge), so a phone with the wrong time does not misstate the day. Every route that
answers with this event carries it.

**`purge.voices` (spec 25)** is `{ "secret": n, "pending": n }`, **`{ 0, 0 }` except in the last week** before `at`: the
number of `ready` recordings that would be deleted still kept secret (published, never listened to), and the number waiting
for a decision, which will not be in the album (only a published recording is). The wedding model turns the voices on with a
manual moderation, so an undecided lot would otherwise be lost in silence. `secret` is a safety net: a purge date exists only for a
closed or archived event, which is when the secret is lifted. The guestbook is read only inside that week.

### `PATCH /api/events/:slug`

```json
{ "name": "Camille & Sacha" }
```

Rename. **200** with the event. **Errors** — `409 event.immutable` on an archived event,
`400 eventName.empty`, `400 eventName.tooShort`, `400 eventName.tooLong`,
`400 eventName.malformed` (a name with no letter or digit in it at all).

### `PUT /api/events/:slug/venue-photo` and `DELETE`

The host's own photograph of their venue, which replaces the bundled ground of an ambiance
(every ambiance paints a photograph; ADR 0010, decision 11). **Owner only**, as
`PATCH /settings` is: `401 auth.required`, `404 event.notFound` for a caller with no part in the
event, `403 auth.forbidden` for its moderator, and `403 client.suspended` on a frozen client.
All of it is decided before a byte is buffered.

`PUT` takes `multipart/form-data` with **one** file part named `photo` and no text part. The format
is identified from the bytes: the part's filename and `Content-Type` are never read. It answers
the full event, whose `settings.theme.groundUrl` is now the photograph's URL.

| Status | `error.code`                                                     | When                                                                                                     |
| ------ | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 400    | `upload.noFiles`                                                 | no `photo` part                                                                                          |
| 400    | `image.unsupportedFormat` \| `image.corrupt` \| `image.animated` | the bytes are not one still image the pipeline reads                                                     |
| 413    | `upload.tooLarge`                                                | above `MAX_UPLOAD_BYTES`, cut off at the byte that crosses it                                            |
| 413    | `photo.pixelBudgetExceeded` \| `venuePhoto.tooLarge`             | header pixels over `MAX_IMAGE_PIXELS`; rendered file over 1 MiB                                          |
| 429    | `rate.limited`                                                   | more than ten uploads an hour from one account (`VENUE_PHOTO_RATE_LIMIT_PER_HOUR`)                       |
| 429    | `upload.busy`                                                    | the brand uploads' slots are taken (`Retry-After: 2`; retry at once)                                     |
| 408    | `upload.timedOut`                                                | the body did not arrive within `UPLOAD_BODY_TIMEOUT_SECONDS`, or stopped arriving; the connection closes |
| 413    | `storage.boxFull`                                                | the disk guard, as for every upload                                                                      |

The stored file is the pipeline's output and never the upload: rotated upright, **every metadata
block stripped** (the GPS position of the venue included), resized to at most 1600 px on its long
side and re-encoded as WebP at quality 60. It is stored under the event, named by the SHA-256 of
those bytes. It is **not** counted against the event's byte quota (one file per event, replaced in
place, at most 1 MiB; docs/SECURITY.md says why). Replacing deletes the previous file; the same
bytes sent twice are one file. `event.settingsChanged` is published, so the wall refetches.

`DELETE` answers the full event with `groundUrl: null` and removes the file. It is **idempotent**:
removing what is not there is a `200` that changes nothing.

### `GET /api/events/:slug/venue-photo/:hash`

The bytes, served through the application like every other media (never `express.static`).
`:hash` is the 64-hex digest in `theme.groundUrl`, and the event's settings must name **that
digest** — a replaced or removed photograph is a `404` at once, not when its file is collected.
Readable by whoever may already see the event's wall: the projector with no credential and a
guest while the event serves its wall (`live` or `closed`, and its client is not suspended), and
a moderator or owner **at any time**, so a host sees what they uploaded on a draft.

`Content-Type: image/webp`, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline`, a strong
`ETag`, `Cache-Control: private, max-age=31536000, immutable` (safe: the name is the content),
and `Range` is honoured (`206`, `416`) by the same code as a photograph's. **Every refusal is the
same `404 venuePhoto.notFound`**: an unknown slug, a malformed digest, another event's digest and a
draft are indistinguishable, so the route is not an oracle for which events or digests exist.

### `PUT /api/events/:slug/logo` and `DELETE`

The host's logo (spec 03), shown on the guests' join page and on the empty wall. **Owner only**, with
the venue photograph's answers: `401 auth.required`, `404 event.notFound`, `403 auth.forbidden` for a
moderator, `403 client.suspended`, `409 event.immutable` on an archived event. All of it is decided
before a byte is buffered.

`PUT` takes `multipart/form-data` with **one** file part named `file` and no text part. **PNG, JPEG
or WebP only**, identified from the bytes (the filename and `Content-Type` are never read): an SVG,
an AVIF, a HEIF or a GIF is `400 image.unsupportedFormat`. It answers the full event, whose
`brand.logoUrl` is now the logo's URL.

| Status | `error.code`                | When                                                                                       |
| ------ | --------------------------- | ------------------------------------------------------------------------------------------ |
| 400    | `upload.noFiles`            | no `file` part                                                                             |
| 400    | `image.unsupportedFormat`   | `image.corrupt`                                                                            | `image.animated`                                                  | not one still PNG, JPEG or WebP |
| 413    | `upload.tooLarge`           | above `MAX_UPLOAD_BYTES` on the wire (25 MB by default), the venue photograph's ceiling    |
| 413    | `photo.pixelBudgetExceeded` | `logo.tooLarge`                                                                            | header pixels over `MAX_IMAGE_PIXELS`; rendered file over 256 KiB |
| 413    | `storage.boxFull`           | the disk guard                                                                             |
| 429    | `rate.limited`              | more than ten logos an hour from one account (its own counter; `LOGO_RATE_LIMIT_PER_HOUR`) |
| 429    | `upload.busy`               | the brand uploads' slots are taken (`Retry-After: 2`)                                      |
| 408    | `upload.timedOut`           | the body did not arrive in time, or stopped arriving (§1)                                  |
| 500    | `logo.saveFailed`           | `photo.mediaWriteFailed`                                                                   | a failed save; **also** `PUT` and `DELETE` under a purge hold     |

The stored file is the pipeline's output: rotated upright, **every metadata block stripped**, at most
640 by 320 (never enlarged) and re-encoded as WebP at quality 85 **with its transparency kept**, named
by the SHA-256 of those bytes under the event. Not counted against the byte quota (one file per
event, at most 256 KiB). `event.settingsChanged` is published. `DELETE` answers the full event with
`logoUrl: null` and is **idempotent**.

`logo` is **not** a settings key: `PATCH /settings` answers `400` for it, and a `brand` key in its body
is read and ignored.

### `GET /api/events/:slug/logo/:hash`

The venue photograph's route, for the logo: the bytes, through the application, readable by the
projector and a guest while the event serves its wall and by a moderator at any time, only for the
digest the event's settings name right now. `Content-Type: image/webp`, `nosniff`, `inline`, ETag
`"<hash>-logo"`, `Cache-Control: private, max-age=31536000, immutable`, `Range` honoured. **Every
refusal is the same `404 logo.notFound`**, including a masked event and a suspended client.

### `PATCH /api/events/:slug/settings`

A **partial** update. Every field is optional, and an absent key means "leave it alone" —
which is a different intent from `null`, and the two are kept apart all the way to the
domain. `retentionDays: null` clears retention; `retentionDays` absent does not touch it.

```json
{
  "moderation": "manual",
  "allowCaptions": true,
  "allowReactions": true,
  "allowClips": true,
  "allowGuestbook": false,
  "allowGuestSave": true,
  "guestbookOnWall": true,
  "guestbookVoice": { "enabled": true, "sealed": false },
  "allowGuestSelfDelete": true,
  "guestSelfDeleteGraceSeconds": 900,
  "retentionDays": 30,
  "maxPhotosPerGuest": 20,
  "theme": {
    "accentHue": 345,
    "fonts": "serif",
    "frame": "round"
  },
  "wallLanguage": "de",
  "wall": { "layout": "mosaic" }
}
```

| Field                         | Accepted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `moderation`                  | `manual` \| `auto`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `allowCaptions`               | boolean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `allowReactions`              | boolean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `allowClips`                  | boolean — see below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `allowTelegram`               | boolean — the host's switch over a Telegram group sending its photographs and films to the event (spec 27); **off** for every event, new or existing. Switching it **on** for a client whose plan does not include messaging channels (`channels_allowed = 0`) is `400 client.channelsNotAllowed`. It does nothing on a box with no bot token                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `guestSignupInvite`           | boolean — the host's switch over the "Create your wall" line on the shared album, the invitation page and the guest feed; **on** for a new event and for every event that predates it (migration 055 changes no row: an absent key reads as on). It has an effect only on a box whose `SIGNUP` is not `off`; the web hides the switch there                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `allowGuestSave`              | boolean — the host's switch over guests saving another guest's photograph from the feed (spec 24); on for a new event, off for an event that predates it; the Conference template sets it off                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `allowGuestbook`              | boolean — the host's switch over written guestbook messages (spec 01); off for an event that predates it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `guestbookOnWall`             | boolean — whether published messages appear on the projected wall (spec 01)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `guestbookVoice`              | object, **strict and partial**, merged **key by key** into the stored group (like `wall`, never replaced whole) (spec 25): `enabled` (boolean, **off** when never set, for an existing event: an upgrade does not open a microphone on a room whose host was never asked; the Wedding template turns it on), `sealed` (boolean, off: nobody listens before the end of the evening or `opensAtMs`) and `opensAtMs` (integer instant in milliseconds, or `null` for "when the event ends"). `enabled` has an effect only while `allowGuestbook` is on. An unknown key is **400** `request.invalid`. **An opening time that has already passed cannot be moved into the future or cleared**: the secret is lifted for good (**409** `eventSettings.voiceOpenDone`); one still in the future moves freely, and a time that is not finite is **400** `eventSettings.voiceOpensAtInvalid`. `GET` answers the whole group in `settings.guestbookVoice`. The owner alone writes it, like every setting; lifting the secret now is `POST …/guestbook/voice/open` |
| `allowGuestSelfDelete`        | boolean                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `guestSelfDeleteGraceSeconds` | integer 0..86400                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `retentionDays`               | integer 1..3650, or `null` for "keep"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `maxPhotosPerGuest`           | integer 1..10000, or `null` for "no cap"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `theme`                       | object — all five keys required, plus `custom` when the ambiance is `custom`, see below; `groundUrl` is **read and ignored** (it is what `GET` answers, so a client echoing the theme back is not refused; it is set only by `PUT /venue-photo`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wallLanguage`                | `fr` \| `de` \| `en` \| `es` \| `it` \| `nl` \| `pt` — see below                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `wall`                        | object, **strict and partial**, merged **key by key** into the stored group (never replaced whole, unlike `theme`): `layout` is a layout name or `null` (nothing chosen for the event), `slideIntervalMs` is an integer 2000..600000 or `null` (8 s), `freshLane` (boolean, default true: a published photo takes the next slide) and `tilt` (boolean, default true: prints lean a few degrees), `momentEnabled` (boolean, default true; an event stored without it reads true: the ambiance's special moment may play). An unknown key is **400**; an interval outside the bounds is **400** `slideInterval.tooShort`                                                                                                                                                                                                                                                                                                                                                                                                                                  | `slideInterval.tooLong`. `GET` answers the whole group in `settings.wall` (spec 13). Spec 14 adds `qrVisible` (boolean), `qrScale` (number 0.8..1.5 on a 0.05 grid, 1 = today; **400** `eventSettings.wallQrScaleInvalid` otherwise) and `qrPlacement` (`bottom-end`, `bottom-start`, `top-end` or `top-start`; anything else is **400**), all optional; `qrOnly` (boolean, **on** when never set, for an existing event too) draws the spotlight's corner card as its QR alone; the other layouts keep their words. Spec 11 adds `souvenirCounter` and `newPhotoSignal` (booleans, **off** when never set, for an existing event and a new one alike: the counter « n souvenirs partagés » and the brief new-photo signal on the wall) **Mixed wall (spec 09)**: `mixedEnabled` (boolean, off), `mixedWallSeconds` (integer 30..3600, 180) and `mixedSlideshowSeconds` (integer 15..1800, 60); a duration outside the bounds is **400** `wallMixed.wallTooShort` / `wallTooLong` / `slideshowTooShort` / `slideshowTooLong`. The phase anchor is set by the server when the mode is turned on or a duration changes, is not a body key (**400**) and is not in `GET` |
| `reveal`                      | object, **strict and partial**, merged **key by key** (spec 23): `enabled` (boolean, off), `at` (an instant with its offset, or `null` to reveal with the button) and `film` (boolean, off). **A future hour only**: an hour that has gone by is **400** `eventSettings.revealInPast`; **one way**: once the hour has gone by it cannot be moved to the future or cleared, **409** `eventSettings.revealDone` (the mode can still be switched off, and the same form sent back with the hour it already holds passes); an unreadable instant is **400** `eventSettings.revealInstantInvalid`; an unknown key is **400**. `GET` answers the whole group in `settings.reveal` (`at` as ISO 8601). An event that predates it reads `{ enabled: false, at: null, film: false }`: no migration                                                                                                                                                                                                                                                               |
| `welcomeMessage`              | string up to 280 code points and 4 lines, or `null` to clear; absent leaves it alone. Cleaned by the server; **400** `eventSettings.welcomeInvalid`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `welcomeTooLong`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | `welcomeTooManyLines`. Changing it under a purge hold is **500** `eventSettings.saveFailed`. `brand` (what `GET` answers) is **read and ignored**. |

**A client's ceilings (roadmap §10.5 / G2-05).** For an event that belongs to a client, an edit is
**refused** where creation reduces — shortening what a host just typed would tell them they got
what they asked for:

- `retentionDays` above the client's `max_retention_days`, or `null` ("keep for ever") while one
  exists: **400 `client.retentionAboveCeiling {maxDays}`**;
- `allowClips: true` while the client has `clips_allowed = 0`: **400 `client.clipsNotAllowed`**.

Only what a save **changes** is asked. The settings form sends every field on every save, so a field
re-sent with the value the event already has is not a request: a host is not locked out of switching
moderation at the party because the operator lowered a ceiling since they chose their retention (the
purge already honours the lower number, and a clip is refused at upload). Going **to** a value the
ceiling does not allow is refused. An archived event still answers `409 event.immutable` first. Nothing is stored or announced for
a refused patch. An event with no client is not asked anything.

`allowClips` is `true` for an event **created** after video shipped and `false` for one
that existed before it. The two are deliberately different: an event created today is
written with the field, while one whose settings predate it belongs to a host who was
never asked — and a deploy must not start accepting 80 MB uploads on a wedding that is
live at that moment.

The host-facing switch is the "Autoriser les vidéos" checkbox on the event settings page.
It matters more than it looks: the persistence fallback reads `false` for every event
stored before the deploy, so without it video would be unreachable on exactly the events
the feature exists for. Note also that the first save of **any** setting on such an event
writes `allowClips: false` into its blob, after which it is indistinguishable from a host
who chose no — which is why the checkbox ships in the same form as every other setting
rather than behind one of its own.

#### `brand` — the host's words to their guests (spec 03)

`brand: { welcomeMessage: string | null, logoUrl: string | null }` is on `PublicEventDto` (the join response), on the wall response, on `GET /events/:slug/photos/mine` (read per request, so a guest sees a message changed after they joined on their next open) and, for the host, inside `settings`. It is **content**: shown as written and never translated. It is absent from the shared gallery. A client may send it back inside `settings`; the server ignores it, and the message is written only by the top-level `welcomeMessage` key.

#### `wallLanguage` — what language the room's screen speaks

One of `"fr" | "de" | "en" | "es" | "it" | "nl" | "pt"`, a partial update like every field above it
except `theme`: absent leaves it alone. Defaulted at creation to the language the host
was reading (`POST /api/events`), and never re-read from anybody's preference afterwards.

It reaches **one surface**. The guest's phone and the host's own console each negotiate
their own language from the browser and ignore this entirely, which is what makes a French
host running an English-speaking conference representable: they set the wall to English,
write their prompts in English, and go on reading their console in French.

It is deliberately **not** a statement about what language the event's _content_ is in. A
caption is written by whichever guest wrote it, and two hundred guests do not share a
language even when the host does, so no single field could be true about them — and a
field that claimed to would be the thing a later change built a translation of a guest's
caption on. Event names, captions, display names and mission prompts are shown exactly as
typed, on every surface, in every language.

A value outside the five is `400 request.invalid`, and that refusal is load-bearing rather
than tidy: the client resolves this tag against its own copy table, so a tag it has no
words for would put a projector on the fallback language for eight hours while the settings
page showed the host the tag they chose.

#### `theme` — how the event looks

```
{ "accentHue": 0..359, "fonts": "sans" | "serif",
  "frame": "soft" | "square" | "round", "ambiance": "…" }
```

The one field here that is **not** a partial update: absent leaves the theme alone, but a
`theme` that is present must carry all its keys (`accentHue`, `fonts`, `frame`, `ambiance`), and anything else is
`400 request.invalid`. They are one decision made on one form — the same argument
`PATCH /schedule` makes about its two instants — and the legibility rule below judges them
together, so merging half a theme into a stored one would produce a palette nobody chose.

**`material` is retired (ADR 0012).** The liquid-glass material and its host setting are gone, so
the key is no longer part of the theme: nothing emits it, `GET` answers no `material`, and no
route forwards it. It is still **accepted and ignored** on `PATCH`, with `"glass"` or `"plain"`,
because a tab left open across the deploy still sends it and must not be answered
`400 request.invalid`; any other value for it is refused as before. The same goes for the
photograph's `groundUrl`. Stored rows that still carry a `material` key are read as if it were
absent, whatever it holds, and the next save drops it. There is no migration.

`ambiance` (ADR 0010) is one of
`guinguette | riviera | champs | bivouac | cabaret | noces | veillee | flocons | minuit | champagne | billetdoux | sortilege | custom`,
and, like the other keys, is required (a request without it is `400 request.invalid`).

**`custom`, « Sur mesure » (ADR 0011).** `ambiance: "custom"` carries a sixth key, an object:

```
"custom": { "ground": "light" | "dark", "groundHue": 0..359,
            "faces": "guinguette" | "riviera" | "champs" | "bivouac" | "cabaret" | "noces"
                     | "veillee" | "flocons" | "minuit" | "champagne" | "billetdoux" | "sortilege" }
```

It is **required when `ambiance` is `custom` and refused otherwise**: `400 eventTheme.customRequired`
for the first, `400 eventTheme.customNotAllowed {ambiance}` for the second, and
`400 eventTheme.customInvalid {min, max}` for a polarity, hue or faces the domain does not know.
The object is a strict one: an unknown key, a non-integer or out-of-range hue and `faces: "custom"`
are `400 request.invalid`. `groundHue` is an angle like `accentHue`; no colour crosses the wire,
and no legibility is judged here (every ground hue is proven by a test sweep, so the accent rule
below is the only one that applies). `GET` answers `theme.custom` only when the ambiance is
`custom`; otherwise the key is **absent**, never `null`. Switching to another ambiance means
sending the theme without `custom`.

`accentHue` is a **hue angle**, not a colour: the lightness and chroma are the design
system's and cannot be moved, which is the whole reason a host cannot make the wall
unreadable. No colour is ever sent or received by this API.

**Contrast is validated server-side against the token contract.** A hue is refused when
its ink fails 7:1 on the accent, when it fails 4.5:1 on the pressed state, or when it sits
within 30° of `--success`, `--danger` or `--warning` — at which point "press this" and
"that went wrong" read as one signal from the back of a room. The refusal names what was
broken; the host is told rather than silently moved to a colour they did not pick.

The console offers four named hues (violet 305, rose 345, azure 250, teal 195) and this
endpoint accepts any angle it can prove legible. The list is an affordance; the rule is
the guard.

The theme also rides on `POST /api/join` (§3), `GET /api/events/:slug/wall` (§4) and
`GET /api/events/:slug/photos/mine` (§3), so the guest's phone and the projector paint the right
colour on their first frame instead of repainting one round trip later, and a guest who joined
before a change learns of it on the next read.

**200** with the event. **Errors** — `409 event.immutable`,
`400 eventSettings.graceSecondsInvalid`, `400 eventSettings.retentionDaysInvalid`,
`400 eventSettings.maxPhotosPerGuestInvalid`, `400 eventTheme.accentHueInvalid`,
`400 eventTheme.accentUnreadable`, `400 eventTheme.accentTooCloseToStatus` (never for `ambiance: "custom"`, ADR 0011 decision 8),
`400 eventTheme.customRequired`, `400 eventTheme.customNotAllowed`, `400 eventTheme.customInvalid`,
`400 eventSettings.revealInPast`, `400 eventSettings.revealInstantInvalid`, `409 eventSettings.revealDone`.

There is no per-event wall `layout` here, and no API accepts one anywhere: the layout is
chosen at the screen — `?layout=` on the display URL, or the host's `L` key — and
nothing persists it (§2).

### `POST /api/events/:slug/reveal`

**`moderator`** (any moderator, or the owner; the owner alone changes the hour, in settings). "Révéler maintenant" on a
disposable-camera evening (spec 23): it writes **an hour that is now** (`reveal.at = the server's clock`) and nothing
else, announces `event.settingsChanged` and is **audited** (`event.revealed`, with the member who did it and the event's
client, no hour and no count). **No body**: the instant is the server's and a request cannot choose it. **No photograph
changes status**: what a moderator had not approved stays hidden, what one hid stays hidden; the reveal opens the public
door of the event, moderation stays the door of each photograph. The confirmation ("14 photos attendent encore une
décision") is the console's. It cannot be taken back.

**Idempotent**: an evening already revealed (the hour went by, the mode is off) answers **200** with the event as it is,
writes nothing, adds no audit line and keeps the hour the room was shown. **200** answers the event (`EventDto`, with
`settings.reveal`). **Errors** — `401 auth.required` (a guest's token is not a session), `404 event.notFound` (another
event's member, or none), `409 event.immutable` (archived), `403 client.suspended`.

### `POST /api/events/:slug/status`

```json
{ "status": "live" }
```

`status` ∈ `draft | live | closed | archived`. Which transitions are legal is the
aggregate's table, not a check in the handler, so the console and the projector cannot
hold two ideas of what `archived` means. **200** with the event.
**Errors** — `409 event.illegalTransition`; and, for an event that belongs to a client:
**403 `client.liveNotAllowed`** going live while the client has `live_allowed = 0` (quarantine, an
expired Pass), and **403 `client.liveWindowOver`** reopening a closed event once
`opened_at + max_live_days <= now`.

**The live window (roadmap §10.5 / G2-05).** `closed → live` is a legal transition and reopening clears
the closing instant, so without a bound a host pressing one button a month would keep a public wall and
its photographs for ever. The event records `opened_at` the **first** time it goes live — for every event,
with a client or without — and nothing moves it afterwards: a reopening inside the window does not
restart it. For a client's event, once `opened_at + max_live_days` has passed, going live is refused as
above, from this route **and** from a scheduled opening (reported `refused`; the schedule is discarded
and `scheduleDiscardedAt` says so). Closing and archiving are never refused. The schedule sweep also
**closes** a client's live event whose window has run out — closed, not archived: the album stays
readable and the host keeps the export — and the retention clock starts at that moment. The purge happens
at the latest at `opened_at + max_live_days + max_retention_days`, however many times the event was
reopened. A client's live event with no recorded opening (made live before `opened_at` existed) is given one
by the first sweep, counted from that pass. An event with no client has no window: it reopens whenever,
exactly as before.

**Retention under a ceiling.** For an event of a client with `max_retention_days`, the album is purged at
the earliest of the host's own retention and `max(closed_at + max_retention_days, retention_cap_since +
RETENTION_CAP_NOTICE_DAYS)` — so an event kept "for ever" is not kept for ever, and lowering a ceiling
never purges an album closed long ago the same night: an album **already closed when the ceiling was
lowered** is owed `RETENTION_CAP_NOTICE_DAYS` (30 by default) from that day, and one closed afterwards is
not — it was under the lower ceiling from its first day and is purged at `closed_at + max_retention_days`,
the number its guests were told. A `NULL` anywhere (no host retention, no ceiling, an event that
never opened) removes one candidate and never switches the others off.

### `PATCH /api/events/:slug/schedule`

```json
{
  "scheduledOpenAt": "2026-06-20T16:00:00.000Z",
  "scheduledCloseAt": "2026-06-21T00:00:00.000Z"
}
```

When the event opens and closes by itself. **Both keys are required**, and either may be
`null` — which is the one shape in this section that is not a partial update, and it is
deliberate: these two fields are read together on one form, and "open at 18:00" with
`scheduledCloseAt` absent could mean either "leave the closing alone" or "there is no
closing". `null` says "the host does this one by hand" with no second spelling.

**200** with the event. **Errors** — `409 event.immutable` on an archived event,
`400 event.scheduleInPast` for an instant that has already gone by,
`400 event.scheduleOutOfOrder` when the closing is at or before the opening,
`400 request.invalid` for a timestamp that is not ISO-8601 **with an offset**.

`event.scheduleInvalid` also exists in the domain, for an instant that is not a readable
date at all. **No request can produce it**: this route parses with zod first, so a
malformed timestamp is `400 request.invalid` before the aggregate sees it. It is a
defensive guard on the entity, kept because a domain factory does not trust its caller,
and it is listed here so its absence from a client's error handling is a decision rather
than an oversight.

**An instant that has already gone by is refused when it is set.** This is the most
likely mistake with this endpoint, not a corner case: it is 21:30, the party is running,
the host arms the closing, picks `02:00` and leaves the date on today. Accepting it would
end the evening within one sweep. The comparison is made **to the minute** — the minute
in progress is accepted, the one before it is not — so a client that sends the current
minute a few seconds after it began is not refused for being correct.

This does not contradict the missed-window behaviour below. That rule is about an instant
that _aged_ past while nothing was running; a stored instant is never re-validated. The
guard runs once, against the clock at the moment of the request.

**Timezone.** What is stored and what is sent are **instants**, in ISO-8601 with an
offset — `Z` or any other, so `2026-06-20T18:00:00+02:00` is accepted and normalised to
UTC on the way out. There is no per-event timezone and no wall-clock string on the wire: a
value such as `2026-06-20T18:00:00` with no offset is a `400`, because the server does not
know what time it is at the venue and must not guess. The admin console resolves the
host's local 18:00 against the **browser's** timezone before sending, and renders it back
the same way — the host's laptop is at the party, so 18:00 means 18:00 where the party is.
A host configuring an event from another timezone is setting their own local time, and
does the arithmetic themselves.

Two consequences of having no per-event timezone, stated so a client author is not
surprised by them. On the night the clocks go forward, a local time that does not exist
(02:30, where 02:00 becomes 03:00) resolves an hour later than it reads; on the night they
go back, a local time that happens twice resolves to the **first** occurrence. The console
does no special-casing, and an API client resolving its own wall-clock times will meet the
same two cases. The console's field also offers minutes only, so an instant set through
this endpoint with seconds on it reads back into that form truncated, and re-saving from
the form sends the truncated value.

**What the sweep does with them.** A background job (`SCHEDULE_SWEEP_INTERVAL_MINUTES`,
five minutes by default, `off` to disable) opens the events whose `scheduledOpenAt` has
passed and closes the ones whose `scheduledCloseAt` has passed. Three properties are part
of the contract:

- **The instants are deadlines, not appointments.** If the server was down at 18:00 the
  event opens at the next sweep, not never. The comparison is `now >= instant`.
- **The transitions are the ordinary ones.** A scheduled open is refused for exactly the
  reasons a manual one is — an `archived` event does not reopen because a timestamp
  passed — and the refused instant is then discarded rather than retried forever.
- **It is idempotent, and it consumes what it acts on.** An instant that has been acted
  on is cleared, so both fields read back as `null` afterwards and a second sweep changes
  nothing. A closing starts the retention clock exactly as a manual one does; it deletes
  no photos.

A refused instant is cleared like an applied one — retrying an impossible transition
every few minutes forever is worse — and `scheduleDiscardedAt` on the event records when
that happened. It is the only trace that the host's schedule ever existed, since the two
fields read back empty; the console renders it as a notice, and saving any schedule, the
empty one included, clears it.

**Turning the sweep off does not pause the schedule, it stops applying it.** While
`SCHEDULE_SWEEP_INTERVAL_MINUTES=off`, instants keep being accepted and stored and nothing
acts on them, so they accumulate in the past. The first sweep after it is turned back on
applies the whole backlog in one pass, by the rules above — which includes reopening a
`closed` event that is still carrying a stale opening, and clearing its `closedAt` with
it. Clear the schedules of any affected event before re-enabling it.

**It also stops the live window from closing anything.** The sweep is what closes a client's live
event once `opened_at + max_live_days` has passed, and what stamps the opening of one that has none
recorded. With it `off`, such an event stays live until a host closes it by hand — the refusal of a
`closed → live` after the window still holds, because that is decided on the request, but nothing
ends the window for a room that never closes it. A box that serves clients with a `max_live_days`
leaves the sweep on.

### `POST /api/events/:slug/join-code`

No body. The emergency lever: a join link is circulating outside the venue, so the old
code stops working immediately. **200** with the event, carrying the new code and the
new `joinUrl`, so the console reprints the QR without a second request.

The new code is minted at the box's **current** `JOIN_CODE_LENGTH` (6 to 10, default 6),
which may differ from the length the old code had — nothing requires every code on a box
to be the same length.

### `DELETE /api/events/:slug`

No body. **204**, empty, no `Content-Type`. This is the only irreversible endpoint in
the product, and there is no confirmation step in the protocol — the confirmation
belongs to the console, because a second HTTP round trip would not make the first one
any harder to send by accident.

**Owner only.** `canDeleteEvent` is `owner`, so a moderator _of this event_ gets
`403 auth.forbidden` with `details.required: "owner"`. Lending out the moderation screen
for an evening must not be able to lose the album.

**What is destroyed**, in this order — and the order is part of the contract:

1. Every byte under the event's media directory: the original, display and thumb
   variants of every photo, published, pending, hidden and rejected alike.
2. The `events` row, and with it everything `ON DELETE CASCADE` hangs off it — `photos`,
   `guests`, `reactions` and `event_memberships`.

Media first, row second, because the row is the only record that the bytes exist: delete
it first and a failure halfway through leaves gigabytes on disk with nothing left to find
them by. The other order leaves a purge that can simply be run again.

**What survives.** User accounts: an owner or moderator keeps their login and every
other event they are a member of, and only their membership of _this_ event is removed.
Sessions: nobody is signed out, here or elsewhere. Other events on the same instance,
media directories included. The slug itself, which becomes free — a new event may take
it.

**On an event already purged** the slug no longer resolves, so a second call answers
`404 event.notFound` — the same answer a caller with no membership gets, for the same
reason (§6, _Errors across this section_). The status code is therefore not idempotent,
and a client that reads 404 here as "already gone" is reading it correctly.

**No lifecycle guard.** Rename and settings answer `409 event.immutable` on an archived
event; a purge does not. It is legal from `draft`, `live`, `closed` and `archived`
alike, because archiving is what a host does _instead_ of deleting, not a step on the
way to it. **No `409` is reachable on this route.**

**No realtime frame.** The handler publishes nothing on the event bus, so a wall or a
console still holding an SSE connection is not told. Its next request against the event
answers `404 event.notFound`. A guest whose device token names the purged event gets
`404 event.notFound` too; if the host later creates a new event on the same slug, that
old token names a different event id and still gets `404 event.notFound`.

**Errors** — `401 auth.required` with no session, answered before the slug is looked up
so the route cannot be used to discover which events exist; `404 event.notFound` for an
unknown slug, a malformed one, and for a caller with a session but no membership;
`403 auth.forbidden` for a moderator of the event; `500 event.mediaPurgeFailed` when the
media root could not be cleared — a read-only mount, or a disk that went away. That last
one leaves the rows alone on purpose, so the call can simply be retried once the disk is
back. CSRF applies as to every `DELETE` (§1).

### `GET /api/events/:slug/photos`

The admin gallery: the same photos as the queue, newest first, **without** the queue's
ordering. Cursor-paged rather than offset-paged because guests keep uploading while a
host scrolls, and an offset silently skips or repeats a photo as rows shift.

Query: `status` ∈ `pending | published | rejected | hidden | all` (default `all`),
`limit` 1..200 (default 60), `cursor` (opaque, max 512 characters, from a previous
`nextCursor`; a value the server did not issue is `400 request.invalid` with
`details.fields: "cursor"`, and is not logged).

**200**

```json
{
  "items": [
    {
      "id": "…",
      "status": "published",
      "thumbUrl": "/api/events/camille-et-sacha/photos/…/thumb",
      "displayUrl": "/api/events/camille-et-sacha/photos/…/display",
      "width": 2560,
      "height": 1707,
      "caption": "Les confettis",
      "authorName": null,
      "byteSize": 5412880,
      "createdAt": "2026-06-20T21:04:11.031Z",
      "kind": "photo",
      "videoUrl": null,
      "durationMs": null
    }
  ],
  "nextCursor": null
}
```

Two differences from a moderation row, and both are deliberate rather than accidental.
`authorName` is **always `null`** here: this read resolves no guest, and looking one up
would mean a controller performing a second repository read. And `byteSize` **is** on
this row — it is the album view, where a host asking "what is filling my quota" is a
reasonable question, and it is the one surface that would render it. `Cache-Control:
no-store`.

### `GET /api/events/:slug/guests`

**No query parameter.** The schema is an empty `.strict()` object, so any parameter is a
`400 request.invalid` — including `activeWithinMinutes`, which this endpoint accepted and
discarded until 12 September.

**200**

```json
{
  "items": [
    {
      "id": "…",
      "displayName": "Léa",
      "joinedAt": "2026-06-20T19:12:00.000Z",
      "lastSeenAt": "2026-06-20T21:40:00.000Z",
      "photoCount": 7,
      "revoked": false
    }
  ],
  "activeCount": 74
}
```

Revoked guests are **included** in `items`: a removal the host cannot see afterwards
looks like a button that did nothing. `activeCount` is presence and excludes them.

`activeCount` counts the guests seen in the **last five minutes**, and that window is not
a caller's choice. It is one number on a console read across a room, so a window the
caller picked would make the same field mean "here now" to one screen and "was here this
evening" to the next, with nothing on the wire saying which — and at the top of the range
the old parameter allowed it would have converged on `items.length`, which this response
already carries. The window and the reason for it live in
`src/application/usecases/guests/listGuests.ts`. A second horizon, if a host ever needs
one, is a second named field and not a knob that redefines this one.

### `POST /api/events/:slug/guests/:guestId/revoke`

No body. **204**, and idempotent: this button is pressed on a phone in front of a
projector and will be double-tapped, so the entity keeps the first timestamp.
**Errors** — `404 guest.notFound`, which is also the answer for a guest of another event.

Revoking cuts the device off in both directions: the token it holds answers
`403 guest.revoked` on every guest route but the erasure of their own contribution, and `POST /api/join` refuses that same device
a fresh identity with the ordinary `404 event.notFound`. It binds the **device**, not the
person — a guest who clears their cookies is a new guest with the code still printed on
the table — so pair it with a join-code rotation against somebody determined.
`docs/SECURITY.md` §11 has the full statement of the limit.

### `GET /api/events/:slug/moderators`

**200** `{ "items": [ … ] }`, owner or co-host. `role` is `owner`, `cohost` or `moderator`.

```json
{
  "items": [
    {
      "userId": "…",
      "email": "lea@example.test",
      "displayName": "Léa",
      "role": "moderator",
      "grantedAt": "2026-06-18T09:00:00.000Z"
    }
  ]
}
```

The address is here because it is how a host recognises the person they invited, and it
is only ever shown to an owner or a co-host of that same event. Note what is absent: no password
state, no last login, and nothing about the other events that account may run.

### `GET /api/events/:slug/moderators/invitations`

**200** `{ "items": [ … ] }`, owner or co-host, `Cache-Control: no-store`. The invitations nobody has accepted yet, newest first. Each carries the `role` it grants (`moderator` or `cohost`).

```json
{
  "items": [
    {
      "id": "…",
      "email": "lea@example.test",
      "delivery": "link",
      "role": "moderator",
      "createdAt": "…",
      "expiresAt": "…"
    }
  ]
}
```

`delivery` is `mail` (sent to the address) or `link` (handed to the host). **The link is never here**: the box keeps only a digest of it, so a lost link is replaced by inviting the same address again (`POST` below), which revokes the old one.

### `DELETE /api/events/:slug/moderators/invitations/:id`

**204**, owner or co-host (**a co-host invitation is withdrawn by the owner only**, `403` with `required: "owner"`). Withdraws one outstanding invitation of this event. **404** `invitation.notFound` when it is unknown, belongs to another event, or is already accepted, withdrawn or expired.

### `POST /api/events/:slug/moderators`

```json
{ "email": "lea@example.test", "locale": "fr", "role": "moderator" }
```

`role` is `moderator` (the default, which is what every client written before the co-host did) or `cohost`.
A co-host may invite moderators; **only the owner may invite a co-host** (`403 auth.forbidden`, `required: "owner"`).
The role is granted when the invitation is accepted, and the inviter must still be allowed to grant **that** role then.

An **invitation by link** (roadmap §10.3). `locale` is optional (`fr`, `en`, `de`, `es`, `it`;
default `fr`): the language of the host's page, and the language the invitation is written in.
Unknown keys are refused, which is how a client written for 2.x learns what changed (below).

It creates **no account and no role**. It writes a single-use link that lives **seven days**,
and either mails it to the address (when the box has a mail relay, `SMTP_URL`) or hands it back to
the host to pass on (when it has none, or the relay refused). The person makes their account —
or, if the address already has one, signs in — and accepts it (`/api/invitations/:token`,
below). Only then does a membership exist.

**201**, `Cache-Control: no-store`

```json
{ "status": "invited", "expiresAt": "2026-06-27T21:00:00.000Z" }
```

`link` is present **only** when no mail went out:

```json
{
  "status": "invited",
  "expiresAt": "2026-06-27T21:00:00.000Z",
  "link": "https://photos.example.org/invite/AbC…"
}
```

Whether it is there depends on the box and its relay and never on the address: **the answer is the
same for an address that has an account and one that has not**, and nothing in it says which.
Re-inviting an address to the same event revokes the earlier link, so a lost one can be replaced.

A host may write thirty invitations an hour by default (`INVITATION_RATE_LIMIT_PER_HOUR`), to any addresses (`429 rate.limited`, per account: another host is not
affected).

**Errors** — `409 membership.alreadyExists` (the address is already a member of this event: the host
can read that list), `429 invitation.tooManyForAddress` (an address is written to at most five
times an hour, by anybody), `400 email.malformed`, `400 email.containsWhitespace`,
`400 email.empty`, `400 request.invalid` (an unknown key, or a locale that is not one),
`409 event.immutable` (an archived event).

#### What changed in 3.0

The 2.x request carried `displayName` and a required `temporaryPassword`, and the response was
`{ "userId": "…", "created": true }`: the box made the account, with the password the host typed
and read out, and answered whether the address was already on the box. **A script written for 2.x
now gets `400 request.invalid`** for either field, and the response has none of the three. See
`docs/UPGRADING.md`, "Upgrading to 3.0".

### `DELETE /api/events/:slug/moderators/:userId`

**204**. The last owner is refused by the use case rather than the handler: an event left
unowned has no route back, since inviting is itself an owner's action.
**Errors** — `409 membership.lastOwner`, `404 membership.notFound`.

Owner or co-host. A co-host may remove a **moderator**; removing an owner or another co-host is the
owner's alone (`403`, `required: "owner"`). Every removal is audited (`event.memberRemoved`).

### `PATCH /api/events/:slug/moderators/:userId`

```json
{ "role": "cohost" }
```

**Owner only** (`manageCohosts`). Makes a member a co-host, or a moderator again; the answer is `{ "role": … }`, the
role the member now holds. Asking for the role the member already holds changes nothing and writes nothing.
Demoting a co-host ends the shared-gallery links they made (the link reads its author's standing on every request,
SECURITY §15) and their push subscriptions for this event. **Errors** — `409 membership.notChangeable` (the owner,
or yourself), `404 membership.notFound`, `400 request.invalid` (a role that is neither value; `owner` is not one).

The five doors that stay the owner's: **deleting** the event, **archiving** it (`POST …/status` with `archived`),
**changing the retention** (`retentionDays` in `PATCH …/settings`, when it differs from the stored value),
**rotating the join code**, and **making or removing co-hosts**. **Duplicating** an event (`POST /api/events/:slug/duplicate`) is
owner-only too, as a capability of its own (`duplicateEvent`): it makes the caller the owner of a new event.

### `GET /api/events/:slug/share-link`

The event's shared gallery link (roadmap §4.1). **`owner` or `cohost`**, like the two below:
publishing the album beyond the room is a decision about the whole event. The console's
"send the album to your guests" card is a consumer of these routes and adds none: it reads
this one, then `POST`s with an empty body (the defaults) once the host presses the button. **200**,
`Cache-Control: no-store`:

```json
{
  "link": {
    "id": "…",
    "createdAt": "2026-06-21T10:00:00.000Z",
    "expiresAt": "2026-07-21T10:00:00.000Z",
    "hasPassword": true,
    "available": true
  },
  "guestMail": {
    "audience": 42,
    "round": { "planned": 42, "sent": 40, "unsent": 2, "done": true }
  }
}
```

`guestMail` (spec 45, G7) is **numbers only**: `audience` is how many guests a link made now would be e-mailed to (the replies that
say yes or maybe and gave an address, one per address; **0** whenever the box would write to nobody: no relay, `GUEST_MAILS` off,
the invitation's switch off or the invitation cancelled). `round` is the **current link's** round, read from the ledger by the link's
id: `planned` the guests attempted (while it is in flight, the guests it writes to), `sent` the mails the relay took, `unsent` the guests
the day's budget, a ceiling or the relay kept the mail from, and `done` `false` while a round of the event is in flight (one at a time:
see the 409 below). `round` is `null` when the link has had none. It never carries an address or the link. The guest mail is read only
once the link was read (a refused `GET` reads nothing more); when it cannot be read the link is still served with
`{ "audience": 0, "round": null }`.

**`GET /api/events/:slug/share-link/mail`** — **`owner`**, same guard, `Cache-Control: no-store`. `{ "round": {...} | null }`: the round alone,
without working the audience out; what the console polls (with a delay that grows) until `done` is `true`.

`link` is `null` when the event has none. An expired link is still reported until it is
replaced, with `available: false`; so is one made by a co-owner whose account has since
been switched off. `available` is computed by the rule the gallery itself asks. **There is
no URL**: only the token's SHA-256 is stored, so the address exists once, in the answer
below.

### `POST /api/events/:slug/share-link`

**`owner`**. `{ "expiresInDays"?: 1–90, "password"?: string | null, "mailGuests"?: boolean }`, **`.strict()`**.
Absent lifetime is 30 days; absent, `null` or empty password is none. Any event status,
archived included — the album is usually sent after the event is over.

**201**, `Cache-Control: no-store`: `{ "link": { …as above }, "url":
"<PUBLIC_URL>/g/<token>" }`. Making a link **revokes the current one in the same
transaction**, so a link that has gone further than meant is dealt with by making a new
one.

**`mailGuests: true`** (spec 45, G7) also e-mails the link to the guests who gave an address, **in this request**: the plain link
exists only here, so the mails are written from it and it is kept nowhere. The answer then carries `"guestMail": { "sending": n, "degraded": false }`, the
number of guests the mails are leaving for (they leave in the background, by batches of ten against the guests' daily budget; **one mail
per address**); the console follows `GET …/share-link/mail` until `done`. The rows are keyed by the link's **id**, so **a new link reaches every
guest again**, including those who were sent the previous one. **What the budget, a ceiling or the relay refuses is not retried** (there is
nothing to retry from): it is counted as `unsent` for that link, and the host reaches those guests with a new link. `degraded: true` means the
mails could not be set up (logged by code, never the link): the link exists all the same, nobody is written to and the console says so
neutrally. Absent or `false` writes nobody and adds no `guestMail` to the answer. One audit line, `event.albumMailed` with the number
`planned` (the guests the round was set up for, written **before** the mails start and only when at least one guest is written to; audit
before act on purpose, so an act the log cannot take changes nothing: it is what was planned, the round's real numbers are the
`GET`'s); never an address, never the link.

**One round at a time per event**: making a link (ticked or not) while the mails of the previous one are still leaving is
`409 shareLink.mailing`, so the numbers of one link never mix with another's.

**Errors** — `400 shareLink.lifetimeInvalid` outside 1–90 days; the account policy's
`400 password.*` codes (twelve characters, not the event's name); `400 request.invalid`
for a lifetime that is not a whole number or an extra key; `403 auth.forbidden` for a
moderator; `404 event.notFound` for a non-member.

### `DELETE /api/events/:slug/share-link`

**`owner`**. **204**, idempotent: revoking when there is no link succeeds. Takes effect
on the next request any gallery page, thumbnail, download or archive entry makes.

### `GET /api/events/:slug/missions`

The host's prompt list (roadmap §2.1), with how the room is answering it.
**`moderator`**, unlike the three that follow: knowing that nobody has photographed the
cake yet is what a moderator standing at a laptop mid-evening actually wants, and telling
them costs the event nothing. Writing the sentence two hundred people read off a projector
is the owner's.

No paging: an event may hold at most **12** prompts, so the whole list is the page.

**200**

```json
{
  "items": [
    {
      "id": "…",
      "prompt": "un selfie avec les mariés",
      "scope": "guest",
      "achieved": true,
      "publishedPhotos": 17,
      "completedByGuests": 12
    }
  ]
}
```

All three numbers are counted over **published** photographs on every read and none of
them is stored, which is what makes them fall again the moment a host takes a photograph
down. `completedByGuests` counts distinct guests rather than photographs — a guest who
sent four selfies did the mission once — and a host's own upload counts towards
`publishedPhotos` and towards nobody's guest tally.

The photographs themselves are **not** here. A mission's photographs are ordinary
photographs, already in the queue and the gallery; §2.1 says they stay that way.

### `POST /api/events/:slug/missions`

**`owner`**. `{ "prompt": "…", "scope": "guest" | "event" }`, both required.

**201** with the row, which is a fact rather than a convenience: a freshly created prompt
has no photographs by construction, so its three numbers are genuinely zero.

**Errors** — `400 mission.promptEmpty` (nothing visible survives sanitising),
`400 mission.promptTooLong` (over 60 characters after it), `400 request.invalid` (a scope
outside the set, or a key this contract does not have — the body is `.strict()`),
`409 mission.duplicate` when this event already holds that prompt, `409 mission.limitReached`
with `details.max` when the event already holds twelve, `409 event.immutable` on an archived
event, `403 auth.forbidden` for a moderator, `404 event.notFound` for anybody else.

A prompt is **content**, not interface copy: it is stored as the host typed it, in whatever
language the event is held in, and nothing translates it. It is folded to one line and
stripped of invisible characters (bidirectional overrides, zero-width padding) before it is
stored (a zero-width joiner or non-joiner survives only alone between two characters, so a compound
emoji or a Persian word stays whole; lengths count code points, as for every name and caption), because it reaches a projector in front of two hundred people. Markup is _not_
stripped — React escapes on render, and a sanitiser here would eat a host writing "3 < 4".

### `PATCH /api/events/:slug/missions/:missionId`

**`owner`**. The same body as the create, **both fields every time** — the shape
`PATCH /events/:slug/schedule` already has, and for the same reason: they are one decision
made on one row of one form, and a partial update would let a scope be persisted beside a
prompt the server refused.

**204**, where the create answers 201 with the row. An edit changes a prompt and a scope and
touches no photograph, so nothing re-counts them; padding the response with zeros to keep
the two shapes matching would put a false number on the wire. The console refetches the
list, which it is doing anyway on the `mission.changed` signal this publishes.

This endpoint is why deleting and re-adding is the wrong way to fix a typo: a delete
**unfiles** every photograph that named the mission, so the correction would silently take
them out of the count they were already in. An edit keeps the id, so it keeps them.

**Errors** — the create's, plus `404 mission.notFound` for a prompt that does not exist or
belongs to another event, and `400 request.invalid` for a `:missionId` that is not a uuid.

### `DELETE /api/events/:slug/missions/:missionId`

**`owner`**. **204**.

It removes a **prompt** and never a photograph. Every photograph filed under it is unfiled
(`ON DELETE SET NULL` in the schema) and stays in the album, in the queue, in the export and
on the wall exactly as it was.

**Errors** — `404 mission.notFound` (including another event's), `409 event.immutable`,
`403 auth.forbidden` for a moderator, `404 event.notFound` for anybody else.

### `GET /api/events/:slug/challenge`

**`moderator`**. What the console draws "Lancer" or "Arrêter" from: `{ "serverNowMs": 1782000000000,
"challenge": null, "recent": [] }`, or the challenge as `GET /wall` serves it plus `missionId` (the mission it was
launched from, or `null`). `challenge` is `null` once a finished one is more than twenty seconds old. `recent` is
the frozen texts of the event's past challenges, newest first, each once, at most five (spec 18): the host's
suggestions, never served to the wall or a phone. **Errors** — `401`,
`404 event.notFound` for a non-member, `403 client.suspended`.

### `POST /api/events/:slug/challenge`

**`moderator`** (any moderator, or the owner). Launches a **timed photo challenge** (spec 10) that the wall
and the guests' phones count down together. Since spec 18 it has **its own text**, typed by the host; a mission
is optional.

```json
{
  "prompt": "Un selfie avec votre voisin de table",
  "missionId": "uuid",
  "durationSeconds": 120
}
```

The body is strict. `prompt` is one line of 60 characters at most (the rule of a mission's text); without it the
mission's text is used, and with neither the answer is `400 mission.promptEmpty` (`mission.promptTooLong`
over the limit). `missionId` is only a link: it is kept when sent with a text. `durationSeconds` is a whole number of seconds from **15 to 1800** (the interface offers
1, 2, 5 and 10 minutes). **201** answers the challenge as launched:

```json
{
  "id": "uuid",
  "missionId": "uuid",
  "prompt": "un selfie avec votre voisin",
  "startedAt": "2026-06-20T21:00:00.000Z",
  "endsAt": "2026-06-20T21:02:00.000Z",
  "state": "running"
}
```

`prompt` is frozen: correcting or deleting the mission afterwards does not change a challenge already launched. The end is **derived from the clock** (`now < endsAt`); nothing on the server fires when it
passes. The launch publishes a `challenge.changed` signal (public, no data) on the event's stream.

It does not touch moderation: a photograph that answers the challenge waits for the host's decision like any
other. A guest may send a photograph at any time. A photograph answers the challenge only when the upload carries
its `challengeId` (see the photo upload): the phone sends it when "Je participe au défi" is checked, and the
server keeps it only for this event's latest challenge and an upload received from its start to a minute after
its end, otherwise the photograph is stored plain. A challenge launched from a mission also files the photograph
under that mission (unless the guest chose another).

**Errors** — `400 challenge.durationInvalid` (or `request.invalid` for an unknown field),
`404 mission.notFound` (including another event's mission), `409 challenge.alreadyRunning` (stop it first:
there is no silent replacement), `409 challenge.limit` (fifty per event), `409 challenge.eventNotOpen` (the
event is not live), `401` without a session (a guest's token is not a session), `404 event.notFound` for a
non-member, `403 client.suspended`.

### `DELETE /api/events/:slug/challenge`

**`moderator`**. Stops the running challenge now. **204**, and **204 as well when nothing is running**
(idempotent; the first stop's instant is kept). Publishes `challenge.changed` only when a challenge was
actually running. Allowed on an event that is no longer live, so a host who closed the evening can take a
countdown off the wall. Deleting a mission no longer stops a challenge (spec 18).

**Errors** — `401`, `404 event.notFound` for a non-member, `403 client.suspended`.

### Announcements (spec 21): `GET`, `POST`, `PATCH`, `DELETE /api/events/:slug/announcements`

**`moderator`** (any moderator, or the owner). The sentences a host puts on the wall at a chosen moment, "Gâteau à
22 h": a **fullscreen** card in the middle of the screen, after an optional countdown, for 10 to 120 seconds; or a
**discreet** text laid over the photographs while the slideshow goes on, for 5 to 30 minutes. A guest's token never
reaches these routes (`401` without a session), and an announcement is looked up **inside the event the path
names**: another event's identifier is `404 announcement.notFound`. The four writes spend the announcement budget
of §1 (60 a minute per account).

**An announcement is a moment and two durations, never a state.** `at` is an instant (ISO 8601; no time zone is
stored, the host's browser picks the instant). Where it is in time is derived from it and the clock: `state` is
`upcoming` before the countdown starts, `counting` from `at` minus `countdownSeconds` (fullscreen only), `showing`
from `at` for `durationSeconds`, then `over`. Nothing fires on the server when one starts or ends.

`GET` answers `200 { "announcements": [{ "id", "text", "kind", "at", "durationSeconds", "countdownSeconds", "endedAt", "state" }],
"serverNowMs" }`, by moment then by id, the past ones included, in any status of the event (a closed evening's list is
a record). `state` is computed at `serverNowMs`.

`POST` takes a strict body `{ "text": string, "kind"?: "fullscreen" | "discreet", "at"?: ISO 8601,
"durationSeconds"?: number, "countdownSeconds"?: number }` and answers `201 { "announcement": { … } }`.

- `at` absent is a **launch**: the announcement starts at the server's clock, with no countdown, and is refused
  `409 announcement.showing` if one **of its kind** is already on screen.
- `kind` absent is `fullscreen`. `durationSeconds` absent is 30 for a fullscreen card and 900 (15 minutes) for a
  discreet one. `countdownSeconds` absent is 300 for a **scheduled** fullscreen card, 0 otherwise. The countdown is one
  of 0, 60, 300, 600 or 900, and a discreet announcement has none.
- `text` is one line of at most **80 characters** (control and invisible characters are removed; it is content, never
  translated). `at` must carry its offset (`Z` or `+02:00`; a moment without one is `announcement.atInvalid`, the box would read it in its own time zone), and may be at most 60 seconds in the past and 60 days ahead.

`PATCH /announcements/:id` takes the same fields, all optional (an absent one is left as it was; a body that changes
nothing writes and signals nothing) and answers `200 { "announcement": { … } }`. Every field may change while the
announcement is `upcoming` or `counting`, the **kind included** (the duration and the countdown are checked again for
the new kind; moving to `discreet` drops the countdown). Once it is `showing` or `over` it is `409
announcement.locked`, **except the text of a discreet announcement on screen**, which changes in place; its moment,
duration and kind stay locked, and a field sent back unchanged is not an edit.

`POST /announcements/:id/launch` has no body and answers `200 { "announcement": { … } }`: "Lancer maintenant" and
"Relancer" start it at the server's clock, with no countdown, keeping its text, kind and duration, from `upcoming`,
`counting` or `over`. `POST /announcements/:id/end` (spec 40, "Couper l'annonce", moderator) has no body and answers
`200 { "announcement": { … } }` with `state: "over"`: it sets `endedAt` to the server's clock, and moment and duration are
left as they were. It is allowed while the announcement is `counting` or `showing` and is otherwise `409
announcement.notShowing`; an unknown or foreign id is `404 announcement.notFound`; the closed and archived events are `409
announcement.eventNotOpen`. It publishes `announcement.changed`, and the next card of the same kind can be launched at
once. "Lancer maintenant" on a cut announcement clears the cut and runs it again for its **original** duration.
`DELETE /announcements/:id` answers `204` in **any** state (one on screen leaves the wall at
its next read); a second delete is `404`.

**One of each kind at a time, no queue.** Two announcements **of the same kind** never overlap: fullscreen cards
occupy `[at, at + duration)`, discreet ones `[at, at + duration + 60 s)` (two are always a minute apart, so the wall is
bare again in between), and a card that starts the second the previous one ends is fine. A fullscreen card and a
discreet announcement may overlap: they are two layers. An event holds at most **50** announcements, past ones
included. Both rules are decided in one transaction, so two moderators writing together cannot both win.

**Writes need an event that is `draft` or `live`**; on `closed` or `archived` they are `409
announcement.eventNotOpen` (with `details.status`). The wall only shows announcements while the event is `live`. Each
write that changes something (the cut included) publishes the `announcement.changed` signal (public, no data) on the event's stream.

**Errors** — `400` `announcement.textInvalid` (`details.max`: 80), `announcement.atInvalid`
(`details.pastToleranceSeconds`, `details.maxDays`), `announcement.kindInvalid`, `announcement.durationInvalid`
(`details.kind`, `details.min`, `details.max`: the bounds **of the kind**, never clamped) and
`announcement.countdownInvalid` (`details.kind`, `details.allowed`), or `request.invalid` for a field the body does
not declare or a text far past the limit; `404 announcement.notFound`; `409 announcement.overlap`,
`announcement.showing` (a launch while one of its kind is on screen), `announcement.locked`, `announcement.limit`
(`details.max`: 50) and `announcement.eventNotOpen`; `401` without a session, `404 event.notFound` for a non-member
or an event the operator removed, `403 client.suspended`, `429 rate.limited`.

### Wall remote (spec 40, ADR 0023): `GET /api/events/:slug/wall-remote`, `PUT` and `DELETE` `…/pause`, `…/featured`, `…/qr`, `…/moment`

The host's and moderators' remote control of the projected wall: hold the slide, put one photograph on every screen for a while,
hide the join card. The state is **held by the server** (table `event_wall_remote`, one row per event), read by every
screen on its next read of `GET /wall` and woken by `wall.remoteChanged`. **Role: moderator** (an owner is one); a stranger
or a guest is `404 event.notFound` as everywhere in this section, no session is `401`. Writes need the event to be
`live`: on a draft, a closed or an archived event, **every route including the read is `409 wallRemote.eventNotOpen`**
(`details.status`). A suspended client's writes are `403 client.suspended`.

| Route                              | Effect                                                                                                                                                                                                                                                                                      |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET …/wall-remote`                | the state, at the server's clock                                                                                                                                                                                                                                                            |
| `PUT …/pause` / `DELETE …/pause`   | hold every screen on its slide / let it run. A pause **does not expire**; a second `PUT` keeps the first start and sends no signal                                                                                                                                                          |
| `PUT …/featured`                   | body `{ "photoId": guid, "seconds": 15                                                                                                                                                                                                                                                      | 30  | 60  | 600 }`(strict): one photograph on every screen until`now + seconds`, replacing the previous one |
| `DELETE …/featured`                | take it off at once                                                                                                                                                                                                                                                                         |
| `PUT …/qr` / `DELETE …/qr`         | hide the join card for **ten minutes** / show it again; a `PUT` while hidden does not extend it                                                                                                                                                                                             |
| `PUT …/moment` / `DELETE …/moment` | launch the ambiance's **moment** on every screen (no body; the kind comes from the event's ambiance) / cut it short. A `PUT` while the same moment plays changes nothing and sends no signal; one stored of another kind (the ambiance changed) is replaced by the new one, started at once |

Every route answers `200` with the same body (the **same instants the wall reads**, so a remote and a screen agree):

```json
{
  "paused": true,
  "pausedAt": "2026-12-02T21:00:00.000Z",
  "featured": { "photoId": "…", "until": "2026-12-02T21:00:30.000Z" },
  "qrHiddenUntil": null,
  "moment": {
    "kind": "maries",
    "startedAt": "2026-12-02T21:00:00.000Z",
    "until": "2026-12-02T21:00:18.000Z"
  },
  "momentOffer": { "kind": "maries", "lengthSeconds": 18 },
  "serverNowMs": 1796245200000,
  "screens": 2
}
```

`pausedAt` is `null` when not paused, `featured` is `null` when none or when its deadline has passed or its photograph is no
longer on the wall, `qrHiddenUntil` is `null` when shown. Every `PUT` and `DELETE` is **idempotent**; a repeated one answers the
state and publishes nothing. The deadlines belong to the later state: at `until` the featuring is over, at `qrHiddenUntil` the
card is back.

`screens` (spec 40, §2.8) is how many walls of this event are open **now**: the connections of the public wall stream
(`GET /events/:slug/stream`) held by this process, counted in memory and stored nowhere. The moderation console's stream
does **not** count, a wall that was closed leaves the count when its connection ends (at most one heartbeat, fifteen seconds,
later) and a wall tab left open counts, so it is an indication. No signal announces a change of it: the remote page reads
again every thirty seconds. It is on the read and on every write, `0` when no wall is open.

**The moment (brief of 11/12).** A full-wall greeting at a time that means something. The catalogue (`src/domain/slideshow/wallMoment.ts`) gives each ambiance at most one: `minuit` and `champagne` `newYear` (30 s: 10 s countdown, 20 s « Bonne année »), `veillee` and `flocons` `christmas` (18 s), `sortilege` `halloween` (16.5 s), `billetdoux` `valentine` (15.5 s) are **date moments**, played by the wall machine's clock at a local midnight: the one starting 1/1 and 25/12, and the one ending 31/10 and 14/02 (00:00 on 1/11 and 15/02) (the server holds nothing for them); `guinguette` `tournee` (17 s), `riviera` `sante` (17 s), `noces` `maries` (18 s), `cabaret` `rideau` (11 s) and `bivouac` `feu` (14 s) are **host moments**, launched by `PUT …/moment`. `eventslide`, `champs` and `custom` have none. The state holds `moment` as `{ kind, startedAt, until }` (ISO, the server's clock; `until = startedAt + length`, and at `until` it is over); it is `null` once over, once cut, **whenever `wall.momentEnabled` is `false`**, and when its kind is not the host moment of the event's ambiance. A `PATCH …/settings` that switches `wall.momentEnabled` or changes the ambiance **ends** the stored moment (and sends `wall.remoteChanged`), so switching back within its length does not bring it back halfway. `momentOffer` is the button the remote may show, `{ kind, lengthSeconds }`, and `null` when the setting is off or the ambiance has no host moment. The setting is `settings.wall.momentEnabled` (boolean, **default `true`**, an event stored without the key reads `true`; `PATCH …/settings`, owner only), also served as `momentEnabled` on `GET /events/:slug/wall`, whose `remote.moment` is the same object. The host's rehearsal (`?moment=essai` on the wall) does not depend on the setting. Stored in `event_wall_remote.moment_kind`, `moment_started_at`, `moment_until` (migration 050).

**What ends the state by itself.** A featuring ends when its photograph leaves `published` (hidden, rejected, deleted, a guest's
erasure, the operator's take-down) and is not brought back when the photograph is published again (a reveal moved back and forward again inside the featuring's own time is the one case that can bring it back). The whole row is erased
when the event leaves `live` (the owner closes or archives it, the schedule closes it, the client's live window runs out, the operator offboards the client).

**Errors** — `400` `wallRemote.durationInvalid` (`details.allowed`: `15,30,60,600`) and the usual `400` for a body of the wrong shape
or a `photoId` that is not a guid; `409` `wallRemote.eventNotOpen` (`details.status`); `409` `wallRemote.momentDisabled` (the host switched moments off for the event), `409` `wallRemote.noMoment` (`details.ambiance`: the ambiance has no host moment to launch; checked after the setting); `409` `wallRemote.notOnWall` (the photograph
is not published, is not revealed yet, belongs to the rehearsal or to another event, does not exist, or is older than the 200 newest photographs, the window of the playlist a screen reads).

**Rate limit** — the writes share **60 a minute per account**, a constant in the code (`rate.limited`, with `Retry-After`).

### Preparation (spec 38 and 41, ADR 0022): `GET /api/events/:slug/preparation`, `POST` and `DELETE …/preparation/ack`, `PUT` and `DELETE …/preparation/dismiss`, `POST` and `DELETE …/preparation/test`

**`owner`.** The checklist of an evening being got ready, ticked **only from facts the server saw**. A moderator, a
guest and another event's owner all get `404 event.notFound`: a moderator does not prepare the evening. The writes
spend the account budget of §1 (60 a minute); a suspended client reads and may not write (`403 client.suspended`).

`GET` answers `200 { "items": [{ "key", "group", "state", "doneAt", "optional", "wallSeenAt"?, "declinedAt"?, "byTemplate"? }], "groups":
[{ "key", "advisedFrom", "advisedNow" }], "nextKey", "doneCount", "requiredCount", "allDone", "dismissed", "collapsed",
"test": { "state", "expiresAt" } }`, never cached. It answers the owner **whatever the status of the event** (`draft`,
`live`, `closed`; folded once it is not a draft) and nobody else. The lines come in the order the host does them, each in
a `group` (`essentials`, `invite`, `dayOf`):

| `key`         | `group`      | ticked when                                                                                                                                                                      | optional |
| ------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| `schedule`    | `essentials` | the event has a date (`startsAt`); `doneAt` is `null`                                                                                                                            | no       |
| `appearance`  | `essentials` | the host's agreement, or a theme or logo that differs from the default                                                                                                           | no       |
| `moderation`  | `essentials` | the host's agreement, saving `moderation` or `reveal`, or choosing a model at the creation                                                                                       | no       |
| `invitations` | `invite`     | the invitation is switched on (`doneAt` `null`), or the agreement "Pas d'invitation" (`doneAt` is its date)                                                                      | no       |
| `rsvps`       | `invite`     | one household in the guest list, or one reply; `hidden` until the invitation is on; **a switched-on invitation wins**: it is shown even if "Pas d'invitation" was agreed earlier | yes      |
| `print`       | `dayOf`      | the kit opened for printing or the QR downloaded                                                                                                                                 | no       |
| `rehearsal`   | `dayOf`      | the wall served the rehearsal's photograph (a dated fact that survives its erasure)                                                                                              | no       |
| `moderator`   | `dayOf`      | another member holds the moderator role, accepted or invited; `hidden` under automatic moderation                                                                                | yes      |

`state` is `done`, `todo` or `hidden`. `doneAt` is the ISO date of the fact, or `null` for a line derived from the event
itself. Two lines carry a sub-fact: `rehearsal.wallSeenAt` (ISO or `null`) is when the public stream first stayed open past
its first heartbeat, and ticks nothing alone; `invitations.declinedAt` (ISO or `null`) is the date of "Pas d'invitation",
reported even while the invitation is on (the agreement is then tolerated, harmless, and the replies line is shown).
`byTemplate: true` (spec 54) is present on `appearance` and `moderation` when the model chosen at the creation settled
them and they are still as it left them; absent otherwise, and absent too once the look is no model's (no column records
which model an event came from). A later change of `moderation` or `reveal` moves the agreement off the creation's
instant, which clears both marks, even when the host then comes back to the model's choice. It changes no tick and no count. `doneCount` and `requiredCount` count the lines that are neither optional nor
hidden (six at most). `collapsed` is decided by the server so the web carries no rule: it is `true` once every required line
is done, once `startsAt` has passed, and whenever the event is not a draft. `dismissed` stays in the answer.

`groups` has the three groups in order. `advisedFrom` is the ISO instant from which the group is advised: `invite` 42 days
and `dayOf` 7 days before `startsAt`; `null` for `essentials` (advised at once) and for every group while the event has no
start. `advisedNow` is true when the group is advised at the server's clock (`essentials` always) **and** has a required line
still `todo`. `nextKey` is the first required line `todo` in the order above, else the first optional one `todo`, else `null`.

`test.state` is where the rehearsal stands: `none` (no open session), `waiting` (open, no photograph yet), `pending` (the
photograph awaits the host's decision), `published`, `rejected` (refused or hidden: it will not reach the wall) and
`onWall` (the wall served **this** photograph). `expiresAt` is the session's end, or `null`.

`POST …/ack` takes `{ "key": "appearance" | "moderation" | "print" | "invitations" }`, records the date once (the first
date stays) and answers `200 { "key" }`. `invitations` is the named agreement "Pas d'invitation". Any other key, `rehearsal`
and `moderator` included, is `400 preparation.keyInvalid`: the wall is the server's own observation and no client may claim
it. `DELETE …/ack/:key` takes an agreement back and answers `204`, idempotent: `key` is `invitations` only, any other key up to 64 characters is
`400 preparation.keyInvalid` (the other facts cannot be unsaid). Owner only, CSRF, account budget, and a suspended client is
refused (`403 client.suspended`).

`POST …/test` ("Tester mon événement") erases any previous rehearsal, mints a key (**only its SHA-256 is kept**) and
answers `201 { "link", "token", "expiresAt" }` **once**: the link is the join link of the event with `?test=<token>`,
valid **twenty minutes**. A draft or a live event (`409 preparation.testNotAllowed` otherwise); five an hour per event
(`429 rate.limited`). `DELETE …/test` erases the rehearsal now (`204`, idempotent): its photograph, its guest and every
file. The rehearsal also ends when the event opens, closes or is archived, when the session expires (a job every minute
and once at start-up: at most twenty minutes plus one tick), and when the host erases that guest or the operator takes the
photograph down.

**What the rehearsal's photograph is and is not.** It is a real photograph by the real path (the QR, the moderation, the
wall), seen by exactly four readers: the wall (the room only, never a guest's feed), the moderation queue (marked
`isTest: true`, counted in no counter, decided with the usual `PATCH …/photos/:id/status`), this page, and the erasure.
It is in no album, ZIP, book, statistic, counter, top, guest list, gallery, export, mail, push or Telegram message.
`src/main/testPhotos.guard.test.ts` fails on any statement of the database layer that reads `photos` or `guests` without
saying what it does with `is_test`.

The wall of a **draft** is served in **preparation mode** (`preparation: true` in `GET …/wall?audience=room`, its stream, its media)
**only while a rehearsal is open** (a session that has not expired); otherwise it is the same `404 event.notFound` as an event
that does not exist, so the slug of a draft cannot be told from an unknown one. It carries the rehearsal's photograph alone,
none of the evening's other content, and, like every wall, `joinCode` and `joinUrl` (spec 54, 1.1): its empty state is the
welcome wall the host checks before the party. The code opens nothing yet, since a draft takes no guest.
The rehearsal's published photograph is also the one photograph that bypasses the reveal gate of a disposable-camera evening,
on the wall and in its media.

`PUT …/dismiss` hides the list ("Masquer la liste") and `DELETE …/dismiss` shows it again; both answer `204` and are
idempotent. The state is the event's, so it follows the host from one device to the next. Hiding keeps every fact.

### Guest invitation, host side (spec 29): `GET`, `PUT /api/events/:slug/guest-invite`, `POST …/guest-invite/enable`, `…/disable`, `…/rotate`

**`owner`** (the settings' right: a moderator of the event is `403 auth.forbidden`, a stranger `404 event.notFound`). The invitation a host sends before the party: a title, a moment, a place and a word, behind a link. **One per event**, created by the first `PUT` that carries something (nothing is created by a `GET`, by an empty `PUT` or by `enable`). The page guests open and its public route come with the next pull request of the spec.

Every route answers `200 { "guestInvite": { … } }`:

```json
{ "guestInvite": {
    "configured": true, "enabled": false, "url": "https://app.example/i/7QX0M4TZ2KD9WB3H",
    "title": "Léa fête ses 40 ans", "startsAt": "2026-12-13T18:00:00.000Z", "endsAt": "2026-12-14T01:00:00.000Z",
    "timeZone": "Europe/Paris", "venueName": "Salle des fêtes", "address": "1 rue de la Gare
22100 Plouër",
    "message": "Venez comme vous êtes.", "language": "fr",
    "practicalInfo": [{ "kind": "gifts", "title": null, "text": "Une cagnotte", "url": "https://www.leetchi.com/c/lea" }],
    "addressAfterReply": false,
    "defaultTitle": "Camille & Sacha", "defaultStartsAt": null } }
```

The answer also carries `startTimeKnown`. `startsAt`, `endsAt`, `timeZone` and `startTimeKnown` are **the event's date** (spec 54),
read here and saved by `PATCH /api/events/:slug/date`, row or no row. The public page's `when` carries `startTimeKnown` too.

Before anything is written, `GET` answers `configured: false`, `enabled: false`, `url: null`, every content field `null` (the date ones are the event's) and `language` the event's wall language; `defaultTitle` (the event's name) and `defaultStartsAt` (its `startsAt`) are what a form starts from. `url` is the absolute link (`PUBLIC_URL` + `/i/` + token) as soon as a row exists, switched on or not.

`PUT` takes a strict body, every field optional: `{ title, venueName, address, message }` (strings or `null`) and `language`. **An absent field is left as it was, `null` clears it.** The switch and the token are never changed by a save. The first save creates the row **switched off**. **A save that changes nothing writes nothing**: no row, no new `updatedAt`, no audit line (an empty `PUT` before anything was written answers what `GET` does). The text is written on its own, so a save never puts back an older switch or token over what changed since it was read. Every bound is the domain's and answers its own `400` with the limits:

- `title`: one line, 80 characters (empty: the event's name is shown); `venueName`: one line, 80; `address`: 160 characters, 2 lines; `message`: 500 characters, 8 lines. Plain text: control and invisible characters are removed, a link stays text. `guestInvite.{title,venue,address,message}{Invalid,TooLong,TooManyLines}`.
- `startsAt`, `endsAt`, `timeZone`: **not written here** (spec 54). A tab opened before the change still sends them: equal to the event's date to the minute, they are ignored; different, `409 guestInvite.dateBelongsToEvent` and **nothing** is written.
- `language`: one of `fr`, `de`, `en`, `es`, `it`, `nl`, `pt` (`guestInvite.languageInvalid`); the first save without one takes the event's wall language. It sets the fixed labels of the page, card, image and e-mail, never the host's text.
- `practicalInfo` (spec 33): the whole list, 0 to 6 blocks `{ kind, title?, text, url? }` in the host's order (`[]` clears it; the body takes at most 20 entries before the domain judges them). A kind appears once, except `other`; `other` needs a `title` (one line, 1 to 40 characters, `guestInvite.practicalTitleInvalid`) and the other kinds take none; `text` is 1 to 300 characters on at most 4 lines (`guestInvite.practicalTextInvalid`); `url` is empty, `null`, or an `https://` address of at most 300 characters with a host name ending in a letters-only top-level domain, no IP address and no credentials (`guestInvite.practicalUrlInvalid`). Anything else (more than six, a kind twice, an unknown kind or key) is `guestInvite.practicalInfoInvalid` (`details.max` 6).
- `guestMails` (spec 45): a boolean, the switch for the mails to guests on this invitation (on by default). A body that holds only `guestMails` changes nothing else, writes no invitation text and is audited once per real change (`event.guestMailsSwitched`).
- `addressAfterReply` (spec 33): a boolean (`guestInvite.addressAfterReplyInvalid`), off by default. It keeps the address off the public page while a guest may still answer; the e-mail, the printed card and the share text are the host's to send and are not changed by it.

**An invitation that is switched on cannot lose its start** (`PATCH /date` answers `400 guestInvite.needsDate`: switch it off first). `POST …/enable` ("Activer l'invitation") needs the event to have a date (`400 guestInvite.needsDate`, and nothing is created), and creates the row if nothing was ever saved; on one already on it is `200` with nothing written. `POST …/disable` keeps the text and the token (switching on again gives the **same link**); `404 guestInvite.notFound` before anything was saved. `POST …/rotate` ("Changer le lien") mints a new token: **the old link stops at once**, the switch and the text are untouched, and **the join code is not changed** (nor does changing the join code change this link); `404 guestInvite.notFound` before anything was saved. The three take an empty strict body.

**Cancelling the party (spec 45, PR 7).** `POST /api/events/:slug/guest-invite/cancel` and `…/restore` (owner or co-host, `manageEvent`, CSRF, empty strict body, `204`, `no-store`). Cancel sets the cancelled state **and closes the replies** (a closing the host had already made is kept) and queues the e-mail "the party is cancelled" to every yes, maybe and waitlist reply that gave an address; restore clears the state, **leaves the replies closed** and queues "the party is on after all" to the guests who got the cancellation (and settles the cancellation of those who did not). Cancelling what is cancelled, or restoring what is not, is `204` with no write, no audit line and no mail; `404 guestInvite.notFound` before anything was saved. `GET /api/events/:slug/guest-invite/cancellation` (owner or co-host, `no-store`) answers `200 { "cancelled": boolean, "cancellable": boolean, "willMail": number, "reason": string | null }`: the number of guests the next act writes to by e-mail (the cancellation's recipients, or, once cancelled, those who got it); a number, never an address, and `0` when the box would write to nobody, in which case `reason` says why (`noAddress`, `mailsOff`, `inviteOff`, `noRelay`, `noStart`, `begun` for a restoration once the party has started, `noneTold`, `unknown`). `cancellable` is `false` for a closed event, and cancelling one is `409 guestInvite.eventClosed` (restoring is allowed).

Writes are refused on an archived event (`409 guestInvite.eventArchived`) and for a suspended client (`403 client.suspended`, which also refuses the `GET`); a closed event, and an event whose purge is held, may still be edited. One audit line per act, `event.guestInviteSaved`, `event.guestInviteEnabled`, `event.guestInviteDisabled`, `event.guestInviteRotated`, `event.guestInviteCancelled`, `event.guestInviteRestored`: the event, the account, **never a word of content**; a second tap that changes nothing writes none. **Errors** — `401`, `403 auth.forbidden`, `403 client.suspended`, `404 event.notFound`, `409 guestInvite.eventArchived`, `400 request.invalid` (a key the body does not know).

### The event's menu (spec 52): `GET`, `PUT /api/events/:slug/menu`

**`owner` and co-host** (`manageEvent`: a moderator of the event is `403 auth.forbidden`, a stranger `404 event.notFound`). What is served at the party, written once and used twice: printed on the tables (the host's console reads it) and shown on the guest invitation page under `menu` (above). **One per event**, in a table of its own (ADR 0031): saving it does not create the invitation. Both routes answer `200`, `no-store`:

```json
{
  "menu": {
    "courses": [
      { "label": "Entrée", "dishes": ["Velouté de potiron"] },
      { "label": "Plat", "dishes": ["Bœuf bourguignon", "Risotto aux cèpes"] }
    ],
    "showOnInvite": true
  }
}
```

`GET` creates nothing: before a menu is written it answers `{ "menu": { "courses": [], "showOnInvite": true } }`. `PUT` takes the **whole menu** as a strict body `{ courses, showOnInvite? }` (CSRF-gated; an unknown key, a missing `courses` or a non-boolean `showOnInvite` is `400 request.invalid`; the body takes at most 20 courses before the domain judges them) and answers the menu as stored. `showOnInvite` is `true` when absent.

- A **course** is `{ label, dishes }`: `label` is one line of at most 30 characters (may be empty), `dishes` a list of lines of at most 80 characters. At most **7 courses**, **6 dishes in a course** and **16 dishes in all**. Every line is plain text, cleaned to one line (control and invisible characters removed, runs of spaces folded); lengths count code points.
- **A blank dish is dropped, and a course left with no dish is removed**: an editor's empty rows are no error. A menu with no course removes the menu (the row is deleted; the next `GET` answers the empty menu).
- Refusals, all `400`: `eventMenu.invalid` (a wrong shape or type, an unknown key, more than 7 courses), `eventMenu.courseLabelInvalid` (a label over 30 characters), `eventMenu.dishInvalid` (a dish over 80 characters), `eventMenu.tooManyDishes` (over 6 in a course or 16 in all).
- Writes are refused on an archived event (`409 event.immutable`) and for a suspended client (`403 client.suspended`, which also refuses the `GET`); a closed event may still be edited. `POST …/duplicate` copies the menu, switch included.
- **One audit line per real change**, `event.menuSaved`: the event and the account, **never a word of the menu**. A save that changes nothing writes and audits nothing.
- **Errors** — `401`, `403 auth.forbidden`, `403 client.suspended`, `404 event.notFound`, `409 event.immutable`, `400 request.invalid` and the four codes above.

### The guests' replies, host side (spec 30): `GET`, `PUT /api/events/:slug/rsvp-form`, `POST …/rsvp-form/close`, `…/reopen`, `GET`, `POST /api/events/:slug/rsvps`, `PUT`, `DELETE …/rsvps/:rsvpId`, `POST …/rsvps/seen`, `GET …/rsvps/export`

**`owner`** (the invitation's right: a moderator of the event is `403 auth.forbidden`, a stranger `404 event.notFound`): the replies hold names and diets. Guests answer on the invitation's page (the public routes come with a later pull request of the spec); this is the host reading, correcting and exporting them. Every write is the CSRF-gated, `no-store` host route of the rest of this section, with a **strict** body: a key the route does not know is `400 request.invalid`, and every value is judged by the domain, one code each.

**The settings** (`rsvp-form`) live on the invitation's row. `GET` and every write answer `200 { "rsvpForm": { … } }`:

```json
{
  "rsvpForm": {
    "invited": true,
    "enabled": true,
    "deadline": "2026-12-01",
    "closedAt": null,
    "form": {
      "maybe": true,
      "partySize": { "enabled": true, "max": 4 },
      "kidsSeparate": true,
      "diet": true,
      "companionNames": false,
      "meals": { "enabled": false, "options": [] },
      "questions": [],
      "visibility": "off",
      "capacity": null,
      "moments": [],
      "absentNote": true
    },
    "state": "open",
    "closesAt": "2026-12-13T18:00:00.000Z",
    "erasedAt": "2027-01-12T18:00:00.000Z"
  }
}
```

`state` is where the window stands **now** on the server's clock: `off` (not asked, or the invitation is switched off), `open`, `closed` (the deadline or the start has passed, or the host closed it) or `full`; `null` with `invited: false`. `closesAt` is when replies stop on their own (`null` without an invitation); `erasedAt` is when the replies will be erased (`null` while there is no reply). `deadline` is a local day, read in the invitation's zone. Before the host first saves, `GET` answers the defaults and **writes nothing**.

`PUT …/rsvp-form` takes `{ enabled?, deadline?, form?: { maybe?, partySize?: { enabled?, max? }, kidsSeparate?, diet?, companionNames?, meals?: { enabled?, options? }, questions?, visibility?, moments?, capacity?, absentNote? } }`. The top level is strict (`400 request.invalid` for a stray key); **`form` is judged whole by the domain**: it accepts **only those eleven keys** (`absentNote`, lot 4, is the switch of the word of those who cannot come); `visibility` is `"off"` (the default), `"count"` or `"names"`, anything else `400 rsvp.visibilityInvalid`, and anything else (a key it does not know, a value that is not an object, `null`) is `400 rsvp.formInvalid`. **An absent field is left as it was; `null` clears the deadline.** The manual closing has its own door and a save never touches it. A save that changes nothing writes, audits and announces nothing. `400`: `rsvp.enabledInvalid`, `rsvp.deadlineInvalid` (not a calendar day), `rsvp.deadlineNeedsDate` (the invitation has no start), `rsvp.deadlineAfterStart`, `rsvp.formInvalid`, `rsvp.partyMaxInvalid` (1 to 10, with `min` and `max` in `details`), `rsvp.mealsInvalid` (a menu that is on holds 2 to 6 labels of 1 to 40 characters, all different without regard to case; off, it may keep a draft of 0 to 6; `min`, `max` in `details`), `rsvp.questionsInvalid` (see below), `rsvp.momentsInvalid` (see below). **`questions`** is the whole list, 0 to 3 `{ id?, label, kind: "text" | "choice", options? }`: `label` 1 to 80 characters; a `choice` holds 2 to 6 distinct options of 1 to 40 characters, a `text` none; **a question with an `id` is one of the current ones** (an unknown or repeated `id` is refused) and keeps its answers whatever its label becomes; one without gets a new stable `id` (8 lower-case hex characters) from the box. Leaving a question out removes it, but **removing a question or a menu never erases an answer already given**: it stays on the reply, with the label it was given under, and in the spreadsheet. `POST …/rsvp-form/close` ("Fermer les réponses") keeps the **first** closing instant; `POST …/rsvp-form/reopen` clears it; both take an empty strict body and answer the settings, and doing what is already done writes nothing. **A write needs the invitation**: `409 rsvp.inviteRequired` while the event has none.

**The replies.** `GET …/rsvps` (`no-store`) answers `200 { "rsvpForm", "rsvps": [ … ], "stats", "unseen", "rsvpDigest", "mailCount", "guestMails", "unsentGuestMails" }`: every reply, the figures (one function for the table, the badge and the export: `yes`, `maybe`, `no`, `waitlist` with their responses and people, the diets of those who come or may come, the menus), and `unseen`, how many were written or changed since **this account** last looked. A read marks nothing as seen. A reply is:

```json
{
  "id": "…",
  "name": "Léa Martin",
  "answer": "yes",
  "adults": 2,
  "kids": 1,
  "diet": "sans gluten",
  "message": null,
  "source": "host",
  "details": {
    "companions": [],
    "meals": [],
    "answers": [],
    "moments": [],
    "showName": false
  },
  "createdAt": "2026-11-22T10:00:00.000Z",
  "updatedAt": "2026-11-22T10:00:00.000Z"
}
```

`source` is `open`, `household` or `host`. The guest's edit token (stored only as its SHA-256) is never in an answer.

**Moments (spec 30, lot 4).** `form.moments` is the whole list, 0 to 4 `{ id?, label }` (`label` 1 to 40 characters, one line, all different without regard to case), in the order the host wants. As for a question, **a moment with an `id` is one of the current ones** (an unknown or repeated `id` is refused) and keeps its replies whatever its label becomes; one without gets a new stable `id` (8 lower-case hex characters). `400 rsvp.momentsInvalid` (`details.max` 4) for a list that is not one, a key other than `id`, `label`, `day`, `time` and `place`, a bad label or id. **The programme** (spec 33): `day` (an integer 0 to 6, the days after the invitation's first; 0 is stored as nothing), `time` (`HH:MM`, 00:00 to 23:59) and `place` (one line, 1 to 80 characters, a venue's name), each optional, `null` or empty for none; a value out of bounds is `400 rsvp.momentScheduleInvalid` (`details.maxDay`, `details.maxPlace`). The answer and the pages carry each part only when it is set. **What the form stops asking is dropped, not kept**: a moment's id carries no label of its own and a removed moment never comes back (a new one gets a new id), so the reply that chose it loses that choice at its next change, and the figures, the table and the spreadsheets only ever speak of the moments the form has **today**. A reply (the guest's, the host's, a household's) takes `moments: string[]`: **a yes or a maybe must come to at least one** moment of the form (`400 rsvp.momentsRequired`; a no brings nobody and keeps none; a form without moments ignores the field), ids the form does not have (a page written before the host removed one, a household not invited to it) are **ignored, not refused**, and are stored in the form's order, once each; `400 rsvp.momentsInvalid` when it is not a list of text. `stats.moments` is `{ id, label, yes: { responses, people }, maybe: { responses, people } }[]`, in the form's order and empty while the form has none: a reply that chose none (given before the moment existed) is counted in none. **Households**: `POST` and `PUT …/households` take `moments?`: `null` for all of the form's moments (the default, and what a list naming every moment becomes, so a moment added later reaches the household too), else 1 to 4 distinct ids **of the form's moments** (`400 household.momentsInvalid` otherwise, a list while the form has none included); absent on a change, they stay as they were. A household row carries `moments` (the ids, or `null` for all), and the household's reply, whoever types it, is judged by the moments it is invited to. **Spreadsheet**: one column per moment of the form, after the diet and before the questions, headed by its label (formula-neutralised like any header); the cell is `1` when a yes or a maybe comes to it. In the caterer's file the column follows the children and holds the people of that yes (the total line adds them up).

**Limited places and the waiting list (spec 30, lot 4).** `form.capacity` is a whole number of people from 1 to 2000 (children included), or `null` for no limit (the default); `400 rsvp.capacityInvalid` (`details.min`, `details.max`) otherwise. Lowering it under the people already coming **evicts nobody**: the page just says `full`. `state` is `full` (and `GET /api/i/:token` says so) once the people of the `yes` replies reach the capacity; a reply may still come in that state. **The waiting list is decided inside `admit`, in the write transaction** (the same function the honeypot judges read-only): a guest's `yes` that is **new**, or a `no`/`maybe` turned into a yes, is admitted when the people of the _other_ `yes` replies plus its own stay **within the capacity, whole** (never partly); otherwise it is **stored as `waitlist`** and the answer (`201`, `200` or `PUT`) says `answer: "waitlist"`. **A held `yes` whose people stay equal or shrink is always admitted**, even if the host lowered the capacity under the people already coming (editing a diet note never evicts); **a held `yes` that grows beyond the places left is refused `409 rsvp.full`**, whole, and what is stored (the reply and its seats) is left untouched. A waiting-list entry **takes no place**, and a reply already on the list whose guest says `yes` again **stays on the list** even if places are free (the host promotes by hand; the guest may change to a maybe or a no, and a later yes is judged like a new one). **Never counted**: the waiting list is not in the public `proof` (count and names), nor in the people at a moment, the caterer's panel, file or printed list; `stats.waitlist` tells the host how many replies and people wait. The waiting list is promoted **oldest first** (the host's tab sorts it by arrival, and a promotion past the capacity asks for a confirmation). The public page tells `form.limited` (the places are limited), never the number nor how many are taken. **The host decides**: `POST …/rsvps` and `PUT …/rsvps/:id` are not held to the capacity; a waiting-list reply is **promoted** by sending it as `answer: "yes"`, and kept on the list by sending `answer: "waitlist"` unchanged (only a reply already on it may be sent as `waitlist`: `400 rsvp.answerInvalid` otherwise).

**The lot 2 fields of a reply** are judged against the form of the moment and ignored (not judged) when the form does not ask for them. `companions` and `meals` are **by position** (the guest is person 1, the first companion person 2): a blank entry in the middle stays blank so a name and a menu keep their person, trailing blanks are dropped, and at most the party's size minus one companions and the party's size menus remain. `companions`: first names of 0 to 40 characters (`rsvp.companionsInvalid`, `rsvp.companionTooLong`, `rsvp.companionsTooMany`). `meals` (a `yes` only, when the menus are on): each one of the current menus or blank (`rsvp.mealsInvalid`, `rsvp.mealsTooMany`); **a menu the host has since changed is `400 rsvp.mealNotOffered`**, whose sentence says the choices changed, and the guest's page then reads the form again and keeps what was typed. `answers` (`{ questionId, value }[]`; `value` 0 to 120 characters, or one of the options of a `choice`, else `400 rsvp.answerNotAnOption`, handled like a changed menu): an answer to a question the form does not ask is **ignored** (the guest's page may be older than the host's change), a question answered twice is `rsvp.answersInvalid`; one entry is stored per question asked, with its label of the day (`rsvp.answerTooLong`). A `no` keeps no companion, menu or answer to a question asked today. **A change keeps what the form no longer asks**: companions and menus when switched off, and the answers to removed questions, **through a `no` as well** (yes, no, yes loses none); at most 12 answers are kept, the oldest removed questions' going first. The public page's `rsvp.form.meals.options` is empty while the menus are off. **Who comes**: `rsvp.form.visibility` tells the page what the host shows, **to anyone who has the invitation link** (a count can reveal one person's reply at a small party, and the host's hint says so). `showName` (a boolean, the box "Montrer mon prénom aux autres invités", beside which the page shows the first word of the typed name it would publish) is **the guest's own choice**: read only while `visibility` is `names` and only for a `yes` (a non-boolean is then `400 rsvp.showNameInvalid`); in every other case it is ignored and stored `false`, so **a guest's change while `visibility` is not `names` stores no tick**. **A household's reply named as the household** (its name equal to the household's, without case or extra spaces: "Famille Martin" on the Martins' link, as the page fills it in) **is stored with `false` whatever was sent** (`submitRsvp`, and `updateOwnRsvp` by the link or by the reply's own token when it is filed under the household), and **loses its tick when the host files it under that household or renames the household to its name** (`attachRsvpToHousehold`, `saveHousehold`; `updatedAt` unchanged; migration 040 withdrew the ticks 3.18.0 stored): its first word is nobody's first name. On the household's link the page does not offer the box for it. **When the host saves `visibility` away from `names`, every tick of the event is withdrawn in the same write** (`GuestRsvpRepository.clearShownNames`, one `UPDATE`, no `updatedAt` change): guests tick again when `names` comes back. The host can never tick it for a guest: `POST` and `PUT …/rsvps` refuse the key (`400 request.invalid`, it is not in the body), a host's correction keeps the guest's tick only while `visibility` is `names` and the name is unchanged, and turning a yes into a no takes it back. `rsvp.proof` (`{ count, names }`) is present only when `visibility` is not `off` and replies are asked: `count` is the people in the `yes` replies, `names` the **first word** of the name of at most three `yes` guests who ticked the box, oldest first, and only when `visibility` is `names`. Never a `no`, a `maybe`, a waiting-list entry, a word or a diet; it is read from two figures (a sum and a bounded list), never from the replies.

`POST …/rsvps` ("Ajouter une réponse", `201 { "rsvp" }`) and `PUT …/rsvps/:rsvpId` (the whole reply is sent again, `200 { "rsvp", "guestMail"? }`, the id, source and creation instant stay; **spec 45:** `guestMail` is present only when the correction promoted a reply from `waitlist` to `yes` and the guest had given an address: `"sent"` (the e-mail left), `"held"` (it waits for the day's sending limit and the retention sweep sends it, 72 hours at most and never after the start) `"held"` is also the answer when the relay did not answer within about five seconds (the delivery goes on and settles the row) or a store failed before the mail was claimed (the row stays queued); or `"unsent"` (the relay refused it, or it could not be queued: it is not retried); a reply with no address, a box with no relay or an invitation that does not mail says nothing) take `{ name, answer, adults?, kids?, diet?, message?, companions?, meals?, answers? }` and are judged by the **same form a guest's reply is**. **A reply typed by the host is not held to the places** (the host decides); only a ceiling of 1 000 replies per event applies (`409 rsvp.tooMany`). `400`: `rsvp.nameInvalid`, `rsvp.nameEmpty`, `rsvp.nameTooLong`, `rsvp.countInvalid` and the other `rsvp.*` codes of the form (the reply's own answers, bounds and lengths). `PUT` **keeps what the form no longer asks**: a host who switched off "allergies", "how many" or the separate children question after guests answered does not wipe what they gave by correcting a name (the stored diet, adults and children stay). A reply **on the waiting list** stays there when `answer: "waitlist"` is sent back unchanged (only a reply already there may be sent so); `yes` is the promotion, and a host cannot move any other reply onto the list. `DELETE …/rsvps/:rsvpId` answers `204`, needs **no invitation** (replies outlive one that was switched off) and **is allowed on an archived event**, so names stay removable: it is the one write that is. `404 rsvp.notFound` for a reply that is not this event's or is already gone. `:rsvpId` is a UUID (`400 request.invalid` otherwise).

**Spec 45:** every reply of the list carries `hasMail` (a boolean: the guest gave an address; **never the address**, and the single-reply answers of `POST`/`PUT …/rsvps` say `false`: the list is the source) and `mailOnPromote` (a boolean, the same kind of fact: promoting this reply from the waiting list would e-mail the guest **now**, that is the reply has an address **and** the box has a relay, `GUEST_MAILS` is on, the invitation's switch is on and not cancelled, the event and its client are open and the party has a start date; the page promises "Confirmer et prévenir par e-mail" only then), `mailCount` is how many replies hold an address, `guestMails` is the invitation's switch for the mails to guests and `unsentGuestMails` how many mails to guests could not leave in time (the day's limit, a gap, the quiet hours; a number, nothing more, `0` once the party has begun). `rsvpDigest` says whether **this account** ticked the daily summary by e-mail for this event (spec 32, R2). `PUT /api/events/:slug/rsvp-digest` (`{ "on": boolean }`, strict, `204`, `no-store`) ticks or unticks it: **the owner's own** row only (a moderator is `403 auth.forbidden`, a stranger `404 event.notFound`), nothing audited or announced; it needs the account's "replies" e-mail switch on (`GET /api/me/mail-preferences`) to have any effect. `POST …/rsvps/seen` (empty strict body, `204`) says the host looked: the badge counts from now on. It is kept per member on the server, so it follows them from one device to another.

`GET …/rsvps/export?view=all|caterer` (default `all`) sends the replies as a spreadsheet: `Content-Type: text/csv; charset=utf-8` with a byte-order mark, `Content-Disposition: attachment; filename="<slug>-reponses.csv"` (`<slug>-traiteur.csv` for `caterer`, the people who come and no word), `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`. The headers are in the invitation's language. `all` is one line per reply: name, answer, adults, children, **companions, menus**, diet, **one column per question of the form** (then one for each removed question that still holds answers, headed by the label of the most recently updated reply that answered it; a question removed and added again is a new question, with its own column), message, origin, change instant; `caterer` is **only the replies of those who come** (`yes`: never a `maybe`, a `no`, a waiting-list entry, a companion or a word): name, adults, children, menus, diet, where a reply's menus are written each once with how many when more than one (`Poisson ×2, Végé`, blank entries counted for nobody), then **a last line `Total`** adding up the adults, the children and the menus of those lines. The diet is health data: the file is the owner's, audited like the other (`event.rsvpsExported`, never its content). It goes through the concurrency bound the ZIP exports share (two at a time per account, `429 rate.limited` beyond, and four on the box, `503 service.notReady` beyond), and a `HEAD` is answered without a slot or an export. Any other query key is `400 request.invalid`.

**A host's own add or edit is not news to them**: if they had nothing unseen before it, `unseen` stays at 0; unread replies from guests are never hidden by it. Reads and writes are refused for a suspended client (`403 client.suspended`); every write but `DELETE …/rsvps/:rsvpId` is refused on an archived event (`409 guestInvite.eventArchived`); a closed event may still be read, corrected and exported. A reply that disappears between the read and the write (a concurrent delete) is `404 rsvp.notFound` with no audit line and no signal. **Audit**: one line per act, `event.rsvpFormSaved`, `event.rsvpsClosed`, `event.rsvpsReopened`, `event.rsvpHostAdded`, `event.rsvpHostEdited`, `event.rsvpHostDeleted`, `event.rsvpsExported`: the event and the account, **never a name, a diet or a word**. Each change also publishes a content-free `{ "type": "rsvp.changed" }` signal on the **moderation** stream only (never the wall's). The retention sweep erases replies 30 days after the event closed or 60 days after the party's start (or after the date was last saved, if later), whichever comes first, **whatever the purge hold says** (they are names and diets, not an album). **Errors** — `401`, `403 auth.forbidden`, `403 client.suspended`, `404 event.notFound`, `404 rsvp.notFound`, `409 rsvp.inviteRequired`, `409 rsvp.tooMany`, `400 request.invalid`, and the `400 rsvp.*` codes above.

`GET /api/events/:slug` carries `unseenRsvps` (an integer) **in the owner's answer only**: the badge of the replies entry, counted for the caller's own account. It is absent for a moderator.

**The guest list (spec 30, lot 3)** is the owner's too, and optional: nothing in EventSlide needs it, and **no contact (e-mail address, phone number) is ever held**: the host sends each link from their own applications and notes "relancé" by hand. A **household** is a name (1 to 80 characters, one line), the **places** kept for it (1 to 10), a **personal link** and the host's reminder note. At most **500 households per event**. Every answer carrying a household is `Cache-Control: no-store` (it carries the link). A household is:

```json
{
  "id": "…",
  "name": "Famille Martin",
  "places": 4,
  "moments": null,
  "token": "7QX0M4TZ2KD9WB3H",
  "remindedAt": null,
  "createdAt": "2026-11-23T10:00:00.000Z",
  "updatedAt": "2026-11-23T10:00:00.000Z",
  "reply": { "id": "…", "answer": "yes", "people": 4 }
}
```

`token` is the link's secret, **kept in the clear** so that the host can show the link again: the page is `/i/<invitation token>#f=<token>` (see ADR 0017). `reply` is the reply filed under the household (`null` while there is none: "sans réponse"; a household that said `no` has replied).

- `GET …/households` answers `200 { "households": [ … ] }`, in the order they were listed (a pasted list keeps its order). A read: it works on a closed or archived event.
- `POST …/households` (`{ name, places, moments? }`) answers `201 { "household" }` with a fresh link. It needs the invitation (`409 rsvp.inviteRequired`), and answers `409 household.tooMany` at the 500th. **Names are not unique**: only the paste folds duplicates, `POST` and `PUT` accept the same name twice. `400`: `household.nameInvalid`, `household.nameEmpty`, `household.nameTooLong` (`details.max` 80), `household.placesInvalid` (`details.min`, `details.max`), `household.momentsInvalid` (`details.max` 4).
- `POST …/households/import` (`{ text }`, at most 40 000 characters) is "Coller une liste": **one household per line, `Nom ; places`** (a tab, as a spreadsheet copies it, is the same separator; **the empty cells at the end of a line are dropped first**, so `Dupont<tab>3<tab>` keeps its 3 places, and the last separator left splits). It answers `201 { "households": [ … ], "skipped": [ { "line", "reason" } ] }`. **Tolerant, and it says what it left out**: a blank line is nothing; a line without a number keeps one place; `reason` is `name` (empty, or over 80 characters), `places` (not a whole number from 1 to 10) or `duplicate` (a name already in the list or above in the paste, **without regard to case and accents**). `line` counts the paste's lines from 1, blank ones included. **All or none**, audited **after** the write: a paste that would take the list past 500 is `409 household.tooMany`, and one of more than **300 lines** is `400 household.importTooLong` (`details.max` 300); a text that is not text is `400 request.invalid`. A paste with nothing to add stores, audits and announces nothing. Declared before `households/:householdId`.
- `PUT …/households/:householdId` (`{ name, places, moments? }`) changes the name and the places and keeps the link, the note and the reply, and answers `200 { "household" }`. `DELETE …/households/:householdId` answers `204`: **the household's reply is kept, detached** (its `householdId` back to `null`, in the same transaction that deletes the household, so no reply is ever left pointing at it); it is the one write allowed on an archived event, as the list holds names. `404 household.notFound` for an id that is not this event's or is gone; `:householdId` is a UUID (`400 request.invalid` otherwise).
- `POST …/households/:householdId/rotate` ("Changer le lien", empty strict body) gives a new link and **the old one stops at once**, and `POST …/households/:householdId/reminded` ("Relancé") notes the instant in `remindedAt`; both answer `200 { "household" }`.
- `POST …/rsvps/:rsvpId/household` (`{ householdId }`, a household of this event or `null` to detach) is "Associer à un foyer": it files the reply under the household and answers `200 { "rsvp" }`. **One reply per household**: `409 household.alreadyAnswered` when another already answers for it (decided inside the write), **`400 household.placesExceeded`** (`details.places`, `details.people`) when the reply's people exceed the household's places (detaching has no such limit), `404 household.notFound`, `404 rsvp.notFound`. It changes nothing else, **not even the reply's `updatedAt`** (the badge counts what guests wrote, not the host's filing).
- A reply carries `householdId` (the household it is filed under, or `null`), and `stats` carries `noReply: { households, places }`: the households with no reply and the places kept for them. `PUT …/rsvps/:rsvpId` on a reply filed under a household is judged by **the household's places**, not the form's maximum.
- Reads and writes are refused for a suspended client (`403 client.suspended`) and every write but the deletion is refused on an archived event (`409 guestInvite.eventArchived`). **Audit**, without any name: `event.householdsImported`, `event.householdDeleted`, `event.householdTokenRotated` (adding, changing, noting a reminder and filing a reply are not audited). Each change publishes the content-free `rsvp.changed` signal on the moderation stream. The retention sweep erases the households with the replies, on the same dates, **whatever the purge hold says**.

### Browser notifications for the host (spec 30, lot 4): `GET /api/push/key`, `POST` and `DELETE /api/events/:slug/push-subscription`

Web Push, **off unless the box has `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`**: every route below except the key is then `404 push.disabled` (a `DELETE` still answers `204`, so a stale subscription can be cleaned up). The security notes are docs/SECURITY.md §29 and ADR 0017.

- **`GET /api/push/key`** (a signed-in account, `no-store`) answers `200 { "publicKey" }`: the 65-byte uncompressed P-256 point in unpadded base64url, the `applicationServerKey` a browser subscribes with. `401` without a session. Without keys it answers `200 { "publicKey": null }` (push is off), not a 404, so a console that asks on every page leaves no failing request behind.
- **`POST /api/events/:slug/push-subscription`** is **the event's owner's** (`403` for a moderator, `404` for a stranger or another event's owner) and takes what a browser's `PushSubscription.toJSON()` holds, `{ endpoint, keys: { p256dh, auth }, expirationTime? }` (the last is ignored; any other key is `400 request.invalid`). It answers **`204`, no-store, with nothing of the subscription**. Subscribing again with the same browser (same endpoint, event and account) refreshes its keys. `400 push.endpointInvalid` (not an https address of the shape the allowlist reads: no credentials, port or fragment, at most 2048 characters, an ASCII host name), `400 push.endpointNotAllowed` (an IP address, or a host that is not one of `*.push.services.mozilla.com`, `fcm.googleapis.com`, `*.notify.windows.com`, `web.push.apple.com`, or of the operator's `PUSH_ALLOWED_HOSTS`, which replaces them), `400 push.keysInvalid` (`p256dh` is not 65 bytes starting with 0x04, `auth` not 16 bytes, base64url), `409 push.tooMany` (ten browsers per account and event, decided in the write), `409 guestInvite.eventArchived` on an archived event. CSRF like every write.
- **`DELETE /api/events/:slug/push-subscription`** (`{ endpoint }`, any member of the event) removes **this account's** subscription of that browser and answers `204` **whether there was one or not**: it says nothing of what exists, and works with the feature off or the event archived.
- **`DELETE /api/push-subscriptions`** (`{ endpoint }`, a signed-in account, CSRF) removes **this account's** subscriptions of that browser **for every event** and answers `204` whether there were any or not. The web console calls it before a sign-out, so that a shared computer stops receiving the account's notifications. Only the session's own rows can be reached.
- **What is sent** (by the box, to the push service, never by a route): at most **one message per event and per five minutes**, to the owners' subscribed browsers only (the role is read on each send), `{ "v": 1, "type": "rsvp.new", "slug", "count" }`, encrypted (RFC 8291 `aes128gcm`, one record) with a VAPID token (RFC 8292, ES256, audience the push service's origin, expiry within 24 hours) and a `TTL`. **Never a name, a diet, a word or an answer.** The count is the number of `rsvp.changed` signals since the last message (the host's own changes count too). A `404` or `410` from the push service, keys that are not a point of the curve, or an endpoint the allowlist no longer allows removes the subscription; a timeout, a 5xx, a redirect or a refused signature keeps it and is logged by its status alone.

### Messaging channels (spec 27): `GET /api/events/:slug/channels`, `DELETE /api/events/:slug/channels/:bindingId`

The host's "Groupe Telegram" panel. **There is no public route for the channel**: messages come in by an outbound long poll,
never a webhook.

`GET` (a **moderator** may read; `Cache-Control: no-store`) answers
`200 { "available", "botUsername", "allowed", "readsAllMessages", "bindings": [{ "id", "channel", "title", "boundAt", "photoCount" }] }`:

- `available` is whether this box has a bot (`TELEGRAM_BOT_TOKEN` set and accepted by Telegram); with `false`, `botUsername` is
  `null` and the panel explains that the operator has to set a token.
- `botUsername` is the bot's public handle, to add to the group.
- `allowed` is whether the client's plan includes messaging channels (always `true` for an event with no client).
- `readsAllMessages` is `boolean | null`: `null` when there is no bot; `true` when the bot's privacy mode is off (it sees every message of its groups); `false` when it sees only the groups it administers, in which case the panel warns the host. It is read from `getMe` at start-up and cached: turning privacy mode off in BotFather needs a restart of EventSlide, and the bot has to be re-added to groups it was already in. No call is made per page load or per group.
- `title` is the group's title as Telegram showed it when it was linked; `photoCount` counts the media received through that
  binding and is **not** decremented when a sender erases themselves. No conversation reference, sender key or name is in the
  response.

`DELETE /channels/:bindingId` (the **owner**) answers `204` and unlinks the group: later messages from it are ignored and its
queued media are dropped. The binding is resolved **inside the event** the path names: another event's binding, an unknown id
or one already unlinked is `404 channel.bindingNotFound`; an id that is not a uuid is `400`. `allowTelegram` is switched with
`PATCH /events/:slug/settings` like the other event settings; turning it on for a client whose plan has no channels is
`400 client.channelsNotAllowed`. A group is linked from Telegram itself (`/soiree CODE`), never from here.

### `GET /api/events/:slug/top-photos`

"Photo de la soirée". Query: `limit` 1..50, default 10 — bounded low on purpose, because
the panel is projected and a podium of forty photos is not a podium.

Only photos that are on the wall are ranked, and `limit` counts those: a photo the host has since
hidden or rejected keeps its reactions but neither takes a place nor uses one up, so the panel
asked for three answers the three best photos on the wall (fewer when fewer have reactions).

**200**

```json
{
  "items": [
    {
      "photoId": "…",
      "thumbUrl": "/api/events/camille-et-sacha/photos/…/thumb",
      "counts": { "love": 12, "laugh": 3, "wow": 0, "cheers": 5, "clap": 1 },
      "total": 21
    }
  ]
}
```

Only the thumb is offered: the panel is a podium of small tiles beside the wall, and a
second full-size URL per entry would have the projector fetch megabytes it never renders.
`Cache-Control: no-store`.

### `GET /api/events/:slug/stats`

The host's statistics page ("how did the evening go?"). Moderator or owner, any event status.
Takes no parameter: a query string is `400 request.invalid`.

Everything is **derived** from the photographs, guests and reactions as they are when you ask, never
from a counter, so an erased guest or a deleted photograph is gone on the next read. A photograph the
operator took down is in no figure, reactions included. "Photos" here means **sends**, photographs and
videos alike.

**200**

```json
{
  "uploads": {
    "total": 412,
    "byQuarter": [{ "start": "2026-06-20T19:15:00.000Z", "count": 12 }]
  },
  "photos": { "pending": 0, "published": 380, "rejected": 18, "hidden": 14 },
  "guests": { "joined": 86, "contributors": 51, "revoked": 1, "activeNow": 74 },
  "reactions": {
    "total": 940,
    "byKind": { "love": 400, "laugh": 210, "wow": 120, "cheers": 130, "clap": 80 }
  },
  "topContributors": [{ "displayName": "Léa", "photos": 22, "reactions": 71 }],
  "anonymousContributors": { "guests": 9, "photos": 31 },
  "engagement": {
    "since": "2026-11-14",
    "galleryViews": 57,
    "galleryArchiveDownloads": 12,
    "guestSaves": 42
  }
}
```

- `byQuarter`: sends per **15-minute UTC slot**, sparse (empty slots are absent), in time order. The
  client regroups into the reader's local hours; every real time zone is a whole number of quarters
  from UTC, so that is exact where UTC hours would shift a half-hour zone's bars.
- Invariant: `uploads.total` = the four statuses = the sum of `byQuarter`.
- `guests.joined` counts every guest row, the ones the host removed included; `activeNow` is the same
  five-minute window as the guest list and excludes removed guests. A guest the operator's takedown
  left nameless stays counted in `joined` (and never appears below).
- `topContributors`: at most ten guests with a first name and at least one **published** send, most
  sends first, then most reactions received **on those sends**, then guest id. Removed guests are left
  out. Guests without a first name are folded into `anonymousContributors`, never listed.
- `engagement`: `null` until a first album open, ZIP launch or guest save was counted, then `{ "since": "2026-11-14", "galleryViews": 57, "galleryArchiveDownloads": 12, "guestSaves": 42 }`: the sums over the days, `since` being the first day counted, which a first guest save can start (nothing was measured before it), so `galleryViews` and `galleryArchiveDownloads` can be 0 while `engagement` is not `null`. A view is a **served** load of the album page (a revoked, expired or locked link, or a wrong password, counts nothing); a ZIP is counted at launch, finished or not; a save is one granted request of a guest saving a photograph from the feed (`GET /api/events/:slug/photos/:photoId/save`), counted before the bytes flow and never for a refusal; a resumed (`Range`) or repeated request is a request of its own and counts again. Integers per event and UTC day: no identity is stored.

`Cache-Control: no-store`.

**Errors** — `401` without a session, `404 event.notFound` (not a member, or the operator took the event
down), `403 client.suspended` (the page shows first names), `400 request.invalid` on any parameter.

### `PATCH /api/events/:slug/photos/:photoId/status`

```json
{ "decision": "publish" }
```

`decision` ∈ `publish | reject | hide` — the host's **verb**, never the resulting state.
The two vocabularies are kept apart so a client can never post a status it invented, and
so the status machine stays free to grow a state no keystroke maps to. **204**.

An optional `"ifStatus"` (a photo status) makes the decision conditional: it applies only if the photo is in that status at that moment, otherwise `409 moderation.statusChanged` and nothing changes, nothing is announced. An undo (spec 39) sends the status it undoes from, so it never brings back what another moderator moved since. A photo the operator took down or a guest erased is `404 photo.notFound` for this route, so an undo cannot bring those back either.

**Errors** — `409 event.notModeratable` on an archived event,
`409 photo.illegalTransition`, `409 moderation.statusChanged`, `404 photo.notFound`.

### `GET /api/events/:slug/moderation`

The console's one read: one tab of the queue, plus the badge. The event page's "Remove from screen" block reads this same queue (`status=published&limit=4`, newest upload first, the order of the wall's playlist) and decides through `PATCH …/photos/:photoId/status` with `hide` (spec 39): no route of its own.

Query: `status` ∈ `pending | published | rejected | hidden | all` (default `pending`),
`limit` 1..200 (default 60), `by=published` (only with `status=published`: the newest **publication** first instead of the newest upload, spec 39; `400` on any other tab). **No `cursor`** — sending one is a `400 request.invalid`,
for the reason `nextCursor` is always `null` below. The cursor-paged surface is
`GET /api/events/:slug/photos`.

**200**

```json
{
  "items": [
    {
      "id": "…",
      "status": "pending",
      "thumbUrl": "/api/events/camille-et-sacha/photos/…/thumb",
      "displayUrl": "/api/events/camille-et-sacha/photos/…/display",
      "width": 2560,
      "height": 1707,
      "caption": "Les confettis",
      "authorName": "Léa",
      "createdAt": "2026-06-20T21:04:11.031Z",
      "kind": "photo",
      "videoUrl": null,
      "durationMs": null,
      "allowedDecisions": ["publish", "reject"]
    }
  ],
  "pendingCount": 12,
  "nextCursor": null
}
```

A row carries the **caption itself**, not a flag saying one exists. The host is deciding
whether that text is projected at the size of the room, and a badge is exactly what does
not let them read it. `authorName` is the sender's display name, resolved server-side in
one batched read, and `null` for a guest who stayed anonymous or for a host's own
upload — the client picks the French for an unattributed photo, and the server never
invents a name. `width` and `height` are the intrinsic size, so the grid is laid out
before the thumbnails arrive.

`allowedDecisions` is the list of decisions this photo may take **now**, in the order `publish`,
`reject`, `hide`, and it is the server's own reading of the photo status machine
(`allowedDecisionsFrom`, derived from `allowedTransitionsFrom` rather than copied from it): a decision
is listed when the status it produces is a legal move from the photo's status. A `pending` photo
lists `publish` and `reject`; a `published` one `reject` and `hide`; a `rejected` one `publish`; a
`hidden` one `publish` and `reject`. The console offers exactly these buttons and keeps no table of its
own, so a button never ends in `409 photo.illegalTransition` and a no-op (`publish` on a photo already
on the wall) is never offered. The gallery rows of `GET /photos` do not carry it: no client consumes that
read.

A moderation row may say more than a wall item, because a moderator is not the room. It
still carries no content hash, no storage key, no path — and no byte size, because
nothing renders one.

`pendingCount` is across the whole event rather than the page in hand: a badge that
shrank to the page size the moment a `limit` was applied would under-report the work
left. `nextCursor` is always `null`, and this queue is deliberately not cursor-paged —
the ordering is applied to the whole filtered set _before_ `limit`, so the oldest pending
photo cannot be pushed off the page by newer arrivals, and a cursor names a position in a
stable order that this one does not have. That is why the request refuses a `cursor`
rather than accepting one it would silently drop; `null` is reported rather than the key
omitted, so the client reads one shape either way. The pending tab is oldest first
for the same reason; every other tab is newest first, because there the host is looking
at what just happened.

`Cache-Control: no-store`. This is the one surface that shows photos the host has not
approved.

### `POST /api/events/:slug/moderation/bulk`

```json
{ "photoIds": ["…", "…"], "decision": "publish" }
```

**200**

```json
{ "applied": ["…"], "skipped": ["…"] }
```

`decision` is the same closed set as the single decision: `publish | reject | hide`.
`photoIds` is 1..200 UUIDs — bounded because a bulk action is a screenful, not an entire
album, and an unbounded array would let one request hold a transaction open across four
thousand rows.

A batch **skips** items whose transition is illegal rather than failing wholesale — a
bulk action across a screenful must not be lost because one photo was already rejected.
Ids from another event are neither applied nor reported: listing them as skipped would
confirm that a photo the caller may not see exists.

**Errors** — `409 event.notModeratable` on an archived event. A single illegal
transition is a skip, not an error.

---

### `POST /api/client/invitations/:invitationId/approve`

An owner of a client lets an operator's invitation into that client in (the operator guard's R1,
docs/SECURITY.md §20). **Only with `SITE_ADMIN=on`**: off, the whole `/api/client` space is unmounted and
every path in it is `404 route.notFound`, status, body and headers exactly as for a path nobody wrote.

An operator's invitation into a client **that has an event or a member** is written as waiting (`pendingApproval`),
and opens nothing, as a link or a mail, until an owner of that client approves it here. Approving
records who approved and when and does nothing else: the link is not spent and no account is created,
so the invitee still has to open it and accept.

- **Auth:** a signed-in, enabled account (`401 auth.required` otherwise) that is an **owner of the
  invitation's client** and **does not operate the box**. The caller is the session's; the request names
  no actor, and a body is ignored.
- **Request:** no body. `:invitationId` is the id the operator's invitation answered with, a UUID shape
  (`400 request.invalid` otherwise). It is an id and not a secret: it opens nothing by itself.
- **Response:** `204`, also when the invitation was already approved (nothing changes and nothing is
  written). The line `invitation.approved` is written to the audit log before the approval is recorded.

| Code                  | Status | When                                                                                                                                                                                                                                                                 |
| --------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.forbidden`      | 403    | A member of the client who is not an owner; **an operator**, whether or not the client made them an owner. `details.required: "owner"`                                                                                                                               |
| `invitation.notFound` | 404    | An unknown id; another client's invitation; an invitation to an event, or one that never waited for anyone; a password-reset link; one already spent, revoked or expired; and a caller with no part in the client (an operator included). One answer for all of them |

### `POST /api/client/password-resets/:requestId/approve`

**Another** owner of an account's client lets an operator be handed that account's password-reset link (the
operator guard's R2, docs/SECURITY.md §20). **Only with `SITE_ADMIN=on`**, like the rest of `/api/client`, and
only meaningful on a box with no mail relay and `OPERATOR_RESET_LINKS=copyLinkWithOwnerApproval`: the request
is the `approvalId` that `POST /api/site/accounts/:userId/password-reset` (§1) answered, and the operator tells
the owner the id by whatever channel they already use. It is an id and not a secret.

Approving hands nobody a link. It records who approved and when, which makes the request redeemable **once, by
the operator who made it**, who is then given a link that did not exist until that moment.

- **Auth:** a signed-in, enabled account (`401 auth.required` otherwise) that is an **owner of the account's
  client**, **does not operate the box** and **is not the account being reset**. The caller is the session's.
- **Request:** no body. `:requestId` is a UUID shape (`400 request.invalid` otherwise).
- **Response:** **204**, also for a request already approved (nothing changes, nothing is written). The line
  `account.resetApproved` is written before the approval is recorded.

| Code                    | Status | When                                                                                                                                                                                                                                               |
| ----------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auth.forbidden`        | 403    | A member of the client who is not an owner; **an operator**, whether or not the client made them an owner; the account the reset is for. `details.required: "owner"`                                                                               |
| `reset.requestNotFound` | 404    | An unknown id; an invitation's; a request already spent, revoked or expired; a request for an account of **another client**, of **none** or of **two**; and a caller with no part in the client (an operator included). One answer for all of them |

### `GET /api/me/limits`

What the signed-in account reads of its own clients' ceilings and use (roadmap §10.5, G2-16 / P3-17): what
the operator allows, what has been used against it, and how close that is. **Only with `SITE_ADMIN=on`**:
off, the route is unmounted and answers `404 route.notFound`, status, body and headers exactly as for a path
nobody wrote.

- **Auth:** a signed-in, enabled account (`401 auth.required` otherwise). **Whose limits they are is never
  the request's to say**: the route takes no parameter (`400 request.invalid` for any), and the answer is
  the caller's own memberships and nobody else's.
- **Response:** `200`, `Cache-Control: no-store`.

```json
{
  "clients": [
    {
      "id": "6f1c…",
      "name": "Atelier Alpha",
      "role": "owner",
      "suspended": false,
      "ceilings": {
        "maxEvents": 5,
        "maxTotalBytes": 5000000000,
        "maxEventQuotaBytes": null,
        "maxRetentionDays": 30,
        "clipsAllowed": true,
        "booksAllowed": true,
        "channelsAllowed": false,
        "liveAllowed": true,
        "maxLiveDays": 3,
        "maxEventsPerPeriod": 6,
        "periodStartedAt": "2026-01-01T00:00:00.000Z"
      },
      "usage": { "events": 4, "eventsCreatedInPeriod": 4, "usedBytes": 4600000000 },
      "meters": [
        { "kind": "events", "used": 4, "max": 5, "level": "warning" },
        { "kind": "eventsPerPeriod", "used": 4, "max": 6, "level": "ok" },
        { "kind": "storage", "used": 4600000000, "max": 5000000000, "level": "warning" }
      ],
      "firstEventDay": null
    }
  ]
}
```

`null` is "no ceiling". `clients` is empty, `200`, for an account in no client (the box's operator
included). `usage.events` counts events in every status; `usedBytes` is the admission figure the byte
ceiling is judged against (photographs of every status and the staged source of each clip). A `meters`
entry exists only for a ceiling that has a bound, and its `level` is decided once, by the server:
`ok` below 90 per cent, `warning` from 90 per cent up to the ceiling, `reached` at or past it (past it
is possible: lowering a ceiling never deletes anything). The banner and the client space page show
exactly this and compute nothing.

`firstEventDay` (`YYYY-MM-DD` or `null`, spec 54 point 2.3) is the event date the person gave when they signed
up, offered so that the first event's form arrives filled. It is set only for an **owner** whose account has
**no event in any of its clients**, when that date is **today or later** (read in Europe/Paris) and the signup
request **is still held**: it is erased 30 days after the account is opened (`POST /api/signup` below), and there
is nothing to offer from then on. The browser fills the field only when the caller's event list is empty too.

```
GET /api/me/limits?clientId=… → 400 request.invalid   (no parameter exists to name another client with)
```

### `GET /api/me/mail-preferences`

What the signed-in account chose to receive by mail about its events (spec 32, ADR 0019). **On every box**, with or
without `SITE_ADMIN` (a self-hoster's account has the same two switches).

- **Auth:** a signed-in, enabled account (`401 auth.required` otherwise). **The account is the session's**: the route
  takes no parameter that could name another one.
- **Response:** `200`, `Cache-Control: no-store`.

```json
{ "rsvp": true, "event": true, "available": true }
```

`rsvp` is the family of the guests' replies (the calendar notices, and the daily summary an owner ticks event by
event), `event` the family of the life of the account's events. **Both are `true` for an account that never touched
them.** `available` is `true` when the box can deliver mail **and** `HOST_MAIL_NOTICES` is not `off` (the same fact
as `features.hostMail` of `GET /api/about`): the page offers the switches only then, and they can still be set
when it is `false`. The security mails of the account and the warning before the guests' replies are erased have no
switch and are not here.

### `PUT /api/me/mail-preferences`

`{ "rsvp"?: boolean, "event"?: boolean }` → `204`, `Cache-Control: no-store`. A switch left out stays as it was; a key
other than these two, or a value that is not a boolean, is `400 request.invalid`. A change that changes nothing writes
nothing; one that does is audited as `account.mailPreferencesChanged` (the account only: not which switch). CSRF-gated like
every write; `401 auth.required` without a session.

### `GET /api/me/feedback`

The signed-in account's own side of the hosts' feedback (spec 43, ADR 0025). **`Cache-Control: no-store`**, on every box.

- **Auth:** a signed-in, enabled account. **The account is the session's**: no parameter names another one.
- **Response:** `200`.

```json
{
  "enabled": true,
  "site": "eventslide.fr",
  "ask": {
    "eventSlug": "camille-et-sacha",
    "eventName": "Camille et Sacha",
    "photoCount": 12,
    "startsAt": "2026-12-01T17:00:00.000Z"
  },
  "feedback": null
}
```

`ask` is the one finished evening of a client the account owns that it is asked about now (`null` for an account that gave a
feedback, said "never", said "later" with nothing finished since, or owns nothing: a moderator who is not an owner is never
asked). `feedback` is the account's own, as it reads it back (`rating`, `text`, `publish`, `signatureName`, `occasion`,
`createdAt`). With `HOST_FEEDBACK=off` it answers `"enabled": false`, `"site": null`, `"ask": null`, and still the account's own `feedback`.

### `POST /api/me/feedback`

`{ "eventSlug", "rating": 1..5, "text": string, "publish": boolean, "signatureName": string | null, "occasion": string | null,
"locale": string }` (strict) → `201` with the feedback as the author reads it. `text` is at most 2 000 characters and required
(`400 feedback.textRequired`) when `publish` is `true`; `signatureName` (at most 40) and `occasion` (wedding, birthday, family,
friends, company, association, other) count only when publishing. Errors: `409 feedback.alreadyGiven`, `404 feedback.notAsked`
(the evening is not the one asked about now: another account's, a missing one), `400 feedback.ratingInvalid`, `textInvalid`,
`textTooLong`, `textRequired`, `publishInvalid`, `localeInvalid`, `signatureInvalid`, `signatureTooLong`, `occasionInvalid`; a key
outside the list is `400 request.invalid`. The operator is mailed once it is stored.

### `PUT /api/me/feedback/ask`

`{ "eventSlug", "choice": "later" | "never" }` (strict) → `204`. `404 feedback.notAsked` for an evening that is not the one asked
about now. After "later", that evening is never offered again, even if a late photograph moves its end.

### `PATCH /api/me/feedback`

`{ "publish": false }` (strict) → `200` with the feedback: the author keeps it and takes back the leave to publish it (signature and
occasion are dropped). One that may be on the site (leave to publish, status `new` or `published`) becomes a trace and the operator is mailed. `404 feedback.notFound`
without one.

### `DELETE /api/me/feedback`

→ `204`. A feedback that cannot be on the site is deleted; one that may be (as above) leaves a trace with no author, text or
signature (ADR 0025). The account is not asked again afterwards.
`404 feedback.notFound` without one.

`POST` and `PUT /ask` answer `404 feature.unavailable` while `HOST_FEEDBACK` is `off`; `GET`, `PATCH` and `DELETE` stay open, so
an author can take back a feedback whatever the setting. Every write is CSRF-gated like every
write, and answers `401 auth.required` without a session. All answers are `no-store`.

### `GET /api/site/feedback`

The hosts' feedback for the operator (spec 43, **`SITE_ADMIN=on`**, `HOST_FEEDBACK=on`, `404 feature.unavailable` otherwise),
`no-store`: `{ "items": [...] }`, at most 200, withdrawn traces first and then newest first. Each row:

```json
{
  "id": "…",
  "createdAt": "…",
  "rating": 5,
  "text": "Une belle soirée",
  "locale": "fr",
  "publish": true,
  "signatureName": "Camille",
  "occasion": "wedding",
  "status": "new",
  "clientName": "Studio Léa",
  "photoCount": 12
}
```

`status` is `new`, `published`, `set_aside` or `withdrawn`. A `withdrawn` row has an empty `text`, `publish: false` and no
signature or occasion, whatever is stored. `clientName` is `null` once the client is gone. No evening's name: like the rest of
the console, the row says shapes and sizes, not what a client made. This is the one operator answer that carries words: a host wrote them to the operator, of their own accord, and chose whether they may
be published.

### `PATCH /api/site/feedback/:feedbackId`

`{ "status": "new" | "published" | "set_aside" }` (strict; operator, second factor and step-up) → `200` with the row.
`409 feedback.notPublishable` to publish what its author did not agree to publish, `409 feedback.withdrawn` for a trace,
`404 feedback.notFound`. One audit line, `account.feedbackStatusSet`, with `{ "published": boolean, "setAside": boolean }` and no text.

### `DELETE /api/site/feedback/:feedbackId`

(operator, second factor and step-up) → `204`. Clears a `withdrawn` trace nobody holds; one its author still holds is only set
aside; anything else is `409 feedback.notWithdrawn`. `404 feedback.notFound`.

### `GET /api/client/audit`

The log of what was done on the owner's own client (roadmap §10.8, rule R5 of the operator guard, G2-16 /
P3-17): **every** entry that carries the client's id — the operator's, an integration's, the system's and the
client's own members' — newest first. Account-level lines written with no client (an operator switching an
account off, a member's own second-factor lines) are not among them yet: docs/SECURITY.md §21. **Only with `SITE_ADMIN=on`**; off, `404 route.notFound` as for a path
nobody wrote.

- **Auth:** a signed-in, enabled account that is an **owner** of the client. `403 client.ownerRequired` for
  a member who is not an owner; `404 client.notFound` for an account with no part in the client.
- **Query (strict; any other key is `400 request.invalid`):** `clientId` (a UUID; needed only by an account
  in **several** clients, who gets `404 client.notFound` without it, as for `POST /api/events`; naming a
  client the caller is not in is the same `404` as naming one that does not exist), `before` (the `next` of
  the previous page, an integer ≥ 1), `limit` (1 to 100, default 50).
- **Response:** `200`, `Cache-Control: no-store`.

```json
{
  "items": [
    {
      "seq": 41,
      "at": "2026-06-21T10:00:00.000Z",
      "action": "invitation.issued",
      "actor": { "kind": "operator", "label": null },
      "subject": { "type": "invitation", "id": "9b2e…" },
      "details": { "pendingApproval": true }
    }
  ],
  "next": 40
}
```

`next` is the `before` for the page after this one, `null` on the last. `action` is the server's
vocabulary (`src/domain/audit/auditAction.ts`); a row written under a name a client does not know is shown
as "an action was recorded", never hidden. **What a line never carries**: the account behind the actor (the
operator is "the operator", a member is "a member", never an id), the id of an **account** subject, an
address, a slug, a join code, a name, a token or a link. `details` is what the action's allow-list admits,
numbers, switches and instants (a ceilings change is `{ before, after }` snapshots). The one string
the log holds besides an instant is the version of the terms in `account.termsAccepted` (G2-20), and
**this door does not pass it**: an owner reads that a person accepted the terms, with `details` empty, and the
version stays in the log. `actor.label` is
present only for an integration (`cloud:stripe-webhook`), a constant a programmer chose.

| Code                   | Status | When                                                                                |
| ---------------------- | ------ | ----------------------------------------------------------------------------------- |
| `client.ownerRequired` | 403    | A member of the client who is not an owner                                          |
| `client.notFound`      | 404    | No part in the client; a client that does not exist; several clients and none named |

### `GET /api/client/invitations`

What waits for the owner's approval (rule R1 of the operator guard): the operator's invitations into the
client that cannot be used until an owner lets them in, and **whom they are for** — the one fact the approve
route's answer withholds. **Only with `SITE_ADMIN=on`**; off, `404 route.notFound`.

- **Auth, query, errors:** as `GET /api/client/audit` (an owner; `clientId` only for an account in several
  clients; no other key). The list is scoped by the client in the query itself: another client's invitation
  is not a row this call can return.
- **Response:** `200`, `Cache-Control: no-store`.

```json
{
  "items": [
    {
      "id": "9b2e…",
      "email": "nouveau@example.org",
      "role": "member",
      "createdAt": "2026-06-20T09:00:00.000Z",
      "expiresAt": "2026-06-27T09:00:00.000Z"
    }
  ]
}
```

Newest first, at most 50, only invitations still waiting (not approved, spent, revoked or expired). The
address is the invitee's, shown to the owners of the account the invitee would join, and appears nowhere
in the audit log. No link, no digest and no operator account is in an item; `id` is what
`POST /api/client/invitations/:invitationId/approve` takes.

## 7. Realtime

### `GET /api/events/:slug/stream`

Server-sent events, one channel per event.

```
: heartbeat

id: 41
event: change
data: {"type":"photo.moderated"}
```

Rules the implementation must keep:

- **Per-event channels.** The hub filters by event id before a listener is called.
  1.0 had one global emitter and every listener compared party names inside its own
  callback, with a fallback to the string `'myParty'`.
- **`flushHeaders()` immediately** and `X-Accel-Buffering: no`, or a reverse proxy
  buffers the stream and the wall appears frozen.
- **A heartbeat comment frame every 15 s.** Without it proxies and mobile networks
  close an idle connection and the wall silently stops updating.
- **`id:` on every frame, `Last-Event-ID` honoured on reconnect**, so a projector that
  drops for thirty seconds does not miss the photos published in between.
- **The payload is an invalidation signal, not data.** The client refetches the wall or
  the queue. Pushing rows would mean two divergent code paths for the same state and an
  authorization decision on the push side.
- Subscribers are capped per event — 200 by default — and the cap is answered with
  **`503 service.notReady` and a `Retry-After`, before a single header of the stream is
  written**. `EventBus.subscribe` returns a `Result`, so a refusal is a value the route
  has to handle rather than a no-op unsubscribe it cannot tell from a real one. A
  refused connection is a failed request, never a connection that carries nothing.
- The response opens with `Content-Type: text/event-stream; charset=utf-8`,
  `Cache-Control: no-cache, no-transform`, `Connection: keep-alive` and a `: connected`
  comment frame, so a client behind a buffering proxy learns immediately that bytes flow.

**Concurrency limits, on both stream routes.** These count what is _held open_, not what
is spent per minute — a stream holds a socket, an interval and a subscription for the
whole evening, so requests-per-minute bounds nothing that matters here.

| Bound                                   | Value | Answer                                    |
| --------------------------------------- | ----- | ----------------------------------------- |
| Streams open at once per client key     | 12    | `429 rate.limited`, `Retry-After: 30`     |
| Streams open at once across the process | 500   | `503 service.notReady`, `Retry-After: 30` |
| Subscribers per event, in the bus       | 200   | `503 service.notReady`, `Retry-After`     |

An open wall stream is checked again at **every heartbeat** (15 s) with the question that
opened it: an event the host has since **archived**, or whose client has been suspended, ends
the stream with a `retry:` of a minute, and frees its slot. A closed event still serves its
wall, so closing one ends nothing. The moderation stream asks only that the event still exists
and the account still holds a role in it.

**How the projected wall learns that.** A browser's `EventSource` reports no status, so an ended
stream looks like a dropped network. The wall therefore reads `GET /api/events/:slug/wall` once
whenever a stream that was delivering is lost: the answer `404 event.notFound` clears the wall to
"this gallery is not on display" (and it keeps asking every ten seconds, so a draft that is opened
or a client that is resumed brings the photos back by itself); no answer, a `5xx` or any other
refusal is an outage, and the wall keeps cycling the photos it holds with its "connection lost"
notice. A `404` that does not carry that code, such as a proxy's own page, is the second kind.
A wall that holds photos and has no live stream also reads the wall every 30 seconds, for the
outages the stream cannot report: a stream refused for good never delivered, so it never reports a loss.

A slot is returned the moment the connection closes, so a client that reloads gets it
straight back. The client key is the one every other limiter uses, IPv6 collapsed to its
/56 subnet.

### `GET /api/events/:slug/feed/stream`

The guests' feed channel (ADR 0026): what keeps "Les photos de la soirée" live on a phone. **Not** the wall's
stream, which is capped per address (a room behind one Wi-Fi has one) and would take the projector's
places.

```
id: 41
event: change
data: {"type":"feed.changed"}
```

- **Authentication:** the guest cookie (`requireGuest`): `401 auth.required` without one, `403 guest.revoked` for a
  revoked guest (the manual "Actualiser" stays), `404 event.notFound` for an event that does not serve its
  wall, and for a cookie of another event the same refusal as everywhere (tenant isolation).
- **One frame, `feed.changed`, carrying nothing else**: no photo id, no count, no author, none of the
  moderation vocabulary. The phone reads `GET /api/events/:slug/wall`, the only source of data. The heartbeat
  (`event: ping`, every 15 s, no `id:`) is the wall's own.
- **A closed allow-list of facts** (`GUEST_FEED_SIGNALS`): `photo.moderated`, `photo.deleted`,
  `photo.captionChanged`, `guest.erased`, `event.statusChanged`, `event.settingsChanged`. A type that is not
  listed is not heard, so a fact added to the bus tomorrow stays silent for the room. `photo.uploaded` is not
  listed: a guest never learns that something waits in moderation. `reaction.added` is not either.
- **Coalesced:** facts are gathered over 250 ms into **one** frame (twelve photos approved at once give one),
  under the bus sequence of the last of them. `Last-Event-ID` replays, once and under the newest id, the frames
  that went out (a ring of 64).
- **The reveal gate, on the signal** (ADR 0013, point 7): the state of the evening is read at **every flush** (never
  cached). While it is held, the photo facts (`photo.*`, `guest.erased`) are **dropped**: no frame, nothing in
  the ring, so the stream tells nothing the wall would hide, and nothing to count or to time.
  `event.settingsChanged` and `event.statusChanged` carry nothing about photos and still go (the hour moved,
  the evening closed). After the hour nothing announces it: the phone's own reveal timer reads again.
- **One bus subscription per event**, however many phones; one beat for the event. The beat asks again whether the
  event is still served: archived or suspended, every connection is told `retry: 60000` and ended. A revoked
  guest's stream that is already open is not cut (the wall is public, nothing is lost).
- **Limits** (counted apart from the wall's and the console's): 2 open streams per **guest** (the third is
  `429 rate.limited`, `Retry-After: 30`), 1 000 on the box and 600 per event (`503 service.notReady`,
  `Retry-After: 30`). A refusal is written before any header of the stream.
- `drain()` ends these streams at shutdown, with the `retry: 2000` of the others.

The phone opens it only while the page is visible (and for 60 s after it is hidden), reads the wall once on
coming back if anything was missed, and polls the wall every 30 s if the stream stays down for 20 s.

### `GET /api/events/:slug/moderation/stream`

The same frames, on the same per-event channel, behind `requireCapability('moderate')`.

Authorization matches the resource: the wall stream is public for an event that serves
its wall — a projector is a machine nobody will sign in to at 22:00 — while this one
refuses a caller with no session (`401 auth.required`) and a caller with no membership
(`404 event.notFound`). The payloads are identical because they are invalidation signals
rather than data; what differs is who may hold the connection open, and therefore who
learns that anything is happening at this event at all.

It is the channel a moderation console subscribes to, and the console does:
`api.moderationStreamUrl(slug)` in `web/src/lib/api/client/host.ts` (composed into `api` by the barrel `client.ts`), used by
`web/src/features/moderation/hooks/useModerationQueue.ts`. It used to hold the public
wall channel instead, which worked only because the frames are identical.

The console opens **one** such connection and feeds both its photo queue (`photo.*` signals) and its guestbook tab
(`guestbook.changed`, spec 15). `guestbook.changed` is not a console-only signal: the public wall channel carries it too,
because the wall reads the guestbook again on it. **A voice message of the guestbook** (spec 25) announces itself the other way round: `voice.queued` (a recording arrived: it wakes the transcoding worker and is no use to any client) and `guestbook.voice` (a recording became `ready` or failed, a voice was decided on, the secret lifted, a bulk keep) are **moderation-only** signals (`MODERATION_ONLY_SIGNALS`): the server takes them off the public wall channel, and does not rely on the wall to ignore them, because the wall re-reads its playlist on every public signal. The same goes for `announcement.changed` (spec 21): public, with no
text, no moment and no identifier, published only when an announcement was actually scheduled, changed, launched or
deleted.

---

## 8. Not in 2.0

Deliberate omissions, with reasons in [ROADMAP.md](ROADMAP.md): no public write API for
third parties, no webhook delivery, no OAuth for hosts, no signed URLs for the event's own
media (it is authorized per request instead — the shared gallery's signed URLs in §2 are
the one exception, and they are re-checked against the link per request too), and no
GraphQL.

---

## 9. Where this contract and the code still disagree

> ### ⚠️ This section is not the contract. Nothing described here is implemented.
>
> Sections 1–8 above are the contract: every route there exists and behaves as written.
> **This section is the opposite** — it is the list of places where the server does _not_
> do what a reader would expect.
>
> If you are an agent or an integrator: §1–8 is what you may rely on. Treat anything you
> find only in §9 as a bug report, not as a specification.
>
> Each entry is labelled. **doc corrected above** means §1–8 was wrong and has been
> fixed, so the entry is history. **code defect**, **stale code** and **drift** mean the
> behaviour is still wrong — deliberately left wrong, because rewriting a specification
> to agree with a bug is the one outcome an audit must not produce. When one is fixed,
> the fix moves the behaviour into §1–8 and the entry is deleted from here.
>
> An open entry may still be **narrowed**: a comment that misdescribed the defect can be
> corrected, and a claim that has gone stale can be struck, while the behaviour stays as
> it is and the entry stays here. An entry that says less than it did is progress; an
> entry that quietly says something untrue is the reason this section exists.
>
> **The numbers do not shift when an entry goes**, so a gap means "fixed and removed",
> not "missing". 9.2 (the moderator invitation the console could not send), 9.6 (the
> console on the public wall channel), 9.9 (the SSE subscriber cap failing in silence),
> 9.3 (`activeWithinMinutes` accepted and discarded) and 9.4 (the moderation `cursor`
> accepted and inert) have all been fixed and are now described where they belong, in §6
> and §7.

Found by an end-to-end audit of every route against
`src/interface/http/routes/*.ts`, `src/interface/http/schemas/requestSchemas.ts`,
`src/interface/http/presenters/dto.ts` and `web/src/lib/i18n/fr.ts`. Recorded rather than
papered over: §1 says this document is the specification and one side is a bug, so the
bug needs a name and a line number.

Every route that exists is documented, and every route documented exists — verified in
both directions: **90 distinct routes in code (91 registrations: the guest's and the host's
`DELETE …/photos/:photoId` share a path), 87 route headings in §1–8 (three of them cover two
routes), no discrepancy either way**. Nothing here is a missing endpoint. The audit found ten divergences; six have
since been fixed and removed, and these four are the places where the code and the intent
above are not yet the same thing. Items marked **doc corrected above** have been fixed in
this file. The rest are code defects — rewriting a specification to agree with a bug is
the one outcome an audit must not produce.

**Three of the ten were a parameter accepted and then ignored** — the precise failure
`.strict()` exists to prevent, and one §1 states as part of this contract: a refused field
teaches the caller something, an accepted field that changes no answer lies to them. Two
are now closed and the third, 9.5, is below with the reason it is not.
`activeWithinMinutes` (9.3) and the moderation `cursor` (9.4) were each **removed from
their schema**, so sending either is now a `400 request.invalid`. That was a decision per
entry and not one rule applied twice: wiring the parameter was the live alternative in
both cases, and both refusals are argued next to the code they constrain — in
`listGuests.ts` for the presence window, in `requestSchemas.ts` for the cursor. Only two
branches are available to an entry of this shape, and leaving the field accepted is
neither.

### 9.1 The per-guest cap sends a code this document invented — **doc corrected above**

`uploadPhotos` (`src/application/usecases/photos/uploadPhotos.ts`) returns
`DomainError.quotaExceeded('event.photoLimitReached')`. This file said
`403 photo.tooManyForGuest`, which the server has never sent and which is also the wrong
status — `quotaExceeded` maps to **413**. The contract has picked `event.photoLimitReached`;
`web/src/lib/i18n/fr.ts` carried French for both spellings and no longer does, and
`keysRead.guard.test.ts` fails on an error sentence for a code nothing sends.

### 9.5 The wall's e2e timing hooks are accepted and read by nothing — **stale code**

`wallQuery` (`requestSchemas.ts`) accepts `e2e_interval` and `e2e_transition`. The route
parses the query in `publicRoutes.ts`, passes `slideIntervalMs: null`
unconditionally, and reads neither; the real overrides live client-side in
`web/src/features/wall/hooks/useTimingOverrides.ts`. **This is the third parameter-accepted-
then-ignored entry, and the one still open** — the other two are the closed 9.3 and 9.4
named in the numbering note above.

Narrowed on 12 September rather than closed. The schema's own comment claimed the route
honoured the pair under `E2E_HOOKS=1`, which described a design that is not there; it now
states that the server reads neither and points here. What remains is the accepting
itself, plus two things that follow it:

- `HttpConfig.e2eHooks` (declared in `types.ts`, set by the composition root in `main/container.ts`) is plumbed through
  the HTTP layer and **read by no handler**. `publicRoutes.test.ts` exercises both states
  of the flag precisely to pin that it changes no answer.
- The rationale the flag was given does not hold on the side that does read the hooks.
  `useTimingOverrides.ts` says "the server refuses to boot production with `E2E_HOOKS`
  set, so the hooks cannot reach a real event" — but that flag guards the **server**, and
  the overrides are applied in the **browser**, from the display URL, by the same bundle
  production serves. A projector opened on `?e2e_interval=50` is sped up in production
  today. Self-inflicted rather than cross-user, so it is a false rationale and not a
  vulnerability — but it is the sentence that would stop the next reader from removing
  the hooks, and it is wrong.

  **Bounded since the 13 November review (SEC-07).** `useTimingOverrides.ts` now accepts
  `e2e_interval` only as `0` (no clock, the suites' still frame) or 50 to 600 000 ms, and
  `e2e_transition` as 0 to 10 000 ms: the schema's own bounds. Any other value is treated as
  absent, so a link sent to a host cannot put the projector in a 1 ms loop. `e2e_phase_ms`
  is bounded the same way, to 100 to 600 000 ms (the suites use 300 to 2 500; `0` is not a
  value there and is absent too), so a link cannot flip the mixed wall through black every
  millisecond. The server has no schema for it: the bounds live in `useTimingOverrides.ts`.

Closing it is a removal from `wallQuery` plus the flag, and it is not a one-file change:
`requestSchemas.ts` and its test; `publicRoutes.ts` and `publicRoutes.test.ts`, which
asserts **200** for `?e2e_interval=250&e2e_transition=10000` and is the test that goes red
first; `types.ts`, `container.ts` and `middlewareHarness.ts` for the flag; and
`docs/TESTING.md` with `.claude/skills/eventslide-e2e/SKILL.md`, which both
still describe the hooks as server-honoured. Nine files, one commit — which is why it did
not travel with 9.3 and 9.4, whose fixes were a schema line each.

### 9.7 One name, `ModerationPhotoDto`, for two different rows — **drift**

Re-verified on 12 September, and **two of the three claims this entry used to make were
themselves stale**; what is left is smaller and sharper than it was written.

The live half: `ModerationPhotoDto` in `src/interface/http/presenters/dto.ts` is the
row of `GET /api/events/:slug/photos` — the gallery — and carries `byteSize`.
`ModerationPhotoDto` in `web/src/lib/api/dto/host.ts` is the row of
`ModerationQueueResponse`, i.e. of `GET /api/events/:slug/moderation`, whose server row is
a **different interface**, `ModerationQueueItemDto` (`dto.ts`), which correctly has no
`byteSize`. So each declaration is right about the endpoint it actually serves, and the
drift is the shared name: a reader comparing the two finds a field on one side and not the
other and cannot tell whether that is a bug. Nothing receives the mismatched bytes today —
the gallery has no client method at all, which `requestContract.test.ts` records by name in
`NO_CLIENT_CALLER`. The fix is a rename on the client side to `ModerationQueueItemDto`, in
`web/src/lib/api/dto/host.ts` and its referents; it changes no wire format.

Corrected rather than carried forward: `ModerationQueueResponseDto` is **gone** — no
declaration anywhere — and `GuestListResponseDto` is **not dead**, `eventRoutes.ts` imports
it and types the guest-list response with it. Both were listed here as dead code.

### 9.8 Codes a guest or host can provoke that have no French copy — **copy gaps**

Each renders the generic "Une erreur est survenue" sentence, which tells the reader
nothing about a refusal they could act on. Reachable through a route, in rough order of
how likely anyone is to hit them:

| Code                       | Reached by                                                  |
| -------------------------- | ----------------------------------------------------------- |
| `request.tooLarge`         | Any JSON body over 64 KB — a 200-id bulk action is close    |
| `route.notFound`           | Any mistyped `/api` path                                    |
| `photo.mediaMissing`       | A photo row whose bytes are gone                            |
| `eventName.malformed`      | An event name with no letter or digit in it                 |
| `email.containsWhitespace` | A pasted address with a stray space, on the invitation form |
| `email.empty`              | A whitespace-only address on the same form                  |
| `upload.rejected`          | Multer's remaining refusals on an upload                    |
| `service.notReady`         | Only a probe sees this one; listed for completeness         |

`server.unexpected` deliberately has none: it falls through to the generic sentence,
which is the correct copy for a bug.
