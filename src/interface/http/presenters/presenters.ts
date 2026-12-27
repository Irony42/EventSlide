import { DEFAULT_NOTICE_TIME_ZONE } from '../../../domain/notices/quietHours'
import type { EventDateNotice } from '../../../application/usecases/events/getEventDateNotice'
import type { BookDraftState } from '../../../application/usecases/book/bookDraftAccess'
import { allowedDecisionsFrom } from '../../../domain/moderation/moderationDecision'
import type { Challenge } from '../../../domain/challenges/challenge'
import type { Event } from '../../../domain/events/event'
import type { EventRole } from '../../../domain/events/eventRole'
import type { EventSettings } from '../../../domain/events/eventSettings'
import type { EventThemeProps, ThemeCustom } from '../../../domain/events/eventTheme'
import { awaitsReveal, isRevealed } from '../../../domain/events/eventRevealSettings'
import { acceptsGuests } from '../../../domain/events/eventStatus'
import type { Guest } from '../../../domain/guests/guest'
import type { GuestbookEntry } from '../../../domain/guestbook/guestbookEntry'
import type { GuestbookVoice } from '../../../domain/guestbook/guestbookVoice'
import { GUESTBOOK_TEXT_MAX_LENGTH } from '../../../domain/guestbook/guestbookText'
import type { JoinTarget } from '../../../application/usecases/events/resolveJoinCode'
import type { SignupConfirmed } from '../../../application/usecases/signups/confirmSignup'
import type { SignupConfirmationPreview } from '../../../application/usecases/signups/previewSignupConfirmation'
import type { SignupRequested } from '../../../application/usecases/signups/requestSignup'
import type { Photo } from '../../../domain/photos/photo'
import type { PreparationOverview } from '../../../application/usecases/preparation/getPreparation'
import type { StartedTestSession } from '../../../application/usecases/preparation/startTestSession'
import type { EventCounts } from '../../../application/ports/eventRepository'
import type { HostEventSummary } from '../../../application/usecases/events/listEventsForHost'
import type { MediaVariant, ServedVariant } from '../../../domain/photos/mediaVariant'
import type { MediaKind } from '../../../domain/photos/mediaKind'
import type { AuditPage } from '../../../application/ports/auditLog'
import type { ClientLimits } from '../../../application/usecases/clients/getClientLimits'
import type { PendingInvitation } from '../../../application/usecases/clients/listPendingInvitations'
import type { EventLimits } from '../../../application/usecases/events/getEventLimits'
import type { EventPurgeView } from '../../../application/usecases/events/getEventView'
import type { NoticeForGuest, PrivacyNotice } from '../../../domain/privacy/privacyNotice'
import type {
  AlbumBookDto,
  PreparationDto,
  PreparationGroupDto,
  PreparationItemDto,
  TestSessionDto,
  BookDraftDto,
  BookPreviewClosingDto,
  BookPreviewCoverPhotoDto,
  BookPreviewDayDto,
  BookPreviewDayPhotoDto,
  BookPreviewDto,
  BookPreviewGuestbookPlainDto,
  BookPreviewGazetteDto,
  BookPreviewRisoDto,
  BookPreviewCurveDto,
  BookPreviewFolioDto,
  BookPreviewHourFootDto,
  BookPreviewLeadBoxDto,
  BookPreviewLeadDto,
  BookPreviewBackCoverDto,
  BookPreviewCoverBoxDto,
  BookPreviewFrontCoverDto,
  BookPreviewPageDto,
  BookPreviewPhotoDto,
  AlbumExportDto,
  CreatedGuestbookEntryDto,
  CreatedGuestbookVoiceDto,
  GuestbookQueueVoiceDto,
  GuestbookVoiceDto,
  GuestbookQueueItemDto,
  GuestbookEntryDto,
  CeilingMeterDto,
  CeilingsDto,
  ClientAuditEntryDto,
  ClientAuditPageDto,
  ClientLimitsDto,
  ClientUsageDto,
  ClipJobDto,
  CurrentUserDto,
  FavouritePhotoDto,
  ReelDto,
  EventDateNoticeDto,
  EventDto,
  EventPurgeDto,
  PurgeVoicesDto,
  EventSettingsDto,
  EventSummaryDto,
  EventBrandDto,
  EventThemeDto,
  ThemeCustomDto,
  GalleryDto,
  RevealDto,
  WallRevealDto,
  GalleryPageDto,
  AnnouncementDto,
  AnnouncementListResponseDto,
  ChannelBindingDto,
  ChannelsResponseDto,
  AnnouncementResponseDto,
  GuestInviteDto,
  GuestInvitePageDto,
  PracticalInfoDto,
  MenuCourseDto,
  EventMenuDto,
  EventMenuResponseDto,
  GuestInviteCancellationDto,
  GuestInviteResponseDto,
  ChallengeDto,
  GuestChallengeDto,
  HostChallengeDto,
  HostChallengeResponseDto,
  WallAnnouncementDto,
  WallAnnouncementsDto,
  WallRemoteDto,
  WallRemoteResponseDto,
  WallChallengeDto,
  GalleryPhotoDto,
  GuestDto,
  GuestMissionDto,
  GuestPhotoDto,
  InvitationAcceptedDto,
  InvitationIssuedDto,
  InvitationPreviewDto,
  SignupAnswerDto,
  SignupConfirmedDto,
  SignupPreviewDto,
  JoinTargetDto,
  MissionDto,
  ModerationPhotoDto,
  ModerationQueueItemDto,
  ModeratorDto,
  ModeratorInvitationDto,
  MyLimitsDto,
  PendingInvitationDto,
  PendingInvitationsDto,
  PrivacyNoticeDto,
  PrivacyNoticeStateDto,
  PublicEventDto,
  ReactionsResponseDto,
  RecoveryCodesDto,
  RenamedGuestDto,
  SecondFactorRequiredDto,
  SecondFactorStatusDto,
  SessionResponseDto,
  SessionUserDto,
  ShareLinkCreatedDto,
  ShareLinkDto,
  EngagementDto,
  EventStatsResponseDto,
  StatsContributorDto,
  StatsQuarterDto,
  TopPhotoDto,
  TotpEnrolmentDto,
  UploadOutcomeDto,
  UploadResponseDto,
  WallItemDto,
  WallGuestbookDto,
  WallGuestbookMessageDto,
  WallMissionDto,
  WallResponseDto,
} from './dto'

import type { ModerationQueueRow } from '../../../application/usecases/moderation/getModerationQueue'
import type { ClipJobStatus } from '../../../domain/clips/clipJobStatus'
import type { ReactionCounts } from '../../../domain/reactions/reactionTally'
import type { AuthenticatedUser } from '../../../application/usecases/auth/authenticateUser'
import type { UserPrincipal } from '../types'
import type { TotpEnrolment } from '../../../application/usecases/auth/enrollTotp'
import type {
  UploadOutcome,
  UploadPhotosResult,
} from '../../../application/usecases/photos/uploadPhotos'
import type { PhotoReactionsView } from '../../../application/usecases/reactions/getPhotoReactions'
import type {
  WallGuestbook,
  WallMissionStanding,
  WallPlaylistView,
} from '../../../application/usecases/slideshow/getWallPlaylist'
import type { PhotoId } from '../../../domain/shared/ids'
import type { ReelView } from '../../../application/usecases/highlights/reelView'
import type { MembershipWithUser } from '../../../application/ports/userRepository'
import type { AcceptedInvitation } from '../../../application/usecases/auth/acceptInvitation'
import type { IssuedInvitation } from '../../../application/usecases/auth/issueInvitation'
import type { PendingModeratorInvitation } from '../../../application/usecases/events/moderatorInvitations'
import type { InvitationPreview } from '../../../application/usecases/auth/previewInvitation'
import type { Announcement } from '../../../domain/announcements/announcement'
import type { WallRemoteView } from '../../../domain/slideshow/wallRemote'
import type { WallRemoteReading } from '../../../application/usecases/wallRemote/wallRemoteAccess'
import type { HostAnnouncement } from '../../../application/usecases/announcements/announcementAccess'
import { toGuestRsvpPageDto } from './rsvpPresenters'
import type { GuestInviteView } from '../../../application/usecases/guestInvites/viewGuestInvite'
import type { EventMenu, MenuCourse } from '../../../domain/events/eventMenu'
import type { PracticalInfoItem } from '../../../domain/guestInvites/practicalInfo'
import type { HostGuestInvite } from '../../../application/usecases/guestInvites/getGuestInvite'
import type { GuestInviteCancellationPreview } from '../../../application/usecases/guestInvites/cancelGuestInvite'
import type { HostAnnouncementList } from '../../../application/usecases/announcements/listAnnouncements'
import type { ChannelsView } from '../../../application/usecases/channels/listBindings'
import type { WallAnnouncements } from '../../../application/usecases/slideshow/getWallPlaylist'
import type { ChallengeReading } from '../../../application/usecases/challenges/readChallenge'
import type { HostChallengeView } from '../../../application/usecases/challenges/getChallenge'
import type { ChecklistItem } from '../../../application/usecases/missions/getGuestChecklist'
import type { MissionSummary } from '../../../application/usecases/missions/listMissions'
import type { CreatedShareLink } from '../../../application/usecases/gallery/createShareLink'
import type { ArchiveGrant, MediaGrant } from '../../../application/usecases/gallery/galleryAccess'
import type { ShareLinkView } from '../../../application/usecases/gallery/getShareLink'
import type {
  GalleryItem,
  GalleryPage,
} from '../../../application/usecases/gallery/listGalleryPhotos'
import type { GalleryView } from '../../../application/usecases/gallery/openGallery'
import type { EventStats } from '../../../application/usecases/stats/getEventStats'
import { insidePagesOf } from '../../../domain/book/albumBook'
import type { AlbumBookState } from '../../../application/usecases/book/getAlbumBook'
import type {
  BookPreview,
  BookPreviewCoverPhoto,
  BookPreviewPhoto,
} from '../../../application/usecases/book/previewAlbumBook'
import { canDeleteWithoutConfirmation, type AlbumExport } from '../../../domain/exports/albumExport'
import { canOperateSite, type SiteRole } from '../../../domain/users/siteRole'
import { galleryUrl } from '../../../domain/gallery/galleryUrl'

/**
 * Entity to wire format.
 *
 * Every function here is pure and takes exactly what it needs, so a presenter can be
 * tested without a request. The URL builders take the slug rather than reading a
 * global, which is what keeps the QR code, the printed card and the media links from
 * drifting apart.
 */

