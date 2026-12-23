import { makeOffboardClient } from '../application/usecases/clients/offboardClient'
import {
  makeFinalizeClient,
  makeFinalizeOffboardedClients,
} from '../application/usecases/clients/finalizeOffboardedClients'
import { makeEraseClient } from '../application/usecases/clients/eraseClient'
import { makeIssuePasswordResetForAccount } from '../application/usecases/auth/issuePasswordResetForAccount'
import { makeDeleteEmptyClient } from '../application/usecases/clients/deleteEmptyClient'
import { makeListClients } from '../application/usecases/clients/listClients'
import { makeApproveInvitation } from '../application/usecases/clients/approveInvitation'
import { makeGetClientLimits } from '../application/usecases/clients/getClientLimits'
import { makeListClientAudit } from '../application/usecases/clients/listClientAudit'
import { makeListPendingInvitations } from '../application/usecases/clients/listPendingInvitations'
import { makeApprovePasswordReset } from '../application/usecases/clients/approvePasswordReset'
import { makeInviteToClientAsOperator } from '../application/usecases/clients/inviteToClientAsOperator'
import { makeProvisionClientOwner } from '../application/usecases/clients/provisionClientOwner'
import { makeRenameClient } from '../application/usecases/clients/renameClient'
import { makeResumeClient } from '../application/usecases/clients/resumeClient'
import { makeSetClientCeilings } from '../application/usecases/clients/setClientCeilings'
import { makeSuspendClient } from '../application/usecases/clients/suspendClient'
import { makeGetSiteStats } from '../application/usecases/site/getSiteStats'
import { makeGetSiteEventState } from '../application/usecases/site/getSiteEventState'
import { makeGetSiteGuestbookState } from '../application/usecases/site/getSiteGuestbookState'
import { makeGetSitePhotoState } from '../application/usecases/site/getSitePhotoState'
import { makeLookupSiteEvents } from '../application/usecases/site/lookupSiteEvents'
import { makeSetEventPurgeHold } from '../application/usecases/site/setEventPurgeHold'
import { makeListHostAnnouncements } from '../application/usecases/site/listHostAnnouncements'
import { makeSendHostAnnouncement } from '../application/usecases/site/sendHostAnnouncement'
import { makeSetEventTakedown } from '../application/usecases/site/setEventTakedown'
import { makeSetGuestbookTakedown } from '../application/usecases/site/setGuestbookTakedown'
import { makeSetPhotoTakedown } from '../application/usecases/site/setPhotoTakedown'
import { makeGetActivationFunnel } from '../application/usecases/site/getActivationFunnel'
import { makeGetDiagnostic } from '../application/usecases/site/getDiagnostic'
import { makeListSiteAccounts } from '../application/usecases/site/listSiteAccounts'
import { makeListSiteAudit } from '../application/usecases/site/listSiteAudit'
import { makeGetSiteClientStats } from '../application/usecases/site/getSiteClientStats'
import { makeListSiteClientEvents } from '../application/usecases/site/listSiteClientEvents'
import { makeListSiteClients } from '../application/usecases/site/listSiteClients'
import { makeApproveSignup } from '../application/usecases/signups/approveSignup'
import { makeGetSignupOrigins } from '../application/usecases/signups/getSignupOrigins'
import { makeGetSiteSignupPages } from '../application/usecases/signups/getSiteSignupPages'
import { makeListSignupsForOperator } from '../application/usecases/signups/listSignupsForOperator'
import { makeRefuseSignup } from '../application/usecases/signups/refuseSignup'
import { UPSTREAM_REPOSITORY } from '../infrastructure/config/linkFields'
import type { Adapters, UseCasePolicy } from './usecases'
import { clientCreator, contactAddress, type SharedHooks } from './usecases.shared'

