import { makeDeleteAccount } from '../application/usecases/site/deleteAccount'
import {
  makeAccountNotice,
  type AccountNotice,
} from '../application/usecases/notices/accountNotice'
import {
  makeNotifyJobDone,
  type NotifyJobDone,
} from '../application/usecases/notices/notifyJobDone'
import {
  makeNotifyInvitationAccepted,
  type NotifyInvitationAccepted,
} from '../application/usecases/notices/notifyInvitationAccepted'
import {
  makeSweepHostAnnouncements,
  type SweepHostAnnouncements,
} from '../application/usecases/notices/sweepHostAnnouncements'
import {
  makeNotifyTakedown,
  type NotifyTakedown,
} from '../application/usecases/notices/notifyTakedown'
import { EmailAddress } from '../domain/users/emailAddress'
import {
  makeFeedbackErasure,
  type FeedbackErasure,
} from '../application/usecases/feedback/feedbackErasure'
import {
  makeFeedbackOperatorNotice,
  type FeedbackOperatorNotice,
} from '../application/usecases/feedback/feedbackOperatorNotice'
import { makeAcceptInvitation } from '../application/usecases/auth/acceptInvitation'
import { makeIssueInvitation } from '../application/usecases/auth/issueInvitation'
import { makeVerifySecondFactor } from '../application/usecases/auth/verifySecondFactor'
import { makeRecordEngagement } from '../application/usecases/stats/recordEngagement'
import { makeInvalidateReel } from '../application/usecases/highlights/invalidateReel'
import type { InvalidateBook } from '../application/usecases/book/invalidateAlbumBook'
import { makeInvalidateAlbumBook } from '../application/usecases/book/invalidateAlbumBook'
import { makeInvalidateAndRepairBook } from '../application/usecases/book/invalidateAndRepairBook'
import { makeInvalidateAlbumExport } from '../application/usecases/exports/invalidateAlbumExport'
import { makeCreateClient } from '../application/usecases/clients/createClient'
import {
  makeClearFeatured,
  makeEraseWallRemote,
} from '../application/usecases/wallRemote/releaseWallRemote'
import {
  makeGuestMailReceipts,
  type GuestMailReceiptDeps,
  type GuestMailReceipts,
} from '../application/usecases/guestMail/guestReceipts'
import {
  makePromoteGuestMail,
  type PromoteGuestMail,
} from '../application/usecases/guestMail/promoteGuestMail'
import {
  makeGuestCancelMails,
  type GuestCancelMails,
} from '../application/usecases/guestMail/cancelGuestMails'
import {
  makeGuestAlbumMails,
  type GuestAlbumMails,
} from '../application/usecases/guestMail/albumGuestMails'
import { makeGuestRecover } from '../application/usecases/guestMail/guestRecover'
import type { GuestRecover } from '../application/usecases/guestMail/guestRecover'
import { createGuestMailGate } from '../application/usecases/guestMail/guestMailGate'
import { makeGuestMailGateReader } from '../application/usecases/guestMail/guestMailGateReader'
import type { Adapters, UseCasePolicy } from './usecases'

/** The ports every gallery use case's access rule reads. */
export const galleryAccess = (adapters: Adapters) => ({
  shareLinks: adapters.shareLinks,
  events: adapters.events,
  memberships: adapters.memberships,
  signer: adapters.gallerySigner,
  clock: adapters.clock,
})

/**
 * One instance of the second-factor check per caller. The check holds no state of its own; what
 * is counted across calls (a sign-in's guesses) lives in `adapters.signInAttempts`, which is one
 * object for the whole box, so every instance reads the same count.
 */
export const verifySecondFactorFrom = (adapters: Adapters) =>
  makeVerifySecondFactor({
    users: adapters.users,
    factors: adapters.secondFactors,
    vault: adapters.mfaVault,
    engine: adapters.totpEngine,
    secrets: adapters.secretTokens,
    attempts: adapters.signInAttempts,
    audit: adapters.audit,
    clock: adapters.clock,
    logger: adapters.logger,
  })

