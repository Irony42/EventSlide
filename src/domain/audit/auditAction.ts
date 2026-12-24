import { detail, type DetailFields } from './auditDetails'
import type { AuditSubjectType } from './auditSubjectType'

/**
 * Every action the audit log can record, and what each is allowed to say (roadmap §10.8;
 * paid plan P3-07).
 *
 * **Adding an action is adding a line here**, and that is the whole of the process: the
 * subject it is about, and the exact shape of its details. There is no way to record an
 * action that is not in this table, and no way to attach a detail that its entry does not
 * name. See `auditDetails.ts` for why the vocabulary has no free-text kind, and `auditReason.ts` for
 * the one exception, which exactly one declaration here uses.
 *
 * Only actions with a producer in the tree are declared. The plan names many more
 * (`client.suspended`, `account.termsAccepted`,
 * `event.autoClosed`, ...); each arrives with the use case that writes it, together with the
 * test that proves its details carry nothing a person typed, rather than as a guess made
 * before the use case exists.
 *
 * Names are `<subject>.<pastTense>` and are part of what a client's owner will read in
 * G2-16, so renaming one rewrites no history and orphans every row already stored under the
 * old name: add a new action instead.
 */

export interface AuditActionSpec {
  /** The only subject type this action may be about. */
  readonly subject: AuditSubjectType
  /** The exact keys and kinds of `details`. */
  readonly details: DetailFields
}

/**
 * The nine ceilings of `ClientCeilings`, as a snapshot: every key present, `null` meaning
 * "no ceiling". A full snapshot rather than a diff keeps the reader's job simple (the entry
 * says everything that was true) and the validator's too (no key is ever optional). The
 * keys are held equal to `ClientCeilingsProps` by `auditAction.test.ts`, so an eleventh ceiling
 * cannot be added without this table, and a change to it, noticing.
 */
const CEILINGS_SNAPSHOT = detail.object({
  maxEvents: detail.nullable(detail.integer),
  maxTotalBytes: detail.nullable(detail.integer),
  maxEventQuotaBytes: detail.nullable(detail.integer),
  maxRetentionDays: detail.nullable(detail.integer),
  clipsAllowed: detail.boolean,
  booksAllowed: detail.boolean,
  channelsAllowed: detail.boolean,
  liveAllowed: detail.boolean,
  maxLiveDays: detail.nullable(detail.integer),
  maxEventsPerPeriod: detail.nullable(detail.integer),
  periodStartedAt: detail.nullable(detail.instant),
})

/** What a period renewal changes: the period's start, and the counter it zeroes. */
const PERIOD_SNAPSHOT = detail.object({
  periodStartedAt: detail.nullable(detail.instant),
  eventsCreatedInPeriod: detail.integer,
})