export interface PresenterContext {
  /** From PUBLIC_URL. The address a guest's phone can actually reach. */
  readonly publicUrl: string
  readonly uploadLimits: {
    readonly maxBytes: number
    readonly maxFiles: number
  }
  /**
   * The clip route's own limits, which are deliberately not the photo route's.
   *
   * Passed in rather than imported from the config module for the reason everything else
   * here is: a presenter is pure and takes what it needs, so it can be tested without a
   * request and without an environment.
   */
  readonly clipLimits: {
    readonly maxBytes: number
    readonly maxSeconds: number
    /**
     * Whether this deployment has a video encoder at all, decided once at boot.
     *
     * A **capability**, not a setting, and the guest needs it folded together with the
     * host's switch. `uploadClip` refuses with `clip.transcoderUnavailable` — and it
     * refuses *after* multer has written the upload to disk, because the file has to
     * arrive before a handler runs at all. So on a box with no ffmpeg and a host who
     * ticked the box, every guest pays a full eighty-megabyte upload to be told `500`,
     * and pays it again every time they try, because nothing about the answer changes
     * until somebody redeploys.
     */
    readonly supported: boolean
  }
}

/**
 * The montage as the host's panel reads it (spec 08). Optional fields are left out rather than
 * sent as `null`, and nothing here can carry an id: the view has none.
 */
/** A favourite as the best-of page draws it: its thumbnail and its words, no author, no file. */
export const toFavouritePhotoDto = (photo: Photo, slug: string): FavouritePhotoDto => ({
  id: photo.id,
  thumbUrl: mediaUrl(slug, photo.id, THUMB_VARIANT[photo.kind]),
  caption: photo.caption?.value ?? null,
})

export const toReelDto = (view: ReelView): ReelDto => ({
  status: view.status,
  photoCount: view.photoCount,
  ...(view.durationMs === null ? {} : { durationMs: view.durationMs }),
  ...(view.byteSize === null ? {} : { byteSize: view.byteSize }),
  ...(view.failureCode === null ? {} : { failureCode: view.failureCode }),
  updatedAt: view.updatedAt.toISOString(),
})

const iso = (date: Date): string => date.toISOString()
const isoOrNull = (date: Date | null): string | null => (date === null ? null : date.toISOString())

/** The photo book as the host's screen reads it (spec 04, spec 26); `none` when none was ever asked for. */
export const toAlbumBookDto = (state: AlbumBookState): AlbumBookDto => {
  const { book, counts, offer, printFiles, requestsLeftToday } = state
  const draft =
    state.draft === null
      ? null
      : { revision: state.draft.revision, updatedAt: iso(state.draft.updatedAt) }
  if (book === null) return { status: 'none', albumCounts: counts, offer, requestsLeftToday, draft }
  return {
    status: book.status,
    options: book.options,
    requestedAt: iso(book.requestedAt),
    doneAt: isoOrNull(book.doneAt),
    photoCount: book.photoCount,
    skippedCount: book.skippedCount,
    pageCount: insidePagesOf(book),
    byteSize: book.byteSize,
    selectedCount: book.selectedCount,
    version: book.version,
    fromDraftRevision: book.fromDraftRevision,
    publishedSince: state.publishedSince,
    messagesSince: state.messagesSince,
    ...(book.status === 'done' && book.byteSize !== null
      ? {
          files: {
            screen: { byteSize: book.byteSize },
            ...(printFiles === null
              ? {}
              : {
                  printInterior: { byteSize: printFiles.interior },
                  printCover: { byteSize: printFiles.cover },
                }),
          },
        }
      : {}),
    printSkipped: book.printSkipped,
    expiresAt: isoOrNull(book.expiresAt),
    failureCode: book.failureCode,
    staleReason: book.staleReason,
    albumCounts: counts,
    offer,
    requestsLeftToday,
    draft,
  }
}

const toBookPreviewPhotoDto = (
  slug: string,
  { guestCaption, ...photo }: BookPreviewPhoto,
  draft: boolean,
): BookPreviewPhotoDto => ({
  ...photo,
  ...(draft ? { guestCaption } : {}),
  thumbUrl: mediaUrl(slug, photo.id, THUMB_VARIANT.photo),
  displayUrl: mediaUrl(slug, photo.id, DISPLAY_VARIANT.photo),
})

const toDayPhotoDto = (
  slug: string,
  photo: NonNullable<BookPreview['pages'][number]['day']>['tiles'][number]['photo'],
  variant: typeof THUMB_VARIANT.photo | typeof DISPLAY_VARIANT.photo,
): BookPreviewDayPhotoDto => ({
  id: photo.id,
  url: mediaUrl(slug, photo.id, variant),
  width: photo.width,
  height: photo.height,
  focal: photo.focal,
  autoFocal: photo.autoFocal,
})

/** Spec 53, P10: the day's page, field by field; a photograph becomes the address of its file. */
const toBookPreviewDayDto = (
  slug: string,
  day: BookPreview['pages'][number]['day'],
): BookPreviewDayDto | null =>
  day === null
    ? null
    : {
        texts: day.texts.map((text) => ({ ...text })),
        rules: day.rules.map((rule) => ({ ...rule })),
        tiles: day.tiles.map((tile) => ({
          box: tile.box,
          photo: toDayPhotoDto(slug, tile.photo, THUMB_VARIANT.photo),
        })),
        photo: day.photo === null ? null : toDayPhotoDto(slug, day.photo, DISPLAY_VARIANT.photo),
      }

const toLeadBoxDto = (box: BookPreviewLeadBoxDto | null): BookPreviewLeadBoxDto | null =>
  box === null ? null : { x: box.x, y: box.y, w: box.w, h: box.h }

/** La Gazette's section opening (spec 53, P14), field by field: the domain's shape never reaches the wire as it is. */
const toBookPreviewLeadDto = (
  lead: BookPreview['pages'][number]['lead'],
): BookPreviewLeadDto | null =>
  lead === null
    ? null
    : {
        headline: lead.headline,
        dek: lead.dek,
        frame: lead.frame,
        photo: toLeadBoxDto(lead.photo),
        area: lead.area,
        byline: toLeadBoxDto(lead.byline),
        caption: toLeadBoxDto(lead.caption),
        captionSize: lead.captionSize,
        columns: lead.columns,
        words: lead.words,
      }
const toCoverPhotoDto = (
  slug: string,
  { focal, autoFocal, ...photo }: BookPreviewCoverPhoto,
  draft: boolean,
): BookPreviewCoverPhotoDto => ({ ...toBookPreviewPhotoDto(slug, photo, draft), focal, autoFocal })

/**
 * `fits`, `textOrigins` and the page ids belong to a draft (spec 47): the automatic preview does not send them, the draft
 * preview (`draft: true`) does.
 */
export const toBookPreviewDto = (
  slug: string,
  { fits, textOrigins, ...preview }: BookPreview,
  { draft = false }: { readonly draft?: boolean } = {},
): BookPreviewDto => ({
  ...preview,
  gazette: preview.gazette satisfies BookPreviewGazetteDto | null,
  riso: preview.riso satisfies BookPreviewRisoDto | null,
  curve: preview.curve satisfies BookPreviewCurveDto | null,
  endpapers:
    preview.endpapers === null
      ? null
      : {
          kind: preview.endpapers.kind,
          variant: preview.endpapers.variant,
          flat: preview.endpapers.flat,
          ink: preview.endpapers.ink,
          tileUrls: preview.endpapers.tiles.map((id) => mediaUrl(slug, id, THUMB_VARIANT.photo)),
          tileCrops: preview.endpapers.tileCrops,
        },
  cover: {
    ...preview.cover,
    photo: toBookPreviewPhotoDto(slug, preview.cover.photo, draft),
    front: preview.cover.front satisfies BookPreviewFrontCoverDto | null,
    roll: preview.cover.roll.map((photo) => toCoverPhotoDto(slug, photo, draft)),
    back:
      preview.cover.back === null
        ? null
        : ({
            photo: toCoverPhotoDto(slug, preview.cover.back.photo, draft),
            layout: {
              ...preview.cover.back.layout,
              photo: preview.cover.back.layout.photo satisfies BookPreviewCoverBoxDto,
            },
          } satisfies BookPreviewBackCoverDto),
  },
  closing:
    preview.closing === null
      ? null
      : ({
          ...preview.closing,
          photo: toBookPreviewPhotoDto(slug, preview.closing.photo, draft),
        } satisfies BookPreviewClosingDto),
  pages: preview.pages.map(({ id, messagePhoto, ...page }): BookPreviewPageDto => ({
    ...(draft ? { id } : {}),
    ...page,
    ...(messagePhoto === undefined
      ? {}
      : { messagePhoto: toBookPreviewPhotoDto(slug, messagePhoto, draft) }),
    hourFoot: page.hourFoot satisfies BookPreviewHourFootDto | null,
    lead: toBookPreviewLeadDto(page.lead),
    ...(page.hero === undefined ? {} : { hero: page.hero }),
    ...(page.opening === undefined ? {} : { opening: page.opening }),
    day: toBookPreviewDayDto(slug, page.day),
    folio: page.folio satisfies BookPreviewFolioDto | null,
    ...(page.guestbookPlain === undefined
      ? {}
      : { guestbookPlain: page.guestbookPlain satisfies BookPreviewGuestbookPlainDto }),
    photos: page.photos.map((photo) => toBookPreviewPhotoDto(slug, photo, draft)),
  })),
  ...(draft ? { fits, textOrigins } : {}),
})

export const toAlbumExportDto = (archive: AlbumExport): AlbumExportDto => ({
  status: archive.status,
  requestedAt: iso(archive.requestedAt),
  sealedAt: isoOrNull(archive.sealedAt),
  expiresAt: isoOrNull(archive.expiresAt),
  entries: archive.entries,
  skipped: archive.skipped,
  bytes: archive.bytes,
  sha256: archive.sha256,
  servedAt: isoOrNull(archive.servedAt),
  staleReason: archive.staleReason,
  failure: archive.failure,
  canDeleteWithoutConfirmation: canDeleteWithoutConfirmation(archive),
})

export const mediaUrl = (slug: string, photoId: string, variant: MediaVariant): string =>
  `/api/events/${encodeURIComponent(slug)}/photos/${encodeURIComponent(photoId)}/${variant}`

