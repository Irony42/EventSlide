# ADR 0021 — Signup in one mail: the password is chosen on the page that proves the mailbox, and the invitation is made and accepted in that request

## Status

Accepted (2026-12-01). Amends [ADR 0018](0018-self-service-signup.md): decisions 1 and 3, and what `delivery: 'mail'`
means.

## Date

2026-12-01

## Context

In `SIGNUP=open` an account costs the visitor **two mails**: the link "Confirm my address", then, after the press, an
invitation whose link lets them choose a password (ADR 0018, decisions 1 to 3). If the second mail is late or lands in
the spam folder, the person gives up. The goal is one mail: the address is proven when the person presses the button,
they choose their password **on that same page**, and they land in their space, signed in.

ADR 0018 rejected one thing that looks like this: a password typed **in the first form**, for an address nobody has
proven, which means an unverified account and a "verified" gate to put on every sign-in path. That is not what is
proposed here. The password travels in the request that spends the confirmation link, so it is read only **after** the
mailbox is proven; no `users` row exists before that; and the account is still born by `acceptInvitation`.

## Decision

1. **The confirmation page may choose the password, and then the account opens in the same request.** In mode `open`,
   when the disk guard is satisfied, the page of `/signup/confirm/:token` shows a name and a password. Pressing the
   button spends the link, opens the client and accepts the owner's invitation **inside that one request**, signs the
   person in (a fresh session and CSRF token, like an accepted invitation) and answers `next: 'signedIn'`. The body of
   `POST /api/signup/confirm/:token` is optional: without it nothing changes (the invitation goes by mail).
2. **A password is read only after the mailbox is proven, judged before the link is spent, and hashed after.** The name,
   the password and the terms are judged with the invitation's own rules (`AccountName`, `Password.create` with
   `passwordContextFor`) before anything is spent: a refusal is a 400 and the same link still works. The hash (~250 ms)
   happens inside `acceptInvitation`, outside any transaction. The disk guard is read **before** anything is hashed: a
   held request keeps no password. `signup_requests` still has no password column, and an unconfirmed request still has
   none.
3. **A signup invitation is made with no mail and consumed in the request.** `issueInvitation` takes `proof: 'signup'`
   (set by `confirmSignup` through `provisionClientOwner`, by nobody else). It writes the invitation with **no mail**,
   records it `delivery: 'mail'`, and returns the token (`delivery: 'proven'`) to its caller's memory, to give to
   `acceptInvitation` at once. The token is never sent, logged or answered. The rest of ADR 0018, decision 1, stands: **a
   client arrives by invitation, and an account is born by `acceptInvitation` and by nothing else.**
4. **`delivery: 'mail'` now means "the mailbox is proven for this link"**, not "the link travelled by mail". The proof
   is the same in both cases: the holder pressed the button in a mail that went to that mailbox. Without this,
   `emailVerifiedAt` would not be set and the account would be born unverified although the address is proven. No
   migration: the column keeps its two values.
5. **Everything that is not the happy path falls back to ADR 0018, unchanged.**
   - Mode `review`: the body is ignored (nothing judged, hashed or kept); the request waits; the invitation goes by
     mail when an operator approves.
   - `open` held by the disk guard, or provisioning failing: `held`, the request waits, no password was hashed.
   - An address that **already has an account**: the password is dropped without being hashed, the client is opened
     and the invitation goes by mail, which asks the person to sign in. Only the holder of the confirmation link (the
     mailbox) can see the difference (`signedIn` against `mail`); the public form stays blind.
   - The acceptance failing after the client exists (storage, an address taken meanwhile): a new invitation goes **by
     mail** (it revokes the unmailed one), the operator is told (`waiting`), the answer is `mail`.
   - The person who prefers a link by mail presses "I would rather get a link by e-mail": the same POST with no body.
6. **Closing the tab changes nothing, and nothing is scheduled.** Until the button is pressed the request is
   `unconfirmed` and the link is unspent: the same link (24 h) reopens the same form. After the press the request does
   everything at once, so there is no state "address proven, password not chosen" to catch up. No timer, no second mail
   after N minutes.
7. **One more audit line**, `signup.opened` (system actor, subject `access_request`, the request's id, detail
   `{ withPassword }`, actor label `signup-confirmation`), says which route an automatically opened account took. Never the address.

## Consequences

### Positive

- **One mail before the door**, and the welcome mail after it (`acceptInvitation` sends it to the first owner of a fresh
  client, without delaying anything). A late or lost second mail no longer costs a signup.
- **`acceptInvitation` is still the only place an account is created**, so the terms of use, the verified stamp, the
  `none` site role, the welcome mail and the host notices are the invitation's own.

### Negative

- **`confirmSignup` now knows `acceptInvitation` and `issueInvitation`** (the second for the catch-up). It is the one use
  case that spends an invitation it has just written, which is why the token never leaves it.
- **The page needs the disk reading to choose its form**, so `GET /api/signup/confirm/:token` reads the free space (one
  `statfs` per open page). It does not say why a request is held.
- **The same endpoint now answers `signedIn` or `mail` for an address with an account**, a difference only the holder of
  the confirmation link can see.

### Neutral

- Mode `review`, the operator's invitations and a moderator's invitation are untouched.
- No migration; a self-hosted box that sets nothing stays `off`.

## Alternatives considered

- **A third `delivery` value `proven`.** It would rebuild `account_tokens` (a `CHECK`) to change a label. Redefining
  `mail` costs a paragraph in this ADR and a comment.
- **A second mail scheduled after N minutes, for the person who closed the tab.** An invitation exists only once the
  address is proven, and the proof is the press; after it there is nothing left to catch up. A timer would add
  background work and a state, and bring back the second mail.
- **No invitation at all: create the user directly in `confirmSignup`.** Two ways to create an account, and the rule
  "an account is born by `acceptInvitation`" lost, with the terms of use, the verified stamp, the welcome mail and the
  host notices to repeat.
- **The password in the first form** (already rejected by ADR 0018): an account for an address nobody proved.

## Related

[ADR 0018](0018-self-service-signup.md) (amended), [ADR 0009](0009-operator-cannot-grant-itself-access.md) (provisioning goes through
`provisionClientOwner`), SECURITY section 30, spec 37.
