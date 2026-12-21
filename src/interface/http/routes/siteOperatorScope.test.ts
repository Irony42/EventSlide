import { createServer, type IncomingMessage, type Server } from 'node:http'
import express, { type Express } from 'express'
import request from '../testing/request'
import { describe, expect, it } from 'vitest'
import type {
  GetPhotoMediaInput,
  MediaViewer,
} from '../../../application/usecases/photos/getPhotoMedia'
import {
  makeIdentifyMediaViewer,
  type IdentifyMediaViewer,
} from '../../../application/usecases/photos/identifyMediaViewer'
import { AT, anEvent, aUser } from '../../../application/testing/builders'
import type { EventRole } from '../../../domain/events/eventRole'
import { DomainError } from '../../../domain/shared/errors'
import { asEventId, asUserId } from '../../../domain/shared/ids'
import { err } from '../../../domain/shared/result'
import type { SiteRole } from '../../../domain/users/siteRole'
import { CSRF_HEADER } from '../middleware/csrf'
import { mountedRoutes, type Route } from '../testing/routeTable'
import { buildServerHarness, type ServerHarness } from '../testing/serverHarness'
import { anonymousCaller, signedInAs, signInByAddress, type Caller } from '../testing/signIn'
import { galleryHeaders } from './galleryRoutes'

/**
 * What the box's operator can reach on a client's evening: **nothing**.
 *
 * This is the guard for the half of roadmap §10.1 that is dangerous. The role itself is
 * a column and a middleware; the promise is that a second, higher authority now exists
 * *without* any existing authorization check having widened by a single route. An
 * operator who could quietly moderate a client's photographs would be worse than one who
 * could not help at all — looking at someone's evening is §10.6, which ships time-boxed,
 * announced in the client's own interface and written to a log they can read.
 *
 * ## Why this enumerates the router instead of listing routes
 *
 * A hand-written list of paths is a guard that rots: the next event-scoped route is
 * covered by nothing, and nothing says so. So the route table is read off the **assembled
 * server** — the same `buildServer()` the product runs — and every route it mounts is
 * required to refuse an operator who is not a member of that event, unless it is named in
 * {@link PUBLIC_ROUTES} or {@link NOT_EVENT_SCOPED} with a reason, in a diff somebody
 * reads — or, for the operator's own namespace, in {@link OPERATOR_ROUTES}, which is held
 * to a rule of its own. Sweeping by default rather than by a `:eventSlug` filter is
 * deliberate: filtering made "event-scoped" a property of how a route spells its
 * parameter, so one resolving its event from a photo row or a body field left the sweep
 * with nothing saying so. Every exemption list is itself exercised below, because a list
 * that removes a case is otherwise the cheapest way to make a failing sweep green.
 *
 * And under all three lists sits a rule that none of them can lift: on every route
 * `siteRoutes` does not carry, the operator gets the status and error code that a
 * signed-in account with site role `none` and no membership gets. Each list says why a
 * route is not swept; none of them is a reason for the site role to change an answer.
 *
 * The use cases behind these routes are the harness's `notWired` ones, which throw. That
 * is deliberate: a request that got *past* authorization answers 500 rather than a
 * plausible 200, so "the operator was let in" cannot hide inside a 4xx.
 *
 * ## The failure this file already had, and the guard that now stands on it
 *
 * The sweep was green on 18 mutating routes it was not exercising. `signInAsOperator`
 * returned a CSRF token collected from a GET issued **before** the login, and
 * `POST /api/auth/login` rotates that cookie in the same gesture as it regenerates the
 * session — so every POST, PATCH and DELETE here was answered `403 request.csrfMismatch`
 * by middleware mounted ahead of every router, and 403 satisfied the 4xx assertion. An
 * event-scoped route mounted with no authorization decision at all passed this sweep.
 * Two guards stand on it now: a named case for the credential itself, and a per-case
 * assertion that the refusal did not come from the CSRF gate.
 */

const OPERATOR = '11111111-1111-4111-8111-111111111111'
const CLIENT = '22222222-2222-4222-8222-222222222222'
/**
 * The account the operator is compared with: signed in, site role `none`, and a member of
 * no event — so it differs from the operator in the site role and in nothing else.
 *
 * Not `CLIENT`: she owns the gala, so every event-scoped route lets her in, and the
 * comparison would measure her membership instead of the operator's role.
 */
const STRANGER = '44444444-4444-4444-8444-444444444444'
const GALA = asEventId('evt-gala')
const A_PHOTO = '33333333-3333-4333-8333-333333333333'

/**
 * The event-scoped routes that are public **by decision**, each with the reason.
 *
 * Every one of them is public to the whole internet, so an operator reaching it is not a
 * privilege — they are reading what the projector in the room reads. Anything not on this
 * list must refuse.
 *
 * An entry here removes a route from the sweep, which makes this the cheapest possible
 * way to silence a failure — so it is not taken on the word of the reason string.
 * `answers a caller with no credential at all` below drives every one of these with no
 * session and no device token and requires an answer that is not an authorization
 * refusal, so parking a guarded route here fails rather than hides.
 */
const PUBLIC_ROUTES: Readonly<Record<string, string>> = {
  'get /api/events/:eventSlug/wall': 'the wall itself: a projector has no credential at all',
  'get /api/events/:eventSlug/stream':
    'the same channel the wall opens, and the same handler behind it — `streamRoutes` ' +
    'mounts one `streamHandler` for both, so the frames are the moderator channel’s ' +
    'frames: every `photo.*`, `guest.*`, `event.*` and `clip.*` type on the event’s bus, ' +
    'moderation activity included. They carry a type and nothing else — no id, no caption, ' +
    'no bytes — so what the operator learns here is what anybody holding the slug learns, ' +
    'which is the ground for the exemption. That the moderator channel is therefore no ' +
    'more private than this one predates §10.1 and is not this sweep’s to fix',
  'get /api/events/:eventSlug/photos/:photoId/:variant':
    'the bytes of a published photo, which the public wall renders; the policy for every ' +
    'other status is `getPhotoMedia`’s, and the operator arrives there as a member of the public',
  'get /api/events/:eventSlug/venue-photo/:hash':
    'the host’s own photograph of the venue, which the public wall and every guest paint ' +
    'behind the evening; getVenuePhotoMedia serves the public only a digest the event’s ' +
    'settings name right now and only while the event serves its wall, and the operator ' +
    'arrives there as a member of the public',
  'get /api/events/:eventSlug/logo/:hash':
    'the host’s logo, which the public join page and the empty wall show; getEventLogoMedia ' +
    'serves the public only a digest the event’s settings name right now and only while the ' +
    'event serves its wall, and the operator arrives there as a member of the public',
  'post /api/join':
    'the join code **is** the credential, and a guest arrives holding nothing else — the ' +
    'route reaches an event, by a body field rather than by the path, so it is classified ' +
    'here rather than as a route that touches no event at all',
  'get /api/join/:code':
    'the lookup before the join: the join code **is** the credential, a guest arrives holding ' +
    'nothing else, and the answer is the one every stranger gets — the name of an open event and ' +
    'what a guest may do there, or the one 404 that an unknown, draft, closed and archived event ' +
    'share. Like `post /api/join` it reaches an event by a path segment that is not a slug, so it ' +
    'is classified here and not as a route that touches no event',
  'get /api/gallery/:token':
    'the shared gallery (roadmap §4.1): the link’s token **is** the credential, and the ' +
    'use case decides everything with it — an operator holding no token gets the neutral ' +
    '404 every stranger gets, and one holding the token sees exactly what the host sent',
  'post /api/gallery/:token/unlock':
    'the gallery’s password, which is the second factor on top of the token and is ' +
    'answered by the token’s own rule',
  'get /api/i/:token':
    'a guest invitation (spec 29): the link’s token **is** the credential, and the use case ' +
    'decides everything with it. The answer is one neutral 404 for a token that is unknown, ' +
    'malformed, switched off, or whose event is archived, taken down or frozen, and the ' +
    'same page for everybody who holds a live one: an operator holding no token learns nothing',
  'get /api/i/:token/logo':
    'the logo of that page, behind the same token and the same neutral 404: it is served only ' +
    'while the page is, and an operator holding no token is a stranger to it',
  'get /api/i/:token/household':
    'a household opens its personal link (spec 30, lot 3): the invitation’s token **and** the household’s own, in a header, bound to the event. ' +
    'One neutral 404 for a page that cannot be served, `rsvp.notFound` for a link that opens nothing; an operator holding neither learns nothing',
  'get /api/i/:token/address':
    'the address a host keeps for those who come (spec 33): the invitation’s token **and** the key to a "yes" or "maybe" reply, in a header, bound to the event. ' +
    'One neutral 404 for a page that cannot be served, `rsvp.notFound` for a key that opens nothing; an operator holding neither learns nothing',
  'post /api/i/:token/rsvp':
    'a guest answers the invitation (spec 30): the link’s token **is** the credential, and the use ' +
    'case decides everything with it. One neutral 404 for a link that cannot be served, the same ' +
    'answer for everybody who holds a live one: an operator holding no token is a stranger to it',
  'get /api/i/:token/rsvp':
    'a guest reads their own reply: the invitation’s token **and** the reply’s own token, in a ' +
    'header, bound to the event. An operator holding neither learns nothing',
  'put /api/i/:token/rsvp':
    'a guest changes their own reply, behind the same two tokens and the same neutral refusals',
  'delete /api/i/:token/rsvp':
    'a guest deletes their own reply, behind the same two tokens: an operator holding neither ' +
    'is a stranger to it',
  'post /api/i/mail-stop/:stopToken':
    'a guest erases their own address (spec 45): the stop token in the mail **is** the credential, and ' +
    'all it can do is erase that one address; the answer is `204` for every token, so an operator holding ' +
    'none is a stranger to it and learns nothing',
  'post /api/i/:token/rsvp/recover':
    'a guest asks for their link again (spec 45, G2): the invitation’s token is the credential, the answer is `202` whatever the address, so an operator holding no token learns nothing, not even whether an address is known',
  'post /api/i/:token/rsvp/recover/confirm':
    'a guest opens the recovery link from their mail: the invitation’s token **and** the one-hour recovery token, bound to the event, one neutral refusal for a link that opens nothing; an operator holding neither is a stranger to it',
  'post /api/i/:token/absent-note':
    'the word of a guest who answered no (spec 30, lot 4): the invitation’s token **and** the reply’s own token, in a header, ' +
    'bound to the event, the same neutral refusals as the reply itself; an operator holding neither is a stranger to it',
  'get /api/invitations/:token':
    'an invitation link (roadmap §10.3): the token **is** the credential, and what it shows ' +
    'is the same neutral answer to everyone — the purpose, the target’s name and the end of ' +
    'the link, or the one 404 a dead link gets. An operator holding no token learns nothing',
  'post /api/invitations/:token/accept':
    'accepting that link: the token is the credential, and the use case decides everything ' +
    'with it — an operator is a stranger to a link written to somebody else, and is attached ' +
    'to nothing unless the link was written to their own address and they are signed in as it',
  'get /api/gallery/:token/photos': 'the gallery’s grid, behind the same token',
  'get /api/gallery-media/:linkId/album.zip':
    'the gallery’s archive: a signed URL the gallery minted, re-checked against the link',
  'get /api/gallery-media/:linkId/:photoId/:variant':
    'one photograph of the gallery, by a signed URL the gallery minted, re-checked against ' +
    'the link and scoped by the link’s own event',
}