/**
 * The ports that read an invitation and judge it, which the preview and the acceptance share
 * so what a page shows and what an acceptance does are one reading of one link.
 */
export const invitationReaders = (adapters: Adapters) => ({
  tokens: adapters.accountTokens,
  secrets: adapters.secretTokens,
  events: adapters.events,
  clients: adapters.clients,
  memberships: adapters.memberships,
  users: adapters.users,
})

export const invitationIssuer = (adapters: Adapters, policy: UseCasePolicy) =>
  makeIssueInvitation({
    tokens: adapters.accountTokens,
    secrets: adapters.secretTokens,
    mailer: adapters.mailer,
    ids: adapters.ids,
    clock: adapters.clock,
    logger: adapters.logger,
    publicUrl: policy.publicUrl,
  })

/**
 * The acceptance of an invitation, built once for its two callers: the invitee's own route and, since spec 37,
 * the signup confirmation, which accepts in the request that proved the mailbox. One composition, so what is
 * written (the terms, the welcome mail, the host's notice) is the same whichever way the account was born.
 */
export const invitationAcceptor = (
  adapters: Adapters,
  policy: UseCasePolicy,
  invitationNotice: Pick<NotifyInvitationAccepted, 'notify'>,
) =>
  makeAcceptInvitation({
    ...invitationReaders(adapters),
    users: adapters.users,
    hasher: adapters.passwordHasher,
    acceptance: adapters.invitationAcceptance,
    ids: adapters.ids,
    clock: adapters.clock,
    terms: policy.termsOfUse,
    mailer: adapters.mailer,
    signupMode: policy.signup.mode,
    welcome: policy.signup.welcome,
    logger: adapters.logger,
    onAccepted: invitationNotice.notify,
  })

/** The one erasure of an account, shared by the operator's route and the person's own. */
export const accountDeleter = (
  adapters: Adapters,
  notice: AccountNotice,
  feedbackErasure: FeedbackErasure,
) =>
  makeDeleteAccount({
    notice,
    feedbackErasure,
    users: adapters.users,
    clients: adapters.clients,
    holdings: adapters.accountHoldings,
    audit: adapters.audit,
    clock: adapters.clock,
  })

export const clientCreator = (adapters: Adapters) =>
  makeCreateClient({
    clients: adapters.clients,
    ids: adapters.ids,
    clock: adapters.clock,
  })

export interface SharedHooks {
  readonly issueInvitation: ReturnType<typeof invitationIssuer>
  readonly invalidateReel: ReturnType<typeof makeInvalidateReel>
  readonly invalidateBook: InvalidateBook
  readonly invalidateExport: ReturnType<typeof makeInvalidateAlbumExport>
  readonly engagement: ReturnType<typeof makeRecordEngagement>
  /** Ends the wall remote's featuring of a photograph that leaves `published` or goes (spec 40). */
  readonly clearFeatured: ReturnType<typeof makeClearFeatured>
  /** Erases the wall remote's state when an event leaves `live` (spec 40). */
  readonly eraseWallRemote: ReturnType<typeof makeEraseWallRemote>
  /** The mails that tell a holder what was done to the account (spec 32, A1), one for the whole box. */
  readonly accountNotice: AccountNotice
  /** The mail that tells a host a long job is over (spec 32, A2): the three builders are given its `notify`. */
  readonly jobNotice: NotifyJobDone
  /** The mail that tells a host an invitation was accepted (spec 32, A6). */
  readonly invitationNotice: NotifyInvitationAccepted
  /** The announcements to the hosts, by batches (spec 32, A8): one sweep for the box, so the operator's first batch and the timer's pass never overlap. */
  readonly sweepHostAnnouncements: SweepHostAnnouncements
  /** The mail that tells a host what the operator did (spec 32, A4): the operator's use cases are given its `notify`. */
  readonly takedownNotice: NotifyTakedown
  /** Tells the operator of a feedback (spec 43). Never rejects. */
  readonly feedbackNotice: FeedbackOperatorNotice
  /** The withdrawal rule of a host's feedback, for the deletion of an account and the erasure of a client (spec 43). */
  readonly feedbackErasure: FeedbackErasure
  /** The address a guest gives with a reply and G1, the receipt (spec 45): one for the box, so tests and shutdown can wait on it. */
  readonly guestMail: GuestMailReceipts
  /** G2, the recovery of a lost link (spec 45): one for the box, so tests and shutdown can wait on it. */
  readonly guestRecover: GuestRecover
  /** G3, the mail of a promotion from the waiting list (spec 45): given to the host's correction of a reply. */
  readonly guestPromotion: PromoteGuestMail
  /** G8 and G8b, the cancellation and the restoration of the party (spec 45). */
  readonly guestCancel: GuestCancelMails
  /** G7, the gallery link mailed to the guests who asked (spec 45). */
  readonly guestAlbum: GuestAlbumMails
}