/**
 * Which rendition each role resolves to, per kind.
 *
 * **A lookup, not an `if`.** Everything mechanical about a clip is indexed by its kind
 * rather than branched on: domain and application are gated at 100% branches and this
 * layer at 90%, so a conditional at every call site costs a photo test and a clip test
 * for the rest of the project — and the table is what makes "a clip's thumbnail is its
 * poster" a fact written in one place instead of a rule repeated in four presenters.
 *
 * The consequence is the useful one: a client that has never heard of video still gets a
 * working `thumbUrl` and `displayUrl` for a clip, and renders a still frame rather than
 * a broken image.
 */
const DISPLAY_VARIANT: Readonly<Record<MediaKind, ServedVariant>> = {
  photo: 'display',
  clip: 'poster',
}

const THUMB_VARIANT: Readonly<Record<MediaKind, ServedVariant>> = {
  photo: 'thumb',
  clip: 'poster',
}

/** `null` where there is nothing to play, so no client tests for a missing key. */
const PLAYABLE_VARIANT: Readonly<Record<MediaKind, ServedVariant | null>> = {
  photo: null,
  clip: 'video',
}

/** The three fields a clip adds to every row that can be one. */
export const toMediaFacetDto = (
  photo: Photo,
  slug: string,
): { kind: MediaKind; videoUrl: string | null; durationMs: number | null } => {
  const playable = PLAYABLE_VARIANT[photo.kind]
  const facet = photo.facet

  return {
    kind: photo.kind,
    videoUrl: playable === null ? null : mediaUrl(slug, photo.id, playable),
    durationMs: facet.kind === 'clip' ? facet.duration.ms : null,
  }
}

/**
 * The link behind the QR code.
 *
 * A path, not a query parameter. 1.0 put the event name in `?partyname=` on the QR
 * page and read `?party` on the upload page, so every guest silently uploaded to the
 * default event — the product's central feature was broken by a five-character
 * mismatch that nothing could catch.
 */
export const joinUrl = (publicUrl: string, joinCode: string): string =>
  `${publicUrl}/join/${encodeURIComponent(joinCode)}`

/**
 * The printed start as the guest surfaces read it (spec 42): the key is **left out** when the host
 * gave none, so a client cannot render an empty date.
 */
const startsAtField = ({
  startsAt,
  timeZone,
}: {
  readonly startsAt: Date | null
  readonly timeZone: string | null
}): { readonly startsAt?: string; readonly timeZone?: string } =>
  startsAt === null
    ? {}
    : { startsAt: startsAt.toISOString(), timeZone: timeZone ?? DEFAULT_NOTICE_TIME_ZONE }

const toThemeCustomDto = (custom: ThemeCustom): ThemeCustomDto => ({
  ground: custom.ground,
  groundHue: custom.groundHue,
  faces: custom.faces,
})

/**
 * The event's look, copied field for field.
 *
 * Deliberately not `{ ...theme }`: a spread would put whatever the domain grows next on
 * the public wire without anybody deciding to, and two of the three responses carrying
 * this are readable by a stranger holding a join code.
 */
export const toEventThemeDto = (
  settings: EventSettings,
  /**
   * The slug the photograph is served under, or `null` for a surface that cannot read it: the
   * shared gallery is opened by a token, often after the event stopped serving a wall, and the
   * photograph's route is the wall's. That surface shows the ambiance's bundled ground.
   */
  slug: string | null,
): EventThemeDto => ({
  ...toThemeFieldsDto(settings.theme),
  groundUrl: venueGroundUrl(settings, slug),
})

/**
 * The look without any photograph: what a surface reached by a token may be told (the invitation,
 * the dashboard's cards). Copied field for field, like {@link toEventThemeDto}, which adds the
 * ground to the same fields.
 */
export const toThemeFieldsDto = (theme: EventThemeProps): Omit<EventThemeDto, 'groundUrl'> => ({
  accentHue: theme.accentHue,
  fonts: theme.fonts,
  frame: theme.frame,
  ambiance: theme.ambiance,
  // Only when present.
  ...(theme.custom === undefined ? {} : { custom: toThemeCustomDto(theme.custom) }),
})

/**
 * Where the host's own venue photograph is served, or `null` for the ambiance's bundled one.
 *
 * The digest is in the path so the URL changes when the photograph does, which is what makes
 * the route's year-long cache safe and means no client has to bust one. Built here and never
 * from anything a client sent.
 */
export const venueGroundUrl = (settings: EventSettings, slug: string | null): string | null =>
  slug === null || settings.venuePhoto === null
    ? null
    : `/api/events/${encodeURIComponent(slug)}/venue-photo/${settings.venuePhoto.value}`

/**
 * What the host says to their guests, copied field for field. Takes only the settings: nothing of a
 * guest can reach it (spec 03, section 7).
 */
export const toEventBrandDto = (settings: EventSettings, slug: string | null): EventBrandDto => ({
  welcomeMessage: settings.welcomeMessage,
  logoUrl: eventLogoUrl(settings, slug),
})

/**
 * Where the host's logo is served, or `null`. The digest is in the path, so the URL changes when
 * the logo does and the route's year-long cache is safe. Built here, never from anything a client sent;
 * `null` for a surface that cannot read it (no slug).
 */
export const eventLogoUrl = (settings: EventSettings, slug: string | null): string | null =>
  slug === null || settings.logo === null
    ? null
    : `/api/events/${encodeURIComponent(slug)}/logo/${settings.logo.value}`

export const toEventSettingsDto = (settings: EventSettings, slug: string): EventSettingsDto => ({
  moderation: settings.moderation,
  allowCaptions: settings.allowCaptions,
  allowReactions: settings.allowReactions,
  allowClips: settings.allowClips,
  allowTelegram: settings.allowTelegram,
  allowGuestbook: settings.allowGuestbook,
  allowGuestSave: settings.allowGuestSave,
  guestbookOnWall: settings.guestbookOnWall,
  guestSignupInvite: settings.guestSignupInvite,
  guestbookVoice: {
    enabled: settings.guestbookVoice.enabled,
    sealed: settings.guestbookVoice.sealed,
    opensAtMs: settings.guestbookVoice.opensAtMs,
  },
  allowGuestSelfDelete: settings.allowGuestSelfDelete,
  guestSelfDeleteGraceSeconds: settings.guestSelfDeleteGraceSeconds,
  retentionDays: settings.retentionDays,
  maxPhotosPerGuest: settings.maxPhotosPerGuest,
  theme: toEventThemeDto(settings, slug),
  brand: toEventBrandDto(settings, slug),
  wallLanguage: settings.wallLanguage,
  wall: {
    layout: settings.wall.layout,
    slideIntervalMs: settings.wall.slideIntervalMs,
    mixedEnabled: settings.wall.mixedEnabled,
    mixedWallSeconds: settings.wall.mixedWallSeconds,
    mixedSlideshowSeconds: settings.wall.mixedSlideshowSeconds,
    souvenirCounter: settings.wall.souvenirCounter,
    newPhotoSignal: settings.wall.newPhotoSignal,
    freshLane: settings.wall.freshLane,
    tilt: settings.wall.tilt,
    showTime: settings.wall.showTime,
    qrVisible: settings.wall.qrVisible,
    qrScale: settings.wall.qrScale,
    qrPlacement: settings.wall.qrPlacement,
    qrOnly: settings.wall.qrOnly,
    soundEnabled: settings.wall.soundEnabled,
    soundTone: settings.wall.soundTone,
    soundVolume: settings.wall.soundVolume,
    momentEnabled: settings.wall.momentEnabled,
  },
  reveal: {
    enabled: settings.reveal.enabled,
    at: isoOrNull(settings.reveal.at),
    film: settings.reveal.film,
  },
})

/**
 * What a guest is told about the event.
 *
 * Compare with {@link toEventDto}: no owner, no quota, no counts, no join code, no
 * retention, no per-guest limit. A guest holding the join code learns the event's name,
 * which of the three guest-facing switches are on, and the limits their own upload will
 * be judged against — and nothing else.
 *
 * Retention and the moderation mode do reach a guest, but not from here: the privacy
 * notice beside this on the join response ({@link toPrivacyNoticeStateDto}) states them
 * as what happens to *their* photo, which is the one framing in which a guest is entitled
 * to them.
 */
export const toPublicEventDto = (
  event: Event,
  context: PresenterContext,
  /** `Event.acceptsClips`: the host's switch **and** the client's plan. */
  clipsAccepted: boolean,
): PublicEventDto => ({
  slug: event.slug.value,
  name: event.name.value,
  ...startsAtField(event),
  allowCaptions: event.settings.allowCaptions,
  allowReactions: event.settings.allowReactions,
  maxUploadBytes: context.uploadLimits.maxBytes,
  maxFilesPerUpload: context.uploadLimits.maxFiles,
  // The host's decision, the client's plan **and** the box's capability. A guest is being told
  // whether they may send a video here, which is a different question from the one
  // `EventSettingsDto.allowClips` answers for the host — that one is their own switch, and it
  // stays exactly as they set it whatever this deployment or their plan can do.
  allowClips: clipsAccepted && context.clipLimits.supported,
  allowGuestbook: event.settings.allowGuestbook,
  guestbookMaxLength: GUESTBOOK_TEXT_MAX_LENGTH,
  maxClipBytes: context.clipLimits.maxBytes,
  maxClipSeconds: context.clipLimits.maxSeconds,
  // Unlike the switches above, this is not a permission: it is what the host's event
  // looks like, and the guest's screen is one of the three places it looks like it.
  theme: toEventThemeDto(event.settings, event.slug.value),
  brand: toEventBrandDto(event.settings, event.slug.value),
})

/**
 * The privacy notice and where this device stands with it (roadmap §5.1).
 *
 * Copied field by field, for the reason the theme is: a spread would put whatever the
 * domain grows next on a response every guest can read, without anybody deciding to. The
 * audiences are copied too, so the wire array is never the domain's own.
 */