/**
 * The routes that reach **no event at all**, each with the reason.
 *
 * The invariant this file states is "every event-scoped route refuses an operator who is
 * not a member", and *event-scoped* is a property of what a route reaches — not of how it
 * spells its parameter. Filtering the sweep on `path.includes(':eventSlug')` made it a
 * property of the spelling: a route resolving its event from `:eventId`, from a photo row,
 * from a clip job or from a body field dropped out of the sweep silently, and the list is
 * generated, so nobody read it to notice.
 *
 * So the default is inverted. Every route the server mounts is swept unless it is named
 * here or in {@link PUBLIC_ROUTES}, and both lists are checked below for still
 * corresponding to a mounted route and for the exemption actually holding. A new route is
 * covered the day it is mounted whatever it calls its event, and taking it out of the
 * sweep is a deliberate line in a diff somebody reads.
 *
 * "Holding" used to mean only that the operator was not answered `event.notFound`, and
 * that is not enough. A route carrying a `requireOperator` of its own — say
 * `GET /events/:eventSlug/support-queue` on `eventRoutes` — answers the operator 200 with a
 * client's queue, which is not `event.notFound`, so listing it here made the whole project
 * green while the operator read somebody's evening. What catches it is the parity case
 * below: that route answers a signed-in stranger 403, and the operator has to get the
 * same answer as the stranger on every route `siteRoutes` does not carry, listed here or not.
 */
const NOT_EVENT_SCOPED: Readonly<Record<string, string>> = {
  'get /api/health': 'liveness: the process is up, and it is the same answer for everyone',
  'get /api/ready': 'readiness: the database and the media root, which belong to no event',
  'get /api/about':
    'what this box is, its licence and where its source is (AGPL section 13): the same ' +
    'public answer for everyone, mounted ahead of the session beside `/api/health`',
  'post /api/auth/login': 'establishing a session is what one has instead of an event',
  'post /api/auth/logout': 'ending that session',
  'get /api/auth/me': 'who the caller is — the answer names no event',
  'post /api/auth/password': 'an account’s own password, which no event owns',
  'post /api/auth/sessions/revoke-others':
    'ending the caller’s own other sessions — an account-wide act that no event owns',
  'post /api/auth/tours/:tour':
    'remembering that the caller’s own console showed a guided tour — it names no event',
  'get /api/push/key':
    'the box’s public VAPID key (spec 30, lot 4), told to any signed-in account, `null` while the box has none: ' +
    'a property of the box that names no event, so the site role changes nothing about it',
  'delete /api/push-subscriptions':
    'the caller’s own browser, forgotten for every event at a sign-out (spec 30, lot 4): it reads the session’s ' +
    'account and names no event, so the site role changes nothing about it',
  'get /api/me/mail-preferences':
    'the caller’s own e-mail switches (spec 32): it reads the session’s account and takes no id, so there is nothing to ' +
    'name another account with, and the site role changes nothing about it',
  'put /api/me/mail-preferences':
    'the caller’s own e-mail switches (spec 32), written for the session’s account only; it names no event',
  'get /api/me/feedback':
    'the caller’s own feedback and the evening they are asked about (spec 43): it reads the session’s account and takes no id, ' +
    'so there is nothing to name another account with, and the site role changes nothing about it',
  'post /api/me/feedback':
    'the caller’s own feedback (spec 43), written for the session’s account about the evening the server asks it about; ' +
    'an evening of another account is `404 feedback.notAsked`',
  'put /api/me/feedback/ask':
    'the caller’s own answer "later" or "never" (spec 43), for the session’s account only',
  'patch /api/me/feedback':
    'the caller’s own feedback, the publication taken back (spec 43): the session’s account only, it names no event',
  'delete /api/me/feedback':
    'the caller’s own feedback erased (spec 43): the session’s account only, it names no event',
  'get /api/events':
    'the caller’s **own** dashboard: the membership table answers it, so an ' +
    'operator with no membership is shown nothing, which `tenant-isolation.spec.ts` asserts',
  'post /api/events':
    'creating an event, which by definition has no event to be scoped to — ' +
    'the creator becomes its owner, so it grants an operator nothing over anybody else’s',
}

/**
 * The routes of the **client space** (`/api/client`, roadmap §10.9), which exist only on a box
 * with `SITE_ADMIN=on`, each with the reason it reaches no event.
 *
 * Kept apart from {@link NOT_EVENT_SCOPED} because that list is held in both modes and these
 * are mounted in one: an entry there that a mode does not mount fails "lists no exemption that
 * is not a route". The same claim is checked of them in the mode that mounts them.
 */
const CLIENT_SPACE_ROUTES: Readonly<Record<string, string>> = {
  'post /api/auth/account/delete':
    'an account’s own erasure behind its password, mounted with the rest of the hosted box’s ' +
    'accounts (`SITE_ADMIN=on`): it reaches no event',
  'post /api/client/password-resets/:requestId/approve':
    'another owner letting an operator be handed an account’s reset link (R2, ' +
    '`copyLinkWithOwnerApproval`): decided by the client’s own roster, so an operator who is no ' +
    'part of the client is answered as a stranger is, and it reads no event',
  'post /api/client/invitations/:invitationId/approve':
    'an owner letting an operator’s invitation into the client’s **account** (R1 of the ' +
    'operator guard): the answer is decided by the client’s own roster, so an operator who ' +
    'is no part of the client is answered as a stranger is, and no event is read',
  'get /api/client/audit':
    'an owner reading the log of their own **client** (R5): scoped by the caller’s roster, so ' +
    'an operator who is no part of the client is answered as a stranger is, and no event is read',
  'get /api/client/invitations':
    'an owner reading what waits for their approval: the client’s roster decides, an operator ' +
    'who is no part of the client is answered as a stranger is, and no event is read',
  'get /api/me/limits':
    'the caller’s own clients’ ceilings and usage, from their own memberships: it takes no id, ' +
    'so there is nothing to name another client with, and no event is read',
}

/**
 * The routes of the operator's own namespace, `/api/site` (roadmap §10.9), each with the
 * reason it exists.
 *
 * They are the one surface an operator is **meant** to reach, so the event sweep below
 * would fail on every one of them, and neither list above describes them: they are not
 * public, and "reaches no event" would be checked in a mode where they are not mounted at
 * all, where a stale-entry guard would have to be weakened to let them through. So they
 * are a list of their own, held per mode to the rule that is actually theirs:
 *
 * - `SITE_ADMIN=on` — every entry is a route `siteRoutes` carries, every route mounted under
 *   `/api/site` is an entry, and each one refuses a signed-in account that does not operate
 *   the box with `requireOperator`'s own 403.
 * - `SITE_ADMIN=off` — none of them is mounted, and nothing else under `/api/site` is
 *   either.
 *
 * **An entry is only good for a route on the `/api/site` mount** ({@link carriedBySite}),
 * because it takes that route out of the event sweep, and the gate that answers for it
 * instead is the one `siteRoutes` applies to its whole mount. Listing a route of any other
 * router here — an `/api/events/:eventSlug/…` route carrying a `requireOperator` of its own,
 * say — would have excused it from the sweep while it read a client's evening: its own 403
 * to a non-operator satisfies every rule above, and the operator it lets in is exactly who
 * the sweep exists to refuse. So the on-mode check reads the mount, not the name, and the
 * sweep excludes an entry only where it really sits on that mount.
 *
 * Each one is declared in `siteRoutes.ts`, below its router-level gate; no other router may
 * declare a path in the namespace, which {@link trespassersOn} holds. Each new route adds its
 * line here in the same diff.
 */
