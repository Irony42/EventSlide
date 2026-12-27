import type { HttpDeps } from './types'
import type { PresenterContext } from './presenters/presenters'
import type { AuthenticateUser } from '../../application/usecases/auth/authenticateUser'
import type { AcceptInvitation } from '../../application/usecases/auth/acceptInvitation'
import type { ChangePassword } from '../../application/usecases/auth/changePassword'
import type { DeleteOwnAccount } from '../../application/usecases/auth/deleteOwnAccount'
import type { PreviewInvitation } from '../../application/usecases/auth/previewInvitation'
import type { ConfirmTotpEnrollment } from '../../application/usecases/auth/confirmTotpEnrollment'
import type { DisableSecondFactor } from '../../application/usecases/auth/disableSecondFactor'
import type { EnrollTotp } from '../../application/usecases/auth/enrollTotp'
import type { RegenerateRecoveryCodes } from '../../application/usecases/auth/regenerateRecoveryCodes'
import type { RegisterModerator } from '../../application/usecases/auth/registerModerator'
import type { ConfirmSignup } from '../../application/usecases/signups/confirmSignup'
import type { PreviewSignupConfirmation } from '../../application/usecases/signups/previewSignupConfirmation'
import type { RequestSignup } from '../../application/usecases/signups/requestSignup'
import type { RequestPasswordReset } from '../../application/usecases/auth/requestPasswordReset'
import type { ResetPassword } from '../../application/usecases/auth/resetPassword'
import type { RevokeOtherSessions } from '../../application/usecases/auth/revokeOtherSessions'
import type { MarkTourSeen } from '../../application/usecases/auth/markTourSeen'
import type { StepUp } from '../../application/usecases/auth/stepUp'
import type { VerifySecondFactor } from '../../application/usecases/auth/verifySecondFactor'

import type { IssuePasswordResetForAccount } from '../../application/usecases/auth/issuePasswordResetForAccount'

import type { ApproveInvitation } from '../../application/usecases/clients/approveInvitation'
import type { ApprovePasswordReset } from '../../application/usecases/clients/approvePasswordReset'
import type { InviteToClientAsOperator } from '../../application/usecases/clients/inviteToClientAsOperator'
import type { ProvisionClientOwner } from '../../application/usecases/clients/provisionClientOwner'
import type { ApproveSignup } from '../../application/usecases/signups/approveSignup'
import type {
  DecideFeedbackAsk,
  DeleteMyFeedback,
  GetMyFeedback,
  SubmitFeedback,
  WithdrawFeedbackPublication,
} from '../../application/usecases/feedback/myFeedback'
import type {
  DeleteSiteFeedback,
  ListSiteFeedback,
  SetSiteFeedbackStatus,
} from '../../application/usecases/feedback/siteFeedback'
import type { ListHostAnnouncements } from '../../application/usecases/site/listHostAnnouncements'
import type { SendHostAnnouncement } from '../../application/usecases/site/sendHostAnnouncement'
import type { GetSignupOrigins } from '../../application/usecases/signups/getSignupOrigins'
import type { GetSiteSignupPages } from '../../application/usecases/signups/getSiteSignupPages'
import type { ListSignupsForOperator } from '../../application/usecases/signups/listSignupsForOperator'
import type { RefuseSignup } from '../../application/usecases/signups/refuseSignup'
import type { RenameClient } from '../../application/usecases/clients/renameClient'
import type { ResumeClient } from '../../application/usecases/clients/resumeClient'
import type { DisableAccount } from '../../application/usecases/auth/disableAccount'
import type { EnableAccount } from '../../application/usecases/auth/enableAccount'
import type { DeleteAccount } from '../../application/usecases/site/deleteAccount'
import type { OffboardClient } from '../../application/usecases/clients/offboardClient'
import type { EraseClient } from '../../application/usecases/clients/eraseClient'
import type { SetClientCeilings } from '../../application/usecases/clients/setClientCeilings'
import type { SuspendClient } from '../../application/usecases/clients/suspendClient'
import type { GetSiteEventState } from '../../application/usecases/site/getSiteEventState'
import type { GetSiteGuestbookState } from '../../application/usecases/site/getSiteGuestbookState'
import type { GetSitePhotoState } from '../../application/usecases/site/getSitePhotoState'
import type { LookupSiteEvents } from '../../application/usecases/site/lookupSiteEvents'
import type { SetEventPurgeHold } from '../../application/usecases/site/setEventPurgeHold'
import type { SetEventTakedown } from '../../application/usecases/site/setEventTakedown'
import type { SetGuestbookTakedown } from '../../application/usecases/site/setGuestbookTakedown'
import type { SetPhotoTakedown } from '../../application/usecases/site/setPhotoTakedown'
import type { GetSiteStats } from '../../application/usecases/site/getSiteStats'
import type { RecordEngagement } from '../../application/usecases/stats/recordEngagement'
import type { GetActivationFunnel } from '../../application/usecases/site/getActivationFunnel'
import type { GetDiagnostic } from '../../application/usecases/site/getDiagnostic'
import type { GetServerStatus } from '../../application/usecases/site/getServerStatus'
import type { ListSiteAccounts } from '../../application/usecases/site/listSiteAccounts'
import type { ListSiteAudit } from '../../application/usecases/site/listSiteAudit'
import type { GetSiteClientStats } from '../../application/usecases/site/getSiteClientStats'
import type { ListSiteClientEvents } from '../../application/usecases/site/listSiteClientEvents'
import type { ListSiteClients } from '../../application/usecases/site/listSiteClients'
import type { GetClientLimits } from '../../application/usecases/clients/getClientLimits'
import type { ListClientAudit } from '../../application/usecases/clients/listClientAudit'
import type { ListPendingInvitations } from '../../application/usecases/clients/listPendingInvitations'
import type { GetEventView } from '../../application/usecases/events/getEventView'