/** The clients slice of the use-case bag: composition only, built by `buildUseCases`. */
export const clientsUseCases = (
  adapters: Adapters,
  policy: UseCasePolicy,
  {
    invalidateReel,
    invalidateBook,
    invalidateExport,
    clearFeatured,
    eraseWallRemote,
    issueInvitation,
    takedownNotice,
    sweepHostAnnouncements,
    feedbackErasure,
  }: SharedHooks,
) => {
  const provisionClientOwner = makeProvisionClientOwner({
    createClient: clientCreator(adapters),
    issueInvitation,
    clients: adapters.clients,
    tokens: adapters.accountTokens,
    newClientDefaults: policy.newClientDefaults,
    audit: adapters.audit,
    clock: adapters.clock,
  })
  return {
    // clients
    //
    // Built whatever `SITE_ADMIN` says, like every use case: the mode decides which routes
    // are mounted (roadmap §10.9), never which use cases exist. The operator's routes call them
    // (`/api/site`, G2-14), behind `SITE_ADMIN` and `requireOperator`. The gate is the HTTP
    // layer's, so the use cases that write the audit log (§10.8) take an actor: an entry must say
    // who did it. `createClient` and `deleteEmptyClient` have no route: the first is what
    // `provisionClientOwner` builds on, and the second only removes the husk of a failed provisioning.
    createClient: clientCreator(adapters),
    /**
     * Opens a client and invites its owner (G2-09 / P3-10), behind `requireOperator` and a
     * step-up in `POST /api/site/clients` (G2-14).
     */
    provisionClientOwner,
    /**
     * The operator guard's use cases (G2-12 / P3-14, rules R1 and R2). The owner's two have
     * routes (`POST /api/client/invitations/:id/approve` and
     * `POST /api/client/password-resets/:id/approve`); the operator's two are called by
     * `/api/site/clients/:clientId/invitations` and `/api/site/accounts/:userId/password-reset`
     * (G2-14), behind `requireOperator`, the second factor and a step-up, and each reads the
     * caller's site role itself rather than trust the route to have checked it. They write invitations through the box's one issuer, so the
     * per-address queue is still one queue.
     */
    inviteToClientAsOperator: makeInviteToClientAsOperator({
      users: adapters.users,
      clients: adapters.clients,
      tokens: adapters.accountTokens,
      issueInvitation,
      audit: adapters.audit,
      clock: adapters.clock,
    }),
    approveInvitation: makeApproveInvitation({
      users: adapters.users,
      clients: adapters.clients,
      tokens: adapters.accountTokens,
      audit: adapters.audit,
      clock: adapters.clock,
    }),
    /**
     * The client's own space, read-only (G2-16 / P3-17): the caller's limits, the log of their
     * own client and what waits for their approval. Mounted only on a box with `SITE_ADMIN=on`,
     * and scoped by the caller's own roster in each use case, never by an id from the request.
     */
    getClientLimits: makeGetClientLimits({
      clients: adapters.clients,
      photos: adapters.photos,
      signups: adapters.signups,
      clock: adapters.clock,
    }),
    listClientAudit: makeListClientAudit({ clients: adapters.clients, audit: adapters.audit }),
    listPendingInvitations: makeListPendingInvitations({
      clients: adapters.clients,
      tokens: adapters.accountTokens,
      clock: adapters.clock,
    }),
    approvePasswordReset: makeApprovePasswordReset({
      users: adapters.users,
      clients: adapters.clients,
      tokens: adapters.accountTokens,
      audit: adapters.audit,
      clock: adapters.clock,
    }),
    issuePasswordResetForAccount: makeIssuePasswordResetForAccount({
      users: adapters.users,
      clients: adapters.clients,
      tokens: adapters.accountTokens,
      secrets: adapters.secretTokens,
      mailer: adapters.mailer,
      ids: adapters.ids,
      clock: adapters.clock,
      logger: adapters.logger,
      publicUrl: policy.publicUrl,
      mode: policy.operatorResetLinks,
      audit: adapters.audit,
    }),
    // The operator's side of the self-service signup (spec 31, ADR 0018): behind `/api/site/signups`, the
    // operator's gate, and a step-up for the two writes. Built whatever `SIGNUP` says, like every use case.
    listSignupsForOperator: makeListSignupsForOperator({
      signups: adapters.signups,
      users: adapters.users,
      clock: adapters.clock,
    }),
    // Where the signups come from: anonymous counters, numbers only (the "Create your wall" line).
    getSignupOrigins: makeGetSignupOrigins({ signups: adapters.signups, clock: adapters.clock }),
    getSiteSignupPages: makeGetSiteSignupPages({
      signups: adapters.signups,
      clock: adapters.clock,
    }),
    approveSignup: makeApproveSignup({
      signups: adapters.signups,
      provisionClientOwner,
      audit: adapters.audit,
      clock: adapters.clock,
      logger: adapters.logger,
    }),
    refuseSignup: makeRefuseSignup({
      signups: adapters.signups,
      mailer: adapters.mailer,
      audit: adapters.audit,
      clock: adapters.clock,
      logger: adapters.logger,
      selfHostLink: `${UPSTREAM_REPOSITORY}/blob/main/docs/OPERATING.md`,
      replyTo: contactAddress(policy.operatorContactEmail),
    }),
    // The operator's reads (G2-14): the read model and the log, and nothing else.
    listSiteClients: makeListSiteClients({ overview: adapters.siteOverview }),
    listSiteClientEvents: makeListSiteClientEvents({ overview: adapters.siteOverview }),
    getSiteClientStats: makeGetSiteClientStats({ stats: adapters.siteClientStats }),
    listSiteAccounts: makeListSiteAccounts({ overview: adapters.siteOverview }),
    listSiteAudit: makeListSiteAudit({ audit: adapters.audit }),
    getDiagnostic: makeGetDiagnostic({ facts: adapters.boxFacts }),
    getActivationFunnel: makeGetActivationFunnel({
      funnel: adapters.activationFunnel,
      clock: adapters.clock,
    }),
    // The instance statistics (spec 44): the zone is the box's own (`TZ`), where a day begins.
    getSiteStats: makeGetSiteStats({
      stats: adapters.siteStats,
      clock: adapters.clock,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
    renameClient: makeRenameClient({
      clients: adapters.clients,
      audit: adapters.audit,
      clock: adapters.clock,
    }),
    setClientCeilings: makeSetClientCeilings({
      clients: adapters.clients,
      audit: adapters.audit,
      clock: adapters.clock,
    }),
    /**
     * Freezing a client and lifting it (G2-14): `POST /api/site/clients/:clientId/suspend` and
     * `/resume`, behind the operator's gate and a step-up.
     */
    /**
     * The operator's announcements to the hosts (spec 32, lot 2, A8): `POST` and `GET /api/site/announcements`. Writing one
     * starts its first batch at once (the same sweep the retention timer runs, one pass at a time).
     */
    sendHostAnnouncement: makeSendHostAnnouncement({
      announcements: adapters.hostAnnouncements,
      audit: adapters.audit,
      ids: adapters.ids,
      clock: adapters.clock,
      mailer: adapters.mailer,
      kick: () => {
        void sweepHostAnnouncements().catch(() => {})
      },
    }),
    listHostAnnouncements: makeListHostAnnouncements({ announcements: adapters.hostAnnouncements }),
    suspendClient: makeSuspendClient({
      clients: adapters.clients,
      audit: adapters.audit,
      clock: adapters.clock,
      notice: takedownNotice.notify,
    }),
    /**
     * The operator's "remove without viewing" levers (launch review S5, G8-03): by id, with a
     * mandatory reason, behind the same gate and step-up as a suspension, audited and never in the
     * client's own trail. `/api/site/photos/:photoId/take-down|restore` and
     * `/api/site/events/:eventId/take-down|restore|purge-hold|purge-release`.
     */
    lookupSiteEvents: makeLookupSiteEvents({ events: adapters.events }),
    getSiteEventState: makeGetSiteEventState({ events: adapters.events }),
    getSitePhotoState: makeGetSitePhotoState({ photos: adapters.photos }),
    getSiteGuestbookState: makeGetSiteGuestbookState({ guestbook: adapters.guestbook }),
    setGuestbookTakedown: makeSetGuestbookTakedown({
      invalidateBook,
      invalidateExport,
      guestbook: adapters.guestbook,
      audit: adapters.audit,
      bus: adapters.bus,
      clock: adapters.clock,
      notice: takedownNotice.notify,
    }),
    setPhotoTakedown: makeSetPhotoTakedown({
      clearFeatured,
      invalidateReel,
      invalidateBook,
      invalidateExport,
      photos: adapters.photos,
      audit: adapters.audit,
      bus: adapters.bus,
      clock: adapters.clock,
      notice: takedownNotice.notify,
    }),
    setEventTakedown: makeSetEventTakedown({
      invalidateExport,
      events: adapters.events,
      audit: adapters.audit,
      bus: adapters.bus,
      clock: adapters.clock,
      notice: takedownNotice.notify,
    }),
    setEventPurgeHold: makeSetEventPurgeHold({
      events: adapters.events,
      audit: adapters.audit,
      clock: adapters.clock,
    }),
    resumeClient: makeResumeClient({
      clients: adapters.clients,
      audit: adapters.audit,
      clock: adapters.clock,
      notice: takedownNotice.notify,
    }),
    offboardClient: makeOffboardClient({
      clients: adapters.clients,
      events: adapters.events,
      audit: adapters.audit,
      clock: adapters.clock,
      notice: takedownNotice.notify,
      eraseWallRemote,
    }),
    /**
     * The immediate erasure of a client by the operator: its events and media, its signup request, the
     * accounts that were only its own and the client, with the sweep's own steps (`deleteEventWithFiles`,
     * `finalizeClient`).
     */
    eraseClient: makeEraseClient({
      clients: adapters.clients,
      events: adapters.events,
      media: adapters.media,
      memberships: adapters.memberships,
      bookFiles: adapters.bookFiles,
      exportFiles: adapters.exportFiles,
      signups: adapters.signups,
      finalizeClient: makeFinalizeClient({
        clients: adapters.clients,
        users: adapters.users,
        holdings: adapters.accountHoldings,
        audit: adapters.audit,
        clock: adapters.clock,
        feedbackErasure,
      }),
      audit: adapters.audit,
      clock: adapters.clock,
      notice: takedownNotice.prepare,
      eraseWallRemote,
      feedbackErasure,
    }),
    /**
     * The end of an offboarding (G2-14 part 3). Like `pruneAuditLog`, **not reachable from any
     * route**: `src/main/retentionSweeper.ts` is its one caller, after it purged what was due.
     */
    finalizeOffboardedClients: makeFinalizeOffboardedClients({
      clients: adapters.clients,
      users: adapters.users,
      holdings: adapters.accountHoldings,
      audit: adapters.audit,
      clock: adapters.clock,
      feedbackErasure,
    }),
    listClients: makeListClients({ clients: adapters.clients }),
    deleteEmptyClient: makeDeleteEmptyClient({ clients: adapters.clients }),
  }
}
