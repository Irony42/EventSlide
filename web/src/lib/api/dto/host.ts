// What the host and moderators read and write.
import type {
  AnnouncementKind,
  AnnouncementState,
  EventBrandDto,
  EventLanguage,
  EventRole,
  EventStatus,
  EventThemeDto,
  MediaKind,
  MissionScope,
  ModerationDecision,
  PhotoStatus,
  ReactionCounts,
  WallLayout,
  WallRevealDto,
} from './common'

/**
 * The recording behind a voice message as the host's console reads it (spec 25): the author's view
 * plus the size, for the card.
 */
export interface GuestbookQueueVoiceDto {
  readonly state: 'reserved' | 'queued' | 'running' | 'ready' | 'failed'
  readonly durationMs: number | null
  readonly bytes: number | null
  /** The optional line the guest wrote with it (140 characters): content, never interface. */
  readonly caption: string | null
}
/** One message in the host's reading of the guestbook (spec 01). */
export interface GuestbookQueueItemDto {
  readonly id: string
  /** `null` for a voice message (spec 25), whose words are its recording; a written one always has it. */
  readonly text: string | null
  /** `null` for a guest who gave no name or whose row is gone; the client words that. */
  readonly authorName: string | null
  readonly status: 'pending' | 'published' | 'rejected' | 'hidden'
  readonly createdAt: string
  /** The decisions this message may take now, from the status machine: the buttons the panel shows. */
  readonly allowedDecisions: readonly ModerationDecision[]
  /** The recording of a voice message, `null` for a written one (spec 25). */
  readonly voice: GuestbookQueueVoiceDto | null
}
export interface GuestbookQueueDto {
  readonly items: readonly GuestbookQueueItemDto[]
  /** The whole book's, not the page's: the badge on the panel. */
  readonly pendingCount: number
  /** Recordings still being processed, left out of `items`: "2 messages vocaux en traitement". */
  readonly voiceProcessing: number
  /** The secret is on: no recording may be heard yet, and the card shows no player. */
  readonly voiceSealed: boolean
  /** When the host set the secret to lift (an instant), or `null` for "when the event ends". */
  readonly voiceOpensAtMs: number | null
  /** The server's now, in milliseconds: a countdown never trusts the console's own clock. */
  readonly serverNowMs: number
}
/**
 * One row of `GET /api/events/:slug/moderation`.
 *
 * The server declares the same bytes as `ModerationQueueItemDto` in
 * `src/interface/http/presenters/dto.ts`, and docs/API.md §6 specifies them. Keep the
 * three in step: nothing validates this shape at runtime — the transport asserts it
 * onto whatever JSON arrives — so a field this interface claims and the server does not
 * send is `undefined` on screen while both sides typecheck. That is exactly how the
 * moderation card came to read "par undefined" to a host mid-event.
 *
 * `byteSize` was on this row and is gone: no surface renders it, and a field nobody
 * shows is one more thing for the two declarations to disagree about.
 */
export interface ModerationPhotoDto {
  readonly id: string
  /** The rehearsal's photograph (spec 38): drawn with a "Test" mark and counted nowhere. */
  readonly isTest?: true
  readonly status: PhotoStatus
  readonly thumbUrl: string
  readonly displayUrl: string
  /** Intrinsic size: the grid is laid out before the thumbnails arrive. */
  readonly width: number
  readonly height: number
  /** The text that would be projected with the photo. The host reads it before deciding. */
  readonly caption: string | null
  /** `null` for a guest who chose not to give a name, which is a supported choice. */
  readonly authorName: string | null
  /**
   * The messaging channel the sender came through (spec 27: `telegram`), present only then. The console shows a badge
   * "via Telegram" and nothing else: no identifier of the sender crosses.
   */
  readonly via?: string
  readonly createdAt: string
  /**
   * See `WallItemDto` (wall.ts). A moderator deciding about a clip has to be able to watch
   * it — a poster frame is not a decision about fifteen seconds of video in front of
   * two hundred people.
   */
  readonly kind: MediaKind
  readonly videoUrl: string | null
  readonly durationMs: number | null
  /**
   * The decisions this photo may take now, from the server's status machine. The console
   * shows exactly these buttons and keeps no copy of the rule: a client table drifts, and
   * the click then ends in `photo.illegalTransition`.
   */
  readonly allowedDecisions: readonly ModerationDecision[]
  /**
   * The host's star (spec 08). Optional: a server older than this field omits it, and the
   * console then shows every photo as not starred rather than failing.
   */
  readonly highlighted?: boolean
}
/**
 * The event's photo book (spec 04): `none` when the host never asked for one. Transcribed from
 * `AlbumBookDto` on the server, which the web app cannot import. No guest text: the title and
 * subtitle are the host's own, `failureCode` and `staleReason` are closed lists.
 */
export type AlbumBookDto =
  | {
      readonly status: 'none'
      readonly albumCounts: { readonly photos: number; readonly messages: number }
      readonly offer: {
        readonly maxPhotos: number
        readonly maxMessages: number
        readonly printVersion: boolean
      }
      /** Books the host may still ask for in the rolling day (spec 47). */
      readonly requestsLeftToday: number
      /** The host's draft of the book (spec 47), when there is one. */
      readonly draft: { readonly revision: number; readonly updatedAt: string } | null
    }
  | {
      readonly status: 'queued' | 'running' | 'done' | 'failed' | 'stale'
      /** What the book was asked to be. */
      readonly options: {
        readonly title: string
        readonly subtitle: string
        readonly language: string
        readonly style: AlbumBookStyle
        readonly selection: AlbumBookSelection
        readonly showAuthors: boolean
        readonly showCaptions: boolean
        readonly includeGuestbook: boolean
        readonly printVersion: boolean
        readonly timeZone: string
        /** Spec 46: the design choices, present only once the host made one. */
        readonly cover?:
          'auto' | 'plain' | 'photoFull' | 'cloth' | 'masthead' | 'typeBig' | 'cahier' | 'roll'
        readonly opener?: 'auto' | 'hour' | 'contact' | 'bandeau' | 'glassine' | 'tab' | 'flat'
        readonly endpapers?: 'none' | 'colour' | 'mosaic' | 'pattern'
        readonly guestbook?:
          'auto' | 'postcards' | 'letters' | 'columns' | 'cards' | 'pencil' | 'back'
        readonly timeline?: boolean
        readonly hourFooter?: boolean
        readonly emptyCases?: boolean
        readonly autoRetouch?: boolean
        readonly missions?: boolean
        readonly printPreset?: 'standard' | 'glued' | 'layflat' | 'noBleed'
      }
      readonly requestedAt: string
      readonly doneAt: string | null
      readonly photoCount: number | null
      readonly skippedCount: number | null
      readonly pageCount: number | null
      readonly byteSize: number | null
      /** The photographs the plan kept, once the render has begun. */
      readonly selectedCount: number | null
      /** Books finished for this event so far (spec 47): 0 until the first one. */
      readonly version: number
      /** The draft revision the book was validated from; `null` for an automatic book. */
      readonly fromDraftRevision: number | null
      /** Photographs published since the finished book was made (spec 53, P4); `0` for any other state. */
      readonly publishedSince: number
      readonly messagesSince: number
      /** A finished book: the screen file, and the printer version's two when it was made. */
      readonly files?: {
        readonly screen: { readonly byteSize: number }
        readonly printInterior?: { readonly byteSize: number }
        readonly printCover?: { readonly byteSize: number }
      }
      /** Why a finished book has no printer version although the host asked for one. */
      readonly printSkipped: 'tooManyPages' | 'tooLarge' | null
      readonly expiresAt: string | null
      readonly failureCode: string | null
      readonly staleReason: string | null
      /** The album now, for the form: published photographs (clips left out) and written messages. */
      readonly albumCounts: { readonly photos: number; readonly messages: number }
      /** What the box lets a book be: its ceiling of photographs and whether it offers the printer version. */
      readonly offer: {
        readonly maxPhotos: number
        readonly maxMessages: number
        readonly printVersion: boolean
      }
      /** Books the host may still ask for in the rolling day (spec 47). */
      readonly requestsLeftToday: number
      /** The host's draft of the book (spec 47), when there is one. */
      readonly draft: { readonly revision: number; readonly updatedAt: string } | null
    }