import type { ChangeEventStatus } from '../../application/usecases/events/changeEventStatus'
import type { CreateEvent } from '../../application/usecases/events/createEvent'
import type { DuplicateEvent } from '../../application/usecases/events/duplicateEvent'
import type { GetEventBySlug } from '../../application/usecases/events/getEventBySlug'
import type { ListEventsForHost } from '../../application/usecases/events/listEventsForHost'
import type { ListModerators } from '../../application/usecases/events/listModerators'
import type { GetEventLogoMedia } from '../../application/usecases/brand/getEventLogoMedia'
import type { RemoveEventLogo } from '../../application/usecases/brand/removeEventLogo'
import type { SetEventLogo } from '../../application/usecases/brand/setEventLogo'
import type { GetVenuePhotoMedia } from '../../application/usecases/venue/getVenuePhotoMedia'
import type { RemoveVenuePhoto } from '../../application/usecases/venue/removeVenuePhoto'
import type { SetVenuePhoto } from '../../application/usecases/venue/setVenuePhoto'
import type { RenameEvent } from '../../application/usecases/events/renameEvent'
import type { RemoveMember } from '../../application/usecases/events/removeMember'
import type { ChangeMemberRole } from '../../application/usecases/events/changeMemberRole'
import type {
  ListModeratorInvitations,
  RevokeModeratorInvitation,
} from '../../application/usecases/events/moderatorInvitations'
import type { PurgeEvent } from '../../application/usecases/events/purgeEvent'
import type { ResolveJoinCode } from '../../application/usecases/events/resolveJoinCode'
import type { RotateJoinCode } from '../../application/usecases/events/rotateJoinCode'
import type { SetEventDate } from '../../application/usecases/events/setEventDate'
import type { GetEventDateNotice } from '../../application/usecases/events/getEventDateNotice'
import type { ScheduleEvent } from '../../application/usecases/events/scheduleEvent'
import type { UpdateEventSettings } from '../../application/usecases/events/updateEventSettings'
import type { AcknowledgePreparation } from '../../application/usecases/preparation/acknowledgePreparation'
import type { EndTestSession } from '../../application/usecases/preparation/endTestSession'
import type { GetPreparation } from '../../application/usecases/preparation/getPreparation'
import type { StartTestSession } from '../../application/usecases/preparation/startTestSession'
import type { MarkWallSeen } from '../../application/usecases/preparation/markWallSeen'
import type { RetractPreparation } from '../../application/usecases/preparation/retractPreparation'
import type { SetPreparationDismissed } from '../../application/usecases/preparation/setPreparationDismissed'

import type { AcknowledgePrivacyNotice } from '../../application/usecases/guests/acknowledgePrivacyNotice'
import type { GetPrivacyNotice } from '../../application/usecases/guests/getPrivacyNotice'
import type { JoinEvent } from '../../application/usecases/guests/joinEvent'
import type { GetEventStats } from '../../application/usecases/stats/getEventStats'
import type { ListGuests } from '../../application/usecases/guests/listGuests'
import type { EraseGuestContribution } from '../../application/usecases/guests/eraseGuestContribution'
import type { RenameGuest } from '../../application/usecases/guests/renameGuest'
import type { RevokeGuest } from '../../application/usecases/guests/revokeGuest'