export const toPrivacyNoticeDto = (notice: PrivacyNotice): PrivacyNoticeDto => ({
  revision: notice.revision,
  publication: notice.publication,
  audiences: [...notice.audiences],
  retentionDays: notice.retentionDays,
  selfRemovalSeconds: notice.selfRemovalSeconds,
  // Absent, not `null`, on a box that named nobody: the answer stays what it always was.
  ...(notice.operator === null ? {} : { operator: notice.operator }),
  // Present only when true, like the operator: a box without a guestbook answers what it always did.
  ...(notice.guestbook ? { guestbook: true as const } : {}),
  // Present only when true, for the same reason: an event whose switch is off answers what it always did.
  ...(notice.guestSave ? { guestSave: true as const } : {}),
  // Spec 23, the same way: present only when told, so an event without the mode answers what it always did.
  ...(notice.deferredReveal ? { reveal: true as const } : {}),
  ...(notice.shotLimit === null ? {} : { shotLimit: notice.shotLimit }),
  ...(notice.film ? { film: true as const } : {}),
  // Voice (spec 25), present only when on, for the same reason: an event without it answers what it always did.
  ...(notice.voice ? { voice: true as const } : {}),
  ...(notice.voiceSealed ? { voiceSealed: true as const } : {}),
  ...(notice.voiceRemovalSeconds === null
    ? {}
    : { voiceRemovalSeconds: notice.voiceRemovalSeconds }),
  // Spec 27, present only when a channel is connected, for the same reason as every clause above.
  ...(notice.channels.length === 0 ? {} : { channels: [...notice.channels] }),
})

export const toPrivacyNoticeStateDto = ({
  notice,
  acknowledgement,
}: NoticeForGuest): PrivacyNoticeStateDto => ({
  notice: toPrivacyNoticeDto(notice),
  acknowledgement,
})

export const toEventSummaryDto = (summary: HostEventSummary): EventSummaryDto => ({
  id: summary.id,
  slug: summary.slug,
  name: summary.name,
  status: summary.status,
  photoCount: summary.photoCount,
  pendingCount: summary.pendingCount,
  publishedCount: summary.publishedCount,
  guestCount: summary.guestCount,
  usedBytes: summary.usedBytes,
  createdAt: iso(summary.createdAt),
  ...startsAtField(summary),
  ...(summary.scheduledOpenAt === null ? {} : { scheduledOpenAt: iso(summary.scheduledOpenAt) }),
  // A card paints no photograph: the ground is always the ambiance's own.
  theme: { ...toThemeFieldsDto(summary.theme), groundUrl: null },
  ...(summary.clientSuspended ? { suspended: true } : {}),
  role: summary.role,
})

const toPurgeVoicesDto = ({ secret, pending }: EventPurgeView['voices']): PurgeVoicesDto => ({
  secret,
  pending,
})

/** The date the album will be deleted, as the host's page reads it (spec 22). */
export const toEventPurgeDto = (purge: EventPurgeView, serverNowMs: number): EventPurgeDto => ({
  at: isoOrNull(purge.at),
  notice: purge.notice,
  offboarding: purge.offboarding,
  voices: toPurgeVoicesDto(purge.voices),
  serverNowMs,
})

export interface EventDtoInput {
  readonly event: Event
  readonly role: EventRole
  readonly counts: EventCounts
  /** What the event's client makes of its quota and its live window (`getEventView`). */
  readonly limits: EventLimits
  /** When the album will be deleted and the last warning sent (`getEventView`, spec 22). */
  readonly purge: EventPurgeView
  /** The server's clock at this answer, and what the reveal gate holds back (spec 23). */
  readonly now: Date
  readonly readyCount: number | null
  /** The owner's badge of unseen replies (spec 30); left out for anyone else. */
  readonly unseenRsvps?: number
}

export const toEventDto = (
  { event, role, counts, limits, purge, now, readyCount, unseenRsvps }: EventDtoInput,
  context: PresenterContext,
): EventDto => ({
  id: event.id,
  slug: event.slug.value,
  name: event.name.value,
  status: event.status,
  photoCount: counts.photoCount,
  pendingCount: counts.pendingCount,
  publishedCount: counts.publishedCount,
  guestCount: counts.guestCount,
  usedBytes: counts.usedBytes,
  createdAt: iso(event.createdAt),
  joinCode: event.joinCode.value,
  joinUrl: joinUrl(context.publicUrl, event.joinCode.value),
  quotaBytes: limits.quotaBytes,
  ...(limits.liveWindowEnd === null ? {} : { liveWindowEnd: iso(limits.liveWindowEnd) }),
  ...(event.isClientSuspended() ? { suspended: true } : {}),
  purge: toEventPurgeDto(purge, now.getTime()),
  settings: toEventSettingsDto(event.settings, event.slug.value),
  startsAt: isoOrNull(event.startsAt),
  endsAt: isoOrNull(event.endsAt),
  timeZone: event.timeZone,
  startTimeKnown: event.startTimeKnown,
  closedAt: isoOrNull(event.closedAt),
  scheduledOpenAt: isoOrNull(event.scheduledOpenAt),
  scheduledCloseAt: isoOrNull(event.scheduledCloseAt),
  scheduleDiscardedAt: isoOrNull(event.scheduleDiscardedAt),
  // The host's console counts the reveal down against this clock, never its own (spec 23).
  reveal: { ...revealView(event, now), readyCount },
  ...(unseenRsvps === undefined ? {} : { unseenRsvps }),
  role,
})

export interface GuestPhotoDtoInput {
  readonly photo: Photo
  readonly slug: string
  /** The result of `Photo.canBeDeletedBy` — decided by the domain, not re-derived here. */
  readonly canDelete: boolean
  /** The words of the mission this was filed under, when it still exists. */
  readonly missionPrompt?: string | null
  /** Whether the evening is shown to everybody now (`true` by default: no mode, nothing waits). */
  readonly revealed?: boolean
}

/**
 * **The one presenter of the reveal gate** (spec 23): the wall, the guest's phone and the gallery
 * carry the block this builds, from the event and one instant read from the server's clock, so a
 * rule is not restated three times and the three cannot disagree. `film` is `true` only with the
 * mode on (a stored `film` on an event whose mode is off shows nothing, as `enabled: false` is
 * "the evening as it always was"). `readyCount` belongs to the wall and the host's console: see
 * {@link toWallRevealDto}.
 */
export const revealView = (event: Event, now: Date): RevealDto => {
  const { reveal } = event.settings
  return {
    enabled: reveal.enabled,
    revealed: isRevealed(reveal, now),
    atMs: reveal.at === null ? null : reveal.at.getTime(),
    serverNowMs: now.getTime(),
    film: reveal.enabled && reveal.film,
  }
}

const toWallRevealDto = (view: WallPlaylistView): WallRevealDto => ({
  ...revealView(view.event, new Date(view.serverNowMs)),
  readyCount: view.readyCount,
})

export const toGuestPhotoDto = ({
  photo,
  slug,
  canDelete,
  missionPrompt = null,
  revealed = true,
}: GuestPhotoDtoInput): GuestPhotoDto => ({
  id: photo.id,
  status: photo.status,
  thumbUrl: mediaUrl(slug, photo.id, THUMB_VARIANT[photo.kind]),
  caption: photo.caption?.value ?? null,
  createdAt: iso(photo.createdAt),
  canDelete,
  missionPrompt,
  answeredChallenge: photo.challengeId !== null,
  awaitsReveal: awaitsReveal(photo.status, revealed),
  ...toMediaFacetDto(photo, slug),
})

export interface ModerationPhotoDtoInput {
  readonly photo: Photo
  readonly slug: string
  /** Resolved by the caller from the author id; a guest may have no display name. */
  readonly authorName: string | null
}

export const toModerationPhotoDto = ({
  photo,
  slug,
  authorName,
}: ModerationPhotoDtoInput): ModerationPhotoDto => ({
  id: photo.id,
  status: photo.status,
  thumbUrl: mediaUrl(slug, photo.id, THUMB_VARIANT[photo.kind]),
  displayUrl: mediaUrl(slug, photo.id, DISPLAY_VARIANT[photo.kind]),
  width: photo.dimensions.width,
  height: photo.dimensions.height,
  caption: photo.caption?.value ?? null,
  authorName,
  byteSize: photo.byteSize,
  createdAt: iso(photo.createdAt),
  ...toMediaFacetDto(photo, slug),
  highlighted: photo.isHighlighted,
})

export const toGuestDto = (guest: Guest): GuestDto => ({
  id: guest.id,
  displayName: guest.label(),
  joinedAt: iso(guest.joinedAt),
  lastSeenAt: iso(guest.lastSeenAt),
  photoCount: guest.photoCount,
  revoked: guest.isRevoked(),
})

/** The one field list of the join lookup, so a field cannot reach the wire by accident. */
export const toJoinTargetDto = (target: JoinTarget): JoinTargetDto => ({
  slug: target.slug,
  name: target.name,
  acceptsGuests: target.acceptsGuests,
  allowCaptions: target.allowCaptions,
  allowReactions: target.allowReactions,
})

/** A guest's own row after a rename: their id and the name as stored, nothing of the rest. */
export const toRenamedGuestDto = (guest: Guest): RenamedGuestDto => ({
  guestId: guest.id,
  displayName: guest.label(),
})

// ------------------------------------------- moderation routes --

export interface ModerationQueueItemDtoInput {
  readonly row: ModerationQueueRow
  readonly slug: string
}

/**
 * One queue row.
 *
 * Takes the use case's `ModerationQueueRow` rather than a `Photo`: the console's read
 * model is assembled by `getModerationQueue`, which resolves the sender's name in one
 * batched read. A presenter that reached for a repository to fill `authorName` would be
 * a controller doing a second read — and the field that was left `null` instead is what
 * the console rendered as "par undefined".
 *
 * The image URLs are still derived from the id and the slug, by the same builder the
 * wall and the printed card use, so the grid renders without a second read. There is no
 * "has a caption" flag: the row carries the caption itself, and a client can see for itself
 * whether there is one.
 */
export const toModerationQueueItemDto = ({
  row,
  slug,
}: ModerationQueueItemDtoInput): ModerationQueueItemDto => ({
  id: row.id,
  status: row.status,
  thumbUrl: mediaUrl(slug, row.id, THUMB_VARIANT[row.kind]),
  displayUrl: mediaUrl(slug, row.id, DISPLAY_VARIANT[row.kind]),
  width: row.width,
  height: row.height,
  caption: row.caption,
  authorName: row.authorName,
  ...(row.via === null ? {} : { via: row.via }),
  createdAt: iso(row.createdAt),
  kind: row.kind,
  // From the row rather than from a `Photo`: this presenter is handed the use case's
  // read model, and reaching for a repository here would be a controller doing a second
  // read — the defect that put "par undefined" on a host's screen.
  videoUrl: PLAYABLE_VARIANT[row.kind] === null ? null : mediaUrl(slug, row.id, 'video'),
  durationMs: row.durationMs,
  // The status machine's answer, not a copy of it: see `allowedDecisionsFrom`.
  allowedDecisions: allowedDecisionsFrom(row.status),
  highlighted: row.highlighted,
  ...(row.isTest ? { isTest: true as const } : {}),
})

