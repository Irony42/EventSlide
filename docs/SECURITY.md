# Security — EventSlide 2.0

Threat model and control design for the self-hosted live photo wall. Read this before
touching auth, uploads, media delivery, SSE, or anything that renders guest-supplied
content. Architecture context: [../CLAUDE.md](../CLAUDE.md) §2 and §8. Route mechanics:
[../.claude/skills/eventslide-http-endpoint/SKILL.md](../.claude/skills/eventslide-http-endpoint/SKILL.md).

## Status of this document

This specifies the **2.0 posture**. The 1.0 implementation was removed from this branch
in `fa6e9bd` and remains on `main`.

Two markers appear below, and the difference between them is the whole reason this
document can be relied on in a review:

- **(planned)** — specified, deliberately not built yet. Do not count it as a control.
- **(defect)** — specified, and the code disagrees with it. The intent stated here is
  the contract; the implementation is wrong. Every such entry also says what the code
  actually does today, so nobody plans around a control that is not there.

Everything unmarked is the contract and has been checked against the source, and code
that contradicts it is wrong. A claim here that the code does not implement is worse
than no claim at all — somebody will rely on it during a review — so an entry that
cannot be traced to a file gets deleted or marked, never left standing.

1.0 is not a baseline — it shipped a public upload endpoint, a hardcoded
`admin`/`password` account, `MemoryStore` sessions, no CSP, no rate limiting, no EXIF
stripping, and zero tests behind `jest --passWithNoTests`. It is unsupported and must
not be deployed.

## 1. Threat model

The adversary at an event is almost never a professional. It is a guest with a phone,
ten minutes, and no accountability. The model is built around that, plus one anonymous
internet scanner.

| #   | Adversary / event                                                                                                         | Asset at risk                                                                                                                                                   | Control                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Where                                                                                              |
| --- | ------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| T1  | Bored guest with the QR code, poking at URLs                                                                              | other events' photos, moderation actions, host accounts                                                                                                         | guest token grants **upload + own-photo delete + erasure of its own contribution, on one event** and nothing else; every admin route behind `requireCapability`; ids are opaque, non-enumerable `TEXT`                                                                                                                                                                                                                                                                                      | `src/interface/http/middleware/authz.ts`, `src/infrastructure/db/migrations/001_initial_schema.ts` |
| T2  | Screenshot of the join link shared outside the venue (WhatsApp, X)                                                        | uninvited uploads, quota burn, junk on the wall                                                                                                                 | join code is rotatable (`POST /api/events/:eventSlug/join-code`), event has `status` the host can set to closed, upload limiter keyed by IP **and** event, per-event byte quota, moderation is on by default                                                                                                                                                                                                                                                                                | `src/domain/events/`, `src/application/usecases/events/rotateJoinCode.ts`                          |
| T3  | Guest uploading something offensive, in front of 200 people                                                               | the room, the host's reputation                                                                                                                                 | **nothing reaches the projector unpublished.** `photos.status` starts `pending`; the wall renders only `published`; the host can flip a live photo to `hidden` and the SSE invalidation drops it from every projector within one refetch                                                                                                                                                                                                                                                    | `src/domain/photos/photoStatus.ts`, `src/interface/http/routes/streamRoutes.ts`                    |
| T4  | Scanner finds the upload endpoint and fills the disk                                                                      | availability of the whole box, every other event on it                                                                                                          | upload requires a valid event-scoped token (there is **no** unauthenticated upload path in 2.0), byte and file-count limits at multer, a limiter keyed by IP **and** event, per-event `quota_bytes` that refuses a file rather than filling the disk                                                                                                                                                                                                                                        | `src/interface/http/middleware/rateLimit.ts`, `src/application/usecases/photos/uploadPhotos.ts`    |
| T5  | Curious guest reading another event's photos                                                                              | confidentiality across tenants on one host                                                                                                                      | **every** repository method takes `eventId`; media served by a controller that resolves the event from the path and 404s across events; named isolation tests at rings 3, 4 and 6                                                                                                                                                                                                                                                                                                           | §3                                                                                                 |
| T6  | Passive privacy exposure: GPS of a private home in EXIF                                                                   | guests' home addresses, device serials, timestamps                                                                                                              | EXIF is stripped on ingest by re-encoding; orientation is baked in first; raw bytes never reach the media root                                                                                                                                                                                                                                                                                                                                                                              | §4                                                                                                 |
| T7  | Attacker on the venue Wi-Fi reading traffic                                                                               | session cookie, guest token, photos in flight                                                                                                                   | HTTPS terminated in front of the app, `Secure` cookies in production, HSTS, `upgrade-insecure-requests`                                                                                                                                                                                                                                                                                                                                                                                     | §11                                                                                                |
| T8  | Malicious file dressed as a photo (renamed `.php`, `.svg`, polyglot, pixel bomb)                                          | RCE via a served payload, CPU/RAM exhaustion in `sharp`                                                                                                         | magic bytes decide the type, dimension probe before decode, everything re-encoded to a known format, media never served from a static handler                                                                                                                                                                                                                                                                                                                                               | §4                                                                                                 |
| T9  | Malicious **video**: a crafted container that makes the box fetch a URL, a decoder bomb, a clip carrying a second payload | SSRF from a guest upload, a wedged encoder holding a core all evening, a polyglot served back to the room, a compromised decoder reading this process's secrets | the signature decides the container before a byte is staged; the demuxer is **pinned** and `-protocol_whitelist file` forbids every other protocol; the encoder runs under a wall-clock **and** a progress-stall bound with SIGKILL escalation; the stored bytes are always the encoder output, never `-c copy`; every ffmpeg/ffprobe child gets a minimal, explicit `env` — `PATH`, `LANG=C` and, on Windows only, `SYSTEMROOT`/`WINDIR`/`PATHEXT`/`TEMP`/`TMP` — never this process's own | §4.1                                                                                               |
| T10 | Passive privacy exposure in a clip: per-frame gyroscope and sometimes GPS in an iPhone timed-metadata track               | guests movements and locations, invisible in any player                                                                                                         | `-map 0:v:0 -map 0:a:0? -dn -sn` drops every stream that is not the picture or the sound, rather than merely stripping its metadata; the guest upload is deleted once the transcode succeeds and is never servable                                                                                                                                                                                                                                                                          | §4.1                                                                                               |

| T11 | A shared gallery link forwarded beyond the host's intent, guessed, crawled, or used after the host took it back | full-resolution photographs of the evening, and the GPS of whoever's home a photograph was taken in | a 256-bit token stored only as its SHA-256; one neutral `404` for every dead link; published photographs only; an optional password with per-client **and** per-link failure limits; media by signed one-hour URLs that re-check the link on every request, so revocation is immediate; originals are the EXIF-stripped re-encode; `noindex` and `no-referrer` on every response | §15 |

**Explicitly out of scope.** A guest you invited is inside the trust boundary for
uploading; 200 people on one Wi-Fi doing the intended thing is a capacity question, not
a security one; a malicious _host_ on their own instance owns the data anyway.

## 2. Identity and authorization

Two principals and one capability, and no ambient "logged in means allowed".

| Principal        | Credential                                    | Lifetime                                              | Grants                                                                                    |
| ---------------- | --------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Host / moderator | `express-session` cookie, SQLite-backed store | idle 12 h rolling, **and 7 days absolute** from login | per-event role from the membership table, re-read on every request                        |
| Guest            | HMAC-signed device token in a cookie          | 36 h from issue, enforced at verification             | upload to **one** event; delete own photo inside the grace window; erase own contribution |
| Link holder      | a shared gallery token in the URL (§15)       | the link's own expiry, 1–90 days; revocable at once   | **read** the published photographs of one event; nothing else                             |

The link holder is a **capability**, not an identity: nobody signs in, the token names no
person, and whoever holds it holds exactly what the host published. It is borrowed
authority, too — a link grants only while the account that made it is still an owner or a co-host of
the event, read on every request (§15) — so it can never outlive the host's own standing.

The account behind the first principal also carries a **site role** — see below — which
is authority over the box and never over an event, so it adds no further kind of caller
and grants nothing any row in this table does not.

### Two clocks and one account read

Four things bound a host session, and they answer different questions.

| Bound                                                   | Where                                                         | What it is for                                                                                                                                                                                                                           |
| ------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Idle, 12 h**, `rolling: true`                         | `server.ts` cookie `maxAge`, `sqliteSessionStore.touch`       | a laptop nobody comes back to                                                                                                                                                                                                            |
| **Absolute, 7 days** from the login that established it | `enforceSessionAge` in `middleware/authz.ts`                  | a session that keeps being used. Rolling alone never ends one, so without this the window had no end at all rather than the twelve hours this document used to claim                                                                     |
| **The account, on every request**                       | `MembershipRepository.roleFor`, `UserRepository.authStateFor` | the host you switched off five minutes ago, or the one who still must change a password. A capability answered from the session is a capability nobody can take back — see "Disabling an account" and "Forcing a password change", below |
| **The credentials epoch**, on every request             | `enforceSessionAge`, against `users.credentials_changed_at`   | a cookie that was stolen, lost or left on a shared machine, **after** the password was changed, reset or the account signed out everywhere. See "The credentials epoch", below                                                           |

The absolute cap is a week and not a day on purpose: the control that acts on the
unlocked laptop is the idle timeout, and a tighter absolute cap would buy little against
it while guaranteeing that a host who signed in for Friday's setup is logged out in the
middle of Saturday evening. A weekend is the longest thing this product is used for. A
session carrying no issued-at — every session written before the cap existed — is treated
as expired rather than as fresh, so an upgrade costs one sign-in and never leaves an
unbounded session behind.

### Disabling an account

`users.disabled_at` is the switch, and what it switches off is **authority, not just the
next login**. Until roadmap §10 ships a console for it, setting the column is the
operation (`UPDATE users SET disabled_at = ...`); this branch built the enforcement, not
the administration of it.

| On the next **request**                             | What answers, and how                                                                                                                                                                  |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| every event-scoped route                            | `roleFor` answers `null`, so `requireCapability` gives the **404** a non-member gets. Byte for byte the same body, so the refusal reveals nothing                                      |
| every use case that checks an actor for itself      | the same answer, because the nineteen of them ask the same port method — including `registerModerator`, which is how a disabled owner used to mint a fresh **enabled** account         |
| `GET`/`POST /api/events`, `POST /api/auth/password` | `requireUser` reads `UserRepository.authStateFor` and answers **401 `auth.required`**, the same as no session at all. These routes name no event, so no role lookup would have noticed |
| the operator's own surface                          | `siteRoleFor` already answered `none`; unchanged                                                                                                                                       |
| the login form                                      | `authenticateUser` refuses with `auth.invalidCredentials`, after the hash comparison so a switched-off account stays unobservable                                                      |
| an SSE stream **already open**                      | at the next heartbeat (fifteen seconds at most) `roleFor` answers `null` and the stream is ended. The session is not re-read: see the residual below                                   |

Two deliberate non-changes. The membership row is **kept**, and `listForEvent` and
`countByRole` still report it: the owner looking at their moderator list needs to see who
is switched off, the last-owner rule is about rows rather than about who happens to be
switched on this evening, and re-enabling an account gives back exactly what it had. And
sessions are **not** hunted down and deleted — `sessions` carries no `user_id` to
invalidate against, and adding one would buy nothing the per-request account read does not
already give, since the very next request that session makes is refused. What `User.disable`
does add is the **credentials epoch** (below): switching an account off raises it, so the
cookies that were out in the world while the account was off stay dead after it is switched
back on, instead of quietly working again.

**The residual, stated plainly: a connection already open is not a request.** Both SSE
streams are authorized when the socket is opened, and then held: the wall's is public, and the
moderation one sits behind `requireCapability` on `GET
/api/events/:eventSlug/moderation/stream`. An open stream is asked again at every heartbeat
(fifteen seconds, plan item A-22): the moderation stream re-reads the account's place in the
event, so a moderator disabled, deleted or removed from the event is ended within one beat. What
the beat does **not** read is the session. A moderation stream already open survives the end of
the session that opened it (logout, a password change, « sign out everywhere », the absolute
cap) until the socket drops. It carries signals that name a kind of change and no content, and
whoever holds it can act on nothing: every read and every decision is its own request, refused
once the session has ended. Ending it too would mean re-checking the session on the heartbeat.

**`roleFor` is authority; `membershipFor` is the row**, and the split is what keeps the
paragraph above true. Two callers ask about the row rather than about what anybody may do,
and both were bugs the moment `roleFor` started refusing a disabled account:
`registerModerator`'s "is this address already a member" — where a disabled **co-owner**
would have looked like a stranger and been re-granted as a moderator, losing the role that
re-enabling them was meant to restore — and `removeMember`'s lookup of the row it is
about to delete, which would otherwise have told an owner `membership.notFound` about
somebody their own moderator list was still showing them. The port says which question each
method answers, and the contract suite runs both against the fake and SQLite.

Named tests at ring 2 (`registerModerator.test.ts`), ring 3 (the shared
`membershipRepositoryContract` and `userRepositoryContract`, run against the fake **and**
SQLite), ring 4 (`authz.test.ts`, `authRoutes.test.ts`) and ring 6
(`tests/e2e/security/tenant-isolation.spec.ts`, which switches the account off in the
running server's own database and then asks).

### Forcing a password change

`users.must_change_password` is set when somebody else chose the account's password — the
first account a box creates from `BOOTSTRAP_OWNER_PASSWORD`, and in 2.x a host inviting a
moderator — so its holder has to replace it before doing anything else. **An invitation no
longer sets it** (3.0): the invitee chooses their own password when they accept, so nobody else
ever knew it. The flag, the gate and the epoch stay for the accounts that still need them. Until this branch (P3-03), only
`web/src/features/auth/MustChangePasswordGate.tsx` enforced it: a client-side redirect,
which is a courtesy to a browser that is already cooperating and does nothing for one that
calls an endpoint directly while holding the session a host just read out to them.

`middleware/authz.ts`'s `requirePasswordCurrent` is the server-side gate. Mounted on `/api`
ahead of every router — the same position `requireCsrfToken` holds, and for the same
reason: no route may be reached without the question being asked first. A signed-in,
enabled account with the flag set meets `403 auth.passwordChangeRequired` everywhere
except `GET /api/auth/me`, `POST /api/auth/password` and `POST /api/auth/logout`
(docs/API.md's own section has the full list and why each one is safe). That "everywhere"
is deliberate and wider than an event-scoped rule: it reaches routes that are otherwise
public to anyone, because the flag is a fact about the account making the request, not
about the route it is calling.

**The flag is read from storage on every request, never carried in the session** — the
same argument the site role already makes, applied here for the same reason. A value
copied into the cookie at login is a value that survives whatever happens to the account
afterwards: it would still say `false` for a host flagged after their session started, and
would still say `true` in a second tab after the first tab's `POST /api/auth/password`
cleared it in storage. `UserRepository.authStateFor` is the one query that answers this
alongside whether the account may act at all (`isActive`'s old job), so a request that used
to make two reads — one trusted, one not — now makes one, cached on the request
(`resolveAuthState`) so `requirePasswordCurrent`, `requireUser` and `GET /api/auth/me` do
not each ask storage again.

`credentialsChangedAt` on the same read is the credentials epoch — see the next section.

Named tests at ring 3 (`userRepositoryContract`'s `authStateFor` cases, fake **and**
SQLite) and ring 4 (`authz.test.ts`'s sweep over every mounted `/api` route, built the way
`siteOperatorScope.test.ts` sweeps the operator's own invariant). `tests/e2e/journeys/
moderator-invitation.spec.ts` was the ring-6 case that held it end to end in 2.x, and is now the
journey of an invitation accepted by link, which has no rotation screen to cross; the gate is
held by the sweep above at ring 4. No ring-6 journey crosses the rotation screen any more; the
first account a box creates still has one to cross, and `startTestApp.ts` settles it for every spec.

### The credentials epoch, and signing out everywhere

Until G2-08 / P3-09, changing a password could not end the account's other sessions: the
`sessions` table has no `user_id` (migration 001), so "every session of this account" was not
a question the store could answer, and a cookie that had been stolen survived the password
change that was meant to cure it. Adding the column would mean rewriting a table whose rows
are rewritten on every request. The epoch answers it from the other side.

- **The account says when its credentials last changed**: `users.credentials_changed_at`
  (migration 010), `NULL` until something first changed them.
- **The session says when it was signed in and when its id was minted**: two stamps, because
  they are two questions. `SessionPayload.issuedAt` is the sign-in; it is written by a login
  and **carried over, unchanged, by every renewal**, and it is what the absolute cap reads.
  `SessionPayload.renewedAt` is the instant this session _id_ was minted — the login, or the
  last time a credentials change replaced the id and kept the person signed in — and it is
  what the epoch is compared with. (A session written before the epoch existed has only
  `issuedAt`, and the epoch falls back to it: for that session the two were the same instant.)
- **`enforceSessionAge` refuses a session whose id was minted before the epoch** —
  `renewedAt < epoch`, strictly, so the session a password change replaces itself with
  (stamped with the very instant of the change) survives it. The row is regenerated rather
  than destroyed, for the reason the absolute cap already documents: a handler behind it
  dereferences `req.session`.

**Why the two stamps.** With one, a renewal restarted the cap: a stolen cookie could call
`POST /api/auth/sessions/revoke-others` — no password needed, and CSRF is a double-submit
cookie the thief can read — once every six days and never reach the seven-day ceiling, which
would have turned "a week" into "until the victim changes their password". A review found it
(measured: still signed in after 24 days); `authRoutes.test.ts` now repeats the attack and
requires the session to end a week after the sign-in.

| What raises the epoch                                           | Where                                               | What happens to the caller's own session                              |
| --------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------------------------------- |
| `POST /api/auth/password`                                       | `changePassword` → `User.changePassword`            | regenerated: new id, new CSRF token, `renewedAt` now. Stays signed in |
| `POST /api/auth/sessions/revoke-others` ("sign out everywhere") | `revokeOtherSessions` → `User.revokeSessionsBefore` | regenerated, likewise                                                 |
| `POST /api/auth/password-reset/confirm`                         | `resetPassword` → `User.changePassword`             | none to renew: nobody is signed in by a reset                         |
| switching the account off                                       | `disableAccount` → `User.disable`                   | not applicable                                                        |

**What ends with the sessions.** The first three rows also delete the account's browser-notification
subscriptions (§29, which says when a browser still in use subscribes again). The password change and the reset
also revoke every reset link still waiting for the account, the ones waiting for an owner's approval
included, so a link mailed before the change cannot replace the new password. Held by
`changePassword.test.ts`, `resetPassword.test.ts`, `revokeOtherSessions.test.ts` and the push
subscription contract.

**What does not raise it, on purpose.** The login's opportunistic re-hash (`authenticateUser`
upgrading a bcrypt hash to the current cost) goes through `User.withPasswordHash`, not
`changePassword`: the person has the same password, and treating the upgrade as a change would
sign them out of every other device the first time they signed in after an upgrade. A test
holds it (`authenticateUser.test.ts`).

**It only moves forward**, in three places that agree: `User.revokeSessionsBefore` ignores an
earlier instant, `FakeUserRepository` stores the later of the two, and the `UPSERT` in
`SqliteUserRepository` writes `MAX(stored, incoming)`. The third is the one that matters: a
sign-in reads the account, spends ~200 ms in bcrypt and saves it back, and a reset can finish
in that window — a plain overwrite would put the old epoch back and bring the revoked
sessions back with it.

**A sign-in cannot undo any of this** (`UserRepository.recordSignIn`). The same window — a
bcrypt comparison of ~200 ms — let a sign-in with the _old_ password, begun before a reset
finished, save the account it had read back over the reset: the old password restored, a
switched-off account switched on again, and a session issued after the reset's epoch to
the holder of a password that had just been rotated out. A review measured it. The sign-in
is now one conditional statement, `UPDATE … WHERE password_hash = <the hash it compared>
AND disabled_at IS NULL`, that names only the last-sign-in time and (for the cost upgrade)
the hash; if it matches nothing, the sign-in is refused as a wrong password is. Held at
ring 2 with a hasher that stays inside `verify` while the account is changed underneath it,
and at the port contract on both implementations. **A password change or a reset cannot undo it either (SEC-08)**
(`UserRepository.replacePasswordHash`). `changePassword` (three bcrypt operations, ~500-750 ms)
and `resetPassword` used to save the whole account they had read before hashing, so a
switch-off or a reset finishing in that window was silently undone: a disabled account
re-enabled, a rotated-out password restored. Both now write one conditional statement,
`UPDATE … SET password_hash, must_change_password = 0, credentials_changed_at = max(stored, at)
WHERE password_hash = <the hash they read> AND disabled_at IS NULL`. A lost race is refused as a
wrong password (`auth.invalidCredentials`) or a dead link (`auth.invalidToken`); a refused reset
leaves its link spent, because it cannot be un-spent and the account moved on under it, and revokes
no other link, because it changed nothing. The other whole-row savers (`disableAccount`,
`enableAccount`, `revokeOtherSessions`, `confirmTotpEnrollment`, `disableSecondFactor`) have no
asynchronous call between their read and their save (better-sqlite3 is synchronous, the vault and the
TOTP engine are too), so within this single process they cannot interleave with another request and
are left as they are; revisit if one of those ports ever becomes truly asynchronous. A lost race
can also come from a sign-in's silent cost upgrade of the hash, which is rare and safe: the person
retries (or asks for a new link).

**The epoch also ends trust in a device (G3-04b).** The sign-in throttle gives a browser that has
signed in before a bucket of its own (§5), and that browser is told apart by a signed cookie whose
stamp is compared with this epoch: a cookie issued before the account's credentials last changed is
not trusted, for the same reason a session issued before it is not. A password change, a reset,
"sign out everywhere" and switching the account off all end it. The browser falls back to the
network bucket, where it stood before the cookie existed, until its next successful sign-in sets a
new one (a password change sets one at once, having just proved the password); nothing is refused.

**Costs and limits, stated.**

- One account read per authenticated request, which was already being made: the answer is
  parked on `req.context.authState` and `requirePasswordCurrent`, `requireUser` and
  `GET /api/auth/me` reuse it (a test counts the reads).
- **Millisecond resolution.** A session issued in the same millisecond as a credentials change
  is not older than it and survives. A person does not sign in and have their password reset in
  one millisecond; the tests advance the clock instead.
- **An SSE stream already open is not a request** — the residual of "Disabling an account"
  applies unchanged: it reads, it decides nothing, and it ends at the next reconnect.
- **A clock that steps backwards across a credentials change.** The epoch only moves forward,
  so if the box's clock was ahead when a password changed and is then corrected, the epoch
  sits in the future: every session issued until the clock catches up is older than it, a
  sign-in answers 200 and the next request 401, and a second change cannot lower it. The cap
  has the same shape (a stamp in the future is expired). Waiting fixes it; so does editing
  `users.credentials_changed_at`. A box without a real-time clock should not accept requests
  before NTP has run.
- **No session list.** There is no "these are your 3 devices" screen and no way to revoke
  one: the epoch is all-or-nothing, which is what "sign out everywhere" means.

### Account tokens and password reset

An invitation is a password reset for an account that does not exist yet, so one table holds
every link that proves control of a mailbox (`account_tokens`, migration 010 and 012; purposes
`invitation`, `passwordReset`, `emailVerification`). `passwordReset` is spent by its routes;
`invitation` is spent by use cases that no route reaches yet (roadmap §10.3, G2-09), and
`emailVerification` by nothing. The rules, each with the test that holds it:

- **Stored as a digest, never as the token.** 256 random bits (`SecretTokens.mint`, base64url,
  43 characters) are in the mail; the row holds their SHA-256. A backup archive resets nothing.
  `container.test.ts` dumps every table after a reset and finds neither the token nor the new
  password.
- **Single use, decided by one statement.** `consume` is a conditional `UPDATE` that reports
  whether this call changed the row; exactly one of any number of simultaneous requests wins
  (`accountTokenRepositoryContract`, 8 concurrent, fake and SQLite).
- **Short-lived, by the domain.** An hour for a reset, a week for an invitation, a day for a
  verification: `issueAccountToken` computes the expiry and takes no `expiresAt`. Expiry is
  exclusive.
- **Constant-time compared.** The lookup is by digest (an index seek, so no secret is compared
  character by character in JavaScript) and `SecretTokens.verify` re-checks the digest with
  `timingSafeEqual` before anything is changed. The timing itself cannot be asserted by a test;
  the _second check_ can, and is (`resetPassword.test.ts`, a repository that matches loosely).
- **One live link per address.** Issuing a reset revokes the earlier ones; using one revokes
  the rest.
- **The password is judged before the link is spent**, so a weak password costs the person
  nothing and the same link still works.
- **A refusal is one refusal.** Never issued, expired, spent, revoked, for another purpose, for
  a disabled account, for an address the account has left: all `400 auth.invalidToken`.

**Asking for a link, and what it must not reveal** (`requestPasswordReset`):

- The answer is `202 {}` for an address that is an account, one that is not, a malformed one, a
  disabled account, and one over its cap — the same status, body and headers (a ring-4 test
  compares them).
- **The time is the same too**, because the HTTP layer answers before the work is done: the
  lookup, the token and the mail run behind a `completion` promise it does not await. How long a
  mail relay takes to say yes is otherwise a way to tell an address that exists from one that
  does not. A test holds a mailer that never finishes and requires the 202 anyway.
- **At most 3 mails an hour per address** (`PASSWORD_RESET_MAX_REQUESTS_PER_HOUR`), counted on
  what was _issued_. The per-client rate limit (the sign-in budget, its own limiter per route)
  bounds an attacker's speed and says nothing about **whom** they write to; this bounds how
  many mails any inbox can be made to receive, from any number of networks. The per-account
  throttle (§5) sits in front of it and slows one address from one network (five requests
  free, then a growing wait, `429 rate.limited`); it counts every request, so it answers a
  real address and an invented one alike, and a request it refuses is never mailed and never
  counts toward the three.
- **A box with no mail relay has no self-service reset**, and says so: `404
feature.unavailable`, `features.forgotPassword = false` on `/api/about`. The link is **never**
  shown to the person who typed the address — that would let anyone take over any account. This
  is the difference from an invitation, where the person holding the screen is the host who
  created it. **There is still no supported way to recover a password on such a box**, which is the price of
  the default: the operator's reset of another account (§20) is mailed and nothing else, so it needs
  a relay too, and the break-glass command that would cover this case is not built. Until it is the
  only way is to replace `users.password_hash` by hand with a bcrypt hash the operator generated.
  (The "copy the link" fallback of `NullMailer` is for invitations; for a reset it exists only under
  the opt-in `OPERATOR_RESET_LINKS=copyLinkWithOwnerApproval`, §20.)
- **The link carries the token in the path** (`/password/reset/<token>`), not the query string:
  the access log writes route patterns, the request logger writes the path with the token
  replaced by `:token` (`loggablePath` — a review found the reset page was not in its list, so
  any error logged while serving it carried the token; `errorHandler.test.ts` now holds it), and
  helmet sends `Referrer-Policy: no-referrer`. The responses are `Cache-Control: no-store`. **A
  reverse proxy in front of the box is the operator's own**: this repository configures none, so
  its access log must be told not to record `/password/reset/*` (the hosted instance's edge
  rule, roadmap P7-02, does), nor `/signup/confirm/*` and `/api/signup/confirm/*`, which carry a signup confirmation's token.
- **Nothing secret is logged.** The address, the token, the link and the new password appear in
  no log line on any channel: `passwordResetLogCanary.test.ts` runs the whole journey against a
  real logger and a real, enabled access log, and reads every byte written.
- **Plain text only.** No HTML part, no image, no second link: a reset mail is a credential in
  transit and an HTML part is a surface (a remote image tells a stranger when it was opened).

**The pages** (roadmap G2-10 / P3-11) are `/password/forgot`, `/password/reset/<token>` and the
"Se déconnecter partout" entry of the account menu. The forgot page shows the one confirmation for
every address, the sign-in offers its link only when `features.forgotPassword` is `true` (and
reads `false` for a server that does not say), and the reset page sends the token in the **body** of
its one request. The shell that serves `/password/reset/<token>` and `/invite/<token>` answers
`Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`, like
the gallery's; neither page writes the token to the document title, to storage or to a log line,
and the service worker, which only answers from a precache of the shell's own files, keeps no copy
of either address. "Sign out everywhere" revokes the other sessions and then ends this one, in
that order, and leaves the page only once the server has answered.

**Residuals.** A successful reset does not set `email_verified_at` and does not mail the account holder that
their password changed; both are possible later without a schema change. Expired token rows
are deleted opportunistically by the next reset request, a day after they expire — there is no
dedicated sweep, because a reset token cascades with its account and holds no address the
`users` table does not.

### Invitations (roadmap §10.3, G2-09 / P3-10)

An invitation is a password reset for an account that does not exist yet, and it is spent through
the same table and the same single-use statement as a reset (§2, "Account tokens"). It replaced a
flow in which a host typed a password, the box created an account with it, and the host read it out
loud. That flow let a third party choose the credential of an account in somebody else's name,
attached an existing account to an event without its owner's say, and answered whether the address
was already on the box. What holds now, each rule with the test that holds it:

- **No `users` row exists before an invitation is accepted.** `issueInvitation` has no dependency on
  the user repository at all: it writes one `account_tokens` row. The account is made by
  `acceptInvitation`, by the person the link is for, with a password they chose, at the address the
  link was written to (never one from the request), with no authority on the box
  (`siteRole: 'none'`, written out and asserted by name) and nothing to change on first sign-in.
  (`acceptInvitation.test.ts`; the container test runs it through the real adapters, a relay and
  bcrypt.)
- **One transaction, read from the link.** Spending the link, creating the account, granting the
  role and stamping the mailbox are one `IMMEDIATE` transaction (`SqliteInvitationAcceptance`;
  `invitationAcceptanceContract.ts`, fake and SQLite). **What the link grants is read from its own
  row inside the transaction**, never from the caller, so no caller's bug can spend one person's link
  for another's place; an account at another address than the link's, and an account id that already
  exists (an upsert would have rewritten another account's address and authority), are refused and
  roll everything back. Of N concurrent acceptances exactly one wins.
- **An existing account is never attached by someone who only holds the link.** A password sent for
  an address that has an account is `409 invitation.signInRequired` and nothing is spent; the
  account signs in and accepts as itself with an empty body, and any other signed-in account is
  `403 invitation.wrongAccount`. It is never given a second account. A role it already holds is not
  lowered (a member invited as owner is raised, which the invitation says).
- **The mailbox is proved only by a mail.** `delivery` is part of the record: `mail` if the relay
  accepted the message (or, since spec 37, if the holder has just proven the mailbox by pressing the button of a signup confirmation mail, ADR 0021), `link` otherwise (no relay, a refusal, a timeout — a relay that times out may
  in fact have delivered, and is read conservatively). `users.email_verified_at` is set at acceptance
  **only** when the link was mailed: a link the inviter was handed proves nothing, because the
  inviter could have accepted it.
- **The answer does not depend on the address.** Writing an invitation, previewing one and the
  mail itself are the same for an address that has an account and one that has not
  (`registerModerator.test.ts`, `previewInvitation.test.ts`). A refusal of the name or the password is
  the same for every address too, because the address is looked at after them.
- **Authority is read when it is used, twice.** Only an owner of the event may invite a moderator,
  read from storage; and when the link is accepted — up to a week later — its author must **still**
  be allowed to grant **that** role (removed, disabled, demoted or deleted, the link opens nothing; an invitation to co-host needs an owner), and the
  event must still be mutable. The link is read **again after the password has been hashed**, which is
  long enough for either to change. An event invitation with no author is refused when it is written.
- **One live link per address and place; at most five an hour per address.** Writing a new
  invitation to an address for the same event or client revokes the earlier one; the cap counts
  what was written, whoever wrote it. Both are count-then-act around a mail that takes as long as a
  relay takes, so writes for one address queue, in the process (one process over one SQLite file is
  the whole box). The cap is global to the address, so one host can spend its five slots and make an
  operator's invitation to that address wait an hour; that is accepted.
- **The password is judged before the link is spent**, so a weak password costs the person nothing and
  the same link still works.
- **The terms of use are agreed to by accepting, when the box says so** (G2-20). With
  `LEGAL_TERMS_URL` **and** `LEGAL_TERMS_VERSION` set, an acceptance without the tick is
  `400 terms.notAccepted`. That refusal must not become an oracle, and two rules keep it from being
  one: it is judged **after the link is found**, so a dead link is the one `404` whatever the form
  holds, which is to say **a dead link is never answered with the form error** (a live one is a `400`,
  as it already is for a password the policy refuses); and **before anything about who is
  accepting**, so an address that has an account gets the same `400` as one that has none rather than
  `409 invitation.signInRequired` (`acceptInvitation.test.ts`, `invitationRoutes.test.ts`). The agreement is
  written as `account.termsAccepted {version}` **in the transaction that spends the link**, and so is the
  account's own proof (`users.terms_version`, `terms_accepted_at`, migration 017: the latest acceptance, kept as long
  as the account lives and shown to the operator in the accounts list, because the audit line is pruned after
  `AUDIT_RETENTION_DAYS` and an account outlives it)
  (`AcceptInvitationRecord.audit`; `invitationAcceptanceContract.ts` holds the fake and SQLite to it:
  nothing for a spent link or a taken address, and an entry the log refuses undoes the whole
  acceptance). The version is the box's, read from its configuration and never from the request (the
  body is strict and has no key for it), and the audit vocabulary has a kind of its own for it
  (`termsVersion`: at most 32 characters of letters, digits, `.`, `_` and `-`) rather than a free-text
  one. A box that sets neither setting, or only the address, asks nothing and records nothing.
  Not done, on purpose: a forced re-acceptance when the version changes (the plan e-mails the owners 30
  days ahead instead, G6-02); a record that outlives the log (the entry goes with the audit log after
  `AUDIT_RETENTION_DAYS`, 365 at the least, and with the account's deletion it loses the pointer to the
  person: the record that outlives both is the paid plan's `terms_acceptances`, P6-07); and the page
  does not send the version it showed, so a version changed while a tab was open is recorded as the
  new one (the 30-day notice is what keeps that window rare).
- **The token is in the path and never in a log.** `/invite/<token>` and `/api/invitations/<token>`
  are written `:token` by the request logger (`loggablePath`, `errorHandler.test.ts`); the SPA
  fallback serves the former, so an error logged while serving it would otherwise have carried the
  credential. **A reverse proxy in front of the box is the operator's own**: its access log must be
  told not to record `/invite/*` **and `/api/invitations/*`** — the page carries the token in its path and
  so do the two routes it calls, which a password reset's single `POST` body does not — as for
  `/password/reset/*` and, since spec 31, `/signup/confirm/*` and `/api/signup/confirm/*` (the hosted instance's edge rule, free plan F-13 and G5-02). The database holds only the SHA-256 (`container.test.ts` searches every table for
  the token and the chosen password). The mail is plain text with one link, neutral about who sent it.
  Nothing logs the address, the link or the name of the event.
- **The name of the event is the inviter's words, so it is printed only when it carries no link and
  no number to call** (security review 05/12, L3). On a box with open signup anyone can name an event
  "Payment refused, call …" and have the box's own sender deliver it to any address. A name holding a
  scheme, `www.`, an `@`, a dot between letters or nine digits or more (judged after NFKC, so the
  fullwidth twins count) is left out, and the sentence says "an event" (`printableName` in
  `src/domain/mail/invitationMail.ts`); the link still opens the right one. It lowers the risk and does
  not remove it: a lure with no link and no number still prints, inside its quotes.

**Two smaller facts a link holder can learn.** A switched-off account at the address answers `404` to a
valid name and password where an enabled one answers `409` and a free address `200`, so somebody
who previewed the link (`200`) and then gets `404` learns that an account is switched off there.
And the cap of five an hour is global to the address, so a host whose sixth invitation is refused
learns that somebody else wrote to it recently. Neither is closed: the first would mean answering
`409` for a dead account, which sends its owner to a sign-in that cannot work, and the second is
the price of a cap that bounds what an inbox is sent whoever writes.

**What this does not end, and says so.** On a box with **no mail relay** the inviter holds the link
(that is what "copy the link" is) and can accept it first, which creates an account with a password the
inviter chose, at an address they do not control. Such an account is never marked verified, and a
later invitation to the real owner of the address answers `409 invitation.signInRequired` to an
account whose password only the squatter knows. The plan accepts that trade — a box with no relay
cannot prove a mailbox, and the operator who copies a link to a client is trusted to pass it on —
and it is bounded: it needs the inviter to be an owner of the event, a client's own account is made at
the address the operator typed, and an operator's invitation to a client that has events (roadmap
G2-12) will be refused a link. Nothing here ends it, and a box that wants it ended configures SMTP.
The same property is why **the one thing a holder of a link can learn about who is on the box** is the
`409` above, and only by sending a name and a password that pass the policy — which, where the
address is free, creates the account. A host cannot cancel a pending invitation except by writing a
new one to the same address (the old one then dies); a list of pending invitations with a cancel
button is not built.

### Guest token format

Verified statelessly, then confirmed against the `guests` row — which is what makes a
stateless token revocable.

```
v1.<base64url(payload)>.<base64url(HMAC-SHA256("v1." + payload, GUEST_TOKEN_SECRET))>

payload = { "e": "<event id>", "g": "<guest id>", "i": 1781038800000 }
```

Implementation: `src/infrastructure/crypto/hmacGuestTokenService.ts`.

Three details that are load-bearing rather than incidental:

- **The version prefix is inside the MAC**, not merely alongside it. Signing
  `"v1." + payload` means a v1 token cannot be replayed as a future v2 with different
  claim semantics.
- **No expiry claim in the payload.** The lifetime is a verifier-side constant (36 h,
  long enough that a token issued at the aperitif still works at 2 a.m.), so shortening
  it takes effect for every outstanding token immediately. An `exp` inside the payload
  would leave already-issued tokens on the old policy.
- **A negative age is rejected as expired.** The server issued the token, so a token
  claiming to come from the future is not clock skew — it is a token that would outlive
  its window.

| Rule                                                                                                                | Reason                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| The event id, claim `e`, is inside the signed payload                                                               | the token is a capability for **one** event; there is no "guest of the server"                                        |
| Signature compared with `crypto.timingSafeEqual`                                                                    | a byte-by-byte early return is a signature oracle                                                                     |
| The MAC is compared **before** the payload is parsed                                                                | an attacker must not reach the JSON parser, or the id lookups behind it, with bytes they forged                       |
| `v1` prefix on the wire                                                                                             | the format can change without a flag day; unknown versions are rejected, not guessed                                  |
| The guest id, claim `g`, resolved against `guests` after the signature check                                        | a purely stateless token cannot be revoked                                                                            |
| Issued-at, claim `i`, is epoch milliseconds compared against a `now` the caller passes in from the injected `Clock` | keeps expiry testable (`FakeClock.advance`) with no `Date.now()` inside the adapter                                   |
| Secret separate from `SESSION_SECRET`, and at least 32 characters                                                   | a leaked guest secret must not forge host sessions, and the adapter throws on a short one rather than signing with it |

The claims are the one-letter `e` / `g` / `i` above, not `eid` / `gid`. The cookie
travels on every request from a phone on venue Wi-Fi, and the payload is base64url of
JSON, so the key names are on the wire every time.

Verification lives in `src/infrastructure/crypto/hmacGuestTokenService.ts` behind the
`GuestTokenService` port (`src/application/ports/guestTokenService.ts`). `requireGuest()`
in `src/interface/http/middleware/authz.ts` asks the `authenticateGuest` use case, which
compares the token's event id with the event resolved from `:eventSlug`: a valid token for another event is **404 `event.notFound`**,
the answer for an event that is not there (HTTP-M-03: the 403 it used to be, `guest.wrongEvent`, told a
guest of any event which slugs exist, drafts and archived events included, where the public wall
answers 404 for all three; the reason is now in the log only). A revoked guest is **403 `guest.revoked`**; a guest row that is gone entirely
is **401 `guestToken.malformed`**, so that the phone drops the cookie and re-joins rather than
being told it is forbidden forever. Both can only describe the event the token itself names: a
purged and recreated slug has a new event id, so the old token takes the 404 branch above.

### Cookie flags

| Cookie       | Purpose                  | Flags                                                                                       |
| ------------ | ------------------------ | ------------------------------------------------------------------------------------------- |
| `es_session` | host/moderator session   | `HttpOnly; SameSite=Lax; Secure` (prod); `Path=/`; `Max-Age` 12 h; host-only, no `Domain`   |
| `es_guest`   | guest device token       | `HttpOnly; SameSite=Lax; Secure` (prod); `Path=/`; `Max-Age` 36 h = the token's own TTL     |
| `es_csrf`    | double-submit CSRF value | **not** `HttpOnly` (the app must read it); `SameSite=Lax; Secure` (prod); `Path=/`          |
| `es_gallery` | a shared gallery unlock  | `HttpOnly; SameSite=Strict; Secure` (prod); `Path=/api/gallery`; ≤ 2 h, never past the link |
| `es_device`  | trusted device (§5)      | `HttpOnly; SameSite=Strict; Secure` (prod); `Path=/api/auth`; 90 days from each sign-in     |

`es_session`, not `connect.sid`: no reason to advertise the stack. The name is a single
exported constant (`SESSION_COOKIE` in `src/interface/http/routes/authRoutes.ts`) because
a browser matches a cookie deletion on name, domain and path, so a logout that cleared a
different spelling would leave the cookie in place and nothing would fail until the next
request.

The cookie's `Max-Age` and the token's own 36 h are two constants that have to agree —
`GUEST_COOKIE_MAX_AGE_MS` in `src/interface/http/routes/publicRoutes.ts` and
`DEFAULT_MAX_AGE_MS` in the adapter — because `src/interface` may not import an adapter.
A cookie outliving the token leaves a phone holding a credential the server rejects, with
nothing on screen to explain why the upload failed at midnight.

**One guest cookie, not one per event.** `es_guest` is a single name, so a device that
joins a second event overwrites the first token. That is a usability limit, not a hole:
the event id is inside the signed payload, so the surviving token is still a capability
for exactly one event and `requireGuest()` refuses it on any other. A staff member
working two concurrent events needs two browsers or two profiles.

**Self-deletion grace window.** A guest may delete their own photo for
`settings.guestSelfDeleteGraceSeconds` (default 900, i.e. 15 minutes) after `created_at`
— long enough for "wrong photo, sorry", short enough that a guest cannot retroactively
edit someone else's album. Three conditions, each owned by the entity that knows it:
`settings.allowGuestSelfDelete` is the host's veto over the whole feature, and
`photo.canBeDeletedBy(actor, now, graceMs)` in `src/domain/photos/photo.ts` requires
their own photo, inside the window, and a status of `pending` or `rejected` — pulling a
photo off the wall mid-slideshow is the host's call, so a `published` photo is refused
here and moderated instead. The middleware proves nothing about ownership; the use case
and the entity do.

**Erasure of one's whole contribution (roadmap §5.2).** The grace window above is about taking back
_one photograph the host may already have approved_; it is not the right to erasure, and it is not the host's to
switch off. `DELETE /api/events/:slug/guests/me` (`eraseGuestContribution`) removes every photograph and clip the
token's guest sent, whatever its status, together with their queued clips and staged sources, their reactions and the
guest row (display name, device identity), ignoring `allowGuestSelfDelete`, the window and the event's lifecycle. The
route has **no guest id in its path**, so the only guest it can reach is the one the signed token names: there is no
parameter to tamper with and no enumeration oracle, and `requireGuest` has already bound the event, so the same guest id
at another event is unreachable (named tests at rings 2, 4 and 6: `eraseGuestContribution.test.ts`,
`guestRoutes.test.ts`, `tenant-isolation.spec.ts`). A **revoked** guest is accepted on this route and no other (`requireGuest(deps, { allowRevoked: true })`): the host's decision about them does not take the right to erase away, while the signature, the event, the guest row and the client's suspension are checked as for anyone and every other guest route still answers `403 guest.revoked` (named tests at rings 2 and 4). A guest who has **lost the token** has nothing to prove identity with and
none is invented: the phone says to ask the organiser, who can delete any photograph. Files are removed by the same
routine as `deletePhoto` (`removePhotoRecord`: bytes before the row, and only digests nothing else names, so a poster another
clip shares survives). The guest row goes last, so a half-finished run is retried by pressing the button again, and a
transcode running at that moment is caught by a final sweep just before the guest row goes; one that lands in the instant after that read leaves orphan files for `sweepOrphanedMedia`. **On an event whose purge is **held** (operator takedown, launch review S5) it answers the generic `photo.deleteFailed` and touches nothing; a photograph the operator **took down** is skipped by every read the erasure makes, so it is neither deleted nor counted, and the guest row stays (nameless) because its cascading foreign key would otherwise delete that evidence. **No audit line is written**: the audit
log is about accounts and clients, content-free by construction, and a guest has no account to attribute it to; the moderation
decision lived on the photograph row and goes with it. It **does** reach the two files the server keeps of the album: the photo book (spec 04) and the verified
archive (spec 22). Each goes stale and its file is deleted before the bytes of the photographs, by a call that is awaited
(`invalidateBook`, `invalidateExport`; `src/main/bookInvalidation.guard.test.ts` and
`src/main/exportInvalidation.guard.test.ts` fail the build when a new removing path forgets it). It cannot reach a copy the
host already downloaded (an export streamed to the browser keeps nothing; **an archive the box prepared is deleted with the
photograph**, but not the file the host saved from it), a download from the shared gallery link, a screenshot, or the hourly backup, which keeps a deleted photograph for
the retention the privacy notice states; the confirmation dialog names the organiser's copy and screenshots in plain words; the other two are for this page.

### Middleware table

Everything in `src/interface/http/middleware/authz.ts`:

| Middleware                               | Grants                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `enforceSessionAge(deps)`                | nothing. Ends a session older than the absolute cap, ahead of identity resolution                                                                                                                                                                                                                                     |
| `attachUser()`                           | nothing. Reads the session into a principal — identity, never permission                                                                                                                                                                                                                                              |
| `requirePasswordCurrent(deps)`           | nothing. Mounted on `/api` ahead of every router (P3-03): refuses a signed-in, enabled account with `mustChangePassword` set — `403 auth.passwordChangeRequired` — on every route but `GET /api/auth/me`, `POST /api/auth/password` and `POST /api/auth/logout`                                                       |
| `requireUser(deps)`                      | any authenticated user **whose account is still enabled**, for the routes that are not event-scoped                                                                                                                                                                                                                   |
| `requireCapability('manageEvent', deps)` | event owner **or co-host**, and only while that account is enabled                                                                                                                                                                                                                                                    |
| `requireCapability('moderate', deps)`    | owner, co-host or moderator of **that** event, same condition                                                                                                                                                                                                                                                         |
| `requireSecondFactor(deps)`              | nothing. Mounted by `siteRoutes` **after** `requireOperator`: with `REQUIRE_OPERATOR_2FA=true`, a session whose `secondFactorAt` is not a stamp the server wrote refuses with `403 auth.secondFactorRequired` (§19); off, it does nothing                                                                             |
| `requireStepUp(deps)`                    | nothing. Declared per route, behind `requireUser`: refuses with `403 auth.stepUpRequired` unless the session confirmed a password and a code within five minutes (§19)                                                                                                                                                |
| `requireOperator(deps)`                  | the account that operates the **box**, nothing inside any event. Gates `/api/site` and `/api/site/*` when `SITE_ADMIN=on`; see the site role below                                                                                                                                                                    |
| `requireGuest(deps)`                     | a valid HMAC device token scoped to **that** event, whose guest row exists and is not revoked; it also stamps the guest as seen                                                                                                                                                                                       |
| `deferToHostSurface(deps)`               | nothing. Not a gate: on the one path a guest and a moderator share (`DELETE .../photos/:photoId`) it hands the request to the host router when the session holds a moderator-level role in that event, whatever cookie it carries, and otherwise dispatches on the cookie (HTTP-M-02)                                 |
| `resolvePublicEvent(deps)`               | no principal, but only for an event whose `servesWall()` is true — a draft or archived event is a 404 to everyone                                                                                                                                                                                                     |
| _(none)_                                 | genuinely public — `POST /api/join`, `/api/health`, `/api/ready`, `POST /api/auth/login`, `POST /api/auth/login/2fa` (the half-finished sign-in is the credential), `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/invitations/:token` and `POST /api/invitations/:token/accept` (the link is the credential) |
| `GET /api/about`, no middleware          | genuinely public, mounted ahead of the cookie parser, the session and CSRF: the AGPL §13 source offer sets no cookie                                                                                                                                                                                                  |

### Event roles and capabilities (ADR 0028)

An event has three roles, and what each may do is **one table**, `src/domain/events/eventRole.ts`:
a route asks for a capability (`requireCapability('manageEvent', deps)`), never for a role, and the role
table says who holds it. `required` in a `403` names the lowest role that holds the capability.

| Capability           | owner | co-host | moderator |
| -------------------- | :---: | :-----: | :-------: |
| `moderate`           |  yes  |   yes   |    yes    |
| `manageEvent`        |  yes  |   yes   |    no     |
| `inviteModerators`   |  yes  |   yes   |    no     |
| `receiveHostNotices` |  yes  |   yes   |    no     |
| `manageCohosts`      |  yes  |   no    |    no     |
| `setRetention`       |  yes  |   no    |    no     |
| `archiveEvent`       |  yes  |   no    |    no     |
| `rotateJoinCode`     |  yes  |   no    |    no     |
| `deleteEvent`        |  yes  |   no    |    no     |

The owner-only doors sit **inside** shared routes in two places, and each is checked in the use case and
not the route: the retention inside `PATCH …/settings`, and the `archived` target of `POST …/status`.
A co-host may remove themself and moderators, never an owner or another co-host; may invite moderators, never
a co-host. `src/main/eventRoleMatrix.container.test.ts` reads the capability off
every mounted route and fails on a host route that declares none. The SQL that reads who gets a notice
(`rolesHolding`) binds its role list from the same table. Migration 056 adds the `cohost` value; an invitation
row keeps its role in `granted_event_role`, read through `COALESCE` so a row this code cannot read fails closed to
`moderator`. A client's own roles (`owner` / `member` of a client) are a different table and unchanged.

There is no `requireGuestOwnsPhoto`. Ownership is not a middleware question: the rule is
their photo, their window, and a status still off the wall, and all three live on the
entity (`photo.canBeDeletedBy`) where the use case can apply them. A middleware that
answered the first part would leave the other two to be restated somewhere.

`requireCapability` resolves the event from `:eventSlug` and checks membership **of that
event**. A moderator of `gala` asking about `mariage` is **404, not 403**: a 403 would
confirm the event exists and turn the endpoint into an enumeration oracle for other
people's weddings. 403 `auth.forbidden` is reserved for a caller who _is_ a member of the
event and merely lacks the role — there it is honest and reveals nothing they did not
already know. An unauthenticated caller is 401 before the event is looked up at all, so
an anonymous request cannot be used to discover which slugs are on the box.

**A route with no explicit authorization decision is a review blocker** — reject the diff
rather than ask what was intended. Public is a decision too, written as a comment on the
route.

The mechanical half of that is `siteOperatorScope.test.ts`, and it is worth knowing
exactly what it does and does not do, because this paragraph previously credited
`eventRoutes.test.ts` with a sweep it has never had. (The tests in `middleware/scope.test.ts`
named for "every missing piece" assert that a route mounted without an authorization
decision answers one opaque `500 server.unexpected` — helpers, which fire only if a handler
_calls_ one. A handler that answers directly, or reads `req.params`
itself, is caught by neither.) What the sweep does: it reads every route off the assembled
server's own layer stack, drives each one as a signed-in account that is a member of no
event, and requires a 4xx. A route mounted with no authorization decision answers that
caller 200 and fails the sweep the day it is mounted. What it does not do: read the
middleware list. A route that carries the _wrong_ decision but still refuses a non-member
looks the same to it. `requireOperator` mounted **ahead of** `requireCapability` on a route that
reaches an event no longer passes — the parity rule below sees the stranger refused 403 by
the one and the operator 404 by the other — but mounted **behind** it, both are refused by
`requireCapability` alike and nothing here notices. That shape cannot hand an operator anything a
membership would not, only narrow what a member gets, and it is still review's job — as is
a `requireOperator` placed behind anything else that refuses both callers first.

Two lists can take a route out of that sweep, `PUBLIC_ROUTES` and `NOT_EVENT_SCOPED`, and
both are themselves exercised: a public exemption has to answer a caller holding no
credential at all without an authorization refusal, and a not-event-scoped one has to be
unable to answer `event.notFound`. Adding a guarded route to either to quiet a failure
fails in its own named case rather than passing on the strength of its reason string.

The not-event-scoped check is not enough on its own, and for a while it was all there was.
A route carrying a `requireOperator` of its own — `GET /api/events/:eventSlug/support-queue`,
say, answering the operator a client's queue — satisfies it: 200 is not `event.notFound`.
Listed in `NOT_EVENT_SCOPED`, it left the whole server project green while the operator read
somebody's evening. (Listed in `PUBLIC_ROUTES`
it was already caught: the caller with no credential gets `requireOperator`'s 401.) So
under all three lists sits a rule that none of them can lift: on every route the harness's
assembled server mounts that the `/api/site` mount does not carry — swept, public or
reaching no event — the operator gets the same status and error code as a signed-in
account with site role `none` and no membership anywhere, each asked on a server of its own
seeded alike. The table is filtered on the mount and on nothing else, a named case requires
it to hold every exempted route, and every comparison reads both accounts' site role and
standing in the event from storage, on the very servers that answered, for the account each
login named — so it cannot quietly become one account compared with itself.

What it compares is the first answer a request earns, and three things follow from that.
A route whose handler validates a body answers `400 request.invalid` to both callers
before anything operator-specific can run, so each such route has a minimal valid body in
`BODIES` and the case fails on `request.invalid` from both sides: a new route with a body
is a red test, not a quiet gap. A route behind `requireGuest` answers both callers `401
auth.required` — both are signed in, and a guest session is a device token the site role
cannot stand in for — so those routes are named in `GUEST_SESSION_ROUTES`; a `401` on both
sides is accepted only there, and a listed route that stops answering so fails, which keeps
the list from outliving what it excuses. What the comparison cannot see on those routes is
what a guest session would be handed, which is the guest routes' own suites' to hold.
Authorization that runs after a handler's own refusal is review's. Where both callers get as far as
a use case, the harness's unwired one answers them both `500`, so the comparison stops at
the handler and what the use case would have handed the operator is ring 2's to hold. And
it compares status and code, not bodies, because a body may rightly name its caller
(`GET /api/auth/me`). The harness also builds the server with no client bundle, so a route
`mountClient` adds is outside every sweep in that file.

A third, `OPERATOR_ROUTES`, holds the routes of the operator's own namespace, the one
surface an operator is meant to reach, and replaces the sweep's rule with theirs rather
than with none: with `SITE_ADMIN=on` every entry is a route the router mounted at
`/api/site` carries, every route under `/api/site` is an entry, and each refuses a
signed-in account that does not operate the box with `requireOperator`'s own 403; with
`off`, nothing under `/api/site` is mounted. An entry is checked against the **mount**, not
the name: one naming a route of any other router excuses nothing and that route is swept
like every other, because a `requireOperator` written on an event route refuses a
non-operator exactly as the namespace's gate does while letting the operator into a
client's evening.

### The site role, and what it deliberately does not grant

An account carries one more thing since roadmap §10.1: `users.site_role`, either `none` or
`operator`. It says what the account may do **on the box** — an operator is the person who
runs this instance for other people — and it is answered from a different table, by a
different middleware, from the question of what anybody may do inside an event.

| Rule                                                                    | Why, and where it is held                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A site role grants **nothing** inside an event                          | an operator who could accidentally moderate a client's photographs is worse than one who cannot help at all. Support access is §10.6: time-boxed, announced and logged                                                                                                                                                                                                                                                                                    |
| `requireCapability` never reads it                                      | `authz.test.ts` asserts the refusals **and**, through `CallLog`, that the question is never even asked — including on the path where the membership is missing                                                                                                                                                                                                                                                                                            |
| Every event-scoped route refuses an operator who is not a member        | `siteOperatorScope.test.ts` sweeps every route off the assembled server, so a route added later is covered the day it is mounted rather than the day somebody adds it to a list; and on every route `/api/site` does not carry, exempted or not, the operator is answered what a signed-in account with site role `none` is                                                                                                                               |
| Media is reached as a member of the public                              | `identifyMediaViewer` is the viewer, so an operator asking for a photograph is `{kind:'public'}` and a pending photo stays unreadable — asserted at rings 4 and 6                                                                                                                                                                                                                                                                                         |
| It is read from storage on every request, never carried in the session  | a capability in a cookie outlives the account being switched off. `siteRoleFor` answers `none` for an unknown **or disabled** account, and **throws** on a value the domain does not know rather than guessing at it                                                                                                                                                                                                                                      |
| An operator is created in exactly two places, both on a box's first day | `bootstrapOwner` on a fresh install, and migration `004_site_role` on an upgrade — never both, since `bootstrapOwner` stops on a non-empty `users` table. Accepting an invitation creates `none` explicitly (`acceptInvitation`), and there is no route that changes a site role at all today                                                                                                                                                             |
| The operator's namespace exists only on a box that asked for it         | `/api/site` — itself and `/api/site/*`, never `/api/sites` — is mounted only with `SITE_ADMIN=on` (roadmap §10.9) and gated by `requireOperator` at **router level**, so a route there inherits the check. Off, every path under it answers as an unknown route does, headers included (`siteAdminMode.test.ts`): no operator surface                                                                                                                     |
| The operator's console is fed by a content-free read model              | `SiteOverview` (§18) returns ids, statuses, dates (a client's last photograph among them: an instant, never the photograph) and sizes in rows whose only free text is a client's name, the occasion its signup request gave (while the request is kept) and an account's address, held by a closed field vocabulary, a per-query column list and a planted-content sweep. `GET /api/auth/me` reports `canOperateSite` from the same predicate as the gate |

**Who may create an event** (`EVENT_CREATION`, roadmap §10.9 and P3-05). Under `clientMembers` an
account that belongs to no client is refused `403 event.creationNotAllowed` — an invited
moderator included, who has a part in somebody's evening and no standing to start their own.
The operator is allowed and is attached to no client. The check is the first thing
`createEvent` does, before the name is parsed or a slug is probed, so a refused account
learns nothing about other tenants' events from a validation error or a slug collision; and
a client the caller names that is not theirs is `404 client.notFound`, the same whether or
not it exists. The policy is refused at boot unless `SITE_ADMIN=on`. It is held at ring 2
(`createEvent.test.ts`), ring 4 (`eventRoutes.test.ts`), through the real adapters
(`container.test.ts`) and at ring 6, where `tenant-isolation.spec.ts` runs once under each
policy (the `chromium-client-members` project).

`SITE_ADMIN` is not a security boundary, and nothing may treat it as one. It decides how
much surface exists; who may use that surface is `requireOperator`'s answer in both modes,
and `siteOperatorScope.test.ts` runs its whole sweep once per mode. On, the namespace is
mounted first among the routers behind the CSRF gate, so a request that reaches the
`/api/site` mount meets the operator check before any other router sees it. Ordering
promises no more than that: `GET /api//site/x` never reaches that mount, and the `/api`
routers are handed it as `//site/x` (as `/site/x` on Express 4, which is how a route
written `/site/x` elsewhere answered it past the gate until the Express 5 upgrade, §14.8).
What keeps every other router out of the namespace is
structural — a case in `siteOperatorScope.test.ts` walks the assembled server in both
modes and fails on any route at `/api/site` or `/api/site/*` that a router other than the
one mounted there declares, however it spells the path: `/site`, `//site/x`, `/SITE/x`.
The walk refuses to guess: a route path that is anything but literal segments and
`:parameters` (`/s{1}ite/x`, `/sit\e/x`, `/{site}/x`, `/*splat` — it accepts one known
shape rather than listing forbidden characters, a list `{n}` and `\` had walked past; the
regular-expression spellings Express 4 allowed, `/(site)/x`, `/sit?e/x`, `/[s]ite/x` and
`/site*`, are refused by `path-to-regexp` 8 when the route is registered, which a test
says), a middleware mounted at a path inside a router, and a sub-app each make it fail
loudly, because each can answer `/api/site/x` without spelling `/site` anywhere a walk
could read it. The one path-mounted middleware it lets through is
`galleryHeaders`, named with its reason in `testing/routeTable.ts`. Refusing `//` at
request time would close the same gap from the other side; it is deliberately not done,
because while the walk holds the double slash reaches no route in the namespace, only the
API's own 404. Off, the namespace is not mounted rather than mounted and refusing, so a
solo box exposes no operator surface at all: every `/api/site` path is indistinguishable
from an unknown route. That does not make the mode a secret, and nothing relies on it
being one: on, an anonymous request there is refused `401` where off answers `404`, and
the public `features.siteAdmin` flag of `GET /api/about` states it outright.

Upgrade path: migration `004_site_role` gives the role to the **first account ever
created** — the one `bootstrapOwner` made for whoever installed the box, since it only ever
runs against an empty table — and to nobody at all if that account has since been
disabled. It never walks to the next-oldest row. That distinction is the point: "the oldest
account that is not disabled" reads like the same rule and stops being the same rule the
moment the installer's login is switched off, at which point it names the first person
somebody _invited_ — a moderator from one wedding, handed the box. A box with no operator
costs nothing today, because `requireOperator` guards one route (`GET /api/site/client-defaults`,
which holds configuration and no client's data) and §10.4 is both the
first item that needs an operator and the item that ships a way to appoint one; a box with
the wrong one holds a grant nothing can revoke. The two cases the migration cannot
distinguish — a first account **deleted** rather than disabled — is written down in the
migration itself.

So on an upgraded box, do not read `BOOTSTRAP_OWNER_EMAIL` out of the compose file and
assume it names the operator: that variable may have changed since, and nothing in the
product displays a site role. `SELECT email FROM users WHERE site_role = 'operator'` is the
answer.

Ring 6 holds the same line end to end, in
`tests/e2e/security/tenant-isolation.spec.ts`: a client creates their own event on the
operator's box, and the operator — signed in, on the server they run — is answered 404 for
its settings, 404 for its queue, and 404 for a photograph the client has not published,
which the client themselves reads at the same URL. That the account is an operator is
**checked** there rather than assumed: the role was on no response when the spec was written
(`GET /api/auth/me` reports a `canOperateSite` verdict since G2-11), and a premise should not
be established by the surface the spec is judging, so the spec reads it from the server's own
SQLite file, and the fixture refuses to hand back a session whose
account is not one. Without that, every 404 it asserts is a stranger's 404 and the block
would have stayed green with `bootstrapOwner` writing `none`.

## 3. Tenant isolation as an invariant

One box hosts many events. Isolation is not a feature; it is the thing that must not break.

| Layer   | Mechanism                                                                                                                             | Consequence                                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Ports   | every event-scoped method takes `eventId` **first**: `findById(eventId, photoId)`, never `findById(photoId)`                          | a method that can name another event's row cannot be written by accident; the three that deliberately span events are listed below     |
| Schema  | `event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE` plus an index leading with `event_id`, on every event-scoped table   | the cascade makes "delete this event and everything in it" atomic                                                                      |
| Fakes   | `FakePhotoRepository` keys its map on `(eventId, photoId)`                                                                            | a cross-tenant bug fails a ring-2 test instead of passing because a mock returned what it was told                                     |
| Media   | served by a controller that resolves the event from the path, authorizes, then streams from an explicit root — never `express.static` | scoping applies to every byte; a hash guessed from another event is a 404                                                              |
| Storage | `<MEDIA_ROOT>/<eventId>/<variant>/<hash[0:2]>/<hash>.<jpg                                                                             | mp4>`— the extension follows the rendition, so a clip is never served labelled`image/jpeg` (`src/infrastructure/media/mediaLayout.ts`) | the only client input in a media URL is an id, and it is looked up, never concatenated into a path |

### The documented exceptions, and why each is one

Eight methods are not scoped by event, and they are the only eight. Four belong to
`ClipJobRepository`, because there is **one transcode worker for the whole box** and it
cannot name the event whose guest is about to upload — the same shape as
`EventRepository.listDueForPurge`, and the same reasoning. Two belong to
`ShareLinkRepository` (§15), because the caller holds a link and nothing else. One belongs
to `MediaStore`, for the same single-process-sweep reason as the `ClipJobRepository`
methods below it, and one to `PhotoRepository` for the operator's takedown (§25).

| Method                    | Reached from                                                         | What it can return                                                                                        |
| ------------------------- | -------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `claimNext`               | the worker only, never a route                                       | one job, any event — handed to the worker, not a reply                                                    |
| `recoverAbandoned`        | the worker, once, at boot                                            | the jobs a dead process was holding, any event                                                            |
| `deleteStaleReservations` | `reapStaleReservations`, on an interval — never a route              | the reservation rows it deleted, any event — logged as a count, never returned to a caller                |
| `countActive`             | `POST /clips`, on a guest's request                                  | **a number only**: how many clips are waiting, box-wide                                                   |
| `findByTokenDigest`       | `/api/gallery/:token`, on a link holder's request                    | the link whose token hashes to this digest — whose `eventId` then scopes every read after it              |
| `findById`                | `/api/gallery-media/:linkId/…`, **after** the signature has verified | the same, by the id a signed URL names; an unsigned id never reaches the query                            |
| `MediaStore.listEvents`   | `sweepOrphanedMedia`, on an interval — never a route                 | every event id with media on disk, box-wide — the sweep's own cursor, not a reply                         |
| `PhotoRepository.locate`  | `setPhotoTakedown`, behind `requireOperator` and a step-up (§25)     | **an event id and an instant**, for a photograph id the operator names — never a row, a byte or a caption |

`countActive` is the one an outsider can reach, and what it discloses is one integer
about the box's queue depth — which the guest is then told outright in the
`429 clip.queueFull` body, because a `Retry-After` computed from a depth the client may
not know would be a worse answer. It names no event, no guest and no photo.
`HttpUseCases` does not list the use cases that call `claimNext`, `recoverAbandoned`,
`deleteStaleReservations` or `MediaStore.listEvents`, so no route can reach any of them at
all.

Tests that hold the line, each with its own name and no happy-path folding:

| Ring | Test                                                                                                                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3    | shared port contract suite runs the cross-event case against **both** the fake and SQLite (`src/application/testing/contracts/photoRepositoryContract.ts`) |
| 4    | every mutating route ships happy + 401 + wrong-tenant + wrong-role + 400 (supertest)                                                                       |
| 6    | `tests/e2e/security/tenant-isolation.spec.ts` — real server, real cookie jar. It carries the guest-token scope cases too; there is no second spec file     |

## 4. Upload hardening, in order

Order is the control: each step assumes the previous one ran.

Status codes come from the kind of `DomainError` raised, mapped in one table in
`src/interface/http/presenters/send.ts`: `invalid` → 400, `unauthenticated` → 401,
`forbidden` → 403, `notFound` → 404, `conflict` → 409, `quotaExceeded` → 413,
`rateLimited` → 429, `unexpected` → 500. **There is no 415 and no 422 in the taxonomy**,
so no upload failure can answer with one. Every code below is the literal string the
client receives and maps to French in `web/src/lib/i18n/fr.ts`.

| #   | Step                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Where                                                    | Failure                                                                                                                                                                                                        |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Rate-limit before anything else: a flood is dropped before it costs a token verification and two repository reads                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | `middleware/rateLimit.ts`                                | 429 `rate.limited`                                                                                                                                                                                             |
| 2   | Authorize: `requireGuest(deps)`, which runs **before** multer, so no byte of the body is parsed for a caller who has no standing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `middleware/authz.ts`                                    | 401 `auth.required`, 404 `event.notFound` / 403 `guest.revoked`                                                                                                                                                |
| 3   | `multer` onto **disk**, under `MEDIA_ROOT/.uploads`, through a storage engine that also bounds the request: `MAX_UPLOAD_BYTES` (default 25 000 000) per file, and 150 MB (never below that) across every file of the request, counted while the stream is read. Each file gets a server-generated name, and every request removes what it staged on every exit while the process lives (answer, refusal, error, hang-up, body deadline); a killed process leaves its files until the boot-time emptying of the directory. No `fileFilter`: it could only read `file.mimetype`, which is the client's own string and the exact 1.0 defect | `routes/guestRoutes.ts`, `middleware/spoolStorage.ts`    | 413 `upload.tooLarge`                                                                                                                                                                                          |
| 4   | File count limit `MAX_FILES_PER_UPLOAD` (default 20), text-field ceiling `fields: 4`, and one accepted field name (`photos`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | same                                                     | 400 `upload.tooManyFiles` / `upload.unexpectedField`; an empty multipart is 400 `upload.noFiles`                                                                                                               |
| 5   | Magic-byte identification — JPEG, PNG, GIF, WebP, and HEIC/AVIF `ftyp` brands. An allow-list: an unrecognised signature is rejected, never "probably fine"                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `src/infrastructure/media/magicBytes.ts` (no dependency) | 400 `image.unsupportedFormat`, with `identifySuspicious`'s guess (`svg`, `php`, `elf`, …) in `details.detected` for the log                                                                                    |
| 6   | `sharp` **metadata probe** before decode, with `limitInputPixels: false` on the input so sharp's own limit does not hide the header: each side inside `Dimensions`' 1…60 000, `pages ≤ 1`, and the dimensions reported to the use case, which refuses `width × height > MAX_IMAGE_PIXELS` (default 50 000 000) in `uploadPhotos.ts` before anything is rendered                                                                                                                                                                                                                                                                          | `src/infrastructure/media/sharpImageProcessor.ts`        | 413 `photo.pixelBudgetExceeded`; 400 `dimensions.tooLarge` / `dimensions.tooSmall` / `dimensions.notInteger`; 400 `image.animated`; 400 `image.corrupt` when the header will not parse                         |
| 7   | Re-encode **three variants**, each `.rotate()` → `.resize({ fit: 'inside', withoutEnlargement: true })` → JPEG: `original` at `Dimensions.maxEdge` q92, `display` 2560 px q82, `thumb` 480 px q72. Metadata is **not** carried over                                                                                                                                                                                                                                                                                                                                                                                                      | same                                                     | 400 `image.renderFailed` when the file is at fault; 500 `image.renderUnavailable` when the box is (a full disk, an I/O fault, no memory). Both carry the first 200 characters of the cause in `details.reason` |
| 8   | SHA-256 of the **re-encoded `display` bytes** → `content_hash`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `src/infrastructure/crypto/sha256ContentHasher.ts`       | 500 `photo.hashFailed`                                                                                                                                                                                         |
| 9   | Write each variant: a unique temp name in the same directory, then an atomic `rename`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | `src/infrastructure/media/fsMediaStore.ts`               | 500 `photo.mediaWriteFailed`; every hash this request wrote is unlinked unless a row names it                                                                                                                  |
| 10  | Per-guest cap `settings.maxPhotosPerGuest`, then the byte quota per file, accumulating across the batch so ten files that each fit cannot collectively overrun it. This is the **cheap** check, taken before decoding so an over-quota batch is refused without doing the work; it is not the one that enforces the limit — see 11                                                                                                                                                                                                                                                                                                       | `uploadPhotos.ts`                                        | 413 `event.photoLimitReached` / `event.quotaExceeded`                                                                                                                                                          |
| 11  | `photos.saveManyWithinLimits(...)` — the whole batch in **one** transaction, after every byte is on disk, and the quota is re-read and compared **inside** it. That is what makes the limit hold: step 10 reads usage and then awaits three renders and three media writes per file, so two simultaneous uploads both passed it and both committed                                                                                                                                                                                                                                                                                       | `src/infrastructure/db/sqlitePhotoRepository.ts`         | a twin committed first: the file is a `duplicate` of it; else 500 `photo.saveFailed`, media unlinked unless a row names it                                                                                     |

Steps 5 to 11 run **per file**, and a refusal is recorded against that file's index
rather than failing the request: the response is `201` with one outcome per submitted
file (`stored`, `duplicate`, or `refused` with its code). A guest who picked five photos
and one screenshot of a PDF is told which one was refused and why. 1.0 failed the whole
request, and the guest re-picked six files on venue Wi-Fi.

Two steps that used to be here are gone because the **photo** path does not work that
way: multer writes to **memory**, not a temp directory, so there is no temp file to name
safely and none to unlink in a `finally`. `fileSize` is what bounds the memory that
costs, and the pipeline re-encodes every byte it accepts anyway, so a disk-backed upload
would write a file and read it straight back — then need cleanup on every exit path,
which is precisely where 1.0 leaked.

**A clip is the exception, and it is a separate route with a separate multer** (§4.1). It
does stage to disk, deliberately, and therefore does carry the cleanup obligation that
sentence describes.

Details that are load-bearing:

- **`limitInputPixels` is deliberately off on the probe, and this is not an oversight to
  correct.** `sharp`'s own default is `0x3FFF ** 2` = 268 402 689 px and `metadata()`
  honours it, throwing `Input image exceeds pixel limit` _instead of returning a header_.
  While it was left at the default, the adapter's `catch` turned that into
  `400 image.corrupt`, so an image between `MAX_IMAGE_PIXELS` and 268 MP was refused
  correctly while anything **larger** — a 20 000 × 20 000 PNG at 400 MP, the
  decompression bomb this gate exists for — was misreported as a broken file: the
  configured budget was bypassed for exactly the inputs it was written to refuse, the
  guest read "abîmée" rather than "trop grande", and raising `MAX_IMAGE_PIXELS` past
  268 MP did nothing at all. Turning `sharp`'s limit off is safe **only because what
  replaces it is stricter and runs earlier**: `metadata()` allocates nothing for a
  header — the bomb's entire payload is a 65-byte `IHDR` — and `Dimensions`' 60 000 px edge cap and the
  `MAX_IMAGE_PIXELS` comparison (the use case's) both act on the declared numbers before any `resize` or
  `toBuffer` exists. Step 7 is a separate `sharp` instance that really does decode, so
  it keeps a ceiling — `MAX_IMAGE_PIXELS` itself rather than `sharp`'s unrelated
  default, which is what stops the same wrong-reason failure reappearing one step later
  as `image.renderFailed` (a blamed file, where the cause was the box, would have a guest re-pick a photo that was fine). Ring 3 pins both halves: the bomb must be reported with its
  declared dimensions (the use case then answers `photo.pixelBudgetExceeded`, ring 2), and a
  genuinely unparsable header must still answer `image.corrupt`.

- **Client MIME type and filename are ignored entirely.** 1.0's `fileFilter` trusted
  `file.mimetype.startsWith('image/')`, which the client chooses. Magic bytes decide;
  the original filename is metadata at most, never a path.
- **`.rotate()` before `.resize()`, and metadata never copied.** Rotating first bakes
  orientation into pixels, so stripping metadata afterwards is safe — one step removes
  both the sideways-photo bug and the GPS leak. Do not add `.withMetadata()`.
- **Hash after re-encode, not before.** The stored bytes are what must be
  content-addressed; hashing the upload would turn two identical photos with different
  EXIF headers into two slides.
- **A double tap is a no-op, in two places.** Within one request a `seen` map catches the
  same bytes submitted twice; across requests `photos.findByContentHash(eventId, hash)`
  finds the earlier row. Either way the file's outcome is `duplicate` carrying the
  existing photo id, inside the same `201` as its siblings — not a `200` for the whole
  request, because the other four files in the batch still have outcomes of their own.
  `CREATE UNIQUE INDEX idx_photos_event_hash ON photos (event_id, content_hash)` is the
  backstop underneath, scoped per event so two events each own their copy of the same
  bytes. It is in the database and not only in code because two concurrent requests can
  both pass an application-level check. The loser's batch insert raises, the use case
  asks again, and a file whose bytes now have a row is answered `duplicate` with that
  row's id — the rest of its batch is still written. The same race can also surface as a
  limit refusal, because a limit is decided before the index is reached, and a refused
  photo whose bytes the album holds is answered `duplicate` too. Media is
  content-addressed, so the loser's unwind never unlinks a digest a committed row names:
  that is what a byte-identical twin's slide is made of.
- **Write-then-insert, never insert-then-write.** In 1.0 a `sharp` failure after the
  insert left rows pointing at no file. A failed ingest now leaves neither.
- **SVG is rejected, not sanitised.** It is a script container served from our own
  origin; no benefit is worth that.

## 4.1 Clip hardening, in order

A short video clip (docs/ROADMAP.md 1.4) is a second ingest path with a different shape,
and the differences are what this section is for. It is a **separate route with its own
multer, its own byte limit and its own queue**; it stages to disk rather than to the heap;
and the expensive work happens **after** the response, in a worker.

The single sentence that carries most of the security of this path: **the stored bytes
are always the encoder's output.** Never `-c copy`.

| #   | Step                                                                                                                                                                                                                                                                                                                                                | Where                                                    | Failure                                                                                                                                            |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Rate-limit, then authorize — the same limiter bucket as photos, because a guest sending both is one guest                                                                                                                                                                                                                                           | `middleware/rateLimit.ts`, `middleware/authz.ts`         | 429 `rate.limited`; 401/403 as §4                                                                                                                  |
| 2   | `multer` to **disk**, under `MEDIA_ROOT/.uploads`, one file, `MAX_CLIP_BYTES` (default 80 000 000). No `fileFilter`: it could only read the client's own `Content-Type`                                                                                                                                                                             | `routes/clipRoutes.ts`                                   | 413 `upload.tooLarge`; 400 `upload.noFiles`                                                                                                        |
| 3   | The host's own switch: `settings.allowClips`, and then whether this box has an encoder at all                                                                                                                                                                                                                                                       | `usecases/clips/uploadClip.ts`                           | 403 `event.clipsNotAllowed`; 500 `clip.transcoderUnavailable`                                                                                      |
| 4   | **Signature identification**, before a byte is written to the media store: `ftyp` at **offset 4** with an mp4/QuickTime/3GP brand, or an EBML header. Starts no process                                                                                                                                                                             | `infrastructure/media/magicBytes.ts`                     | 400 `clip.unsupportedFormat`                                                                                                                       |
| 5   | Backpressure and the byte quota — decided **once**, and at step 7, inside the transaction that reserves the row. There is no advisory pre-check: the row is written before the bytes, so a refusal has nothing to unwind                                                                                                                            | `domain/clips/clipQueue.ts`, `uploadClip.ts`             | **429 `clip.queueFull` with `Retry-After`** — never the quota 413; 413 `event.quotaExceeded`                                                       |
| 6   | The byte quota counts the staged sources already in the queue as well as the album — one `SUM` over `photos`, `clip_jobs` and `guestbook_voices`                                                                                                                                                                                                    | `sqlitePhotoRepository.ts`, `sqliteClipJobRepository.ts` | 413 `event.quotaExceeded`                                                                                                                          |
| 7   | **The row first, then the bytes.** `ClipJobRepository.stage` inserts a `reserved` row — depth, quota and uniqueness in one `.immediate()` transaction — and only then is the source written and the row moved to `queued`. A refusal therefore costs **zero bytes**. The multer temp file is unlinked before the response, and again in a `finally` | `uploadClip.ts`, `clipRoutes.ts`                         | 500 `clip.stageFailed`; 429 `clip.queueFull`; 413 `event.quotaExceeded` — nothing was written                                                      |
| 8   | `202 Accepted`. **No `photos` row exists**, so nothing can reach a moderator or the wall                                                                                                                                                                                                                                                            | `clipRoutes.ts`                                          | —                                                                                                                                                  |
| 9   | The worker probes with `ffprobe`, under a pinned demuxer and `-protocol_whitelist file`, and applies the duration cap **and the pixel budget** to the header before a frame is decoded                                                                                                                                                              | `ffmpegVideoTranscoder.ts`, `transcodeNextClip.ts`       | `clip.corrupt`, `clip.noVideoStream`, `clip.tooLong`, `clip.tooShort`, `clip.pixelBudgetExceeded`, `clip.probeUnreadable`                          |
| 10  | Re-encode to H.264/AAC in an 8-bit 4:2:0 mp4, dropping every stream that is not the picture or the sound, bounded by `-t` and `-fs`, under a wall-clock and a stall timeout                                                                                                                                                                         | same                                                     | `clip.transcodeFailed`, `clip.transcodeTimedOut`, `clip.transcodeCancelled`                                                                        |
| 11  | Poster frame cut from the **output**, then both files hashed and stored, then the `photos` row through `saveManyWithinLimits` — quota counted inside the insert transaction, as for a photo, and crediting back this clip own staged source so it is not charged twice                                                                              | `usecases/clips/transcodeNextClip.ts`                    | `clip.storageFailed`; `event.quotaExceeded`; what this pass wrote is removed **except any digest another row still names** — a poster is shareable |
| 12  | Only now is the job `done` and the guest's upload deleted                                                                                                                                                                                                                                                                                           | same                                                     | —                                                                                                                                                  |

Details that are load-bearing, each closing something a naive implementation gets wrong:

- **`-c copy` is forbidden, and it is the first optimisation anyone proposes.** It is
  roughly fifty times cheaper, and `free`, `skip` and `udta` boxes and the `moov/meta`
  atom all survive a remux — so both a polyglot payload and the GPS of a guest's home
  come through intact. The same rule as a photograph: stored bytes are pipeline output.
- **`-map_metadata -1` does not remove streams.** An iPhone writes a `mebx` timed-metadata
  track carrying per-frame gyroscope data and sometimes location, with a `tmcd` timecode
  track beside it. Neither is visible in a player and both survive a metadata strip. What
  removes them is `-map 0:v:0 -map 0:a:0? -dn -sn`, and a ring-3 test asserts the output
  has no stream that is not `video` or `audio`.
- **`-protocol_whitelist file`, `file:` on both paths, and a pinned input demuxer**
  (`-f mov,mp4,m4a,3gp,3g2,mj2` or `-f matroska,webm`). Without them a crafted Matroska,
  HLS playlist or concat script makes ffmpeg open network URLs on the server's behalf —
  server-side request forgery, from a guest upload. Pinning `-f` also stops content
  sniffing from choosing a demuxer the signature check never authorised.
- **`-pix_fmt yuv420p` _and_ `format=yuv420p` at the end of the filter chain.** A phone in
  High Efficiency records 10-bit HEVC; without both, `libx264` emits High 10, which
  transcodes without error, passes every check this codebase can make, and renders as a
  black rectangle on the projector. Ring 3 pins it against a genuine 10-bit source.
- **The guest's upload is never servable.** It is stored as the `source` variant, which is
  outside `SERVED_VARIANTS` — so the media use case's own parameter type excludes it and
  no route can parse a value that reaches it. Those bytes still carry whatever the phone
  wrote into the container. It is deleted the moment the transcode succeeds, and when the
  clip is given up on **because of its own content** — not a video, an unparseable header,
  past the duration cap or the pixel budget. It is deliberately **kept** in the one other
  case: a job abandoned after three interrupted boots failed because the box kept dying,
  which says nothing about the guest's video, and deleting is the one action that cannot
  be walked back. Those bytes are collected by the reconciliation sweep below, and by the
  retention purge if the event goes first.
- **Two bounds on the encoder, not one.** A wall clock generous enough for a legitimate 4K
  clip is far too generous for a decoder spinning in a demuxer loop, so there is also a
  progress-stall bound fed by `-progress pipe:1`. Both escalate SIGTERM to **SIGKILL**:
  Node's own `timeout` option sends SIGTERM and stops there, which such a decoder ignores.
- **Scratch files, and cleanup on every exit path.** `+faststart` rewrites the `moov` atom
  at the end of the file, so the output must be seekable; an mp4 input commonly has its
  own `moov` at the end, so neither side can be a pipe. They live under **`MEDIA_ROOT`**,
  never `os.tmpdir()`: the container runs `read_only: true` with a small tmpfs charged to
  the same memory cgroup as the heap. Ring 3 asserts the scratch directory is empty after
  a success, a failure and a probe.
- **Reserve, then write. The row exists before the bytes do.** The quota is computed from
  rows — `photos.byte_size` plus the staged sources — so while the bytes went first, every
  refused upload had already written up to `MAX_CLIP_BYTES` that nothing counted, until a
  sweep came round. A table of guests forwarding one video from the group chat could
  therefore fill the disk with every individual check passing, and `ENOSPC` takes photo
  ingest and the wall down with it. `stage` now inserts a `reserved` row — depth, quota
  and uniqueness in one transaction — and only then is the source written and the row
  moved to `queued`. A refusal costs zero bytes; the reservation is charged from the
  instant it exists; and deleting becomes safe again, because the row **is** the proof of
  ownership: the unique index means no other request can hold that digest. A reservation
  whose bytes never arrive is deleted by the **reservation reaper**, on a five-minute
  timer of its own.
- **That timer is not optional, and it is not the boot pass.** A reservation nothing
  reaps charges its event for bytes that do not exist — and the quota spans `photos`, so
  the album's own room shrinks with it — holds one of `MAX_QUEUED_CLIPS` slots so twenty
  of them answer every clip upload on the box with a `429`, and locks its digest so the
  guest's own retry is deduped onto a job that will never move. While the reaper ran only
  inside crash recovery, a box OOM-killed mid-upload came back in seconds, found the
  stranded row ten seconds old, correctly spared it under the five-minute window, and
  never asked again: on a box booted at 18:00 the row lived until 02:00. The window is
  unchanged — it exists for a `--force-recreate` overlapping two containers — but the pass
  repeats, which turns "never" into "five minutes later". It deletes rows only; the bytes
  are `sweepOrphanedMedia`'s business, because the row goes inside a transaction and any
  unlink would follow the commit, where a re-upload that won the digest would lose its own
  source.
- **`sweepOrphanedMedia` is the collector behind all of that**, and it is what makes
  "leak rather than destroy" an honest trade wherever the code still takes it: the source
  `recoverClipJobs` keeps when the _box_ was at fault, a worker whose job was deleted
  under it mid-transcode, and a `.tmp` from an interrupted `put`. It lists an event's
  stored objects and deletes those named by no `photos` row, no live `clip_jobs` row and no live `guestbook_voices` row,
  one query per event, bounded per pass, on the retention interval — and on `npm run
purge`, which is the _only_ place it runs when an operator has moved the schedule to
  cron. Two rules keep it safe mid-event: **nothing written in the last fifteen minutes is
  collected**, because every write path here is bytes first and row second, and **a source
  a reserved, queued or running job names is never collected**, however old.
- **The same is true of a transcode that unwinds.** A clip's poster is a deterministic
  JPEG of a frame one second in — not the first frame, which on a phone is usually black
  — and it carries no unique index, so two clips whose opening second looks the same
  share it. The unwind asks `findIdsReferencing` before removing either digest, exactly
  as `deletePhoto` and `uploadPhotos` do.
- **Both scratch directories are emptied at boot.** `MEDIA_ROOT/.uploads` and
  `MEDIA_ROOT/.scratch` hold work in progress and nothing addressable, so the composition
  root deletes and recreates them before the port opens. Every ordinary exit path removes
  its own file; what survives is what a `SIGKILL`, an OOM kill or a power cut left — up
  to `MAX_CLIP_BYTES` per interrupted upload, on the disk the byte quota exists to
  protect, charged to no event. Nothing else would ever collect them: the retention sweep
  deletes an event's media by content hash, and neither of these files has one.
- **A pixel budget on the input, judged from the probed header.** `CLIP_MAX_HEIGHT` is not
  one: it scales the _output_, and `-vf scale` runs after the decoder has already
  allocated the frame. A valid 16000x16000 HEVC is roughly 380 MB a frame, which is an OOM
  kill on a venue box — so `MAX_CLIP_PIXELS` refuses it before a frame exists, exactly as
  `MAX_IMAGE_PIXELS` does for a photograph, and the refusal is permanent.
- **A cancelled encode is not a timed-out one.** A deliberate `kill()` at shutdown and a
  wedged decoder produce different codes (`clip.transcodeCancelled`,
  `clip.transcodeTimedOut`), and both are **transient**: a clip must not be destroyed
  because the operator restarted the container mid-transcode. `MAX_ATTEMPTS` bounds what
  a genuinely pathological file can cost, and the stall bound is what stops it costing
  that slowly.
- **On shutdown the child is killed, not orphaned.** `container.dispose()` calls the
  transcoder's `close()`, which SIGTERMs then SIGKILLs every running ffmpeg. Without it a
  new container starts the same job while the old encoder holds a core all evening.
- **Frames are bounded, not just seconds and pixels.** Encoder work is duration times frame
  rate, and a header can declare thousands of frames a second of a tiny picture. The probe
  refuses a declared average rate above 1 000 fps as `clip.corrupt` (permanent, so it is
  neither encoded nor retried), and the encode adds `fps=60` ahead of the scale whenever the
  source is declared above 60 fps (`-fpsmax 60` when it declares none), so the output is
  never above 60 fps. A source at or under 60 keeps its own rate: the filter would also
  duplicate frames up to its target.
  `-probesize` (bytes) and `-analyzeduration` (microseconds) are separate constants. A
  timeout is still classified transient and retried, which is the application's rule.
- **ffprobe's stdout is an untrusted boundary input**, derived from a guest's file. It is
  parsed with zod, like `req.body`.
- **ffprobe is not the cheap header read `sharp.metadata()` is.** It is the same demuxer
  and at its defaults partially decodes, which is why it is bounded with `-probesize` and
  `-analyzeduration` and a timeout — and why it runs in the worker rather than on the
  guest's request. The cheap gate on the request path is the signature, and only that.
- **No encoder on the box is not a failure of the box.** The boot check asks `-encoders`
  for `libx264` and `aac` **by name, never a version string** (the encoder's own name in the listing's name column, so `libfdk_aac` is not `aac`): a distribution's patched
  build reports its own version, and one compiled without those encoders reports a
  perfectly modern one right up until the first transcode fails. On failure the adapter is
  replaced by a Null Object, clip uploads are refused with `clip.transcoderUnavailable`,
  photo ingest is untouched, and `/api/ready` reports `video: unavailable` **without
  failing**: a photo wall with no video still serves the room.
- **Every ffmpeg and ffprobe child gets a minimal, explicit environment — never this
  process's own (menace T9).** `runProcess.ts` makes `env` a required field rather than
  an optional one with a fallback, specifically so a caller cannot start a child without
  having decided what it sees. `minimalChildEnv` builds the whitelist: `PATH` and a
  pinned `LANG=C` on every platform, plus `SYSTEMROOT`, `WINDIR`, `PATHEXT`, `TEMP` and
  `TMP` on Windows, where `CreateProcess` wants a few of its own system variables to
  function at all. Nothing on that list is a secret — it is public information about the
  machine, never about this deployment. `env.ts` reads the raw values (the one module
  allowed to), `container.ts` builds the whitelist once at boot, and both the boot-time
  capability probe and every transcode or probe afterwards are given that same object.
  Before this, `spawn` was given no `env` at all, which is Node's own default for
  "inherit mine whole": `SESSION_SECRET`, `S3_SECRET_ACCESS_KEY`, `SMTP_URL` and
  `MFA_ENCRYPTION_KEY` were all one `process.env` dump away from a compromised decoder.
  No guest input reaches that today — this is depth, not a patched hole — proved at
  ring 3 by handing a stand-in `node` child a real parent secret and asserting it never
  arrives (`runProcess.test.ts`).

### The residual, stated plainly

**The clip quota is enforced twice, and both times inside a write transaction.**
`ClipJobRepository.stage` takes the queue depth and the event's byte total — `photos`
plus the sources still staged, in one statement — and inserts the row, all in the same
`.immediate()` transaction; `PhotoRepository.saveManyWithinLimits` does the same for the
transcoded output when it lands. The upload path also reads both numbers before it writes
sixty megabytes to the disk, but that read is **advisory**: it exists so a full queue is
refused before the bytes are written, and two requests in flight can both pass it. Only
one of them can pass `stage`, and the loser's staged source is deleted before the
response goes out.

What remains is bounded and worth stating: the staged source is charged from the moment
it lands and released when the job reaches `done` or `failed`, so an event's usage
includes clips that will never become photographs until the worker says so — up to
`MAX_QUEUED_CLIPS x MAX_CLIP_BYTES` of an event's own quota, held by its own queue. That
is the quota doing its job rather than a hole in it: those bytes are on the disk.

**The queue depth is itself checked twice**, in the same `stage` transaction: once
against `MAX_QUEUED_CLIPS`, box-wide, and once against `MAX_QUEUED_CLIPS_PER_EVENT`,
scoped to the event doing the staging. The second cap exists for a box running more than
one event at a time — this product's deployment target is one box at one venue, where the
two are reached together and nothing is observable, but a wedding that fills every
box-wide slot would otherwise make a gala on the same machine wait behind its backlog.
Checked in that order — per event, then box-wide — so an event at its own cap is refused
without its upload ever being judged against a number another event's guests built up.

## 5. Rate limits and quotas

`express-rate-limit`, with a SQLite-backed store so limits survive a restart
**(planned: the store. In the first cut the counters are in-process, which is a real gap
on a restart loop)**.

| Endpoint                                             | Per IP       | Per event              | Per guest token               | Window |
| ---------------------------------------------------- | ------------ | ---------------------- | ----------------------------- | ------ |
| `POST /api/auth/login` †                             | 10           | —                      | —                             | 1 min  |
| `POST /api/events` (create)\*                        | —            | —                      | —                             | 1 hour |
| `GET /api/join/:code` (code lookup)                  | 20 (as join) | —                      | —                             | 1 min  |
| `POST /api/events/:slug/guests` (join)               | 10           | 60                     | —                             | 1 min  |
| `POST /api/events/:slug/photos`                      | **(defect)** | **(defect)**           | —                             | 1 min  |
| `POST /api/events/:slug/clips`                       | **(defect)** | **(defect)**           | —                             | 1 min  |
| `POST /api/events/:slug/photos/:id/reactions`        | 120          | 600                    | 60                            | 1 min  |
| the five other guest writes (below)                  | 300 per pair | (keyed together)       | —                             | 1 min  |
| `GET /api/events/:slug/photos/:id/save` § (spec 24)  | 600 per pair | (keyed together)       | 40                            | 1 min  |
| the same save, open at once §                        | —            | —                      | 2 concurrent, **64 box-wide** | —      |
| `GET /api/events/:slug/stream` (SSE)                 | 5 concurrent | 200 concurrent         | —                             | —      |
| `GET /api/gallery/:token`, `…/photos`, unlock        | 120          | —                      | —                             | 1 min  |
| `GET /api/gallery-media/…`                           | 3000         | —                      | —                             | 1 min  |
| `POST /api/gallery/:token/unlock` (failures)         | 10           | 50 per link            | —                             | 15 min |
| `GET /api/gallery-media/:linkId/album.zip` ¤         | 2 concurrent | 4 concurrent, box-wide | —                             | —      |
| `GET /api/events/:slug/album.zip`, `…/best-of.zip` ‡ | 2 concurrent | 4 concurrent, box-wide | —                             | —      |

**Doors that compare the password of a signed-in account** (`/api/auth/password`, `/api/auth/account/delete`, and the second-step doors `login/2fa`, `step-up`, `2fa/enroll`, `2fa/confirm`): the sign-in budget per address (a limiter of its own on each route), and **one** budget per account shared by all six, 10 wrong attempts per 15 minutes from every address together (`auth.tooManySecondFactorAttempts`, with `Retry-After`). Failures only; on the password change a failure is the wrong current password alone, not a new password the policy refuses (a `400`), so an invited moderator who must choose a password is not locked out by their own typos. The budget can also be spent by whoever holds a stolen session: the owner is then refused those six doors for a quarter of an hour, as step-up already allowed; accepted, because the alternative is unlimited guessing. Before, `/api/auth/password` had no limiter and a stolen session could guess the current password at bcrypt speed (review 2026-11-13, SEC-01).

**\*** Keyed by **account**, which none of this table's three columns name — the one
row here that is not about an anonymous caller. An office or a venue's own guest Wi-Fi is
one address shared by several hosts, and one host's burst of event creation must not
spend a colleague's allowance; `EVENT_CREATION_RATE_LIMIT_PER_HOUR` (default **20**; the four other per-account hourly limits are settings too, see `docs/OPERATING.md`) and
`event.creationRateLimited` are in `env.ts` and `middleware/rateLimit.ts` (P4-09 / D-14,
roadmap G3-05).

**‡** The host's two ZIP exports, keyed by **account** (after `requireCapability`) and not by address, with **one
shared allowance**: an album and a best-of count together (`hostExportLimiter` in `middleware/rateLimit.ts`, built
once in `server.ts`; SEC-04, review 13/11/2026). They read the same files as the gallery's archive, which was
already bounded, and a moderator invited by a client could start dozens at once and saturate the disk every other
event on the box shares, a live wall included. The box-wide four is its **own counter**, not the gallery's: a
shared one would let anybody holding a public link fill it and refuse every host's export. Two accounts at their two can therefore fill the box's four and every other host is
answered `503` until one ends: a trade accepted, the disk before the availability of an export. It does end: a place whose reader stops reading is taken back (**¤**). Worst case on the disk is
eight archives, each read one photograph at a time. The slot is released when the response closes, whichever way it
ended, so an export the use case refuses (`404`, `409 highlight.empty`) gives it back at once. The reel and the
photo book are single files served with `Range`, not archives, and are not counted. A `HEAD` on either export (the console's preflight) is answered by the same limiter **without taking a slot** (`preflight`): `204` or the same `429` / `503`, and no use case runs.

**¤** A download that no longer advances (`middleware/transferPace.ts`, where every figure and its reason are). The gallery's archive and the host's exports (ZIPs and the replies spreadsheet) hold their place only while their reader takes something: with bytes waiting and none leaving for **5 minutes** (`DOWNLOAD_STALL_MS`), the connection is closed, so the body arrives visibly incomplete, and the place is given back. Time the server spends preparing is not counted, and a slow reader that keeps reading is never ended. Five minutes is long because progress shows in lumps: the kernel accepts more only once a good part of its send buffer has drained. One **gallery link** also holds at most **3** of the box's 4 archives (`ARCHIVES_PER_LINK`, counted by the link whatever the address), past which it is the same `429 rate.limited`, so one shared link cannot take every place from the other events.

**§** Saving a photograph from the feed (spec 24, the section "Saving from the feed" below): a flood ceiling per client address and event, ahead of the token check (600 a minute, a venue being one address); 40 a minute per **guest**, right after it; and the saves **open at once**, counted **per guest and never per address** (two) with a ceiling for the box (64). All three are constants in `middleware/rateLimit.ts` (`SAVES_PER_ADDRESS_PER_MINUTE`, `SAVES_PER_GUEST_PER_MINUTE`, `SAVES_OPEN_PER_GUEST`, `SAVES_OPEN_TOTAL`), not settings, and **starting values that were not measured on a real box**; `docs/OPERATING.md` says how to measure them. A room shares the venue's address, so a concurrency ceiling per address would refuse most of two hundred guests at the end of the evening. The concurrency counters are the route's own, apart from the gallery's ZIP and the host's exports: guests cannot fill the places of a host's export. The refusals carry `Retry-After: 30`, and the client never retries on its own.

**¶** The guests' feed stream (`GET /api/events/:slug/feed/stream`, ADR 0026, docs/API.md §7). It is the one route a **guest** holds open for hours, so it is bounded by what is held: **2 open streams per guest** (never per address, a room shares one), **1 000 on the box** and **600 per event** (`GUEST_STREAMS_PER_GUEST`, `GUEST_STREAMS_TOTAL` in `middleware/rateLimit.ts`, `GUEST_STREAMS_PER_EVENT` in `realtime/guestFeedStream.ts`: constants, not settings, and **starting values that were not measured on a real box**: the file-descriptor limit of the container and the reverse proxy's connection limit are to be checked before they move). Their counters are their own, so the phones cannot fill the places of the projector's stream or of the console's. The route sits behind `requireGuest`, so a stranger holding the join code cannot keep sockets open. What it says is **closed**: an allow-list of six facts (`GUEST_FEED_SIGNALS`, the opposite of the public channel's default: a type nobody listed is not heard), collapsed into one `feed.changed` frame without photo, count or author. `photo.uploaded` is not listed (a guest would learn that something waits in moderation) and neither is `reaction.added` (a tap would wake every phone). The reveal gate is applied **to the signal** as well as to the wall read (ADR 0013, point 7): the state of the evening is read at every flush, never cached, and while it is held the photo facts are dropped, so that a disposable-camera evening gives no frame at all, hence nothing to count or to time. **Accepted:** a guest revoked after opening the stream keeps it until it ends (the wall it re-reads is public, so no data is lost); it is refused at its next connection. It holds one slot and receives the constant `feed.changed` frame until then, which carries nothing. **Also accepted, and open:** the box-wide 1 000 is shared by every event, so someone holding a public join code could fill it with identities of two streams each; the join budgets (`joinLimiter`, `joinCreationLimiter`) bound how fast, a per-event share of the total is the next step if it is ever seen. A phone that hangs up before the route runs takes no slot and joins no channel (`res.destroyed` is checked by the limiter and by `openGuestFeedIn`).

**(defect)** The two upload rows describe three independent limits and there are two.
`uploadLimiter` in `middleware/rateLimit.ts` mints a single bucket keyed by
`clientKey:eventSlug` at `UPLOAD_RATE_LIMIT_PER_IP_PER_MINUTE` (default **300** per minute, a flood
ceiling) and `uploadGuestLimiter` a second, keyed by the guest `requireGuest` verified, at
`UPLOAD_RATE_LIMIT_PER_MINUTE` (default **12**), mounted right after `requireGuest` and so before the
body is read (3.2, review S1; through 3.1 the 12 was per address and a whole venue shared it).
Both upload routes share both — deliberately, because a guest sending a photo and a clip is
one guest and two buckets would be twice the allowance. The per-guest stage is fairness, not
abuse control: `POST /api/join` is public, so a script can mint guests, each with a fresh budget.
What bounds one address is the first stage (300 uploads a minute per event, up from 12 through 3.1),
with the event's byte quota and the upload concurrency limiter behind it, and the join budget
(200 a minute) bounds how fast guests can be minted. The numbers above were never implemented; the
intent — a limit that a whole table of guests behind one venue access point does not trip on
somebody else's behalf — is served by the two stages rather than by three tiers.

**The five other guest writes** — a caption, taking a photo back, withdrawing a reaction,
renaming oneself and acknowledging the privacy notice — spend **one** bucket keyed by `clientKey:eventSlug`,
`GUEST_WRITE_RATE_LIMIT_PER_MINUTE` (default **300**), built once in `server.ts` and mounted ahead
of `requireGuest` (HTTP-H-01). Before it a guest token, which costs nothing because
`POST /api/join` is public, could repeat a caption edit without limit, and each edit is announced
to every screen watching the event. 300 is a backstop sized for a room and not a tuned figure: a
venue shares one address, and what it legitimately sends is bounded by the upload and join budgets.
It counts per client address **and** event together (a pair has 300, not an address).
`guestWriteRateLimit.test.ts` pins each mount and its place ahead of `requireGuest`, the shared
bucket and the key, and sweeps the route table so that a sixth guest write with no limiter fails.

- Limits return **429** with `Retry-After` and the code `rate.limited` (or the route's own, such as `reaction.rateLimited`). A named
  ring-4 test asserts the status; a limiter that silently allows everything is the
  classic dead control.
- The join-code lookup (`GET /api/join/:code`) and the join itself spend **one** budget per
  address, `JOIN_RATE_LIMIT_PER_MINUTE` (default **200**, from 20 through 3.1: a guest costs two
  requests and a hundred and fifty arrive within minutes; one address sweeping the 32^6 codes of the
  default length at that rate needs about ten years), because they answer one question (is this a real, open
  event) and a second bucket would have doubled the rate at which codes can be tried. A
  budget _per code_ as well, which a botnet spreading over addresses would meet, was planned and
  is not built.
- **A join without a cookie mints a guest, so identities have a ceiling of their own** (L2 of the 05/12
  review). Anyone holding the join code could arrive as often as they liked, each arrival being a row that
  stays and a way round every per-guest limit. Three bounds now: `MAX_GUESTS_PER_EVENT` (default **10 000**,
  10 to 1 000 000; revoked guests do not count, so a host flooded through the code recovers by revoking the flood) refuses a **new** identity with
  `409 event.guestsFull` while a device that already joined keeps joining; a per-address, per-event limiter
  on **creations only** (500 an hour, keyed on the address and the folded join code, `429 rate.limited`;
  a re-join gives its hit back) keeps one address from filling that ceiling, deliberately far above a
  wedding's arrival rate behind one venue address. It runs before the handler, so once an address and code
  have made 500 creations in an hour even a returning guest with a cookie gets `429` until the window passes
  (accepted: above any real venue's arrival rate). Rows are never deleted, but they grow only as fast as this
  limiter allows. Guests created by a Telegram group are counted in the total and never refused by the
  ceiling (they come from the bound group, not the code); and `guest.joined` is a moderation-only signal, so an
  arrival no longer makes every wall re-read its playlist. The count and the save are two steps: a burst can
  overshoot the ceiling by a handful. Pinned by `joinEvent.test.ts`, `publicRoutes.test.ts`,
  `rateLimit.test.ts` and `streamRoutes.test.ts`.
- **The quota is the disk control, not the rate limit.** `events.quota_bytes` is compared
  against `SUM(byte_size)` for the event **inside the insert transaction**, because two
  concurrent uploads can both pass a check made outside it. When it is reached the event
  stops accepting uploads and the host can raise it. Filling the disk takes down every
  other event on the box, so this is the one limit enforced transactionally.
- **Two more guards close the gap the quota leaves open (G3-06 / P4-10): a per-event
  quota says nothing about the box as a whole.** A process-wide semaphore,
  `MAX_CONCURRENT_UPLOAD_REQUESTS` (default 4), bounds how many photo upload
  requests — and voice messages, which share that bucket — may be in flight at once: past it,
  `429 upload.busy`. Video clips have a bucket of their own (`MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS`
  and `..._PER_EVENT`: the photo figures when both are unset, and with only the total set a per-event
  figure that is the photo one, held below that total), because a clip takes minutes to arrive and
  held a photograph's slot for all of it. The slots bound what **arrives** (a staged file on disk
  each), no longer the photographs decoded at once: since 3.24 a process-wide gate,
  `MAX_CONCURRENT_PHOTO_PROCESSING` (a whole number, 1 to 16, default 2), lets at most that many photographs be read and
  rendered at a time, first come first served, **per file** (a request of twenty photographs takes its turn twenty
  times, and requests interleave), and the web route and the Telegram worker share the one instance. A photograph that
  waits for its turn holds its file on disk and nothing in the heap. What bounds the heap is therefore the gate times
  one decode, plus up to `MAX_CLIP_BYTES` per clip slot (the staged file is read once at the end of the request): at the
  defaults 2 x the ~200 MB for one photograph that `compose.yaml` already carries + 4 x 80 MB, an upper bound and not a
  measurement. The default of 2 is a measurement (09/12/2026, the production box, 2 vCPU, 2 GB container, before the gate
  existed): 58 photographs a minute with 2 uploads at once and 64 with 24, while each photograph in process takes one of
  libuv's four pool threads, which file reads share, so a stored picture (and `GET /api/ready`) waited seconds from four
  at once (p95 1.7 s with 4, 8.9 s with 24); 2 leaves two threads to file reads. More than 2 needs `UV_THREADPOOL_SIZE`
  raised too and memory for that many decodes (unshrunk 48-megapixel photographs peaked at 1 215 MB with 2 at once).
  With the gate at 2 (measured 11/12/2026, same box, 4 to 24 uploads at once): 60 to 61 photographs a minute, a stored
  picture read in 100 ms at most and `GET /api/ready` answered in 47 ms at most (p95), and 1 324 MB with 8 unshrunk
  48-megapixel uploads at once. The logo, the venue photo and the book are not behind the gate.
  **The queue at the gate is bounded too, at admission, in requests.** A request whose client hangs up after its body
  keeps its place in the queue (the work goes on, its files stay on disk) while its slot is free, so the slots do not
  bound those. A new photograph upload is refused `429 upload.busy` (`Retry-After: 20`), before its body is read, while
  twice `MAX_CONCURRENT_UPLOAD_REQUESTS` requests wait (8 by default, derived, no setting; the 2x and the 20 s are
  reasoned, not measured). **The unit is a request, not a photograph:** it counts once for as long as it waits, whatever
  its number of files (up to `MAX_FILES_PER_UPLOAD`, 20 by default, within the 150 MB a request may stage), and it takes
  its place again behind the others after each file. The requests admitted and not finished are therefore at most the
  bound plus the upload slots plus the gate, 8 + 4 + 2 = 14 at the defaults; as an arithmetic bound, not a measurement,
  that is 14 requests of 20 files, and up to 14 x 150 MB = 2.1 GB staged, for which the disk-space guard at admission
  remains the brake. A guest whose phone stays connected holds a slot, so at most the slot count of them wait; the bound
  is reached when abandoned requests, the Telegram worker (never refused, it has no client to answer) or multi-file
  requests add to that. A guest then gets `429 upload.busy` with a 20 s wait, which the web app retries on its own
  (waits of 2 s doubling to at most 30 s, about two minutes of patience in all); after that the row shows the refusal
  with a retry button, and the photo stays in the row (a `429` is not stored in the outbox).
  **The slot is taken after `requireGuest`, and counted per
  event (review S2):** it used to sit before authentication and be one counter for the whole
  box, so a request with no token, a free token from `/join`, or a handful of phones on a
  saturated Wi-Fi could answer `429` to every event of every client. Now a request with no
  valid token takes no slot, and `MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT` (default one less
  than the global figure, at least 1) keeps one event from taking them all. With the defaults a
  single event can use 3 of the 4 slots, so a self-hosted box keeps most of its throughput; a
  box run for other people should lower it, and raise the global one as far as memory allows.
  What it does not do: with few slots, a few events can still fill them together (four slots
  are four slots), which is why the next guards exist. **One guest** holds at most 3 places of one bucket, and
  never all of their event's (`placesPerGuest`, `middleware/transferPace.ts`): 2 at the defaults, same `429 upload.busy`.
  **A body that stops arriving** is answered like the deadline below, without waiting for it: fewer than
  16 KiB over the last minute (`UPLOAD_MIN_BYTES_PER_WINDOW`, `UPLOAD_STALL_WINDOW_MS`; under 300 bytes a second, at which
  no photograph would arrive within the deadline). A slow phone that keeps sending is not concerned, and the web app keeps
  the photo in its outbox and sends it again. `UPLOAD_BODY_TIMEOUT_SECONDS` (default 600) ends an upload body
  that is not fully received in time with `408 upload.timedOut`, closes the connection and frees
  the slot; the reverse proxy's body read timeout must be at least as long. Every other request
  is bounded too: Node's `requestTimeout` (how long a request may take to _arrive_, headers and
  body; it never ends a response, so the SSE streams and the ZIP export are not concerned) is
  that figure plus 60 s (`src/main/serverTimeouts.ts`), so a JSON route cannot be held open by a
  body sent a byte at a time, and the upload deadline's own answer still comes first. And a `statfs`-based guard refuses a
  request below `MIN_FREE_DISK_BYTES` free on the directory holding `DATABASE_PATH` or
  on `MEDIA_ROOT` (which, without a separate `SCRATCH_ROOT` (P4-04), is also where a
  clip stages while it uploads) with `413 storage.boxFull`, before a byte is read or
  written. Neither is a `503`: an upload refused either way is a refusal of that
  request, not a state of the service, so `GET /api/ready` reports the disk margin
  without ever acting on it (`routes/healthRoutes.ts`, `src/domain/shared/diskSpaceGuard.ts`).
- Each SSE subscriber is a held socket plus a heartbeat timer. The hub caps subscribers
  per event and drops the oldest idle connection rather than refusing the projector, the
  one client that must never be disconnected. **(defect)** No drop-oldest logic exists:
  the limiter **refuses**, cleanly and before any header is written, at 12 per client,
  200 per event and 500 per process. The whole SSE row of the table above — and the login
  and join-code rows with it — describes numbers and a route that were never built. See
  §14.7.

† **Also throttled per account**, which no column of this table can say: see the next
section. The 10 per minute per client, over a one-minute window, is unchanged and is what
the code does; a quarter hour belongs to the gallery unlock alone.

### Sign-in, per account, and why there is no lockout (G3-04 / P4-07)

The per-client limit counts requests from one address and cannot see **whom** they are
aimed at: a botnet has a fresh allowance per address, and one address can try ten passwords
a minute against the same account for as long as it likes. This is the half that counts
attempts per account, and the whole design is about not turning that counter into a weapon,
because anyone who knows an owner's address can type wrong passwords into it.

| Bucket                      | Key                                                      | Counts   | What it does                                                                                                                     |
| --------------------------- | -------------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Client                      | the client's address, IPv6 collapsed to its /56          | requests | unchanged: 10 a minute, `429 rate.limited`                                                                                       |
| Account, from one network   | HMAC of the normalised address, **and** the client's /56 | failures | five free; after `n` failures the next attempt waits `2^(n-5)` s from the previous one, capped at **15 minutes**                 |
| Account, from one device    | HMAC of the normalised address, **and** the device id    | failures | the same arithmetic, in a bucket of its own, used **instead of** the network's when a valid `es_device` cookie is presented      |
| Account, from every network | HMAC of the normalised address alone                     | failures | beyond **100 in an hour**, every attempt is **held 2 seconds** before it is looked at, never refused; one `warn` line per window |

- **There is never a lockout.** The stranger's failures spend the stranger's network's
  bucket, and the owner on another network has a bucket of their own: after ten failures
  from ten prefixes the owner signs in from their usual one with no wait at all. The
  account-wide bucket can only _slow_ an attempt, by a fixed two seconds, so it can neither
  refuse the right password nor grow. Sessions that are already open are not consulted at all.
  **The shared-network case, and what is left of it (G3-04b).** A stranger on the owner's
  **own** network (the venue's guest Wi-Fi, the same carrier-grade NAT) who knows the address
  used to share the owner's bucket, so one wrong guess each time a wait ended kept the owner
  off that network indefinitely (PR #128, review finding 2). A browser that has signed in to the
  account before now carries a signed cookie and is counted in a bucket of its own (the next
  bullet), so the stranger's failures no longer reach it. **What remains:** a browser with no
  cookie yet (a new phone, a private window, a profile whose cookies were cleared) on a network
  a stranger shares with the owner is still in the network's bucket, and the stranger can keep
  it off that network with one guess every fifteen minutes. The wait is a function of the
  failures that network caused itself, never of the attempts it was refused, so it stops within
  fifteen minutes of the stranger's last guess; the owner's other networks (a phone's mobile
  data) and their known browsers are untouched **by this throttle**, and one successful sign-in
  from anywhere sets the cookie. A bucket that followed the owner across networks without such a
  cookie would be a lockout, which is why there is none. **Not touched by this either:** the
  per-client limit (ten requests a minute, any address) is shared by everyone behind one address
  and needs no knowledge of the owner's address to spend, so a stranger who keeps sending ten
  requests a minute can keep every browser on that network, trusted or not, from signing in for
  as long as they keep sending (§12).
- **The trusted-device cookie (G3-04b).** `es_device` is set by every completed sign-in and
  read by the next one. It is a key for a throttle bucket and **nothing else**: it
  authenticates nobody, skips no step of the sign-in and opens no session. A box that asks an
  operator for a second factor (§19) asks a trusted browser for it exactly as it asks any other,
  and the cookie touches none of that flow's limits.
  - _What it holds._ `v1.<payload>.<mac>`, the payload being an opaque 128-bit device id, the
    account id and the instant of the sign-in. **No e-mail address and nothing of the account's
    credentials**, in the clear or hashed: the normalised address enters the MAC and not the
    payload. The account id is the one the session already carries and is not a secret; the
    cookie is `HttpOnly`. Fresh device id at every sign-in.
  - _Bound to the account._ The MAC covers the address being tried, so a cookie issued to
    `a@x.test` verifies only for `a@x.test`; presented for `b@x.test` it is bytes that do not
    match. (If an account's address ever changes its cookies stop counting, the safe direction.)
  - _The key._ HKDF-SHA-256 of `SESSION_SECRET` under the label `eventslide/trusted-device/v1`,
    not a new variable and not the secret itself: a new required secret would refuse to boot
    every existing installation, and the label means nothing `express-session` signs can be
    replayed as a device cookie or the other way round (the choice `hmacGallerySigner.ts`
    makes, for the same reasons; both are one `StatementSigner`, `hmacStatementSigner.ts`, under two labels). Rotating `SESSION_SECRET` ends every device's trust, which
    is the safe side: they fall back to the network bucket and the next sign-in sets a new
    cookie. The MAC is compared with `timingSafeEqual` before the payload is decoded, and the
    payload is then parsed with a strict schema.
  - _Attributes._ `HttpOnly`; `SameSite=Strict`, because it is read by one same-origin `fetch`
    from the sign-in form and never by a navigation, so nothing is lost, and a request another
    site makes for the browser arrives without it and is counted in the network bucket, where
    an attempt the owner did not make belongs (`Lax` would only widen the set of requests that
    carry it); `Secure` whenever the site is https; `Path=/api/auth`; host-only; `Max-Age` 90
    days. The server judges the age from the signed stamp, not from the browser's expiry.
  - _When it is set._ By a request that has **just proved the password**, after its session
    exists (a sign-in that fails on the server leaves none): a completed sign-in, which for an
    account with a second factor is the second step that finishes it and never the password
    alone; and a password change that proved the current one, so the owner who rotates a
    password because somebody is guessing it keeps their own browser out of that somebody's
    bucket. By nothing else: not "sign out everywhere", which needs no password, because a
    stolen session must not be able to mint a device. It is renewed at every sign-in, and
    **survives a sign-out** (it says "this browser has signed in to this account", which stays
    true).
  - _What is ignored._ A cookie that is missing, malformed, forged, signed with another key,
    issued for another address, expired, dated in the future, or whose account has since
    changed its credentials or been switched off is **one outcome**: ignored, counted in the
    network bucket, and answered exactly as a request with no cookie
    (status, body, `Retry-After` and cookies; a ring-4 test compares the whole sequence). The
    account is read from storage only for a cookie whose signature is valid for the address
    being tried, which nobody can produce without a successful sign-in, so a forged cookie
    never reaches the database and the throttle is no oracle for which addresses exist.
  - _It still throttles._ The device bucket has the same arithmetic and the same fifteen-minute
    ceiling as the network's, and one device is one bucket **wherever its cookie is presented**:
    a stolen cookie replayed from twenty networks gets five free failures and then the same
    doubling wait, not twenty buckets. It is one more bucket in addition to the thief's own
    network, never an unlimited number. The per-client limit (ten a minute) is mounted ahead of
    it and applies to every request, and the account-wide hold counts a device's failures with
    the networks' and holds a trusted device two seconds like anyone else's. An attempt that was
    not a wrong guess (a server failure after the right password) is given back to the bucket it
    was reserved in, and a success clears that bucket's wait and no other's.
  - _The credentials epoch._ A cookie issued before the account's credentials last changed is
    not trusted (§2): a password change, a reset, "sign out everywhere" and switching the
    account off all end it. The browser falls back to the network bucket until its next
    sign-in, which sets a cookie stamped after the change (a password change sets one at once).
  - _Limits, stated._ One cookie holds one account, so signing in to a second account in the
    same browser profile replaces the first's, which falls back to the network bucket: a
    degradation, never a lockout. A cookie is as stealable as the browser profile it sits in,
    and whoever holds a copy shares that device's bucket: they get the one extra bucket of tries
    above, and they can keep **that browser** in the bucket's wait with one guess every fifteen
    minutes from any network, because the cookie travels with the browser and not with the
    network. The owner's other browsers and a private window are in the network bucket and are
    not affected, and the thief needs the browser profile and the address first. Asking for a
    reset link keeps its own throttle, unchanged. The tables are in memory and a restart forgets
    every wait, while a cookie outlives the restart.
- **The right password is refused while a wait runs, and accepted when it is over.** A wait
  that checked the password first would not slow a guess. After the wait the next attempt is
  an ordinary one, and a success clears the wait of the network (or the trusted device) it came
  from. Two attempts sent at the same instant when a wait ends are one attempt too many: the
  second is refused with a fresh wait (reserving at the start is what makes parallel guesses
  count), so a form must not submit twice.
- **Failures only.** An attempt is reserved when it starts and given back unless it ends
  `401`: a success, a `500` after the right password and a body the handler refuses as
  malformed (which never reaches a comparison, and has no address to count against) spend
  nothing. Reserving at the start, instead of counting at the end, is what stops twelve
  guesses started together from all seeing an empty counter. A refusal is not a failure
  either, so knocking during a wait does not lengthen it.
- **The answer does not depend on the account.** The throttle never sees the outcome of the
  lookup: an address that is an account, one that is not, a switched-off account and a
  malformed address spend the same budget and get the same `429 rate.limited` after the same
  number of tries, with the same `Retry-After`. The code is the per-client limit's. The
  throttle's body also carries `details.retryAfterSeconds` and its `Retry-After` is the wait,
  so a caller can tell which bucket spoke; that is harmless, because neither depends on
  whether the account exists. A ring-4 test compares the whole sequence.
- **The address is keyed, not stored.** The key is an HMAC under `SESSION_SECRET` of the
  address as the lookup normalises it (trimmed, lower-cased), so `Camille@Example.test` and
  `camille@example.test` are one budget and not two, and the tables are keyed by digests,
  not addresses. The stuffing alert logs the first twelve characters of the digest and never
  the address.
- **Asking for a reset link is throttled by the same mechanism, with a budget of its own**
  (a failed sign-in does not spend it, nor the other way round), counting every request,
  because the answer is the same `202` for everyone and there is no failure to count. It
  sits ahead of the cap of three mails an hour per address (§2) and does not replace it: a
  throttled request is never mailed and never counts toward the three, and a request the
  throttle admits is answered by the cap exactly as before. `password-reset/confirm` is
  keyed by a token, not an address, and keeps the per-client limit alone.
- **In memory, and bounded.** Two tables per route (sign-in and reset request each have their
  own), at most 20 000 entries each (stale entries first, then the oldest), because the number of distinct addresses a stranger may type is theirs
  to choose; a pair is forgotten an hour after its last failure. A restart forgets
  everything, like the per-client limiter. Forgetting only ever hands an attacker a few free
  tries; it can not refuse anybody.

Held by `domain/users/signInThrottle.test.ts` (the arithmetic, the bound, the independence of
the buckets, a device's bucket apart from a network's) and `routes/authRoutes.throttle.test.ts`
(ring 4: per account across networks, per client across accounts, an unknown address answered
identically, the right password after the wait, no lockout, a hundred failures held and never
refused). The trusted device is held by `domain/users/trustedDevice.test.ts` (when a device
counts), `middleware/trustedDevice.test.ts` (the cookie's format and what it is bound to) and
`routes/authRoutes.trustedDevice.test.ts` (ring 4: a stranger on the same network no longer
delays a trusted browser; the device bucket still throttles; a forged, expired, other-account or
revoked cookie is answered exactly as no cookie; the epoch ends the trust; the cookie's
attributes, contents and lifecycle) and by `routes/secondFactorRoutes.test.ts` (the cookie is
set at the end of the second step and skips nothing). The rules are in
`domain/users/signInThrottle.ts` and
`domain/users/trustedDevice.ts`, the HTTP side in `middleware/signInThrottle.ts` and
`middleware/trustedDevice.ts`, and it is mounted in `routes/authRoutes.ts` behind `loginLimiter`.

### A client's ceilings, on every write path

An event that belongs to a client (`events.client_id`, roadmap §10.2) is bound by that client's
ceilings (§10.5) on **every path that writes to it**. That is the whole claim, and a ceiling that
holds on the paths somebody remembered is not one: the cases below are the paths, and each is held at
rings 2 to 4. The ones a request or the box's own sweep can reach are held again, against the built server, in
`tests/e2e/security/ceilings.spec.ts`; the transcode worker's re-check, a scheduled opening refused and the
`413 client.storageFull` of a clip are held at rings 2 to 4 only.

**Read from the data, never from the switch.** `SITE_ADMIN` decides how much surface exists, not whether
ceilings apply: an event with a client is bound whether or not the operator console is mounted. And an
event with **no** client — every event on a box that never had one — never reads the clients table on a
write path (`clientContextOf` answers from `event.clientId`), so a self-hosted install runs the write
paths it always ran and meets none of the ceilings. The one place the table is touched for such an event
is the purge's single listing, which joins it and finds no row. `clientContextOf.test.ts` asserts the
first, and the upload, clip, transcode and lifecycle use-case tests repeat it for their own path.

| Path                                       | Ceiling                                                                                                                                       | Decided                                                                                                                                   | Refusal                                                                                                      |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `createEvent`                              | `max_events` (every status) and `max_events_per_period` (a counter that **never decreases**, so create, delete, recreate walks round nothing) | the `.immediate()` transaction that writes the event                                                                                      | `409 client.ceilingReached {ceiling, used, max}`                                                             |
| `createEvent`                              | `max_event_quota_bytes`, with the box's `MAX_EVENT_QUOTA_BYTES`: the smaller                                                                  | validation                                                                                                                                | `400 event.quotaAboveCeiling {maxBytes}`; a quota not asked for is **reduced** to the ceiling                |
| `createEvent`                              | `max_retention_days`, `clips_allowed`                                                                                                         | the settings the event is created with                                                                                                    | **reduced**: retention clamped (and "for ever" becomes the ceiling), `allowClips` off                        |
| `updateEventSettings`                      | `max_retention_days`, `clips_allowed`                                                                                                         | validation, only of what the save changes                                                                                                 | `400 client.retentionAboveCeiling {maxDays}`, `400 client.clipsNotAllowed`                                   |
| `uploadPhotos`                             | `max_total_bytes` over **all the client's events**, and the event's own quota lowered to `max_event_quota_bytes`                              | **the same `.immediate()` transaction** as the event quota (`saveManyWithinLimits`), after a cheap check that costs a decode and no write | per file, `rejected` with `client.storageFull`                                                               |
| `uploadClip`                               | `clips_allowed` — **even when the event's own setting says yes**; `max_total_bytes`                                                           | the check, then `ClipJobRepository.stage`, row-first                                                                                      | `403 event.clipsNotAllowed` (the host's own refusal, so a guest is not told which), `413 client.storageFull` |
| `transcodeNextClip`                        | the same three, on the worker's own insert                                                                                                    | `saveManyWithinLimits` with the clip's source **credited at both levels**                                                                 | a clip queued before a downgrade is given up on, permanently: `client.clipsNotAllowed`, `client.storageFull` |
| `changeEventStatus`, `applyEventSchedules` | `live_allowed`; `max_live_days`                                                                                                               | `Event.transitionTo`                                                                                                                      | `403 client.liveNotAllowed`, `403 client.liveWindowOver`; a scheduled opening is reported `refused`          |
| the schedule sweep                         | `max_live_days`                                                                                                                               | `Event.expireLiveWindow`                                                                                                                  | none: a client's live event past its window is **closed**                                                    |
| the retention purge                        | `max_retention_days`, `retention_cap_since`, `max_live_days`, `purge_after`                                                                   | `purgeDeadline` / `listDueForPurge`                                                                                                       | none: the earliest deadline wins                                                                             |

**The byte ceiling is one sum, in the write transaction.** `clientHoldingBytesSum` is the per-event sum
(photographs of every status plus the staged source of every clip still holding one) summed over the
client's events — not a second spelling of the rule — and it is read inside the transaction that inserts,
for the reason the event quota is (§5): two guests at two events of one client uploading at the same
moment both pass a check made outside it. `eventBytesSum.test.ts` holds the client sum to the per-event
sum and to a figure worked out by hand, and the shared repository contracts run the cases against the
fakes **and** SQLite. A refusal says `required` and **not** `remaining`: the remainder is what the
client's other events have left too, and a guest of one event is not told how full its neighbours are.

**The downgrade rule: nothing is deleted, and new writes are refused.** An operator lowering a ceiling
touches no stored byte. An event created under a larger quota is judged against the lowered one from the
next upload on (`Event.effectiveQuotaBytes`); a retention above a lowered ceiling is not rejected when a save
re-sends it unchanged (the settings form sends every field every time), and the purge already honours the
lower number.

**The live window.** `closed → live` is legal and reopening clears `closedAt`, so a host pressing one
button a month would keep a public wall, and the photographs behind it, for ever — the one outcome a
ceiling on retention cannot see, because the retention clock keeps restarting. `events.opened_at` is
stamped on the **first** time an event goes live, for every event, and never moves; for a client's event,
once `opened_at + max_live_days <= now` going live is refused (`client.liveWindowOver`) by the click and
by a scheduled opening, and the schedule sweep closes an event that is still live. The latest purge is
`opened_at + max_live_days + max_retention_days`, however many reopenings there were. A client's live event
that has no recorded opening — made live before the column was written — would have no window at all, so
the first sweep gives it one, **counted from that pass** and not from `created_at`, which may be months
ago and would close a wall during the party it was opened for.

**The purge is safe against `NULL`.** The query it replaces required `retentionDays IS NOT NULL` and took
a scalar `MIN` over values that can be `NULL`, which is `NULL` in SQLite: an album kept "for ever" under
a client ceiling would never have been purged. `purgeDeadline` (domain) is the earliest of up to four
candidates — the host's own retention, `max(closed_at + max_retention_days, retention_cap_since +
RETENTION_CAP_NOTICE_DAYS)`, the live-window bound, and `purge_after` — and an absent one removes itself
from the list rather than switching the others off. The SQL spells it a second time with a far-future
sentinel in place of every `NULL`, and `eventRepositoryContract` runs one table of scenarios through the
fake, SQLite and `purgeDeadline` together, to the millisecond. **Lowering a ceiling never purges an album
closed long ago the same night**: `retention_cap_since` is stamped when `max_retention_days` gets smaller
(`Client.withCeilings`), and an album **already closed at that moment** is owed
`RETENTION_CAP_NOTICE_DAYS` (default 30) from then — whatever the new number is, so a client taken from
90 days to 14 gets 30, not 14. An album closed _after_ the ceiling was lowered owes nothing: it was under
the lower ceiling from its first day, and a notice on top would keep it past the number its guests were
told. The notice does not
hold back what the host themselves asked for: their shorter retention was the promise before the ceiling
moved. The guest's privacy notice carries the retention the box applies (`privacyNoticeOf`), not the
host's "for ever".

**Not covered here, and said plainly.** The audit log exists (G2-06) but its catalogue has no `event.autoClosed` entry and
the sweep does not write one, and the e-mail to the host when a window closes an event waits for the mailer
(G2-07); the sweep already reports the closed ids as `autoClosed` and logs them, which is the seam both will use. An event already live when its client's `live_allowed` becomes 0 is not
force-closed: `max_live_days` bounds it, and quarantine is about opening.

### What a new client starts with (`NEW_CLIENT_*`, G2-18)

The ceilings above are a client's own. A **new** client gets them from two places: the operator who
provisions it, and, for every ceiling the operator leaves out, seven optional settings of the box —
`NEW_CLIENT_MAX_EVENTS`, `_MAX_EVENTS_PER_PERIOD`, `_MAX_TOTAL_BYTES`, `_MAX_EVENT_QUOTA_BYTES`,
`_MAX_RETENTION_DAYS`, `_MAX_LIVE_DAYS` and `NEW_CLIENT_CLIPS_ALLOWED`. They exist so that a box run for
other people cannot hand out an unlimited client by forgetting to type a number, and they change
nothing for anybody else: **absent is no ceiling**, so a box that sets none provisions every client as
it always did.

- **Named wins, omitted defaults.** `provisionClientOwner` keeps every ceiling the operator names, an
  explicit `null` included (which lifts the default for that one client), and takes the default for each
  one it leaves out. The other reading — defaults only when the operator names nothing at all — makes a
  console form that forgets one field a client with no storage ceiling on a box that meant to have one.
  `startingCeilings` is the rule and `newClientCeilings.test.ts` holds it; a per-period count, from the
  defaults or named by the operator (a form pre-filled from the defaults sends it back named), starts
  its period on the day of provisioning unless the operator dated it, so a renewal has a date to move.
- **They bind new clients only.** Changing a setting and restarting touches no client that exists:
  `setClientCeilings` is the way to move one, audited, and it never reads these settings. What a client
  was promised on its first day is recorded, not recomputed: `provisionClientOwner` writes
  `client.created` with the full snapshot of the ceilings it started with, **before** the invitation is
  sent (§17), because the settings are configuration and change at the next boot.
- **Refused at boot, naming the variable, exit 78**: a value outside the bounds of the `clients` table's
  own `CHECK`s (the day counts are the domain's constants, not a second copy), and a `NEW_CLIENT_*` of any
  kind with `SITE_ADMIN=off` — nothing can create a client on a box with no operator namespace, so the
  setting would be one its owner believes is in force and nothing ever reads (roadmap §10.9). The refusal
  finds the family by its prefix, so a variable added later is covered without a list to extend. A name
  under the prefix that this version does not read (`NEW_CLIENT_MAX_EVENT`) is refused too, with the
  seven it may have meant and never its value: a schema drops a key it does not declare in silence, and a
  hosted box with a misspelt ceiling would boot with none.
- **Against the box-wide ceiling.** `NEW_CLIENT_MAX_EVENT_QUOTA_BYTES` may not exceed
  `MAX_EVENT_QUOTA_BYTES` (G3-02): the box's number binds every event whatever a client's own says
  (`quotaBound`), so a larger default would promise a quota `createEvent` refuses. It may be **below**
  `DEFAULT_EVENT_QUOTA_BYTES`, which the box-wide one may not: `createEvent` lowers a new event's default
  quota to its client's ceiling, and refuses only a quota a host asked for by name.
- **The route shows them, and only to the operator.** `GET /api/site/client-defaults` (API.md §1) answers
  the seven values for the console's form, behind the namespace's gate (`requireOperator`, and the second
  factor where required), `no-store`. It reads the process's settings and no table.

Named tests: the `NEW_CLIENT_*` block of `env.test.ts`, `newClientCeilings.test.ts`,
`provisionClientOwner.test.ts` (the ceilings it starts with, and the entry it writes), the `NEW_CLIENT_*`
block of `container.test.ts` and `siteClientDefaults.test.ts`.

**A change of ceilings carries a reason, and it is mandatory** (G2-14; decided 2026-10-23). The audit entry
is `client.ceilingsChanged {before, after, reason}` and `PUT /api/site/clients/:clientId/ceilings` answers
`400` without one (API.md §1). The audit vocabulary has no free-text kind on purpose (§17), so the reason is
the **one** exception, with a kind of its own, a bound and a decision about what an operator may write there;
both are in §22. `POST /api/site/clients` provisions through `provisionClientOwner`, so a client created over
the wire always starts with the box's `NEW_CLIENT_*` defaults and a `client.created` line: `createClient`,
which is also built, applies no default and writes no line, and no route calls it.

## 6. Session security

| Property                       | Value                                                                                                                                                                                        | Why                                                                                                           |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Store                          | `src/infrastructure/db/sqliteSessionStore.ts`, a `Store` over `better-sqlite3`, table `sessions(sid TEXT PRIMARY KEY, expires_at TEXT NOT NULL, data TEXT NOT NULL)`                         | 1.0's `MemoryStore` leaked memory and logged every moderator out on restart — mid-event                       |
| Pruning                        | `DELETE FROM sessions WHERE expires_at < ?` on an interval and on boot                                                                                                                       | an unpruned session table is both a growth and a replay problem                                               |
| Regeneration                   | `req.session.regenerate()` on **successful login**, before the user id is written                                                                                                            | defeats session fixation: a pre-set `es_sid` from an attacker is discarded                                    |
| Timeouts                       | idle 12 h (`rolling: true`), **and 7 days absolute** from login — `enforceSessionAge`, ahead of `attachUser`; see §2                                                                         | a projector laptop is left unlocked at a venue, and `rolling` alone never expires an active session           |
| `resave` / `saveUninitialized` | `false` / `false`                                                                                                                                                                            | no row for an anonymous visitor; no write amplification                                                       |
| Password hashing               | bcrypt cost 12                                                                                                                                                                               | 1.0 used cost 10 and a hardcoded hash                                                                         |
| Failed login                   | generic `auth.invalidCredentials`, and a bcrypt compare against a dummy hash when the user does not exist; failures are also throttled per account, with no lockout (§5)                     | otherwise response time enumerates accounts                                                                   |
| Logout                         | `req.session.destroy()` **and** `res.clearCookie('es_sid')`                                                                                                                                  | 1.0 called `req.logout()` and left the session row behind                                                     |
| Credentials change             | the credentials epoch (`users.credentials_changed_at`) is raised by a password change, a reset, "sign out everywhere" and switching the account off; the caller's own session is regenerated | `sessions` has no `user_id`, so the account says when, and `enforceSessionAge` refuses older sessions. See §2 |

Passport is removed. Login is one use case (`authenticateUser`) plus one controller;
`passport.deserializeUser` hit the database on every request through a module-level
`db` singleton, was untestable, and bought nothing here.

## 7. CSRF

`SameSite=Lax` is a useful default and it is **not** sufficient here:

1. Lax still sends cookies on **top-level cross-site GET navigation** — safe only while
   no GET changes state, so every mutation is POST/PATCH/DELETE and there is no "click
   this link to publish".
2. **Same-site is not same-origin.** Operators commonly run other things on the same
   registrable domain; `blog.example.com` is same-site with `events.example.com`, so a
   compromised sibling subdomain can issue cross-origin requests carrying Lax cookies.
3. It is a **browser-side** control. Old browsers and embedded WebViews that ignore the
   attribute give us nothing, and guests arrive on whatever phone they own.

So: **double-submit token**, on top of Lax.

| Element  | Value                                                                                                                              |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Cookie   | `es_csrf`, 32 random bytes base64url, readable by JS, `SameSite=Lax`, `Secure` in prod                                             |
| Header   | `X-CSRF-Token`                                                                                                                     |
| Issued   | on any request that arrives without one, so a cold page load gets it; replaced when a login or a logout changes who the browser is |
| Enforced | `middleware/csrf.ts` on every request whose method is not GET/HEAD/OPTIONS, **including multipart uploads**                        |
| Compared | `crypto.timingSafeEqual` on the raw bytes; absence → 403 `request.csrfMissing`, mismatch → 403 `request.csrfMismatch`              |

A cross-site attacker can make the browser _send_ the cookie but cannot _read_ it to set
the header — the same-origin policy governs reading, not sending.

A `request.csrfMismatch` refusal carries `details.csrfToken`, the cookie value the gate compared
against, which the caller itself sent. WebKit can leave `document.cookie` behind the cookie jar (a
service-worker fetch of the shell that carried no cookie made the server mint a new token), and the
client's single retry (`web/src/lib/http.ts`) then sends that token instead of re-reading a stale
`document.cookie`. A page on another origin cannot read the body (no CORS, above): adding CORS would also make this echo readable cross-origin, so it must be reopened together with the rest. A
`request.csrfMissing` refusal carries none. The service worker fetches shell requests with
`credentials: 'same-origin'` (`web/src/lib/pwa/appShell.ts`), and static files never mint a token.

**There is no `Origin` or `Referer` check**, against `PUBLIC_URL` or anything else: an earlier
version of this table listed one as defence in depth, and the code never had it
(`middleware/csrf.ts` reads a cookie and a header and nothing more). What stands where it was
supposed to is the preflight. `X-CSRF-Token` is not a CORS-safelisted header, so a page on
another origin may not send it unless the server says it may, and this server mounts no CORS
middleware and emits no `Access-Control-Allow-*` header. **If CORS is ever added, this section
is reopened**, and an `Origin` check is one of the things to weigh then.

Consequence for the frontend: **no native `<form method="post">` submissions**. Every
mutation goes through `web/src/lib/http.ts`, which attaches the header, so no endpoint
can be reached in a way that skips it. 1.0's form posts are gone with the legacy routes.

## 8. Content Security Policy and headers

`helmet` in `src/interface/http/server.ts`, one configuration object, no per-route
loosening.

| Directive                                 | Value                | Note                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `default-src`                             | `'none'`             | **(defect)** the code ships `'self'` — deny by default was the intent; see §14.7                                                                                                                                                                                                                                                                                                                                                                                  |
| `script-src`                              | `'self'`             | no CDN, no inline, no `eval`                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `style-src`                               | `'self'`             | CSS Modules compile to files; nothing inline is needed, and **production sends exactly this** (ZAP 10055). Development adds `'unsafe-inline'` because Vite injects CSS as `<style>` elements, as it does for `script-src`. React `style={{}}` props (`--slide-duration`, a tilt, a progress width) are applied through the CSSOM, which `style-src` does not govern; only a `<style>` element and an HTML `style=""` attribute are, and no code here emits either |
| `style-src-attr`, `style-src-elem`        | not emitted          | both fall back to `style-src`, so an injected `style=""` or `<style>` is refused. The earlier plan for a narrow `style-src-attr 'unsafe-inline'` is not needed: nothing here uses an HTML style attribute                                                                                                                                                                                                                                                         |
| `img-src`                                 | `'self' blob: data:` | `blob:` is the local preview of the photo a guest just picked; `data:` for tiny inlined placeholders                                                                                                                                                                                                                                                                                                                                                              |
| `font-src`                                | `'self'`             | fonts are bundled, self-hosted                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `connect-src`, `media-src`, `form-action` | `'self'`             | `connect-src` covers the SSE endpoint                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `frame-ancestors`, `object-src`           | `'none'`             | the moderation console must not be framed                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `base-uri`                                | `'none'`             | **(defect)** the code ships `'self'`; the intent — blocking `<base>` injection that repoints relative URLs — is not met. See §14.7                                                                                                                                                                                                                                                                                                                                |
| `upgrade-insecure-requests`               | on, production only  |                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

The shared gallery (§15) adds `X-Robots-Tag: noindex, nofollow` and `Cache-Control:
no-store` to every response it gives, refusals and its `/g/*` page shell included, and
sets its own `Referrer-Policy: no-referrer` rather than relying on the global one — the
token is in the page's own URL.

Other headers: HSTS 180 days with `includeSubDomains` (production, behind TLS only),
`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `COOP: same-origin`,
`COEP: require-corp`, `CORP: same-origin`,
`Permissions-Policy: geolocation=(), microphone=(self) or (), payment=(), usb=(), magnetometer=()` (the microphone is
decided by the path of the page: see "Voice messages" in §9), and `X-Powered-By` removed.

**`Cross-Origin-Embedder-Policy: require-corp`** (OWASP ZAP rule 90004). It was `false` in
`securityHeaders.ts` with no reason written down. A page under `require-corp` may load a
cross-origin resource only if that resource opts in, and this app loads none: no CDN (above),
and every image, poster frame and clip is a same-origin `/api` URL, a `blob:` preview or a
`data:` QR code. A same-origin load is never refused, so the header costs nothing today and
makes a later cross-origin image, font or frame fail loudly instead of quietly. It is sent on
the shell, on every file of the client directory (`sw.js` is one of them: the worker's own script
carries the policy as well, so that nothing about the worker differs from the page it serves) and
on the API. `credentialless` was the looser alternative and was not needed. Checked in a real
Chromium on a production-mode build with the seeded demo event: `crossOriginIsolated` is
`true`; the wall's photographs, a `blob:` image (the guest's upload preview), a `blob:` video, a
`data:` image and the SSE stream all load, with no COEP message in the console. **Not
checked there:** the service worker (`web/sw/`), because that browser pane registered no
worker even with the header off; the offline end-to-end project in CI is its check, and a
registration that fails under this header would show as `the upload worker could not be
registered` in the console. The standing regression checks are the `chromium-offline`
project (it waits for the worker to control the page) and the end-to-end journeys, which fail
on a broken image.

**The explicit consequences**, also hard constraints in [../AGENTS.md](../AGENTS.md):

- **No CDN, and no remote `<script>` or `<link>` anywhere** — not even "just for the QR
  page". Bootstrap is removed; 1.0 pulled it from a CDN and piled 186 lines of ad-hoc
  CSS with hardcoded hex colours on top. A CDN also fails silently behind venue
  captive-portal Wi-Fi, which is where guests actually are.
- **Fonts are self-hosted** in `web/src/design-system/`. `fonts.googleapis.com` is both
  a CSP hole and a third-party log of every guest's IP.
- Vite's HMR client needs a relaxed CSP in dev, keyed on `NODE_ENV !== 'production'`
  in one place; a test asserts the production policy has no `'unsafe-inline'` in
  `script-src` or `style-src`.
- Media responses carry `nosniff` and the stored content type. Everything is
  re-encoded, so stored bytes are never HTML: the "upload HTML, serve it from our
  origin" chain has no first link.

## 9. Privacy and GDPR-shaped obligations

Guests do not sign up, do not consent to a policy, and often do not know the software
exists. That raises the bar rather than lowering it.

**What a guest is told, and when (roadmap §5.1).** Before their first upload the guest
page shows a notice answering four questions — what happens to a photo, who sees it, how
long it is kept, how to have it removed — and offers nothing that picks or sends a new
photo until it has been read. Photos already chosen before a changed notice (the queue's
retry, the offline outbox) keep going: they were chosen under the notice the guest read. Every answer is **derived from the event's own settings** on every read
(`src/domain/privacy/privacyNotice.ts`), never written as prose, so it cannot say
"checked before the screen" on an event that publishes on arrival, promise a self-delete
window the server would refuse, or state a retention period the host has since changed.
Where the configuration has no deletion date, it says so. **One line is not about the event:**
on a box whose operator set `OPERATOR_NAME` (roadmap G2-17), a fifth line, "Hébergé par <name>",
says who holds the photograph, and the operator's privacy policy is linked under the button.
It comes from the box, not from the event, and it is part of the notice's revision only when
it is there, so a box with no operator produces the revision it always did and asks nobody to
read the notice again. The only removal path it names
is asking the host, because that is the only one that exists for a guest beyond the grace
window. Self-service erasure now exists (the "Erasure of one's whole contribution" paragraph in §2); the notice's wording does not name it yet, and changing that sentence is the notice's own change.

It is an information notice with an acknowledgement, not consent as a lawful basis: a
guest who does not press "J'ai compris" is not refused anything but the upload controls,
and can still read the page. The acknowledgement is recorded on the guest's row
(below) so it is shown once per device rather than once per tab, and asked again when a
setting it states changes. The upload routes do not check it: the gate is the upload
screen, and `src/interface/http/routes/privacyNoticeRoutes.ts` says why a refusal on the
upload routes would put the offline queue's photos at risk to stop only a client that
skipped the screen on purpose.

| Data                                                                                                                                                                 | Why                                                                                                                                                                              | Retention                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Re-encoded photo bytes                                                                                                                                               | the product                                                                                                                                                                      | until photo delete, event purge, or `settings.retentionDays`                                                                                                                                                                              |
| Transcoded clip bytes and its poster frame                                                                                                                           | the product                                                                                                                                                                      | as above                                                                                                                                                                                                                                  |
| A clip still waiting for the transcoder                                                                                                                              | it is the guest upload, on its way                                                                                                                                               | minutes — deleted when the transcode succeeds or the clip itself is refused; kept until the event is purged when the box abandoned the job, and **never servable** (§4.1)                                                                 |
| `guests.display_name` (a first name, guest-typed)                                                                                                                    | attribution on the wall                                                                                                                                                          | with the event                                                                                                                                                                                                                            |
| `guests.notice_revision` + `notice_acknowledged_at`                                                                                                                  | which privacy notice this device read, and when (§5.1)                                                                                                                           | with the event; replaced when the guest reads a newer notice, so only the latest is kept                                                                                                                                                  |
| Guest device token (cookie only, `gid` in `guests`)                                                                                                                  | re-identify a device without an account                                                                                                                                          | token TTL                                                                                                                                                                                                                                 |
| `es_device` (cookie only): a device id, the account id, an instant, a signature                                                                                      | tell a browser that has signed in before from a stranger on the same network, in the sign-in throttle (§5)                                                                       | 90 days from the last sign-in, in the browser; **nothing is stored on the server**, and it holds no e-mail address                                                                                                                        |
| `photos.caption`                                                                                                                                                     | the guest's words                                                                                                                                                                | with the photo                                                                                                                                                                                                                            |
| `guestbook_voices` and the file it points at: a guest's **recording** (re-encoded AAC mono in MP4, no metadata), its measured duration and size, its state (spec 25) | a voice message in the guestbook: what the guest says to the host                                                                                                                | with the event, and with the guest on their erasure; a recording that failed is deleted after a day; **the file the phone sent is deleted as soon as the re-encoded one is stored**                                                       |
| `guestbook_entries.body` (a guest-typed message, 500 characters at most), `status`, the review, `taken_down_at`                                                      | the guestbook (spec 01): what the guest wrote for the host and the wall                                                                                                          | with the event; with the guest on their erasure, except a row the operator took down                                                                                                                                                      |
| `account_tokens`: a token **digest**, the address it was sent to, an account id, times                                                                               | the links that prove control of a mailbox: a password reset, an invitation (§2)                                                                                                  | an hour (a reset) or a week (an invitation) from issue, then deleted by the next reset or invitation request once it has been expired for a day; deleted with the account (a reset) or with the event or client it was to (an invitation) |
| `user_totp`: the authenticator secret, **encrypted**, a key version, times, the last step spent                                                                      | the operator's second factor (§19)                                                                                                                                               | with the account; removed when the factor is switched off                                                                                                                                                                                 |
| `user_recovery_codes`: SHA-256 **digests** of the recovery codes, and when each was spent                                                                            | the way back in when the phone is gone (§19)                                                                                                                                     | with the factor                                                                                                                                                                                                                           |
| `users.credentials_changed_at`                                                                                                                                       | the credentials epoch: when this account last changed its password, signed out everywhere or was switched off (§2)                                                               | with the account; it only moves forward                                                                                                                                                                                                   |
| `users.terms_version` + `terms_accepted_at`                                                                                                                          | the proof the account accepted the terms of use: which version, and when (§2, G2-20)                                                                                             | with the account; replaced by a later acceptance, never pruned on its own                                                                                                                                                                 |
| `users.email` + bcrypt hash                                                                                                                                          | host/moderator accounts                                                                                                                                                          | until account delete                                                                                                                                                                                                                      |
| Session rows                                                                                                                                                         | login                                                                                                                                                                            | ≤ 12 h                                                                                                                                                                                                                                    |
| `share_links`: token **digest**, password hash, creator, times                                                                                                       | the host's shared gallery (§15)                                                                                                                                                  | with the event; a revoked link's row is kept, and opens nothing                                                                                                                                                                           |
| `clients.name`, `clients.contact_email` (operator-typed)                                                                                                             | who an operator runs the box for (§10.2)                                                                                                                                         | until the client is deleted, which is refused while it has a member or an event; empty on a box that never created one                                                                                                                    |
| `event_stats_counters`: the event, a metric (`galleryViews`, `galleryArchiveDownloads`, `guestSaves`), a UTC day and **a number**                                    | the host statistics page: how often the shared album was opened, its ZIP launched and a photograph saved from the feed, **with no address, no agent, no link or guest id** (§15) | with the event (`ON DELETE CASCADE`: purge and retention deadline alike); a purge hold keeps them                                                                                                                                         |
| `audit_log`: an actor id, an action, ids, numbers, and **one operator-typed reason** per change of ceilings (§22)                                                    | who changed what on the box (§17)                                                                                                                                                | `AUDIT_RETENTION_DAYS`, 365 by default and never below it; the actor id becomes `NULL` with its account                                                                                                                                   |

**Deliberately not stored:** EXIF of any kind (GPS, device serial, capture time), the
original filename as a path, the uploader's IP alongside the photo row, and any
third-party analytics. There is no telemetry: nothing leaves the box. The host statistics page derives its figures from the album and keeps two aggregate integers per event and day (`event_stats_counters`, above), which cannot be turned back into who opened what. The outbound network connections the server can make are to the SMTP relay an operator configures with `SMTP_URL` (§10, "Outgoing mail") and to the Telegram Bot API when the operator sets `TELEGRAM_BOT_TOKEN` (§28); with both variables unset — the default — it makes none.

### Logging (`src/infrastructure/logging/`)

| Logged                                                   | Never logged                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------- |
| `requestId`, method, route **pattern**, status, duration | photo bytes or base64 thumbnails                              |
| `eventId`, `photoId`, actor role                         | session ids or the `es_sid` value                             |
| domain error `code`                                      | guest tokens, CSRF tokens, `Cookie` / `Authorization` headers |
| stack traces (server-side only, with `requestId`)        | passwords or hashes, even truncated                           |
| truncated client IP (`/24`, `/64`) at `info`             | full IP at the default level                                  |
| recipient domain, failure reason, SMTP reply code        | address, subject, body, links, `SMTP_URL`, reply text         |

pino uses an explicit `redact` list covering `req.headers.cookie`,
`req.headers.authorization`, `*.password`, `*.token`, `*.csrf`. A full client IP is
recorded only at `debug` and only when the operator sets `LOG_IP_FULL=true`
**(planned)**: someone chasing abuse may need it, and it should be a deliberate act.
Responses never carry a stack trace, SQL fragment, or path; the error middleware logs
those against a `requestId` and returns the code only — in production too: the response
is always the same opaque 500, so dropping the stack from the log as well, as this
middleware used to, only costs the operator the one thing that could tell them where the
bug is.

**The access log (`src/interface/http/middleware/accessLog.ts`, `pino-http`).** One line
per finished request: the route **pattern**, never the real path (`/api/events/:eventSlug`,
not `/api/events/our-wedding-2026`), the status, the duration, the request id,
`service`/`version`/`instance`, and on a refusal its `errorCode` (`event.customSlugNotAllowed`:
the stable code the client already reads in the body, never the error's details). Both the request and the response are logged through
serializers that replace `pino-http`'s own — the defaults carry the raw URL with its
query string and every header, `set-cookie` included, which is exactly how a fresh
session id would otherwise leave the process in a log line nobody meant to write.
**The log canary sweep** (`src/interface/http/testing/logCanary.ts`) is what proves this
holds for every mounted route at once rather than for the handful a test author thought
to try: it calls each one with a gallery token, a join code, a slug, a caption, an email,
a password and a cookie, placed in the path, the query, the headers and the body, and
asserts none of them appears anywhere a logger wrote. It runs in `npm run verify`.
**`passwordResetLogCanary.test.ts`** is the deep version for the one flow that handles a
credential in transit: it follows a reset from request to confirmation (and a refused
confirmation) against a real logger and a real access log and requires that the address, the
token, the link and the new password appear in none of it.
**`malformedPathLogCanary.test.ts`** is the other way a credential reaches an error log: a link
cut in the middle of a percent-escape, whose decode error carries the raw parameter.
**`loggablePathLogCanary.test.ts`** is the third: those same addresses spelled with doubled
slashes and percent-escaped letters, so that the path the request's logger carries is the one
under test.

### Data-subject flows a host can actually perform

| Request                                  | How                                                                                                                                       | Result                                                                        |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| "Delete that photo of me"                | moderation console → delete, or the guest self-deletes inside the grace window                                                            | row deleted, file unlinked, SSE invalidation removes it from every projector  |
| "Delete everything I sent"               | filter the moderation queue by guest, bulk delete, or the guest's own `DELETE /guests/me`, which also removes their guestbook messages    | all photos and messages for that `guest_id` in that event                     |
| "Give me my photos"                      | `GET /api/events/:slug/archive` (`archiver`, streamed, owner only)                                                                        | zip of the event's photos                                                     |
| "Send us the photos"                     | a shared gallery link (§15) the owner makes, with an expiry and optionally a password, and can revoke at once                             | the published album, full resolution and EXIF-free, to whoever holds the link |
| "Forget the whole event"                 | delete the event → `ON DELETE CASCADE` clears photos, guests, reactions, memberships; the media sweeper removes `<MEDIA_ROOT>/<eventId>/` | nothing left but the audit line that it happened                              |
| "Take back the copy another guest saved" | not possible: the server keeps no copy and no record of who saved what; the notice and the host's hint say so                             | nothing to do on the box; the copy lives on a phone the box does not reach    |
| Automatic expiry                         | `settings.retentionDays`, swept hourly by `src/main/retentionSweeper.ts` and on demand by `npm run purge` (§11)                           | events age out without the host remembering                                   |

A guestbook message (spec 01) is text a guest typed and is held to the photograph's rules: it follows the event's moderation, it is never logged (only the event id and, at most, a length), it is rendered as a text node and never as markup, the operator sees no message and no count of them, and an operator takedown of one message goes by its id alone. Erasing a guest removes their messages, except one the operator took down, which is kept as evidence and holds the guest row (without its name) exactly as a taken-down photograph does. The ceilings (3 per guest, 500 per event) are fixed in the code and add no `NEW_CLIENT_*` setting.

When the host allows the guests to save a photograph from the feed (spec 24, §26), the notice says so in a clause of its own (`guestSave`: the other guests may keep a copy on their phone, and a saved copy cannot be taken back), which is in the revision only while the switch is on. The revision has no memory, so switching it on or off during the evening makes each guest read the notice once more before their next photograph. An event that predates the switch reads it off and asks nobody anything. The erasure screen's list of what cannot be reached carries the same fact, on every event, because the display rendition is public already.

### Voice messages in the guestbook (spec 25)

A guest records a short message in the browser and it becomes a line of the existing guestbook: the same
moderation, the same ceilings (3 per guest, counted with the written ones), the same window and the same
erasure, plus 200 voice messages per event. This section is the argument for treating it as the personal
data it is; the routes and their errors are API.md's.

**What it is.** A recording of the voice of a person who has no account, often does not know the
software exists, and may say anything in front of anyone. It can show who is speaking, where they are
and **who is around them**: the voices behind are third parties who accepted nothing. The notice speaks of "your"
message, so the recording screen says to speak close to the phone, and the answer in depth is minimisation: a short
duration (60 s, `MAX_VOICE_SECONDS`), a list of listeners that is the host and the event's moderators, and nothing else.
**It is not biometric data as long as nothing identifies anyone by it**, and rule 14 of the spec forbids that in so many
words: no speech recognition, no voice print, no matching, no transcription, and **no byte leaves the box** (the CSP's
`connect-src 'self'` already says so for the browser). A host who cannot listen has the guest's optional caption (140
characters, plain text) as the only alternative: a local transcription is a spec of its own, never a default and never off
the box (roadmap §9.6).

**Who holds it.** The host is the controller for their event and the operator of a hosted instance is their processor, the
framing of this section above. A voice has **no recipient more** than a photograph: no third party, no transcription
service, no cloud.

**What the server never believes.** The type and the file name the client sends are never read: the container is identified
by its **signature** (a closed allow-list: Matroska/WebM, MP4, Ogg), then probed, then **always re-encoded** (never
`-c copy`): the bytes that are served are ffmpeg's output, never the input. The duration the phone declares is not
believed either: the output is bounded (`-t`, `-fs`) and its duration is measured. Metadata and side streams are dropped
(`-map_metadata -1`, `-dn -sn`), a video stream in the file is `voice.notAudio` (the route cannot be used to get past
`allowClips`), and the protocol whitelist and the imposed demuxer are the video's (§4.1).

| Threat                                               | Answer                                                                                                                                                                                                                                                                                                                                                         | Held by                                                                                    |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A file that is not audio, renamed                    | the signature, then the probe, then the re-encoding; the client's type and name are never read                                                                                                                                                                                                                                                                 | `stageGuestbookVoice.test.ts`, `guestbookVoiceRoutes.test.ts` (a lying `audio/mp4`)        |
| A video sent through the voice route                 | `voice.notAudio`; the output is `-vn` anyway                                                                                                                                                                                                                                                                                                                   | `transcodeNextVoice.test.ts`, the adapter's tests                                          |
| A flood of voices (disk, CPU, listening)             | 3 per guest, 200 per event, a bounded queue (40 per box, 20 per event), the guestbook's budget of 6 a minute **shared** with writing and taking back, the upload bucket, the concurrency semaphore, the disk guard, the byte quotas of the event and the client                                                                                                | `guestbookVoiceRoutes.test.ts`, `stageGuestbookVoice.test.ts`                              |
| A recording heard by someone who must not            | **one route**, checked again on every request: the member's role, the secret, the `ready` state, the operator's takedown and the event in the address; **one single refusal** (`404 guestbook.notFound`) for what does not exist or is out of scope; the `voice` variant is **not servable** by the photograph's media route; the author's phone has no player | `getGuestbookVoiceMedia.test.ts`, `guestbookVoiceRoutes.test.ts`                           |
| The surprise spoiled before the evening ends         | `sealed`: the route answers `403 guestbook.voiceSealed` to **everybody, the owner included**; the secret lifts by itself when the event is no longer live, or at "open now", which is **the owner's alone** (a delegated moderator must not lift it) and **one-way** (`eventSettings.voiceOpenDone`)                                                           | `openGuestbookVoice.test.ts`, `eventGuestbookVoiceSettings.test.ts`, `eventRoutes.test.ts` |
| A recording on the projector, or announced to it     | none: the wall's playlist excludes voices, and the two signals of a voice are **moderation-only** (`MODERATION_ONLY_SIGNALS`): the server takes them off the public channel, since the wall re-reads on every public signal                                                                                                                                    | `streamRoutes.test.ts`, `signalAudience.test.ts`                                           |
| A voice published with nobody listening (`auto`)     | it is in the notice ("kept at once, without being listened to first"); the author may take it back inside the grace window **whatever its status** (a voice is never on a screen, so the photograph's "until approved" has no reason to apply) and the host removes it when they like                                                                          | `guestbookVoiceEntry.test.ts`, `privacyNotice.test.ts`                                     |
| The notice saying what the configuration contradicts | the clauses are values derived from the settings, checked over HTTP in every combination of voice, moderation, secret and removal                                                                                                                                                                                                                              | `privacyNoticeRoutes.test.ts`                                                              |
| A page that must not record, recording               | the microphone is opened **by path** (below), and the request for it exists only under `web/src/features/guest-upload/`, which a test checks                                                                                                                                                                                                                   | `securityHeaders.test.ts`, `server.test.ts`, `microphoneGuard.test.ts`                     |
| An abusive recording nobody listened to              | out of the product's reach (no recognition, rule 14): the host removes it, the operator of a hosted instance can take it down **by identifier, without listening** (`SITE_ADMIN=on`, §25), and the operator's report-and-removal procedure applies                                                                                                             | §25                                                                                        |
| XSS by the caption                                   | a text node, `translate="no"`, never markup, cleaned by `Caption`; a caption is never a file name                                                                                                                                                                                                                                                              | `caption.test.ts`                                                                          |

**The recording's life after the evening** (spec 25, section 10), the part that makes "deleted" true of the bytes:

- **The album's ZIP and its verified archive carry the published recordings**, and **a sealed voice is in neither** (unzipping them would
  get around the secret); `guestbook.txt` says how many were left out and nothing else. A recording's digest is the SHA-256 of the file
  itself, so unlike a photograph's it is held against its bytes: one that is not what it says aborts the stream (`export.corrupt`).
- **A guest's removal and "Tout effacer" delete the bytes before the rows** (the output, and the source while a transcode still
  holds it; a failed voice holds none, and its digest may be a fresh attempt's). A delete that fails leaves the rows, so the button is
  pressed again. A recording the operator took down keeps its bytes (evidence) and is left out of every read, the archive and the count.
  What an erasure cannot reach is the copy the host already downloaded and the hourly backup, as for a photograph.
- **The purge removes the event's folder, recordings included** (`media.deleteEvent`): no new path, a recording lives only there. The
  operator's hold stops a removal with the generic `guestbook.deleteFailed`, so the host is not told there is a hold.
- **The deletion band warns in the last week** about recordings still secret and recordings waiting for a decision: the wedding
  model's manual moderation would otherwise lose the undecided ones in silence.

**`Permissions-Policy: microphone`, by path, with the list inverted.** A document keeps the policy of the URL it was loaded
from, whatever page it navigates to afterwards. A list of the guest pages that may record (`/join`, the upload page) would
leave the microphone blocked in two real cases, with a guest who can do nothing about it: the doors `/` and `/e/<slug>`, which
the client redirects, and **the service worker's offline fallback** (`respondFromShell`), which answers a failed navigation
with the cached `/` and the headers stored for it, which is the bad-Wi-Fi scenario a voice message exists to serve. So
`microphoneOpenOn` (`src/interface/http/middleware/securityHeaders.ts`) **names what is closed**: `/admin/**`, `/login`,
`/g/**`, `/invite/**`, `/password/**`, the wall (`/e/<slug>/display`) and `/api/**` answer `microphone=()`, and **everything
else** `microphone=(self)`. The match ignores case, empty and `.` segments and percent-encoding, as the router does, and a path
that does not decode is closed. The guard against the list being widened is not the list: `scripts/microphoneGuard.test.ts`
fails the build on any call that asks for the microphone outside `web/src/features/guest-upload/`, so a page of the console, the
wall or the gallery cannot start recording whatever the header says. The camera is still reached by `capture` and needs no
grant; `geolocation`, `payment`, `usb` and `magnetometer` are unchanged. The CSP needs nothing: `media-src 'self' blob:` already
covers the local preview and the player, and `connect-src 'self'` the upload. On a box served over plain `http://` the
microphone does not exist (a secure context is the browser's rule, not the server's): the button is simply not offered.

Deletion is real: `DELETE`, not a `deleted_at` column. A soft-delete of a photo someone
asked you to remove is not a deletion.

## 10. Secrets and configuration

`src/infrastructure/config/env.ts` is the **only** file that reads `process.env`: parsed
once with zod at startup, exported as a frozen typed object.

| Variable                                        | Required                                    | Default                                                                  | Effect                                                                                                                                                                      |
| ----------------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                                | **yes in production**                       | none                                                                     | signs `es_sid`                                                                                                                                                              |
| `GUEST_TOKEN_SECRET`                            | **yes in production**                       | none                                                                     | HMAC key for guest tokens                                                                                                                                                   |
| `NODE_ENV`                                      | no                                          | **`production`**                                                         | gates `Secure` cookies, HSTS, strict CSP, and both secrets — see below                                                                                                      |
| `PUBLIC_URL`                                    | no, but **warned** if unset in production   | `http://localhost:5173`                                                  | join links, QR codes, the links in mailed invitations and password resets — production refuses `http://` except on `localhost`; see below                                   |
| `DATABASE_PATH` / `MEDIA_ROOT`                  | no                                          | `./data/eventslide.sqlite`, `./media`                                    | see file permissions in §11                                                                                                                                                 |
| `TRUST_PROXY_HOPS`                              | no                                          | `0`                                                                      | see §11 — wrong values break rate limiting, and warned below                                                                                                                |
| `MAX_UPLOAD_BYTES`                              | no                                          | `25000000`                                                               | multer's per-photo limit                                                                                                                                                    |
| `MAX_GUESTS_PER_EVENT`                          | no                                          | `10000`                                                                  | guest identities one event may hold, revoked not counted, before `409 event.guestsFull` for a new device                                                                    |
| `MAX_FILES_PER_UPLOAD`                          | no                                          | `20`                                                                     | photos in one request                                                                                                                                                       |
| `MAX_CONCURRENT_UPLOAD_REQUESTS`                | no                                          | `4`                                                                      | upload requests buffering at once, process-wide, before `429 upload.busy`                                                                                                   |
| `MAX_CONCURRENT_UPLOAD_REQUESTS_PER_EVENT`      | no                                          | the one above minus 1, at least 1                                        | how many of those one event may hold; not above the global figure                                                                                                           |
| `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS`           | no                                          | the photo figure                                                         | the same, for clips, in a bucket of their own                                                                                                                               |
| `MAX_CONCURRENT_CLIP_UPLOAD_REQUESTS_PER_EVENT` | no                                          | the photo per-event figure, never the last slot when a clip total is set | how many of the clip slots one event may hold; not above the clip total                                                                                                     |
| `MAX_CONCURRENT_PHOTO_PROCESSING`               | no                                          | `2`                                                                      | photographs read and rendered at once, process-wide, first come first served; the slots above bound only what arrives (1 to 16)                                             |
| `UPLOAD_BODY_TIMEOUT_SECONDS`                   | no                                          | `600`                                                                    | time an upload body has to arrive in full, before `408 upload.timedOut` frees its slot                                                                                      |
| `MAX_CLIP_BYTES`                                | no                                          | `80000000`                                                               | multer's per-clip limit; **separate on purpose** — see §4.1                                                                                                                 |
| `MAX_CLIP_SECONDS`                              | no                                          | `15`                                                                     | the duration cap, applied at the probe and at the encoder                                                                                                                   |
| `MAX_QUEUED_CLIPS`                              | no                                          | `20`                                                                     | queue depth, box-wide, before `429 clip.queueFull`                                                                                                                          |
| `MAX_QUEUED_CLIPS_PER_EVENT`                    | no                                          | `20`                                                                     | the same cap, scoped to one event — see §4.1                                                                                                                                |
| `REEL_ENABLED`                                  | no                                          | `true`                                                                   | the operator's switch for the highlight reel (spec 08); the favourites and their ZIP stay                                                                                   |
| `REEL_MAX_PHOTOS`                               | no                                          | `60`                                                                     | photographs one montage may hold, 1 to 120; past it `reel.tooManyPhotos`, never a silent cut                                                                                |
| `REEL_SECONDS_PER_PHOTO`                        | no                                          | `4`                                                                      | seconds each photograph is shown, 2 to 8                                                                                                                                    |
| `REEL_MAX_OUTPUT_BYTES`                         | no                                          | `150000000`                                                              | the largest montage file; a request needs this much room in the quota                                                                                                       |
| `MAX_QUEUED_REELS`                              | no                                          | `2`                                                                      | montages waiting or rendering across the box, judged in the admission transaction                                                                                           |
| `MAX_STREAMS_PER_CLIENT`                        | no                                          | `12`                                                                     | open SSE connections one client may hold at once                                                                                                                            |
| `MAX_STREAMS_TOTAL`                             | no                                          | `500`                                                                    | open SSE connections the box serves at once, across every client                                                                                                            |
| `MAX_SUBSCRIBERS_PER_EVENT`                     | no                                          | `200`                                                                    | the event bus's own per-event subscriber cap, one level under the two above                                                                                                 |
| `CLIP_MAX_HEIGHT`                               | no                                          | `720`                                                                    | the projected height a clip is encoded at                                                                                                                                   |
| `MAX_CLIP_PIXELS`                               | no                                          | `33177600`                                                               | the video decompression bomb bound, from the header — see §4.1                                                                                                              |
| `FFMPEG_PATH` / `FFPROBE_PATH`                  | no                                          | none                                                                     | set, and wrong, is a refusal rather than a fallback — see §4.1                                                                                                              |
| `DEFAULT_EVENT_QUOTA_BYTES`                     | no                                          | `5000000000`                                                             | new events' `quota_bytes`                                                                                                                                                   |
| `MIN_FREE_DISK_BYTES`                           | no                                          | `1000000000`                                                             | free bytes `statfs` must find before an upload is admitted, else `413 storage.boxFull`                                                                                      |
| `PORT` / `LOG_LEVEL`                            | no                                          | `4300`, `info`                                                           |                                                                                                                                                                             |
| `RETENTION_SWEEP_INTERVAL_MINUTES`              | no                                          | `60`, and `off` under `NODE_ENV=test`                                    | how often expired events are deleted; see §11                                                                                                                               |
| `SCHEDULE_SWEEP_INTERVAL_MINUTES`               | no                                          | `5`, and `off` under `NODE_ENV=test`                                     | how often scheduled openings and closings are applied, and a client's expired live window closed; deletes nothing                                                           |
| `SQLITE_SHUTDOWN_CHECKPOINT`                    | no                                          | `truncate`                                                               | what `closeDatabase` runs at shutdown (`truncate`, `passive`, `none`); **unused on this instance**, which runs no Litestream                                                |
| `SITE_ADMIN`                                    | no                                          | `off`                                                                    | `on` mounts `/api/site` behind `requireOperator` (§2); `off`/`on` only                                                                                                      |
| `SOURCE_CODE_URL`                               | no                                          | upstream tag of this version                                             | the AGPL §13 source link: https only, no credentials, never hidden (API.md §2)                                                                                              |
| `SOURCE_REF`                                    | no                                          | none                                                                     | Docker build argument behind the same link: a git tag, branch or commit                                                                                                     |
| `EVENT_CREATION`                                | no                                          | `anyAccount`                                                             | `clientMembers`: members of a client and the operator only; needs `SITE_ADMIN=on`                                                                                           |
| `NEW_CLIENT_*` (seven)                          | no                                          | none: no ceiling, clips allowed                                          | the ceilings a new client starts with (§5); **refused with `SITE_ADMIN=off`**; `NEW_CLIENT_MAX_EVENT_QUOTA_BYTES` at most `MAX_EVENT_QUOTA_BYTES`                           |
| `OPERATOR_RESET_LINKS`                          | no                                          | `mailOnly`                                                               | `copyLinkWithOwnerApproval` hands an operator a reset link on a box with no relay, after another owner approves; **weakens §20**; needs `SITE_ADMIN=on`                     |
| `AUDIT_RETENTION_DAYS`                          | no                                          | `365`                                                                    | how long the audit log keeps a row, 365 to 3650 (§17)                                                                                                                       |
| `DONATION_URL` / `BUDGET_URL`                   | no                                          | empty                                                                    | optional support links: https only, no credentials, off guest screens and the wall (API.md §2)                                                                              |
| `SMTP_URL`                                      | no                                          | none: no mail is sent                                                    | the SMTP relay; **holds the password**, never logged — see "Outgoing mail" below                                                                                            |
| `MFA_ENCRYPTION_KEY`                            | **yes when `REQUIRE_OPERATOR_2FA` is true** | none: no operator can enrol                                              | the key an authenticator secret is stored under (AES-256-GCM); 32 random bytes or more as hex or base64; **a key**, never logged, never equal to a signing secret — see §19 |
| `REQUIRE_OPERATOR_2FA`                          | no                                          | `false`                                                                  | `true` makes `/api/site/*` refuse an operator's session that has not passed the second factor; needs the key and `SITE_ADMIN=on` — see §19                                  |
| `MAIL_FROM`                                     | **yes when `SMTP_URL` is set**              | none                                                                     | the sender of every message: one address, or `Name <address>`                                                                                                               |
| `OPERATOR_NAME`                                 | no                                          | empty                                                                    | who runs the box: plain text, 100 characters, no control or bidi character; also named in the guest notice (API.md §2)                                                      |
| `OPERATOR_CONTACT_EMAIL`                        | no                                          | empty                                                                    | one plain address published beside the name; refused at boot without `OPERATOR_NAME`                                                                                        |
| `LEGAL_*_URL`                                   | no                                          | empty                                                                    | `LEGAL_TERMS_URL`, `LEGAL_PRIVACY_URL`, `LEGAL_NOTICE_URL`: https or a path on this site (API.md §2)                                                                        |
| `LEGAL_TERMS_VERSION`                           | no                                          | empty                                                                    | the short name of the terms at `LEGAL_TERMS_URL` (32 characters of letters, digits, `.`, `_`, `-`); with the URL, accepting an invitation asks for the terms and records it |
| `SUPPORT_URL` / `REPORT_URL`                    | no                                          | empty                                                                    | help for a host; where to report a content. Same rule: never `javascript:`, `data:`, `http:` or `//host`                                                                    |

Boot refuses, loudly, when in production either secret is missing, is shorter than 32
characters, or matches a known placeholder (`change-me`, `change-me-in-production`,
`dev-session-secret`, `secret`), or when `PUBLIC_URL` uses plain `http` on anything but
`localhost`. 1.0's `.env.example` shipped `change-me-in-production` next to a
`sessionSecret ?? 'dev-session-secret'` fallback, so the likely production value was a
public constant. The process prints every failing key at once and exits non-zero; it
does not start degraded.

**An unset `PUBLIC_URL` is not among those refusals** — it falls back to
`http://localhost:5173`, which boots cleanly and serves nobody, because no guest's phone
can reach `localhost` on the box that is running it. Two cases are real enough to tell an
operator about and not severe enough to refuse the boot over, so `computeWarnings` in
`env.ts` logs each once, after the container exists, rather than exiting:

- **production with no configured `PUBLIC_URL`** — the QR code on the wall would encode an
  address only the server itself can reach;
- **production with a `Secure` session cookie and `TRUST_PROXY_HOPS=0`** — the same
  misconfiguration §11 already names for rate limiting, here risked against a host's own
  session.

Both were a boot refusal in an earlier draft of this file and are not one now: the
configurations they describe already run on boxes in the wild, and a self-hosted operator
who upgrades expects a changed default to warn before it ever refuses. A refusal for
either belongs in a major version, announced in the CHANGELOG, not a silent tightening of
an existing minor.

`PUBLIC_URL` is refused in every environment, too, when it contains a tab or a line break,
ends in whitespace, a control character or an invisible one, carries a user name or a
password, or carries a query string or a fragment (a `?` or a `#` anywhere, even a bare one: every
link is made by appending a path to the address, so the join link would end up inside the query or the fragment;
written as `%3F` or `%23` in a path prefix they are accepted). The refusal names the variable and
never prints the value, which may be the password, and `http://user:pw@localhost` is no
way round production's `localhost` exemption. What is accepted is handed on in its
canonical form: lower-case scheme and host, no default port, the path as the URL parser
spells it (its case is kept, a space becomes `%20`), no trailing slash. The QR code, the join link and the mails all carry that one spelling.

**Saying nothing means production, and that is the security default of the file.** It used
to mean development, and five controls hang off the answer at once: both secrets fell back
to constants published in this repository, the session cookie lost `Secure`, HSTS and
`upgrade-insecure-requests` were not sent, and `script-src` admitted `'unsafe-inline'`. So
a self-hosted operator who started the built server without setting one variable got a box
whose session cookie any reader of this repository could forge, with nothing in the log to
say so. `docker compose up` was never the case that broke — `compose.yaml` and the
`Dockerfile` both set `NODE_ENV=production` — but `npm start`, a systemd unit, and a
`docker run` that overrides the environment all were. A blank `NODE_ENV=` counts as absent,
for the same reason `RETENTION_SWEEP_INTERVAL_MINUTES=` does: a template that rendered
empty must land on the strict answer.

**Outside production there is no constant to fall back to.** A boot with no configured
secret generates 48 random bytes for each, so a box carrying a secret this repository
publishes is not discouraged, it is unreachable — the values are gone. What it costs is
stated in the boot log: an ephemeral secret dies with the process, so a development restart
signs every host out and invalidates every guest token, and the line names the two
variables that end that. Development declares itself through `scripts/dev.env`, which the
npm scripts that run against a working tree load with node's `--env-file` — and which never
overrides a variable the environment already set, so it cannot relax a real deployment.
One escape hatch survives all of this, and it is named here rather than left to imply it
is closed: `SESSION_COOKIE_SECURE=false` still removes the `Secure` flag under
`NODE_ENV=production`. It exists because getting that flag wrong behind plain HTTP makes
login silently impossible, and it is unchanged. "Absent means production" closes the
default, not the override.

`scripts/verify-image.sh` drives the whole thing end to end: it runs the built image with
`NODE_ENV=` blanked and no secrets and requires exit 78 naming both.

**Outgoing mail (roadmap §10.3, G2-07 / P3-08).** `Mailer` is a port
(`src/application/ports/mailer.ts`) with three implementations, all held to one contract
suite (`mailerContract.ts`): `NullMailer`, the in-memory fake, and the SMTP adapter on
`nodemailer`. **With `SMTP_URL` unset — the default, and the right answer for most
self-hosted boxes — the container wires `NullMailer`: nothing is sent, nothing connects out,
nothing is logged, and a caller is told `mail.notConfigured` and shows the link to copy.** The
first use case that sends mail is `requestPasswordReset` (G2-08 / P3-09), which does **not** show
a link when there is no relay — see "Account tokens and password reset" in §2 for why.

- **`SMTP_URL` is a secret** and is handled as one. It is parsed once, in `env.ts`, into a
  host, a port and a pair of credentials: the adapter is never handed the URL, so a query
  string cannot reach `nodemailer`'s option parser (`?tls.rejectUnauthorized=false` would
  switch certificate checking off), and one parsed field has one reader. A URL that is
  refused at boot is refused with a fixed sentence that never repeats it. Credentials are
  accepted in the URL, percent-encoded, and are never logged. Keep it in `.env` or a secrets
  manager, not in anything committed; `docker compose config` prints it, as it prints the two
  signing secrets. The ffmpeg children never see it: they are started with a whitelisted
  environment built from configuration values, not from `process.env` (§4.1).
- **Encryption is required wherever the connection leaves the machine.** `smtps://` is TLS
  from the first byte. `smtp://` must **upgrade** with STARTTLS (`requireTLS`) to every host
  except `localhost`, `127.0.0.0/8` and `::1` — whatever `NODE_ENV` says — so a login is
  never sent in the clear and an attacker cannot strip the advertisement to make it so.
  A relay on another machine without STARTTLS is therefore unusable, by design; a
  developer's MailHog on `localhost:1025` is the one plaintext case.
- **The relay's certificate is checked, and a self-signed one is refused.** Verification is
  `nodemailer`'s default, which is on, and the adapter passes no `tls` option, so no
  setting of this application can turn it off. Two tests hold that from both ends: the options
  the library receives are asserted as an exact list of keys, and a real TLS handshake against
  a self-signed relay is refused with no login and no message sent. The failure is
  `mail.rejected` (permanent) and the log carries a `tlsCertificate` flag — never the
  library's wording, which names the host and the chain. A relay signed by a private
  authority is reached by adding that authority to the box's trust store (Node reads
  `NODE_EXTRA_CA_CERTS`, a file path, at start-up); there is no switch to skip the check. A
  process-wide `NODE_TLS_REJECT_UNAUTHORIZED=0` would defeat it, as it defeats every TLS
  client in Node, and is not something this adapter can prevent.
- **Time is bounded.** 10 s to connect, 10 s for the greeting, 20 s of silence, and a hard
  30 s deadline on the whole send — against `nodemailer`'s own defaults of two minutes,
  thirty seconds and ten minutes. The last is the one that holds: Node's resolver retries, so
  a name server that never answers outlasts the per-phase settings (measured), and only the
  whole-send deadline ends it. An unreachable relay is `mail.transient` within seconds, or
  within thirty at worst, and `send` never throws into a use case: every failure is an
  `Err`. **`mail.transient` is not "not sent"**: a relay that answered at second thirty-one
  has answered, and the library cannot be cancelled, so a caller that retries may deliver
  twice.
- **A log carries the recipient's domain and nothing else of the message.** A success logs
  the domain; a failure logs the reason (`rejected` is permanent, `transient` may succeed on
  a retry), the domain, the library's error code, the relay's numeric reply (`550`), the
  SMTP command in flight, and a flag when the cause was a certificate the box did not accept. Never the local part, the subject, the body, a link (a reset link
  is a credential), the credentials, or the relay's reply text — which `nodemailer` appends
  to every error it throws and which, on a refused recipient, names the mailbox. Not even
  `nodemailer`'s own `logger` or `debug` is turned on: with `debug` it prints the message and
  the base64 of the login. `smtpMailer.test.ts` plants a canary in every one of those places,
  drives every way a send can end against a real socket, and asserts none of them appears in
  anything logged or returned.
- **One message, one mailbox, one line of subject.** `checkOutgoingMail` is run first by
  every implementation, the fake included. `EmailAddress` is deliberately shallow and accepts
  `a@example.org,b@example.com`; a mail library either splits that into two recipients or
  (`nodemailer`) rewrites it into one quoted mailbox that nobody chose, so a stricter
  single-mailbox check stands between a use case and the envelope. A line break in a subject
  — how a caller-supplied string becomes a `Bcc:` header — is refused rather than flattened.
  `NullMailer` sends nothing and so validates nothing: it answers `mail.notConfigured`.
- **The dependency.** `nodemailer` is MIT-0 (the `LICENSE` in the package is MIT with the
  attribution condition removed), which is permissive and compatible with this project's
  AGPL-3.0-only, and it has no dependencies of its own. It ships its own type declarations.
  Domain, application and the HTTP layer may not import it (lint, with a test per layer);
  in practice only `src/infrastructure/mail/` does.

**There is no default account in 2.0.** 1.0 recreated `admin` / `password` on every
boot, in `initDatabase`, in production, forever. Instead: there is no HTTP endpoint and
no bootstrap token. The operator sets `BOOTSTRAP_OWNER_EMAIL` and
`BOOTSTRAP_OWNER_PASSWORD` before the first boot, and `bootstrapFirstOwner`
(`src/main/container.ts`) runs the `makeBootstrapOwner` use case once, from that
configuration, gated on the `users` table being empty — never again, and never from a
request. Password rules live in `src/domain/users/`, not the controller.

## 11. Deployment posture

| Concern           | Do this                                                                                                                                                                                                                                                                                                                                 | Because                                                                                                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TLS               | terminate at nginx/Caddy/Traefik; bind the app to `127.0.0.1`, which is what `compose.yaml` publishes to by default. The app never terminates TLS itself, and production **refuses** a non-localhost `http://` `PUBLIC_URL` at boot                                                                                                     | guests are on hostile Wi-Fi; the cookie and the token are bearer credentials. The refusal is not pedantry: the session cookie is `Secure`, so over plain http a host meets a login form that never logs in — better to fail at boot and say why |
| `trust proxy`     | set `TRUST_PROXY_HOPS` to the number of proxies in front of the app (usually `1`); never a boolean `true` on a public interface                                                                                                                                                                                                         | `req.ip` feeds the rate limiter and `Secure` detection. With `trust proxy` too permissive, a client spoofs `X-Forwarded-For` and gets a fresh bucket per request — the limiter becomes decorative                                               |
| Headers           | let the app own security headers; do not duplicate CSP at the proxy                                                                                                                                                                                                                                                                     | two CSPs intersect and produce a policy nobody wrote                                                                                                                                                                                            |
| SSE               | disable proxy buffering (`proxy_buffering off`, and the app sends `X-Accel-Buffering: no`); raise read timeout above the 15 s heartbeat                                                                                                                                                                                                 | a buffering proxy makes the wall look frozen                                                                                                                                                                                                    |
| Uploads           | proxy body limit ≥ `MAX_UPLOAD_BYTES` + overhead                                                                                                                                                                                                                                                                                        | otherwise the proxy rejects before the app can return a useful error                                                                                                                                                                            |
| Request timeout   | proxy body-read timeout (Caddy `read_body`, nginx `client_body_timeout`) ≥ `UPLOAD_BODY_TIMEOUT_SECONDS`; the app itself bounds the arrival of any request at that figure + 60 s (`src/main/serverTimeouts.ts`)                                                                                                                         | a proxy that cuts a slow upload sooner answers for the app, with no `upload.timedOut`; one with no limit leaves the app's bound as the only one. A response is never bounded: the SSE streams and the ZIP export stay open                      |
| Video             | leave `ffmpeg` installed (the image does) and raise the proxy read timeout above a clip upload, not above a transcode: a clip is encoded **after** the response, so no request waits on the encoder                                                                                                                                     | a missing encoder is reported by `/api/ready` as a detail and refuses clips by name; it never takes the wall out of service                                                                                                                     |
| File permissions  | run as a dedicated non-root user; DB `0600`, `MEDIA_ROOT` `0700`; both outside the web root                                                                                                                                                                                                                                             | the SQLite file contains session data and every hash                                                                                                                                                                                            |
| Process hardening | systemd: `NoNewPrivileges=yes`, `PrivateTmp=yes`, `ProtectSystem=strict`, `ReadWritePaths=` the data dir                                                                                                                                                                                                                                | limits what a `sharp` or Node CVE can reach                                                                                                                                                                                                     |
| Backups           | `docker compose exec eventslide node dist/ops/scripts/backup.js` (`npm run backup` from a checkout), copy the archive off the machine, and rehearse a restore with `--dry-run`. Below.                                                                                                                                                  | copying a live WAL database yields a corrupt backup, and an untested restore is not a backup. A wedding album has no second take                                                                                                                |
| Shutdown          | leave `stop_grace_period: 20s` alone, or keep it above the 15 s backstop in `src/main/shutdown.ts`                                                                                                                                                                                                                                      | Docker's own default is 10 s, which `SIGKILL`s the process five seconds _before_ its own backstop runs — the WAL never checkpointed and whatever was mid-upload lost                                                                            |
| The image itself  | `bash scripts/verify-image.sh` builds it and checks every claim on this page that is a property of the container. CI runs the same script on every push                                                                                                                                                                                 | an image that quietly lost `ffmpeg`, shipped its devDependencies or went back to running as root is green on all six test rings — none of them runs Docker                                                                                      |
| Updates           | pin the version, read the release notes, `npm audit` before a deploy                                                                                                                                                                                                                                                                    | see §12: self-hosted means you own patching                                                                                                                                                                                                     |
| `.env`            | one file, next to `compose.yaml`, with every variable you mean to set — `compose.yaml` loads it whole through `env_file` (`required: false`, so a box that supplies the three required variables another way — a real exported shell environment, a systemd `EnvironmentFile=`, a secrets manager — still boots with no `.env` on disk) | before this, only the handful of variables named under `environment:` reached the container at all; a setting `.env.example` documented but `environment:` did not list was silently ignored, which is the gap this closes                      |

**Graceful shutdown, in order (`src/main/shutdown.ts`, P4-06).** `SIGTERM`/`SIGINT` first
flips `GET /api/ready` to `503` unconditionally — database and media root healthy or not
— so an orchestrator stops sending new traffic before anything else changes; then every
open SSE connection is told `retry: 2000` and ended
(`src/interface/http/routes/streamRoutes.ts`'s `StreamHub.drain`), because an SSE response
is by design never finished on its own and `server.close()`'s callback would otherwise
never fire; only then does the process stop accepting new connections and let in-flight
requests finish, with the 15 s backstop in the Shutdown row above as the fallback.
Without the drain step, a single projector left open turns every deploy into a full 15 s
wait instead of an ordinary fast exit.

**The `0600` on the database is the one row the image does not keep for you.** The
container creates `/data` and `/data/media` as `0700` owned by the unprivileged user, and
`scripts/verify-image.sh` checks it — but the mode of the SQLite file itself is whatever
the process umask makes it, which is `0644` on the stock Node image. Inside a container
with one user that is nobody's read, and on a named volume nothing else is mounted; it
matters when the volume is a **bind mount on a shared host**, where another account can
then read every session row and every password hash. Set the mode on the host directory,
or run the container with a umask, if that is your deployment. This is stated rather than
quietly fixed because forcing `0077` on the process would also make the album unreadable
to anything that reads the volume as another uid — a host-side job copying a bind mount,
say. The backup command is no longer one of those: it used to have to run from a source
checkout on the host, and in the image it now runs as the server's own user.

**If the join code leaks** (screenshotted, posted, printed on the wrong sign):
`POST /api/events/:slug/join-code`, then reprint the QR — the old code stops
resolving immediately, and the join link is a server-resolved path (`/join/:code`), so
there is no stale query parameter to mislead anyone the way 1.0's `?partyname=` /
`?party` mismatch did. Know the limit: **rotation stops new joins, it does not revoke
already-issued guest tokens.** To cut off guests who already joined, revoke them or
close the event, which stops uploads outright. Anything already uploaded is sitting in
the moderation queue; nothing published itself.

### Revoking a guest

Revocation is the targeted control, and it holds on its own against the phone in the
room. Two gates, and the second is what makes the first worth pressing:

| Gate                                           | Where                                                              | Answer                                                           |
| ---------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| The token the guest is holding stops granting  | `requireGuest`, which asks `authenticateGuest`: one implementation | `403 guest.revoked` on upload, delete, caption, reaction         |
| The device cannot re-join for a fresh identity | `joinEvent` (`src/application/usecases/guests/joinEvent.ts`)       | `404 event.notFound`, no guest row, no cookie, no `guest.joined` |

`joinEvent` reads the device token the phone presents, and a token naming a **revoked
guest of this event** refuses the join instead of falling through to a new row. Without
that second gate the first was decorative: the QR code is printed on every table, so a
revoked guest re-scanned it, was handed a fresh unrevoked identity, and was uploading
again inside a few seconds — exactly what `revokeGuest.ts`'s docstring ("a revocation
that did not actually stop the next upload would be the worst possible outcome for a
host standing in front of a projector") exists to prevent.

**The refusal explains nothing, deliberately.** It is the same `404 event.notFound` an
unknown code gets, byte for byte, and the guest reads the same French line a rotated code
produces. Refusing and explaining are separable, and the person reading this answer is a
guest who has just been ejected, standing in a room full of people: a distinct
`guest.revoked` here would buy a host marginally easier debugging — the moderation
console already shows the revoked row, and the revoked guest's own upload attempts
already answer `guest.revoked` — at the price of confirming, on a screen someone may be
reading over their shoulder, that they were specifically cut off. The check runs before
the display name is parsed, so the refusal does not vary with what was typed alongside
it. Revocation is scoped to the event that issued the token, like every other guest rule
here: being removed from the gala is not a ban from the wedding.

**The residual limit, stated plainly: this stops the re-scan, not the determined
evader.** Revocation is tied to the device token in the cookie, so a guest who clears
cookies, opens a private window, or borrows another phone arrives as a new device and
therefore a new guest with the code still printed on the table. That is inherent to
anonymous, account-free identity and is the accepted risk in §12 ("Guest identity is a
device cookie, not a person"). The host's mental model should be **"revoking stops them
until they work at it"**. Against somebody willing to work at it, pair revocation with a
join-code rotation — revoke, then `POST /api/events/:slug/join-code` and reprint — or
close the event. Rotation denies a new identity to everybody, including the guests who
have not joined yet, which is why revocation and not rotation is the first thing to reach
for.

Covered at ring 2 (`joinEvent.test.ts`, "a phone the host revoked": the refusal, its
indistinguishability from an unknown code, no new row, no announcement, and the ordinary
and cross-event paths still working) and at ring 4 (`publicRoutes.test.ts`: the same 404
with no `Set-Cookie` and no second guest row).

### Automatic retention

An event's `settings.retentionDays` is a promise made to people who never signed up for
anything: the consent notice, the host's own answer to "what happens to these photos",
and the GDPR storage-limitation obligation in §9 all rest on it. Until it had a trigger
it was a lie — `purgeExpiredEvents` was written and tested and nothing called it, so a
host who set "delete after 30 days" was shown a confirmation and their guests' photos
stayed on the disk indefinitely.

Two triggers now, for two kinds of operator:

| Trigger                                                                                                                   | Owns the schedule       | Use it when                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| In-process sweep, hourly by default                                                                                       | the application         | the ordinary single-box install — `docker compose up` honours retention with nothing else configured                 |
| The purge command, `--dry-run` to preview: `node dist/ops/scripts/purge.js` in the image, `npm run purge` from a checkout | cron or a systemd timer | you want the schedule outside the app — then set `RETENTION_SWEEP_INTERVAL_MINUTES=off` — or you need the answer now |

Both run the same use case, so the two can never disagree about what is due. **They also run the same follow-up**: the command calls `makeRetentionFollowUp` (`src/main/retentionSweeper.ts`), the function the timer calls, so it finalises the offboarded clients and prunes the audit log (§17) too. With `RETENTION_SWEEP_INTERVAL_MINUTES=off` and a cron running this command, the audit log is still pruned. A `--dry-run` runs neither step, and a step that fails makes the command exit non-zero so cron hears about it.

**Both also run the media reconciliation sweep** (§4.1), and the second one has to: the
switch that moves the schedule to cron is the same switch the container reads to decide
whether to build the collector at all. Without it in the script, the deployment documented
on the row above would be the one deployment where an orphaned clip source is never
collected — the upload path deliberately leaks rather than risking a destructive delete,
and there would be nothing behind it. It runs on every invocation that is not a dry run,
including one that purged nothing: the leaks it collects have nothing to do with
retention.

**Disabling it takes the word `off`.** `RETENTION_SWEEP_INTERVAL_MINUTES=0` and an empty
value are refused at boot, deliberately: every other numeric setting here is coerced with
`Number()`, which reads an empty string as `0`, so a dangling variable in a compose file
or a template that rendered blank would silently switch off a deletion the host promised
— and the only symptom would be that nothing happens. A boot log always says which
arrangement is in force (`retention sweep scheduled`, or `automatic retention sweep is
off`).

**A client's ceilings are part of "what is due".** An event that belongs to a client is purged at the
earliest of its host's retention and the client's `max_retention_days` (with the notice a lowered ceiling
is owed, `RETENTION_CAP_NOTICE_DAYS`) — so an album kept "for ever" under a ceiling is not kept for ever —
and no later than `opened_at + max_live_days + max_retention_days`, however many times it was reopened.
`npm run purge:dry-run` lists exactly what the sweep would take, ceilings included. The argument, and
the `NULL` trap it closes, is in §5.

What the sweep guarantees, and what it does not:

- **It never runs twice at once.** The deletions are recursive directory removals; two
  sweeps over one event would leave a half-deleted media root and two contradictory
  reports. A tick arriving while the previous sweep is still working is skipped and
  logged — an operator seeing that line should lengthen the interval.
- **It is abandoned at SIGTERM, not awaited**, so shutdown stays inside `docker stop`'s
  ten seconds. This is safe because the sweep is resumable: it deletes media then the
  row, one event at a time, so an interrupted event still has its row and is returned
  again by the next run, and `MediaStore.deleteEvent` is idempotent. The timer is
  `unref`'d for the same reason — an un-`unref`'d hourly interval would keep the process
  alive long past the shutdown backstop.
- **It reports what it did.** Purged ids at `info` — after that line there is nothing
  left to look them up in — and failed ids at `error`, which is the only signal an
  operator gets that a disk is full, read-only or wedged. Nothing is lost when a purge
  fails; the next sweep retries it.
- **It is off by default under `NODE_ENV=test`**, because the end-to-end suite boots this
  same binary and a background deletion mid-journey would be both a flaky test and a
  misleading one.
- **It deletes; it does not wait for an export.** Retention and the backup/restore path in this
  section are two halves of one control. Purging on a schedule without a tested restore
  is how a wedding album disappears for good — take the archive first. The sweep never looks at
  whether the host has prepared or downloaded one: the date promised to the guests does not move,
  and what is made impossible is a _silent_ loss (the date on the host's page, the warning
  e-mails, the verified archive below), not a loss. Its log line says `archive=…` for each album it took
  (`served`, `sealed`, `incomplete`, `stale`, `none`), and a purge with no archive sent in full is a `warn`.

Running the purge while the server is up is safe, which is why in the image it is a
`docker compose exec` into the running container rather than a one-off beside a stopped
one: the deletions are per-event and idempotent, so the worst a race with the in-process
sweep produces is an event reported as failed by one of them because the other had
already removed it.

### The verified archive: a copy of the album that never outlives it (spec 22)

A host can ask the box to prepare **one ZIP of the album** (`POST /api/events/:slug/export`), written to
`<MEDIA_ROOT>/.exports/<eventId>.zip` by a worker, checked, and downloaded from the application
(`GET /api/events/:slug/export.zip`). It is the one place this product keeps a second copy of the guests'
photographs for a person other than the guest, and its whole design is that it **cannot be the reason an album
lasts longer or a guest's erasure fails**.

- **It is bounded by the album, and by nothing of its own.** An archive expires at the first of three dates: `EXPORT_TTL_DAYS`
  after it was sealed, 48 hours after it was sent in full, and the album's purge date (`exportExpiresAt`). The purge deletes
  the file next to the row **whatever state the archive is in** (`purgeExpiredEvents` and `purgeEvent` never ask), the foreign
  keys of `event_exports` and `event_export_requests` cascade with the event, and a sweep collects any file no sealed or
  running row owns and any temporary file older than 15 minutes. Because it dies no later than the album, **the privacy
  notice does not change** (`revisionOf` is pinned by a golden test): "N days after the event closes" stays true for every
  guest, which is the legal reason an archive kept after the deadline, or in a folder with a life of its own, is refused.
- **It is not in the backups, the quota or the event list.** `.exports` is a dot-folder at the root of `MEDIA_ROOT`, like `.books`:
  `backupArchive` skips it, `fsMediaStore.listEvents` does not report it, no event's quota counts it
  (`backupArchive.test.ts`, `fsMediaStore.test.ts`). A managed deployment must check that its off-box backup does not copy the
  volume's hidden folders, or a purged archive survives in the repository.
- **A guest who erased themselves does not survive in it.** Every path that takes content out of the evening retires the archive
  **before the bytes go**, by a call that is awaited (`invalidateExport`): deleting a photograph, rejecting one or a batch,
  a guest's "delete everything I sent" (photographs, clips and the messages `guestbook.txt` holds), the operator taking down a
  photograph, a message or the whole event, rejecting a message, and reopening the event (the album then keeps growing and the
  deadline it was bounded by is cleared). The row goes `stale`, **the file is deleted at once** (not at the next sweep), and
  the call never throws: a failure leaves an archive needlessly stale, never one that still holds what was removed, because
  `downloadAlbumExport` answers only for a `sealed` row. `src/main/exportInvalidation.guard.test.ts` fails the build when a new
  removing path forgets the call, or when an exemption no longer applies. An archive being written while a removal lands is
  voided too: the verdict is read again, atomically, after the file exists, and `stale` wins.
- **Under the operator's purge hold** an erasure is refused (`photo.deleteFailed`) and nothing changes, so the archive stays; the hold
  hides nothing, so the archive can still be prepared and downloaded, and the host's page never mentions it.
- **What "verified" means** is four checks of the server's and no more: each file against its digest while it is written (a
  clip's two files can be held to their names, a photograph's `original` cannot, see CLAUDE.md trap 12), the rows of the album
  against the files written and skipped (a photograph that arrived or left makes it `stale`), the finished file **read again from the
  disk** (SHA-256 equal to the one computed while writing, size, and an end-of-central-directory record, read by hand with no new
  dependency, announcing the files and the manifest), and the room on the disk before writing and every 200 entries
  (an unreadable disk is a refusal). A missed check is no archive. It does not say the host's disk received anything: the page says
  "sent", never "received", and the host is told to check the file against `MANIFEST.sha256`.
- **The disk is the risk.** An archive of a 6 GB album doubles its footprint while it is written, on the disk the guests of another
  event upload to. The request refuses early (`409 export.noRoom`, `413 export.tooLarge`) on a conservative estimate against the free
  space, `EXPORT_MAX_BYTES` and `EXPORT_MAX_TOTAL_BYTES`; one archive is written at a time, behind the video transcodes; the write
  stops and removes its temporary file past the ceiling. The download passes through the same concurrency bound as `album.zip`
  (`hostExportLimiter`: two per account, four on the box), is `Cache-Control: no-store` with the digest as a strong `ETag`, and
  an account may ask for twenty archives an hour and an event for three a day.
- **Who may.** Any moderator of the event, by `exportAllowed` (the one rule the streamed ZIP uses too): an event the operator took
  down is `404`, a suspended client without an offboarding `403 client.suspended`, a client being offboarded may export. The operator
  learns nothing from it: `siteRoutes.contentFree.test.ts` is unchanged.
- **What no archive can reach**, and the copy a guest-facing sentence must keep saying: the ZIP the host already downloaded (that is
  the point of it), a screenshot, and the operator's backups. An export streamed straight to the browser keeps nothing; **a prepared
  archive is deleted with the photograph**.

Named tests: `albumExport.test.ts`, `exportExpiry.test.ts`, `zipEndRecord.test.ts` (ring 1), `buildNextAlbumExport.test.ts`,
`exportInvalidation.test.ts`, `requestAlbumExport.test.ts` (ring 2), `exportArchive.test.ts` (a real ZIP, a truncated one refused),
`export.container.test.ts` (a host exports, a guest erases, the archive and its file are gone), `exportRoutes.test.ts` (ring 4).

### Backup and restore

This section used to tell an operator to run `VACUUM INTO` by hand and rsync
`MEDIA_ROOT`. The reasoning was right and the instructions were the wrong shape: two
manual steps whose agreement with each other nobody checks, and no way to find out
whether the result is intact short of restoring it somewhere.

```bash
# In the image, from the directory holding compose.yaml
docker compose exec eventslide node dist/ops/scripts/backup.js  # -> /data/backups/...
docker compose exec eventslide node dist/ops/scripts/backup.js --verify <archive>
docker compose stop eventslide
docker compose run --rm eventslide node dist/ops/scripts/restore.js <archive> --dry-run
docker compose run --rm eventslide node dist/ops/scripts/restore.js <archive> --force
docker compose start eventslide

# From a source checkout
npm run backup                          # -> ./backups/eventslide-<timestamp>/
npm run backup -- --to /mnt/usb/mariage
npm run backup:verify -- <archive>      # re-check one later; --quick for sizes only
npm run restore -- <archive> --dry-run  # verify and print the plan, write nothing
npm run restore -- <archive> --force    # required to overwrite anything
```

The README's Backups section has the whole Docker sequence, including the copy off the
volume and the read-only mount an archive comes back through.

The server may keep running during a backup. That is the case that matters — a host
takes the backup mid-event, not after — and it is the case a file copy gets wrong:
`VACUUM INTO` writes a consistent snapshot of an **open** database, while
`cp data/eventslide.sqlite` yields a file missing everything still in `-wal`. The
end-to-end proof of the round trip backs up a live server, destroys both halves and boots
a second server on what came back.

**The archive is a directory**, not a zip: the snapshot has to land on a path anyway
(`VACUUM INTO` cannot write to a stream), photos are already compressed so a zip buys
nothing, and a directory can be rsynced, resumed and inspected at 2am.

```
<archive>/manifest.json          counts, SHA-256 checksums, the migration ledger
<archive>/database.sqlite        the snapshot
<archive>/media/<eventId>/<variant>/<ab>/<contentHash>.<ext>
```

**The database is captured first, and the skew that leaves is the recoverable one.** The
two halves cannot be captured at the same instant. Database first means a photo uploaded
during the backup has bytes in the archive and no row — dead weight, harmless. Media
first would mean a row with no bytes, which restores as a broken album and which nothing
notices until a guest looks for their photo. The other direction is covered rather than
ignored: every photo row in the snapshot is checked against the media actually copied,
and any gap is listed by photo id in the manifest and printed by the command. A photo
deleted while the backup ran looks exactly like that and is harmless; any other cause is
a gap that already existed on disk.

**What "verifiable" covers.** `backup` re-reads every byte it just wrote before it
reports success, and `restore` verifies the whole archive before it touches anything.
Together that catches a missing or unreadable manifest, a database that is absent, the
wrong length or no longer the one that was backed up, a database that fails
`PRAGMA integrity_check`, any media file that is missing, truncated or altered, an entry
list that has been truncated (the manifest carries a digest of its own entry list), and
an archive whose migration ledger this build would refuse at boot — the case where a
restore otherwise succeeds and the server then will not start.

**What it does not cover, stated plainly**, because a backup check that oversells itself
is worse than none:

- **Tampering with the contents.** The checksums are unkeyed, so anyone who can edit the
  archive can recompute them — the digest over the entry list included. This detects
  damage, not an adversary. The one thing it does refuse is where a manifest _points_:
  an entry path and the database filename are constrained when the manifest is parsed
  (no `..`, no absolute or drive-relative path, no backslash, no control character), so
  an archive cannot name a location outside itself and make the restore write there.
  That is a containment rule, not authentication — see the accepted risk in §12.
- **A faithful copy of already-wrong data.** `integrity_check` proves the B-trees are
  sound, not that the album is the one you remember.
- **Rot after the check.** A verified archive is a statement about one moment; re-verify
  before relying on it, which is why `restore` re-verifies rather than trusting the
  result printed when the archive was written.
- **Everything outside these two paths.** `.env` is not in the archive. Restoring into an
  instance with a different `GUEST_TOKEN_SECRET` invalidates every outstanding guest
  token, and a different `SESSION_SECRET` signs every host out. Back the secrets up
  separately, and somewhere else.

**Restore is built to be hard to use by accident.** It refuses outright if the target
still holds a database or any media, and `--force` prints what it is about to destroy —
paths, file counts, sizes — in the output rather than burying it in `--help`. The
database goes in via a temporary sibling and a rename, so an interrupted restore leaves
the previous one where it was. It warns when a `-wal` or `-shm` is present, which
usually means a server is still running: stop it first, because replacing the file
underneath a live process leaves the wall serving neither database.

**The media half has one window, and it is named rather than hidden.** The media root is
replaced in place — copying several gigabytes twice to buy atomicity is not a price a
self-hosted box can pay — so between the first file and the last, the target holds
neither the old media nor all of the new. Verification runs in full before anything is
destroyed, so that window is only ever entered on an archive already proven complete. If
a copy is cut short anyway — the USB stick goes, the disk fills — the error names the
archive, says the target is now incomplete, and says the thing that is actually
actionable at 2am: **once the cause is fixed, re-running the same restore with `--force`
finishes the job.** The copy is idempotent, so nothing is lost while the archive is still
readable. The caveat is not pedantry: that holds for a transient failure — a disconnected
drive, a momentarily full disk — and not for a deterministic one, such as a target
filesystem that cannot hold a name or a permission the operator does not have. A failure
that repeats is a property of the target, not of the archive.

**Treat the archive as you treat the database.** It contains every password hash, every
session row and every photograph — `chmod 0600` on the files, `0700` on the directory,
and off this machine, since a backup on the same disk survives everything except the
thing most likely to happen to it.

**In the image.** Four questions the Docker install has to answer, and where each answer
lives — in the code where it can be, in the procedure where it cannot:

- **Where an archive lands.** `BACKUP_DIR` is `/data/backups`, on the data volume,
  because the only other writable place in the container is a tmpfs that is gone at the
  next restart. That is the same disk as the album, so the command compares the two
  filesystems and says so when they match, and it refuses to start an archive the
  filesystem has no room for — a backup that filled the volume part-way would stop the
  wall taking photos. `docker compose cp` takes the archive to the host, and it is
  worth something once a copy is on another machine. Each archive is as large as the
  album and sits on the volume uploads fill, so it is deleted there once the copy has
  verified. A drive mounted into a one-off container, given as `--to` and writable by
  uid 1000, keeps it off the volume entirely.
- **Where an archive may not land.** Inside the media root, around it, or around the
  database file. `restore` empties the media root and rewrites the database, so an
  archive in either place deletes itself after the database is already replaced; `backup`
  would walk its own half-written output. `assertArchiveApart`
  (`src/infrastructure/db/backup/containment.ts`) refuses both before anything is
  touched, on real paths (symlinks, junctions, `..`, case-folding filesystems), and
  not subject to `--force`. The image's default layout is unaffected.
- **Restore never races the server — by procedure, not by lock.** It is run with
  `docker compose run --rm` after `docker compose stop`, never with `exec` into the
  running container. The `-wal`/`-shm` warning above is a hint, not a lock — SQLite
  offers no way to ask whether another process holds a database open without changing
  it — so the stop is what makes a restore safe. The documentation says so, and so does
  the compiled `backup` in the line where it hands the restore command over, because
  that is the moment an operator who has just typed `exec` would paste it behind the
  same prefix.
- **What a restore writes, the server can read.** It runs as the image's own user, uid
  1000, so the database and the media belong to the server. It empties the media root
  rather than removing and recreating it, so the `0700` the Dockerfile gives
  `/data/media` survives, and so does a media root that is a mount point, which cannot
  be removed at all. The archive has to be readable by that same uid: a copy made with
  `docker compose cp` is, and one locked down to `0600` under another owner needs a
  `chown` first.
- **There is no migration step.** The server applies pending migrations at boot, before
  it opens the port, and a restore brings the database it wrote up to the running build
  itself, so the image carries no `db:migrate` and needs none.

These used to be `tsx` scripts and nothing else, which the pruned image does not carry:
`scripts/` is not copied into it and `tsx` is a devDependency. This paragraph said so,
and suggested a source checkout pointed at the volume, while the README handed
`npm run backup` to an operator whose documented install could not run it.
`tsconfig.ops.json` now compiles backup, restore and purge into `dist/ops/`, and
`scripts/verify-image.sh` runs each of them in the built image on every push: a backup
beside the live server, its verification, a purge, the copy off the volume, a restore
refused without `--force` and completed with it, and a server booted on the result. The
commands themselves still need no secrets and no running server — only where the
database and the media are, from the environment or from `--database` and `--media`.
`docker compose` is another matter: it refuses every subcommand, `stop` and `run`
included, while a variable `compose.yaml` marks required is unset, so on a replacement
box the `.env` has to come back before the archive can.

## 12. Accepted risks

Stated plainly: a threat model that claims to cover everything covers nothing.

| Risk                                                                     | Why it is accepted                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Partial mitigation                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A guest with the join code can upload anything                           | that is the product; the alternative is per-guest accounts, which kills the zero-friction requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | moderation before projection, per-guest rate limit, host can revoke a guest — and a revoked device is refused at the join endpoint too, so the code alone no longer undoes it (§11)                                                                     |
| A leaked display URL exposes published photos **and the join code**      | the wall doubles as the invitation — the empty state exists to tell the room how to join, and someone arriving at 23:00 has only the screen to read. Withholding the code there would break the product to protect what the QR code on every table already gives away                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | only `published` photos are ever served; the host can rotate the join code, which invalidates it immediately; display access can require the join code for private events **(planned)**                                                                 |
| Guest identity is a device cookie, not a person                          | anonymity is a feature; a cleared cookie means a new guest, and a shared phone means a shared identity. This is also the ceiling on revocation (§11): it refuses the revoked **device**, so clearing cookies or borrowing a phone is a new guest with the same code                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | grace-window deletion is deliberately short, so a mis-attributed identity has a narrow blast radius; revocation stops the re-scan, and a join-code rotation is what stops the evader                                                                    |
| A crafted link can turn the offline layer off for one browser            | `?offline=off` on any URL is the kill switch (a way out when the worker or the queue misbehaves), and a join link is forwarded in group chats, so a modified copy switches the layer off in a guest's browser until `?offline=on`. What it no longer does is destroy anything (SEC-06): the worker and the caches go, no new photo is queued, but the outbox database is deleted only when it holds no photo, and the event's upload screen sends what it holds from the page. Photos held for another event wait until that event's upload screen is opened or the layer is switched back on, and a tab that had the queue open stops handing over its unsent photos once another tab has switched the layer off. The cost is a guest without background upload and with no network-tolerant queue until they notice; losing photos is not on the list | the switch has to work with no server round trip and on a phone whose layer is broken, so it cannot ask a confirmation or be limited to a dedicated page; a database that cannot be opened is still deleted so the switch always gets it out of the way |
| Captions and display names are guest-supplied text on a 3 m screen       | pre-moderating text as well as photos would slow the wall to uselessness                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | length-bounded, control characters stripped in the domain, rendered as text (React escapes; no `dangerouslySetInnerHTML` anywhere), and the host can hide any photo instantly                                                                           |
| A stranger on the owner's network can keep a new browser off it          | the stranger's failures spend only their network's bucket; one that followed the owner everywhere with no credential would be a lockout, which is worse (§5). It takes one wrong guess every fifteen minutes, from a network shared with the owner, against a browser with no `es_device` cookie yet                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | a browser that has signed in before is counted apart by a signed cookie (§5, G3-04b); other networks and open sessions are untouched; the wait ends 15 minutes after the last guess                                                                     |
| A stranger on the owner's network can use up its login allowance         | the per-client limit counts requests per address, and everyone behind one address (a venue's guest Wi-Fi, a carrier-grade NAT) shares it: ten requests a minute for any addresses keep the others out for as long as the stranger keeps sending. Anything finer would need an identity before the sign-in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | it lasts only as long as the stranger keeps sending, and clears within a minute of their stopping; open sessions and other networks are untouched                                                                                                       |
| Rate-limit state is in-process in the first cut                          | a restart resets buckets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | quota is transactional and survives restarts; SQLite-backed limiter store is **(planned)**                                                                                                                                                              |
| An event's byte quota can be held by clips that never become photographs | the staged source is charged from the moment it lands, because it is on the disk the quota protects, and released only when the job reaches `done` or `failed`. Both the depth and the byte total are decided inside `ClipJobRepository.stage`'s own transaction, so two uploads in flight cannot both pass                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | bounded by the event's own queue at `MAX_QUEUED_CLIPS x MAX_CLIP_BYTES`, and released as each clip finishes or fails (§4.1)                                                                                                                             |
| One event can fill the clip queue for every event on the box             | backpressure is process-wide because the worker is: one encoder at concurrency 1 serves the whole machine, and the wait a guest experiences is the global one. A per-event cap would admit a clip and then make it queue behind another event's backlog anyway — the same wait, reported as a success                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | the deployment target is one venue with one live event; per-event fairness is carried by the byte quota and by the upload limiter, which is keyed by event                                                                                              |
| Self-hosted operators own their own patching, TLS, and backups           | there is no hosted control plane to push a fix from                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | pinned dependencies, published advisories, and boot-time config refusal so a misconfigured instance never starts quietly                                                                                                                                |
| A backup archive is untrusted input with unauthenticated checksums       | signing needs a key, and a key kept beside the archive signs nothing; a self-hosted operator has nowhere to put one that a machine restoring after a total loss can still reach. An archive stays usable by whoever holds it, which is what an attacker uses                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | paths are constrained at the parse, so an archive no longer chooses where the restore writes; contents are another matter, so restore only from a copy you control (§11)                                                                                |
| A malicious host can read every photo in their own event                 | they organised the event; the data is theirs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | per-event roles limit _moderators_ to their own events                                                                                                                                                                                                  |
| Anyone holding a shared gallery link reads the published album           | that is what a link is: the host chose to send it, and a link that also demanded an account would never be opened by the aunt it was sent to                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | it expires (≤ 90 days), it can carry a password, it can be revoked at once, and it shows only what the room already saw (§15)                                                                                                                           |
| A file already downloading from a revoked link finishes                  | a single HTTP response cannot be recalled once its bytes are flowing, and a thumbnail a browser cached (`private`, ≤ 1 h) stays in that browser                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | every **new** request is refused at once; a streaming archive re-checks the link before each entry and aborts (§15)                                                                                                                                     |
| Revoking a gallery link does not close the event's wall                  | the archive's name and its entries carry the event's slug, and the slug is the wall's address; it is also derivable from the event name the gallery shows, and the wall is public by the second row of this table. Renaming the files would hide nothing a guest does not already hold on a table card                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | the wall serves display renditions, never originals, and only while the event is live or closed: **archiving the event** is what closes it (§15)                                                                                                        |
| Whoever holds a link can lock its password out for a quarter hour        | the per-link budget counts failures from anywhere, which is what stops a guess spread over many addresses — so fifty wrong passwords from a holder of the token lock the prompt for everyone else too                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | the lockout ends by itself after fifteen minutes, and the host can replace the link, which is a new token and a new budget (§15)                                                                                                                        |
| An operator with root on the hosted instance can read client media       | root reads any file the application serves, and no application control reaches that layer; no shell sessions are logged                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | the application shows an operator no photograph, and a written commitment (**(planned)**) covers the rest: a promise, not a control (§16)                                                                                                               |

## 13. Reporting a vulnerability

|                        |                                                                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Where                  | GitHub Security Advisories on `Irony42/EventSlide` — "Report a vulnerability" (private). Do **not** open a public issue      |
| Include                | commit or tag, environment, reproduction steps, impact, and whether it needs the join code or a session                      |
| Acknowledgement        | best effort within 5 business days; this is a small self-hosted project, not a vendor with an on-call rota                   |
| Fix or mitigation plan | targeted within 30 days of confirmation, published as an advisory with the affected versions                                 |
| Please do not          | test against a live event you do not own, exfiltrate other people's photos to prove a point, or load-test someone's instance |
| Scope                  | this repository. Reports about the operator's reverse proxy, OS, or network belong to that operator                          |
| Supported versions     | the latest release only: there is no maintenance branch (docs/UPGRADING.md). `1.x` is unpatched (see Status)                 |
| Critical decoder CVE   | best effort, aiming at a corrective release within seven days of a fix: no commitment (see below)                            |

### A critical vulnerability in what decodes a guest's file

Four things in the image read bytes that a stranger chose, or sit on the network: **ffmpeg**
(a guest's clip, threat T9, §4.1), **libvips** (a guest's photograph, through `sharp`, §14.3),
**Node.js** and **openssl** (every request). None of them is EventSlide's code, and a fix for
one comes from Debian (ffmpeg, openssl, the base image) or from npm (libvips, inside `sharp`),
not from this repository. [docs/IMAGE-SOURCES.md](IMAGE-SOURCES.md) lists what the image
carries.

- **The goal, and it is a goal.** When one of them has a vulnerability rated critical and a
  fixed version exists, the maintainer **aims** to publish a corrective release of the image, a
  patch release built on the fixed package, **within seven days** of the fix being available.
- **Best effort, with no commitment.** This is one person with a day job and no on-call
  rota. The goal can be missed, a day or a week, and nothing is owed or compensated when it is.
  The issue or the advisory says so when it happens, and why. No deadline is promised for a
  deployment of that release either: yours is when you pull it ([docs/UPGRADING.md](UPGRADING.md)).
- **Only the latest release** gets one. There is no maintenance branch for an older minor.
- **How the maintainer finds out.** The release is scanned and a critical vulnerability with a
  fix stops it. The latest release is scanned again every week, and each such finding opens an
  issue labelled `image-scan` (`.github/workflows/image-scan.yml`). Dependabot opens a pull
  request when the base image has a new digest. A GitHub advisory or a report as §13 says
  reaches the same place. None of this is monitored round the clock.
- **What you can do while you wait.** The decoders only receive what a guest uploads, so the
  measure is to stop uploads: answer `503` at your reverse proxy on `POST /api/events/:slug/photos`
  and `POST /api/events/:slug/clips`, or close the events that are open. With Caddy, in front of
  the `reverse_proxy` line, as an example:

  ```
  @uploads {
    method POST
    path_regexp ^/api/events/[^/]+/(photos|clips)$
  }
  respond @uploads 503
  ```

  The maintainer's own instance (§16) does the same, and also closes new requests for an
  account **(planned: the runbook of that instance, not written yet)**.

## 14. Advisory audit, 2026-09-18

GitHub Dependabot was enabled on this repository and produced **34 alerts, 28 of them
open**. This section is the answer to the question a version number does not give: which
of those advisories actually reaches a running EventSlide, through which entry point, and
what an attacker at a wedding would get out of it.

The ranking below is by **what a guest can trigger from the upload form**, not by CVSS. A
dev-only "high" that can only hurt a laptop is ranked beneath anything reachable from a
phone in the room.

**The number, stated first: 2 of the 28 open alerts reach a running EventSlide, and both
are `sharp`.** The other 26 are blocked by an architectural property that predates the
advisory — an allow-list, a build-time-only dependency, a rendering mode this app does not
use, or a code path nothing calls. That is not luck in every case, and §14.3 says which
ones are luck.

### 14.1 What each principal can actually do

The advisory verdicts below are only meaningful against this. Every row was read out of
the routers on `chore/security-audit` at `d8f6c0f`.

| Principal                                  | Credential                                                                                                                                  | Verified at                                                                                                 | What it unlocks                                                                                                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Unauthenticated stranger**               | none                                                                                                                                        | —                                                                                                           | `POST /api/join`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `GET /api/health`, `GET /api/ready`                                             |
| **Stranger who knows a slug**              | none; the event must pass `servesWall()`                                                                                                    | `middleware/authz.ts:170-187`, refusal at `:180`                                                            | `GET /api/events/:eventSlug/wall` (`routes/publicRoutes.ts:163`), the media bytes (`routes/mediaRoutes.ts:235`), the wall SSE stream (`routes/streamRoutes.ts:312`)    |
| **Guest** (a phone with the QR link)       | HMAC device token in `es_guest`                                                                                                             | `middleware/authz.ts:112-161` — signature `:122`, event match `:140`, row exists `:145`, not revoked `:151` | **upload photos** (`routes/guestRoutes.ts:322`), **upload clips** (`routes/clipRoutes.ts:137`), own-photo list, delete own inside the grace window, caption, reactions |
| **Any authenticated user**, no event scope | `es_session` cookie, **trusted from the session payload with no database read** _(since fixed: `requireUser` reads `isActive` — see §14.7)_ | `middleware/authz.ts:22-34` and `:37-43`                                                                    | `GET /api/events`, `POST /api/events` (`routes/eventRoutes.ts:115`, `:131`), `POST /api/auth/password` (`routes/authRoutes.ts:183`)                                    |
| **Moderator of one event**                 | `es_session` plus an `event_memberships` row                                                                                                | `middleware/authz.ts:75` and `:81` via `canModerate` (`domain/events/eventRole.ts:37`)                      | publish/hide/delete photos, bulk moderate, revoke a guest, download `album.zip`                                                                                        |
| **Owner of one event**                     | as above, role `owner`                                                                                                                      | `middleware/authz.ts:81` via `canManageEvent` (`domain/events/eventRole.ts:40`)                             | everything a moderator has, plus settings, lifecycle, join-code rotation, **event deletion**, and **moderator registration**                                           |
| **Operator** (site role)                   | `es_session` plus `users.site_role = 'operator'`                                                                                            | `middleware/authz.ts` — `requireOperator`; `db/migrations/004_site_role.ts`                                 | **Authority over the box, not over any event.** `requireCapability` never reads it; it grants nothing a membership would not. See §14.6                                |

`EVENT_ROLES = ['owner', 'moderator']` at `domain/events/eventRole.ts:14`, and
`eventRole.ts:4` states the intent: a role is always per event, there is no global
administrator. Every deliberately public route carries a comment recording the decision
(`routes/authRoutes.ts:76`, `:132`, `:166`, `routes/publicRoutes.ts:94`,
`routes/healthRoutes.ts:43`, `:51`); the audit found **no route with a missing
authorization decision**.

### 14.2 The advisories, mapped

`reachable` means a guest, a stranger or a host can drive attacker-controlled bytes into
the vulnerable code on a default install. Everything else names the thing that stops it.

**This table is the audit's own snapshot, at the `sharp` version installed on
2026-09-18.** `package.json` has since moved to `^0.35.6` (0.35.4 shipped in #47, 0.35.5
in #137, 0.35.6 in #633); the two rows
below are kept as the record of what the reachability analysis found and why — the
_reasoning_ (which loaders the allow-list admits) still holds against the current
version, but the CVSS scores and advisory ids are only verified against 0.34.5. Re-run
this table's analysis against the advisories open for 0.35.6 before relying on it as a
current statement rather than a historical one.

The two `qs` rows are a snapshot of the same kind: they cite Express 4's own parser and
`qs` 6.15.3, and §14.8 says what Express 5 changed (the default parser no longer is `qs`).

| Package (installed)                                                                                                               | Advisory                                                                                                          | Scope       | Verdict                                                                                                                            | The line that decides it                                                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`sharp` 0.34.5** (libheif 1.20.2)                                                                                               | `GHSA-rgj7-g3m4-5g8c`, CVSSv4 **8.9**                                                                             | runtime     | **REACHABLE — from the guest upload form, unauthenticated**                                                                        | `infrastructure/media/magicBytes.ts:74-77` admits it; `sharpImageProcessor.ts:122` and `:181` execute it. See §14.3                                                                                                                        |
| **`sharp` 0.34.5** (libvips 8.17.3)                                                                                               | `GHSA-f88m-g3jw-g9cj`, CVSSv4 7.0                                                                                 | runtime     | **PARTLY REACHABLE** — the advisory names three loaders; the GIF one is reachable, TIFF and VIPS are **blocked by the allow-list** | `magicBytes.ts:65` returns `'gif'`; `magicBytes.ts:58-79` carries **no TIFF and no VIPS signature**, so both are `null` and refused as `image.unsupportedFormat`                                                                           |
| `qs` 6.15.3                                                                                                                       | `GHSA-x5fp-wj9c-mxmx`                                                                                             | runtime     | **not reachable** — the bug needs `comma: true`, which Express never sets and nothing here overrides                               | no `app.set('query parser', …)` anywhere in `src/`; Express 4 builds its own parser at `node_modules/express/lib/middleware/query.js:27`                                                                                                   |
| `qs` 6.15.3                                                                                                                       | `GHSA-4mjr-xmp4-gh2g`                                                                                             | runtime     | **not reachable** — the sink is `qs.stringify()` on a `qs.parse` product. Express only ever parses                                 | no `qs.stringify` on any request path; no direct `qs` import in `src/` or `web/`                                                                                                                                                           |
| `react-router` 7.14.2                                                                                                             | `GHSA-chx6-hx7r-mcp5` (8.7), `GHSA-8x6r-g9mw-2r78`, `GHSA-84g9-w2xq-vcv6`                                         | runtime     | **not reachable — Framework Mode only.** This app is Declarative Mode                                                              | `web/src/main.tsx:81` mounts `<BrowserRouter>`; no `@react-router/dev`, no `react-router.config.*`, no `entry.server.*` in the tree                                                                                                        |
| `react-router` 7.14.2                                                                                                             | `GHSA-qwww-vcr4-c8h2` (7.1), `GHSA-h8fp-f39c-q6mh`                                                                | runtime     | **not reachable — unstable RSC APIs only**, which this app does not import                                                         | as above; there is no RSC entry point                                                                                                                                                                                                      |
| `react-router` 7.14.2                                                                                                             | `GHSA-337j-9hxr-rhxg`                                                                                             | runtime     | **not reachable — SSR hydration only.** There is no server-side render                                                             | `interface/http/server.ts:182` serves the built bundle; `:203` sends a literal `index.html`                                                                                                                                                |
| `react-router` 7.14.2                                                                                                             | `GHSA-wrjc-x8rr-h8h6` — open redirect via backslash                                                               | runtime     | **reachable in principle, already blocked** — the one advisory of the seven that is not mode-gated                                 | every `<Link to>` / `navigate()` target is a constant or a server-issued slug; the single non-constant one is guarded at `web/src/features/auth/LoginPage.tsx:22-25`, and its input is history state (`app/RequireAuth.tsx:56`), not a URL |
| `minimatch` 5.1.6                                                                                                                 | `GHSA-3ppc-4f35-3m26` (8.7), `GHSA-7r86-cg39-jmmj`, `GHSA-23c5-xmqv-rm74`                                         | runtime     | **not reachable — present in the production tree, never invoked**                                                                  | see §14.4                                                                                                                                                                                                                                  |
| `brace-expansion` 2.0.1                                                                                                           | `GHSA-rgw5-rvv9-x895`, `GHSA-mh99-v99m-4gvg`, `GHSA-3jxr-9vmj-r5cp`, `GHSA-f886-m6hf-6m8v`, `GHSA-v6h2-p8h4-qcjw` | runtime     | **not reachable** — same chain, same reason                                                                                        | see §14.4                                                                                                                                                                                                                                  |
| `vite` 8.0.10, `postcss` 8.5.13, `nanoid` 3.3.11, `@babel/core` 7.29.0, `browserslist` 4.28.2, `baseline-browser-mapping` 2.10.24 | 8 advisories                                                                                                      | development | **not reachable — cannot touch a running instance.** They can hurt a developer's laptop or a CI runner and nothing else            | see §14.5                                                                                                                                                                                                                                  |

### 14.3 `sharp`: a real path from the guest upload form to libheif

**Write it plainly: this is remote code execution reachable from an unauthenticated guest
upload, and it should be upgraded today.** A branch carrying the fix already exists.

The trace, byte by byte, with nothing omitted:

| #   | Step                                                                                                                                                               | Where                                                                                                       |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| 1   | A guest with the QR link posts multipart to `POST /api/events/:eventSlug/photos`, field `photos`, up to 20 files                                                   | `routes/guestRoutes.ts:322`                                                                                 |
| 2   | `uploadLimiter` (300/min per IP and event), `requireGuest` and `uploadGuestLimiter` (12/min per guest) pass — a guest at the wedding satisfies all three by design | `middleware/rateLimit.ts:93`, `middleware/authz.ts:112`                                                     |
| 3   | multer buffers the file **in memory**, unmodified. No `fileFilter`, by decision (§4 step 3)                                                                        | `routes/guestRoutes.ts:302-309`                                                                             |
| 4   | `probe()` calls `detectImageFormat`, which reads `ftyp` at offset 4 and **returns `'heif'` or `'avif'` for the HEIC/AVIF brands**                                  | `infrastructure/media/magicBytes.ts:74-77`, brand sets at `:44-45`                                          |
| 5   | Those bytes, still unmodified, are handed to `sharp(...).metadata()` — the libvips HEIF loader, that is, **libheif 1.20.2**                                        | `infrastructure/media/sharpImageProcessor.ts:122`                                                           |
| 6   | If the header survives, `renderVariants` decodes the **same original bytes three more times** for `display`, `thumb` and `original`                                | `usecases/photos/uploadPhotos.ts:268` to `:132`, `:135`, `:138`, each reaching `sharpImageProcessor.ts:181` |

So libheif executes **four times per HEIC file**, on bytes the attacker fully controls, up
to 20 files per request.

**What narrows it: nothing.** Each candidate control was checked and each one fails to
help.

- **The magic-byte gate does not narrow it — it is what admits it.** The allow-list holds
  six formats and two of them are the vulnerable ones. `heif` and `avif` are in
  `SUPPORTED_INPUT_FORMATS` (`application/ports/imageProcessor.ts:22`) and the brands are
  recognised deliberately, with a comment at `magicBytes.ts:41-42` explaining why: _"These
  are what a modern iPhone and a modern Android actually produce, so getting them wrong
  means rejecting most guests' photos."_ That reasoning is correct and the feature is the
  product. It is also exactly the exposure.
- **The pixel budget does not narrow it.** It is applied by `uploadPhotos.ts`, **after** `metadata()` has already run libheif's parser. A heap
  overflow in a header parser has already happened by the time the budget is consulted.
- **multer's limits do not narrow it.** `MAX_UPLOAD_BYTES` is 25 000 000
  (`infrastructure/config/env.ts:182`). These are heap overflows in a container parser;
  they do not need a large file.
- **`sharp.block()` is not called anywhere.** The advisory's own workaround,
  `sharp.block({ operation: ['VipsForeignLoadHeif'] })`, appears nowhere in the tree — and
  applying it would refuse every iPhone photo, which is the product.
- **The re-encode does not narrow it.** "Stored bytes are always pipeline output" (§4) is
  a control against _serving_ a payload back. It is not a control over the decoder itself,
  which is where this bug lives.

**Two deployment facts make the glibc-RCE precondition in the advisory the normal case
here rather than an edge case.** The runtime image is `node:24-bookworm-slim`
(`Dockerfile`), which is glibc Debian — the platform the advisory names. And the advisory
asks for a `node` binary built as a Position Independent Executable, noting that the
official Node.js binaries are not; the official `node:` Docker images ship those binaries.
The mitigation the advisory leans on is therefore absent on a default `docker compose up`.

The systemd hardening in §11 (`NoNewPrivileges`, `ProtectSystem=strict`,
`ReadWritePaths=`) and the container's non-root `USER node` bound what a successful
exploit reaches. They do not prevent it. What an attacker gets is code execution as the
user that owns `/data` — which is every photograph, every session row and every password
hash on the box.

The second `sharp` advisory is the instructive contrast, because there the allow-list
**does** do the work. `GHSA-f88m-g3jw-g9cj` names three libvips loaders. `magicBytes.ts`
carries no TIFF signature and no VIPS signature, so both files come back `null` at
`sharpImageProcessor.ts:102` and are refused as `image.unsupportedFormat` before `sharp`
is constructed. Only `VipsForeignLoadNsgif` is reachable, via `magicBytes.ts:65`. One of
three — and that is the strongest available argument for keeping the allow-list narrow.

### 14.4 `minimatch` and `brace-expansion`: in the production tree, and still not reachable

Dependabot labels these `runtime` scope and it is **right** — they are genuinely in the
pruned production image, and the Dockerfile prune step is not what saves us. The single
vulnerable chain is:

```
archiver@7.0.1              a real production dependency
  readdir-glob@1.1.3
    minimatch@5.1.6         vulnerable
      brace-expansion@2.0.1 vulnerable
```

`npm ls --omit=dev` keeps all four. The other copies — `minimatch@10.2.5` and
`brace-expansion@5.0.5` under `eslint` and `typescript-eslint`, and `minimatch@9.0.9` with
`brace-expansion@2.1.4` under `glob` — are either outside the vulnerable range or removed
by `npm prune --omit=dev`, which `scripts/verify-image.sh:122-128` and `:145-149` assert by
refusing an image that still carries a devDependency.

**What makes them unreachable is the call site, not the tree.** Both advisory classes are
denial of service driven by a hostile **glob pattern** — `minimatch` backtracking at
O(4^N) on consecutive `*`, `brace-expansion` building unbounded intermediate arrays. They
need an attacker-supplied pattern.

`readdir-glob` is only ever entered through `Archiver.prototype.glob` and
`Archiver.prototype.directory` (`node_modules/archiver/lib/core.js:3`, used at `:632` and `:694`).
**EventSlide calls neither.** The only `archiver` usage in the tree appends one
pre-resolved stream per photo, at `infrastructure/media/archiverWriter.ts:154`:

```
archive.append(source, { name: entry.name, date: entry.modifiedAt })
```

No glob pattern is constructed anywhere in `src/`, so none can be attacker-supplied. The
module is loaded and its vulnerable function is never called.

**Update, `archiver` 8.0.0 (#94).** The versions above are the 2026-09 audit's. `main`'s
lockfile had since moved the chain to `minimatch@5.1.9` and `brace-expansion@2.1.7`, and
`archiver@8.0.0` replaces it with `readdir-glob@3.0.0`, which resolves `minimatch@10.2.6` and
`brace-expansion@5.0.12` (`npm ls --omit=dev minimatch brace-expansion readdir-glob`);
`archiver-utils`, `glob@10` and `lodash` leave the production tree with it. `npm audit
--omit=dev` lists neither package, before or after. `readdir-glob` is still entered only
through `Archiver.prototype.directory` (`core.js:570`) and `.glob` (`core.js:672`), and the
call site above is unchanged apart from its line, so the argument below holds as written.

Stated as a rule rather than a coincidence, because this is the part that could change:
**if anyone adds `archive.glob()` or `archive.directory()` to `archiverWriter.ts`, or
introduces any glob whose pattern is derived from a request, any glob advisory in this
chain becomes reachable, which is what the eight above would have been.** That is the
trigger to reopen this row.

**Update, 3.21.1.** Three more advisories on the 11.x line reached the copy `readdir-glob`
loads through the top-level override (`minimatch@11.0.5`): GHSA-cf2h-pxjq-68xw (quadratic
compile time on long wildcard patterns, high), GHSA-hqmv-qgp3-jx75 (a global pattern cache
that keeps large expansions) and GHSA-c859-jr93-m5j4 (`minimatch.escape()` output). All three
need a pattern from the caller, so the argument above still holds; the override now asks for
`^11.0.9` and the lockfile resolves `11.0.10`, outside every advisory's range, so the alerts
close instead of being explained.

### 14.5 The dev-only ones, and where they stop

`vite`, `postcss`, `nanoid`, `@babel/core`, `browserslist` and `baseline-browser-mapping`
are build- and lint-time only. Every one is **absent from `npm ls --omit=dev`**, which is
the exact tree `npm prune --omit=dev` produces in the `production-deps` stage of the
`Dockerfile` and the only `node_modules` copied into the runtime image.

```
vite@8.0.10 -> postcss@8.5.13 -> nanoid@3.3.11
eslint-plugin-react-hooks@7.1.1 -> @babel/core@7.29.0 -> browserslist@4.28.2 -> baseline-browser-mapping@2.10.24
```

Neither chain is imported by anything under `src/` or shipped in the client bundle —
`nanoid` is postcss's source-map id generator, not an application dependency.
`scripts/verify-image.sh:145-149` fails the build if `typescript`, `vitest`,
`@playwright/test`, `eslint`, `prettier` or `tsx` reach the image, and `:137` fails it if a
compiler does.

**They can hurt a developer or a CI runner and nothing else.** The two `vite` advisories
are dev-server issues and there is no dev server in production. Patch them on the ordinary
dependency cadence; none of them is an event-night problem. That is the whole finding, and
padding it further would only dilute §14.3.

### 14.6 The operator role, since shipped

> **Fixed.** When this audit was written, roadmap §10.1's `site_role` column and
> `requireOperator` middleware were not on `main` and not on this branch — the sibling
> branch they lived on had not merged. That branch is now in: `site_role` is migration
> `004_site_role.ts`, `requireOperator` is in `middleware/authz.ts`, and the principal
> row in §14.1 reflects it. `grep -rn 'site_role\|requireOperator' src/ docs/` is no
> longer empty — it is one of the first things a fresh checkout finds.

`requireOperator` re-reads the role from the database on every request, and the query is
`SELECT site_role FROM users WHERE id = ? AND disabled_at IS NULL`, so a disabled operator
is refused. That was precisely the behaviour `requireCapability` did **not** have when this
audit was written; `roleFor` now carries the same `disabled_at IS NULL` clause, which is
where that observation led. See §2 and §14.7.

### 14.7 Confirmations, corrections, and what the alerts cannot see

#### `disabled_at` is enforced at exactly one line — CONFIRMED, and since **FIXED**

> **Fixed.** Every claim below was true when this audit was written and none of them is
> true now; §2 "Disabling an account" is the current contract and this entry is kept as the
> record of what was found. What changed: the two authorization reads answer it — `roleFor`
> returns `null` for a disabled account exactly as `siteRoleFor` returns `none`, which
> closes `requireCapability` **and** the nineteen use cases that ask an actor's role for
> themselves, `registerModerator` among them; `requireUser` reads
> `UserRepository.isActive` for the routes that name no event; and `enforceSessionAge`
> gives the session an absolute 7-day cap, so the window is bounded even where nothing
> else looks. Point 1 still stands in one respect and deliberately so: there is still no
> disable **use case**, because a route or console to switch an account off is roadmap §10
> and this branch built the enforcement rather than the administration of it.

`user.canSignIn()` (`domain/users/user.ts:102`) has **one** production caller:
`usecases/auth/authenticateUser.ts:101`. `middleware/authz.ts` never reads the `users`
table at all — `attachUser` (`:22-34`) trusts the session payload with no I/O, and
`requireCapability` loads the event (`:69`) and the membership row (`:75`) and nothing else.

The asymmetry is the finding: **the anonymous guest is revocable in real time
(`authz.ts:145`, `:151`) and the authenticated host is not.** The weaker principal has the
stronger revocation story.

Three facts make this worse than "their session keeps working for 12 h":

1. **There is no disable use case at all.** `src/application/usecases/` has no `users/`
   directory, and `User.disable()` (`user.ts:135`) has no production caller. The only way
   to disable an account today is a manual `UPDATE` against SQLite — and nothing correlates
   a `sessions` row to a `user_id`, so there is nothing to invalidate even by hand.
2. **The window is not 12 hours, it is unbounded.** `server.ts:95` sets `rolling: true` and
   `:101` a 12 h `maxAge`; `sqliteSessionStore.ts:113-116` pushes `expires_at` forward on
   every request. A disabled host with a tab open never expires.
3. **A disabled owner can mint a fresh enabled account.** `POST /api/events/:eventSlug/moderators`
   (`routes/eventRoutes.ts:387`) reaches `usecases/auth/registerModerator.ts:112`, which
   calls `User.create` — and `user.ts:56` sets `disabledAt: null` — then saves it at `:126`
   with a password the caller learns. That converts a bounded window into indefinite
   access. `POST /api/auth/password` (`routes/authRoutes.ts:183` to `changePassword.ts:38`)
   likewise never consults `canSignIn()`.

**§2's `(defect)` marker on the absolute session cap is correct. §6's claim that one exists
is wrong** — `absoluteExpiresAt` appears nowhere in `src/` or `web/`, only in this
document's own §6 row. _(Both entries are now obsolete: the cap exists, in a third shape —
`issuedAt` written at login, compared by `enforceSessionAge` against a 7-day ceiling.)_

#### `requireGuestOwnsPhoto` — the skill is wrong, this document is right — since **FIXED**

_(The skill was rewritten from the real files and no longer lists it; what follows is what it said.)_ `.claude/skills/eventslide-http-endpoint/SKILL.md` listed `requireGuestOwnsPhoto()` as
the **fourth row of the normative middleware table** under "Authorization — declare it,
per route", sitting between two middlewares that do exist. It exists nowhere in `src/`. §2
of this document is correct and the skill is not. An agent told to pick a row for every
route would reach for a middleware that does not compile.

#### Secrets: the check is real, the default is not safe — since **FIXED**

> **Fixed.** The paragraph below was true when this audit was written. `NODE_ENV` now
> defaults to `production`, a blank one counts as absent, and the two repository-public
> constants are **deleted** — a boot outside production generates 48 random bytes per
> secret instead, so the five controls this entry lists are on unless somebody explicitly
> asked for development, and there is no published constant left for any configuration to
> select. The boot log names the arrangement; `/api/ready` deliberately still does not, as
> it answers an unauthenticated caller. `scripts/verify-image.sh` drives the refusal
> against the built image with `NODE_ENV=` blanked. The two smaller divergences in the last
> paragraph — the secrets not being required to differ, and the missing `Origin`/`Referer`
> check — are **unchanged and still true**; §7 and §10 now say the check is missing
> instead of listing it. See §10.

`SESSION_SECRET` and `GUEST_TOKEN_SECRET` are held to 32 characters and a placeholder
blocklist by `config/env.ts:36-42`, environment-independently, and
`crypto/hmacGuestTokenService.ts:56-58` throws rather than sign with a short key — §2's
claim is CONFIRMED. Production boot refuses when either is absent (`env.ts:306-316`).

**The gap is that `NODE_ENV` defaults to `development` (`env.ts:165`), and non-production
substitutes two hardcoded, repository-public constants (`env.ts:493-494`).** A self-hosted
operator who runs the built server without setting `NODE_ENV` gets, in one step and with no
warning: both secrets as public constants, `secure` cookies off (`env.ts:500`), no HSTS
(`middleware/securityHeaders.ts:69`), no `upgrade-insecure-requests` (`:52`), and
`script-src 'self' 'unsafe-inline'` (`:23`). Nothing in the boot log or `/api/ready` says
which arrangement is in force.

Two smaller divergences. The two secrets are **not** required to differ — §2 says
"separate from `SESSION_SECRET`" and no code compares them. And the `Origin`/`Referer`
check that §7 listed as "also checked" and §10 credited to `PUBLIC_URL` **does not exist**
(both sections now say so):
`middleware/csrf.ts:147-165` reads a cookie and a header and nothing else. The
double-submit token itself is correctly built — `timingSafeEqual` at `csrf.ts:138-145`,
mounted globally at `server.ts:116` **ahead of both multer instances** (`:133`, `:137`), so
multipart uploads are genuinely covered, as §7 claims.

#### Shell and path traversal: both clean

- **Nothing user-controlled reaches a shell, because there is no shell.**
  `infrastructure/media/runProcess.ts:230-234` is the only `child_process` use in `src/`;
  it is `spawn` with an **argv array**, and `shell` is never set anywhere in the tree. Every
  ffmpeg and ffprobe argv element is a server constant, a closed-union demuxer name
  (`ffmpegVideoTranscoder.ts:113-116`), or an integer from `Dimensions`. Paths are `mkdtemp`
  directories plus the literals `in.bin`, `out.mp4` and `poster.jpg`, each `file:`-prefixed.
  §4.1's claims about `-protocol_whitelist file`, the pinned `-f` demuxer, the absence of
  `-c copy`, `-map 0:v:0 -map 0:a:0? -dn -sn` and the double `yuv420p` are all CONFIRMED at
  `ffmpegVideoTranscoder.ts:311`, `:313`, `:464-467`, `:483-491`, `:497` and `:510`.
- **No guest string reaches a path segment.** `fsMediaStore.ts`'s `pathFor` builds paths (the layout is `mediaLayout.ts`) from a
  `randomUUID` event id, a closed-union variant and a `/^[0-9a-f]{64}$/` digest, each
  re-validated at the store boundary, with an explicit `startsWith(absoluteRoot + sep)`
  containment check after it. `originalname` is carried as `declaredName` metadata
  (`routes/guestRoutes.ts:347`, `routes/clipRoutes.ts:186`) and is deliberately kept out of
  the response body (`presenters/presenters.ts:443-456`). `express.static` serves only the
  built web bundle (`server.ts:182`), never `MEDIA_ROOT`.

**Closed since this was written.** `runProcess.ts` passed neither `env` nor `cwd`, so
ffmpeg children inherited the server's full environment, including both secrets — no
guest input reached it, so this was defence in depth rather than a hole, which is why it
was recorded as a note here rather than a finding. `env` is now a required field on
`RunProcessOptions` and `minimalChildEnv` builds the whitelist every caller uses; see
§4.1. `cwd` is still not passed, which remains fine: nothing in this codebase resolves a
relative path against the process's working directory, every path handed to `spawn` is
already absolute (`ffmpegBinaries.ts`'s own resolver, or a `file:`-prefixed `mkdtemp`
scratch path), so there is no relative lookup for an inherited `cwd` to redirect.

#### Availability: what a guest can still do to the box

| Question                 | Answer                                                                                                                                                                                                                                                           | The line                                                                                               |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Fill the disk?           | **Yes, eventually.** The quota is per event and there is **no global ceiling and no free-space check** anywhere: 5 GB default per event (`env.ts:186`) times unbounded events, and `maxPhotosPerGuest` defaults to `null` (`domain/events/eventSettings.ts:105`) | no `statfs` or `checkDiskSpace` in `src/`                                                              |
| Exhaust the clip queue?  | **Yes, box-wide, in about two minutes.** The depth query has **no `WHERE event_id`**                                                                                                                                                                             | `sqliteClipJobRepository.ts:210-212`                                                                   |
| Exhaust the heap?        | **Plausibly.** The limiter bounds requests per minute, not concurrency: 12 in flight against the 150 MB per-request cap (`routes/guestRoutes.ts:122`) versus `memory: 1g` (`compose.yaml:136`)                                                                   | `compose.yaml:127-132` concedes this in writing                                                        |
| Take the SSE wall down?  | **No.** 12 per client, 200 per event, 500 per process, all refusing cleanly before headers are written                                                                                                                                                           | `middleware/rateLimit.ts:109`, `:119`, `realtime/inMemoryEventBus.ts:42`, `routes/streamRoutes.ts:295` |
| Spoof `X-Forwarded-For`? | **No at either default.** `trust proxy` is an explicit hop count, never a boolean                                                                                                                                                                                | `server.ts:59`, `env.ts:177`                                                                           |

The quota itself is correctly built and §5's claim about it holds: an `.immediate()`
transaction with the `SUM` inside it, spanning `photos` and staged clip sources
(`sqlitePhotoRepository.ts:661`, `:679`; `sqliteClipJobRepository.ts:356`, `:368`). The
clip adapter's `stage()` also now checks a second, per-event depth inside the same
transaction, ahead of the box-wide one (`sqliteClipJobRepository.ts:341-349`) — see the
next row, whose box-wide exhaustion this does not close, only bound per event.

#### Corrections to earlier sections of this document

Recorded rather than silently edited, because "Status of this document" says a claim that
cannot be traced to a file must be marked, never left standing.

| Section                  | Claim                                                                             | What the code says                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §6 Timeouts              | "idle 2 h, absolute 12 h from `session.absoluteExpiresAt` checked in middleware"  | **Both halves were wrong** when this was written: idle was 12 h and no absolute cap existed. Both are now true in a different shape — idle 12 h, absolute **7 days**, held by `enforceSessionAge` against a `issuedAt` the login writes. See §2                                                                                                                                                                                                                                                                                                                            |
| §6, §9, §10              | the cookie `es_sid`                                                               | It is `es_session` (`server.ts:88`, `routes/authRoutes.ts:32`). §2's table has it right                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| §8                       | `default-src 'none'`                                                              | `defaultSrc: ["'self'"]` — `middleware/securityHeaders.ts:20`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| §8                       | `style-src 'self'` plus a narrow `style-src-attr 'unsafe-inline'`                 | **Was a defect, now fixed for production:** the code shipped `styleSrc: ["'self'", "'unsafe-inline'"]` with a comment saying it was needed for the wall's computed custom properties. It is not: React sets them through the CSSOM. Production now sends `style-src 'self'` and no `style-src-attr`; development keeps `'unsafe-inline'` (Vite's `<style>` elements). A ring-4 test asserts both; checked in a real Chromium on a production build: the wall, the guest page and the sign-in page raise no violation, and an injected `style=""` and `<style>` are refused |
| §8                       | `base-uri 'none'`                                                                 | `baseUri: ["'self'"]` — `securityHeaders.ts:47`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| §8                       | helmet lives in `server.ts`                                                       | `middleware/securityHeaders.ts:15-78`, mounted at `server.ts:65`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| §8                       | HSTS 180 days                                                                     | 365 days — `securityHeaders.ts:70`. Here the code is stricter than the doc                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| §7, §10                  | an `Origin` / `Referer` check against `PUBLIC_URL`                                | Does not exist — `middleware/csrf.ts:147-165`. §7 and §10 no longer claim it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| §5                       | `GET /api/join/:code` limited per code as well as per IP                          | **Per IP only.** The route now exists and shares the join's one per-IP budget; none is per code — `routes/publicRoutes.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| §5                       | the SSE hub "drops the oldest idle connection rather than refusing"               | It **refuses**, cleanly and before headers — `middleware/rateLimit.ts:156-168`, `routes/streamRoutes.ts:295`. The per-IP and per-event numbers in that table are also wrong: the code is 12 per client, 200 per event, 500 per process                                                                                                                                                                                                                                                                                                                                     |
| §8                       | "fonts are bundled, self-hosted"                                                  | True again since ADR 0010: the fonts are bundled and self-hosted ([FONTS.md](FONTS.md)), and `font-src 'self'` is right                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| §14, "Fill the disk?"    | "no `statfs` or `checkDiskSpace` in `src/`"                                       | No longer: G3-06 / P4-10 added a process-wide upload concurrency cap and a `statfs`-based free-disk-space guard (`429 upload.busy`, `413 storage.boxFull`), reported without gating at `GET /api/ready`. See §5                                                                                                                                                                                                                                                                                                                                                            |
| §14, "Exhaust the heap?" | "The limiter bounds requests per minute, not concurrency ... versus `memory: 1g`" | No longer either half: G3-06 / P4-10's `uploadConcurrencyLimiter` bounds requests **in flight**, not just per minute, and `compose.yaml`'s documented limit is now `2g` — its own budget comment accounts for the decode cost a slot now holds for. The per-minute limiter (`rateLimit.ts`) still exists alongside it; the two are independent bounds, not one replacing the other                                                                                                                                                                                         |

None of these is a reachable vulnerability on its own. They matter because this document is
what the next reviewer audits against, and four of them describe a control that is not
there.

### 14.8 Express 5: what the upgrade changed on this audit's rows

`express` 4.22.3 became 5.3.0 (#93), with `router` 2.2.0, `path-to-regexp` 8.4.2,
`body-parser` 2.4.0, `send` 1.2.1 and `qs` 6.16.1. Every one of the 25 entries the tree gained
is MIT-licensed and none carries an install script; it lost 5.

- **`proxy-addr` 2.0.7 became 2.0.8**, which closes `GHSA-jqcg-44mw-7w3h` (IP spoofing through
  an IPv4-mapped IPv6 trust subnet). `npm audit --omit=dev` read one moderate and one critical
  on `main` and reads the moderate alone, `ip-address`, afterwards. It was not reachable here:
  `trust proxy` is a hop count (`TRUST_PROXY_HOPS`), never a subnet.
- **The two `qs` rows of §14.2 no longer describe the code they cite.** Express 5's default
  query parser is `simple` (`node:querystring`), so no request's query string reaches
  `qs.parse` at all; `qs` stays in the tree for the `extended` parser, which nothing sets, and
  for `express.urlencoded`, which nothing mounts. A bracketed key (`?a[b]=c`) is one flat key
  now, which a `.strict()` query schema refuses with the same `400 request.invalid`; only
  `details.fields` can differ, because an unknown key is reported at the root.
- **A double slash no longer steps round a mount.** On 4.22.3 `GET /api//site/x` was handed
  to the `/api` routers as `/site/x` and answered by a route written `/site/x` there; on
  5.3.0 it is handed `//site/x` and answers 404 (`GET /api//health` is a 404 too, where it
  used to answer the probe). A route _written_ `//site/x` still answers it, which is why the
  namespace check in `siteOperatorScope.test.ts` still reads `//` as `/`.
- **`path-to-regexp` 8 refuses to compile `( ) [ ] ? + !` and a bare `*`**, so the
  regular-expression route spellings that once reached the operator's namespace cannot be
  registered at all. What it adds is its own syntax — `{…}` optional, `\` escape, `*name`
  wildcard — which the walk refuses for the same reason it refused the old one.
- **`express.static` and `res.sendFile` apply `dotfiles` to every segment of the path**, not
  only the last: a dot-directory inside the client folder was served on Express 4 and falls
  through to the SPA shell now. The option is set explicitly in `server.ts`, and a test holds the behaviour.
- **Request bodies may now be brotli-compressed** (`Content-Encoding: br`), as gzip and deflate
  already could. The 64 kB limit applies to the inflated body for all three, and a test sends a
  compressed body that inflates past it for gzip and brotli.

### 14.9 zod 4: what the upgrade changed at the trust boundary

`zod` 3.25.76 became 4.6.5 (#52). It parses every request body, query string, path parameter
and environment variable (CLAUDE.md §3, rule 3), so the upgrade was measured and not only read:
the schemas and `env.ts` of `main`, on 3.25.76, and the migrated ones, on 4.6.5, were run over
the same 28 000 request inputs and 39 000 environment configurations and compared on accepted
or refused, on the parsed value, and on the fields named. That harness was a throwaway and is
not kept; what is kept is the tests below, each of which was shown to go red when its rule is
broken.

- **Nothing refused before is accepted now**, on either surface. The one family that went the
  other way is **a decision, not a side effect**: an integer above 2^53 − 1 (a quota, a link
  lifetime, a grant's expiry, and the seven byte and pixel settings of `env.ts`) is refused,
  because 3.25.76 rounded `9007199254740993` to `…992` and accepted it, and a quota or a size is
  no place for a number that cannot tell itself from its neighbour. On the environment side it
  is a new boot refusal: an operator who wrote `MAX_EVENT_QUOTA_BYTES=99999999999999999999` to
  mean "no limit" booted before and is told which variable to fix now. It belongs in
  `docs/UPGRADING.md` at release time.
- **Unknown keys are decided per schema.** Every body and query is `z.strictObject` (zod 3's
  `.strict()`, which zod 4 keeps only as a legacy method), and a path-parameter schema is a
  plain `z.object`, which strips. The conversion dropped the strictness of `galleryGrantQuery`
  once, which the differential run caught and `requestSchemas.test.ts` now sweeps for.
- **Two zod 4 tightenings are held where they were, because they would have narrowed the API
  without anyone choosing to.** Ids stay `z.guid()` (eight, four, four, four, twelve hexadecimal
  digits), since `z.uuid()` now demands an RFC 9562 version and refuses
  `00000000-0000-0000-0000-000000000001`. Instants keep the forms 3.25.76 read (`18:00Z`,
  `+0200`), since `z.iso.datetime()` now demands seconds and `+hh:mm`. Narrowing either is a
  one-line change that wants its own decision.
- **A refusal raised inside a `transform` stops every later check on the object in zod 4**
  unless it says `continue: true`. `env.ts` does (`refuse`), so a malformed `SMTP_URL` still
  names the missing `MAIL_FROM` in the same boot. One narrower case did change: a non-integer
  or infinite number for a numeric variable (`JOIN_CODE_LENGTH=6.5`) is now a type error, which
  stops the cross-field checks, so any other cross-field problem is named on the next boot.
- **`PUBLIC_URL` is judged as written.** zod 4's `url` check trims its input and passes the
  trimmed copy on, so the scheme check would have read a string nobody typed. A trailing
  space or tab is refused for the same reason: the URL parser drops it without a word.
- **Refusal wording.** An unknown word for a closed set is still `Expected 'off' | 'on'`, and
  no longer ends in `received '<what was typed>'`, which zod 3 appended. The messages
  `scripts/verify-image.sh` and the docs quote are written in this repository and did not move;
  zod's own wording for a number that is not one did (now `expected number, received NaN`).
- **`details.fields` names a path once**, as §1 of the API reference says. zod 4 runs a string's
  length rules on a value of the wrong type, so `name: []` is two issues for one path.
- The licence audit's lockfile schema declares `license` and `licenses` as `z.unknown().optional()`:
  since zod 4.4 a bare `z.unknown()` key must be present, and a fifth of the lockfile's packages
  state no licence.

## 15. The shared gallery — the first public read surface

Roadmap §4.1. A link the host makes after the event and sends to the guests: the
published album, full resolution, optionally behind a password, with an expiry. Every
other surface a stranger reaches shows what a projector in a room already shows; this one
hands out the originals, so it was built as a public surface from the first line. The
code is `src/application/usecases/gallery/` (the rule is `galleryAccess.ts`),
`src/interface/http/routes/galleryRoutes.ts` and `shareLinkRoutes.ts`, and the signer is
`src/infrastructure/crypto/hmacGallerySigner.ts`. The console's day-after card ("send the album to your guests")
uses the same two share-link endpoints (owner and co-host, `manageEvent`) with the same server rules and adds no route, no stored data and no surface: it keeps the
address and the message in component state only and writes nothing but a `1` flag per event id to the browser's storage. When the host ticks
"send it by e-mail to the guests who asked" (spec 45, G7), **the gallery link travels by mail to the guests' addresses** and nowhere else: it is
built in the request that makes it, written into the mails and kept nowhere (no row, no log, no audit line, no queue: hence no retry), see
[§32](#32-the-mail-to-the-guests-spec-45-adr-0030).

| Control                                              | How                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Held by                                                                                                                                                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The token is unguessable and not stored              | 32 random bytes, base64url, in the URL; the row holds its SHA-256, and a `CHECK` refuses anything that is not 64 hex characters. A fast hash is right: the secret is random, not chosen, and the lookup has to be an index seek                                                                                                                                                                                                                                            | `ShareLink.create`, migration 007, `hmacGallerySigner.test.ts`, the shared repository contract                                                                                                        |
| One answer for every dead link                       | an unknown, malformed, expired or revoked token, a link whose creator is switched off or no longer an owner or co-host, and a purged event: `404 gallery.notAvailable`, byte for byte, on every route                                                                                                                                                                                                                                                                      | `openGallery.test.ts`, `galleryRoutes.test.ts` ("one refusal, byte for byte")                                                                                                                         |
| A link lives only as long as its creator's authority | `roleFor(eventId, createdBy)` must answer a role that holds `manageEvent` (`owner` or `cohost`), read on **every** request — the same per-request rule as sessions (§2), so suspending an account or demoting an owner or a co-host ends their links at once (a co-host can also revoke the owner's link: the album is a shared decision), and re-enabling gives them back                                                                                                 | `galleryAccess.eventBehind`; ring 2 and ring 4 cases for a disabled and a demoted creator                                                                                                             |
| Only what the wall shows                             | `published`, read per request; never `pending`, `rejected` or `hidden` — narrower than the host's own ZIP                                                                                                                                                                                                                                                                                                                                                                  | `isInSharedGallery`, and a case per status at rings 2 and 4                                                                                                                                           |
| Every link expires                                   | 1–90 days, a month by default; the host cannot choose "never"                                                                                                                                                                                                                                                                                                                                                                                                              | `ShareLinkLifetime`                                                                                                                                                                                   |
| One current link per event; replacing it is atomic   | a partial unique index over unrevoked rows; `replaceCurrent` revokes and inserts in one transaction, and a refused insert leaves the old link current                                                                                                                                                                                                                                                                                                                      | migration 007, the shared repository contract (fake **and** SQLite)                                                                                                                                   |
| The password is a second factor, not a URL parameter | posted in a body, hashed by the account hasher under the account policy; after a match, an `HttpOnly`, `SameSite=Strict` cookie scoped to `/api/gallery`, holding an expiry and a MAC over the link id — never the password, never the token — for two hours or the link's remaining life                                                                                                                                                                                  | `unlockGallery.ts`, `galleryRoutes.test.ts` (cookie flags)                                                                                                                                            |
| Guessing is bounded                                  | failures only, per client (10) **and** per link (50), per quarter hour; a dead link is refused before any hash is compared, so it costs no bcrypt. Every unlock, right password or not, also spends the client's page budget (120 a minute), so knowing the password does not buy unlimited hash verifications                                                                                                                                                             | `galleryUnlockLimiters` behind `galleryLimiter`; ring 4 cases for both limits, for successes not counting, for correct passwords being bounded, and for a page-budget refusal not counting as a guess |
| Media by signed URL, never by token                  | HMAC-SHA256 over the link id, photo id, rendition and expiry, one hour, never past the link. Checked in constant time **before** any storage read; then the expiry; then the link, **now** — so revoking kills every URL at once; then the photograph, looked up in the link's own event                                                                                                                                                                                   | `getGalleryMedia.ts`; ring 4 cases for each tampered field and for another link's signature                                                                                                           |
| Domain-separated keys                                | the signing key is HKDF-derived from `SESSION_SECRET` under `eventslide/gallery/v1`, and every signed statement is length-prefixed with its purpose first, so no gallery signature verifies as another kind and nothing `express-session` signs is one                                                                                                                                                                                                                     | `hmacGallerySigner.ts`, the shared signer contract                                                                                                                                                    |
| A client that goes away leaves nothing open          | the ZIP writer hands `archiver` one entry at a time and destroys the sources it was handed when the consumer stops, the response aborts or an entry fails — an abandoned download holds one file, not one per photograph                                                                                                                                                                                                                                                   | `archiverWriter.test.ts`, `galleryArchive.test.ts`, `albumAbort.test.ts` (real archiver, real socket)                                                                                                 |
| Originals carry no coordinates                       | the download is the stored `original`, which is the ingest re-encode with EXIF, GPS, XMP and ICC dropped (§4 step 7); a clip's download is its transcode (§4.1)                                                                                                                                                                                                                                                                                                            | `sharpImageProcessor.test.ts`, and `shared-gallery.spec.ts`, which downloads through a real browser and reads the bytes                                                                               |
| Nobody indexes it, nothing leaks it                  | `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store` on every response and on the `/g/*` shell, plus `<meta name="robots">` in the page; a thumbnail is at most `private` for its grant's remaining life                                                                                                                                                                                                                        | `galleryRoutes.test.ts`, `server.test.ts`, `shared-gallery.spec.ts`                                                                                                                                   |
| A forged page cursor never reaches the repository    | cursors are sealed per link; anything else is `400 gallery.cursorInvalid` rather than the repository's own throw                                                                                                                                                                                                                                                                                                                                                           | `listGalleryPhotos.test.ts`                                                                                                                                                                           |
| The token stays out of the logs                      | every request is logged under `loggablePath`, which writes `/g/<token>` and `/api/gallery/<token>/…` as `:token`, in any letter case, since Express routes them all the same; the media URLs carry a link id and a signature and are logged as they are                                                                                                                                                                                                                    | `errorHandler.test.ts` ("never carries a gallery token")                                                                                                                                              |
| Guests are told before they upload                   | the §5.1 notice names `guestFeed` (the other guests' phones: published photos with first name and caption) and `sharedGallery` as audiences on **every** event, no setting switching either off. `sharedGallery`: the host may send the published album through a private link, which can be forwarded, until it expires or is withdrawn. Not conditioned on a live link, because a link is usually made after the guest's last upload and a closed event never asks again | `privacyNotice.test.ts`, `noticeVocabulary.test.ts`, the five `upload.noticeAudiences` tables                                                                                                         |

**A link cut in the middle of a percent-escape is answered, and says nothing.**
A token whose last character was cut in half by a chat app that truncates a link
(`/g/<token>%E2%80`) cannot be decoded, and Express refuses it when it matches the address
to a route: the link is never looked up. On the gallery's API that is one more malformed token,
the single dead-link `404 gallery.notAvailable` above, byte for byte, from the gallery router
(the invitation API does the same, `404 invitation.notFound`, from its own router; `invitationRoutes.test.ts` and `invitationUndecodablePath.test.ts` hold it); anywhere else, the pages included, it
is the error handler's `400 request.invalid`, the same for every address and no oracle for a real
token. It used to be a
`500` whose log line carried Express's own message, `Failed to decode param '<the raw
parameter>'` — the whole credential, in the error log, on a gallery, invitation or
password-reset address. The error handler and both routers answer it by the class **and** the `status: 400` the router
stamps, so a `URIError` of ours stays a bug (a 500 with its own line and stack in the log; the refusal itself
logs nothing from the error), and the error handler
sets the gallery's three headers when the address carries a credential. `malformedPath.test.ts` holds the answers and `malformedPathLogCanary.test.ts`
reads every byte the real logger and the access log write for the canonical addresses
`loggablePath` knows.

**The same address spelled another way is redacted too.** `loggablePath` matches on the path
after three normalisations, so `//g/<token>`, `/%67/<token>`, `/g/./<token>` and
`/api/%69nvitations/<token>` are logged as `/g/:token` and `/api/invitations/:token`: doubled
slashes are collapsed, a percent-escape of an unreserved character (a letter, a digit, `-._~`,
RFC 3986 section 2.3) is replaced by the character, since a decoder, a proxy or a client
library treats the two as one address, and dot segments are removed (the page routes are
wildcards, so `/g/./<token>` reaches the page; a browser resolves the dot before it sends, `curl
--path-as-is` does not). `..` is read both ways, kept and resolved, because resolved
`/g/<token>/..` has no token left to find. Any other escape (`%2F`, `%20`) is left as written.
A path with an escape cut in the middle (`%E0%A4%A`) cannot make the normalisation fail, because
it decodes one escape at a time: the address in front of the break is read as usual and its
token redacted. A path that carries no token is still logged as it came. The error handler
sets the gallery's three headers on the refusal by the same test. `errorHandler.test.ts` holds
what each spelling is logged as, and `loggablePathLogCanary.test.ts` reads every byte the real
logger and an enabled access log write for the five credential addresses in eight spellings
each.

**What it does not cover.** A spelling that no router reads as the address: a backslash
(`/g<token>`), `%2F` or `%5C` for a slash, a `;parameter` in a segment, a NUL. Express sends
every one of them to the client fallback, never to a token handler, so they matter only behind
a proxy that rewrites them into the address, and this repository configures none. A path like
that, with a cut escape after the token, is logged at debug level as it came.

**A link-preview bot learns nothing.** Messaging apps fetch a pasted URL to draw a preview.
What they get at `/g/<token>` is the SPA shell — the album is loaded by the page's script —
with `noindex` on it, so the preview is the product's generic card and nothing of the
event.

**The residuals**, also in §12: whoever holds a link without a password reads the album,
by design; a single file already downloading when the link is revoked finishes, and a
thumbnail a browser cached stays in that browser for at most its grant's hour; revoking a
link leaves the event's wall where it was — the archive's file names carry the slug, which
is the wall's address — and archiving the event is what closes that; a holder of the token
can spend the link's fifty failed attempts and lock its password prompt for fifteen
minutes, which replacing the link undoes; the rate limits are in-process, like every other
limit here (§5), and every budget is per address, so a household behind one IP shares it.

## 16. The maintainer's hosted instance

[ADR 0007](adr/0007-agpl-and-hosted-instance.md) is the decision; this section is its trust
boundary, stated as plainly as §1 states every other one.

The maintainer runs one instance of the published, unmodified image for people who cannot
self-host, with `SITE_ADMIN=on` (roadmap §10.9). Everything above this section — tenant
isolation, the site role, authorization on every route — governs what the **application**
lets an operator see. It cannot govern what the **operator** can see.

| Fact                                                                                                                             | Why it is true, and what does not change it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The single operator holds root on the VM** the instance runs on                                                                | that is what operating a server means. The site role (§2, "The site role, and what it deliberately does not grant") bounds what an authenticated **account** may do through the API; it says nothing about the person with shell access to the host underneath it                                                                                                                                                                                                                                                                                          |
| **That operator could technically read any client's media**, off the disk or out of a backup, without going through any route    | the database file and `MEDIA_ROOT` are files that root can always read (§11's `0600` and `0700` stop another account on the box, not the account that owns the box), and §11's "Backup and restore" describes no encryption of the archive, so a backup is as readable as the disk it came from                                                                                                                                                                                                                                                            |
| **No shell-session logging is in place** on the instance, and nothing in this repository (the image, `compose.yaml`) records one | so there is no independent record of whether that access was ever used, for the operator's own accountability or as evidence either way if it were disputed                                                                                                                                                                                                                                                                                                                                                                                                |
| **The invariant, "the operator never looks at a client's photograph", rests on two things, not one**                             | (1) the **application** shows no photograph bytes through any operator route: an operator is refused every event-scoped route they hold no membership for and reaches media as a member of the public (§2, `siteOperatorScope.test.ts`, `tenant-isolation.spec.ts`); (2) the operator's **written commitment** never to use the root access. The terms of use that will carry it (CGU) are **(planned)**, not yet in the repository. The second half is a promise. Nothing in this repository can make root unable to read the bytes its own kernel serves |

Two things are deliberately **not** claimed here. The operator console that would show
"shapes and sizes, not photographs" (roadmap §10.4) is **(planned)** and is not counted as
a control. And support access to a client's content is not built; if it is ever built it is
roadmap §10.6, time-boxed, announced to the client and written to a log the client can
read — a stronger guarantee than this section gives.

This is weaker than that design, deliberately. It is one person running one instance, for
free, with no contract, and the honest statement of what protects a client's privacy there
is application design plus a personal commitment, not a technical guarantee. Writing the
gap down is the point of this section. Closing it — session recording first, the cheapest
option, then moving routine backup and restore to a path that needs no interactive shell —
is future work, and nothing here claims it is done.

## 17. The audit log

Roadmap §10.8. Who changed which ceiling, and when, recorded by the application in a table that its
own code cannot rewrite by accident. The client's own view is `GET /api/client/audit` (§21); the
operator's is `GET /api/site/audit` (§22), which is unfiltered, names the account behind an operator's or a
member's act, and carries the one free-text detail the log holds, the operator's reason.

**What a row holds.** An instant, the actor (`operator`, `member`, `system` or `integration`, with
an account id for an operator or a member, and a constant label, never both, for a process or an
integration), an action, a subject (a type and an opaque id), the client it belongs to, and
`details`, a JSON object. **Never** a photograph, a caption, a guest's name, an address, a slug, a
filename or a token. That is enforced, not requested: each action declares in
`src/domain/audit/auditAction.ts` the exact keys and kinds of its `details`, the vocabulary of a
kind (`integer`, `boolean`, `instant`; the version of the terms of use, `termsVersion`: at most 32
characters of a fixed alphabet, from the box's configuration and never from a request; and the one
bounded `reason`, §22) has **no free-text member but that one**, and `AuditEntry.create` refuses an
undeclared key and a value of the wrong kind, naming where and never
what. There is deliberately **no `id` kind**: a slug, a join code and a token are strings of the same
alphabet as an id, so a kind that admitted "an id" would admit them while promising otherwise; the
first action that must name a second entity adds a kind typed to it. An account is named by its id,
never by a label, so an operator or a member may not carry one. `AuditLog.record` takes only an
`AuditEntry`, so nothing unvalidated reaches an adapter; an entry reads each property once and
stores a frozen copy of what it checked. The named tests are in `auditEntry.test.ts`,
`auditDetails.test.ts` and `auditAction.test.ts`.

**Append-only, in the database.** Migration 009 puts three triggers on `audit_log`:

| Trigger                  | Refuses                                                                                                                  | Why it is shaped that way                                                                                                                                                     |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `audit_log_no_update`    | every `UPDATE`, except `actor_user_id` going to `NULL` with the account already deleted and every other column unchanged | that one is `ON DELETE SET NULL`, the whole erasure procedure; the account-is-gone clause stops the same `UPDATE` run by hand erasing _who did it_ from a live account's rows |
| `audit_log_no_delete`    | every `DELETE`, whatever the age of the row, while `audit_prune_gate.open` is not `1`                                    | retention is the only reason a row may go                                                                                                                                     |
| `audit_log_no_overwrite` | an `INSERT` whose `seq` already exists                                                                                   | `INSERT OR REPLACE` deletes the old row without firing delete triggers (`recursive_triggers` is off), so without this it rewrites any row past the other two                  |

What this is **not**: protection against someone who can run `DROP TRIGGER` or edit the file.
Those are DDL and a disk, and a database cannot defend its own schema from its owner (§16 is the
honest statement of what the operator can do). It guards against the application, and against
mistakes, which is what the log is actually exposed to. And it is narrower than it sounds in one
place: **the gate below is an ordinary row**, so any code on the connection that names it can open
it and leave it open. What keeps that from happening is that nothing in this repository does,
which `scripts/auditPruneScope.test.ts` checks on the syntax tree. It is a guard against code that
does not know about the gate, not against code written to get round it.

**Retention.** `AUDIT_RETENTION_DAYS`: 365 by default, **never below 365**, at most 3650, refused
at boot outside that range and naming the variable. The hosted instance runs 365, the minimum.
Pruning goes through one door: `pruneAuditLog` computes the cutoff from the **injected clock** (never
SQLite's, so a row written at a fixed instant cannot become deletable as the calendar advances) and
calls `AuditLog.pruneOlderThan`, whose SQLite adapter opens the permanent `audit_prune_gate` row,
deletes, and shuts it, **inside one transaction**, so the committed state of the database always has
the gate shut. The gate is a row and not a flag because a non-`TEMP` trigger cannot read a `TEMP`
table. `scripts/auditPruneScope.test.ts` fails if any other production code names the gate, calls
`pruneOlderThan`, or reaches `pruneAuditLog`; the use case is deliberately absent from
`HttpUseCases`. The retention sweep calls it, and so does `npm run purge` (through `makeRetentionFollowUp`, the
same function), so **with `RETENTION_SWEEP_INTERVAL_MINUTES=off` a cron running the command still
prunes the audit log** (a `--dry-run` does not).

**Personal data.** None by construction, **with one exception** (G2-14). The pointer to a person,
`actor_user_id`, is an opaque id that becomes `NULL` when the account is deleted. The exception is the
operator's **reason** for a change of ceilings (§22): up to 200 characters of free text, refused if it holds
an `@` but otherwise whatever the operator wrote, in a table whose triggers refuse every `UPDATE` and every
`DELETE` outside retention. It can therefore name a person, it **cannot be erased on request** inside the
retention window (365 days at least), and it is the operator's own words about their own act and not a
client's data. The policy that keeps it harmless is the operator's: reasons about a client's size, capacity or
abuse, never about a person, and never a name. A request to erase a reason that names someone is answered by
the retention window, and by editing the operator's policy, not by the log. `client_id` has no foreign key, so
a deleted client's history outlives it.

**Write-ahead, and a known gap.** `setClientCeilings` builds and validates its entries, records them,
and only then saves the client, so a ceiling cannot move without a line saying who moved it, and an
entry the log refuses (an actor that is not an account) refuses the change. `provisionClientOwner`
(G2-18) does the same for `client.created`, which carries the whole snapshot of the ceilings a client
starts with and nothing else (no name, no address). It is **not** write-ahead in the same sense: the
entry names the client, so the client is saved first, and the entry is recorded before the invitation
is issued. A log that cannot be written removes the client and sends no mail; an invitation that then
fails removes the client but leaves its line, an intent that failed, visible, which is the lesser error
for the reason below. The gap: if the log cannot be written and the removal fails too, an empty client
with no line is left (no member, no event, no invitation) for `deleteEmptyClient` to remove. The two writes are not
one transaction: if the save fails after the entry was recorded, the log holds a line for a change
that did not happen, and the retry writes a second. That is the lesser error, and a visible one.
Closing it needs a unit-of-work port that no use case has yet. G2-20 did not wait for one: the entry that
records the acceptance of the terms rides the `InvitationAcceptance` transaction instead (see
"Invitations"), so that entry has no such gap.

**The signup lines (spec 31, ADR 0018).** Four actions belong to the reserved subject type `access_request`
(already in the `CHECK`, so no table is rebuilt) and are named `signup.*`, the one exception to
`<subject>.<something>` (`auditAction.test.ts` holds both the exception and the list). The subject is
**the request's opaque id, never its address, the space's name or the note**: those are what a stranger
typed, and they leave the database with the request (60 days at most).

| Action                       | Written by                   | Actor                          | Details          | Visible to |
| ---------------------------- | ---------------------------- | ------------------------------ | ---------------- | ---------- |
| `signup.approved`            | `approveSignup`              | operator                       | none             | operator   |
| `signup.refused`             | `refuseSignup`               | operator                       | `{notified}`     | operator   |
| `signup.expired`             | `sweepSignups`               | system                         | none             | operator   |
| `signup.dailyCeilingReached` | `requestSignup` (once a day) | system                         | `{limit}`        | operator   |
| `signup.opened`              | `confirmSignup` (mode open)  | system (`signup-confirmation`) | `{withPassword}` | operator   |

None carries a client id, so none is in a client's own trail (`GET /api/client/audit`): the person had no client
when the request was made, and the one an approval opens has `client.created` and `invitation.issued`.
`signup.approved` and `signup.refused` follow the transition they describe (the claim, or the conditional
refusal, is what makes the act happen once); a log that refuses the line fails the operator's call, and an
approved request stays approved so that a retry cannot open a second client.

## 18. The operator's overview

Roadmap §10.4 and §10.6; paid plan P3-12 and D-06. **An operator sees shapes and sizes of a
client's box, never what its guests made or typed.** `SiteOverview` is the read model the
operator's console (G2-15, §23) and API (G2-14) present: three listings — every client with its
ceilings and what it is using, one client's events, every account — returned as rows declared in
`src/domain/site/siteOverviewRows.ts`. The routes that serve it are `GET /api/site/clients`,
`/clients/:clientId/events` and `/accounts` (API.md §1), behind `requireOperator` and the second factor,
and the response-side sweep that checks what comes out of the **wire** is `siteRoutes.contentFree.test.ts`
(§22).

**What a row holds.** Ids, statuses, instants, counts and byte sizes, and few pieces of free text: a
client's **name** (`clients.name`, which the console must print to be usable), the **occasion** given on
the signup form that opened it (`signup_requests.note`, which the person wrote to the operator and the
signups page already shows, read only while the request is kept: 30 days after the account opened), an
account's **address** (`users.email`, how an operator recognises a person to disable or help) and the
version of the terms it accepted. It
never holds an event's name, slug or join code (D-06: the name is the client's data and the slug
leads to the public wall), a photograph's id, digest or caption, a guest or a guest's name, a
mission's prompt, an account's display name, a client's contact address, or a hash or a token of
any kind. The operator can no more ask this port for them than ask a function for an argument it
does not take.

**Three guards, because each watches something the others cannot.**

| Guard                                                                                                    | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The **shape** (`overviewShape.ts`, `siteOverviewRows.ts`; `siteOverviewRows.test.ts`)                    | A field is one of `id`, `instant`, `count`, `flag`, `oneOf` or `label`, and **`label` is the only kind that can carry text a person typed.** The labels are an explicit list in a test (`client.name`, `account.email`), so a third is a decision in a diff and not a column that rode along. Each row type is bound to its shape by `satisfies`, so `tsc` refuses either one gaining a member the other lacks, and a compile-time assertion refuses a content-named key (`slug`, `caption`, `joinCode`, `displayName`, `hash`…) in the types themselves.                                                                                                                                                                                                                                                                                      |
| The **query list** (`sqliteSiteOverview.ts`, `sqliteSiteOverview.queries.test.ts`)                       | Every statement is declared with the `table.column` pairs it reads, and a test compares the SQL text with the list in both directions: an undeclared read fails, a stale declaration fails, a content column (`events.name`, `events.slug`, `events.join_code`, `events.settings`, `photos.caption`, `photos.id`, `users.display_name`, any hash, digest or token) fails whichever list it is found in, a table outside `clients`, `client_members`, `events`, `photos`, `clip_jobs`, `guestbook_voices` and `users` (`guests` and `event_missions` among them) fails whether or not a list mentions it, a `*` that is not `COUNT(*)` fails, a bare `name` or `caption` is refused because which table's it is cannot be seen (an output alias of the same name does not excuse it), and a statement prepared with no entry in the list fails. |
| The **contract sweep** (`siteOverviewContract.ts`, run by the SQLite adapter **and** the in-memory fake) | A world is planted with a distinctive string in every place content could be read from, written through the real repositories, and everything the three listings return is swept at every depth: every row has exactly its declared keys of the declared kinds; no planted string appears anywhere; and every string in the output is a seeded id, a seeded label or a member of a closed set. A slug used as an `id`, or as a key, fails it.                                                                                                                                                                                                                                                                                                                                                                                                  |

The query list is a text comparison, not a parse of what SQLite plans, and the sweep sees only what
the fixture world contains: a content column added by a **future migration** is on no list until
somebody adds it, and a leak through a column the world never fills would pass the sweep. That is
the argument for the first guard being a closed vocabulary rather than a list of bad words — a new
column cannot reach a row without a field being declared for it — and for the label list being
short.

**The bytes are the admission figure.** `usedBytes` is built from `eventHoldingBytesSum` and
`clientHoldingBytesSum`, the fragments the upload paths enforce the quota with, so the number an
operator reads is the number a guest is refused against: photographs of every status plus the
staged source of every clip still waiting to be transcoded, and an event with no client counts for
nobody. `eventBytesSum.test.ts` holds this reader to it alongside the dashboard and both admissions.

**Scoped, and paged without a probe.** `clientEvents` takes the client's id first, and a cursor that
names another client's event is an empty page (not the page it would have been), so a cursor tells
the caller nothing about an event it did not ask about. A client that does not exist is `null`,
distinct from one with no event. A `limit` that is not a positive integer is a `RangeError` in both
adapters, because `LIMIT -1` is "no limit" in SQLite.

**`canOperateSite` on `GET /api/auth/me`** is the account's authority over the box, from the same
column and the same predicate `requireOperator` uses, read from storage on that request. It
grants nothing, is not part of the login response, is not reported for a disabled account, and
does not change with `SITE_ADMIN` (the console entry the SPA offers needs it and
`features.siteAdmin` both true, §23). It is named tests in `authRoutes.test.ts`.

**What this does not defend against.** It is a property of this port, not a firewall: a route
that reads `EventRepository` instead of `SiteOverview` is not caught here, and is what the response sweep
of the operator's routes (`siteRoutes.contentFree.test.ts`, §22) is for. Support access to a
client's evening is §10.6 — time-boxed, announced to the client, audited — and a different item.
Left out on purpose: an event's **expiry date**, which `PURGE_DEADLINE_SQL` computes with
`json_extract` over `events.settings`. That column is the host's whole configuration blob and is
on the content list, because a field added to it later could carry text; reading it would mean
taking it off the list for one number. The expiry arrives with a numeric source for the host's
retention.

**A cursor outlives nothing, and the wire says so** (G2-14). A page's `next` is the id of its last row, as
in `ClientRepository.list`, and that id is what `after` carries on the wire (API.md §1); an id that names
no row is an empty page. So if an account (or an event, once the retention purge deletes it) that was the
last row of the page an operator is looking at is deleted, the "next page" of that listing is empty and the
rest of it is not shown until the listing is reloaded. A cursor that carries `(createdAt, id)` would
survive, and it is a change to the port and to both adapters; it was weighed and **not made** here. The
listings are an operator's console over a handful of clients, an unknown cursor is an empty page and never
the first page again (so nothing loops), and reloading is what the console does. It is written down so that
the day a box has thousands of accounts, the decision is a decision.

## 19. The operator's second factor

Roadmap §10.1; free plan G2-13, paid plan P3-15 and D-20. The operator is the most valuable account on
a box run for other people, and the cell's operator can offboard a client — purge its albums. So the
hosted instance sets `REQUIRE_OPERATOR_2FA=true` and a dedicated `MFA_ENCRYPTION_KEY`, and a
self-hosted box keeps exactly the sign-in it had: with neither variable set the routes below are
still mounted (they answer `401`, `404 feature.unavailable` or `409` rather than the unknown-route
`404`), but no account is asked for a second factor, no gate is applied, and `GET /api/auth/me`
reports `secondFactor.available: false`. `POST /api/auth/step-up` is the one route that does
something on such a box — it stamps the session once the password is confirmed again — and
nothing reads the stamp yet.
The routes are in docs/API.md §5; this is the argument and the tests that hold it.

**What it is.** TOTP, RFC 6238: HMAC-SHA1, thirty seconds, six digits, one step of drift either way,
implemented in `domain/users/totp.ts` (the rules) and `infrastructure/crypto/nodeTotpEngine.ts` (the
HMAC) over `node:crypto`, with RFC 4648 base32 and **no new dependency**. SHA-1 is the algorithm
every authenticator app implements by default; HMAC-SHA1 is not affected by the collision attacks on
the bare hash, and the code is six digits valid for thirty seconds and spent on first use, so the
primitive is not the weak point. Ten recovery codes of 80 random bits are minted at enrolment.

| Rule                                                                                                                                                                                                                       | Held by                                                                                                                                                                                                            |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The engine yields the codes the RFCs publish                                                                                                                                                                               | `nodeTotpEngine.test.ts`: RFC 4226 Appendix D (counters 0 to 9) and RFC 6238 Appendix B (SHA-1, all six times, 8 and 6 digits)                                                                                     |
| A code is accepted for a step within one of now, **and only if later than the last step spent** — judged on the matched step, not on the clock                                                                             | `totp.test.ts` (`matchTotpStep`), `verifySecondFactor.test.ts` (a code, then the same code thirty seconds later, is refused)                                                                                       |
| The step is spent by one conditional statement, so two requests with one code cannot both pass                                                                                                                             | the repository contract (`useStep`, run on the fake **and** SQLite), `verifySecondFactor.test.ts` (two simultaneous requests: one wins)                                                                            |
| A recovery code works once, and is compared in constant time against every unspent digest                                                                                                                                  | the repository contract (`useRecoveryCode`), `verifySecondFactor.test.ts`                                                                                                                                          |
| The secret is encrypted at rest under a **dedicated** key, and a changed bit, a wrong key or a wrong version opens nothing                                                                                                 | `aesGcmMfaVault.test.ts` and the vault contract (fake and AES), migration 011's `CHECK` (a clear secret has no dots), `env.test.ts` (the key is refused if it is a signing secret, too short, or an example value) |
| Rotating `SESSION_SECRET` does not break an enrolled factor                                                                                                                                                                | `env.test.ts` (the key is independent), the vault derives its own key by HKDF                                                                                                                                      |
| `REQUIRE_OPERATOR_2FA=true` without a valid key, or without `SITE_ADMIN=on`, **refuses to boot**, naming the variable and never the value                                                                                  | `env.test.ts`                                                                                                                                                                                                      |
| The half-finished sign-in is **not a session**                                                                                                                                                                             | `secondFactorRoutes.test.ts`: after a right password, `/api/auth/me` says unauthenticated and `/api/auth/password`, `/api/site/*` and enrolment answer 401                                                         |
| It lives five minutes, five wrong codes (counted as they are tried, in memory, so codes sent together share the five and a restart starts them again), and is void if the credentials changed after the password was typed | `secondFactorRoutes.test.ts` and `verifySecondFactor.test.ts` (ten wrong codes at once: four wrong, six over), `container.test.ts` (the wiring)                                                                    |
| A distributed guesser is bounded: ten wrong attempts per account per quarter of an hour, from every address together                                                                                                       | `secondFactorRoutes.test.ts` (ten wrong, then the right code is refused 429)                                                                                                                                       |
| **A session that has not passed the factor reaches nothing under `/api/site`**, and a non-operator is told only `auth.forbidden`                                                                                           | `secondFactorRoutes.test.ts` ("the operator gate"), `secondFactorGates.test.ts` (a stamp in the future, as text, or NaN is no stamp)                                                                               |
| Enrolling ends every other session of the account, and asks the password again                                                                                                                                             | `secondFactorRoutes.test.ts` ("ends the sessions opened before it"; a wrong password enrols nothing)                                                                                                               |
| The irreversible actions need a password and a fresh code, valid five minutes                                                                                                                                              | `secondFactorGates.test.ts` (`requireStepUp`: exactly five minutes, not one millisecond more), `secondFactorRoutes.test.ts` (and a code that signed in cannot be reused to step up)                                |
| Removing a factor closes `/api/site` and ends every session                                                                                                                                                                | `secondFactorRoutes.test.ts`, `disableSecondFactor.test.ts`                                                                                                                                                        |
| **Nothing secret is logged**: not the secret, the URI, the sealed text, the key, a code, a recovery code, the password or the address                                                                                      | `secondFactorLogCanary.test.ts` runs the whole journey against a real logger, a real access log, the real engine, vault and digests, and reads every byte written                                                  |
| Enrolment, removal, regeneration and the use of a recovery code are audited, with no secret in the entry                                                                                                                   | `auditAction.test.ts`, the use-case tests, `secondFactorLogCanary.test.ts`                                                                                                                                         |
| The recovery codes stay on screen until the person says they noted them: confirming the authenticator updates the shared session in place, so no gate takes the page away                                                  | `securityEnrolment.router.test.tsx` (the page under the real router and gates), `SecurityPage.test.tsx`                                                                                                            |
| Enrolment is offered to operators only, the accounts the server accepts it from; an account that already has a factor still manages it                                                                                     | `SecurityPage.test.tsx` ("an account that does not operate the box"), `AccountMenu.test.tsx`                                                                                                                       |

**What the session carries.** `secondFactorAt` (when it passed the factor), `stepUpAt` (when it last
confirmed) and, only between the password and the code, `pendingSecondFactor`. All three are written
into the server-side store; a cookie carries none. `secondFactorAt` survives a renewal of the session
id (a password change) and is dropped when the factor is removed; `stepUpAt` never survives one. The
gate reads the stamp and not storage, unlike the site role, because it is a fact about the session
and not something an administrator changes under it: what _would_ change it — the factor removed, the
password reset — raises the credentials epoch, and `enforceSessionAge` ends the session first.

**Losing things.**

- _The phone:_ a recovery code signs in, and also confirms a step-up, which is how the factor is
  removed and a new phone enrolled. Recovery codes need no key.
- _The recovery codes as well:_ another operator resetting the factor with an audit line, or a
  command-line break-glass, per the paid plan's P3-15. **Neither exists yet**: the operator API (G2-14) has
  no route that resets another operator's factor, because the plan's table for P3-13 lists none, and the
  second is not in this item. Until they land, an operator
  who has lost both is locked out of the hosted instance's operator namespace by design, and the
  remedy is a manual one on the database (delete the row of `user_totp` — that, too, is audited
  nowhere, which is why the break-glass command is wanted).
- _The key:_ an enrolled factor can no longer be checked (`auth.secondFactorUnavailable`, logged once
  without the secret), recovery codes still sign in, and the factor can be switched off and enrolled
  again under the new key. Back the key up beside the database and elsewhere.

**Rotation of the key** is prepared and not built: `user_totp.key_version` is stored with every row
and the vault refuses a version it holds no key for, but there is one key and one version today.

**Accepted.**

- _Whoever enrols first holds the factor._ On a box that requires one, an operator who has not
  enrolled yet has a password-only session, and anyone who holds that password can enrol their own
  phone first; the epoch bump then ends the real operator's sessions and they are locked out until
  the reset by another operator or the break-glass command of the paragraph above. The hosted
  instance closes this by enrolling its operators at provisioning, before the first password is
  shared, and by the bootstrap password being a one-time rotation (`mustChangePassword`).
- _Ten wrong codes per quarter of an hour is a rate, not a proof:_ about 960 guesses a day against a
  six-digit code with three valid values in the window is roughly 0.3 % a day for someone who holds
  the password and is not noticed. The budget bounds it; the audit line and the 429s are what show it.
- _The operator's other acts are outside the gate._ `requireSecondFactor` guards `/api/site`. An
  operator is also exempt from `EVENT_CREATION=clientMembers` and from a client's ceilings
  (`createEvent`), and that exemption is reached with a session that has not passed the factor
  during the window before it enrols. G2-14 adds routes under the gate and none that widens the exemption:
  every `/api/site` route answers `403 auth.secondFactorRequired` to a session that has not passed the factor.
- _Phishing:_ a six-digit code typed into a look-alike site is relayed. TOTP is not phishing-resistant;
  WebAuthn is the plan's P9-06 and the second factor an operator can be made to hold.
- _A budget is a small denial of service:_ someone who knows an operator's password can spend the
  account's ten wrong attempts and keep the real operator from signing in for up to a quarter of an
  hour. Needing the password first is what keeps it from being a free attack, and the alternative —
  no account budget — leaves six digits guessable by a botnet.
- _`lastLoginAt` records the password._ The sign-in is committed when the password is proven (the
  hash upgrade and the reset race need it there), so an account that failed its second step still
  shows a last sign-in. Nothing reads it for authorization.
- _The audit line for an enrolment is written before the factor is confirmed_, like `disableAccount`'s
  (§17): a line for a confirmation that then lost a race is the lesser, visible error.

## 20. The operator guard

Roadmap §10.1 and §10.6; free plan G2-12, paid plan P3-14 and D-16; the argument is
[adr/0009-operator-cannot-grant-itself-access.md](adr/0009-operator-cannot-grant-itself-access.md). The
operator creates clients, invites their owners and is asked to reset a password when a client cannot
sign in. Each of those is also a way to end up holding a client's account, and from it their events.
The guard is six rules (the plan's numbering, which the tests and the code comments use), held where the
use cases are, and not in a route that might forget them.

| Rule | In one line                                                                                                                | Held by                                                                                                                                                                                                                               |
| ---- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1   | An operator's invitation into a client **with an event, a member or another live invitation** waits for one of its owners. | `inviteToClientAsOperator` (writes `requires_approval`), `approveInvitation` (the owner's consent), `makeResolveInvitation` (judged again when the link is spent)                                                                     |
| R2   | An operator's password reset is **mailed**, and nothing the operator receives holds a token or a link.                     | `issuePasswordResetForAccount` and `operatorResetPlan`, under `OPERATOR_RESET_LINKS`                                                                                                                                                  |
| R3   | Ownership of a client moves only by an owner's decision.                                                                   | Today, the one door there is: an owner invitation, which for a client with an event or a member an operator cannot make usable and a member cannot approve. The transfer itself (P9-02) is not built, and will have no operator route |
| R4   | No operator action grants an event role, opens a session for another account, or impersonates a client.                    | An operator's use cases write client invitations only; an event invitation an operator wrote is never honoured (`makeResolveInvitation`); a reset changes nothing about the account until its holder uses the link                    |
| R5   | Every action under R1 to R4 writes an audit line the client can read.                                                      | Each use case below, **before** the act it records                                                                                                                                                                                    |
| R6   | Inviting a moderator to an event stays the event owner's.                                                                  | `registerModerator`, unchanged: an operator is nobody in the event, and a client owner is no part of it either                                                                                                                        |

The rules are one named spec, `src/application/usecases/clients/operatorGuard.test.ts`, which drives the
real use cases over the in-memory fakes, one `describe` per rule. Each use case has its own file for the
finer cases (who may approve, what a refused log does, the races).

### R1: the invitation, and the owner's consent

- **The count.** `ClientRepository.countEvents` is every event of the client, in any status (a client
  with one archived wedding is not new; `sqliteClientRepository.test.ts` holds draft, live, closed and
  archived), and `countMembers` is every account in its roster, whether or not it can sign in today. An
  operator's invitation into a client with **neither** is usable at once, which is the case the operator
  has to handle alone: a customer who has just been created, whose first owner is the operator's own
  invitation. **This adds "no member" to the plan's sentence, which says "no event".** Without it the
  window stays open for every client between its owner's sign-up and its first event, and for every
  client whose events retention has purged, and an operator could raise a member to owner, or sit beside
  the customer as a second owner, with nobody's say. It costs the provisioning flow nothing.
- **And no other invitation waiting** (G2-14). `POST /api/site/clients` invites the client's first owner,
  and that invitation waits for nobody: it is the operator's one free invitation into an empty client.
  Before this clause the operator could write a second, to an address it controls, **before the customer had
  accepted the first**, accept it, and so hold an "owner" of the client whose yes is the consent R1 and R2
  are made of. The sequence was run against the routes by the review of this item: the second invitation
  was usable, its account became an owner, the customer's own link then waited for that account to approve
  it, and, with `copyLinkWithOwnerApproval`, the same account approved the operator's request for the
  customer's password-reset link, which the operator then redeemed. **An empty client admits exactly one
  live operator invitation** (`ClientRepository.countEvents`, `countMembers` and
  `AccountTokenRepository.countLiveClientInvitations`, read together); a second waits, and nobody exists to
  approve it until the first has been accepted. An address re-sent its own link is not a second invitation
  (writing the new one revokes the old), and a revoked, spent or expired invitation counts for nothing.
  Held by `operatorGuard.test.ts` (the domain's and the use cases'), `accountTokenRepositoryContract.ts`
  (fake and SQLite) and `siteRoutes.guard.test.ts` over the wire.
- **Approval.** An invitation into a client with an event or a member is written with `requires_approval`, so
  `findUsable` and the acceptance's spend refuse it until an owner of that client has approved it
  (`POST /api/client/invitations/:invitationId/approve`, API.md §6). Approving changes one column pair
  and nothing else: it does not spend the link and it creates nobody.
- **Who may approve** (`approvalVerdictFor`, one reading for both approvals): a signed-in, enabled
  **owner of that client who does not operate the box**. An operator is refused whether or not the
  client made them an owner, because an approval is the client's consent and an operator who could give
  it to their own invitation would have removed the one thing R1 stands on (`403`). A member who is not
  an owner is refused (`403`). Everything else is `404 invitation.notFound`, one answer: an unknown id,
  another client's invitation, an invitation to an event, a reset link, one already spent, revoked or
  expired, an account that is no part of the client, an operator who is no part of it. (A **disabled**
  owner with a live session never reaches the use case: `requireUser` answers `401 auth.required` first,
  and the use case's own refusal for one is the same `404`.)
- **Judged again when it is spent.** The week an invitation lives is long enough for an empty client to
  grow a member or an event, and an operator who wrote a second invitation (to themselves) in the
  meantime would be let in without anybody's say. The same is true of the count taken when it was
  written: it precedes the mail, which waits on the relay. So `makeResolveInvitation`, which the preview
  and the acceptance share, honours an unapproved client invitation only while the client **still holds
  no event and no member**, unless an owner **who still stands** approved it or wrote it. "Standing" is
  read now (`makeIsStandingOwner`): an account that can sign in, that is not an operator, and that is
  still an owner of that client. So an approval from an owner who has since left or been switched off
  is not one; an operator the client made an owner is not exempt from R1 for what they write; and **an
  author the box no longer has (`created_by` is `NULL` once the account is deleted) is not read as "the
  system"**, which would have made deleting an operator's account an approval. Otherwise it is a dead
  link, and the operator writes a new one, which now waits.
- **What the invitee sees.** The mail still goes out, and on a box with no relay the operator is still
  shown the link, with `pendingApproval: true`. The link opens nothing until approved, and answers
  exactly as every dead link does: the invitee cannot tell "waiting for an owner" from "never existed",
  and neither can a stranger holding the link.

### R2: the reset, and `OPERATOR_RESET_LINKS`

`issuePasswordResetForAccount` does one of four things, decided by `operatorResetPlan` from the mode,
whether the box can mail, and whether an owner approved this very request:

| The box can mail | `OPERATOR_RESET_LINKS`                                | What happens                                                                                                                                                                      |
| ---------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| yes              | either                                                | The link is **mailed** to the address on record. The answer is `{delivery: 'mail', expiresAt}`: no token, no link, no address.                                                    |
| no               | `mailOnly` (the default)                              | **Nothing is issued.** `409 reset.mailerRequired`. The operator cannot reset a password on a box with no relay.                                                                   |
| no               | `copyLinkWithOwnerApproval`, request not yet approved | A **request** is written (`{delivery: 'pendingApproval', approvalId}`), with no secret anywhere: the one minted for its row is dropped, so nobody can spend it, approved or not.  |
| no               | `copyLinkWithOwnerApproval`, request approved         | The operator's second call, carrying `approvalId`, spends the request **once** and issues a link, which is the only link this use case ever returns (`{delivery: 'link', link}`). |

- **`copyLinkWithOwnerApproval` weakens the invariant, and is documented as doing so.** With it, an
  operator on a box with no relay can hold a link that resets the password of an account in a client,
  after **another owner of that client** said yes. The approval is bound to its request: same operator,
  same account, unspent, unexpired (an hour, the reset's own lifetime), and **read again when it is
  redeemed**: the owner who approved it must still stand (an account that can sign in, not an operator,
  still an owner of the client), and the account must still be in exactly the one client it was given
  for. The owner who approves cannot be the account itself, and an account in no client, or in two, has
  no such approval (whose consent would it be?), so those are `409 reset.approverUnavailable` and fall
  to the mail, or to the break-glass command below. The two audit lines (`account.resetRequested`,
  `account.resetIssued {linkShown: true}`) are in the client's own log.
- **The configuration fails closed.** The two words are exact; a blank is `mailOnly`, the less
  permissive; anything else stops the boot naming the variable, so a typo is never read as the opt-in;
  and `copyLinkWithOwnerApproval` needs `SITE_ADMIN=on` (`env.test.ts`, which lists the refusal beside
  every other problem).
- **The caller is an operator, read from storage on this call.** A rule about operators that applied to
  whoever the route said was one would apply to nobody the day a route forgot the gate. A non-operator
  is `403 auth.forbidden`, and so is an operator whose account is switched off.
- **The hourly cap on one inbox is shared** with the self-service reset (`PASSWORD_RESET_MAX_REQUESTS_PER_HOUR`,
  three): however a mail was asked for, an address receives at most three an hour. A refusal is `429
reset.tooManyForAddress`.
- **A mail the relay refused is said, not hidden:** `409 reset.mailNotSent`, and still no link in the
  answer. (The self-service reset swallows it because its caller must not learn anything; this caller
  is an authenticated operator who needs to know to try again.)

### R5: the lines

| Action                   | Written by                                 | Actor                          | Details             | Visible to |
| ------------------------ | ------------------------------------------ | ------------------------------ | ------------------- | ---------- |
| `invitation.issued`      | `inviteToClientAsOperator`                 | the operator                   | `{pendingApproval}` | the client |
| `invitation.approved`    | `approveInvitation`                        | the approving owner (`member`) | none                | the client |
| `account.resetRequested` | `issuePasswordResetForAccount`, the opt-in | the operator                   | none                | the client |
| `account.resetApproved`  | `approvePasswordReset`                     | the approving owner (`member`) | none                | the client |
| `account.resetIssued`    | `issuePasswordResetForAccount`             | the operator                   | `{linkShown}`       | the client |

- **The line comes first.** Each entry is built, and so validated, and **recorded before the act it
  describes**: a reset link is saved and mailed, a request written, an approval recorded, only after
  the log took the line, so a log that refuses stops the act (the actor is not an account, an id the log
  would not name). The one exception is the invitation, whose id exists only once it is written: there
  the line follows, and **if the log refuses it the invitation is revoked again** and the failure
  propagates. A line for an act that then failed (the mail did not go) is the lesser, visible error.
- **One line per client of the account**, so that each owner finds it in their own log, and one with no
  client for an account that belongs to none.
- **No word for an address, a link or a role.** The vocabulary of `auditAction.ts` has no free-text
  kind, so these lines cannot carry them: `pendingApproval` and `linkShown` are the facts a
  client's owner reads them for. The tests plant the address, the token and the link and sweep the log.
- **The client reads them** with `GET /api/client/audit` (§21): an owner reads every line about their
  client, with no account named.

### What it does not do

- **The operator's routes are the nets under this guard, not part of it.** `POST /api/site/clients/:clientId/invitations`
  and `POST /api/site/accounts/:userId/password-reset` (G2-14, §22) call the use cases above, each of which
  re-reads the caller's site role itself. The response sweeps of that item (that no `/api/site` answer
  carries a token or a link when a mailer delivers, and that the operator and the accounts it invited get a
  stranger's answer on every event route after any mutation) are the net under a route that forgets a
  rule; this guard is the rule under a route that remembers.
- **The break-glass command of D-16 (`eventslide reset-link --user <id> --reason <text>`) is not
  built.** On a box with no relay and `mailOnly`, the one way to recover an account is, as before this
  item, replacing `users.password_hash` by hand with a bcrypt hash the operator generated, which the
  audit log does not see. That is the gap the command is for, and it is its own change: it needs a
  composition-root entry and a notification mail to the account, in five languages.
- **An owner can see what waits for an invitation, and is told of a reset request by the operator.** The list
  of invitations that wait is `GET /api/client/invitations` (§21). The owner's approval of a reset request is
  `POST /api/client/password-resets/:requestId/approve` (G2-14, API.md §6), so `copyLinkWithOwnerApproval` is
  usable end to end: the operator's request answers an id, and the operator hands it to the owner by whatever
  channel it already uses with them. **There is no list of pending reset requests for an owner to read**, as
  there is for invitations: an owner is shown an invitation's address, and a reset request is a request about
  somebody else's password, which an operator who wanted to surprise an owner would otherwise have put in front
  of them unasked. The console does not list one either (G2-15, §23): it shows the operator who made a request its id and the call that approves it, to pass on to the owner.
- **Disabling the last owner is not one of the six rules.** An operator can switch an account off
  (`disableAccount`). If that is the only owner of a client, nothing that waits for an owner can be
  approved, which is a lock and not an escalation: R1 and R2 fail closed. Who may disable whom, and the
  step-up it needs, are G2-14's.
- **Owners do not write client invitations yet.** The exemption for "an owner who still stands wrote
  it" is written and tested, and no use case lets an owner write one today, so nothing reaches it from
  the wire.
- **The check and the spend are two reads.** `acceptInvitation` judges the link (`makeResolveInvitation`),
  hashes the password, judges it again, and then `InvitationAcceptance.accept` spends it in one
  transaction that re-checks only what the link itself says (spent, revoked, expired, waiting for an
  approval it has not had). Nothing in this process yields between the last judgement and the
  transaction (SQLite is synchronous here), so there is
  no window today; the invariant rests on that, and a second writer to the same file would be the first
  thing to break it.
- **R3 has no use case to hold yet.** There is no ownership transfer to guard (P9-02); the rule is
  held at the only door that confers ownership today, an owner invitation, and is a named test there.

## 21. The client's own space

Roadmap §10.9, G2-16 / P3-17. What an account that belongs to a client reads about it: its limits
(`GET /api/me/limits`), and, for an **owner**, the log of what was done on the client
(`GET /api/client/audit`) and the invitations that wait for an approval
(`GET /api/client/invitations`). All three exist only with `SITE_ADMIN=on`; off, none is mounted and each
answers as a path nobody wrote (`siteAdminMode`-style, held by `clientSpaceRoutes.test.ts`), so a solo box
exposes nothing here and its other answers are byte-for-byte what they were.

**The audience is the client and nobody else's.** The rule is one sentence and it is held four ways:
**client A never reads client B's limits, log or invitations.**

- **No identifier the request supplies reaches a query unchecked.** `/api/me/limits` takes no parameter.
  `/api/client/audit` and `/api/client/invitations` accept a `clientId` only so that an account in several
  clients can say which, and `resolveOwnedClient` checks it against the **caller's own roster, read on this
  request**, before anything is read. A client the caller is not in is `404 client.notFound`, the answer
  for a client that does not exist, so the routes enumerate nobody.
- **The scope is in the query, not after it.** `AuditLog.list` is always handed the client the roster
  vouched for (the use case has no path to an unfiltered page), and `listAwaitingApproval` filters by
  `client_id` in the statement. A contract case holds each of them against a second client's rows.
- **Owner or nothing for the log and the approvals.** A member who is not an owner is told
  `403 client.ownerRequired`; they are in the client and know it exists. They read the limits.
- **Authority is read from storage per request** (CLAUDE.md §8), never from the session: an owner removed or
  switched off loses these three routes on their next request.

**What the log holds, and what it does not.** It holds the lines that carry the client's id: the
operator's acts on the client (ceilings, a period renewal, an invitation), the owners' own approvals, and
the reset lines, which are written once per client of the account. **Account-level lines are not in it
today**: `disableAccount` and a member's own second-factor lines are written with no client, so an owner
does not read them. `disableAccount` has no route yet; making it write one line per client, as the
reset use case does, belongs with the route that mounts it (G2-14), and the plan's "every operator
action on the client" is complete only then. `seq` and `next` are the box-wide counter, so an owner can
see gaps between their own lines: they say that other lines were written, never what or for whom.
The **details** an owner reads are checked again at the door (`readableDetails`): only numbers,
switches, instants and objects of those, whatever an older row holds.

**What a client's owner never learns from the log.** The audit presenter (`toClientAuditPageDto`) copies
field by field and drops what identifies a person: the actor is its **kind** (`operator`, `member`,
`system`, `integration`) and, for an integration, its constant label, never the account id; the id of an
**account** subject is not copied either (an invitation's and the client's own are, because the owner matches
them against their own list). The entries themselves already hold no address, slug, name, token or link: the
allow-list in `auditAction.ts` has no free-text kind (an instant, and the box's own version of its terms, are the only strings). `clientSpaceRoutes.test.ts` plants the
operator's and the owner's ids, their addresses and an event's name, slug, join code and a photograph's
caption, and sweeps every answer for them. The one place an address does appear is
`GET /api/client/invitations`, which shows an owner whom an operator wants to add to their account — that is
the consent R1 asks of them, and it reaches owners of that client only.

**What a limit says is what the box enforces.** `usage` is read the way the write paths read it: events in
every status, the period counter that never goes down, and the admission byte sum (`clientTotalBytes`). The
level of each meter (`ok`, `warning` from 90 per cent, `reached` at 100) is decided by one function
(`ceilingLevel`, whole-number arithmetic, so the line is exactly 90 per cent with no rounding in the question), and
the screens render the level they are given. The same session closes two findings of G2-05's review: the
event the host reads (`GET /api/events/:slug`) answers `quotaBytes` as the quota the uploads are **actually**
judged against (`Event.effectiveQuotaBytes`), and the join a guest reads answers `allowClips` from the
host's switch **and** the client's plan (`Event.acceptsClips`, the rule `uploadClip` refuses on). Neither
reads the clients table for an event with no client.

**What this does not do.**

- **It enforces nothing.** The banner and the suspension screen tell; the refusals are the write paths'
  (`client.ceilingReached` 409, `client.storageFull` 413, `client.suspended` 403, §5). A client whose
  limits could not be read still creates and moderates, and meets the server's refusal if a ceiling is in the way.
- **Suspension is displayed here and applied where an event is served.** `suspended` reports `clients.suspended_at`;
  what it refuses is §22 (`403 client.suspended` on a member's writes, the same 404 as an unknown event on the
  public surfaces).
- **There is no `links.upgrade`.** The call to action is "contact your operator": a link to the operator's
  published contact address when there is one, words otherwise. An upgrade address belongs to the paid plan's
  `UPGRADE_URL` (P3-18) and no box here publishes one.
- **The operator reads none of this through it.** An operator who is also a member of a client reads that
  client's space like any other member, which gives them nothing `/api/site` will not. Nothing here grants
  an operator an event, and `siteOperatorScope.test.ts` sweeps the three routes in both modes.

## 22. The operator's API

Roadmap §10.2 to §10.8; free plan G2-14, paid plan P3-13. What an operator does to a client and its owner,
and reads of the box, **without ever being shown or being given a way to reach what a client's guests made**.
The routes are in API.md §1; this is the argument and the tests that hold it. It is mounted only with
`SITE_ADMIN=on`, and with it off every path under `/api/site` is the same `404 route.notFound` as a path
nobody wrote.

**The order a request meets.** The session and the account's password-change gate (`403
auth.passwordChangeRequired`), then CSRF, then `requireOperator` (an account that does not
operate the box, a disabled operator included, is `403 auth.forbidden` and is told nothing about second
factors), then `requireSecondFactor` (`403 auth.secondFactorRequired` where the box asks for one), then, **on
every route that changes something, `requireStepUp`** (`403 auth.stepUpRequired`: five minutes, exactly), and
only then the body is read. This is **stricter than the plan's table**, which names the irreversible acts
(a ceiling, suspension, offboarding, deleting an account) and leaves opening, renaming, inviting and
resetting without. A console that has to confirm once before a session of writes is the cheaper side of that
trade, and a route that writes on a stolen session cookie is the dearer: opening a client sends a mail in the
operator's name, and a reset is the most sensitive thing it can ask of the box.

| Rule                                                                                                                                                                                                                    | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every route answers an anonymous caller 401, an ordinary account (an owner of a client included) 403, an operator who has not passed the factor 403, and a write with no fresh step-up 403 **without reading the body** | `siteRoutes.test.ts`: one table of every route, and a case that holds it equal to the route table (a route added without a row is red), with the same nine cases per write and seven per read (`SITE_ADMIN=off`, anonymous, ordinary account, switched-off operator, no factor, entitled; for a write, no step-up before the body, a lapsed one, and exactly five minutes); `siteOperatorScope.test.ts` (`OPERATOR_ROUTES`, in both modes, and the structural case that keeps every other router out of the namespace) |
| **No answer of any route carries a photograph, a caption, a guest's name, an event's name, its slug or join code, a mission's prompt, an account's display name or hash, a client's contact address or a token**        | `siteRoutes.contentFree.test.ts`: a world planted with a distinctive string in every place content is kept, **every route the namespace mounts** called (the table is held equal to the route table, in both directions), refusals included, and every answer swept **by value** (no plant, however cased) and **by shape** (every string is an id, an instant, a closed set, a code, one of the declared labels, the operator's own reason, or a link where none was mailed; every key is declared)                   |
| **Where a mailer delivers, no answer carries a token or a link**                                                                                                                                                        | the same file, with the tokens the mailer was actually handed; `siteRoutes.guard.test.ts` for invitations and resets                                                                                                                                                                                                                                                                                                                                                                                                   |
| **The operator, and an account it invited without an owner's approval, are told what a stranger is told by every event route, after every mutation**                                                                    | `siteRoutes.escalation.test.ts`: the client of a customer with an event, an account of the operator's own brought in while the client was empty (R1's one exception), then every mutation the operator can make, each followed by every event route of the box, compared route by route with an account that has no part in the client                                                                                                                                                                                 |
| The reason for a change of ceilings is mandatory, bounded, never echoed and never shown to the client                                                                                                                   | `auditReason.test.ts`, `auditAction.test.ts` (one declaration carries it), `setClientCeilings.test.ts`, `siteRoutes.clients.test.ts`                                                                                                                                                                                                                                                                                                                                                                                   |
| An operator's read model is scoped by the client in the path, and a cursor tells nothing about another client's event                                                                                                   | `siteRoutes.reads.test.ts`, `siteOverviewContract.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Nothing an operator types, in a body, a query or a path, reaches a log line                                                                                                                                             | `siteLogCanary.test.ts`: the namespace run as the operator against a real logger and a switched-on access log, with the canary values everywhere                                                                                                                                                                                                                                                                                                                                                                       |
| Each of the nine ceilings reaches the use case on its own                                                                                                                                                               | `siteRoutes.clients.test.ts`: one case per key through `PUT` and `POST` (a handler that drops a key answers 200 and writes nothing)                                                                                                                                                                                                                                                                                                                                                                                    |
| The owner's approval of a reset is the client's consent and no other's                                                                                                                                                  | `siteRoutes.guard.test.ts`, `approvePasswordReset.test.ts`, `operatorGuard.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                                                    |

**The reason.** `audit/auditReason.ts` is the one place the log holds text a person typed: a sentence of at most
200 characters, on one line, trimmed and NFC-normalised, with no control character, no line or paragraph
separator, no invisible formatting character (a right-to-left override that reorders what a reader sees, a
zero-width space) and **no `@`**. The `@` stops the slip (pasting the client's address into the box), not a
determined writer: an operator who spells an address out has been trusted with a free text field and has
chosen to misuse it, and the line that records it is theirs. `auditAction.test.ts` names the one declaration
that may use the kind, `client.ceilingsChanged`, so a second is a decision in a diff to that test. The
**client's owner is not shown it**: the client-readable view drops every string that is not an instant, so an
internal note ("a bad payer") cannot reach the person it is about by accident; the operator's view checks the
reason again at the door and drops one that is not canonical. On the hosted instance the policy is that only
non-financial reasons are admitted (the size of an event, capacity, abuse), which is a rule about the
operator's words and not one the route can check.

**Why the route tests run over SQLite.** What this suite is about is what an operator **sees** after a route
has changed something, and the operator's read model is a set of joins over six tables. A fake that kept its
own copy of the world could pass while the real statement said something else, and the content sweep is only
worth running against the statements that will run in production. `siteHarness.ts` is the whole server
(`buildServer`), the real use cases built as `src/main/usecases.ts` builds them, and the real adapters on an
in-memory database; the doubles are the clock, the mailer, the password hasher and the sign-in. Passing the
second factor and confirming a step-up are stamps written into the session store, because
`secondFactorRoutes.test.ts` drives the real flow. `container.test.ts` boots the real composition root and
walks one journey (confirm, open a client, read it back, change a ceiling with a reason, read the log), which
is what catches a use case left out of the bag the routes read.

**Suspension (roadmap §10.7).** `suspendClient` writes one column and one audit line and nothing else; every surface
that serves an event reads the client's standing **with the event** (`Event.clientSuspendedAt`, joined in the same
query that finds it, never written back), so there is no second lookup to forget and no event status to restore.
The rule has three halves, each with a mutation. **Public, anonymous and capability surfaces answer exactly what an
unknown event answers**: the join, the guest surfaces, the wall and its feed, a published photograph by slug and a
gallery link, a photograph's malformed id included (the ids are judged only after the answer is chosen), and an invitation to preview or accept, so a suspended client cannot be told from one that never existed by anyone who is not a member
(`suspension.container.test.ts` compares each with an unknown slug over the real composition root). **Members lose their writes with `403 client.suspended`, and since 3.3 their reads of photographs** (§25: the grid, the queue, the album, the top photos and the media route; they keep their account and their event's settings), because the client is entitled to know why: the
refusal is in the use cases (`requireWritable`, asked after the role by every host-side write), no longer a test on
the verb in `requireCapability`; a write route added later is held by a completeness case that names every non-GET route under
an event as a host write or a guest write (`suspension.container.test.ts`), and creating an event and approving an
operator's invitation or reset are refused in their use cases because no event route can see them. **A connection
opened before the suspension does not outlive it**: the live feed re-reads the event at every heartbeat (plan item
A-22), so a projector left running is closed within one beat and told to wait a minute rather than to retry at once. The moderation feed stays open for a suspended client's members, because it carries signals and never content; only an event that is gone or taken down ends it.
Resuming is the same column set back to null; a suspended client's guests reach their event again at once.

**Accounts and the end of an engagement (G2-14 part 3).** Four more writes, each behind the same gate and a fresh step-up
(§22 above): switch an account off and on, delete one, offboard a client. The rules each carries are held by a use case
and a mutation.

- **An operator's account is never switched off or deleted from here** (`403 account.operatorProtected`), another's or its
  own: one that could would lock the box's operators out one after another, and one that could do it to itself would lock
  the box. Taking an operator's authority away stays a change to the database.
- **Deleting an account is the one irreversible act of the API**, and exactly **two use cases** may do it:
  `deleteAccount` (an erasure request) and `finalizeOffboardedClients` (the sweep, whose `finalizeClient` step the operator's
  immediate `eraseClient` also runs, from the same file). `scripts/userDeletionScope.test.ts`
  holds the allow-list and is exercised against a third file, so widening it is a decision and not a line nobody read.
  Migration 014 indexes every foreign key that points at `users`, because deleting a row looks its children up.
- **What an account holds decides whether it may go.** One that **owns an event** (`409 account.holdsEvents`),
  **wrote media** (`409 account.holdsMedia`: the cascade would delete a photograph's row and leave its file on disk) or
  **reviewed a photograph** (`409 account.holdsReviews`: the schema refuses a host review with no reviewer, so the delete
  would abort) is refused, and so is **the only owner of a client that still has other members or an event**
  (`409 account.lastClientOwner`: operator rule R1 makes every invitation into such a client wait for an owner, so nobody
  could be added again). An album is somebody's. What an erasure does remove is the membership rows and the pointer: the
  audit lines keep their place and lose their author, which is what `ON DELETE SET NULL` is for. **What it does not
  erase**: the address is also in the account's live sessions (seven days at most) and in the invitation and reset links
  written to it (until the expiry sweep); the API says so.
- **The trail names the client.** An act on an account writes one line per client the account belongs to, carrying the
  client's id, so an owner reads that a member's account was switched off, back on or deleted; an account that belongs to
  none leaves one line with no client. The subject is the account's opaque id, a pseudonym once the account is gone.
- **Offboarding reuses the sweep and invents no deletion.** `offboardClient` closes live events, archives drafts,
  suspends the client and sets `clients.purge_after`; the purge that already existed deletes the albums, and only then
  does `finalizeOffboardedClients` (run by `retentionSweeper` after the purge, by the `system` actor labelled
  `retention-sweeper`) delete the accounts that were nothing but the client's and the client row. It **keeps** an account
  that belongs to another client, owns an event, wrote media, has a part in any event, or is an operator, and only removes
  it from this client. A client is never finalised while an event of its remains, so a purge that failed is retried before
  anything else goes. `offboarding.container.test.ts` runs the whole of it over the real stack.
- **Erasing a client at once reuses the same two steps.** `eraseClient` (`POST /api/site/clients/:clientId/erase`) is the
  offboarding with no window: it writes `client.erased` first, freezes the client with a purge date of now (so a failure half
  way leaves a client the sweep finishes, not one that looks alive), deletes each event with the sweep's own
  `deleteEventWithFiles` (row first and conditionally, then the bytes), erases the signup request that opened it, and runs
  `finalizeClient` under the operator, which also judges the accounts that had a part in its events without being members
  of the client (read before the events go). The wall remote of a live event is erased only once the event is gone. **A purge hold wins**: a client with a held event is refused (`409 client.purgeHeld`)
  before anything is written, and a hold that lands in between stops it (`500 client.eraseIncomplete`) with the held
  event's files untouched. The host mail, when the operator leaves it on, has its audience read before the accounts go and
  leaves only once everything went.
- **A feed does not outlive its account.** The moderation stream re-reads the account's place in the event at every
  heartbeat (plan item A-22), so an account switched off or deleted, or removed from the event, is told to wait and is ended
  within one beat; the wall's public feed has no account and is re-checked with the question that opened it (`Event.servesPublicWall`: the lifecycle serves the wall and the client is not suspended), so an archived event ends it as a suspension does (HTTP-M-08).
- **A person may ask for it themselves** (`POST /api/auth/account/delete`, `SITE_ADMIN=on` only): the same use case behind
  the account's own password (and its authenticator's code when it has one, through `stepUp`; rate-limited and budgeted like the second step of a sign-in, so a stolen session cannot guess its way to an erasure), recorded as `account.deleted` by the account itself. It keeps every refusal of the operator's
  route, in particular `account.holdsEvents`: a host who still owns an event is told to delete it or hand it over first.
- **Not here:** erasing media a moderator wrote, or a moderator who has reviewed photographs (the account is refused
  instead; the second needs a schema change to the review constraint), erasing the sessions and tokens that hold the
  address, and a retry order that keeps a client that fails to finalise from
  holding up later ones in the batch of twenty.

**What the routes do not do.**

- **Not every use case re-reads the caller's role.** R1's and R2's do (`inviteToClientAsOperator`,
  `issuePasswordResetForAccount`), because the rule is about operators. `provisionClientOwner`,
  `renameClient` and `setClientCeilings` take their actor from the route and rely on the router's gate, as
  every operator action did before this item. The gate is the router's by construction (`router.use`, above
  every route), and the namespace sweep fails if another router declares a path in it.
- **The window of an empty client is closed, and what is left of it.** R1 lets an operator write a usable
  invitation into a client that holds nothing, which is how the first owner is invited, and since this item
  it lets it write **one** (§20): a second waits, so the operator cannot bring in an account of its own beside
  the customer and have it approve what follows. What stays is the first invitation itself: an operator who
  opens a client **for an address it controls** has an owner it controls, which is a client of its own and
  harms nobody's evening. The escalation sweep holds the rest: that account, and the operator, are strangers
  to every event of the box.
- **A relay that refused the mail is not a mailer that delivered.** Where the box can mail and the relay
  refuses (`transient`, or any failure), `POST /api/site/clients` and `.../invitations` answer `delivery: link`
  with the link, because the owner would otherwise never receive it, exactly as for a box with no relay
  (G2-09). The operator then holds a link that opens a client's first account: **the limit ROADMAP §10.3
  states for a box with no relay applies for the length of that failure** (the inviter could accept it first).
  A reset has no such exception: a refused mail is `409 reset.mailNotSent` and still no link. Held by
  `siteRoutes.clients.test.ts` and `siteRoutes.guard.test.ts`.
- **A reset request is told to the owner by the operator**, not listed for them (§20).
- **What is not here.** Handover of an event to another account. The screens that call these routes are §23 (G2-15).

## 23. The operator's console

Roadmap §10.4; free plan G2-15, paid plan P3-16. The screens the operator's API (§22) is for: the
clients (`/admin/site`), one client (`/admin/site/clients/:clientId`), the accounts
(`/admin/site/accounts`), the takedown screen (`/admin/site/takedown`, §25) and the log (`/admin/site/audit`), under one layout with a confirmation prompt.
**Nothing in it is an authorisation.** Every request is judged by the gate of §22 on the server, and a
client that skipped every check below would meet `403` on every read. What the console owes is the other
two halves: to **offer** only what can work, and to **show** only what the operator is entitled to see.
Audience: the maintainer, on a laptop. It is the one screen in the product built around what its reader
must not see, and its introduction says so.

| Rule                                                                                                                                                                                                                                                                                                                                                  | Held by                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **The console prints the fields the API declares and nothing else**: a slug, a join code, an event's name, a caption, a display name or a contact address that rode along on an answer is not on the screen                                                                                                                                           | `ClientsPage.test.tsx`, `ClientPage.test.tsx`, `AccountsPage.test.tsx` and `AuditPage.test.tsx` each plant those strings in the answer and sweep the DOM; `operator-console.spec.ts` sweeps the real page for the slug, the join code and the name of a live event of a real client                                                                                                                                                                                                                                                                                                                                                                                                |
| **No screen of the console asks for anything outside `/api/site`**: not an event, a photograph, a gallery, a wall, a guest, a mission, a moderator or the client's own space                                                                                                                                                                          | Every screen test asserts that every method of the fake `Api` that was called is the operator's own (`site*`), the session, the box's answer, the confirmation prompt, signing out or the menu's limits (`callsOutsideTheConsole`, an allowlist: a method nobody thought to forbid is still refused); `operator-console.spec.ts` records every request the browser makes while the operator navigates and asserts none goes to `/api/events` or `/api/gallery`                                                                                                                                                                                                                     |
| **No photograph, video or canvas can be on a console screen**                                                                                                                                                                                                                                                                                         | Each screen test counts `img`, `video`, `picture`, `canvas` and `audio` in the page; the ring-6 journey counts them in the running app                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **The console is offered on two flags, and on neither alone**: the route exists only where `features.siteAdmin` is true, and is shown only to an account that says `canOperateSite`; anybody else is answered the not-found screen                                                                                                                    | `siteConsole.router.test.tsx`: the account menu entry and the address, for an operator on a box with no console, an ordinary account on a box that has one, and a signed-out visitor; each asks the server for nothing                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **A direct visit to the console's address is not "not found" while the box has not said it has one**                                                                                                                                                                                                                                                  | `siteConsole.router.test.tsx` and `aboutAnswered.test.tsx`: the route waits for `GET /api/about` on that address family only, and a failed answer is an answer, the strict one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| **A write that needs a confirmation asks for it once, and is sent again once, on a confirmation and on nothing else**: a second refusal is the answer, a person who gives up sends nothing, two writes refused together share one prompt                                                                                                              | `StepUpProvider.test.tsx`; each write of each screen has a case where the server asks and the write goes through on the confirmation; `operator-console.spec.ts` shows the second write of a session opening no prompt                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| **A session that has not passed a required second factor is shown what to do, not a screen of refusals**: sent to enrol, or asked to sign in again where the code is asked                                                                                                                                                                            | `siteConsole.router.test.tsx` ("the second factor, where the box requires one") and the second case of `operator-console.spec.ts` on a real box                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **A link the server hands back because no mail carried it is shown once, as text, and dropped when the box is closed**; where a mailer delivers there is no link on the screen because there is none in the answer                                                                                                                                    | `ClientsPage.test.tsx`, `ClientPage.test.tsx` and `AccountsPage.test.tsx`: the link appears for `delivery: link` and for a reset an owner approved, never for `mail`, and is gone after "Close"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| **A change of ceilings sends what changed, with the reason, and nothing when nothing changed**; whether a figure or a reason is acceptable is the server's, and its sentence is what is shown                                                                                                                                                         | `ceilingsForm.test.ts` (the patch), `ClientPage.test.tsx` (the reason is sent as typed and a refusal keeps the form)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **A client being wound down (a purge date is set) is offered neither suspension nor its lifting**: ending an engagement is its own act, and the freeze that came with it is part of it                                                                                                                                                                | `ClientPage.test.tsx`, `siteLabels.test.ts` (winding down outranks the suspension that came with it)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **The acts that end or suspend are said in words before they are sent, and are not offered where the server would refuse them**: switching off an account says every session ends; deleting says it answers an erasure request and is final; ending an engagement says how many days and what happens, and the console states no bound for the window | `AccountsPage.test.tsx` (an operator's account is offered neither; each act that asks a question is declined and confirmed and names the account in it, every write is asked for a step-up, each refusal is the server's sentence and reads nothing again, and no other button fires while an act is running), `offboardCopy.test.ts` (no sentence about the window names a number, and every sentence that names the purge date says "at the latest", in all five languages), `ClientPage.test.tsx` (the days typed are the days sent, a window that is not whole days is named and not sent, the server's `client.graceInvalid` is shown, no form once the engagement is ending) |

**What it does not do.**

- **It reads one client by walking the listing.** There is no route that reads a single client, so
  `/admin/site/clients/:clientId` reads `GET /api/site/clients` two hundred rows at a time until it meets the
  id. A box run for a handful of clients reads one page; a box with thousands wants the route, and that is a
  change to the operator's API and not to the screen.
- **It sorts the clients by reading them all.** The listing has one order, newest first, so any other column
  the operator sorts by makes the screen read the pages that are left, one after the other, and order them
  itself. It reads the same rows of the same route: a sort shows nothing "Voir la suite" would not.
- **It has no screen for access requests, and none for what an operator may not see.** There is no route for
  the first, and the second is §10.6: a time-boxed, announced, audited access that is a different item.
- **It offers no act on an operator's account but a reset, and no second end to an ending engagement.**
  The server refuses both (`account.operatorProtected`; an engagement that is ending keeps its first date),
  and a button that can only fail is not offered. It restates none of the rules that decide whether an
  account may be deleted (it owns an event, wrote media, reviewed a photograph, is a client's last owner):
  those are the server's, and its sentence is what the operator reads.
- **The prompt is not a defence against a stolen session cookie by itself.** The confirmation is judged by
  the server (`requireStepUp`, five minutes, `stepUpAt` in the server-side session); the dialog only collects
  it. A page that skipped the dialog would meet `403 auth.stepUpRequired` on every write.
- **The console cannot tell a client that does not exist from one that was deleted.** Both are
  "this client is not found", which is all the operator can be told (§22).

---

## 24. The host's own venue photograph (a new upload surface)

ADR 0010, decision 11. One authenticated upload per event, by the **owner**, of a photograph that the
guest's phone and the wall then paint behind the evening. It is the one file in the product that a
host (and not a guest) sends and that every guest and the public wall then receive, so it gets the
guest upload's controls and a few of its own.

| Concern             | Control                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Held by                                                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Who may write       | `requireCapability('manageEvent')`, then a per-account budget (10 an hour by default, `VENUE_PHOTO_RATE_LIMIT_PER_HOUR`), then a slot and a body deadline, then the disk guard, and only then the multipart parser: nothing is buffered for a caller who may not send it. The slot pool is the brand uploads' own (four box-wide, two per event, shared with the logo, so a host can send both at once; `429 upload.busy`), so an owner cannot spend the guests' upload slots, and a body that stalls past `UPLOAD_BODY_TIMEOUT_SECONDS` is `408 upload.timedOut`, as on the guest routes (L4). A moderator is `403`, a stranger `404`, a suspended client's owner `403 client.suspended`. | `venuePhotoRoutes.test.ts`, `brandUploadGuards.test.ts`, `eventRoutes.test.ts` (authorisation table), `suspension.container.test.ts`            |
| What the file is    | Identified by **magic bytes** in the pipeline (`detectImageFormat`); the part's filename and `Content-Type` are never read. SVG, HTML and scripts are `image.unsupportedFormat`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `magicBytes.test.ts`, `venuePhotoRoutes.test.ts`, the e2e journey                                                                               |
| Decompression bombs | `probe` reads the header first and the pixel budget (`MAX_IMAGE_PIXELS`) is applied to the declared numbers before anything is decoded; the per-file ceiling is `MAX_UPLOAD_BYTES`, cut off while streaming (`413 upload.tooLarge`).                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `setVenuePhoto.test.ts`, `venuePhotoRoutes.test.ts`                                                                                             |
| Location privacy    | A venue photograph carries the venue's **GPS position**, which is served to the public. It is rotated upright, **every metadata block stripped** and re-encoded to WebP; the upload is never stored.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `venuePhotoPipeline.test.ts`, `eventHostRoutes.container.test.ts`, the e2e journey                                                              |
| Polyglots           | The stored bytes are always the pipeline's output, 1600 px WebP, so a file that is a valid image and something else cannot survive.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | same                                                                                                                                            |
| Naming and paths    | Stored as `<eventId>/ground/<ab>/<sha256>.webp`; the name is the digest of the rendered bytes, never anything the client sent. The route parses the digest as 64 lowercase hex before it looks at anything.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `mediaLayout.test.ts`, `venuePhotoRoutes.test.ts`                                                                                               |
| Serving             | Through the application, never `express.static`. The URL names a digest and **the event's settings must name the same one**, so a replaced or removed photograph is `404` at once. Public and guests only while the event serves its wall; a moderator at any time. `nosniff`, `inline`, immutable private cache.                                                                                                                                                                                                                                                                                                                                                                          | `getVenuePhotoMedia.test.ts`, `venuePhotoRoutes.test.ts`                                                                                        |
| Tenant isolation    | The lookup is `(event, digest)` with the digest read from **this** event's settings. Another event's digest, an unknown slug, a malformed digest and a draft are the same `404 venuePhoto.notFound`: no oracle. The media store keys by event, so equal bytes in two events are two objects.                                                                                                                                                                                                                                                                                                                                                                                               | `getVenuePhotoMedia.test.ts`, `venuePhotoRoutes.test.ts`, the e2e journey                                                                       |
| Data loss           | Bytes first, row second: a failed save removes what the request wrote and never what the stored settings name; a replaced file is deleted only after the save succeeded; a removal is row first, bytes second. A leak is collected by `sweepOrphanedMedia`, which now **reads the settings**, as do the backup (it is not an "unreferenced file") and `scripts/purge.ts` (which would otherwise have deleted it). The event's purge removes the whole event directory.                                                                                                                                                                                                                     | `setVenuePhoto.test.ts`, `removeVenuePhoto.test.ts`, `sweepOrphanedMedia.test.ts`, `backupArchive.test.ts`, `eventHostRoutes.container.test.ts` |
| Client side         | `theme.groundUrl` is written into a CSS `url()`, so a client takes it only if it matches `/api/events/<slug>/venue-photo/<64 hex>`, JSON-quoted. The settings route reads `groundUrl` and ignores it (it rebuilds the theme from its five fields), so a save cannot point an event's ground at a path.                                                                                                                                                                                                                                                                                                                                                                                     | `eventTheme.test.ts`, `settingsPayload.test.ts`, `eventHostRoutes.container.test.ts`                                                            |

**Not counted against the byte quota, deliberately.** The quota protects the disk from guests and is
enforced in the transaction that inserts their photographs. This file is one per event, replaced in
place and refused above 1 MiB, so it adds at most 1 MiB per event, and counting it would let a
decoration refuse a guest's photograph. The disk guard still applies to the upload.

**Known limits.**

- The upload re-reads the event after the decode and re-encode and saves with no await between that
  read and the write, because `events.save` rewrites the whole row and the copy read at the start is
  seconds old. What remains is the ordinary window every settings write has (last writer wins, as the
  repository documents): a settings save that read just before the upload's save and writes just after
  it drops the photograph, whose file the sweep then collects.
- The shared gallery does not show the photograph.
- A projector that is already running learns of a new, replaced or removed photograph at its next
  playlist change or reload until `sameSettings` in the wall's playlist hook compares
  `theme.groundUrl` (recorded in the pull request: that hook belongs to the wall's own change).
- The 10-an-hour budget counts refused attempts too, since it runs before the parser. A host who
  retries a wrong file ten times waits for the hour; the pixel budget and the size limit bound the
  CPU, not the number of events one client owns.
- A `ground` file shares its digest-addressed name with a photograph's renditions if the same bytes
  were ever uploaded as a guest photograph, and `MediaStore.delete` removes every variant under a
  digest. Reachable only by uploading the served WebP back as a guest photo.
- A restored backup whose archive lacks a named ground file leaves the settings naming bytes that are
  gone: the route answers 404 and the page shows the grade over no photograph until the host removes it.

### 24.2 The host's logo (spec 03, a second upload surface)

The venue photograph's pipeline for a smaller file, on `PUT /events/:slug/logo`: owner only, then a
per-account budget of its own (10 an hour by default, `LOGO_RATE_LIMIT_PER_HOUR`), then the venue photograph's slot pool and body deadline (the same pool: four box-wide, two per event, `brandUploadGuards.test.ts`), then the disk guard, then the multipart parser with the
operator's `MAX_UPLOAD_BYTES` limit, the venue photograph's: a host who photographs a logo with their phone sends
several megabytes, which the 2 MiB limit of 3.21 and earlier refused. **PNG, JPEG or WebP only**, identified from the bytes; an SVG is
code and is never identified, so it is `image.unsupportedFormat`. The header's pixel count is judged
before any decode (the pixel budget, not the byte limit, bounds the CPU on the 4 GB box; the per-account budget bounds how many such
requests one account can make in an hour). The stored file is
re-encoded WebP (transparency kept), every metadata block stripped, at most 640 by 320 and **256 KiB**,
named by its digest under its own variant (`logo`). It is **not** counted against the byte quota (one file
per event, replaced in place).

| Rule                                                                                                                                                                                                                           | Where it is held                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| Serving: the URL's digest must be the one _this_ event's settings name; every refusal (unknown slug, bad digest, another event's digest, masked event, suspended client, draft for the public) is the same `404 logo.notFound` | `getEventLogoMedia.test.ts`, `logoRoutes.test.ts`, `suspension.container.test.ts`             |
| Purge hold and operator take-down: a held event refuses `PUT` and `DELETE` with `logo.saveFailed`; a masked event does not serve the file                                                                                      | `takedownSurfaces.test.ts`, `takedown.container.test.ts`                                      |
| Client side: `brand.logoUrl` is an `<img src>` only if it matches `/api/events/<slug>/logo/<64 hex>`                                                                                                                           | `brand.test.ts`, `LogoField.test.tsx`                                                         |
| Sweep, backup and purge know the settings name a second file                                                                                                                                                                   | `sweepOrphanedMedia.test.ts`, `backupArchive.test.ts`; `media.deleteEvent` removes the folder |

A settings save in flight cannot erase a logo: `updateEventSettings` reads the event again just before it
saves (`updateEventSettings.test.ts`, the race cases).

### 24.1 The host's welcome message (spec 03)

A free text the host writes (280 code points, 4 lines), shown to every holder of the join code
(join page, upload page) and to the empty wall. It is **public to that perimeter**: the settings
field says so and tells the host to put nothing private in it.

- **Untrusted text.** Cleaned by `toParagraphs` (line separators become `
` first, then invisibles and
  bidirectional controls are removed, blank lines dropped). Rendered by React as text: no markup, no
  Markdown, no link, no variable, so nothing of a guest can enter it.
- **Never fails a read.** A stored message outside today's rule is kept up to 2 000 characters and
  otherwise read as none; a cosmetic field cannot take the wall down.
- **`PATCH /settings`.** Absent leaves it alone, `null` clears it. `brand` is accepted and ignored in
  the body, so a client that sends settings back unchanged is not refused.
- **Purge hold.** Changing or clearing the text under a hold destroys the previous text, so it is
  refused with `500 eventSettings.saveFailed` (never a code naming the hold). The same text sent back,
  as the full settings form does, and every other setting still pass.
- **Operator.** Not a field of the operator's closed vocabulary, and not written to the audit.
- **Shared gallery.** `toGalleryDto` carries no `brand`.

## 25. The operator's "remove without viewing" levers

Launch review S5 (G8-03); the runbook is `retrait-sans-visualisation.md` of the infra repository. The case they exist
for is the one where the operator is told a photograph is illegal and must act **without ever opening it**: until
3.3 the only lever was suspending a whole client, which left its host reading the photographs, and the only way to
stop a purge was `RETENTION_SWEEP_INTERVAL_MINUTES=off` for every event on the box. The routes are in API.md §1.

**What the operator can do, by id.** Take one guestbook message down the same way (`POST /api/site/guestbook-entries/:entryId/take-down`, spec 01: `GuestbookRepository.locate` answers an event id and an instant and is, with the photograph's, one of the reads not scoped by event; the audit subject type `guestbook` was added by migration 023). Take one photograph down (`POST /api/site/photos/:photoId/take-down`), take a
whole event down (`/api/site/events/:eventId/take-down`), hold an event's purge (`.../purge-hold`), and undo each.
Every write has the operator gate, the second factor and a step-up (§22), a **mandatory reason** (the one bounded
free-text detail of the log, §17, now declared by these six actions as well as by a ceiling's change) and answers
**204 with no body**. **An act may write to the host** (spec 32, A4): by default the event's owners (a removal) or the client's owners and contact address (a client act) are mailed the event's or space's name, the day and a reason the operator wrote for them, with no link of its own (the reason for the host is free text, carried as the operator typed it) and **nothing of a guest or of the removed content**; the operator unticks "Prévenir l'hôte" (`notifyHost: false`) when the host must not be told, the case this section exists for, and the audit reason is never in the mail. **An announcement to the hosts** (`POST /api/site/announcements`, spec 32, A8) is the operator's own words to every owner of a client: behind the operator gate, the second factor and a step-up like every write here, bounded (a subject, a text, one https link without credentials, to any public host: the operator is trusted and has just confirmed themselves; the subject and the text lose their bidirectional and control characters), **one mail per address, never an address in copy**, the same words refused for ten minutes (a double click does not mail every host twice), spread over the day's mail ceiling, and audited as **a number** (`account.hostAnnouncementSent`: the count of accounts, never the text nor an address). The record of who was reached holds an account id and is erased 30 days after the sending ended; the text is kept 365 days as proof that hosts were told, then erased. **What it never does is hand the operator content**: the three use cases read no photograph
(`PhotoRepository.locate` answers an event id and an instant, and is the eighth method that is not scoped by
event, §3), no response carries a row, and `siteRoutes.contentFree.test.ts` sweeps all six answers with planted
content. The operator site role still grants nothing inside an event (`siteOperatorScope.test.ts` lists each route
with what it touches).

**Where the rule lives, so that no surface can forget it.**

| Lever             | Stored as                                                                                                          | Enforced at                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a photograph down | `photos.taken_down_at`, never the moderation status (a host can move that either way)                              | `PhotoRepository`: `findById`, `list` and `countsByStatus` leave the row out, so the wall, the guest feed, a gallery link, the host's grid, the queue, the album and the media route all lose it; `save` and `updateStatuses` never write it                                                                                                                                                                                                       |
| an event down     | `events.taken_down_at`, **not written by `EventRepository.save`** (the host's save of a stale copy cannot lift it) | `Event.isTakenDown`: `servesWall`, `servesPublicWall`, `acceptsUploads`, `acceptsGuests`; `requireCapability`, `authenticateGuest`, the gallery's `eventBehind`, `identifyMediaViewer` and the stream's heartbeat; `requireWritable` and `requireReadable` in the use cases; `listForUser` leaves it off the dashboard                                                                                                                             |
| a purge hold      | `events.purge_held_at`, same rule                                                                                  | `listDueForPurge` (in SQL, so the sweep never reads it), `purgeEvent` and the retention sweep (the row is deleted first, by `EventRepository.deleteUnlessHeld`, one statement that refuses a held row; the bytes only after it answered yes), `deletePhoto` and the venue photograph's replacement and removal (each refused with a failure the caller can already get, after the photograph's lookup, never a code that exists only under a hold) |

A taken-down event is **the same 404 as an unknown one**, the host's included, and the host is **not told why** (the
runbook's rule: the host may be the person concerned). So the audit lines of these six actions carry **no client id**
and are absent from the client's `GET /api/client/audit`; the operator's unfiltered view has them. The line is
recorded before the lever moves, the act is idempotent and writes one line, and a screen is told by a signal with ids
only, and **a neutral one** (`photo.deleted`, `photo.uploaded`, `event.settingsChanged`): the stream forwards a signal's type to the host and to every guest, so a dedicated type would be the warning the audit trail is careful not to give. A hold is not announced to anybody.

**A suspended client's members no longer read photographs.** Suspension used to leave them the grid, the moderation
queue, the album download, the top photos and the media route ("members keep their reads"), which is what the review
found: the host of the frozen client kept looking at the content that froze it. They are now `403 client.suspended`
there, and keep the dashboard, the settings, the counts and the audit trail. A taken-down photograph and a held event
are separate levers: the suspension still does not stop the retention clock, and the hold is what does.

**One exception, and it is the grace period (spec 22).** A client being offboarded (`clients.purge_after` set) is suspended
and told it has `graceDays` to export; the album download used to be refused for that whole window, so the window was a
countdown with no door out. `exportAllowed` (`src/domain/clients/exportAllowed.ts`) now lets the album download through
when the suspension comes with an offboarding, and only that: a suspension without one keeps the `403`, and an event the
operator took down is `404` whatever else is true, so the lever against an abuse is the take-down, never the suspension.
Named tests: `exportAllowed.test.ts` (ring 1), `exportAlbum.manifest.test.ts` (ring 2), `offboarding.container.test.ts`
(over the real composition root).

**What it does not do.**

- **The console screen shows no content either.** **Retrait** (`/admin/site/takedown`) finds an event from a slug, a join
  code, an address or an exact name through `GET /api/site/events/lookup` and a photograph from its id through
  `GET /api/site/photos/:photoId`; what comes back is ids, a status and instants, so the screen has no element that could
  print a name or load a thumbnail (`TakedownPage.test.tsx` reads the page for any media element or `src`). Each of the six
  acts opens a confirmation that says what it does and asks for a reason before the act is offered, then goes through the
  step-up like every write. The lookup is exact on purpose (a prefix of a name finds nothing) and answers at most twenty events.
- **The lookup is limited, because a join code is a bearer credential.** `GET /api/site/events/lookup` turns a slug, a join
  code or a name into an event id and a status, so an unlimited lookup from a hijacked operator session would be an oracle
  for guessing join codes and confirming which names are events. It answers `429 rate.limited` (with `Retry-After`) past
  **ten a minute per account** and **thirty a minute per client address**, two limiters with their own counters and no
  setting (`siteRoutes.lookupLimit.test.ts`, one case each). Each lookup writes one log line carrying the operator's id and
  the **length** of the query, never the query, and the reads are not in the audit log (they change nothing). The name match
  is made on an indexed folded copy (`events.name_fold`, migration 016: case, accents and blanks folded by `foldName`),
  written with every event and filled for older rows when the server starts, so a lookup is an index seek and not a scan.
- **A takedown does not delete.** The bytes stay on the disk and in the backups, for the authority that asks for them
  (runbook `csam.md` §5 and §7). The backups are not held by `purge_held_at`: `restic forget` is the runbook's step.
- **A copy already in a browser stays there.** Browsers cache media as `immutable` for a year (`Cache-Control: private, max-age=31536000, immutable`), so a device that already fetched a photograph keeps it and keeps showing it; the server cannot recall it. The wall drops it at its next read.
- **A takedown does not imply a hold.** Taking something down hides it and leaves the retention clock running; to preserve it as evidence the operator sets both. A failure to delete the bytes after a purge leaves bytes with no row, which `sweepOrphanedMedia` collects.
- **A taken-down photograph still counts** toward the event's quota and the client's bytes, and a re-upload of the same
  bytes is a duplicate of it.
- **A 3.2.x build ignores the columns** and would serve again what was taken down: going back means restoring the archive.
- **The slug of a reported address is found by `GET /api/site/events/lookup`**; the takedown routes themselves take ids.

The named tests: `operatorTakedown.test.ts` and `takedownSurfaces.test.ts` (ring 2), the two contract suites
(`photoRepositoryContract.ts`, `eventRepositoryContract.ts`, against the fake and SQLite), `siteRoutes.test.ts` (the route
table, the gate and the step-up on each of the six), `takedown.container.test.ts` (every surface, through the real
composition root) and `suspension.container.test.ts` (the host of a frozen client reads no photograph).

## 26. Saving from the feed (spec 24)

A guest keeps a photograph from "Les photos de la soirée" on their own phone, one at a time:
`GET /api/events/:slug/photos/:photoId/save` (API.md §3). It is the second place a guest reaches a
file that is not their own, after the shared gallery (§15), and **it is not a second gallery**: the
gallery is a link the host sends, in full resolution, with a ZIP, a password and an end date; this is
a guest of this event, one photograph at a time, while the evening lasts and the guest's token lives.

**The switch is not an access control, and says so.** `display` is already served to the public by the
media route (the wall's projector has no session), and the feed's response carries its address, so
`allowGuestSave` governs what the product **offers and promises** (a button, a sentence in the
notice, this route that refuses when it is off), and not what a determined script can fetch from a
public address. §12 states the exposure it sits on.

| Control                                  | How                                                                                                                                                                                                                                                                                                                                      | Held by                                                                                              |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| No full resolution                       | the rendition is a table of the domain (`GUEST_SAVE_RENDITION`: `display` for a photograph, nothing for a clip); `original` is never asked of the store                                                                                                                                                                                  | `guestSave.test.ts`, `saveGuestPhoto.test.ts`, `guestSaveRoutes.test.ts` (the size is the display's) |
| A guest of this event only               | `requireGuest` resolves the token against the event in the path; another event's token is `404 event.notFound`                                                                                                                                                                                                                           | `guestSaveRoutes.test.ts`                                                                            |
| The cookie is the key, never the address | no signature, no token in the URL: pasted elsewhere the address answers `401`; a revoked guest stops on the next request (`guest.revoked`). The cookie is `SameSite=Lax`, so a link from another site that opens the address makes a guest download one published photograph and nothing else (a `GET` that changes no state)            | `guestSaveRoutes.test.ts`, `publicRoutes.test.ts` (the cookie)                                       |
| The host's switch, on every request      | `403 save.disabled`, read from the event now and never remembered                                                                                                                                                                                                                                                                        | `saveGuestPhoto.test.ts`                                                                             |
| The event still serves its wall          | `requireGuest` deliberately ignores the lifecycle, so the use case asks `servesPublicWall`: a draft, an archived event, one the operator took down and a suspended client's are `404 event.notFound`                                                                                                                                     | `saveGuestPhoto.test.ts`                                                                             |
| No oracle                                | every refusal of a photograph is `404 photo.notFound`, identical to an unknown identifier: not published, a clip, another event's, taken down by the operator, **or the author's own photograph while it is still awaiting moderation, or any photograph before the reveal of a disposable-camera evening, the author's included (§27)** | `saveGuestPhoto.test.ts`, `guestSaveRoutes.test.ts` (the same body)                                  |
| Nothing kept                             | no table, no file, no cache (`Cache-Control: private, no-store`), no real-time signal: the route writes nothing                                                                                                                                                                                                                          | `guestSaveRoutes.test.ts` (rows, files and signals unchanged)                                        |
| A clean file name                        | `<slug>-<short digest>.jpg`, a validated slug and hex: no first name, no caption, no date                                                                                                                                                                                                                                                | `saveGuestPhoto.test.ts`                                                                             |
| Bounded                                  | the three bounds of §5                                                                                                                                                                                                                                                                                                                   | `rateLimit.test.ts`, `guestSaveRoutes.test.ts`                                                       |
| The route is not read as a rendition     | it is mounted in `guestRoutes`, before `mediaRoutes`, whose `:variant` would otherwise catch `save`                                                                                                                                                                                                                                      | `guestSaveRoutes.test.ts` ("does not fall into :variant", through the assembled server)              |
| Not in the logs                          | the access log writes the route pattern, never the identifier; the token is not in the address                                                                                                                                                                                                                                           | `logCanary.test.ts` (its sweep calls every mounted route)                                            |

**What a guest who saved a photograph cannot be made to give back.** The host's removal, a guest's own
erasure (`eraseGuestContribution`) and the operator's takedown act on the server; a copy on someone
else's phone is outside it, as a screenshot always was. The notice now says so to the guest whose photograph it
is (its `guestSave` clause, §9), and the erasure screen says so too. There is nothing to invalidate: unlike the
verified archive (§11) or the photo book, the server holds no copy.

**The service worker is not involved.** `isShellRequest` in `web/sw/serviceWorker.ts` refuses anything that is not a
same-origin `GET` outside `/api/`, and the handler then returns without `respondWith`: this route and its body are
never put in the cache, so no photograph a host removes survives there.

**Cache of what the feed displays is unchanged**: the thumbnail and the `display` of the public route keep their
`immutable` year (§12), so a phone that had already seen a photograph keeps showing it after its removal. This
section does not change that; it states it.

**Bandwidth is the real cost**, and it arrives all at once (every guest wants their photographs at the end of the
evening, from one Wi-Fi). The bounds of §5 protect the machine, not a venue's access point, and they were set
before any measurement; the gate before a release is the throughput measured on the demo album (`docs/OPERATING.md`).

## 27. The reveal gate of the disposable-camera mode (spec 23, ADR 0013)

On an evening whose host turned the mode on, **the other guests and the room read nothing of the guests' photographs until
the host reveals them**. The gate is on the event, in front of the moderation gate of each photograph: a photograph is public
when it is `published` **and** `isRevealed(reveal, now)` (the server's clock, the hour inclusive), and every public reader asks
`visibleStatuses(reveal, now)` instead of holding a constant.

- **The public readers**: the wall (and so the guests' feed, which is the wall's read), the media route for a viewer who is not
  a moderator, the guest save (§26: `saveGuestPhoto` asks the same door, and gives its author no exception), the podium, the reactions, the shared gallery (open, grid, bytes, archive). `src/main/publicReaders.guard.test.ts`
  fails on a use case that reads photographs by their visibility without asking the gate, unless it is listed with the reason
  it is a host's reader (the album ZIP, the best-of, the book, a writer).
- **Before the hour** the wall answers no photograph, no identifier, no address and no credit, `souvenirCount: null` and only an
  aggregate `readyCount` (the `published` count, no author); the media route answers somebody else's photograph as an unknown
  one; a reaction, and the counts under somebody else's
  photograph, are `404 photo.notFound`; the podium is empty; a valid gallery link opens with an empty grid and **no new
  error code** (`gallery.notAvailable` stays reserved for dead links).
- **What is not hidden, on purpose.** The guest's **own** photographs and their real status (the secret is against the others,
  not against oneself); the host's and the moderators' reads (the console is the review period); the public stream's frames,
  which carry a type and no data (so they say that something happened, not what); and the aggregates of the missions and the
  challenge, which count published photographs without naming one.
- **A malformed `reveal` refuses the read of the event** (`corrupt`), where a malformed display preference is defaulted: a gate
  that read "off" when it could not be read would publish the evening. An absent key is off (a read, no migration).
- **Revealing is an audited act** (`event.revealed`: the member, the event, its client; no hour, no count), of any moderator,
  idempotent, with an instant that is the server's. It is one way: a reveal that is done cannot be moved to the future.

Named tests: `eventRevealSettings.test.ts` (ring 1), `getWallPlaylist.reveal.test.ts`, `gallery.reveal.test.ts`,
`reactToPhoto.test.ts`, `getPhotoReactions.test.ts`, `getTopPhotos.test.ts`, `getPhotoMedia.test.ts`, `saveGuestPhoto.test.ts`, `revealEvent.test.ts` (ring 2),
`sqliteEventRepository.test.ts` and `sqlitePhotoRepository.test.ts` (ring 3), the wall, media, gallery, guest and event route
suites and `revealView.contract.test.ts` (ring 4), `container.test.ts` (the composition root over a database that predates it,
in both modes of `SITE_ADMIN`) and `suspension.container.test.ts` (a frozen client cannot reveal).

## 28. Messaging channels: Telegram (spec 27, ADR 0015)

A host can connect a Telegram group to an event: what the group's members post becomes photographs and clips of the event,
through the same pipelines, moderation and quotas as a phone. It is the first function that makes an **outbound connection
of its own**, and it holds one credential, so this section says what it does and what it refuses to.

### Outbound connections (what the box may open)

| Connection               | When                                                                                      | To                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| SMTP                     | only with `SMTP_URL` (§10, "Outgoing mail")                                               | the relay the operator named                         |
| Telegram Bot API (HTTPS) | **only with `TELEGRAM_BOT_TOKEN`**: one long poll (`getUpdates`), file downloads, replies | `TELEGRAM_API_BASE_URL` (`https://api.telegram.org`) |

With neither variable set, which is the default, the box opens none: "nothing leaves the box" stays true. There is **no
webhook**: Telegram never calls the box, so no public write endpoint is added (`docs/ROADMAP.md` refuses one). The only HTTP
surface is the host's own (`GET`/`DELETE /api/events/:slug/channels`, session and role gated).

### The token is in every URL

Telegram puts the bot's credential in the path of every call. A leaked token lets anyone act as the bot. So:

- **No Telegram URL is ever logged, put in an error, a response or a DTO.** The client (`telegramBotApi.ts`) rebuilds every
  failure as `telegram.unreachable` or `telegram.rejected` plus numbers (HTTP status, Telegram's `error_code`, a
  `retry_after`); it never keeps what the service said, and the only text it reads from a description is "file is too big".
- The configuration object carries the token and is never logged (as `mail.smtp`); the schema refuses a malformed token
  **without repeating it** (`TELEGRAM_BOT_TOKEN must look like...`).
- The token is never stored: not in a table, not in a job, not in a binding. A test seeds a real flow and searches every
  table for it.
- One token is one instance: two boxes polling with it fight (Telegram answers 409). The poller says so in words, waits the
  longest and does not stop the server. A token Telegram refuses at boot turns the function off with a warning (a restart
  tries again); a token refused later (401) ends the poller with an error.

### What is read, kept and thrown away

- **Text that is not a command is read for one thing, whether it is `/soiree`, `/oublier` or `/confidentialite`, and thrown
  away** by the adapter before it becomes a domain value: it reaches no queue, table or log. A log line about a message says a
  channel, a code or a count, never a name, a title or a number (`channelPoller.test.ts` pins it).
- **Kept**: a keyed fingerprint of the sender per event (`HMAC(key derived from GUEST_TOKEN_SECRET, channel:eventId:ref)`, so
  the same person has a different key at each event and a copy of the database holds no Telegram account number), the guest
  name (first name and initial of the last), the group's title as the host sees it, and a counter of media received.
- **Erasure**: `/oublier` is `eraseGuestContribution` plus the deletion of the sender's queued jobs; an event's purge cascades
  every table. A job cancelled while its file travels is dropped: the sender is not recreated.

### A hostile group

A group that floods is limited per sender (`UPLOAD_RATE_LIMIT_PER_MINUTE`), the queue is capped per event
(`MAX_QUEUED_CHANNEL_MEDIA_PER_EVENT`), the bot refuses a media at most once an hour per (group, sender, reason), the files
are cut at their limit as they download, and what arrives is **not trusted**: the declared size and type only decide whether a
file is worth fetching; the photograph and clip pipelines read the bytes and decide for good (magic bytes, EXIF stripped, the
same ceilings). Moderation stays the event's own mode. A join code posted in a group is the same risk as the code on any
other medium; the plan switch (`channelsAllowed`) and the host's switch (`allowTelegram`) both gate the function.

`/soiree <code>` is a join-code oracle if left alone (a real code is answered in the event's language even when the bind is
refused), so **failed binds are throttled** in the use case, in memory: 5 an hour per sender, 5 an hour per conversation and 1000
an hour for the whole bot (any failed bind counts, wrong code or a refusal that names its reason). A guess past a budget is not looked
up at all and is answered with the text of an unknown code, in no language, so a throttled guess and a wrong one look the same; a
successful bind costs nothing, and a throttled key is logged at `warn` once an hour, never with the code. The counters are lost at a
restart, which only lets a guesser start again. A flood from many accounts can still use up the bot-wide budget and delay every host's
bind for up to an hour: accepted, and visible as `channel.bindThrottled` with `scope: bot`. Test: `receiveChannelMessage.test.ts`
("not a join-code oracle").

Named tests: `telegramBotApi` and `telegramChannel` (the token absent from every error and log), `telegramUpdates` (text
dropped), `channelPoller`, `channelWorker`, `channels.container.test.ts` (no connection without a token; no token in any
table), `channelRoutes.test.ts` (another event's binding is a 404; the owner unlinks).

## 29. Browser notifications: Web Push (spec 30, lot 4, ADR 0017)

The host's Réponses page can ask their browser to say "3 nouvelles réponses". It is **off unless the operator sets `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` and `VAPID_SUBJECT`**; without them there is no sender, no listener, and the box makes no request to any push service.
It is also the **first request this box makes to an address a user supplied** (the browser's push endpoint, which reaches the box through the
host's session), which is why it is bounded on every side.

### What leaves the box

- **A count and an address, never a guest.** The message is `{ "v": 1, "type": "rsvp.new", "slug", "count" }` (the event's address, how many
  replies changed): no name, no diet, no word, no answer. It is **encrypted** to the browser (RFC 8291, `aes128gcm`, ECDH on P-256 with a
  key made for the message, HKDF-SHA-256, AES-128-GCM, one record of at most 4096 bytes), so the push service sees ciphertext, the box's
  public key and the event's origin only.
- **At most one message per event and per five minutes** (the count of what came in meanwhile is told together). Only **the owners'**
  browsers are told, with the role read on each send: a demoted or disabled account is skipped, and an event the operator took down is not told.
- **A host's own browser, only**: a subscription is the owner's, per event, at most ten browsers per account and event, and an account
  removes only its own (`DELETE` names the account).

### The SSRF guard

The endpoint is judged **twice** (when it is stored and when it is called) and the connection itself is guarded:

1. **`https` only**, no credentials, no port, no fragment, at most 2048 characters, an ASCII host name, **never an IP address literal**.
2. **The host name must be on the allowlist**: `*.push.services.mozilla.com`, `fcm.googleapis.com`, `*.notify.windows.com`, `web.push.apple.com`.
   `PUSH_ALLOWED_HOSTS` **replaces** the list (host names and `*.suffix` patterns, never an IP); a wildcard needs a label in front of
   the suffix; `fcm.googleapis.com.evil.test` and `evilfcm.googleapis.com` are not `fcm.googleapis.com`.
3. **The connection goes only to a public address**: the name is resolved by the box (`dns.lookup` with `all`), **every** address must be
   public (not loopback, private, shared, link-local such as the cloud metadata address, unique-local, multicast, reserved, documentation, the 6to4 tunnel, the special-purpose IPv6 blocks of 2001::/23 (Teredo, benchmarking, ORCHID...),
   or an IPv4 written as IPv6), and the connection uses the addresses that were checked (no second resolution to rebind). A name that
   resolves inside the network is refused at the connection.
4. **No redirect is followed** (a `3xx` is a failure), the certificate must verify, the whole exchange has a **10 second** deadline, and
   **at most 4 KB of the answer is read**.
5. **A subscription that can never work is removed**: the push service says `404` or `410`, the browser's key is not a point of the curve, or
   the endpoint no longer passes the allowlist. One that merely failed (a timeout, a 5xx, a refused signature) is kept until it has failed **five times in a row** (a delivery starts the count again), then pruned. The browsers of an account that is no longer a member or an owner of the event are removed at the next message, and with the membership when an owner revokes it.
6. **Forgotten with the credentials**: a password change, a reset and "sign out everywhere" delete every subscription of the account (§2). The console sends this browser's subscription again after a password change made in it, and when the replies page of an event it had ticked is opened. Signing in does not send it: a browser signed out by a reset or from elsewhere stays silent until that page is opened. What was ticked is kept per browser, not per account: on a browser shared by two co-hosts whose session ended without a sign-out, the second one opening that page takes over the ticked box, and can untick it.
7. **Bounded and never overlapping**: the connection uses an agent of its own (no keep-alive, no global agent), at most 50 browsers are told per message (shared round-robin between the owners, newest first), and two deliveries of one event never run at once.

### Keys and logs

- The VAPID keys come **only from the environment** (`schema.ts`, `load.ts`, `.env.example`; CLAUDE.md §3 rule 10), all three or none, the public key must
  be the private key's, and the schema never repeats a value it refused. `npm run push:keys` makes a pair and prints it once.
- **The endpoint, the keys and the message are never logged**: a line says how many browsers were told, found gone or failed, and a failure says its HTTP
  status or its error code. The log canary sweep reaches the new routes with its canary values, and `pushRoutes`, `httpPushSender` and
  `pushNotifier` tests search every captured line for the endpoint and the keys.
- A database dump holds the endpoints and keys of subscriptions: an endpoint is a capability to wake that browser (not to read anything), and goes
  with its event (`ON DELETE CASCADE`) and its account.

### What the cipher is held to

`webPushCrypto.test.ts` reproduces **the worked example of RFC 8291, appendix A, byte for byte** (the header, the ciphertext and the whole body), checks
the receiver's side recovers the text, and holds the VAPID token (ES256, the raw 64-byte signature, an audience that is the push service's origin, an
expiry within 24 hours). Named tests: `publicAddress`, `pushEndpoint` (domain), `httpPushSender` (what is refused before any request, what an answer
means, the lookup guard), `pushNotifier`, `pushRoutes`, `push.container.test.ts` (off without keys, no stored row for an internal address).

## 30. Self-service signup (spec 31, ADR 0018)

`SIGNUP` is `off` by default; then the three routes (`POST /api/signup`, `GET` and `POST /api/signup/confirm/:token`) answer `404 feature.unavailable`
and `features.signup` says `off`. With `review` or `open` they are **the box's one public door that asks for something that costs a mailbox and, in `open`,
a client**. The rules below are what holds it; each has a named test.

### A request is not an account

- **The form writes no user, no client and no password.** It writes a `signup_requests` row (`unconfirmed`) and a confirmation token (`account_tokens`,
  purpose `emailVerification`, no account). The account is born later, by the existing invitation (`provisionClientOwner`, then `acceptInvitation`), so
  every rule of an invitation (one link, seven days, five a day per address, the terms of use) applies unchanged.
- **The address is proven before anybody looks at the request**, and the link is spent only by a **POST**: the page `/signup/confirm/<token>` and its
  `GET` act on nothing, because mail scanners open links. `POST` spends the token and moves the request **in one transaction**
  (`SignupRepository.confirm`), so a second press finds nothing (`404 signup.confirmationNotFound`).
- **No link is ever returned** by an answer: the confirmation says `review`, `mail`, `held` or `signedIn`. The invitation exists only in the mail, or, with
  `signedIn`, only for the length of the request that makes and accepts it (see "A password chosen at the confirmation", below).

### The form is not an oracle

- The answer to `POST /api/signup` is `202 {status: "sent"}` for a new address, a known one, one with a request waiting, one refused in the last 30 days,
  one over its three confirmations a day, and a filled honeypot (`website`, nothing written). The admission is **one write transaction** whose branches never
  depend on whether an account exists (`decideSignupAdmission`).
- **Everything that depends on the address runs after the response**: the admission, the token and the mail are in a `completion` the response does not
  wait for (`requestSignup.test.ts`: the answer arrives while `admit` never resolves). **What is true about the time**: a caller can measure only what
  is the same for everybody, the switch, one read of the box's count of confirmation tokens issued in the last 24 hours (taken first, before the
  honeypot, so every request pays it) and the parsing of the fields. It is not a claim that the response takes no time.
- **The one exception to `sent` is `busy`**: that count has reached `SIGNUP_MAX_PER_DAY`. It is the same for everybody and says nothing about an address.
  The admission keeps the authoritative ceiling inside its transaction: a request that slips past the pre-check in a race is answered `sent`, finds the
  box busy in the completion and sends nothing. A malformed field is `400` with the domain's code: that depends on what the caller typed.
- **A resend revokes the previous link.** A second request for an address whose request is still unconfirmed, more than an hour after the first, issues a
  new link and revokes the old one (a link in an old mail stops working). It is bounded by the three confirmations a day per address and the one-hour
  silence, so a stranger cannot keep a person's link dead more than a little of the day, and cannot use it to learn anything: the answer is `sent` either way.
- Nothing the person typed, no token and no link is ever logged: a relay's refusal logs its code (`requestSignup.test.ts`).

### What bounds an open door

- **A limiter per IP and per hour** (`SIGNUP_RATE_LIMIT_PER_HOUR`, every request counts whatever the answer), **a body of 4 KB** read ahead of the global parser,
  the ordinary CSRF gate, three confirmations a day per address, and the day's ceiling.
- **Exhausting the ceiling is a denial of service on real visitors**: five addresses at ten requests an hour reach fifty confirmations, and the true visitors
  are told "come back tomorrow" until the day rolls. There is no captcha and no proof of work in v1 (ADR 0018). The parade is to see it: the first time the
  ceiling is reached in a UTC day, **one `signup.dailyCeilingReached` line** goes to the audit log (subject `access_request`, the day as its id), which
  `monitoring/` can alert on. The operator can also lower `SIGNUP` to `review` or `off` at once.
- **Mode `open` opens an account for anybody with a mailbox.** What bounds it: the day's ceiling, the `NEW_CLIENT_*` ceilings of the new client, the operator's
  existing tools (suspend, offboard), and a **disk guard** (`signupDiskAllowsOpening`): the account opens only if the media disk has at least `MIN_FREE_DISK_BYTES`
  plus 5 GB × `SIGNUP_DISK_HEADROOM_CLIENTS` (4 by default), and every other disk the box writes to (the database's) at least
  `MIN_FREE_DISK_BYTES`. The headroom does not grow with the number of clients: it **overbooks on purpose** (the free space already
  lacks what clients store, each client is capped by its `NEW_CLIENT_*` ceilings), keeping room for a few clients to fill up before
  the operator grows the disk; more of them filling up at once meet the upload guard (`MIN_FREE_DISK_BYTES`), not a full disk. Below that, or when the space cannot be read, the request waits for the operator (`held`, as `review`).
  **The guard is not atomic** (two confirmations can read the same free space and both pass); the day's ceiling bounds the race.
  If opening the account fails, the claim (`approving`) is given back and the request waits too. If the account is opened and then `finalize` fails or says no, or the
  invitation mail never left, the visitor is answered `held`, the client id (never the address) is logged and the operator is told (`waiting`): they re-issue the
  invitation from the client's page (docs/OPERATING.md). The link is never shown.
- **The operator is told at most once an hour** (`SIGNUP_NOTIFY_EMAIL`; one mail carries every count held, both kinds, with a link to the console and no address or name; the notices run after the response, and the retention sweep flushes what the hour held back; the counts live in memory, so a restart drops what was held), and a pending request
  nobody decided on is erased after 30 days.

### G8 and G8b, cancelling the party

The cancellation is the host's act (owner or co-host, CSRF, audited without content or address) and its mail has **no free text**: the subject and the body are fixed per language, with the day the party falls on, the link to the page and the stop link, so a malicious host cannot make the relay carry words to a stranger's mailbox through it. It reaches only the replies that gave an address and are yes, maybe or waitlist, re-read just before each send; it passes the same gate as every guest mail (a taken-down event, a suspended or closing client and a switched-off invitation write nothing), the per-address and per-box ceilings and the guests' daily budget, and is queued so a refusal is a delay. A cancelled party sends nothing else, and a pending back is settled when the party is cancelled again, so a guest is never told the party is on while it is cancelled. The cancelled page serves no address and no word of the host (the same as a finished party), and cancelling closes the replies; reading and erasing one's own reply stay possible. Deleting the event erases the addresses at once without any mail: the deletion dialog says so and leads to the cancellation first.

**The album link (G7) is a capability and goes by mail once.** The host's request that makes the gallery link (`mailGuests: true`, owner, CSRF, audited as `event.albumMailed` with a number) holds the plain link in a closure for the length of the sending and nowhere else: not in the ledger (rows are a reply, a kind and a key), not in a log line (`deliverGuestMail` logs a code, never an address or a link), not in a queue, so a mail the budget refuses is **not retried** and counted as unsent for that link, and the host makes another link. The ledger rows are keyed by the link's **id** (`album@<id>`, never the token), so a new link reaches every guest again; one mail per address; one round at a time per event (`409 shareLink.mailing`). The recipients are the replies that say yes or maybe and gave an address, re-read just before each send; the gate is the usual one plus the cancellation (a cancelled invitation writes nothing), with the per-address and per-box ceilings and the guests' daily budget taken by batches of ten. The mail's text is fixed per language: the link, its closing day, that a password protects it when it does (never the password), the invitation's title and venue name through `guestMailSafeLine`, and the stop link. The link reaches only the addresses guests gave for this party, which is the point of the choice; a guest who forwards it forwards what any recipient of the host's own message could. The panel's numbers (`audience`, and the round's `planned`, `sent`, `unsent`, `done`) never carry an address. The audit line (`event.albumMailed`, `planned`) is written before the mails start, on purpose, and so says what was planned.

### Tokens stay out of logs and caches

- `/signup/confirm/` and `/api/signup/confirm/` are in `TOKEN_IN_PATH` (the access log writes `:token`), `/signup/confirm/*splat` is in `TOKEN_PAGES` (`no-store`,
  `no-referrer`, `noindex`), and every answer under `/api/signup` carries the same three headers, a refusal by the body parser or the CSRF gate included.
  `signup` is in `NEVER_GUEST_PAGES` (the microphone policy). Named tests: `errorHandler.test.ts` (the path rows), `securityHeaders.test.ts`, `signupRoutes.test.ts`.

### What it keeps, and for how long

The row holds the address, the name of the space, an optional sentence and date, and the language: no IP address (the limiter keeps it in memory only).
`sweepSignups` (the retention timer and `npm run purge`) erases an unconfirmed request after 48 hours, a pending one after 30 days (one `signup.expired`
line with the request's id), a refused one 30 days after the decision, an approved one 30 days after the account opened (so the console still lists the accounts it opened, amended 13/12/2026): **60 days at most**. Erasing an account
or a client sets the row's foreign keys to `NULL`; a request still present expires on its own.

### A password chosen at the confirmation (spec 37, ADR 0021)

In `open` the confirmation page may take the visitor's name and password and open the account in the request that spends the link. What holds it, each with a
named test (`confirmSignupPassword.test.ts`, `signupRoutes.test.ts`, `issueInvitation.test.ts`):

- **No password is read before the mailbox is proven.** It travels in the POST that spends the confirmation link; `signup_requests` has no password column and an
  unconfirmed request never has one (ADR 0018 decision 1 and its rejected alternative stand).
- **It is judged before the link is spent, and the answer is the same for every address.** The name, the password and the terms are judged with the invitation's
  own rules (400, same link, nothing created, nothing hashed). A held request (disk guard, review mode, a failed provisioning) is **never hashed**; the disk
  guard is read before anything is.
- **An account is still born by `acceptInvitation`.** `issueInvitation({ proof: 'signup' })` writes the invitation with no mail and `delivery: 'mail'` (mailbox proven),
  and `confirmSignup` accepts it in the same request, so the terms, the verified stamp (`emailVerifiedAt`), the `none` site role, the welcome mail and the host notices
  are the invitation's own. **The token never leaves the use case**: not in the answer, the logs, any mail (a test searches all three).
- **The session is the invitation's.** `startSession` regenerates the session id and rotates the CSRF token; a session planted before is replaced
  (`signupRoutes.test.ts`). No answer but `signedIn` starts a session, and none carries the address. If the session cannot be started after the account was opened, the answer is `signIn` (never a 500 over a spent link) and the person signs in with the password they chose.
- **A known address learns nothing from the form, and the holder of the link learns one thing.** `POST /api/signup` stays blind. An address that already has an
  account takes the invitation by mail (the password is dropped, unhashed): the answer is `mail` rather than `signedIn`, visible only to the holder of the
  confirmation link, that is, to the mailbox. The preview says nothing of it.
- **Failures fall back to the mail.** If the acceptance fails after the client exists, a new invitation goes by mail (it revokes the unmailed one), the operator is
  told, and the answer is `mail`; if that cannot be sent either, `held`. The limiters, the 4 KB body and the CSRF gate are the route's, unchanged.

### The audit vocabulary

`signup.expired` and `signup.dailyCeilingReached`, subject `access_request`, no detail (and `signup.opened`, spec 37, whose one detail is the switch `withPassword`) (the vocabulary of `AUDIT_ACTIONS` has no free text, and the address is
never a subject id). The operator's decisions (`signup.approved`, `signup.refused`) arrive with the operator's console.

### The "Create your wall" line and the origin of a request (17/12)

- **The origin is a closed enum** (`gallery`, `invitation`, `feed`), validated in the schema and again in the domain; anything else is dropped, so the field can carry
  neither a token nor an event. It is never a free string stored or echoed (`signupRoutes.test.ts`, `signupRequest.test.ts`).
- **No identifier crosses to `/signup`.** The link is built from a constant (`/signup?from=gallery`), never from the slug, a token or a join code, and the origin is read once
  and held in memory (no `localStorage`, `sessionStorage` or cookie). The album and invitation links open a tab of their own with `noopener noreferrer`: both pages
  already send `Referrer-Policy: no-referrer`, and a gallery address is a capability. The feed follows in the same tab, as the site footer does.
- **The counters hold no personal data** (`signup_origin_counts`: a day, an origin, two integers) and are **not** erased by `eraseClient` or the 60-day sweep: that is
  why they exist apart from the requests. They cannot be joined back to a person.
- **The site page is a free key, kept to its shape.** `page` (`/signup?page=guides-mur-photo-mariage`, from the showcase site) is not a closed list, because the site grows, so it is held to `^[a-z0-9]+(?:-[a-z0-9]+)*$` and 80 characters in the schema and again in the domain, and dropped otherwise (never a `400`). The site's links only ever carry the address of one of its own public pages, never an event, a slug, a token or a guest, but the server checks the **shape, not the provenance**: anyone can post a well-formed key of their own, so the operator's list may show a stray one (it is shown as text, never as a link). The counters it feeds (`signup_site_page_counts`: a day, a page, two integers) gain at most as many rows a day as the confirmation rate limit allows; there is no sweep on them, and a stray key is purged with a `DELETE` on that table. Same rules as the origin counters: not erased by `eraseClient` or the sweep, and the key is not tied to a person.
- **The line is never on the wall, the upload page or the join screen**, and a payload carrying `signupInvite` does not make them render it (`WallPage.signupLine.test.tsx`).

## 31. The rehearsal: "Tester mon événement" (spec 38, ADR 0022)

The host's rehearsal puts a **real photograph, sent by the real path, into the evening's own tables for at most twenty minutes**. It is the one place where
a row of `photos` and a row of `guests` are not the evening's, so the rules below are what keep it from ever leaving. Each has a named test.

### Its key is narrow

- **One key per session**: 256 bits from the box's secret-token source (the same `SecretTokens` as an account link), **only its SHA-256 is stored**
  (`event_preparation.test_token_hash`) and the key is answered once, in `POST …/preparation/test`. It is compared in constant time, valid for **the event that
  issued it**, for **twenty minutes** (the session ends **at** its expiry), for **one arrival and one photograph**. It grants **no read access**.
- **The rehearsal's guest has its own cookie, `es_guest_test`** (twenty minutes at most, same flags), read only by the rehearsal's upload; `es_guest` is never overwritten, so a real guest who rehearses keeps their identity, and the test cookie names nobody anywhere else.
- **A refusal is the same `404 event.notFound` as an unknown code for a draft** (no oracle on which codes are drafts), and `410 preparation.testTokenInvalid` for a live event (public anyway): wrong, empty, longer than any key the box mints (refused before it is hashed), expired,
  another event's, already used, or a box with no rehearsal wired. The link is the host's own and carries a secret only they could give, so nothing is enumerated.
  An event that is `closed`, `archived`, suspended or taken down is the usual `404`.
- **On the phone the key waits in the tab, and nowhere else** (spec 54, 1.3). It leaves the address as soon as the test page has read it, and a copy stays in
  `sessionStorage` so that a reload does not end the test. It is erased as soon as the photograph is sent, or after twenty minutes (`testKeyStore`); never
  `localStorage` or a cookie.
- **The door is named in the domain** (`acceptsTestGuest`, `acceptsTestUpload`: a draft and a live event, never a closed or archived one). `acceptsGuests` and
  `acceptsUploads` are unchanged, and a key is **no way round a suspended client or an event the operator took down** (`isReachable`).
- **The rehearsal's guest stands for itself on the upload and nowhere else.** `requireGuest` takes `allowTest` only on `POST …/photos`; every other guest route
  answers its token as one that names nobody (`401 guestToken.malformed`), so it cannot write a guestbook message, react or read a feed.

### The exclusion is the rule, and the readers that see it are a closed list

- `photos.is_test` and `guests.is_test` (migration 045). **Every reader excludes the rehearsal by default**: the repositories' `findById`, `list`, the counts, the byte sums,
  the statistics, the dashboard, the quota and the cap. The only ways to see it are an explicit option (`includeTest`, `tests: 'include' | 'only'`) or a statement
  carrying the comment `is_test: voulu`.
- **`src/main/testPhotos.guard.test.ts` is the proof.** It reads every statement of `src/infrastructure/db/` and fails on any that reads `photos` or `guests` without saying
  what it does with `is_test`; it fails on any file outside its closed list that writes the opt-in (the wall, the queue and its actions, the media of the wall,
  the guide's reader, the guest's own identity, the erasures); and its own test shows it bites on a reader that forgot. A new reader that forgets breaks the build.
- **The list, with its reasons**: (a) the room's wall and the bytes it asks for; (b) the moderation queue and the host's decision, marked `isTest`, counted in no counter;
  (c) the guide that follows the rehearsal; (d) the erasures (`listTestPhotos` also finds a photograph the operator took down).
  A **guest's feed never sees it**: `GET …/wall` excludes it **by default**, and only a projector asking `audience=room` reads it. A draft is no feed's.
- **The bus does not announce it**: a test photograph publishes `preparation.testChanged` and never `photo.uploaded` or `photo.moderated`. No subscriber that exists
  (push, the host's mail, Telegram, statistics, the book, the archive) knows the type, so none can handle it by omission (`pushNotifier.test.ts`).
- **The unique index on `(event_id, content_hash)` is partial** (`is_test = 0`): a rehearsal photograph taken from a file a real guest also sent cannot collide
  with it, and no real guest is ever told their photograph is a duplicate of a test.

### It is erased on every path, and what a backup holds

- The host confirms or abandons; the session expires; the event opens, closes or is archived (**before** the row moves, so a real guest never finds it on a live wall);
  a new session starts; the host erases that guest (`eraseGuestContribution` covers the rehearsal's rows); the event is purged (cascade); and a sweep every minute
  and **once at start-up, immediately** erases what no open session names (a crash between the end of a session and its erasure, a restored backup).
- Zero row of `photos`, `guests` and `reactions` and zero file is left, **including a file written the same second** (`guardPosterOnly`) and a photograph
  the operator took down. The dated fact that the wall served it (`test_wall_served_at`) is kept: it is a date, not a photograph.
- **The worst time a test photograph is in the database is twenty minutes plus one tick of the sweep.** A backup taken in that window holds it, and the first
  start-up after a restore erases it. `rehearsal.container.test.ts` proves every path above against a real SQLite file, a real `sharp` and the real HTTP surface.

### The wall of a draft

A draft's wall is served in **preparation mode** (its stream and its media too): the rehearsal's photograph alone, none of the evening's other content (missions,
guestbook, challenge, announcements, souvenir counts), with the same suspension and take-down answers as any wall, **and only while a rehearsal is open** (else the same 404 as an
unknown event, so drafts cannot be enumerated). It exposes the event's name and look, its join code and link (spec 54, 1.1: the
empty wall of a draft is the welcome wall; the code joins nothing until the host opens the evening, and the live wall of the same address shows it anyway), and no
photograph but the rehearsal's and no guest's name.

## 32. The mail to the guests (spec 45, ADR 0030)

A guest may give an e-mail address with a reply (`GUEST_MAILS=on`, off by default). This is a new piece of personal data and a new unauthenticated write.

### The address is the guest's, never the host's

- **Stored once, beside the reply** (`guest_rsvp_contacts`, migration 052, `ON DELETE CASCADE` from the reply), erased with the reply, by the guest's own change or stop, by the retention sweep and by the erasure of the client.
  No other table holds it. The ledger of the mails sent (`guest_mail_notices`) and the counters (`guest_mail_throttle`) key on a **digest** of the address (`addressKey`), never the address.
- **No reader gives it back.** The host's list says `hasMail` and a count; a guest's own reply says it masked (`a***@domaine.fr`); a mail goes to the address read at send time.
  **The masked form is visible to every holder of the reply's link**: the reply's own token, and, for a household, the household's link, which several people may hold (a family, a shared phone). It shows the first character of the local part and the domain, nothing more; a one-character local part shows `*@domaine.fr`, so the first character is never the whole of it. A household's link is a shared secret and the mask is its reader's hint, not a secret from them.
  The reply's DTOs, the CSV exports, the audit log and every log line are tested not to contain it (`guestMail*` tests, the log canary in `guestRsvpPublicRoutes.test.ts`).
- **An address is a thing a stranger can type**, so the mail is a service to the guest and not a way to write to someone: one receipt per address per day, ten mails per address
  per day, a ceiling per event and per box (`GUEST_MAIL_MAX_PER_DAY`), three changes of address per reply per day, and the honeypot is answered like a real reply while writing and sending nothing.

### `POST /api/i/mail-stop/:stopToken`: an unauthenticated route out of the CSRF gate, on purpose

A mail client posts the one-click unsubscribe by itself, with no cookie and no CSRF token (RFC 8058), so the route is mounted **ahead of** the global `requireCsrfToken` (`server.ts`;
the CSRF coverage test lists it among its few exceptions). What bounds it: the credential is the stop token (minted by the box, stored in clear in the row it erases, 128 bits at least);
it can **only erase one address**, so a forged call harms nobody; it answers `204` for every token so it is no oracle; it has its own IP limiter and a 1 KB form parser of its own;
a `GET` of the path does nothing, and the link a guest opens from the mail is a page that asks before it posts.

### G2, "Recevoir mon lien": no oracle, and nobody is locked out by a stranger

`POST /api/i/:token/rsvp/recover` answers `202` with the same body for every address, and the lookup, the counters and the send run in a completion nobody awaits, so the answer reveals neither
whether an address is on file nor, by its timing, anything about it. The recovery token is 256 random bits, stored only as its SHA-256, valid an hour, opened once (one transaction consumes the link **and** replaces the reply's token,
so two taps cannot both win and a reply that is gone consumes nothing), and bound to the event. **Asking never changes what the guest holds**: the reply's token is replaced only when a link is opened. Links live in
`guest_recover_links` (migration 053), up to three per reply, the oldest dropped: each is armed just before the relay is asked (so a mailed link is always armed) and taken back, alone, if the relay refuses, so a
second request never kills a link still valid and a stranger who spends the address's three daily recovery mails cannot kill a link already sent. A changed, erased or stopped address and an erased reply take their links. What a stranger can do (accepted, spec 45 § 7) is use up those three mails for
an address for a day; the guest can still ask the host. **Accepted risk:** anyone who knows an address can spend its three recovery mails of the day, and the page tells that person "on its way" while nothing leaves
(the counters refuse silently, as they must, or the answer would tell whether an address is on file); the guest whose mails were spent sees "on its way" too and waits for a mail that does not come until the next UTC day. The request has its own per-address
limiter (`GUEST_RECOVER_PER_IP_PER_MINUTE`, 10 a minute, apart from the replies' write budget), which bounds how fast one client can try addresses, not how many mails a known address can lose. The honeypot sends nothing. A household's reply gets the household's own link: the secret its holders already share.

### Tokens stay out of logs

The stop token travels in the path of the unauthenticated route (a mail client has nothing else to send), so the access log and the error handler name the route, not the path:
`/api/i/mail-stop/:token` (`loggablePath`, pinned in `errorHandler.test.ts`), like the gallery and invitation tokens. In the page link it travels in the fragment (`#s=`), which no server sees, and
is removed from the address bar on arrival. A reply's link keeps its own `#r=` fragment. No mail body, subject or address is logged: a failed send logs the error's name only.

## 33. Duplicating an event

`POST /api/events/:slug/duplicate` reads one event's settings, files and rows and writes them into another, so it is held to these rules, each with a test
(`duplicateEvent.test.ts`, `duplicateEvent.container.test.ts`, `eventRoutes.test.ts`).

- **The owner's alone.** `canDuplicateEvent` is `role === 'owner'`, a grant of its own that widening `manage` does not widen: the copy makes the caller the owner
  of a new event in **their** client, and a co-host is not a member of the owner's. A stranger gets the unknown-event 404 (same body), a moderator 403.
- **The order is fixed**: the source is read, the role is required, the take-down and the suspension are checked, and only then is anything copied, so a refusal
  has written nothing.
- **The copy lands in the caller's client**, the source's when it has one: the ceilings, the policy and the per-hour limit are `createEvent`'s, not a copy of them.
- **Media is scoped to the new event.** Logo and venue-photo bytes are copied under the **new** event's directory before its settings name them; the copy never
  holds a path into the source's, so deleting either event cannot touch the other.
- **What a guest or a third party holds does not travel**: no photograph, guest, token, share link, moderator, invitation recipient or Telegram connection, and the
  invitation is created switched off with a new token.
- **All or nothing.** A failure after the event row exists removes the row and the media directory and answers `500 event.duplicateFailed`. The attempt still
  spends one slot of the account's hourly creation allowance.