import type { GetModerationQueue } from '../../application/usecases/moderation/getModerationQueue'
import type { ModeratePhoto } from '../../application/usecases/moderation/moderatePhoto'
import type { ModeratePhotosBulk } from '../../application/usecases/moderation/moderatePhotosBulk'

import type { GetClipJob } from '../../application/usecases/clips/getClipJob'
import type { UploadClip } from '../../application/usecases/clips/uploadClip'

import type { DeletePhoto } from '../../application/usecases/photos/deletePhoto'
import type { GetReelMedia } from '../../application/usecases/highlights/getReelMedia'
import type { RequestReel } from '../../application/usecases/highlights/requestReel'
import type { ExportHighlights } from '../../application/usecases/highlights/exportHighlights'
import type { DeleteAlbumBook } from '../../application/usecases/book/deleteAlbumBook'
import type { DownloadAlbumBook } from '../../application/usecases/book/downloadAlbumBook'
import type { CreateBookDraft } from '../../application/usecases/book/createBookDraft'
import type { DeleteBookDraft } from '../../application/usecases/book/deleteBookDraft'
import type { EditBookDraft } from '../../application/usecases/book/editBookDraft'
import type { GetBookDraft } from '../../application/usecases/book/getBookDraft'
import type { RecomposeBookDraft } from '../../application/usecases/book/recomposeBookDraft'
import type { GetAlbumBook } from '../../application/usecases/book/getAlbumBook'
import type { PreviewAlbumBook } from '../../application/usecases/book/previewAlbumBook'
import type { PreviewBookDraft } from '../../application/usecases/book/previewBookDraft'
import type { RequestAlbumBook } from '../../application/usecases/book/requestAlbumBook'
import type { DownloadAlbumExport } from '../../application/usecases/exports/downloadAlbumExport'
import type { GetAlbumExport } from '../../application/usecases/exports/getAlbumExport'
import type { RequestAlbumExport } from '../../application/usecases/exports/requestAlbumExport'
import type { GetHighlights } from '../../application/usecases/highlights/getHighlights'
import type { PreselectHighlights } from '../../application/usecases/highlights/preselectHighlights'
import type { SetPhotoHighlight } from '../../application/usecases/highlights/setPhotoHighlight'
import type { ExportAlbum } from '../../application/usecases/photos/exportAlbum'
import type { GetPhotoMedia } from '../../application/usecases/photos/getPhotoMedia'
import type { SaveGuestPhoto } from '../../application/usecases/photos/saveGuestPhoto'
import type { IdentifyMediaViewer } from '../../application/usecases/photos/identifyMediaViewer'
import type { ListEventPhotos } from '../../application/usecases/photos/listEventPhotos'
import type { ListGuestPhotos } from '../../application/usecases/photos/listGuestPhotos'
import type { SetPhotoCaption } from '../../application/usecases/photos/setPhotoCaption'
import type { UploadPhotos } from '../../application/usecases/photos/uploadPhotos'

import type { GetPhotoReactions } from '../../application/usecases/reactions/getPhotoReactions'
import type { GetTopPhotos } from '../../application/usecases/reactions/getTopPhotos'
import type { ReactToPhoto } from '../../application/usecases/reactions/reactToPhoto'
import type { WithdrawReaction } from '../../application/usecases/reactions/withdrawReaction'

import type { GetWallPlaylist } from '../../application/usecases/slideshow/getWallPlaylist'