/**
 * A clip that has no `photos` row yet, for the guest who is waiting for it.
 *
 * One presenter for two shapes — the upload's answer and the poll's — because they are
 * the same fact at two moments, and two would drift. `duplicate` does not cross: a client
 * acts on the status, and a second flag saying the same thing is a second thing to keep
 * in step.
 */
export const toClipJobDto = (view: {
  readonly clipJobId: string
  readonly status: ClipJobStatus
  readonly photoId: string
  readonly failureCode: string | null
}): ClipJobDto => ({
  clipJobId: view.clipJobId,
  status: view.status,
  photoId: view.photoId,
  failureCode: view.failureCode,
})

export interface TopPhotoDtoInput {
  readonly photo: Photo
  readonly slug: string
  readonly counts: ReactionCounts
  readonly total: number
}

/**
 * "Photo de la soirée".
 *
 * Only the thumb is offered: the panel is a podium of small tiles beside the wall, and
 * handing the projector a second full-size URL per entry would have it fetch megabytes
 * it never renders.
 */
export const toTopPhotoDto = ({ photo, slug, counts, total }: TopPhotoDtoInput): TopPhotoDto => ({
  photoId: photo.id,
  thumbUrl: mediaUrl(slug, photo.id, 'thumb'),
  counts,
  total,
})

// ------------------------------------------------ auth routes --

/**
 * What a successful login answers with.
 *
 * Takes the use case's `AuthenticatedUser` and not the `User` entity: `authenticateUser`
 * deliberately returns an identity and nothing else, so the entity never reaches the HTTP layer at all
 * (docs/adr/0004-remove-passport.md). This is the one response that can carry a fresh
 * `displayName`, because it is the one moment the row was read.
 */
export const toSignedInUserDto = (user: AuthenticatedUser): SessionUserDto => ({
  userId: user.userId,
  email: user.email,
  displayName: user.displayName,
  mustChangePassword: user.mustChangePassword,
})

/**
 * `GET /api/auth/me`, built from the session principal plus a storage-read credential
 * state.
 *
 * `displayName` is `null` here rather than the stored name. The session holds an
 * identity and nothing more (`SessionPayload`), so a name in it would be a copy that
 * goes stale the moment the account is renamed — and reading the row would make a
 * controller touch a repository, which is the one thing a controller may not do. The
 * login response carries the fresh name; this endpoint answers the question it is
 * actually asked, which is whether the caller is signed in.
 *
 * `mustChangePassword` is a second, explicit parameter rather than a field on
 * `principal`, on purpose: it is not a property of *who* is asking (`UserPrincipal`
 * carries only that), it is a fact about the account's credentials that storage must be
 * asked for on this very request (`middleware/authz.ts`'s `resolveAuthState`, P3-03).
 * The caller passes `false` when there is no principal, where the value is never read.
 *
 * `siteRole` is the third thing storage must be asked on this request, for the same reason
 * (`siteRoleFor`, the very read `requireOperator` makes), and it is turned into
 * `canOperateSite` by the **domain's own predicate**, the one the gate uses — so a menu
 * built on it and the gate cannot come to disagree about who an operator is. Only the
 * verdict leaves here: the role itself is not part of the response.
 *
 * `secondFactor` is the fourth: the account's standing with its authenticator
 * (`SecondFactorStatusDto`), assembled by the route from storage and from the session's own
 * stamp, because the first is read from a repository and the second from a cookie's session.
 */
export const toSessionResponseDto = (
  principal: UserPrincipal | undefined,
  mustChangePassword: boolean,
  siteRole: SiteRole,
  secondFactor: SecondFactorStatusDto,
  toursSeen: readonly string[],
): SessionResponseDto => {
  if (principal === undefined) return { authenticated: false }

  const user: CurrentUserDto = {
    userId: principal.userId,
    email: principal.email,
    displayName: null,
    mustChangePassword,
    canOperateSite: canOperateSite(siteRole),
    secondFactor,
    toursSeen,
  }
  return { authenticated: true, user }
}

/**
 * The answer to a password that was right for an account with an authenticator: a session was
 * not started, and the caller is asked for the second step. A constant, and it names no one —
 * not the address, not the account — so it is as informative as the password was, which the
 * caller already proved.
 */
export const toSecondFactorRequiredDto = (): SecondFactorRequiredDto => ({
  secondFactorRequired: true,
})

/**
 * The secret of an enrolment, field by field. `TotpEnrolment` is the use case's own shape and
 * the wire is a contract: a field added there must not reach a QR code by accident.
 */
export const toTotpEnrolmentDto = (enrolment: TotpEnrolment): TotpEnrolmentDto => ({
  otpauthUri: enrolment.otpauthUri,
  secret: enrolment.secret,
})

/** Recovery codes as shown, once. A copy, so a later edit of the use case's array moves nothing. */
export const toRecoveryCodesDto = (codes: readonly string[]): RecoveryCodesDto => ({
  recoveryCodes: [...codes],
})

// ----------------------------------------------- guest routes --

/**
 * One file's fate.
 *
 * `duplicate` is a **success** and carries the id of the photo that already holds those
 * bytes: a double-tapped "Envoyer", or a retry after the connection dropped mid-upload,
 * must read as "it is already there" rather than as a failure the guest answers by
 * sending it a third time. 1.0 answered it with a second identical slide on the wall.
 *
 * A refusal crosses the wire as its `code` and nothing else — the client picks its
 * French from that, and `declaredName` stays out of the response body: the guest matches
 * an outcome to a row in their picker by `index`, and echoing a client-supplied filename
 * back into a document is how it ends up rendered somewhere it should not be.
 */
export const toUploadOutcomeDto = (outcome: UploadOutcome): UploadOutcomeDto => {
  switch (outcome.kind) {
    case 'stored':
      return { index: outcome.index, status: 'accepted', photoId: outcome.photoId }
    case 'duplicate':
      return { index: outcome.index, status: 'duplicate', photoId: outcome.photoId }
    case 'refused':
      return { index: outcome.index, status: 'rejected', code: outcome.error.code }
  }
}

/**
 * One entry per submitted file, in the order they were submitted.
 *
 * `published` is deliberately absent from the wire format: on an auto-publish event
 * every accepted photo is live, and a second list of the same ids would let a client
 * decide a photo's status from the upload response instead of from the photo.
 */
export const toUploadResponseDto = (result: UploadPhotosResult): UploadResponseDto => ({
  results: result.outcomes.map(toUploadOutcomeDto),
})

/**
 * The badge counts under one photo, plus this phone's own taps.
 *
 * `counts` comes through unchanged from the domain's `tally`, which always carries every
 * kind at zero — so no client handles a missing key. `total` is dropped: it exists to
 * rank the photo of the night, and a phone that summed a different way would show a
 * number the host's panel disagrees with.
 */
export const toReactionsDto = (view: PhotoReactionsView): ReactionsResponseDto => ({
  counts: view.counts,
  mine: view.mine,
})

// ---------------------------------------------- public routes --

/**
 * One slide.
 *
 * `authorName` is the name the guest typed at `/join` for exactly this purpose, and it
 * arrives from the use case: `getWallPlaylist` carries `authorNames` in its view, so this
 * presenter joins a map it was handed rather than the controller performing a second
 * repository read — the one thing a controller may not do.
 *
 * It is `null` whenever there is nobody to name: a guest who stayed anonymous, a photo
 * the host uploaded from the venue's own camera, or a guest row that is gone. The wall
 * then shows no credit at all rather than a stand-in, because "Invité" is French UI copy
 * and lives in `web/src/lib/i18n/fr.ts` — the same line `Guest.label()` draws. The
 * projector's alt text still says the photo came from a guest; the scrim carries no name.
 *
 * Note what is absent, and note that the author's *name* is the only thing that was
 * added: no status, no byte size, no content hash, no storage key, and no guest id. The
 * projector is a public client in a room of strangers, and a wall item is the least it
 * needs to render a slide.
 */
const toWallItemDto = (
  photo: Photo,
  slug: string,
  authorName: string | null,
  firstFromGuest: boolean,
): WallItemDto => ({
  id: photo.id,
  displayUrl: mediaUrl(slug, photo.id, DISPLAY_VARIANT[photo.kind]),
  thumbUrl: mediaUrl(slug, photo.id, THUMB_VARIANT[photo.kind]),
  width: photo.dimensions.width,
  height: photo.dimensions.height,
  caption: photo.caption?.value ?? null,
  authorName,
  createdAt: iso(photo.createdAt),
  firstFromGuest,
  ...toMediaFacetDto(photo, slug),
})

/**
 * The projected wall.
 *
 * The **playlist** decides which photos are on the wall and in what order — never the
 * photo list the repository happened to return. `buildPlaylist` applies the window and
 * the newest-first rule with an id tie-break, so two projectors handed the same photos
 * compute the same sequence and the same `revision`; iterating `view.photos` here would
 * quietly reintroduce 1.0's per-browser slideshow order.
 *
 * Every media URL on this response is a relative path, so the photographs render
 * identically whether the projector reached the server by its public URL or by its
 * address on the venue's LAN. **The join link is the exception, and it is why this
 * presenter takes a {@link PresenterContext} where it used to take nothing.** That URL is
 * not for the projector to fetch, it is for a guest's phone to open, so "whatever address
 * this screen happens to be on" is the wrong answer to it — and it was the answer, built
 * in the browser from `window.location.origin`. `PUBLIC_URL` is the address a phone can
 * reach, and it is the one already behind {@link joinUrl} on the host's event page.
 */