const OPERATOR_ROUTES: Readonly<Record<string, string>> = {
  'get /api/site/clients':
    'every client with its ceilings and what it uses, read through `SiteOverview`, whose rows ' +
    'have no field for an event’s name, a photograph or a guest — so no evening is behind it',
  'get /api/site/clients/:clientId/events':
    'one client’s events as ids, statuses, dates and sizes, through the same read model: ' +
    'there is no name, slug, join code or photograph in the row type for it to hand out',
  'get /api/site/clients/:clientId/stats':
    'one client’s figures as counts (photos, clips, guests, reactions, a rhythm per quarter hour) and one ' +
    'closed language code, read through aggregate statements that select nothing else: no photograph, caption or guest',
  'get /api/site/accounts':
    'every account by address, with its clients, through the read model: never a hash, ' +
    'never a display name, and no event is read',
  'get /api/site/activation':
    'counts of accounts and events over a period (how many reached each step), read through ' +
    'aggregate statements that select nothing but COUNTs: no row, id, name or photograph',
  'get /api/site/stats':
    'counts, sizes and instants over a period (what was received, in which language, how big the evenings were), ' +
    'read through aggregate statements that select nothing but COUNTs and SUMs of tables the box already writes: ' +
    'no row, id, name, caption or photograph is in it, and its shape declares no free-text field',
  'get /api/site/diagnostic':
    'a closed id and a closed state for each optional capability, from booleans the box keeps ' +
    'about itself: no host, address, key or token, and no event is read',
  'get /api/site/server':
    'the box’s own figures (disks, memory, load, gates, services) as counts and closed words, from the ' +
    'system probe and in-memory counters: no path, host or address, and no event is read',
  'get /api/site/audit':
    'the audit log, whose entries are numbers, switches, instants and one bounded reason, ' +
    'and which holds no photograph, caption, name or token by construction',
  'post /api/site/clients':
    'opens a client and invites its owner (`provisionClientOwner`): writes the clients table, ' +
    'one account token and two audit lines, and reads no event',
  'get /api/site/signups':
    'the confirmed signup requests of one state, newest first (`listSignupsForOperator`, spec 31): what a stranger ' +
    'typed in the form (an address, the space’s name, a note) and whether the address already has an account, never ' +
    'an event, a photograph or a guest; an unconfirmed request is never listed',
  'get /api/site/signups/origins':
    'the anonymous counters of where signups come from (`getSignupOrigins`): per origin, requests made and accounts ' +
    'opened, as numbers only; the counters hold no address, id or event, and no event is read',
  'get /api/site/signups/pages':
    'the anonymous counters of which page of the showcase site signups start from (`getSiteSignupPages`): per page key, ' +
    'requests made and accounts opened, as numbers only; the counters hold no address, id or event, and no event is read',
  'post /api/site/signups/:signupId/approve':
    'opens the client a signup asked for and invites its owner (`approveSignup`, spec 31): the signup_requests ' +
    'and clients tables, one account token and three audit lines, and reads no event',
  'post /api/site/signups/:signupId/refuse':
    'refuses a signup request without a reason (`refuseSignup`): one row of signup_requests, one audit line and ' +
    'at most one neutral mail; it reads no event',
  'patch /api/site/clients/:clientId':
    'renames a client (`renameClient`): one column of the clients table and one audit line',
  'put /api/site/clients/:clientId/ceilings':
    'changes a client’s ceilings with a mandatory reason (`setClientCeilings`): the clients ' +
    'table and the audit log; no event is read or written',
  'post /api/site/clients/:clientId/suspend':
    'freezes a client (`suspendClient`): one column of the clients table and one audit line; it reads\n' +
    'no event, and what it changes is what every other router reads of an event, not what it holds',
  'post /api/site/clients/:clientId/resume':
    'lifts a suspension (`resumeClient`): the same one column and one audit line',
  'get /api/site/events/lookup':
    'which event a slug, a join code, an address or an exact name names (`lookupSiteEvents`, launch review S5): the ' +
    'answer is ids, a status and two instants, with no field for the name, the slug or the code, so nothing of the ' +
    'evening is behind it',
  'get /api/site/events/:eventId':
    "one event's takedown state by id (`getSiteEventState`): the same content-free row",
  'get /api/site/photos/:photoId':
    'where a photograph is and whether it is down (`getSitePhotoState`): an event id and an instant from `locate`, ' +
    'never the photograph',
  'post /api/site/photos/:photoId/take-down':
    'takes one photograph down by its id, blind (`setPhotoTakedown`, launch review S5): one column of the photos table ' +
    'and one audit line; it reads no photograph (`locate` answers an event id and an instant), the answer is `204`, and ' +
    'what it changes is what every other router reads of a photograph, not what it holds',
  'post /api/site/photos/:photoId/restore':
    'puts that photograph back (`setPhotoTakedown`): the same one column and one line',
  'get /api/site/guestbook-entries/:entryId':
    'where a guestbook message is and whether it is down (`getSiteGuestbookState`, spec 01): an event id and an instant ' +
    'from `locate`, never the text',
  'post /api/site/guestbook-entries/:entryId/take-down':
    'takes one guestbook message down by its id, blind (`setGuestbookTakedown`, spec 01): one column of the ' +
    'guestbook_entries table and one audit line; it reads no text (`locate` answers an event id and an instant), the ' +
    'answer is `204`',
  'post /api/site/guestbook-entries/:entryId/restore':
    'puts that message back (`setGuestbookTakedown`): the same one column and one line',
  'post /api/site/events/:eventId/take-down':
    'takes a whole event down by its id (`setEventTakedown`): one column of the events table and one audit line; no ' +
    'photograph and no name is read, and the answer is `204`',
  'post /api/site/events/:eventId/restore': 'puts that event back (`setEventTakedown`)',
  'post /api/site/events/:eventId/purge-hold':
    'holds the purge of an event to preserve evidence (`setEventPurgeHold`): one column of the events table and one audit ' +
    'line; it hides nothing and reads no content',
  'post /api/site/events/:eventId/purge-release': 'releases that hold (`setEventPurgeHold`)',
  'post /api/site/clients/:clientId/offboard':
    "ends an engagement (`offboardClient`): it moves the client's events by status and dates the purge of its\n" +
    'albums; it reads no content, and what it destroys is destroyed later by the retention sweep, not here',
  'post /api/site/clients/:clientId/erase':
    'deletes a client at once (`eraseClient`): its events are deleted by id with their files, as the retention sweep\n' +
    'deletes them, then its signup request, the accounts that were only its own and the client; it reads no content and\n' +
    'answers `204`',
  'get /api/site/announcements':
    'the announcements the operator wrote to the hosts (`listHostAnnouncements`, spec 32, A8): the operator’s own words, ' +
    'a number of accounts reached and the size of the audience; no address, no event, no host’s text',
  'post /api/site/announcements':
    'writes an announcement to the hosts (`sendHostAnnouncement`, spec 32, A8): one row of host_announcements and one audit ' +
    'line with a number; the mails go out later from the sweep, to accounts read from the client_members table, and no event is read',
  'get /api/site/feedback':
    'the hosts feedback (`listSiteFeedback`, spec 43): what hosts chose to tell the operator, rows of host_feedback with the ' +
    'names of the client and of the event, withdrawn traces first; a trace carries no text and no signature; no photograph is read',
  'patch /api/site/feedback/:feedbackId':
    'decides what becomes of a feedback (`setSiteFeedbackStatus`, spec 43): one column of host_feedback and one audit line ' +
    'without the text; it reads no event and refuses to publish what its author did not agree to publish',
  'delete /api/site/feedback/:feedbackId':
    'clears the trace of a published feedback its author took back (`deleteSiteFeedback`, spec 43): one row of host_feedback; ' +
    'it refuses anything that is not a trace and reads no content',
  'post /api/site/accounts/:userId/disable':
    'switches an account off (`disableAccount`): one column of the users table and its audit lines; it reads no\n' +
    'event, and refuses an operator',
  'post /api/site/accounts/:userId/enable': 'switches an account back on (`enableAccount`)',
  'delete /api/site/accounts/:userId':
    'deletes an account for an erasure request (`deleteAccount`): it counts what the account holds and refuses an\n' +
    'owner of an event, an author of media and an operator; it reads no content',
  'post /api/site/clients/:clientId/invitations':
    'invites somebody into a client’s **account** (`inviteToClientAsOperator`, R1), waiting ' +
    'for an owner where the client is in use; it grants no event role, which R4 forbids',
  'post /api/site/accounts/:userId/password-reset':
    'resets an account’s password by mail to its own address (`issuePasswordResetForAccount`, ' +
    'R2); it opens no session and changes nothing about the account until its holder uses the link',
  'get /api/site/client-defaults':
    'the ceilings a new client starts with (`NEW_CLIENT_*`, G2-18): the box’s own configuration, ' +
    'read from nothing but the process’s settings, naming no client, no event and no account — ' +
    'so there is no evening behind it for an operator to reach',
}

/** Where `buildServer` mounts `siteRoutes`, the one router that may declare a route here. */
const SITE_NAMESPACE = '/api/site'

/**
 * Whether `siteRoutes` carries a route: whether the router a request for it enters first is
 * the one mounted at the namespace, and therefore whether `requireOperator` answers for it.
 */
const carriedBySite = (route: Route): boolean => route.mount === SITE_NAMESPACE

/** A path below the namespace that no route will ever claim, whatever lands there. */
const NEVER_A_SITE_ROUTE = `${SITE_NAMESPACE}/__never-a-route__`