import type { CreateGuestbookEntry } from '../../application/usecases/guestbook/createGuestbookEntry'
import type { DeleteGuestbookEntry } from '../../application/usecases/guestbook/deleteGuestbookEntry'
import type { GetGuestbookVoiceMedia } from '../../application/usecases/guestbook/getGuestbookVoiceMedia'
import type { KeepPendingGuestbookVoices } from '../../application/usecases/guestbook/keepPendingGuestbookVoices'
import type { ListGuestbookQueue } from '../../application/usecases/guestbook/listGuestbookQueue'
import type { ListMyGuestbookEntries } from '../../application/usecases/guestbook/listMyGuestbookEntries'
import type { ModerateGuestbookEntry } from '../../application/usecases/guestbook/moderateGuestbookEntry'
import type { OpenGuestbookVoice } from '../../application/usecases/guestbook/openGuestbookVoice'
import type { StageGuestbookVoice } from '../../application/usecases/guestbook/stageGuestbookVoice'
import type { ViewGuestInvite } from '../../application/usecases/guestInvites/viewGuestInvite'
import type { GetGuestInviteLogoMedia } from '../../application/usecases/guestInvites/getGuestInviteLogoMedia'
import type { GetGuestInvite } from '../../application/usecases/guestInvites/getGuestInvite'
import type { GetEventMenu, SaveEventMenu } from '../../application/usecases/events/eventMenu'
import type { SaveGuestInvite } from '../../application/usecases/guestInvites/saveGuestInvite'
import type { EnableGuestInvite } from '../../application/usecases/guestInvites/enableGuestInvite'
import type {
  CancelGuestInvite,
  PreviewGuestInviteCancellation,
  RestoreGuestInvite,
} from '../../application/usecases/guestInvites/cancelGuestInvite'
import type { DisableGuestInvite } from '../../application/usecases/guestInvites/disableGuestInvite'
import type { RotateGuestInviteToken } from '../../application/usecases/guestInvites/rotateGuestInviteToken'
import type { GetRsvpForm } from '../../application/usecases/guestRsvps/getRsvpForm'
import type { SaveRsvpForm } from '../../application/usecases/guestRsvps/saveRsvpForm'
import type { ViewOwnMail } from '../../application/usecases/guestRsvps/viewOwnMail'
import type { GuestRecover } from '../../application/usecases/guestMail/guestRecover'
import type { StopGuestMails } from '../../application/usecases/guestMail/stopGuestMails'
import type { SubmitRsvp } from '../../application/usecases/guestRsvps/submitRsvp'
import type {
  DeleteOwnRsvp,
  GetOwnRsvp,
  UpdateOwnRsvp,
} from '../../application/usecases/guestRsvps/ownRsvp'
import type { CloseRsvps } from '../../application/usecases/guestRsvps/closeRsvps'
import type { ListRsvps } from '../../application/usecases/guestRsvps/listRsvps'
import type { HostAddRsvp } from '../../application/usecases/guestRsvps/hostAddRsvp'
import type { HostUpdateRsvp } from '../../application/usecases/guestRsvps/hostUpdateRsvp'
import type { HostDeleteRsvp } from '../../application/usecases/guestRsvps/hostDeleteRsvp'
import type { ExportRsvps } from '../../application/usecases/guestRsvps/exportRsvps'
import type {
  GetPushKey,
  SubscribePush,
  UnsubscribePush,
  UnsubscribePushEverywhere,
} from '../../application/usecases/push/pushSubscriptions'
import type { PostAbsentNote } from '../../application/usecases/guestRsvps/postAbsentNote'
import type {
  GetMailPreferences,
  SetMailPreferences,
} from '../../application/usecases/notices/mailPreferences'
import type { SetRsvpDigest } from '../../application/usecases/guestRsvps/setRsvpDigest'
import type { MarkRsvpsSeen } from '../../application/usecases/guestRsvps/markRsvpsSeen'
import type { ListHouseholds } from '../../application/usecases/guestRsvps/listHouseholds'
import type { SaveHousehold } from '../../application/usecases/guestRsvps/saveHousehold'
import type { ImportHouseholds } from '../../application/usecases/guestRsvps/importHouseholds'
import type { DeleteHousehold } from '../../application/usecases/guestRsvps/deleteHousehold'
import type {
  MarkHouseholdReminded,
  RotateHouseholdToken,
} from '../../application/usecases/guestRsvps/householdActs'
import type { AttachRsvpToHousehold } from '../../application/usecases/guestRsvps/attachRsvpToHousehold'
import type { ViewHousehold } from '../../application/usecases/guestRsvps/viewHousehold'
import type { ViewInviteAddress } from '../../application/usecases/guestRsvps/viewInviteAddress'
import type { CountUnseenRsvps } from '../../application/usecases/guestRsvps/countUnseenRsvps'
import type { CreateAnnouncement } from '../../application/usecases/announcements/createAnnouncement'
import type { DeleteAnnouncement } from '../../application/usecases/announcements/deleteAnnouncement'
import type { LaunchAnnouncement } from '../../application/usecases/announcements/launchAnnouncement'
import type { EndAnnouncement } from '../../application/usecases/announcements/endAnnouncement'
import type { GetWallRemote } from '../../application/usecases/wallRemote/getWallRemote'
import type {
  FeaturePhoto,
  WallRemoteCommand,
} from '../../application/usecases/wallRemote/changeWallRemote'
import type { ListAnnouncements } from '../../application/usecases/announcements/listAnnouncements'
import type { ListBindings } from '../../application/usecases/channels/listBindings'
import type { UnbindConversation } from '../../application/usecases/channels/unbindConversation'
import type { UpdateAnnouncement } from '../../application/usecases/announcements/updateAnnouncement'
import type { RevealEvent } from '../../application/usecases/events/revealEvent'
import type { StartChallenge } from '../../application/usecases/challenges/startChallenge'
import type { GetChallenge } from '../../application/usecases/challenges/getChallenge'
import type { StopChallenge } from '../../application/usecases/challenges/stopChallenge'
import type { CreateMission } from '../../application/usecases/missions/createMission'
import type { DeleteMission } from '../../application/usecases/missions/deleteMission'
import type { GetGuestChecklist } from '../../application/usecases/missions/getGuestChecklist'
import type { ListMissions } from '../../application/usecases/missions/listMissions'
import type { UpdateMission } from '../../application/usecases/missions/updateMission'

