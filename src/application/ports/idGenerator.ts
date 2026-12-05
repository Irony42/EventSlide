import type {
  AccountTokenId,
  ClientId,
  ClipJobId,
  EventId,
  GuestId,
  GuestbookEntryId,
  GuestHouseholdId,
  GuestRsvpId,
  MissionId,
  AnnouncementId,
  ChannelBindingId,
  ChannelMediaJobId,
  ChallengeId,
  PhotoId,
  ReactionId,
  ShareLinkId,
  UserId,
} from '../../domain/shared/ids'

/**
 * The only source of randomness in the application.
 *
 * Ids appear in URLs, so they are opaque and unguessable rather than sequential —
 * 1.0's `INTEGER PRIMARY KEY AUTOINCREMENT` meant `/admin/getpic/3` invited you to try
 * `/admin/getpic/4`.
 *
 * `bytes` exists because a join code is derived from raw entropy by a pure domain
 * function (`JoinCode.fromBytes`). Keeping the randomness behind this port is what lets
 * a test assert an exact join code instead of matching a pattern.
 */
export interface IdGenerator {
  eventId(): EventId
  photoId(): PhotoId
  guestId(): GuestId
  userId(): UserId
  reactionId(): ReactionId
  /**
   * A queued transcode. Opaque for the same reason every other id is: a guest polls it
   * from their phone, so it appears in a URL and must not enumerate the evening's clips.
   */
  clipJobId(): ClipJobId

  /**
   * One of the host's prompts (roadmap §2.1). Opaque like the rest: a guest's phone
   * sends it back on a tagged upload, so it appears in a request body and must not
   * enumerate the evening's missions.
   */
  missionId(): MissionId

  guestbookEntryId(): GuestbookEntryId

  /** One timed photo challenge (spec 10). */
  challengeId(): ChallengeId

  /** One scheduled wall announcement (spec 21). */
  announcementId(): AnnouncementId
  /** One link between a messaging conversation and an event (spec 27). */
  channelBindingId(): ChannelBindingId
  /** One queued media of a messaging channel (spec 27). */
  channelMediaJobId(): ChannelMediaJobId
  /** One guest's reply to the invitation (spec 30). The token a guest keeps is another thing. */
  guestRsvpId(): GuestRsvpId
  /** One household of the guest list (spec 30, lot 3). The link's token comes from `bytes`. */
  guestHouseholdId(): GuestHouseholdId

  /**
   * A shared gallery link (roadmap §4.1). The row's name, which signed media URLs carry;
   * the secret a guest holds is the link's token, which comes from `GallerySigner`.
   */
  shareLinkId(): ShareLinkId

  /**
   * A client of the box (roadmap §10.2). Opaque like the rest: the operator console of
   * §10.4 is the first surface that puts one in a URL.
   */
  clientId(): ClientId

  /** The row of an account token. The secret in the link comes from `SecretTokens`, not here. */
  accountTokenId(): AccountTokenId

  /** One signup request (spec 31). A plain string: the request is not a branded entity of its own. */
  /** One host feedback (spec 43). Opaque: the operator's page and the site's testimonials name it. */
  hostFeedbackId(): string
  signupRequestId(): string

  /** One announcement to the hosts (spec 32, A8). A plain string, like a signup request's. */
  hostAnnouncementId(): string

  /** Cryptographically strong bytes. Used for join codes and guest device tokens. */
  bytes(count: number): Uint8Array
}