/** The three styles of the photo book (spec 26). */
export type AlbumBookStyle =
  'classique' | 'magazine' | 'souvenir' | 'noir' | 'planche' | 'gazette' | 'collection' | 'riso'
/** Every photograph, or the best ones, to a length (spec 26). */
export type AlbumBookSelection =
  { readonly kind: 'all' } | { readonly kind: 'best'; readonly target: 60 | 120 | 200 }
/**
 * The event's verified archive (spec 22): numbers, instants, the digest of the whole ZIP and closed
 * codes, with the domain's own verdict on whether the album may be deleted without typing the word.
 * Transcribed from `AlbumExportDto` on the server, which the web app cannot import.
 */
export interface AlbumExportDto {
  readonly status: 'queued' | 'running' | 'sealed' | 'stale' | 'failed'
  readonly requestedAt: string
  readonly sealedAt: string | null
  readonly expiresAt: string | null
  readonly entries: number | null
  readonly skipped: number | null
  readonly bytes: number | null
  readonly sha256: string | null
  readonly servedAt: string | null
  readonly staleReason: string | null
  readonly failure: string | null
  readonly canDeleteWithoutConfirmation: boolean
}
/** The best-of panel's read: how many favourites can be exported (spec 08). */
export interface FavouritePhotoDto {
  readonly id: string
  readonly thumbUrl: string
  readonly caption: string | null
}

export interface HighlightsDto {
  readonly count: number
  /** The first favourites, at most 24. Optional: an older server sends the count alone. */
  readonly photos?: readonly FavouritePhotoDto[]
  /** The montage of the favourites; `null` when none was ever asked for. Optional: older server. */
  readonly reel?: ReelDto | null
}
export type ReelStatusDto = 'queued' | 'running' | 'done' | 'failed' | 'stale'
/** The montage's state. The photograph ids never travel: only how many, and how long. */
export interface ReelDto {
  readonly status: ReelStatusDto
  readonly photoCount: number
  readonly durationMs?: number
  readonly byteSize?: number
  readonly failureCode?: string
  readonly updatedAt: string
}
export interface PreselectHighlightsResponse {
  readonly added: number
}
export interface ModerationQueueResponse {
  readonly items: readonly ModerationPhotoDto[]
  /** Across the whole event, not the page in hand. */
  readonly pendingCount: number
  readonly nextCursor: string | null
}
export interface BulkModerationResponse {
  readonly applied: readonly string[]
  readonly skipped: readonly string[]
}
/** `POST …/guestbook/voice/keep-pending` (spec 25): how many ready, pending voices were published. */
export interface KeepPendingVoicesResponse {
  readonly kept: number
}
export interface EventSettingsDto {
  readonly moderation: 'manual' | 'auto'
  readonly allowCaptions: boolean
  readonly allowReactions: boolean
  /**
   * The host's veto over video, and separate from whether the box *can* transcode one:
   * a deployment with no encoder refuses a clip with `clip.transcoderUnavailable`, which
   * is an apology, while this is a decision.
   *
   * It reads `false` for every event stored before clips shipped, which is why the
   * settings form has to carry it: without the checkbox the feature is unreachable on
   * exactly the events it exists for.
   */
  readonly allowClips: boolean
  /** A Telegram group may send its photographs to this event (spec 27). */
  readonly allowTelegram: boolean
  /** The guestbook (spec 01): open for guests, and whether its published messages reach the wall. */
  readonly allowGuestbook: boolean
  /** Guests may save another guest's photograph from the feed (spec 24). */
  readonly allowGuestSave: boolean
  readonly guestbookOnWall: boolean
  /** The "Create your wall" line on the guest pages; it shows only on a box that takes signups. */
  readonly guestSignupInvite: boolean
  /**
   * What the host decides about voice messages (spec 25): off, not sealed, no opening time on an
   * event that predates them. `enabled` only has an effect while `allowGuestbook` is on;
   * `opensAtMs` is an instant in milliseconds, or `null` for "when the event ends".
   */
  readonly guestbookVoice: {
    readonly enabled: boolean
    readonly sealed: boolean
    readonly opensAtMs: number | null
  }
  readonly allowGuestSelfDelete: boolean
  readonly guestSelfDeleteGraceSeconds: number
  readonly retentionDays: number | null
  readonly maxPhotosPerGuest: number | null
  /** The host's own copy: what the picker on the settings form is showing. */
  readonly theme: EventThemeDto
  /** The host's welcome message (spec 03). Optional: a server build that predates it sends none. */
  readonly brand?: EventBrandDto
  /**
   * The language the projected wall speaks (roadmap 1.5). Here and deliberately **not** on
   * `PublicEventDto`: a client that preferred it over a guest's own choice would be doing
   * the single thing this field must never do.
   */
  readonly wallLanguage: EventLanguage
  /** How the wall behaves for every screen (spec 13): `null` is "not chosen". Merged per key. */
  readonly wall: {
    readonly layout: WallLayout | null
    readonly slideIntervalMs: number | null
    readonly mixedEnabled: boolean
    readonly mixedWallSeconds: number
    readonly mixedSlideshowSeconds: number
    readonly souvenirCounter: boolean
    readonly newPhotoSignal: boolean
    readonly freshLane: boolean
    readonly tilt: boolean
    readonly showTime: boolean
    readonly qrVisible: boolean
    readonly qrScale: number
    readonly qrPlacement: 'bottom-end' | 'bottom-start' | 'top-end' | 'top-start'
    readonly qrOnly: boolean
    readonly soundEnabled: boolean
    readonly soundTone: 'bell' | 'chime' | 'drop' | 'pop'
    readonly soundVolume: number
    readonly momentEnabled: boolean
  }
  /** The disposable-camera mode (spec 23), as stored; `at` is an instant. Absent from an older server. */
  readonly reveal?: {
    readonly enabled: boolean
    readonly at: string | null
    readonly film: boolean
  }
}
export interface EventSummaryDto {
  readonly id: string
  readonly slug: string
  readonly name: string
  readonly status: EventStatus
  readonly photoCount: number
  readonly pendingCount: number
  /** The photographs a shared gallery shows: `published` ones only. */
  readonly publishedCount: number
  readonly guestCount: number
  readonly usedBytes: number
  readonly createdAt: string
  /** The printed start, an ISO-8601 instant; absent when the host gave none (spec 42). */
  readonly startsAt?: string
  /** The zone the day of `startsAt` is read in (spec 54); present with it. */
  readonly timeZone?: string
  /** When the doors open by themselves, an ISO-8601 instant; absent when the host set none. */
  readonly scheduledOpenAt?: string
  /**
   * The event's look (spec 42), so each card of the dashboard wears its own ambiance as a preview.
   * `groundUrl` is always `null` here: a card paints no photograph.
   */
  readonly theme: EventThemeDto
  /**
   * What the caller is in this event. The dashboard reads it to leave out the lifecycle buttons
   * a moderator's request would be refused; `eventLifecycle.canManageEvent` and its siblings are a hand-kept
   * transcription of the domain's rule.
   */
  readonly role: EventRole
  /** The client that owns the event is suspended: changes are refused. **Absent** otherwise. */
  readonly suspended?: boolean
}
export interface EventPurgeDto {
  readonly at: string | null
  readonly notice: 14 | 3 | 1 | null
  /** The event's client is being offboarded: the deletion band shows however far the date is. */
  readonly offboarding: boolean
  /**
   * The voice messages the purge would take unheard or undecided, from a week before `at` (0 and 0
   * otherwise): how many are still kept secret, how many wait for a decision.
   */
  readonly voices: PurgeVoicesDto
  /** The server's clock when it answered: `at` is counted down against it, not the machine's. */
  readonly serverNowMs: number
}
export interface PurgeVoicesDto {
  readonly secret: number
  readonly pending: number
}
export interface EventDto extends Omit<
  EventSummaryDto,
  'startsAt' | 'timeZone' | 'scheduledOpenAt' | 'theme'