import type { CreateShareLink } from '../../application/usecases/gallery/createShareLink'
import type {
  CheckGalleryArchive,
  DownloadGalleryArchive,
} from '../../application/usecases/gallery/downloadGalleryArchive'
import type { GetGalleryMedia } from '../../application/usecases/gallery/getGalleryMedia'
import type { GetGuestAlbumMails } from '../../application/usecases/gallery/getGuestAlbumMails'
import type { GetShareLink } from '../../application/usecases/gallery/getShareLink'
import type { ListGalleryPhotos } from '../../application/usecases/gallery/listGalleryPhotos'
import type { OpenGallery } from '../../application/usecases/gallery/openGallery'
import type { RevokeShareLink } from '../../application/usecases/gallery/revokeShareLink'
import type { UnlockGallery } from '../../application/usecases/gallery/unlockGallery'

/**
 * What the HTTP layer needs from the application.
 *
 * Declared here rather than imported from `src/main`, because the boundary rules
 * forbid `src/interface` reaching into the composition root — and rightly: this way
 * the HTTP layer states its requirements and the container proves it satisfies them,
 * rather than the HTTP layer being shaped by whatever the container happens to build.
 *
 * `bootstrapOwner`, `purgeExpiredEvents` and `applyEventSchedules` are deliberately
 * absent: they are startup and scheduled work, with no route, and listing them here
 * would invite one. `scheduleEvent` is the host-facing half of the last of those, and
 * that one does have a route.
 *
 * `transcodeNextClip` and `recoverClipJobs` are absent for the same reason, and the
 * reason is sharper for them: both drain a queue across **every** event on the box, so a
 * route in front of either would be an endpoint with no tenant to scope it to.
 *
 * `pruneAuditLog` is absent for the sharpest reason of all: it is the one thing that ever
 * deletes from the append-only audit log (roadmap §10.8), and the retention sweep is its
 * only caller. A route that could trigger it is a route that could shorten the log's memory.
 */
export interface HttpUseCases {
  // auth
  readonly authenticateUser: AuthenticateUser
  readonly changePassword: ChangePassword
  readonly deleteOwnAccount: DeleteOwnAccount
  readonly revokeOtherSessions: RevokeOtherSessions
  readonly markTourSeen: MarkTourSeen
  readonly requestPasswordReset: RequestPasswordReset
  readonly resetPassword: ResetPassword
  readonly verifySecondFactor: VerifySecondFactor
  readonly enrollTotp: EnrollTotp
  readonly confirmTotpEnrollment: ConfirmTotpEnrollment
  readonly stepUp: StepUp
  readonly regenerateRecoveryCodes: RegenerateRecoveryCodes
  readonly disableSecondFactor: DisableSecondFactor
  readonly registerModerator: RegisterModerator
  readonly previewInvitation: PreviewInvitation
  readonly acceptInvitation: AcceptInvitation

  // the client's own space (G2-12 / P3-14): the owner's half of R1
  readonly approveInvitation: ApproveInvitation
  // ... and what it reads of its own space (G2-16 / P3-17), each scoped by the caller's roster
  readonly getClientLimits: GetClientLimits
  readonly listClientAudit: ListClientAudit
  readonly listPendingInvitations: ListPendingInvitations

  // the owner's half of R2 (G2-14 / P3-13): another owner of an account's client lets an operator be
  // handed its password-reset link, on a box with no mail relay and `copyLinkWithOwnerApproval`
  readonly approvePasswordReset: ApprovePasswordReset