export const toWallResponseDto = (
  view: WallPlaylistView,
  context: PresenterContext,
): WallResponseDto => {
  const slug = view.event.slug.value
  const byId = new Map(view.photos.map((photo): readonly [PhotoId, Photo] => [photo.id, photo]))

  return {
    event: { slug, name: view.event.name.value, ...startsAtField(view.event) },
    ...(view.preparation ? { preparation: true as const } : {}),
    // The wall doubles as the invitation: its empty state exists to tell the room how
    // to join, and someone arriving at 23:00 has only the screen to read. The cost —
    // a leaked display URL now grants upload as well as read — is recorded in
    // docs/SECURITY.md §12, and the host's mitigation is to rotate the code.
    // In preparation mode too (spec 54, 1.1): a draft's empty wall is the welcome wall the host checks
    // before the party. The code opens nothing yet, since a draft takes no guest.
    joinCode: view.event.joinCode.value,
    // The same builder the host's event page uses, so the two cannot disagree about the link the
    // room is being shown.
    joinUrl: joinUrl(context.publicUrl, view.event.joinCode.value),
    // Read from the domain's own rule, so the wall and the join endpoint cannot disagree
    // about when an invitation stops being honest.
    acceptsGuests: acceptsGuests(view.event.status),
    revision: view.playlist.revision,
    items: view.playlist.items.flatMap((id) => {
      const photo = byId.get(id)
      // A playlist id with no photo behind it is not reachable through the use case, which
      // builds both from one read. Skipping rather than emitting a placeholder keeps the
      // failure mode "one slide short" instead of a hole the projector has to render.
      return photo === undefined
        ? []
        : [
            toWallItemDto(
              photo,
              slug,
              view.authorNames.get(id) ?? null,
              view.firstFromGuest.has(id),
            ),
          ]
    }),
    slideIntervalMs: view.slideIntervalMs,
    kenBurnsDurationMs: view.kenBurnsDurationMs,
    layout: view.layout,
    layoutChosen: view.layoutChosen,
    mixed: view.mixed,
    souvenirCount: view.souvenirCount,
    souvenirCounter: view.souvenirCounter,
    reveal: toWallRevealDto(view),
    newPhotoSignal: view.newPhotoSignal,
    freshLane: view.event.settings.wall.freshLane,
    tilt: view.event.settings.wall.tilt,
    showTime: view.event.settings.wall.showTime,
    joinCard: view.joinCard,
    sound: {
      enabled: view.event.settings.wall.soundEnabled,
      tone: view.event.settings.wall.soundTone,
      volume: view.event.settings.wall.soundVolume,
    },
    momentEnabled: view.event.settings.wall.momentEnabled,
    reactionsEnabled: view.event.settings.allowReactions,
    guestSaveEnabled: view.event.settings.allowGuestSave,
    signupInvite: view.event.settings.guestSignupInvite,
    missions: view.missions.map(toWallMissionDto),
    // Absent rather than empty: an older wall and a room with nothing to read look alike.
    ...(view.guestbook === null ? {} : { guestbook: toWallGuestbookDto(view.guestbook) }),
    // Unlike the layout, the theme *is* a property of the event rather than of the
    // screen: two projectors in the same room must agree about the colour even when one
    // of them is showing a mosaic and the other a spotlight.
    theme: toEventThemeDto(view.event.settings, view.event.slug.value),
    brand: toEventBrandDto(view.event.settings, view.event.slug.value),
    // The same argument as the theme, one step further: the language is a property of the
    // event and not of the screen, so two projectors in one room agree about it even when
    // one of them was launched from a laptop set to English. `?layout=` is the deliberate
    // contrast — a layout genuinely does belong to the screen, which is why that one is a
    // query parameter and there is no `?lang=`.
    wallLanguage: view.event.settings.wallLanguage,
    // One read of the server's clock, taken with the challenge's state, so the two agree.
    serverNowMs: view.serverNowMs,
    challenge: toWallChallengeDto(view.challenge),
    // Absent rather than null, like the guestbook: a wall with nothing to announce is the wall it was.
    ...(view.announcements === null
      ? {}
      : { announcements: toWallAnnouncementsDto(view.announcements) }),
    remote: toWallRemoteDto(view.remote),
  }
}

// ------------------------------------------------ event routes --

/**
 * One membership, for the host's "who has the console" list.
 *
 * The address is here because it is how the host recognises the person they invited,
 * and it is only ever shown to an owner of that same event. Note what is absent: no
 * password state, no last login, nothing about the other events that account may run —
 * a membership row is not a window onto a colleague's account.
 */
export const toModeratorDto = (membership: MembershipWithUser): ModeratorDto => ({
  userId: membership.userId,
  email: membership.email,
  displayName: membership.displayName,
  role: membership.role,
  grantedAt: iso(membership.grantedAt),
})

export const toModeratorInvitationDto = (
  invitation: PendingModeratorInvitation,
): ModeratorInvitationDto => ({
  id: invitation.id,
  email: invitation.email,
  delivery: invitation.delivery,
  role: invitation.role,
  createdAt: iso(invitation.createdAt),
  expiresAt: iso(invitation.expiresAt),
})

export const toInvitationIssuedDto = (issued: IssuedInvitation): InvitationIssuedDto => ({
  status: 'invited',
  expiresAt: iso(issued.expiresAt),
  ...(issued.delivery === 'link' ? { link: issued.link } : {}),
})

/** Spec 31: the three words the signup routes answer with, from what their use cases return. */
export const toSignupAnswerDto = (requested: SignupRequested): SignupAnswerDto => ({
  status: requested.status,
})

export const toSignupPreviewDto = (preview: SignupConfirmationPreview): SignupPreviewDto => ({
  state: preview.state,
  maskedEmail: preview.maskedEmail,
  form: preview.form,
  terms: preview.terms === null ? null : { url: preview.terms.url, version: preview.terms.version },
})

export const toSignupConfirmedDto = (confirmed: SignupConfirmed): SignupConfirmedDto => ({
  next: confirmed.next,
})

export const toInvitationPreviewDto = (preview: InvitationPreview): InvitationPreviewDto => ({
  kind: preview.kind,
  role: preview.role,
  targetName: preview.targetName,
  expiresAt: iso(preview.expiresAt),
  ...(preview.terms === null
    ? {}
    : { terms: { url: preview.terms.url, version: preview.terms.version } }),
})

export const toInvitationAcceptedDto = (accepted: AcceptedInvitation): InvitationAcceptedDto => ({
  status: 'accepted',
  kind: accepted.target.kind,
  role: accepted.target.role,
  targetName: accepted.place.name,
  eventSlug: accepted.place.kind === 'event' ? accepted.place.slug : null,
})

// --------------------------------------------------------------- missions --

/**
 * The host's row: the prompt, and the three numbers a host at a laptop mid-evening
 * wants. Nothing about the photographs themselves — they are ordinary photographs and
 * are already in the queue and the gallery.
 */
/** A challenge that has just started: always `running`, which is what the launch answers. */
export const toStartedChallengeDto = (challenge: Challenge): ChallengeDto => ({
  id: challenge.id,
  missionId: challenge.missionId,
  prompt: challenge.prompt.value,
  startedAt: challenge.startedAt.toISOString(),
  endsAt: challenge.endsAt.toISOString(),
  state: 'running',
})

export const toMissionDto = (row: MissionSummary): MissionDto => ({
  id: row.mission.id,
  prompt: row.mission.prompt.value,
  scope: row.mission.scope,
  achieved: row.achieved,
  publishedPhotos: row.progress.publishedPhotos,
  completedByGuests: row.progress.completedByGuests,
})

/**
 * The guest's row, and what it drops is the point.
 *
 * `progress` is on the application's shape and does not reach the phone: a guest needs
 * to know whether there is still something for them to do, and how many other people
 * have done it is a scoreboard nobody asked for (roadmap §7).
 */
/** A phone's view of the challenge: no count of answers (spec 10). */
export const toGuestChallengeDto = (reading: ChallengeReading | null): GuestChallengeDto | null =>
  reading === null
    ? null
    : {
        id: reading.challenge.id,
        missionId: reading.challenge.missionId,
        prompt: reading.challenge.prompt.value,
        endsAt: reading.challenge.endsAt.toISOString(),
        state: reading.state,
      }

/** The wall's (and the console's) view of the challenge. */
export const toWallChallengeDto = (reading: ChallengeReading | null): WallChallengeDto | null =>
  reading === null
    ? null
    : {
        id: reading.challenge.id,
        prompt: reading.challenge.prompt.value,
        startedAt: reading.challenge.startedAt.toISOString(),
        endsAt: reading.challenge.endsAt.toISOString(),
        state: reading.state,
        answers: reading.answers,
      }

const toHostChallengeDto = (reading: ChallengeReading): HostChallengeDto => ({
  id: reading.challenge.id,
  missionId: reading.challenge.missionId,
  prompt: reading.challenge.prompt.value,
  startedAt: reading.challenge.startedAt.toISOString(),
  endsAt: reading.challenge.endsAt.toISOString(),
  state: reading.state,
  answers: reading.answers,
})

export const toHostChallengeResponseDto = (view: HostChallengeView): HostChallengeResponseDto => ({
  serverNowMs: view.serverNowMs,
  challenge: view.challenge === null ? null : toHostChallengeDto(view.challenge),
  recent: view.recent,
})

/** The remote control's state as a projector reads it (spec 40): instants as ISO text, nobody named. */
export const toWallRemoteDto = (view: WallRemoteView): WallRemoteDto => ({
  paused: view.paused,
  featured:
    view.featured === null
      ? null
      : { photoId: view.featured.photoId, until: new Date(view.featured.untilMs).toISOString() },
  qrHiddenUntil:
    view.qrHiddenUntilMs === undefined ? null : new Date(view.qrHiddenUntilMs).toISOString(),
  moment:
    view.moment === null
      ? null
      : {
          kind: view.moment.kind,
          startedAt: new Date(view.moment.startedAtMs).toISOString(),
          until: new Date(view.moment.untilMs).toISOString(),
        },
})

/** The remote control's state as the host's remote reads it, with since when the pause holds. */
export const toWallRemoteResponseDto = ({
  view,
  serverNowMs,
  screens,
  momentOffer,
}: WallRemoteReading): WallRemoteResponseDto => ({
  ...toWallRemoteDto(view),
  pausedAt: view.pausedSinceMs === undefined ? null : new Date(view.pausedSinceMs).toISOString(),
  serverNowMs,
  screens,
  momentOffer,
})

/** An announcement as the public wall reads it: no author, no creation time, no state. */
const toWallAnnouncementDto = (announcement: Announcement): WallAnnouncementDto => ({
  id: announcement.id,
  text: announcement.text.value,
  kind: announcement.kind,
  at: announcement.at.toISOString(),
  durationSeconds: announcement.durationSeconds,
  countdownSeconds: announcement.countdownSeconds,
  endedAt: announcement.endedAt?.toISOString() ?? null,
})

export const toWallAnnouncementsDto = (view: WallAnnouncements): WallAnnouncementsDto => ({
  items: view.items.map(toWallAnnouncementDto),
  nextReadAtMs: view.nextReadAtMs,
})