> {
  readonly joinCode: string
  readonly joinUrl: string
  /**
   * The quota the event's uploads are judged against: the stored one, lowered to the client's
   * ceiling when that is smaller. The host's meter is drawn against this and never against a
   * number the box no longer holds the event to.
   */
  readonly quotaBytes: number
  /** When the live window closes, an ISO-8601 instant. **Absent** when there is none to announce. */
  readonly liveWindowEnd?: string
  /** The client that owns the event is suspended: changes are refused. **Absent** otherwise. */
  readonly suspended?: boolean
  /**
   * When the album will be deleted (an ISO-8601 instant, or `null` when it is not on a clock) and
   * the threshold of the last warning e-mail (14, 3 or 1 day before, or `null`). Says nothing of the
   * operator's hold on the purge. Optional in the type only so that a fixture older than this field
   * still compiles; every host answer carries it.
   */
  readonly purge?: EventPurgeDto
  readonly settings: EventSettingsDto
  readonly startsAt: string | null
  /** Spec 54: the end, the venue's zone, and whether `startsAt` names an hour (`false`: only its day). */
  readonly endsAt: string | null
  readonly timeZone: string | null
  readonly startTimeKnown: boolean
  readonly closedAt: string | null
  /**
   * When the event opens and closes by itself, as ISO-8601 instants, or `null` for
   * "the host does it". Not `startsAt`, which is the printed start of the party and
   * moves nothing.
   */
  readonly scheduledOpenAt: string | null
  readonly scheduledCloseAt: string | null
  /**
   * When a sweep last threw a due instant away because the lifecycle refused it, or
   * `null`. Rendered as a notice on the settings page: the schedule the host set is
   * gone, and this is the only thing that says so. Saving any schedule clears it.
   */
  readonly scheduleDiscardedAt: string | null
  /**
   * The reveal gate at the server's clock (spec 23), for the console's band: `revealed` is the
   * server's word and `serverNowMs` the clock a countdown is anchored on, never the laptop's.
   * `readyCount` is the published photographs the gate holds back (`null` once revealed or with the
   * mode off); the pending ones are `pendingCount`, which stay hidden after the reveal. Absent from
   * an older server: read as an evening with nothing held back.
   */
  readonly reveal?: WallRevealDto
  /**
   * How many guests' replies were written or changed since the caller last looked (spec 30), for the
   * badge of the menu. **The owner's answer only**; absent for a moderator.
   */
  readonly unseenRsvps?: number
}
export interface GuestDto {
  readonly id: string
  readonly displayName: string | null
  readonly joinedAt: string
  readonly lastSeenAt: string
  readonly photoCount: number
  readonly revoked: boolean
}
export interface GuestListResponse {
  readonly items: readonly GuestDto[]
  readonly activeCount: number
}
/**
 * One of the host's prompts on the host's own console (roadmap §2.1).
 *
 * The three numbers are counted over published photographs on every read, never stored —
 * which is what makes them fall again the moment a host takes a photograph down.
 */
export interface MissionDto {
  readonly id: string
  /** As the host typed it. Content, never interface copy: nothing translates it. */
  readonly prompt: string
  readonly scope: MissionScope
  readonly achieved: boolean
  readonly publishedPhotos: number
  readonly completedByGuests: number
}
export interface MissionListResponse {
  readonly items: readonly MissionDto[]
}
/** One announcement as the host's console reads it: the row, and its state at the server's clock. */
export interface AnnouncementDto {
  readonly id: string
  readonly text: string
  readonly kind: AnnouncementKind
  readonly at: string
  readonly durationSeconds: number
  readonly countdownSeconds: number
  /** When a host cut it short (spec 40), or `null`; absent from an older server. */
  readonly endedAt?: string | null
  readonly state: AnnouncementState
}
/** `GET /events/:slug/announcements`: the host's list, with the clock it was derived at. */
export interface AnnouncementListResponse {
  readonly announcements: readonly AnnouncementDto[]
  readonly serverNowMs: number
}
/** What a schedule, an edit and a launch answer. */
export interface AnnouncementResponse {
  readonly announcement: AnnouncementDto
}
/**
 * One group that sends its photographs to the event (spec 27). `title` is the group's title as Telegram showed it when
 * it was linked; `photoCount` counts the media received through it and is never decremented by an erasure. Nothing
 * here identifies a conversation or a sender.
 */