export const AUDIT_ACTIONS = {
  /**
   * An operator opened a client (`provisionClientOwner`, G2-09 / G2-18), with the ceilings it
   * started with — the operator's own, or the box's `NEW_CLIENT_*` defaults, or both. The
   * snapshot is the point: the defaults are configuration, which changes at the next boot, and
   * "what was this client promised on the day it was opened" must still have an answer. The
   * client's name and its owner's address are not here: the first is the client's to change and
   * the second is personal data, and the entry's subject already says which client it is.
   */
  'client.created': { subject: 'client', details: { ceilings: CEILINGS_SNAPSHOT } },
  /**
   * An operator changed what a client may do (`setClientCeilings`). `reason` is the operator's
   * own explanation, **mandatory** (decided 2026-10-23: the route answers 400 without one) and
   * the one free-text detail the log holds, with a kind and a bound of its own
   * (`auditReason.ts`). The client's owner is not shown it: the client-readable view drops
   * every string that is not an instant.
   */
  'client.ceilingsChanged': {
    subject: 'client',
    details: { before: CEILINGS_SNAPSHOT, after: CEILINGS_SNAPSHOT, reason: detail.reason },
  },
  /**
   * An operator froze a client (`suspendClient`, G2-14): its public surfaces answer as an unknown
   * event does and its members may read and not write. Written once: suspending a client that is
   * already suspended is not an act and leaves no second line.
   */
  'client.suspended': { subject: 'client', details: {} },
  /**
   * An operator ended a client's engagement (`offboardClient`, G2-14 part 3): its live events were
   * closed, its drafts archived, the client frozen and its albums given a purge date `graceDays`
   * away, which is the window in which the client exports what it wants. The counts say how many
   * events moved; which ones is the content the log does not hold.
   */
  'client.offboarded': {
    subject: 'client',
    details: { graceDays: detail.integer, closed: detail.integer, archived: detail.integer },
  },
  /**
   * The sweep finished an offboarding (`finalizeOffboardedClients`, G2-14 part 3): every event of
   * the client was purged, the accounts that belonged to nothing else were deleted, and the client
   * itself is gone. The subject is now a pseudonym, and the entry is written by `system`.
   */
  'client.finalized': { subject: 'client', details: {} },
  /**
   * An operator erased a client at once (`eraseClient`): every event of the client was purged with
   * its media, its signup request erased, the accounts that belonged to nothing else deleted, and the
   * client itself is gone, with no grace window. The count says how many events went, never which.
   * Written before anything is deleted; the `account.deleted` and `client.finalized` lines that follow
   * are the finalisation's own, under the same operator.
   */
  'client.erased': { subject: 'client', details: { events: detail.integer } },
  /**
   * An operator took one photograph down by its id, **without opening it** (`setPhotoTakedown`,
   * launch review S5 / G8-03). The subject is the photograph's opaque id; the entry carries no
   * client id, so it is **not** in the client-readable trail (the runbook's "do not tip the host
   * off"), and `reason` is the operator's own bounded sentence, mandatory like a ceiling's.
   */
  'photo.takenDown': { subject: 'photo', details: { reason: detail.reason } },
  /** An operator put a taken-down photograph back (`setPhotoTakedown`). Same shape and visibility. */
  'photo.restored': { subject: 'photo', details: { reason: detail.reason } },
  /**
   * An operator took one guestbook message down by its id, **without reading it**
   * (`setGuestbookTakedown`, spec 01). The subject is the message's opaque id; same shape and
   * visibility as a photograph's: no client id, so not in the client-readable trail, and never the text.
   */
  'guestbook.takenDown': { subject: 'guestbook', details: { reason: detail.reason } },
  /** An operator put a taken-down guestbook message back (`setGuestbookTakedown`). */
  'guestbook.restored': { subject: 'guestbook', details: { reason: detail.reason } },
  /** An operator took a whole event down (`setEventTakedown`), by its id. Same shape and visibility. */
  'event.takenDown': { subject: 'event', details: { reason: detail.reason } },
  /** An operator put a taken-down event back (`setEventTakedown`). */
  'event.restored': { subject: 'event', details: { reason: detail.reason } },
  /**
   * An operator held an event's purge, to preserve evidence (`setEventPurgeHold`): the retention
   * sweep skips it and neither its host's purge nor the deletion of one of its photographs goes
   * through. Independent of a takedown.
   */
  'event.purgeHeld': { subject: 'event', details: { reason: detail.reason } },
  /** An operator released that hold (`setEventPurgeHold`): the event is purged at its deadline again. */
  'event.purgeReleased': { subject: 'event', details: { reason: detail.reason } },
  /**
   * A moderator or the owner revealed the evening of a disposable-camera event (`revealEvent`,
   * spec 23): the public door opened, for good. Written once; revealing an evening that is already
   * revealed is not an act. The actor is the member who pressed the button, and the entry carries
   * the event's client so that its owner reads it (G2-16). Nothing else is said: not the hour, not
   * a count of photographs.
   */
  'event.revealed': { subject: 'event', details: {} },
  /**
   * The owner of an event lifted the secret over its voice messages (`openGuestbookVoice`,
   * spec 25, rule 10): from now on the recordings may be heard and the archive carries them. The
   * subject is the event (its opaque id, and its client, so the client's owner reads it); there is
   * nothing else to say, and above all not a word of what was recorded. Written once: opening
   * what is already open is not an act. Named for its subject, as every action is
   * (`auditAction.test.ts`), rather than `guestbook.voiceOpened`, which would claim a message.
   */
  'event.voiceOpened': { subject: 'event', details: {} },
  /**
   * A moderator kept every ready voice message that was waiting for a decision
   * (`keepPendingGuestbookVoices`, spec 25): `kept` says how many, never which. Written only when
   * at least one was kept.
   */
  'event.voicesKept': { subject: 'event', details: { kept: detail.integer } },
  /**
   * A member of the event was made co-host or moderator (`changeMemberRole`). The roles are the whole
   * detail: the person is not named, the event is the subject and the owner who did it is the actor.
   */
  'event.memberRoleChanged': {
    subject: 'event',
    details: { from: detail.eventRole, to: detail.eventRole },
  },
  /**
   * A host took the event's shared gallery link back (`revokeShareLink`). Written only when there was a link to
   * take back. The actor says who: a co-host may revoke the link an owner made, so the owner can read it.
   */
  'event.shareLinkRevoked': { subject: 'event', details: {} },
  /** A member left the event or was removed from it (`removeMember`), with the role they held. */
  'event.memberRemoved': { subject: 'event', details: { role: detail.eventRole } },
  /**
   * The owner saved the event's guest invitation (`saveGuestInvite`, spec 29). Says that it was
   * written, **never what**: the title, the address and the word are the host's own text, and the
   * log has no word for one. Named for its subject (the event, whose opaque id is the subject),
   * not `guestInvite.saved`: the subject types are a `CHECK` on `audit_log`, and widening it means
   * rebuilding an append-only table for four lines that say nothing about the invitation's content.
   */
  'event.guestInviteSaved': { subject: 'event', details: {} },
  /** The evening's date was saved (spec 54); never the date itself. Subject: the event. */
  'event.dateSaved': { subject: 'event', details: {} },
  /** The owner switched the invitation's link on (`enableGuestInvite`). Written once per switch. */
  'event.guestInviteEnabled': { subject: 'event', details: {} },
  /** The owner switched the link off (`disableGuestInvite`). The text and the token are kept. */
  'event.guestInviteDisabled': { subject: 'event', details: {} },
  /** The owner switched the mails to the guests on or off for the invitation (`saveGuestInvite`, spec 45). Never an address. */
  'event.guestMailsSwitched': { subject: 'event', details: {} },
  /** The owner cancelled the party (`cancelGuestInvite`, spec 45): the replies close and G8 is queued. Never an address. */
  'event.guestInviteCancelled': { subject: 'event', details: {} },
  /** The owner reinstated a cancelled party (`restoreGuestInvite`, spec 45): G8b is queued for those who got G8. */
  'event.guestInviteRestored': { subject: 'event', details: {} },
  /**
   * The owner made a gallery link **and** asked for it to be mailed to the guests who gave an address (`createShareLink`,
   * spec 45, G7): `planned` says how many guests the round was set up to write to (the line is written before the mails leave, so it is
   * what was planned, not what was sent: the link's panel has the real numbers), never which, never the link.
   */
  'event.albumMailed': { subject: 'event', details: { planned: detail.integer } },
  /** The owner changed the link (`rotateGuestInviteToken`): the old one and its printed QR are dead. */
  'event.guestInviteRotated': { subject: 'event', details: {} },
  /**
   * The owner saved the event's menu (`saveEventMenu`, spec 52). Says that it was written, **never what**: the courses and
   * dishes are the host's own text. Written once per real change. Subject: the event (see `event.guestInviteSaved`).
   */
  'event.menuSaved': { subject: 'event', details: {} },
  /**
   * The owner saved the replies settings (`saveRsvpForm`, spec 30): the switch, the deadline, the form. Says that it
   * happened, never what: the host's questions are their own text. Subject: the event (see `event.guestInviteSaved`).
   */
  'event.rsvpFormSaved': { subject: 'event', details: {} },
  /** The owner closed the replies by hand (`closeRsvps`, spec 30). Written once: closing what is closed is no act. */
  'event.rsvpsClosed': { subject: 'event', details: {} },
  /** The owner reopened the replies (`reopenRsvps`, spec 30). */
  'event.rsvpsReopened': { subject: 'event', details: {} },
  /** The owner typed a reply for a guest (`hostAddRsvp`, spec 30). Never the name or the diet. */
  'event.rsvpHostAdded': { subject: 'event', details: {} },
  /** The owner changed a reply (`hostUpdateRsvp`, spec 30). */
  'event.rsvpHostEdited': { subject: 'event', details: {} },
  /** The owner deleted a reply (`hostDeleteRsvp`, spec 30). */
  'event.rsvpHostDeleted': { subject: 'event', details: {} },
  /** The owner downloaded the replies as a spreadsheet (`exportRsvps`, spec 30): the list holds names and diets. */
  'event.rsvpsExported': { subject: 'event', details: {} },
  /** The owner pasted a list of households (`importHouseholds`, spec 30, lot 3). Never a name. */
  'event.householdsImported': { subject: 'event', details: {} },
  /** The owner deleted a household (`deleteHousehold`): its reply stays, detached. */
  'event.householdDeleted': { subject: 'event', details: {} },
  /** The owner changed a household's link (`rotateHouseholdToken`): the old one is dead. */
  'event.householdTokenRotated': { subject: 'event', details: {} },
  /** An operator lifted a suspension (`resumeClient`, G2-14). */
  'client.resumed': { subject: 'client', details: {} },
  /**
   * An operator renamed a client (`renameClient`, G2-14). The entry says that it happened and
   * to which client, **not what the name was or became**: a name is the client's own text, and
   * the log has no word for one.
   */
  'client.renamed': { subject: 'client', details: {} },
  /**
   * An operator renewed a client's period, which restarts the count of events created in
   * it. Written beside `client.ceilingsChanged` rather than instead of it, because the
   * counter reset is the part a client disputes ("I had two events left").
   */
  'client.periodReset': {
    subject: 'client',
    details: { before: PERIOD_SNAPSHOT, after: PERIOD_SNAPSHOT },
  },
  /**
   * An operator switched an account off (`disableAccount`, G2-08 / P3-09). The subject is
   * the account's opaque id, which is all the entry needs: who it was is in `users`, and
   * the log never holds an address.
   */
  'account.disabled': { subject: 'account', details: {} },
  /** An operator switched an account back on (`enableAccount`, G2-14 part 3). */
  'account.enabled': { subject: 'account', details: {} },
  /**
   * An account was deleted, for a person's erasure request or because its client was finalised
   * (`deleteAccount`, `finalizeOffboardedClients`, G2-14 part 3). The subject is the opaque id the
   * account had, which is now **a pseudonym**: nothing in `users` answers to it any more, and the
   * actor pointer of every line the account ever wrote is nulled by the foreign key. One line per
   * client the account belonged to, carrying that client's id, so the owner's trail says that a
   * member's account is gone; one line with no client for an account that belonged to none.
   */
  'account.deleted': { subject: 'account', details: {} },
  /**
   * An account confirmed an authenticator (`confirmTotpEnrollment`, G2-13 / P3-15). The
   * subject is the account itself: there is nothing else to say, and above all not the
   * secret, the codes or the address.
   */
  'account.secondFactorEnrolled': { subject: 'account', details: {} },
  /**
   * An invitation into a client was written (`inviteToClientAsOperator`, the operator guard's
   * R1; G2-12 / P3-14). `pendingApproval` is the fact the client's owner reads it for: `true`
   * means the invitation is unusable until one of them approves it, which is what R1 requires
   * of an operator's invitation into a client that already has events. The subject is the
   * invitation's id; **never the address it was written to**, and not its role either, since
   * the vocabulary has no word for either.
   */
  'invitation.issued': { subject: 'invitation', details: { pendingApproval: detail.boolean } },
  /**
   * An owner of the client approved an invitation that was waiting for them
   * (`approveInvitation`). The actor is that owner, which is the whole content of the entry.
   */
  'invitation.approved': { subject: 'invitation', details: {} },
  /**
   * An operator asked to reset an account's password on a box that cannot mail the link, with
   * `OPERATOR_RESET_LINKS=copyLinkWithOwnerApproval`, and the request now waits for another
   * owner of the account's client (`issuePasswordResetForAccount`, R2). The subject is the
   * account whose password it is.
   */
  'account.resetRequested': { subject: 'account', details: {} },
  /**
   * An owner of the account's client approved an operator's request for a reset link
   * (`approvePasswordReset`, R2). The actor is that owner.
   */
  'account.resetApproved': { subject: 'account', details: {} },
  /**
   * A password-reset link was issued for an account **by an operator** (R2). `linkShown` says
   * whether the operator was handed the link (`true`, only ever after an owner's approval, on
   * a box with no mail relay and `copyLinkWithOwnerApproval`) or it went to the account's own
   * mailbox and nowhere else (`false`, the default and the rule). A client's owner reads this
   * line to know which of the two happened to their member.
   */
  'account.resetIssued': { subject: 'account', details: { linkShown: detail.boolean } },
  /**
   * A person accepted the terms of use by accepting an invitation (`acceptInvitation`, G2-20),
   * on a box that sets `LEGAL_TERMS_URL` and `LEGAL_TERMS_VERSION`. The subject is the account
   * that accepted and the client is the one the invitation was into (or the event's), so the
   * client's owner reads it (G2-16). `version` is the box's own, as it was when they agreed:
   * what a dispute needs ("which text did they accept?") and nothing that a person typed.
   * Written in the transaction that spends the link, so there is no acceptance without it and
   * no entry without an acceptance.
   */
  'account.termsAccepted': { subject: 'account', details: { version: detail.termsVersion } },
  /** An account removed its authenticator and its recovery codes (`disableSecondFactor`). */
  'account.secondFactorDisabled': { subject: 'account', details: {} },
  /** An account replaced its set of recovery codes (`regenerateRecoveryCodes`). */
  'account.recoveryCodesRegenerated': { subject: 'account', details: {} },
  /**
   * A recovery code was spent, to sign in or to confirm a step (`verifySecondFactor`). It
   * says how many are left, because a person down to their last code should be told by the
   * log as well as by the screen: a number, never a code.
   */
  'account.recoveryCodeUsed': { subject: 'account', details: { remaining: detail.integer } },
  /**
   * An account changed which e-mails it receives about its events (`setMailPreferences`, spec 32). The
   * subject is the account itself and nothing else is kept: not which switch, not the address. A
   * security mail is never switchable, so there is nothing here an attacker would want to read.
   */
  'account.mailPreferencesChanged': { subject: 'account', details: {} },
  /**
   * An operator approved a signup request (`approveSignup`, spec 31, ADR 0018): the client was opened and its
   * owner's invitation is out. The subject is the request's opaque id (the reserved subject type
   * `access_request`, so no table is rebuilt), the actor the operator; the client it produced is in
   * `client.created`. **Never the address or the space's name**: they are what a stranger typed.
   */
  'signup.approved': { subject: 'access_request', details: {} },
  /**
   * A signup opened an account by itself (`confirmSignup`, mode `open`, spec 37, ADR 0021): the actor is the system
   * and the subject the request's opaque id. `withPassword` says whether the person chose their password on the
   * confirmation page (the account opened in that request) or the invitation went by mail. **Never the address or
   * the space's name.**
   */
  'signup.opened': { subject: 'access_request', details: { withPassword: detail.boolean } },
  /**
   * An operator refused a signup request (`refuseSignup`). `notified` says whether the person was told
   * by mail, because "did they hear from us?" is what a complaint asks. No reason is kept, and nothing
   * of what the person typed.
   */
  'signup.refused': { subject: 'access_request', details: { notified: detail.boolean } },
  /**
   * A signup request waited the whole retention window with nobody deciding and was erased
   * (`sweepSignups`, system actor). The subject is the request's id, which is all that is left of it.
   */
  'signup.expired': { subject: 'access_request', details: {} },
  /**
   * The box's daily ceiling of confirmations (`SIGNUP_MAX_PER_DAY`) was reached, once a day. The subject is
   * the day itself (`YYYY-MM-DD`), because no request is the cause; the actor is the system. SECURITY
   * names it as the alarm for signups used to exhaust the ceiling.
   */
  'signup.dailyCeilingReached': { subject: 'access_request', details: {} },
  /**
   * An operator wrote an announcement to the hosts (`sendHostAnnouncement`, spec 32, A8). The subject is the operator's own
   * account (the subject types are a `CHECK` on `audit_log`: no new one for a line with no target of its own), and the one
   * detail is **how many accounts it was owed to**, a number: never the text, never an address.
   */
  'account.hostAnnouncementSent': { subject: 'account', details: { recipients: detail.integer } },
  /**
   * An operator set the status of a host's feedback (`setSiteFeedbackStatus`, spec 43). The subject is the operator's own
   * account (the subject types are a `CHECK` on `audit_log`), the details say which of the three states it was put in
   * (neither flag: back to new) and never the feedback, its text or its author.
   */
  'account.feedbackStatusSet': {
    subject: 'account',
    details: { published: detail.boolean, setAside: detail.boolean },
  },
} as const satisfies Record<string, AuditActionSpec>

export type AuditAction = keyof typeof AUDIT_ACTIONS

export const isAuditAction = (value: unknown): value is AuditAction =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(AUDIT_ACTIONS, value)