/** An announcement as the host's console reads it. */
export const toAnnouncementDto = ({ announcement, state }: HostAnnouncement): AnnouncementDto => ({
  id: announcement.id,
  text: announcement.text.value,
  kind: announcement.kind,
  at: announcement.at.toISOString(),
  durationSeconds: announcement.durationSeconds,
  countdownSeconds: announcement.countdownSeconds,
  endedAt: announcement.endedAt?.toISOString() ?? null,
  state,
})

export const toAnnouncementResponseDto = (row: HostAnnouncement): AnnouncementResponseDto => ({
  announcement: toAnnouncementDto(row),
})

export const toAnnouncementListResponseDto = (
  list: HostAnnouncementList,
): AnnouncementListResponseDto => ({
  announcements: list.announcements.map(toAnnouncementDto),
  serverNowMs: list.serverNowMs,
})

/**
 * The absolute link of an invitation. A path, not a query parameter, for the reason `joinUrl` gives;
 * the token is already in the URL alphabet, and is encoded all the same.
 */
export const guestInviteUrl = (publicUrl: string, token: string): string =>
  `${publicUrl}/i/${encodeURIComponent(token)}`

export const toGuestInviteDto = (
  { event, invite }: HostGuestInvite,
  context: PresenterContext,
): GuestInviteDto => {
  const defaults = {
    defaultTitle: event.name.value,
    defaultStartsAt: event.startsAt === null ? null : event.startsAt.toISOString(),
  }
  if (invite === null) {
    return {
      configured: false,
      enabled: false,
      url: null,
      title: null,
      startsAt: isoOrNull(event.startsAt),
      startTimeKnown: event.startTimeKnown,
      endsAt: isoOrNull(event.endsAt),
      timeZone: event.timeZone,
      venueName: null,
      address: null,
      message: null,
      language: event.settings.wallLanguage,
      practicalInfo: [],
      addressAfterReply: false,
      ...defaults,
    }
  }
  const { content } = invite
  return {
    configured: true,
    enabled: invite.enabled,
    url: guestInviteUrl(context.publicUrl, invite.token.value),
    title: content.title,
    startsAt: content.startsAt === null ? null : content.startsAt.toISOString(),
    startTimeKnown: content.startTimeKnown,
    endsAt: content.endsAt === null ? null : content.endsAt.toISOString(),
    timeZone: content.timeZone,
    venueName: content.venueName,
    address: content.address,
    message: content.message,
    language: content.language,
    practicalInfo: content.practicalInfo.map(toPracticalInfoDto),
    addressAfterReply: content.addressAfterReply,
    ...defaults,
  }
}

const toMenuCourseDto = ({ label, dishes }: MenuCourse): MenuCourseDto => ({
  label,
  dishes: [...dishes],
})

/** `GET|PUT /events/:slug/menu` (spec 52). */
const toEventMenuDto = (menu: EventMenu): EventMenuDto => ({
  courses: menu.courses.map(toMenuCourseDto),
  showOnInvite: menu.showOnInvite,
})

export const toEventMenuResponseDto = (menu: EventMenu): EventMenuResponseDto => ({
  menu: toEventMenuDto(menu),
})

const toPracticalInfoDto = ({ kind, title, text, url }: PracticalInfoItem): PracticalInfoDto => ({
  kind,
  title,
  text,
  url,
})

/**
 * The public page of an invitation. Every optional key is **left out**, not nulled, when the
 * state does not serve it: `address` and `message` are told apart from "the host wrote none"
 * by the key's presence, and `joinUrl` must not exist before the evening. The paths are
 * relative, so a page reached on any address leads to the same address.
 */
export const toGuestInvitePageDto = (view: GuestInviteView, token: string): GuestInvitePageDto => ({
  rsvp: toGuestRsvpPageDto(view.rsvp),
  state: view.state,
  title: view.title,
  when: {
    startsAt: view.schedule.startsAt.toISOString(),
    startTimeKnown: view.schedule.startTimeKnown,
    endsAt: view.schedule.endsAt === null ? null : view.schedule.endsAt.toISOString(),
    timeZone: view.schedule.timeZone,
  },
  venueName: view.venueName,
  ...(view.address === undefined ? {} : { address: view.address }),
  ...(view.addressHidden === true ? { addressHidden: true as const } : {}),
  ...(view.message === undefined ? {} : { message: view.message }),
  ...(view.practicalInfo === undefined
    ? {}
    : { practicalInfo: view.practicalInfo.map(toPracticalInfoDto) }),
  ...(view.menu === undefined ? {} : { menu: view.menu.map(toMenuCourseDto) }),
  language: view.language,
  accentHue: view.accentHue,
  signupInvite: view.signupInvite,
  // No `groundUrl`: the venue photograph's path holds the slug (spec 42, 2.8).
  theme: toThemeFieldsDto(view.theme),
  ...(view.hasLogo ? { logoUrl: `/api/i/${encodeURIComponent(token)}/logo` } : {}),
  ...(view.joinCode === undefined ? {} : { joinUrl: `/join/${encodeURIComponent(view.joinCode)}` }),
})

export const toGuestInviteCancellationDto = (
  view: GuestInviteCancellationPreview,
): GuestInviteCancellationDto => ({
  cancelled: view.cancelled,
  cancellable: view.cancellable,
  willMail: view.willMail,
  reason: view.reason,
})

export const toGuestInviteResponseDto = (
  view: HostGuestInvite,
  context: PresenterContext,
): GuestInviteResponseDto => ({ guestInvite: toGuestInviteDto(view, context) })

export const toChannelsResponseDto = (view: ChannelsView): ChannelsResponseDto => ({
  available: view.available,
  botUsername: view.botUsername,
  allowed: view.allowed,
  readsAllMessages: view.readsAllMessages,
  bindings: view.bindings.map((binding): ChannelBindingDto => ({
    id: binding.id,
    channel: binding.channel,
    title: binding.conversationTitle,
    boundAt: binding.boundAt.toISOString(),
    photoCount: binding.receivedCount,
  })),
})

export const toGuestMissionDto = (row: ChecklistItem): GuestMissionDto => ({
  id: row.mission.id,
  prompt: row.mission.prompt.value,
  scope: row.mission.scope,
  done: row.done,
})

/**
 * The room's row. `completedByGuests` is here and not on the guest's shape because the
 * wall renders a per-guest prompt as a number — a tick would be wrong for something two
 * hundred people can each answer — and a once-for-the-evening prompt as a tick.
 */
/** What the room reads of the guestbook: the use case's view is already free of guest ids. */
export const toWallGuestbookDto = (book: WallGuestbook): WallGuestbookDto => ({
  everyNth: book.everyNth,
  messages: book.messages.map((message): WallGuestbookMessageDto => ({
    id: message.id,
    text: message.text,
    authorName: message.authorName,
    displayMs: message.displayMs,
  })),
})

export const toWallMissionDto = (row: WallMissionStanding): WallMissionDto => ({
  id: row.mission.id,
  prompt: row.mission.prompt.value,
  scope: row.mission.scope,
  achieved: row.achieved,
  completedByGuests: row.progress.completedByGuests,
})

// ----------------------------------------------------------- shared gallery --

/**
 * The address a host sends (roadmap §4.1). A path, like the join link, and built from
 * `PUBLIC_URL` like the join link, so it is the address a phone can actually reach
 * rather than whatever the host's own browser happened to be pointed at.
 */
export { galleryUrl }

/**
 * A signed media URL. Relative, like every other media URL here, because the page that
 * renders it is on this origin.
 *
 * The link's **id** is in it, never its token: this is the URL a guest's browser shows
 * for "copy image address", and it must not carry the key to the whole album. `e` and
 * `s` are the expiry and the signature — both inside the MAC, with the path's three
 * segments.
 */
export const galleryMediaUrl = (grant: MediaGrant): string =>
  `/api/gallery-media/${encodeURIComponent(grant.linkId)}/${encodeURIComponent(
    grant.photoId,
  )}/${grant.variant}?e=${grant.expiresAt.getTime()}&s=${grant.signature}`

export const galleryArchiveUrl = (grant: ArchiveGrant): string =>
  `/api/gallery-media/${encodeURIComponent(grant.linkId)}/album.zip?e=${grant.expiresAt.getTime()}&s=${grant.signature}`

export const toShareLinkDto = ({ link, available }: ShareLinkView): ShareLinkDto => ({
  id: link.id,
  createdAt: link.createdAt.toISOString(),
  expiresAt: link.expiresAt.toISOString(),
  hasPassword: link.requiresPassword,
  available,
})

/** A new link is available by construction: it was made, just now, by an owner. */
export const toShareLinkCreatedDto = (
  { link, token, guestMail }: CreatedShareLink,
  context: Pick<PresenterContext, 'publicUrl'>,
): ShareLinkCreatedDto => ({
  link: toShareLinkDto({ link, available: true }),
  url: galleryUrl(context.publicUrl, token),
  ...(guestMail === null
    ? {}
    : { guestMail: { sending: guestMail.sending, degraded: guestMail.degraded } }),
})

export const toGalleryDto = (view: GalleryView): GalleryDto => ({
  eventName: view.event.name.value,
  ...startsAtField(view.event),
  theme: toEventThemeDto(view.event.settings, null),
  photoCount: view.photoCount,
  expiresAt: view.link.expiresAt.toISOString(),
  archiveUrl: galleryArchiveUrl(view.archive),
  reveal: revealView(view.event, view.now),
  signupInvite: view.signupInvite,
})

/**
 * One tile. No author: a guest's first name was shown in the room, and a link that is
 * forwarded beyond the room is a different audience. The caption stays — it was the
 * photograph's own words on the wall, and it is what makes an `alt` worth reading.
 */
export const toGalleryPhotoDto = ({
  photo,
  preview,
  view,
  download,
}: GalleryItem): GalleryPhotoDto => ({
  id: photo.id,
  kind: photo.kind,
  width: photo.dimensions.width,
  height: photo.dimensions.height,
  caption: photo.caption?.value ?? null,
  previewUrl: galleryMediaUrl(preview),
  viewUrl: galleryMediaUrl(view),
  downloadUrl: galleryMediaUrl(download),
})

export const toGalleryPageDto = (page: GalleryPage): GalleryPageDto => ({
  items: page.items.map(toGalleryPhotoDto),
  nextCursor: page.nextCursor,
  reveal: revealView(page.event, page.now),
})