export interface ChannelBindingDto {
  readonly id: string
  readonly channel: string
  readonly title: string
  readonly boundAt: string
  readonly photoCount: number
}
/** `GET /events/:slug/channels`: what the "Groupe Telegram" panel shows. */
export interface ChannelsResponse {
  /** Whether this box has a bot at all (a token is configured and Telegram accepted it). */
  readonly available: boolean
  /** The bot's public handle, to add to the group; `null` when not available. */
  readonly botUsername: string | null
  /** Whether the client's plan includes messaging channels. */
  readonly allowed: boolean
  /**
   * Whether the bot reads every message of its groups (Telegram's privacy mode is off), `null` without a bot. When it
   * does not, it only sees the photographs of the groups it administers, and the panel warns the host.
   */
  readonly readsAllMessages: boolean | null
  readonly bindings: readonly ChannelBindingDto[]
}
/** The console's view: the wall's, plus the mission it names (to say which row is running). */
export interface HostChallengeDto {
  readonly id: string
  readonly missionId: string | null
  readonly prompt: string
  readonly startedAt: string
  readonly endsAt: string
  readonly state: 'running' | 'ended'
  readonly answers: number | null
}
/** `GET /events/:slug/challenge`: the host's console read. */
export interface HostChallengeResponse {
  readonly serverNowMs: number
  readonly challenge: HostChallengeDto | null
  /** Past challenge texts, newest first, at most five: the host's suggestions (spec 18). */
  readonly recent: readonly string[]
}
/**
 * A challenge as a host's launch answers it (spec 10). Instants are ISO 8601, the prompt is the
 * frozen copy. The wall and the phones read a different, smaller shape.
 */
export interface ChallengeDto {
  readonly id: string
  readonly missionId: string | null
  readonly prompt: string
  readonly startedAt: string
  readonly endsAt: string
  readonly state: 'running'
}
export interface ModeratorDto {
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly role: EventRole
  readonly grantedAt: string
}
/**
 * One moderator invitation nobody has accepted yet (`GET /api/events/:slug/moderators/invitations`).
 * It says that the invitation exists, for whom and until when: the link is not kept, so it cannot be shown again.
 */
export interface ModeratorInvitationDto {
  readonly id: string
  readonly email: string
  /** `'mail'`: sent to the address. `'link'`: handed to the host to pass on. */
  readonly delivery: 'mail' | 'link'
  /** What accepting grants. */
  readonly role: 'moderator' | 'cohost'
  readonly createdAt: string
  readonly expiresAt: string
}
/**
 * What `POST /api/events/:slug/moderators` answers, as the server presents it: a 201 saying
 * the invitation exists and when it ends — and, **only when no mail went out**, the link to
 * pass on. It says nothing about whether the address already has an account.
 */
export interface ModeratorInviteResponse {
  readonly status: 'invited'
  readonly expiresAt: string
  readonly link?: string
}
export interface TopPhotoDto {
  readonly photoId: string
  readonly thumbUrl: string
  readonly counts: ReactionCounts
  readonly total: number
}
/** A non-empty 15-minute slot, `start` an ISO instant in UTC. The browser regroups into local hours. */
export interface StatsQuarterDto {
  readonly start: string
  readonly count: number
}
/** One of the ten guests the page names. A first name is content: shown as written. */
export interface StatsContributorDto {
  readonly displayName: string
  readonly photos: number
  readonly reactions: number
}
/** What the after-party counters hold, summed over the days; `since` is the first day counted. */
export interface EngagementDto {
  readonly since: string
  readonly galleryViews: number
  readonly galleryArchiveDownloads: number
  readonly guestSaves: number
}
/**
 * The host statistics page (spec 05). Everything is derived from the album at read time.
 * `photos` means sends, photographs and videos alike. `engagement` is `null` until a first
 * open of the album link or ZIP was counted.
 */
export interface EventStatsResponse {
  readonly uploads: {
    readonly total: number
    readonly byQuarter: readonly StatsQuarterDto[]
  }
  readonly photos: {
    readonly pending: number
    readonly published: number
    readonly rejected: number
    readonly hidden: number
  }
  readonly guests: {
    readonly joined: number
    readonly contributors: number
    readonly revoked: number
    readonly activeNow: number
  }
  readonly reactions: {
    readonly total: number
    readonly byKind: ReactionCounts
  }
  readonly topContributors: readonly StatsContributorDto[]
  readonly anonymousContributors: {
    readonly guests: number
    readonly photos: number
  }
  readonly engagement: EngagementDto | null
}

/**
 * A photograph of the book preview: the renditions the API serves and the words printed with it.
 * Transcribed from `BookPreviewPhotoDto` on the server.
 */
export interface BookPreviewPhotoDto {
  readonly id: string
  readonly width: number
  readonly height: number
  readonly thumbUrl: string
  readonly displayUrl: string
  readonly caption: string | null
  /** What the guest wrote, as written, whatever the host chose to print. Only the draft preview carries it. */
  readonly guestCaption?: string | null
  readonly author: string | null
  readonly mission: string | null
  /** The mission as the book prints it, in the book's language. */
  readonly missionLabel: string | null
  /** The author as the book's credit line ("photo Léa"). */
  readonly authorLabel: string | null
  /** Spec 53, P9: Polaroid prints only: the widths of the author's letters at 1 pt, to lay the name in the margin. */
  readonly nameAdvances?: readonly number[]
  readonly byline: string
  readonly hearts: number
  readonly time: string
  readonly photoNumber: number
  readonly selectionNumber: number
}

/** La Gazette's section opening (spec 53, P14), in millimetres of the 210 mm page. */
export interface BookPreviewLeadDto {
  readonly headline: BookPreviewLeadBoxDto
  readonly dek: BookPreviewLeadBoxDto
  /** The white border around the print, in millimetres. */
  readonly frame: number
  readonly photo: BookPreviewLeadBoxDto | null
  readonly area: BookPreviewLeadBoxDto
  readonly byline: BookPreviewLeadBoxDto | null
  readonly caption: BookPreviewLeadBoxDto | null
  /** The size the caption fits its box at, in points. */
  readonly captionSize: number
  readonly columns:
    | (BookPreviewLeadBoxDto & {
        readonly count: 1 | 2 | 3
        /** The size of the words and of their signatures, in points. */
        readonly size: number
        readonly signatureSize: number
      })
    | null
  readonly words: readonly {
    readonly text: string
    readonly author: string | null
    readonly column: number
    /** The photograph whose caption these words are; absent for a message of the guest book. */
    readonly photoId?: string | undefined
  }[]
}