  // the operator's namespace, `/api/site` (G2-14 / P3-13), behind `requireOperator`: what it reads of
  // the box, content-free (`SiteOverview`) ...
  readonly listSiteClients: ListSiteClients
  readonly listSiteClientEvents: ListSiteClientEvents
  readonly getSiteClientStats: GetSiteClientStats
  readonly listSiteAccounts: ListSiteAccounts
  readonly getActivationFunnel: GetActivationFunnel
  /** The instance statistics (spec 44). */
  readonly getSiteStats: GetSiteStats
  readonly getDiagnostic: GetDiagnostic
  /** The server monitor: the box's room, pulse, load and services (spec 44). */
  readonly getServerStatus: GetServerStatus
  /** Counts an event of the box for the statistics (spec 44): the refusals the HTTP layer answers with. */
  readonly recordEngagement: RecordEngagement
  readonly listSiteAudit: ListSiteAudit
  // ... and what it does to a client and its owner, each audited and each reading the caller's site
  // role again for itself where the operator guard (R1, R2) is concerned
  readonly provisionClientOwner: ProvisionClientOwner
  // ... and the operator side of the self-service signup (spec 31, ADR 0018)
  readonly listSignupsForOperator: ListSignupsForOperator
  readonly getSignupOrigins: GetSignupOrigins
  readonly getSiteSignupPages: GetSiteSignupPages
  readonly approveSignup: ApproveSignup
  readonly refuseSignup: RefuseSignup
  // ... and the operator's announcements to the hosts (spec 32, lot 2, A8)
  readonly sendHostAnnouncement: SendHostAnnouncement
  readonly listHostAnnouncements: ListHostAnnouncements
  /** The hosts' feedback (spec 43): the account's own side. */
  readonly getMyFeedback: GetMyFeedback
  readonly submitFeedback: SubmitFeedback
  readonly decideFeedbackAsk: DecideFeedbackAsk
  readonly withdrawFeedbackPublication: WithdrawFeedbackPublication
  readonly deleteMyFeedback: DeleteMyFeedback
  /** The hosts' feedback (spec 43): the operator's side. */
  readonly listSiteFeedback: ListSiteFeedback
  readonly setSiteFeedbackStatus: SetSiteFeedbackStatus
  readonly deleteSiteFeedback: DeleteSiteFeedback
  readonly renameClient: RenameClient
  readonly setClientCeilings: SetClientCeilings
  readonly suspendClient: SuspendClient
  readonly resumeClient: ResumeClient
  // the operator's "remove without viewing" levers, by id (launch review S5)
  readonly setPhotoTakedown: SetPhotoTakedown
  readonly setGuestbookTakedown: SetGuestbookTakedown
  readonly getSiteGuestbookState: GetSiteGuestbookState
  readonly lookupSiteEvents: LookupSiteEvents
  readonly getSiteEventState: GetSiteEventState
  readonly getSitePhotoState: GetSitePhotoState
  readonly setEventTakedown: SetEventTakedown
  readonly setEventPurgeHold: SetEventPurgeHold
  readonly offboardClient: OffboardClient
  readonly eraseClient: EraseClient
  readonly disableAccount: DisableAccount
  readonly enableAccount: EnableAccount
  readonly deleteAccount: DeleteAccount
  readonly inviteToClientAsOperator: InviteToClientAsOperator
  readonly issuePasswordResetForAccount: IssuePasswordResetForAccount

  // events
  readonly createEvent: CreateEvent
  readonly duplicateEvent: DuplicateEvent
  readonly getEventBySlug: GetEventBySlug
  readonly getEventView: GetEventView
  readonly listEventsForHost: ListEventsForHost
  readonly resolveJoinCode: ResolveJoinCode
  readonly updateEventSettings: UpdateEventSettings
  readonly rotateJoinCode: RotateJoinCode
  readonly changeEventStatus: ChangeEventStatus
  readonly scheduleEvent: ScheduleEvent
  readonly setEventDate: SetEventDate
  readonly getEventDateNotice: GetEventDateNotice
  readonly purgeEvent: PurgeEvent
  readonly renameEvent: RenameEvent
  // the host's own venue photograph (ADR 0010)
  readonly setVenuePhoto: SetVenuePhoto
  readonly removeVenuePhoto: RemoveVenuePhoto
  readonly getVenuePhotoMedia: GetVenuePhotoMedia
  // the host's logo (spec 03)
  readonly setEventLogo: SetEventLogo
  readonly removeEventLogo: RemoveEventLogo
  readonly getEventLogoMedia: GetEventLogoMedia
  readonly listModerators: ListModerators
  readonly removeMember: RemoveMember
  readonly changeMemberRole: ChangeMemberRole
  readonly listModeratorInvitations: ListModeratorInvitations
  readonly revokeModeratorInvitation: RevokeModeratorInvitation

  // guests
  readonly joinEvent: JoinEvent
  readonly renameGuest: RenameGuest
  readonly eraseGuestContribution: EraseGuestContribution
  readonly revokeGuest: RevokeGuest
  readonly listGuests: ListGuests
  readonly getEventStats: GetEventStats
  readonly getPrivacyNotice: GetPrivacyNotice
  readonly acknowledgePrivacyNotice: AcknowledgePrivacyNotice