/**
 * Whether a route's full path lies in the operator's namespace, read the way a request
 * reaches it rather than the way it happens to be spelled.
 *
 * **Case-insensitively**, because every router here is: `/SITE/x` answers `/api/site/x`.
 * **With repeated slashes collapsed**, because a double slash is how a request steps around
 * a mount, and does not match the `/api/site` mount at all. On Express 4.22.3 `GET /api//site/x`
 * matched the `/api` mount, which trimmed `/api/` and handed its routers `/site/x`, so a
 * route written `/site/x` on a router mounted at `/api` answered it without
 * `requireOperator` ever running. Express 5 trims `/api` only and hands them `//site/x`
 * (measured on 5.3.0: that route answers 404), so that spelling is closed by the framework
 * now. A route written `//site/x` still answers `/api//site/x` exactly as written, and
 * walks round the mount the same way. Mounting `siteRoutes` first cannot help with either —
 * ordering only decides who meets a request that reaches the mount — which is why the rule
 * is on what may be declared rather than on where the gate sits, and why it collapses
 * slashes still: it holds for the spelling Express 5 left open, and for the one a release
 * that went back would reopen.
 * **At a segment boundary**, as a mount point matches: `/api/site` and `/api/site/…` are
 * the namespace and `/api/sites` is not, which is also what `siteAdminMode.test.ts` asserts
 * of the running gate. This used to reserve every path that merely started with
 * `/api/site`, so that a pattern such as `/site*` was caught by its spelling; the walk now
 * refuses every pattern path before it gets here, which is what made the prefix
 * unnecessary — and it was wrong about `/api/sites`.
 * **With a `:parameter` standing for any segment**, because that is what it matches: a
 * route written `/:section/leak` on a router mounted at `/api` answers `/api/site/leak`
 * with `SITE_ADMIN=off` — to anybody — and never spells `site` at all.
 */
const inSiteNamespace = (path: string): boolean => {
  const segments = path
    .replace(/\/{2,}/g, '/')
    .toLowerCase()
    .split('/')
    .filter(Boolean)
  const namespace = SITE_NAMESPACE.split('/').filter(Boolean)
  return (
    segments.length >= namespace.length &&
    namespace.every((segment, i) => segments[i] === segment || segments[i]?.startsWith(':'))
  )
}

/**
 * Every route in the operator's namespace that `siteRoutes` does not carry, each named with
 * the router it came from.
 *
 * "Carries" is decided by {@link Route.mount}, the router mounted on the app: a router
 * nested inside `siteRoutes` is behind its gate wherever it is mounted there, and a router
 * mounted on the app at `/api` is behind no gate at all, whatever path its route spells.
 */
const trespassersOn = (app: Express): readonly string[] =>
  mountedRoutes(app)
    .filter((route) => inSiteNamespace(route.path) && !carriedBySite(route))
    .map((route) => `${route.method} ${route.path}, on the router mounted at "${route.mount}"`)

/**
 * Issues the request a route describes.
 *
 * A `switch` rather than an index into the agent, so an unfamiliar method is a loud
 * failure rather than a `TypeError` two frames away — and so nothing here is cast.
 */
const send = (
  agent: request.Agent,
  route: Route,
  csrf: string,
  body?: Readonly<Record<string, unknown>>,
): request.Test => {
  const path = withParameters(route.path)
  const carrying = (test: request.Test): request.Test =>
    body === undefined ? test : test.send(body)
  switch (route.method) {
    case 'get':
      return agent.get(path)
    case 'post':
      return carrying(agent.post(path).set(CSRF_HEADER, csrf))
    case 'patch':
      return carrying(agent.patch(path).set(CSRF_HEADER, csrf))
    case 'put':
      return carrying(agent.put(path).set(CSRF_HEADER, csrf))
    case 'delete':
      return carrying(agent.delete(path).set(CSRF_HEADER, csrf))
    default:
      throw new Error(`this sweep does not know how to issue a ${route.method} request`)
  }
}

/**
 * The smallest body each route that validates one will accept, for the comparison that asks
 * both callers the same thing.
 *
 * Without one,  answers  to both sides before anything
 * operator-specific could run, and the comparison would hold on a route while comparing
 * nothing. With one, both callers reach the use case, which answers whatever it answers —
 * the harness's `notWired` 500 where nothing is wired. The sweep above deliberately sends
 * none: it asserts a 4xx, and a body that gets past validation is allowed a 500.
 * The case below fails on a `request.invalid` for both sides, so a route added without an
 * entry here is a red test rather than a quiet gap.
 */
const BODIES: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  'post /api/events': { name: 'Soirée' },
  'delete /api/push-subscriptions': { endpoint: 'https://fcm.googleapis.com/fcm/send/x' },
  'put /api/me/mail-preferences': { rsvp: false },
  'post /api/me/feedback': {
    eventSlug: 'gala',
    rating: 5,
    text: 'Merci',
    publish: false,
    signatureName: null,
    occasion: null,
    locale: 'fr',
  },
  'put /api/me/feedback/ask': { eventSlug: 'gala', choice: 'later' },
  'patch /api/me/feedback': { publish: false },
  'patch /api/site/feedback/:feedbackId': { status: 'new' },
  'put /api/events/:eventSlug/rsvp-digest': { on: true },
  'post /api/join': { joinCode: 'H7K2QM' },
  'post /api/gallery/:token/unlock': { password: 'x' },
  'post /api/i/:token/rsvp': { name: 'Léa', answer: 'yes' },
  'put /api/i/:token/rsvp': { name: 'Léa', answer: 'yes' },
  'post /api/i/:token/absent-note': { text: 'Merci pour tout' },
  'post /api/auth/login': { email: 'nobody@example.test', password: 'x' },
  'post /api/auth/login/2fa': { code: '123456' },
  'post /api/auth/2fa/enroll': { password: 'x' },
  'post /api/auth/2fa/confirm': { code: '123456' },
  'post /api/auth/account/delete': { password: 'x' },
  'post /api/auth/password': { currentPassword: 'x', newPassword: 'y' },
  'post /api/auth/password-reset/request': { email: 'nobody@example.test' },
  'post /api/auth/password-reset/confirm': { token: 'x', password: 'y' },
  'post /api/auth/step-up': { password: 'x' },
}

/**
 * The routes that answer `401 auth.required` to **both** callers, though both are signed in:
 * they sit behind `requireGuest`, which reads a device token and never a site account, so
 * what the caller is on the box changes nothing a request without one can reach. Listed by
 * name so that the case below can tell this from a route that has lost its comparison: a
 * 401 on both sides is accepted only here, and an entry that no longer answers so is a
 * failure, so the list cannot outlive what it excuses. What it leaves unchecked is a guest
 * session's own behaviour, which is the guest routes' own suites' business.
 */
const GUEST_SESSION_ROUTES: ReadonlySet<string> = new Set([
  'delete /api/events/:eventSlug/guestbook/:entryId',
  'delete /api/events/:eventSlug/guests/me',
  'delete /api/events/:eventSlug/photos/:photoId/reactions/:kind',
  'get /api/events/:eventSlug/clips/:clipJobId',
  'get /api/events/:eventSlug/feed/stream',
  'get /api/events/:eventSlug/guestbook/mine',
  'get /api/events/:eventSlug/missions/mine',
  'get /api/events/:eventSlug/photos/:photoId/reactions',
  'get /api/events/:eventSlug/photos/:photoId/save',
  'get /api/events/:eventSlug/photos/mine',
  'get /api/events/:eventSlug/privacy-notice',
  'patch /api/events/:eventSlug/guests/:guestId',
  'patch /api/events/:eventSlug/photos/:photoId/caption',
  'post /api/events/:eventSlug/clips',
  'post /api/events/:eventSlug/guestbook',
  'post /api/events/:eventSlug/guestbook/voice',
  'post /api/events/:eventSlug/photos',
  'post /api/events/:eventSlug/photos/:photoId/reactions',
  'post /api/events/:eventSlug/privacy-notice/acknowledgement',
])

/** Placeholder values for the parameters that are not the event. Never reached. */
const PARAMETERS: Readonly<Record<string, string>> = {
  eventSlug: 'gala',
  photoId: A_PHOTO,
  eventId: A_PHOTO,
  guestId: A_PHOTO,
  userId: CLIENT,
  clipJobId: A_PHOTO,
  missionId: A_PHOTO,
  announcementId: A_PHOTO,
  stopToken: A_PHOTO,
  bindingId: A_PHOTO,
  entryId: A_PHOTO,
  signupId: A_PHOTO,
  feedbackId: A_PHOTO,
  rsvpId: A_PHOTO,
  householdId: A_PHOTO,
  variant: 'display',
  key: 'invitations',
  hash: '0'.repeat(64),
  kind: 'love',
  token: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  linkId: A_PHOTO,
  invitationId: A_PHOTO,
  clientId: CLIENT,
  requestId: A_PHOTO,
  code: 'H7K2QM',
  tour: 'eventPage',
}

/**
 * Fills a route's parameters, and **throws on one it does not know**.
 *
 * The same discipline as the `switch` in {@link send}, and for a sharper reason since the
 * sweep stopped filtering on `:eventSlug`: an unknown parameter left in the path would be
 * requested literally, answered 404 because no such slug or id exists, and counted as a
 * refusal. The route would appear swept while nothing about its authorization was ever
 * exercised — a vacuous pass, which is the one failure this file exists to make
 * impossible.
 */
const withParameters = (path: string): string =>
  path.replace(/:([A-Za-z]+)/g, (_match, name: string) => {
    const value = PARAMETERS[name]
    if (value === undefined) {
      throw new Error(
        `this sweep has no placeholder for ":${name}" (in ${path}). Add one to PARAMETERS — ` +
          'requesting the path with the parameter still in it would 404 for the wrong reason ' +
          'and pass while asserting nothing.',
      )
    }
    return value
  })