export interface BookPreviewLeadBoxDto {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** Spec 53, P7: the layout of a `messages` or `quote` page of the plain look: boxes in percent of the page, sizes in points. */
export interface BookPreviewGuestbookPlainDto {
  readonly heading: {
    readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
    readonly size: number
    readonly lineHeight: number
  } | null
  readonly mark: {
    readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
    readonly size: number
    readonly lineHeight: number
  } | null
  readonly align: 'left' | 'center'
  readonly photo: {
    readonly image: {
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
    readonly caption: {
      readonly box: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly size: number
      readonly lineHeight: number
    }
    readonly captionText: string
    readonly print: {
      readonly frame: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly tape: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly tilt: number
    } | null
  } | null
  readonly items: readonly {
    readonly text: {
      readonly box: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly size: number
      readonly lineHeight: number
    }
    readonly author: {
      readonly box: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly size: number
      readonly lineHeight: number
    } | null
    readonly note: {
      readonly frame: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly tape: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly tilt: number
    } | null
  }[]
}

/** One page of the plan; a `wide` one has `span: 2` and runs over a double page. */
/** A photograph of a day page (spec 53, P10). */
export interface BookPreviewDayPhotoDto {
  readonly id: string
  readonly url: string
  readonly width: number
  readonly height: number
  readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
  readonly autoFocal: { readonly x: number; readonly y: number } | null
}

/** Spec 53, P10: a `contents` or `stats` page of the day. Boxes in percent of the page, sizes in points. */
export interface BookPreviewDayDto {
  readonly texts: readonly {
    readonly text: string
    readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
    readonly role: 'title' | 'body' | 'authors'
    readonly size: number
    readonly floor: number
    readonly align: 'left' | 'center' | 'right'
    readonly valign: 'top' | 'middle'
    readonly ink: 'ink' | 'accent'
    readonly chapter?: number
  }[]
  readonly rules: readonly {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly ink: 'ink' | 'accent'
  }[]
  readonly tiles: readonly {
    readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
    readonly photo: BookPreviewDayPhotoDto
  }[]
  readonly photo: BookPreviewDayPhotoDto | null
}

export interface BookPreviewPageDto {
  /** The page's id in a draft (spec 47): only the draft preview names its pages. */
  readonly id?: string | null
  readonly template: string
  readonly span: 1 | 2
  readonly chapter: number | null
  readonly photos: readonly BookPreviewPhotoDto[]
  /** The page writes first names only under its photographs: no caption, mission or hearts. */
  readonly namesOnly?: boolean
  readonly hourFoot: BookPreviewHourFootDto | null
  readonly folio: BookPreviewFolioDto | null
  readonly day?: BookPreviewDayDto | null
  /** Where each photograph sits in this style, in the order of `photos`. */
  readonly slots: readonly {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
    readonly contain: boolean
    readonly hero: boolean
    /** The centre of the crop the host chose (0 to 1); `null`: `autoFocal`. */
    readonly focal?: { readonly x: number; readonly y: number; readonly zoom?: number } | null
    /** Spec 53: the point to crop around without a host's one; `null`: the centre, or a print held whole. */
    readonly autoFocal?: { readonly x: number; readonly y: number } | null
    /** The caption's place, in points of the slot: what the photograph gives up (`room`) and the box it is written in. */
    readonly caption: {
      readonly room: number
      readonly box: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      } | null
      readonly credit: 'joined' | 'below' | 'pen' | null
    }
    /** Spec 53, P9: the photograph and its words on a page of several (Classique, Magazine), in percent of the page. */
    readonly under?: {
      readonly photo: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly caption: {
        readonly text: string
        readonly box: {
          readonly x: number
          readonly y: number
          readonly w: number
          readonly h: number
        }
        readonly size: number
      } | null
      readonly credit: {
        readonly text: string
        readonly box: {
          readonly x: number
          readonly y: number
          readonly w: number
          readonly h: number
        }
        readonly size: number
      } | null
    }
  }[]
  /** The boxes the page's texts are drawn in. */
  readonly boxes: readonly {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
  }[]
  /** La Gazette's section opening; `null` on every other page. */
  readonly lead: BookPreviewLeadDto | null
  /** Spec 53, P18, on a large chapter opening: its boxes (percent of the page), the hours a line each and the credit. */
  readonly opening?: {
    readonly layout: {
      readonly numeral: BookPreviewCoverBoxDto | null
      readonly title: BookPreviewCoverBoxDto
      readonly metaEnd: number
      readonly credit: BookPreviewCoverBoxDto
      readonly italic: 'body' | 'authors'
    }
    readonly meta: readonly string[]
    readonly credit: string | null
  }
  /** Spec 53, P12, on a `bleedPage` and a `bleedSpread`: shown whole or not, and where its words go. */
  readonly hero?: {
    /** Spec 53, P18: the first name is at the foot of the opening this page faces. */
    readonly credited?: boolean
    readonly contain: boolean
    readonly caption: {
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
    readonly author: {
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
  }
  readonly messages: readonly { readonly text: string; readonly author: string | null }[]
  readonly firstMessages: boolean
  /** Spec 49: where each message sits when the guest book is an object (boxes in percent of the page); absent for the plain and Gazette looks. */
  readonly guestbookPlaces?: readonly {
    readonly frame: {
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
    readonly text: {
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
    readonly author: {
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
  }[]
  /** Spec 53, P7: the layout of a `messages` or `quote` page of the plain look: boxes in percent of the page, sizes in points. */
  /** The photograph `guestbookPlain.photo` places. */
  readonly messagePhoto?: BookPreviewPhotoDto
  readonly guestbookPlain?: BookPreviewGuestbookPlainDto
  readonly circled: readonly string[]
  readonly sheet: { readonly plate: string; readonly views: string; readonly hours: string } | null
  readonly empties: readonly {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
    readonly number: number
  }[]
  readonly stickerRange: string | null
  readonly dedication?: { readonly text: string; readonly signature: string } | null
  readonly textPage?: { readonly title: string; readonly text: string } | null
  /** Spec 49: the words of a mission page (`missionOpen`, `missionSheet`); `null` on any other. */
  readonly mission?: {
    readonly kicker: string
    readonly prompt: string | null
    readonly answers: string
    readonly others: string | null
  } | null
  /** Spec 49, an `endpaper`: its face (0, 1 at the front, 2, 3 at the back) and, for a mosaic, its cells (indexes into `endpapers.tileUrls`). */
  readonly endpaper?: { readonly leaf: number; readonly cells: readonly number[] } | null
}

/** Spec 49, PR 5: one shape of the evening's curve, in percent of the cut page (the server lays them out; the preview only draws). */
export type CurveInk =
  | 'ink'
  | 'paper'
  | 'accent'
  | 'accentText'
  | 'accentStrong'
  | 'soft'
  | 'bar'
  | 'peak'
  | 'hole'
  | 'overlap'
export type CurveShape =
  | {
      readonly k: 'rect'
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
      readonly fill: CurveInk | null
      readonly stroke?: CurveInk
      readonly sw?: number
      readonly rot?: number
      readonly r?: number
    }
  | {
      readonly k: 'line'
      readonly x1: number
      readonly y1: number
      readonly x2: number
      readonly y2: number
      readonly stroke: CurveInk
      readonly sw: number
    }
  | {
      readonly k: 'poly'
      readonly points: readonly (readonly [number, number])[]
      readonly fill: CurveInk | null
      readonly stroke: CurveInk | null
      readonly sw: number
      readonly opacity?: number
    }
  | {
      readonly k: 'ellipse'
      readonly cx: number
      readonly cy: number
      readonly rx: number
      readonly ry: number
      readonly stroke: CurveInk
      readonly sw: number
      readonly rot?: number
    }
  | {
      readonly k: 'text'
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
      readonly text: string
      readonly role: 'title' | 'body' | 'authors'
      readonly size: number
      readonly min: number
      readonly color: CurveInk
      readonly align: 'left' | 'center' | 'right'
      readonly kicker?: boolean
      readonly noBreak?: boolean
    }

/** Spec 53, P8: the last page as the photograph of the evening takes it. Boxes in percent of the page. */
export interface BookPreviewClosingDto {
  readonly photo: BookPreviewPhotoDto
  /** Shown whole on paper, rather than cropped to the edges. */
  readonly contain: boolean
  readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
  readonly autoFocal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  readonly foot: { readonly kind: 'shade' | 'paper'; readonly top: number }
  readonly rows: readonly {
    readonly text: string
    readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
    readonly role: 'title' | 'body' | 'authors'
    readonly size: number
    readonly floor: number
    readonly align: 'left' | 'center' | 'right'
  }[]
}

/** Spec 49, PR 5: the hour in the foot of a page, as the PDF sets it. */
export interface BookPreviewHourFootDto {
  readonly text: string
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  readonly size: number
  readonly color: string
  readonly align: 'left' | 'center' | 'right'
  readonly kicker: boolean
}

/** Spec 53, P6: the number and name in the foot of a page, as the PDF sets them. */
export interface BookPreviewFolioDto {
  readonly number: string
  readonly title: string | null
  readonly side: 'left' | 'right'
  readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  readonly size: number
  readonly minSize: number
  readonly gap: number
  readonly numberColor: string
  readonly titleColor: string
}

/** Spec 49, PR 5: the evening's curve, drawn by the preview as the PDF draws it. */
export interface BookPreviewCurveDto {
  readonly unit: 15 | 60
  readonly bars: readonly number[]
  readonly max: number
  readonly peak: number
  readonly ticks: readonly { readonly bar: number; readonly label: string }[]
  readonly title: string
  readonly subtitle: string
  readonly caption: string
  readonly peakCount: string
  readonly peakTime: string
  readonly label: string
  readonly shapes: readonly CurveShape[]
  readonly palette: Readonly<Record<CurveInk, string>>
}

/**
 * The plan a book of the chosen options would have (spec 26), made by the server with the code that
 * makes the PDF. Transcribed from `BookPreviewDto`. Moderators only: it carries guest words.
 */
/** What Riso prints and the inks it is printed in (`BookPreviewRiso` of the use case). */
export interface BookPreviewRisoDto {
  readonly thanks: string
  readonly bye: string
  readonly proof: string
  /** A light theme colour (yellow, amber): its disc is not overprinted on the blue, its shadow is darker. */
  readonly light: boolean
  readonly shadow: string
  readonly overlap: string
}

export interface BookPreviewCoverBoxDto {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

/** Spec 53, P11: the geometry of a front cover whose title, rule and date are one block, in percent of the page. */
export interface BookPreviewFrontCoverDto {
  readonly kind: 'classic' | 'noir' | 'planche'
  readonly photo: BookPreviewCoverBoxDto | null
  readonly title: BookPreviewCoverBoxDto
  readonly titleSize: number
  readonly titleMin: number
  readonly subtitleSize: number
  readonly subtitleMin: number
  readonly strips: readonly BookPreviewCoverBoxDto[]
  readonly frames: readonly BookPreviewCoverBoxDto[]
}

/** A photograph of the roll or of the back cover, with the points it is cropped on, as `cover.focal` and `autoFocal`. */
export interface BookPreviewCoverPhotoDto extends BookPreviewPhotoDto {
  readonly focal?: { readonly x: number; readonly y: number; readonly zoom?: number } | null
  readonly autoFocal?: { readonly x: number; readonly y: number } | null
}

/** The back cover's photograph, and the boxes it moves: the title, or the list or date beside it. */
export interface BookPreviewBackCoverDto {
  readonly photo: BookPreviewCoverPhotoDto
  readonly layout: {
    readonly photo: BookPreviewCoverBoxDto
    readonly title: BookPreviewCoverBoxDto | null
    readonly aside: BookPreviewCoverBoxDto | null
  }
}

/** What La Gazette prints around the plan's figures (`BookPreviewGazette` of the use case). */
export interface BookPreviewGazetteDto {
  readonly name: string
  readonly issue: string
  readonly edition: string
  readonly photos: string
  readonly guests: string
  readonly editions: string | null
  readonly front: string
  readonly standfirst: string
  readonly inIssue: string
  readonly letters: string
  readonly lettersCount: string
  readonly classifieds: string
  readonly ads: readonly string[]
  readonly ours: string
  readonly made: string
  readonly circulation: string
  readonly signoff: string
}

export interface BookPreviewDto {
  readonly style:
    'classique' | 'magazine' | 'souvenir' | 'noir' | 'planche' | 'gazette' | 'collection' | 'riso'
  readonly colours: {
    readonly paper: string
    readonly ink: string
    readonly accent: string
    readonly accentText: string
    readonly accentStrong: string
    readonly accentInk: string
    readonly accentOnGlass: string
    readonly accentOnFilm: string
  }
  /** What the style does to the page. */
  readonly look: {
    readonly fullBleed: boolean
    readonly polaroid: boolean
    readonly mount: 'none' | 'polaroid' | 'corners' | 'frame' | 'whiteFrame' | 'sticker' | 'duotone'
    readonly cover:
      | 'plain'
      | 'photoFull'
      | 'cloth'
      | 'roll'
      | 'masthead'
      | 'flatColour'
      | 'duotone'
      | 'typeBig'
      | 'cahier'
    readonly captionStyle: 'plain' | 'gel' | 'frameNo' | 'byline' | 'stickerNo'
    readonly chapterOpener:
      'centered' | 'glassine' | 'contact' | 'bandeau' | 'series' | 'flat' | 'hour' | 'tab'
    readonly completionPage: boolean
    readonly heroPages?: boolean
    readonly minBodySize: number
    /** Spec 49: what the guest book is drawn as (`plain`, `gazette` or an object). */
    readonly guestbook?: string
  }
  readonly language: string
  /** Spec 49: the endpapers the book asked for; `null` when none. */
  readonly endpapers?: {
    readonly kind: 'colour' | 'pattern' | 'mosaic'
    readonly variant: 0 | 1 | 2
    readonly flat: {
      readonly ground: string
      readonly texture: 'plain' | 'dots' | 'folds'
      readonly mark: string
    }
    readonly ink: string
    readonly tileUrls: readonly string[]
    /** Spec 53: how each of `tileUrls` is cropped to its square, in the same order. */
    readonly tileCrops?: readonly {
      readonly width: number
      readonly height: number
      readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
    }[]
  } | null
  readonly cover: {
    readonly title: string
    readonly subtitle: string
    readonly photo: BookPreviewPhotoDto
    readonly front: BookPreviewFrontCoverDto | null
    readonly roll: readonly BookPreviewCoverPhotoDto[]
    readonly back: BookPreviewBackCoverDto | null
    /** The host's crop of the cover photograph; `null`: `autoFocal`. */
    readonly focal?: { readonly x: number; readonly y: number; readonly zoom?: number } | null
    readonly autoFocal?: { readonly x: number; readonly y: number } | null
  }
  readonly pages: readonly BookPreviewPageDto[]
  readonly pageCount: number
  readonly photoCount: number
  readonly albumPhotos: number
  readonly chapters: readonly {
    readonly index: number
    readonly numeral: string
    readonly hour: string
    readonly title: string
    readonly subtitle: string
    readonly firstPage: number
    /** Whether the book prints the chapter title and subtitle anywhere. */
    readonly printed: { readonly title: boolean; readonly subtitle: boolean }
    readonly brief: readonly string[]
    /** La Gazette's front page: the section's hours and count, without the place. */
    readonly gridSubtitle?: string
    readonly series: string
    readonly stickers: string
  }[]
  readonly contents: readonly { readonly label: string; readonly page: number }[]
  readonly stats: {
    readonly photos: number
    readonly photographers: number
    readonly hearts: number
    readonly messages: number
  }
  readonly texts: {
    readonly contents: string
    readonly statsTitle: string
    readonly statPhotos: string
    readonly statPhotographers: string
    readonly statHearts: string
    readonly statMessages: string
    readonly favourites: string
    readonly guestbook: string
    readonly createdWith: string
    readonly circledNote: string
    readonly emptyCase: string
    readonly collectionComplete: string
    readonly cahier: {
      readonly header: string
      readonly name: string
      readonly subject: string
      readonly year: string
      readonly yearValue: string
    }
    readonly hourSuffix: string
  }
  readonly gazette: BookPreviewGazetteDto | null
  readonly riso: BookPreviewRisoDto | null
  readonly curve: BookPreviewCurveDto | null
  readonly hourFooter: boolean
  readonly completion: { readonly kept: number; readonly total: number; readonly holes: boolean }
  /** Spec 53, P8: the names on the lines the PDF sets them on (sorted, no counts). */
  readonly thanks: {
    readonly heading: string
    readonly headingBox: {
      readonly x: number
      readonly y: number
      readonly w: number
      readonly h: number
    }
    readonly names: readonly string[]
    readonly size: number
    readonly align: 'left' | 'center'
    readonly lines: readonly {
      readonly text: string
      readonly box: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
    }[]
  }
  readonly closingNotes: readonly string[]
  readonly closing: BookPreviewClosingDto | null
  readonly endNote?: {
    readonly text: string
    readonly box: { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  } | null
  /** Where each text comes from, by `proofBook` key; a key absent is automatic. Draft preview only (spec 47). */
  readonly hiddenMissions?: readonly { readonly id: string; readonly prompt: string }[]
  readonly textOrigins?: Readonly<Record<string, 'auto' | 'programme' | 'host'>>
  /** What the measurer says of the host's texts and the captions, by key; a key absent fits. Draft preview only. */
  readonly fits?: {
    readonly texts: Readonly<Record<string, 'ok' | 'smaller' | 'overflow'>>
    readonly captions: Readonly<Record<string, 'ok' | 'smaller' | 'overflow'>>
  }
}

/** One point of the proof of a draft (spec 47, 4.7). Transcribed from `BookProofItem`: ids and numbers, never a guest's words. */
export type BookProofItemDto = {
  /** Stable: the kind and the ids, so a point that changes is a new point and loses its "leave as is". */
  readonly key: string
  readonly kind: string
  readonly pageId?: string
  readonly photoIds?: readonly string[]
  readonly textKey?: string
  readonly count?: number
  /** The resolution, for a photograph that is short of it. */
  readonly dpi?: number
}

/** The proof: red points block the validation, yellow ones may be left as they are. */
export type BookProofDto = {
  readonly block: readonly BookProofItemDto[]
  readonly check: readonly BookProofItemDto[]
  readonly acked: readonly BookProofItemDto[]
  readonly ok: readonly BookProofItemDto[]
  readonly info: readonly BookProofItemDto[]
}

/** A page of the draft's plan: its id (stable across edits) and the photographs it holds, in slot order. */
export type BookDraftPageDto = {
  readonly id: string
  readonly template: string
  readonly slots: readonly { readonly photoId: string }[]
  readonly chapter?: number
}

/** What the host chose, version 2 (the server's `BookOptionsV2`): the draft keeps every field, the editor sends them all back. */
export type BookOptionsV2 = {
  readonly title: string
  readonly subtitle: string
  readonly language: string
  readonly style: AlbumBookStyle
  readonly selection: AlbumBookSelection
  readonly showAuthors: boolean
  readonly showCaptions: boolean
  readonly includeGuestbook: boolean
  readonly printVersion: boolean
  readonly timeZone: string
  /** Spec 46's design choices: absent is the default. A recompose that leaves them out resets them. */
  readonly cover?: string | undefined
  readonly opener?: string | undefined
  readonly endpapers?: string | undefined
  readonly guestbook?: string | undefined
  readonly timeline?: boolean | undefined
  readonly hourFooter?: boolean | undefined
  readonly emptyCases?: boolean | undefined
  /** Spec 48: absent means on. */
  readonly autoRetouch?: boolean | undefined
  readonly missions?: boolean | undefined
  readonly printPreset?: string | undefined
}

/** The draft's plan: its pages. */
export type BookPlan = { readonly pages: readonly BookDraftPageDto[] }

/** The host's own words about a photograph: no caption at all, or theirs in place of the guest's (never a rewrite of it). */
export type BookCaptionEdit =
  { readonly mode: 'hidden' } | { readonly mode: 'own'; readonly text: string }

/** What the host changed by hand on the draft. An absent value is "automatic". */
export type BookEdits = {
  readonly texts: Readonly<Record<string, string>>
  readonly dedication: { readonly text: string; readonly signature: string } | null
  readonly chapters: Readonly<
    Record<number, { readonly title?: string; readonly subtitle?: string }>
  >
  readonly captions: Readonly<Record<string, BookCaptionEdit>>
  readonly coverPhoto: string | null
  readonly focal: Readonly<
    Record<string, { readonly x: number; readonly y: number; readonly zoom?: number }>
  >
  readonly removedPhotos: readonly string[]
  readonly guestbook: { readonly excluded: readonly string[]; readonly quote: string | null }
  readonly textPages: readonly {
    readonly id: string
    readonly chapter: number | null
    readonly title: string
    readonly text: string
  }[]
  readonly hiddenMissions?: readonly string[]
}

/** A point the book itself raises (a page redrawn, a cover reset) and keeps until the host has read it. */
export type BookNotice = {
  readonly key: string
  readonly kind: 'pageRefreshed' | 'coverReset' | 'photoRemoved'
  readonly pageId?: string | undefined
}

/**
 * The host's draft of the book (spec 47), `GET …/book/draft`. Transcribed from `BookDraftDto`: ids, numbers and the host's
 * own words, never a guest's text. Only the parts the editor reads are typed.
 */
export interface BookDraftDto {
  readonly revision: number
  readonly options: BookOptionsV2
  readonly plan: BookPlan
  readonly edits: BookEdits
  readonly acks: readonly string[]
  readonly notices: readonly BookNotice[]
  readonly composedAt: string | null
  readonly proof: BookProofDto
  /** The published photographs the plan does not place, loved first, sixty at a time. */
  readonly tray: {
    readonly photos: readonly {
      readonly id: string
      readonly thumbUrl: string
      /** Its hearts: the tray is sorted by them. */
      readonly hearts: number
    }[]
    readonly total: number
  }
}

/** One operation on a draft, as the editor sends it (the server's `BookEdit` has more: the ones this build never sends are left out). */
export type BookEdit =
  | { readonly op: 'removePhoto'; readonly photoId: string }
  | { readonly op: 'restorePhoto'; readonly photoId: string }
  | {
      readonly op: 'replacePhoto'
      readonly page: string
      readonly slot: number
      readonly photoId: string
    }
  | {
      readonly op: 'swapSlots'
      readonly a: { readonly page: string; readonly slot: number }
      readonly b: { readonly page: string; readonly slot: number }
    }
  | { readonly op: 'setTemplate'; readonly page: string; readonly template: string }
  | { readonly op: 'resetPage'; readonly page: string }
  | { readonly op: 'restoreMission'; readonly missionId: string }
  | { readonly op: 'setCover'; readonly photoId: string | null }
  | {
      readonly op: 'setFocal'
      readonly photoId: string
      readonly focal: { readonly x: number; readonly y: number; readonly zoom?: number } | null
    }
  | {
      readonly op: 'setCaption'
      readonly photoId: string
      readonly caption: BookCaptionEdit | null
    }
  | {
      readonly op: 'setText'
      readonly key: 'title' | 'subtitle' | 'back' | 'thanksTitle' | 'endNote'
      /** `null`: the automatic text again. */
      readonly text: string | null
    }
  | {
      readonly op: 'setChapterText'
      readonly chapter: number
      readonly field: 'title' | 'subtitle'
      readonly text: string | null
      /** Only in an undo the server made: the page that opens the chapter. */
      readonly opening?: string | undefined
    }
  | {
      readonly op: 'setDedication'
      readonly value: { readonly text: string; readonly signature: string } | null
      /** Only in an undo the server made: its blank pages, each with the page it comes before. */
      readonly blanks?: readonly { readonly id: string; readonly before: string }[] | undefined
    }
  | {
      readonly op: 'setTextPage'
      readonly id: string
      readonly title: string
      readonly text: string
    }
  | { readonly op: 'addTextPage'; readonly chapter: number | null }
  | { readonly op: 'deletePage'; readonly page: string }
  | { readonly op: 'setGuestbook'; readonly messageId: string; readonly included: boolean }
  | { readonly op: 'setQuote'; readonly messageId: string | null }
  | { readonly op: 'ackProof'; readonly key: string; readonly acked?: boolean }
  /** What an undo carries back: the server made it, the editor sends it as it came. */
  | { readonly op: 'restore'; readonly [field: string]: unknown }

/** The answer of an operation: the draft at the next revision and the operation that undoes it (redo sends the operation again). */
export interface BookDraftEditDto extends BookDraftDto {
  readonly inverse: BookEdit
}

/** What a change of settings would cost the host's work (the server's `RecomposeReport`). */
export type RecomposeReport = {
  /** The chapters (by their index in the old book) whose titles written by the host are lost. */
  readonly lostChapterTitles: readonly number[]
  /** The pages the host arranged by hand, which are made again. */
  readonly rearrangedPages: number
  /** The plan was kept as it is: only the drawing changes. */
  readonly planKept: boolean
}

/** The answer of a change of settings: the draft as it is (or, with `dryRun`, as it would be) and what it costs. */
export interface BookDraftOptionsDto extends BookDraftDto {
  readonly dryRun: boolean
  readonly report: RecomposeReport
}

/** `GET /api/events/:slug/date/notice` (spec 54): what saving this date would mail. */
export interface EventDateNoticeDto {
  readonly willMail: number
  /** `null` when `willMail` is above 0. */
  readonly reason:
    | 'needsDate'
    | 'noRelay'
    | 'inviteOff'
    | 'cancelled'
    | 'mailsOff'
    | 'unchanged'
    | 'noAddress'
    | 'capReached'
    | 'past'
    | 'tooClose'
    | null
  /** When the mail leaves, if later than two hours after the save; `null` otherwise. */
  readonly sendsAt: string | null
}