  // photos
  readonly uploadPhotos: UploadPhotos
  readonly listEventPhotos: ListEventPhotos
  readonly listGuestPhotos: ListGuestPhotos
  readonly deletePhoto: DeletePhoto
  readonly setPhotoCaption: SetPhotoCaption
  readonly getPhotoMedia: GetPhotoMedia
  /** What a guest may keep of a photograph in the feed (spec 24): the display rendition, behind the host's switch. */
  readonly saveGuestPhoto: SaveGuestPhoto
  /** Who is asking for the bytes: the media route's one answer to "who is this" (HTTP-H-02). */
  readonly identifyMediaViewer: IdentifyMediaViewer
  readonly exportAlbum: ExportAlbum

  // the host's favourites and best-of (spec 08)
  readonly setPhotoHighlight: SetPhotoHighlight
  readonly preselectHighlights: PreselectHighlights
  // the photo book (spec 04)
  readonly requestAlbumBook: RequestAlbumBook
  readonly getAlbumBook: GetAlbumBook
  readonly previewAlbumBook: PreviewAlbumBook
  // the host's draft of the book (spec 47)
  readonly getBookDraft: GetBookDraft
  readonly createBookDraft: CreateBookDraft
  readonly editBookDraft: EditBookDraft
  readonly recomposeBookDraft: RecomposeBookDraft
  readonly deleteBookDraft: DeleteBookDraft
  readonly previewBookDraft: PreviewBookDraft
  readonly downloadAlbumBook: DownloadAlbumBook
  readonly deleteAlbumBook: DeleteAlbumBook
  // the verified archive (spec 22)
  readonly requestAlbumExport: RequestAlbumExport
  readonly getAlbumExport: GetAlbumExport
  readonly downloadAlbumExport: DownloadAlbumExport

  readonly getHighlights: GetHighlights
  readonly exportHighlights: ExportHighlights
  readonly requestReel: RequestReel
  readonly getReelMedia: GetReelMedia

  // clips
  readonly uploadClip: UploadClip
  readonly getClipJob: GetClipJob

  // moderation
  readonly getModerationQueue: GetModerationQueue
  readonly moderatePhoto: ModeratePhoto
  readonly moderatePhotosBulk: ModeratePhotosBulk

  // the wall
  readonly getWallPlaylist: GetWallPlaylist