// ----------------------------------------------------------------- client space --

export const toCeilingsDto = (ceilings: ClientLimits['ceilings']): CeilingsDto => ({
  maxEvents: ceilings.maxEvents,
  maxTotalBytes: ceilings.maxTotalBytes,
  maxEventQuotaBytes: ceilings.maxEventQuotaBytes,
  maxRetentionDays: ceilings.maxRetentionDays,
  clipsAllowed: ceilings.clipsAllowed,
  booksAllowed: ceilings.booksAllowed,
  channelsAllowed: ceilings.channelsAllowed,
  liveAllowed: ceilings.liveAllowed,
  maxLiveDays: ceilings.maxLiveDays,
  maxEventsPerPeriod: ceilings.maxEventsPerPeriod,
  periodStartedAt: isoOrNull(ceilings.periodStartedAt),
})

const toClientUsageDto = (usage: ClientLimits['usage']): ClientUsageDto => ({
  events: usage.events,
  eventsCreatedInPeriod: usage.eventsCreatedInPeriod,
  usedBytes: usage.usedBytes,
})

const toCeilingMeterDto = (meter: ClientLimits['meters'][number]): CeilingMeterDto => ({
  kind: meter.kind,
  used: meter.used,
  max: meter.max,
  level: meter.level,
})

export const toClientLimitsDto = (limits: ClientLimits): ClientLimitsDto => ({
  id: limits.clientId,
  name: limits.name,
  role: limits.role,
  suspended: limits.suspended,
  ceilings: toCeilingsDto(limits.ceilings),
  usage: toClientUsageDto(limits.usage),
  meters: limits.meters.map(toCeilingMeterDto),
  firstEventDay: limits.firstEventDay,
})

export const toMyLimitsDto = (limits: readonly ClientLimits[]): MyLimitsDto => ({
  clients: limits.map(toClientLimitsDto),
})

/**
 * The log of a client as its owner may read it: field by field, never a spread of the record.
 *
 * What is left out is the point. The actor's account id is not copied, so an owner is told that
 * "the operator" did something and never which operator; an account subject's id is not copied
 * either. `details` is passed through whole, because the action's allow-list (`auditAction.ts`)
 * already admits nothing but numbers, switches and instants.
 */
const INSTANT_TEXT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

/**
 * What of an entry's `details` an owner may read: numbers, switches, instants and objects of
 * those. The allow-list refuses anything else when an entry is **written**, but a row is read
 * back as it was stored (`AuditRecord` is deliberately looser, so last year's history stays
 * readable), so the owner's door checks again: a string that is not an instant, or an array, is
 * dropped here and never reaches a client, whatever an older allow-list let into the row.
 */
const readableDetails = (details: AuditPage['items'][number]['details']): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(details).flatMap(([key, value]): [string, unknown][] => {
      if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
        return [[key, value]]
      }
      if (typeof value === 'string') return INSTANT_TEXT.test(value) ? [[key, value]] : []
      return typeof value === 'object' && !Array.isArray(value)
        ? [[key, readableDetails(value)]]
        : []
    }),
  )

const toClientAuditEntryDto = (record: AuditPage['items'][number]): ClientAuditEntryDto => ({
  seq: record.seq,
  at: iso(record.at),
  action: record.action,
  actor: {
    kind: record.actor.kind,
    // An integration's name is something the owner can act on; a system label names one of the
    // server's own processes and says nothing to them.
    label: record.actor.kind === 'integration' ? record.actor.label : null,
  },
  subject:
    record.subject.type === 'account'
      ? { type: record.subject.type }
      : { type: record.subject.type, id: record.subject.id },
  details: readableDetails(record.details),
})

export const toClientAuditPageDto = (page: AuditPage): ClientAuditPageDto => ({
  items: page.items.map(toClientAuditEntryDto),
  next: page.next,
})

const toPendingInvitationDto = (invitation: PendingInvitation): PendingInvitationDto => ({
  id: invitation.id,
  email: invitation.email,
  role: invitation.role,
  createdAt: iso(invitation.createdAt),
  expiresAt: iso(invitation.expiresAt),
})

export const toPendingInvitationsDto = (
  invitations: readonly PendingInvitation[],
): PendingInvitationsDto => ({ items: invitations.map(toPendingInvitationDto) })

/**
 * A voice message's recording as its author reads it: the state, the **measured** duration and the
 * line they wrote. Never a digest, a path or a size (spec 25): the phone has no use for them.
 */
const toGuestbookVoiceDto = (voice: GuestbookVoice | null): GuestbookVoiceDto | null =>
  voice === null
    ? null
    : {
        state: voice.state,
        durationMs: voice.durationMs,
        caption: voice.caption?.value ?? null,
      }

/** The same, for the host's console, with the size the card shows. Still no digest and no path. */
const toGuestbookQueueVoiceDto = (voice: GuestbookVoice | null): GuestbookQueueVoiceDto | null =>
  voice === null
    ? null
    : {
        state: voice.state,
        durationMs: voice.durationMs,
        bytes: voice.audioByteSize,
        caption: voice.caption?.value ?? null,
      }

/** A guest's own message: no author (it is theirs), and `canDelete` is the server's verdict. */
export const toGuestbookEntryDto = (
  entry: GuestbookEntry,
  canDelete: boolean,
): GuestbookEntryDto => ({
  id: entry.id,
  text: entry.text?.value ?? null,
  status: entry.status,
  createdAt: entry.createdAt.toISOString(),
  canDelete,
  voice: toGuestbookVoiceDto(entry.voice),
})

/** The host's row: with the author's first name (or `null`) and the decisions that are legal now. */
export const toGuestbookQueueItemDto = (
  entry: GuestbookEntry,
  authorName: string | null,
): GuestbookQueueItemDto => ({
  id: entry.id,
  text: entry.text?.value ?? null,
  authorName,
  status: entry.status,
  createdAt: entry.createdAt.toISOString(),
  // The entity's answer, not the status machine's alone: a voice is never offered `hide`.
  allowedDecisions: entry.allowedDecisions(),
  voice: toGuestbookQueueVoiceDto(entry.voice),
})

/** The answer to writing one: what was stored and whether it was the same message again. */
export const toCreatedGuestbookEntryDto = (
  entry: GuestbookEntry,
  duplicate: boolean,
): CreatedGuestbookEntryDto => ({
  id: entry.id,
  text: entry.text?.value ?? null,
  status: entry.status,
  createdAt: entry.createdAt.toISOString(),
  duplicate,
  voice: toGuestbookVoiceDto(entry.voice),
})

/** What a voice message just sent answers: the entry, the recording `queued`, nothing heard yet. */
export const toCreatedGuestbookVoiceDto = (
  entry: GuestbookEntry,
  duplicate: boolean,
): CreatedGuestbookVoiceDto => ({ entry: toCreatedGuestbookEntryDto(entry, duplicate) })

/** The one field list of the statistics page, so a field cannot reach the wire by accident. */
export const toEventStatsDto = (stats: EventStats): EventStatsResponseDto => ({
  uploads: {
    total: stats.uploadsTotal,
    byQuarter: stats.derived.byQuarter.map((slot): StatsQuarterDto => ({
      start: iso(slot.start),
      count: slot.count,
    })),
  },
  photos: { ...stats.derived.byStatus },
  guests: { ...stats.derived.guests, activeNow: stats.activeNow },
  reactions: {
    total: stats.derived.reactions.total,
    byKind: { ...stats.derived.reactions.byKind },
  },
  topContributors: stats.contributors.top.map((line): StatsContributorDto => ({ ...line })),
  anonymousContributors: { ...stats.contributors.anonymous },
  engagement: stats.engagement === null ? null : ({ ...stats.engagement } satisfies EngagementDto),
})

/**
 * The rehearsal's link (spec 38): the join link of the event, and the key as a query parameter. A path and
 * a query, never a fragment: the page reads it, the box never logs it as a path (`accessLog` redacts the
 * query string of a join link like any credential).
 */
export const toTestSessionDto = (
  started: StartedTestSession,
  context: PresenterContext,
): TestSessionDto => ({
  link: `${joinUrl(context.publicUrl, started.joinCode.value)}?test=${encodeURIComponent(started.token)}`,
  token: started.token,
  expiresAt: started.expiresAt.toISOString(),
})

/** The preparation checklist (spec 38): dates as ISO text, nothing else added. */
export const toPreparationDto = (view: PreparationOverview): PreparationDto => ({
  items: view.items.map((item): PreparationItemDto => ({
    key: item.key,
    state: item.state,
    doneAt: isoOrNull(item.doneAt),
    optional: item.optional,
    group: item.group,
    ...(item.wallSeenAt === undefined ? {} : { wallSeenAt: isoOrNull(item.wallSeenAt) }),
    ...(item.declinedAt === undefined ? {} : { declinedAt: isoOrNull(item.declinedAt) }),
    ...(item.byTemplate === undefined ? {} : { byTemplate: item.byTemplate }),
  })),
  groups: view.groups.map((group): PreparationGroupDto => ({
    key: group.key,
    advisedFrom: isoOrNull(group.advisedFrom),
    advisedNow: group.advisedNow,
  })),
  nextKey: view.nextKey,
  doneCount: view.doneCount,
  requiredCount: view.requiredCount,
  allDone: view.allDone,
  dismissed: view.dismissed,
  collapsed: view.collapsed,
  test: { state: view.test.state, expiresAt: isoOrNull(view.test.expiresAt) },
})

/** The draft as the moderator's page reads it: the tray's ids become the thumbnails the API already serves. */
export const toBookDraftDto = (slug: string, state: BookDraftState): BookDraftDto => ({
  revision: state.draft.revision,
  options: state.draft.options,
  plan: state.draft.plan,
  edits: state.draft.edits,
  acks: state.draft.acks,
  notices: state.draft.notices,
  composedAt: isoOrNull(state.draft.composedAt),
  proof: state.proof,
  tray: {
    photos: state.tray.photoIds.map((id, index) => ({
      id,
      hearts: state.tray.hearts[index] ?? 0,
      thumbUrl: mediaUrl(slug, id, THUMB_VARIANT.photo),
    })),
    total: state.tray.total,
  },
})

/** Copied field by field, like every presenter here. */
export const toEventDateNoticeDto = ({
  willMail,
  reason,
  sendsAt,
}: EventDateNotice): EventDateNoticeDto => ({
  willMail,
  reason,
  sendsAt: sendsAt === null ? null : sendsAt.toISOString(),
})