/**
 * The collaborators every guest mail goes through (spec 45, ADR 0030), built once per box: the ledger, the counters, the budget, the
 * relay and the gate read at every send. Shared by the use cases and the retention sweep.
 */
export const buildGuestMailDeps = (
  adapters: Adapters,
  policy: UseCasePolicy,
): GuestMailReceiptDeps => ({
  ledger: adapters.guestMailLedger,
  contacts: adapters.guestContacts,
  rsvps: adapters.guestRsvps,
  throttle: adapters.guestMailThrottle,
  budget: adapters.mailBudget,
  mailer: adapters.mailer,
  logger: adapters.logger,
  digest: (text) => adapters.secretTokens.digestOf(text),
  // Read at every send: GUEST_MAILS, the invitation's switch, the event and its client.
  gate: createGuestMailGate(
    policy.guestMails,
    makeGuestMailGateReader({
      events: adapters.events,
      invites: adapters.guestInvites,
      clients: adapters.clients,
    }),
  ),
  secrets: adapters.secretTokens,
  publicUrl: policy.publicUrl,
})

/**
 * The four collaborators more than one slice shares, built once per box.
 *
 * **One issuer for the whole box.** The per-address queue that keeps the cap and the one-live-link
 * rule true under concurrency lives inside it, so two instances would be two queues, and a host
 * inviting an address at the moment the operator opens a client for it would race past both.
 *
 * **One hook for every way a photograph leaves the evening** (spec 08): the five use cases that
 * remove or un-publish one call it first, so a highlight reel never shows what was taken out.
 * `reelInvalidation.guard.test.ts` fails the build when a new path forgets it.
 *
 * **The same for the photo book** (spec 04): awaited by the use cases that remove or un-publish a
 * photo or change a caption, before the bytes go. `bookInvalidation.guard.test.ts` fails the build
 * when a new path forgets it.
 *
 * **And for the verified archive the box keeps** (spec 22): awaited, before the bytes go, by every path that
 * takes a photograph, a clip or a message out of the evening, and by a reopening. A guest who erased
 * themselves must not survive in a copy the box holds. `exportInvalidation.guard.test.ts` fails the
 * build when a new path forgets it.
 *
 * And the after-party counters (spec 05): one writer, shared by the two gallery use cases.
 */