  // guestbook (spec 01)
  readonly createGuestbookEntry: CreateGuestbookEntry
  readonly listMyGuestbookEntries: ListMyGuestbookEntries
  readonly deleteGuestbookEntry: DeleteGuestbookEntry
  readonly listGuestbookQueue: ListGuestbookQueue
  readonly moderateGuestbookEntry: ModerateGuestbookEntry
  // voice messages of the guestbook (spec 25)
  readonly stageGuestbookVoice: StageGuestbookVoice
  readonly getGuestbookVoiceMedia: GetGuestbookVoiceMedia
  readonly openGuestbookVoice: OpenGuestbookVoice
  readonly keepPendingGuestbookVoices: KeepPendingGuestbookVoices
  // missions
  readonly listMissions: ListMissions
  readonly createMission: CreateMission
  readonly updateMission: UpdateMission
  readonly deleteMission: DeleteMission
  // timed photo challenges (spec 10)
  /** "Révéler maintenant" (spec 23). */
  readonly revealEvent: RevealEvent
  readonly startChallenge: StartChallenge
  readonly stopChallenge: StopChallenge
  readonly getChallenge: GetChallenge
  // the guest invitation: the host's side (spec 29)
  readonly viewGuestInvite: ViewGuestInvite
  readonly getGuestInviteLogoMedia: GetGuestInviteLogoMedia
  readonly getGuestInvite: GetGuestInvite
  readonly saveGuestInvite: SaveGuestInvite
  readonly getEventMenu: GetEventMenu
  readonly saveEventMenu: SaveEventMenu
  readonly enableGuestInvite: EnableGuestInvite
  readonly disableGuestInvite: DisableGuestInvite
  readonly cancelGuestInvite: CancelGuestInvite
  readonly restoreGuestInvite: RestoreGuestInvite
  readonly previewGuestInviteCancellation: PreviewGuestInviteCancellation
  readonly rotateGuestInviteToken: RotateGuestInviteToken
  readonly submitRsvp: SubmitRsvp
  readonly getOwnRsvp: GetOwnRsvp
  readonly viewOwnMail: ViewOwnMail
  readonly stopGuestMails: StopGuestMails
  readonly requestRecoverLink: GuestRecover['request']
  readonly confirmRecover: GuestRecover['confirm']
  readonly updateOwnRsvp: UpdateOwnRsvp
  readonly deleteOwnRsvp: DeleteOwnRsvp
  readonly getRsvpForm: GetRsvpForm
  readonly saveRsvpForm: SaveRsvpForm
  readonly closeRsvps: CloseRsvps
  readonly reopenRsvps: CloseRsvps
  readonly listRsvps: ListRsvps
  readonly hostAddRsvp: HostAddRsvp
  readonly hostUpdateRsvp: HostUpdateRsvp
  readonly hostDeleteRsvp: HostDeleteRsvp
  readonly exportRsvps: ExportRsvps
  readonly postAbsentNote: PostAbsentNote
  readonly getPushKey: GetPushKey
  readonly subscribePush: SubscribePush
  readonly unsubscribePush: UnsubscribePush
  readonly unsubscribePushEverywhere: UnsubscribePushEverywhere
  readonly getMailPreferences: GetMailPreferences
  readonly setRsvpDigest: SetRsvpDigest
  readonly setMailPreferences: SetMailPreferences
  readonly markRsvpsSeen: MarkRsvpsSeen
  readonly countUnseenRsvps: CountUnseenRsvps
  readonly listHouseholds: ListHouseholds
  readonly saveHousehold: SaveHousehold
  readonly importHouseholds: ImportHouseholds
  readonly deleteHousehold: DeleteHousehold
  readonly rotateHouseholdToken: RotateHouseholdToken
  readonly markHouseholdReminded: MarkHouseholdReminded
  readonly attachRsvpToHousehold: AttachRsvpToHousehold
  readonly viewHousehold: ViewHousehold
  readonly viewInviteAddress: ViewInviteAddress
  // the preparation checklist (spec 38)
  readonly getPreparation: GetPreparation
  readonly acknowledgePreparation: AcknowledgePreparation
  readonly retractPreparation: RetractPreparation
  readonly setPreparationDismissed: SetPreparationDismissed
  readonly startTestSession: StartTestSession
  readonly endTestSession: EndTestSession
  readonly markWallSeen: MarkWallSeen
  // scheduled wall announcements (spec 21)
  readonly listAnnouncements: ListAnnouncements
  readonly createAnnouncement: CreateAnnouncement
  readonly updateAnnouncement: UpdateAnnouncement
  readonly launchAnnouncement: LaunchAnnouncement
  readonly endAnnouncement: EndAnnouncement
  // the wall remote control (spec 40)
  readonly getWallRemote: GetWallRemote
  readonly pauseWall: WallRemoteCommand
  readonly resumeWall: WallRemoteCommand
  readonly featurePhoto: FeaturePhoto
  readonly unfeaturePhoto: WallRemoteCommand
  readonly hideQr: WallRemoteCommand
  readonly showQr: WallRemoteCommand
  readonly launchHostMoment: WallRemoteCommand
  readonly endHostMoment: WallRemoteCommand
  readonly deleteAnnouncement: DeleteAnnouncement
  readonly getGuestChecklist: GetGuestChecklist
  // messaging channels (spec 27): the host's panel
  readonly listChannelBindings: ListBindings
  readonly unbindConversation: UnbindConversation

  // the shared gallery (roadmap §4.1): the host's three, then the link holder's five
  readonly createShareLink: CreateShareLink
  readonly getShareLink: GetShareLink
  readonly getGuestAlbumMails: GetGuestAlbumMails
  readonly revokeShareLink: RevokeShareLink
  readonly openGallery: OpenGallery
  readonly unlockGallery: UnlockGallery
  readonly listGalleryPhotos: ListGalleryPhotos
  readonly getGalleryMedia: GetGalleryMedia
  readonly checkGalleryArchive: CheckGalleryArchive
  readonly downloadGalleryArchive: DownloadGalleryArchive

  // reactions
  readonly reactToPhoto: ReactToPhoto
  readonly withdrawReaction: WithdrawReaction
  readonly getPhotoReactions: GetPhotoReactions
  readonly getTopPhotos: GetTopPhotos

  // self-service signup (spec 31): the visitor's three. The operator's arrive with the console.
  readonly requestSignup: RequestSignup
  readonly previewSignupConfirmation: PreviewSignupConfirmation
  readonly confirmSignup: ConfirmSignup
}

/** What every route module receives. */
export interface RouteDeps {
  readonly deps: HttpDeps
  readonly usecases: HttpUseCases
  readonly presenter: PresenterContext
}