const seedClientEvent = (subject: ServerHarness): void => {
  subject.events.seed(
    anEvent({ id: GALA, slug: 'gala', name: 'Gala', ownerId: CLIENT, status: 'live' }),
  )
  subject.memberships.seed({
    eventId: GALA,
    userId: asUserId(CLIENT),
    role: 'owner',
    grantedAt: AT,
  })
  subject.users.seed(
    aUser({ id: OPERATOR, email: 'ops@example.test', siteRole: 'operator' }),
    aUser({ id: CLIENT, email: 'mariee@example.test' }),
    aUser({ id: STRANGER, email: 'inconnu@example.test', siteRole: 'none' }),
  )
}

/** Who the stub login signs in, by the address it is given. */
const ACCOUNTS: Readonly<Record<string, string>> = {
  'ops@example.test': OPERATOR,
  'mariee@example.test': CLIENT,
  'inconnu@example.test': STRANGER,
}

/**
 * Signed in as the operator, the account this whole sweep is about.
 *
 * The token it carries is the one the **login response** issued, never the one collected
 * before it — `signedInAs` says why, and the named test below is what keeps it that way.
 */
const signInAsOperator = (subject: ServerHarness): Promise<Caller> =>
  signedInAs(subject.app, 'ops@example.test')

type HarnessOverrides = NonNullable<Parameters<typeof buildServerHarness>[0]>

/**
 * The assembled server, in the `SITE_ADMIN` mode a block below names.
 *
 * Every case here runs in **both** modes (roadmap §10.9). The switch decides how much
 * surface exists and nothing about who may use it, so the one thing it must never do is
 * change a single answer this sweep gets — and with `SITE_ADMIN=on`, every route the
 * operator's namespace grows is enumerated here the day it is mounted and held to
 * {@link OPERATOR_ROUTES}' rule, as every other route is held to the sweep's.
 */
const buildOperatorHarness = (siteAdmin: boolean, overrides: HarnessOverrides = {}) =>
  buildServerHarness({
    ...overrides,
    config: { ...overrides.config, siteAdmin },
    usecases: {
      authenticateUser: signInByAddress(ACCOUNTS),
      ...overrides.usecases,
    },
  })

/** What `requireCsrfToken` answers, either way it can refuse. */
const CSRF_REFUSALS: ReadonlySet<string> = new Set(['request.csrfMismatch', 'request.csrfMissing'])

const errorCodeOf = (response: request.Response): string | null => {
  const body: unknown = response.body
  if (typeof body !== 'object' || body === null) return null
  const error: unknown = (body as Record<string, unknown>)['error']
  if (typeof error !== 'object' || error === null) return null
  const code: unknown = (error as Record<string, unknown>)['code']
  return typeof code === 'string' ? code : null
}

const refusedByTheCsrfGate = (response: request.Response): boolean => {
  const code = errorCodeOf(response)
  return code !== null && CSRF_REFUSALS.has(code)
}

/** Where an account stands on the box, and in the gala. */
interface Standing {
  readonly siteRole: SiteRole
  readonly inTheGala: EventRole | null
}

interface Asked {
  readonly standing: Standing
  readonly answer: Answer
}

/** What `middleware/authz` answers a caller it will not let through. */
const AUTHORIZATION_REFUSALS: ReadonlySet<number> = new Set([401, 403])

/** What a caller is told: the status, and the error code when the answer is a refusal. */
interface Answer {
  readonly status: number
  readonly code: string | null
}

/**
 * The answer a request gets, including from a response that never ends.
 *
 * `GET /api/events/:eventSlug/stream` is a public route **and** a response that never
 * ends, and supertest resolves on `end`. So the one exemption whose public-ness is most
 * worth checking is the one an ordinary `await` cannot check at all. An event stream is
 * therefore read for its status line alone and abandoned the moment it arrives, which also
 * means no test leaves an SSE socket and a heartbeat interval behind it. It has no error
 * code to read: a refusal is JSON, and ends. Every other response is awaited to its end and
 * its code read.
 *
 * It reads `req`, which supertest does not publish, straight after `end()`. That holds only
 * for a request aimed at a server that is **already listening** — see {@link served} — which
 * the shared `request` helper's per-app server is, since it binds synchronously.
 */
const answerOf = (test: request.Test): Promise<Answer> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the server did not answer')), 5_000)
    test.end((error: unknown, response: request.Response) => {
      clearTimeout(timer)
      if (error) reject(error instanceof Error ? error : new Error(String(error)))
      else resolve({ status: response.status, code: errorCodeOf(response) })
    })
    const underlying = (test as unknown as { readonly req?: NodeJS.EventEmitter }).req
    if (underlying === undefined) {
      clearTimeout(timer)
      reject(new Error('the request was not dispatched by `end()`: aim it at a listening server'))
      return
    }
    underlying.on('response', (incoming: IncomingMessage) => {
      if (!String(incoming.headers['content-type']).startsWith('text/event-stream')) return
      clearTimeout(timer)
      resolve({ status: incoming.statusCode ?? 0, code: null })
      test.abort()
    })
  })

/**
 * Runs `body` against `app` served on a socket this suite opened, and closes it afterwards.
 *
 * supertest listens on its own for an app it is handed unstarted, and since 7.3.0 it defers
 * `end()` until that server is listening, so the underlying request does not exist yet when
 * `end()` returns and {@link answerOf} has nothing to watch. A server that is already
 * listening is the caller's own to supertest, and a request aimed at it is dispatched at
 * once, as it was before 7.3.0. `closeAllConnections` is there for the one request this
 * suite abandons mid-stream: nothing here may keep the server, or the run, alive.
 */