export const buildSharedHooks = (adapters: Adapters, policy: UseCasePolicy): SharedHooks => {
  const feedbackNotice = makeFeedbackOperatorNotice({
    mailer: adapters.mailer,
    to: contactAddress(policy.hostFeedback.notifyEmail),
    clients: adapters.clients,
    publicUrl: policy.publicUrl,
    logger: adapters.logger,
  })
  const feedbackErasure = makeFeedbackErasure({
    feedback: adapters.hostFeedback,
    notice: feedbackNotice,
    clock: adapters.clock,
  })
  const guestMailDeps = buildGuestMailDeps(adapters, policy)
  return {
    feedbackNotice,
    feedbackErasure,
    guestMail: makeGuestMailReceipts(guestMailDeps),
    guestPromotion: makePromoteGuestMail(guestMailDeps),
    guestCancel: makeGuestCancelMails({
      ...guestMailDeps,
      rsvps: adapters.guestRsvps,
      contacts: adapters.guestContacts,
    }),
    guestAlbum: makeGuestAlbumMails({
      ...guestMailDeps,
      rsvps: adapters.guestRsvps,
      contacts: adapters.guestContacts,
      invites: adapters.guestInvites,
    }),
    guestRecover: makeGuestRecover({
      ...guestMailDeps,
      rsvps: adapters.guestRsvps,
      contacts: adapters.guestContacts,
      events: adapters.events,
      invites: adapters.guestInvites,
      households: adapters.guestHouseholds,
      clock: adapters.clock,
    }),
    issueInvitation: invitationIssuer(adapters, policy),
    accountNotice: makeAccountNotice({
      users: adapters.users,
      clients: adapters.clients,
      mailer: adapters.mailer,
      budget: adapters.mailBudget,
      clock: adapters.clock,
      logger: adapters.logger,
      publicUrl: policy.publicUrl,
      operatorContact: contactAddress(policy.operatorContactEmail),
    }),
    jobNotice: makeNotifyJobDone({
      events: adapters.events,
      clients: adapters.clients,
      memberships: adapters.memberships,
      notices: adapters.eventMailNotices,
      budget: adapters.mailBudget,
      mailer: adapters.mailer,
      clock: adapters.clock,
      logger: adapters.logger,
      publicUrl: policy.publicUrl,
      hostMailNotices: policy.hostMailNotices,
    }),
    invitationNotice: makeNotifyInvitationAccepted({
      events: adapters.events,
      clients: adapters.clients,
      memberships: adapters.memberships,
      budget: adapters.mailBudget,
      mailer: adapters.mailer,
      clock: adapters.clock,
      logger: adapters.logger,
      publicUrl: policy.publicUrl,
      hostMailNotices: policy.hostMailNotices,
    }),
    sweepHostAnnouncements: makeSweepHostAnnouncements({
      announcements: adapters.hostAnnouncements,
      budget: adapters.mailBudget,
      mailer: adapters.mailer,
      clock: adapters.clock,
      logger: adapters.logger,
      operatorContact: contactAddress(policy.operatorContactEmail),
    }),
    takedownNotice: makeNotifyTakedown({
      events: adapters.events,
      clients: adapters.clients,
      users: adapters.users,
      memberships: adapters.memberships,
      budget: adapters.mailBudget,
      mailer: adapters.mailer,
      clock: adapters.clock,
      logger: adapters.logger,
      operatorContact: contactAddress(policy.operatorContactEmail),
    }),
    clearFeatured: makeClearFeatured({
      wallRemote: adapters.wallRemote,
      bus: adapters.bus,
      clock: adapters.clock,
    }),
    eraseWallRemote: makeEraseWallRemote({ wallRemote: adapters.wallRemote, bus: adapters.bus }),
    invalidateReel: makeInvalidateReel({
      reels: adapters.reels,
      media: adapters.media,
      clock: adapters.clock,
      logger: adapters.logger,
    }),
    invalidateBook: makeInvalidateAndRepairBook({
      invalidate: makeInvalidateAlbumBook({
        books: adapters.books,
        bookFiles: adapters.bookFiles,
        bus: adapters.bus,
        clock: adapters.clock,
        logger: adapters.logger,
      }),
      repairer: adapters.bookDraftRepairer,
      logger: adapters.logger,
    }),
    invalidateExport: makeInvalidateAlbumExport({
      exports: adapters.exports,
      exportFiles: adapters.exportFiles,
      bus: adapters.bus,
      clock: adapters.clock,
      logger: adapters.logger,
    }),
    engagement: makeRecordEngagement({
      stats: adapters.eventStats,
      clock: adapters.clock,
      logger: adapters.logger,
    }),
  }
}

/** The configured contact as an address, or `null` (configuration already refused a malformed one). */
export const contactAddress = (value: string | null): EmailAddress | null => {
  if (value === null) return null
  const parsed = EmailAddress.create(value)
  return parsed.ok ? parsed.value : null
}