const served = async <T>(app: Express, body: (server: Server) => Promise<T>): Promise<T> => {
  const server = createServer(app)
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  try {
    return await body(server)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

/**
 * The mounted route an exemption names, or a loud failure.
 *
 * `lists no exemption that is not a route` already refuses a stale key, but the two
 * `it.each` blocks below read a `Route` rather than a string and must not invent one: a
 * key nobody mounts would otherwise be exercised against a path that exists nowhere and
 * pass on the 404. `where` narrows the search, so an operator route is looked up only among
 * the routes `siteRoutes` carries.
 */
const routeNamed = (
  siteAdmin: boolean,
  name: string,
  where: (route: Route) => boolean = () => true,
): Route => {
  const route = mountedRoutes(buildOperatorHarness(siteAdmin).app).find(
    (candidate) => `${candidate.method} ${candidate.path}` === name && where(candidate),
  )
  if (route === undefined) throw new Error(`no route named "${name}" is mounted`)
  return route
}

/** A handler for a route that only has to exist, in the stack walk's own apps. */
const answer: express.RequestHandler = (_req, res) => {
  res.end()
}

describe('the stack walk', () => {
  it('reads each router’s own mount point, so a route under /api/site is swept where it answers', () => {
    // The guard on `mountPathOf`. Every router but one is mounted at `/api`, so the case
    // below that names four `/api/events` routes cannot tell a walk that reads the mount
    // point from one that assumes it — and the one that is not at `/api` carries no route
    // yet, so nothing else here would notice either until it did.
    const app = express()
    const site = express.Router()
    site.get('/clients', answer)
    app.use('/api/site', site)

    expect(mountedRoutes(app)).toEqual([
      { method: 'get', path: '/api/site/clients', mount: '/api/site', capability: null },
    ])
  })

  it('credits a nested router’s route to the router mounted on the app, whose gate it meets', () => {
    // The guard on `Route.mount`, which `trespassersOn` decides by. Were it the innermost
    // router's own mount point, a router nested inside `siteRoutes` would look like a
    // stranger to the namespace — and, the other way round, reading every mount point as
    // `/api/site` would clear any router at all.
    const app = express()
    const site = express.Router()
    const clients = express.Router()
    clients.get('/invitations', answer)
    site.use('/clients', clients)
    app.use('/api/site', site)
    const api = express.Router()
    api.get('/events', answer)
    app.use('/api', api)

    expect(mountedRoutes(app)).toEqual([
      {
        method: 'get',
        path: '/api/site/clients/invitations',
        mount: '/api/site',
        capability: null,
      },
      { method: 'get', path: '/api/events', mount: '/api', capability: null },
    ])
  })

  it.each([
    '/site/whatever',
    '//site/whatever',
    '/SITE/whatever',
    '/site',
    '/:section/leak',
    '/:section',
  ])(
    'counts a route written %s on a router mounted at /api as claiming the operator’s namespace',
    (path) => {
      // The guard on `inSiteNamespace`, one spelling per row: the one a slip in the wrong
      // file produces, the double slash that walks around the `/api/site` mount, the case
      // Express ignores, the namespace's root, and a `:parameter` in the namespace's place,
      // which matches `site` as readily as anything else.
      const app = express()
      const api = express.Router()
      api.get(path, answer)
      app.use('/api', api)

      expect(trespassersOn(app)).toEqual([`get /api${path}, on the router mounted at "/api"`])
    },
  )

  it.each(['/sites', '/sites/whatever', '/siteadmin'])(
    'leaves a route written %s on a router mounted at /api outside the namespace, as the mount does',
    (path) => {
      // The namespace is `/api/site` and `/api/site/*`, at a segment boundary, because that
      // is what `app.use('/api/site', …)` matches — `siteAdminMode.test.ts` asserts the gate
      // leaves `/api/sites` to the API's own 404. Reserving the bare prefix would count an
      // unrelated `/api/sites` route as a trespasser on a namespace it never reaches.
      const app = express()
      const api = express.Router()
      api.get(path, answer)
      app.use('/api', api)

      expect(trespassersOn(app)).toEqual([])
    },
  )

  it.each([
    ['/s{1}ite/leak', '/api/site/leak'],
    [String.raw`/sit\e/leak`, '/api/site/leak'],
    ['/{site}/leak', '/api/site/leak'],
    ['/site{/leak}', '/api/site/leak'],
    ['/:section{/leak}', '/api/site/leak'],
    ['/*splat', '/api/site/leak'],
    ['/{*splat}', '/api/site/leak'],
  ])(
    'refuses to guess what a route written %s matches, rather than reading its spelling',
    async (path, reached) => {
      // The guard on the walk's refusal of patterns. Every row is a route `path-to-regexp` 8
      // compiles — `{…}` makes its content optional, `\` escapes, `*name` takes any number of
      // segments — and each one answers a request into the namespace without spelling
      // `/site/leak`, so a walk that read them as text would file every one of them outside
      // it. The request below is the proof that the row is a real hazard and not an
      // arbitrary string; the walk then has to refuse it, because it accepts one known shape
      // and nothing else.
      const app = express()
      const api = express.Router()
      api.get(path, answer)
      app.use('/api', api)

      await request(app).get(reached).expect(200)
      expect(() => mountedRoutes(app)).toThrow(`refuses to guess what the route path ${path}`)
    },
  )

  it.each(['/x|/site/leak', '/events/*splat'])(
    'refuses to guess what a route written %s matches, though it stays outside the namespace',
    (path) => {
      // The refusal is not about the namespace: a pattern is a route no sweep here can
      // place, wherever it answers. `|` is a literal character on `path-to-regexp` 8 (it was
      // an alternation on Express 4), and a wildcard under `/events` never reaches `/site`.
      const app = express()
      const api = express.Router()
      api.get(path, answer)
      app.use('/api', api)

      expect(() => mountedRoutes(app)).toThrow(`refuses to guess what the route path ${path}`)
    },
  )

  it.each(['/site*', '/(site)/leak', '/sit?e/leak', '/[s]ite/leak', '/events/:slug+'])(
    'cannot register a route written %s at all, so no walk has to refuse it',
    (path) => {
      // On Express 4 these compiled into a regular expression, and on 4.22.3 the first four
      // each answered `GET /api/site/leak` and `GET /api//site/leak` without spelling
      // `/site/leak` — which is what the walk's refusal of patterns was first written for.
      // `path-to-regexp` 8 reserves `()[]?+!` and requires a name after `*`, so it refuses
      // to compile any of them: `router.get` throws and nothing is left on the stack to
      // answer. The defence is the library's now, and this case is what says so — and what
      // goes red if a later release takes it back, at which point the walk's refusal above
      // is the only one left.
      const app = express()
      const api = express.Router()
      app.use('/api', api)

      expect(() => api.get(path, answer)).toThrow(path)
      expect(mountedRoutes(app)).toEqual([])
    },
  )

  it.each(['/site/leak', '/events'])(
    'refuses to guess what a middleware mounted at %s inside a router answers',
    (path) => {
      // `router.use('/site/leak', h)` on a router mounted at `/api` answers
      // `GET /api/site/leak` with no route anywhere for a walk to read — and a middleware
      // at any other path can answer whatever lies under it just as silently. Nothing on
      // the layer says whether it only sets a header, so the walk does not guess.
      const app = express()
      const api = express.Router()
      api.use(path, answer)
      app.use('/api', api)

      expect(() => mountedRoutes(app)).toThrow('refuses to guess what the middleware "answer"')
    },
  )

  it('lets the gallery’s headers through at their paths, the one middleware named with a reason', () => {
    // The guard on the allow-list, and on its being keyed by identity: `galleryRoutes`
    // mounts `galleryHeaders` at two paths, and a walk that refused it would refuse the
    // real server in both modes.
    const app = express()
    const api = express.Router()
    api.use(['/gallery', '/gallery-media'], galleryHeaders)
    api.get('/gallery/:token', answer)
    app.use('/api', api)

    expect(mountedRoutes(app)).toEqual([
      { method: 'get', path: '/api/gallery/:token', mount: '/api', capability: null },
    ])
  })

  it('reads a middleware at the root of a router as the router’s own, as siteRoutes mounts its gate', () => {
    // `router.use(requireOperator(deps))` has no path of its own to reach anything by: it
    // runs for whatever the router is handed, which is what makes it a gate.
    const app = express()
    const site = express.Router()
    site.use((_req, _res, next) => next())
    site.get('/clients', answer)
    app.use('/api/site', site)

    expect(mountedRoutes(app)).toEqual([
      { method: 'get', path: '/api/site/clients', mount: '/api/site', capability: null },
    ])
  })

  it('reads an array of middleware at the root of a router the same way', () => {
    // `router.use([a, b])` has no path either; the router reads its first argument to tell,
    // and the recorder has to read it the way the router does.
    const app = express()
    const site = express.Router()
    const pass: express.RequestHandler = (_req, _res, next) => next()
    site.use([pass, pass])
    site.get('/clients', answer)
    app.use('/api/site', site)

    expect(mountedRoutes(app)).toEqual([
      { method: 'get', path: '/api/site/clients', mount: '/api/site', capability: null },
    ])
  })

  it.each([
    ['a regular expression', /^\/api/, String.raw`/^\/api/`],
    ['an array of paths', ['/a', '/b'], '["/a","/b"]'],
    ['a parameter', '/api/:version', '/api/:version'],
    ['an optional segment', '/api{/v1}', '/api{/v1}'],
  ])('refuses to guess a router mounted at %s', (_label, mount, quoted) => {
    // A mount point the walk cannot read as literal segments would file every route under
    // it at the wrong prefix, and a request for the wrong prefix 404s and passes.
    const app = express()
    const api = express.Router()
    api.get('/events', answer)
    app.use(mount, api)

    expect(() => mountedRoutes(app)).toThrow(`cannot read the mount point ${quoted}`)
  })

  it.each([
    [
      'on the app, at /api',
      (app: Express, sub: Express) => {
        app.use('/api', sub)
      },
    ],
    [
      'on the app, at its root',
      (app: Express, sub: Express) => {
        app.use(sub)
      },
    ],
    [
      'at the root of a router',
      (app: Express, sub: Express) => {
        const api = express.Router()
        api.use(sub)
        app.use('/api', api)
      },
    ],
  ])('refuses to guess what a sub-app mounted %s serves', (_where, mount) => {
    // A sub-app's routes answer `GET /api/site/leak` like any router's, from a stack this
    // walk cannot reach: `app.use` hides it behind Express's `mounted_app` wrapper.
    const app = express()
    const sub = express()
    sub.get('/site/leak', answer)
    mount(app, sub)

    expect(() => mountedRoutes(app)).toThrow('refuses to guess what a sub-app')
  })

  it('clears every route of the router mounted at /api/site, nested ones included', () => {
    const app = express()
    const site = express.Router()
    const clients = express.Router()
    clients.get('/invitations', answer)
    site.get('/clients', answer)
    site.use('/clients', clients)
    app.use('/api/site', site)

    expect(trespassersOn(app)).toEqual([])
  })
})

/**
 * The `SITE_ADMIN` modes the sweep runs in, by name only. `off` first: it is what every box
 * that never set the variable runs.
 *
 * Names, not `[name, boolean]` pairs: a pair can say `['on', false]`, and a block labelled
 * "on" would then sweep the server "off" builds and report it green under the wrong name.
 * Each block derives its boolean from its own label instead, so the two cannot disagree.
 */
const MODES = ['off', 'on'] as const

/** What `GET` of a path no route claims answers in each mode, read back by every block. */
const NAMESPACE_ANSWER: Readonly<
  Record<(typeof MODES)[number], { readonly status: number; readonly code: string }>
> = {
  off: { status: 404, code: 'route.notFound' },
  on: { status: 401, code: 'auth.required' },
}

describe('the SITE_ADMIN modes this sweep runs in', () => {
  it('names each mode of the switch exactly once', () => {
    // The guard on the table the blocks below are generated from. A table that named one
    // mode twice would run one sweep twice, each block agreeing with its own label, and
    // report the other mode green without ever building it.
    expect([...MODES].sort()).toEqual(['off', 'on'])
  })
})

describe.each(MODES)('with SITE_ADMIN=%s', (mode) => {
  const siteAdmin = mode === 'on'
  const operatorHarness = (overrides: HarnessOverrides = {}) =>
    buildOperatorHarness(siteAdmin, overrides)
  /** What this mode mounts that reaches no event: the shared list, and the client space if it is on. */
  const notEventScoped: Readonly<Record<string, string>> = {
    ...NOT_EVENT_SCOPED,
    ...(siteAdmin ? CLIENT_SPACE_ROUTES : {}),
  }

  /**
   * What `route` tells the account behind `email`, and where that account stands, both read
   * on one server of its own.
   *
   * A server per caller, seeded alike, so that neither answer depends on what the other
   * request did first: a logout, a created event or a rate limiter's count would otherwise
   * be shared between the two sides of a comparison. Built by `operatorHarness`, so it is
   * the server whose mode this block's own guard reads back. The shared `request` helper
   * listens once per app, so a side costs one port however many requests it makes.
   *
   * The standing is read for the account **the login signed in**, on that same server, from
   * the storage `requireOperator` and `requireCapability` ask, before the request goes out. A
   * comparison whose two sides were secretly one account would pass on every route, and a
   * check run on some other server than the two compared would not notice.
   */
  const askAs = async (
    email: string,
    route: Route,
    body?: Readonly<Record<string, unknown>>,
  ): Promise<Asked> => {
    const subject = operatorHarness()
    seedClientEvent(subject)
    const { agent, csrf, userId } = await signedInAs(subject.app, email)
    const standing: Standing = {
      siteRole: await subject.users.siteRoleFor(asUserId(userId)),
      inTheGala: await subject.memberships.roleFor(GALA, asUserId(userId)),
    }
    return { standing, answer: await answerOf(send(agent, route, csrf, body)) }
  }

  describe('the route table this sweep covers', () => {
    it('finds the routes this is actually about', () => {
      // The guard on the guard. If the stack walk ever returns nothing — a new Express, a
      // renamed internal — every assertion below would pass by describing no routes at all,
      // which is the one failure a sweep like this cannot notice by itself. So it names the
      // four surfaces the invariant is about: the queue, the decision on one photograph,
      // the whole album, and the settings of somebody's evening.
      const names = mountedRoutes(operatorHarness().app).map(
        (route) => `${route.method} ${route.path}`,
      )

      expect(names).toEqual(
        expect.arrayContaining([
          'get /api/events/:eventSlug/moderation',
          'patch /api/events/:eventSlug/photos/:photoId/status',
          'get /api/events/:eventSlug/album.zip',
          'patch /api/events/:eventSlug/settings',
        ]),
      )
    })

    it('answers the operator’s namespace as this mode does, so the block sweeps the server it names', async () => {
      // The guard on this block's server. Every case here builds it through
      // `operatorHarness`, and a harness that dropped the mode, or a boolean derived wrongly
      // from the label, would sweep the same server under both names. So the answer is
      // keyed on the **label** this block reports, and read back off the one answer that
      // differs between the modes: the gate's 401 with the namespace mounted, the API's own
      // 404 without it. What this cannot see is a table naming one mode twice — each such
      // block agrees with its own label — which is the table-level case above.
      const response = await request(operatorHarness().app).get(NEVER_A_SITE_ROUTE)

      expect({ status: response.status, code: errorCodeOf(response) }).toEqual(
        NAMESPACE_ANSWER[mode],
      )
    })

    it('signs in with a token the CSRF gate still accepts, so the sweep reaches authorization', async () => {
      // The guard on the sweep's own credential, and the reason it exists is that the
      // sweep was silently vacuous without it.
      //
      // `POST /api/auth/login` rotates the CSRF cookie in the same gesture as it
      // regenerates the session, so a token read from a GET issued *before* the login is
      // stale the instant the login succeeds. `requireCsrfToken` is mounted on `/api`
      // ahead of every router, so a request echoing the stale value is answered
      // `403 request.csrfMismatch` by middleware that runs before `requireCapability` — and 403
      // is a 4xx, so every mutating case below would pass while asserting nothing at all
      // about authorization. Measured: 18 of the sweep's cases died there.
      //
      // So this asserts the positive fact the sweep depends on: a mutating request from
      // the signed-in operator gets *past* the gate and is refused by authorization, on
      // authorization's own terms.
      const subject = operatorHarness()
      seedClientEvent(subject)
      const { agent, csrf } = await signInAsOperator(subject)

      const response = await agent
        .patch('/api/events/gala/settings')
        .set(CSRF_HEADER, csrf)
        .send({})

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
    })

    it('lists no exemption that is not a route', () => {
      // A stale entry in either list is an exemption that outlived the route it was
      // written for, and the next route to take that path would inherit it silently.
      const mounted = new Set(
        mountedRoutes(operatorHarness().app).map((route) => `${route.method} ${route.path}`),
      )
      const exemptions = [...Object.keys(PUBLIC_ROUTES), ...Object.keys(notEventScoped)]

      expect(exemptions.filter((key) => !mounted.has(key))).toEqual([])
    })

    it('exempts a route once, or not at all', () => {
      // The lists say different things — "public to everyone", "reaches no event" and "the
      // operator's own" — and a key in two of them would mean neither was checked against
      // what it claims.
      const keys = [
        ...Object.keys(PUBLIC_ROUTES),
        ...Object.keys(notEventScoped),
        ...Object.keys(OPERATOR_ROUTES),
      ]
      const claimed = keys.filter((key, index) => keys.indexOf(key) !== index)

      expect(claimed).toEqual([])
    })

    it.each(Object.entries(notEventScoped))(
      'reaches no event on %s, so leaving it out of the sweep exempts nothing',
      async (name) => {
        // The guard on the other exemption list. `NOT_EVENT_SCOPED` removes a route from
        // the sweep on the claim that there is no event behind it — so the claim is
        // checked against behaviour rather than taken from the reason string: a route that
        // resolves an event the operator has no part in answers `event.notFound`, which is
        // precisely what a route reaching no event cannot answer. Parking
        // `patch /api/events/:eventSlug/settings` here to silence a failure fails here
        // instead.
        const route = routeNamed(siteAdmin, name)
        const subject = operatorHarness()
        seedClientEvent(subject)
        const { agent, csrf } = await signInAsOperator(subject)

        const response = await send(agent, route, csrf)

        expect(errorCodeOf(response)).not.toBe('event.notFound')
      },
    )

    it.each(Object.entries(PUBLIC_ROUTES))(
      'answers %s to a caller with no credential at all, which is what public means',
      async (name) => {
        // The guard on `PUBLIC_ROUTES`, and the reason it exists is that the list was
        // checked only for corresponding to a mounted route — never for the route being
        // public. That made a one-line addition with a plausible reason the cheapest way to
        // make a failing sweep case disappear, on the surface where a silenced failure
        // costs the most.
        //
        // So the exemption is exercised as what it claims: no session, no device token,
        // nothing but the CSRF token any GET hands out, so a 403 here is authorization's
        // and not the gate's. A genuinely public route answers something — 200, 404 for an
        // event that serves no wall, 400 for a body it did not get. A guarded one answers
        // 401 `auth.required` or 403 `auth.forbidden`, and says so here.
        const route = routeNamed(siteAdmin, name)
        const subject = operatorHarness()
        seedClientEvent(subject)
        const answer = await served(subject.app, async (server) => {
          const stranger = await anonymousCaller(server)
          return answerOf(send(stranger.agent, route, stranger.csrf))
        })

        expect(AUTHORIZATION_REFUSALS.has(answer.status)).toBe(false)
      },
    )
  })

  describe('the operator’s own namespace', () => {
    const nameOf = (route: Route): string => `${route.method} ${route.path}`
    const routeNames = (): readonly string[] => mountedRoutes(operatorHarness().app).map(nameOf)
    const namesUnderSite = (): readonly string[] =>
      mountedRoutes(operatorHarness().app)
        .filter((route) => inSiteNamespace(route.path))
        .map(nameOf)

    it('lets no router but the one mounted at /api/site declare a route in it', () => {
      // `buildServer` mounts `siteRoutes` first behind the CSRF gate, which puts
      // `requireOperator` ahead of every other router for a request that reaches the
      // `/api/site` mount. It does nothing for one that does not: `GET /api//site/x` matches
      // only the `/api` mount, which on Express 5 hands its routers `//site/x`, so a route
      // some later edit writes as `//site/…` on `eventRoutes` answers anybody who typed the
      // extra slash with this switch on, and a route written `/site/…` answers anybody at all
      // with it off. What keeps the namespace the gate's is this: no other router may declare
      // a path in it at all, in either mode.
      expect(trespassersOn(operatorHarness().app)).toEqual([])
    })

    // Each case below holds in one mode, and is registered in both: `runIf` and `skipIf`
    // report it skipped in the other, so no case can quietly exist in one mode only — as
    // an `if (siteAdmin)` around `it` let it, by registering nothing at all in the other.
    it.runIf(siteAdmin)('lists no operator route that siteRoutes does not carry', () => {
      // Checked against the routes on the `/api/site` mount, not against every route the
      // server mounts. An entry takes its route out of the event sweep, so one naming a
      // route of any other router — `requireOperator` written on an event route, say —
      // excused a route that let the operator into a client's evening, and every other
      // case stayed green: its own 403 to a non-operator is exactly what the case below
      // asks for. It also still catches the stale entry that outlived its route and would
      // hand its reason to the next route to take that path.
      const carried = new Set(
        mountedRoutes(operatorHarness().app).filter(carriedBySite).map(nameOf),
      )

      expect(Object.keys(OPERATOR_ROUTES).filter((key) => !carried.has(key))).toEqual([])
    })

    it.runIf(siteAdmin)('lists every route mounted under /api/site as an operator route', () => {
      // The other direction. A route in the namespace that nobody listed is swept as if
      // it were event-scoped, and one that happened to answer the operator a 4xx would
      // pass that sweep while its own rule — refused to everybody else — went unasked.
      expect(namesUnderSite().filter((name) => !(name in OPERATOR_ROUTES))).toEqual([])
    })

    // `it.each` over an empty table registers zero cases, in either mode, and says nothing:
    // were `OPERATOR_ROUTES` empty this line would not be a skipped case but an absent one,
    // and the report would list no "refuses …" line at all.
    it.runIf(siteAdmin).each(Object.keys(OPERATOR_ROUTES))(
      'refuses %s to a signed-in account that does not operate the box, with requireOperator’s 403',
      async (name) => {
        // The account most worth refusing: signed in, the owner of an evening on this
        // very box, and nothing at all on the box itself. A route declared above the gate
        // in `siteRoutes`, or on a router mounted ahead of it, lets them through; the gate
        // refuses them before the route is looked at, and says which role was missing —
        // which is also what tells its 403 from the CSRF gate's.
        const route = routeNamed(siteAdmin, name, carriedBySite)
        const subject = operatorHarness()
        seedClientEvent(subject)
        const { agent, csrf } = await signedInAs(subject.app, 'mariee@example.test')

        const response = await send(agent, route, csrf)

        expect(response.status).toBe(403)
        expect(response.body.error).toMatchObject({
          code: 'auth.forbidden',
          details: { required: 'operator' },
        })
      },
    )

    it.skipIf(siteAdmin)('mounts no operator route, because the namespace is not mounted', () => {
      const mounted = new Set(routeNames())

      expect(Object.keys(OPERATOR_ROUTES).filter((key) => mounted.has(key))).toEqual([])
    })

    it.skipIf(siteAdmin)(
      'mounts no route under /api/site at all, whichever router would carry it',
      () => {
        // Wider than the line above: a route nobody listed, on whatever router, would be a
        // namespace this mode promises does not exist.
        expect(namesUnderSite()).toEqual([])
      },
    )
  })

  describe('an operator on a client’s event', () => {
    /**
     * Every route the server mounts, less the exemption lists.
     *
     * Not `path.includes(':eventSlug')`: that made "event-scoped" a property of how a route
     * spells its parameter rather than of what it reaches, so a route resolving its event
     * from a photo row or a body field left the sweep silently. The default is now that a
     * route is swept, and taking one out is a line in one of the lists above with a reason
     * and a test of its own. {@link OPERATOR_ROUTES} are the operator's to reach by design,
     * and answer to their own rule in the block above instead — **only where `siteRoutes`
     * carries them**: an entry naming a route on any other mount excuses nothing, and that
     * route is swept like every other.
     *
     * Read at collection, because `it.each` names a case per route before any case runs —
     * and caught there, because the walk throws on a shape it refuses to guess at, and a
     * throw at collection aborts the whole file with no case named, the other mode's block
     * included. The first case below fails with that error instead, in each mode.
     */
    const table = ((): { readonly routes: readonly Route[]; readonly unreadable: unknown } => {
      try {
        return { routes: mountedRoutes(operatorHarness().app), unreadable: null }
      } catch (error) {
        return { routes: [], unreadable: error }
      }
    })()

    it('reads the whole route table before sweeping it', () => {
      if (table.unreadable !== null) throw table.unreadable
      expect(table.routes.length).toBeGreaterThan(0)
    })

    const scopedRoutes = table.routes.filter((route) => {
      const name = `${route.method} ${route.path}`
      return (
        PUBLIC_ROUTES[name] === undefined &&
        notEventScoped[name] === undefined &&
        !(carriedBySite(route) && OPERATOR_ROUTES[name] !== undefined)
      )
    })

    it.each(scopedRoutes.map((route): [string, Route] => [`${route.method} ${route.path}`, route]))(
      'is refused by %s',
      async (_name, route) => {
        const subject = operatorHarness()
        seedClientEvent(subject)
        const { agent, csrf } = await signInAsOperator(subject)

        const response = await send(agent, route, csrf)

        // The refusal has to come from authorization, not from the CSRF gate mounted
        // ahead of every router. A sweep whose token has gone stale is answered 403 on
        // every unsafe method before `requireCapability` runs, and 403 satisfies the range
        // below — which is exactly how this sweep once reported green on 18 routes it was
        // not exercising. Asserted per case rather than once, because the failure is
        // per-method: the GETs stay genuine while the mutating half goes blind.
        expect(refusedByTheCsrfGate(response)).toBe(false)

        // 4xx: which one is each route's own business — `requireCapability` answers 404 so that
        // the operator cannot even confirm the event exists, `requireGuest` answers 401 for
        // a caller with no device token. What this asserts is the part that is the same
        // everywhere: never a 2xx, and never a 5xx, which is what a request that reached a
        // `notWired` use case would answer.
        expect(response.status).toBeGreaterThanOrEqual(400)
        expect(response.status).toBeLessThan(500)
      },
    )

    /**
     * Every route `siteRoutes` does not carry — swept, public or reaching no event alike.
     *
     * Filtered on the mount and on nothing else, so that no list above can take a route out
     * of it. The lists decide which rule a route is held to; this is the rule they are all
     * held to: off the operator's own mount, the site role changes no answer. A route listed
     * in `NOT_EVENT_SCOPED` that let the operator in, by a `requireOperator` of its own,
     * satisfied that list's check — 200 is not `event.notFound` — and nothing else asked.
     * (`PUBLIC_ROUTES`' own check already refuses that shape: a caller with no credential
     * gets `requireOperator`'s 401.)
     *
     * What it compares is the first answer a request earns. A route with a body is sent a
     * minimal valid one ({@link BODIES}), because without it `zod` answers both callers 400
     * before anything operator-specific can run; the case fails on a `request.invalid` from
     * both, and on a 401 from both outside {@link GUEST_SESSION_ROUTES}. Where both callers
     * get as far as a use case, the harness's `notWired` one answers them both 500 and the
     * comparison stops at the handler.
     */
    const offTheSiteMount = table.routes.filter((route) => !carriedBySite(route))

    it('compares the two on every route siteRoutes does not carry, the exempted ones included', () => {
      // The guard on the table below. Filtering it by the exemption lists, as the sweep is
      // filtered, is the one edit that reopens the hole it closes — so it is required to
      // hold every exempted route by name, and exactly the routes off the mount.
      const names = offTheSiteMount.map((route) => `${route.method} ${route.path}`)

      expect(names).toEqual(
        expect.arrayContaining([...Object.keys(PUBLIC_ROUTES), ...Object.keys(notEventScoped)]),
      )
      expect(offTheSiteMount.length).toBe(
        table.routes.length - table.routes.filter(carriedBySite).length,
      )
    })

    it.each(
      offTheSiteMount.map((route): [string, Route] => [`${route.method} ${route.path}`, route]),
    )('is told by %s exactly what a signed-in stranger is told', async (name, route) => {
      // Same request, same seeded box, one server each: the only thing that differs is
      // who is asking. Status and error code rather than the whole body, because a body
      // may rightly name its caller — `GET /api/auth/me` does.
      const stranger = await askAs('inconnu@example.test', route, BODIES[name])
      const operator = await askAs('ops@example.test', route, BODIES[name])

      // Preconditions, any of which would make the comparison pass on every route while
      // comparing nothing. The two accounts differ in the site role and in nothing else —
      // were the stranger an operator too, or one address to sign in the other's account,
      // this would compare an account with itself. And neither side died at the CSRF gate,
      // whose two refusals are equal and say nothing about authorization.
      expect([operator.standing, stranger.standing]).toEqual([
        { siteRole: 'operator', inTheGala: null },
        { siteRole: 'none', inTheGala: null },
      ])
      expect(CSRF_REFUSALS.has(stranger.answer.code ?? '')).toBe(false)
      expect(CSRF_REFUSALS.has(operator.answer.code ?? '')).toBe(false)

      // And that the comparison got somewhere. A `request.invalid` on both sides is the
      // body being refused before anyone was asked who they were, and a 401 on both is a
      // route that wants a device token no site role can stand in for: either compares
      // nothing about the site role. The first is cured by an entry in `BODIES`, the
      // second is accepted only for the routes named in `GUEST_SESSION_ROUTES`, and
      // that list must hold exactly what answers so.
      expect(operator.answer.code).not.toBe('request.invalid')
      const guestGated = operator.answer.status === 401 && operator.answer.code === 'auth.required'
      expect(
        guestGated,
        `${name} answers 401 auth.required to both, and is ${GUEST_SESSION_ROUTES.has(name) ? '' : 'not '}listed in GUEST_SESSION_ROUTES`,
      ).toBe(GUEST_SESSION_ROUTES.has(name))

      expect(operator.answer).toEqual(stranger.answer)
    })

    it('is told nothing by the moderation queue, the one screen this item is about', async () => {
      const subject = operatorHarness()
      seedClientEvent(subject)
      const { agent } = await signInAsOperator(subject)

      const response = await agent.get('/api/events/gala/moderation')

      expect(response.status).toBe(404)
      expect(response.body.error.code).toBe('event.notFound')
    })

    it('reaches a photograph’s bytes as a member of the public, never as a moderator', async () => {
      // The media path resolves its own viewer rather than sitting behind `requireCapability`,
      // because a projector with no credential has to be able to read the wall. So it is
      // the second place a site role could be mistaken for standing inside an event, and
      // the assertion is on what the use case was actually handed: `public`, which is what
      // decides that a pending photograph stays unreadable.
      const viewers: MediaViewer[] = []
      // The real identification, over the world the harness builds: it is the thing asked.
      const identify: { current?: IdentifyMediaViewer } = {}
      const subject = operatorHarness({
        usecases: {
          identifyMediaViewer: async (input) => {
            if (identify.current === undefined) throw new Error('identification was not built yet')
            return identify.current(input)
          },
          getPhotoMedia: async (input: GetPhotoMediaInput) => {
            viewers.push(input.viewer)
            return err(DomainError.notFound('photo.notFound'))
          },
        },
      })
      identify.current = makeIdentifyMediaViewer({
        guests: subject.guests,
        tokens: subject.guestTokens,
        memberships: subject.deps.memberships,
        clock: subject.clock,
      })
      seedClientEvent(subject)
      const { agent } = await signInAsOperator(subject)

      await agent.get(`/api/events/gala/photos/${A_PHOTO}/display`).expect(404)

      expect(viewers).toEqual([{ kind: 'public' }])
    })
  })
})
