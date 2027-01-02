/**
 * The wire format, mirroring `web/src/lib/api/dto.ts` and specified in docs/API.md.
 *
 * An entity is never serialised directly. The wire format is a contract: returning
 * the entity would make every internal field rename a breaking API change, and would
 * leak whatever the entity happens to hold — storage keys, absolute paths, the
 * uploader's raw EXIF. Note what is absent from every DTO below.
 */

import type { CurveInk, CurveShape } from '../../../domain/book/bookCurveLayout'
import type { BookEdits, BookNotice } from '../../../domain/book/bookDraft'
import type { BookEdit } from '../../../domain/book/bookEditPlan'
import type { BookOptionsV2 } from '../../../domain/book/bookOptionsV2'
import type { BookPlan } from '../../../domain/book/bookPlan'
import type { BookProof } from '../../../domain/book/bookProof'
import type { RecomposeReport } from '../../../domain/book/bookRecompose'
import type { AnnouncementKind } from '../../../domain/announcements/announcementRules'
import type { AnnouncementState } from '../../../domain/announcements/announcementSchedule'
import type { ClipJobStatus } from '../../../domain/clips/clipJobStatus'
import type { EventLanguage } from '../../../domain/events/eventLanguage'
import type { ActivationPeriod } from '../../../domain/site/activationFunnel'
import type { DiagnosticCheckId, DiagnosticState } from '../../../domain/site/diagnostic'
import type { ServerHealthState } from '../../../domain/site/serverHealth'
import type { EventStatus } from '../../../domain/events/eventStatus'
import type {
  ThemeAmbiance,
  ThemeFaces,
  ThemeFonts,
  ThemeFrame,
  ThemeGround,
} from '../../../domain/events/eventTheme'
import type { EventRole } from '../../../domain/events/eventRole'
import type { MissionScope } from '../../../domain/missions/missionScope'
import type { MediaKind } from '../../../domain/photos/mediaKind'
import type { ModerationDecision } from '../../../domain/moderation/moderationDecision'
import type { PhotoStatus } from '../../../domain/photos/photoStatus'
import type {
  NoticeAcknowledgementStatus,
  NoticeAudience,
  NoticePublication,
} from '../../../domain/privacy/privacyNotice'
import type { ReactionKind } from '../../../domain/reactions/reactionKind'
import type { ReactionCounts } from '../../../domain/reactions/reactionTally'
import type { WallLayout } from '../../../domain/slideshow/wallLayout'
import type { SignupMode } from '../../../domain/signups/signupMode'
import type { SlugSuffixMode } from '../../../domain/shared/slug'

/**
 * What a guest may know about an event, before and after joining.
 *
 * The three clip fields are here for one reason: **a refusal has to happen before the
 * bytes do.** A guest on venue Wi-Fi who picks a 200 MB recording and is told `413` after
 * pushing it for four minutes has lost the four minutes and, on a phone that went to
 * sleep halfway, the recording's place in their evening as well. The only way the picker
 * can refuse first is to know the same numbers the route enforces, and the only honest
 * way for it to know them is to be told — a constant compiled into the bundle is a second
 * copy of `MAX_CLIP_BYTES` that no deployment's `.env` can move.
 *
 * `allowClips` is the same argument about the host's switch rather than the box's limits:
 * without it the guest surface would offer a video control that answers
 * `403 event.clipsNotAllowed` after the upload, on exactly the events — the ones that
 * predate the feature — where the persistence fallback reads `false`.
 */
/**
 * How one event looks (roadmap 2.2), as three settled choices rather than as colours.
 *
 * **No colour crosses this wire, and that is the design.** `accentHue` is an angle; the
 * lightness and chroma that turn it into a palette live in `tokens.css`, which is still
 * the only file in the product that declares a colour. A client applies the hue as
 * `--accent-hue` — the one category of custom property the design system lets JavaScript
 * set, beside a duration and a tilt — and the stylesheet does the rest.
 *
 * It travels on three responses because three different surfaces need it and each one
 * learns about its event from a different place: the wall from `GET /wall`, the guest's
 * phone from the join it already performed, the host's console from the event it is
 * editing.
 */
/**
 * What the host says to their guests (spec 03). Content, shown as written and never translated.
 * Beside the theme, and absent from the shared gallery on purpose.
 */
export interface EventBrandDto {
  readonly welcomeMessage: string | null
  /** Where the host's logo is served, or `null`: `/api/events/<slug>/logo/<digest>`. */
  readonly logoUrl: string | null
}

export interface EventThemeDto {
  /** Degrees on the oklch hue circle, 0-359. Validated for legibility server-side. */
  readonly accentHue: number
  readonly fonts: ThemeFonts
  readonly frame: ThemeFrame
  /** The ambiance the guest's phone and the wall wear (docs/adr/0010-event-ambiances.md). */
  readonly ambiance: ThemeAmbiance
  /**
   * The host's own ambiance (ADR 0011), present only when `ambiance` is `custom`: absent from the
   * wire otherwise, never `null`.
   */
  readonly custom?: ThemeCustomDto
  /**
   * Where the host's own photograph of their venue is served, replacing the ambiance's bundled
   * ground; `null` when they have not uploaded one, when the ambiance paints no photograph, and
   * on the shared gallery. A path on this origin that names the photograph's digest, so it
   * changes when the photograph does.
   */
  readonly groundUrl: string | null
}

/** The host's own ambiance as it travels (ADR 0011): two angles' worth of freedom and borrowed faces. */
export interface ThemeCustomDto {
  readonly ground: ThemeGround
  /** Degrees on the oklch hue circle, 0-359. */
  readonly groundHue: number
  readonly faces: ThemeFaces
}

export interface PublicEventDto {
  readonly slug: string
  readonly name: string
  /**
   * The event's printed start (`events.starts_at`, an ISO-8601 instant), so the guest screens can
   * date the evening (spec 42). **Absent** when the host gave none: never `null`, never an empty
   * string. No venue, no address: those belong to the invitation alone.
   */
  readonly startsAt?: string
  /** The zone the day of `startsAt` is read in (spec 54), never the reader's; present with it. */
  readonly timeZone?: string
  readonly allowCaptions: boolean
  readonly allowReactions: boolean
  readonly maxUploadBytes: number
  readonly maxFilesPerUpload: number
  /** The host's switch over video. `false` means: do not offer the control at all. */
  readonly allowClips: boolean
  /** The host's switch over written messages (spec 01). `false` means: do not offer the card. */
  readonly allowGuestbook: boolean
  /** The longest message, in characters, so the phone states a limit the server owns. */
  readonly guestbookMaxLength: number
  /** `MAX_CLIP_BYTES`. Separate from `maxUploadBytes`, which is the photo path's. */
  readonly maxClipBytes: number
  /** `MAX_CLIP_SECONDS`. Seconds, because that is the unit a guest is told about. */
  readonly maxClipSeconds: number
  /**
   * The event's look, so the upload screen is the host's event rather than the product.
   *
   * It rides on the join response because the guest surface has no other way to learn it
   * — there is deliberately no readable "event by slug" — and because a theme that
   * arrived a network round trip later would repaint the screen under a guest's thumb.
   */
  readonly theme: EventThemeDto
  /** The host's own words to their guests (spec 03): content, never translated. */
  readonly brand: EventBrandDto
}

/**
 * What a guest is told happens to a photo before they send one (roadmap §5.1).
 *
 * **Values, not sentences.** The server decides every clause from the event's settings
 * (`src/domain/privacy/privacyNotice.ts`) and the client words them in the guest's
 * language, so a notice cannot say "checked before the screen" on an event that
 * publishes on arrival: there is no field that could carry that sentence independently of
 * the setting that makes it true.
 *
 * This deliberately tells a guest two things `PublicEventDto` does not — the moderation
 * mode, as `publication`, and the retention period. They are exactly what a guest is
 * entitled to know about their own photographs, and they reach them only here, framed as
 * what happens to their photo rather than as the host's settings.
 */
export interface PrivacyNoticeDto {
  /** Opaque. Echoed back when the guest acknowledges, and compared with the one in force. */
  readonly revision: string
  readonly publication: NoticePublication
  /**
   * Who sees a photo, in reading order. A list so a third audience — the shared gallery
   * of roadmap §4.1 — is one more member rather than a new field.
   */
  readonly audiences: readonly NoticeAudience[]
  /** Days after the gallery closes. `null`: nothing deletes the album on its own. */
  readonly retentionDays: number | null
  /** How long a guest may take a photo back themselves. `null`: they cannot. */
  readonly selfRemovalSeconds: number | null
  /**
   * Who hosts the photo: `OPERATOR_NAME` (roadmap G2-17). **Present only when the operator
   * named themselves**, so a self-hosted box answers the notice it always answered and a
   * client has no key to render. It is part of `revision`: a guest who read a notice with no
   * operator is asked to read this one.
   */
  readonly operator?: string
  /**
   * Present (and `true`) only when guests may leave guestbook messages (spec 01): the notice then
   * reads for a message too. Part of `revision` only in that case.
   */
  readonly guestbook?: true
  /**
   * Present (and `true`) only on a disposable-camera evening (spec 23): the guests' photographs
   * are not shown to the other guests and the room until the host reveals them, and the host and
   * the moderators see them as they arrive. The hour is not here: it is the reveal block's.
   */
  readonly reveal?: true
  /** Present only on that evening, with a cap: how many poses a guest has. */
  readonly shotLimit?: number
  /** Present (and `true`) only on that evening with the film look: it exists on screen only. */
  readonly film?: true
  /**
   * Present (and `true`) only when the other guests may save a photo from the feed (spec 24): the
   * notice then says a saved copy cannot be taken back. Part of `revision` only in that case.
   */
  readonly guestSave?: true
  /**
   * Present (and `true`) only when guests may leave voice messages (spec 25): the notice then says
   * who hears them, that the room never does, and that the microphone only runs while recording.
   * Part of `revision` only in that case.
   */
  readonly voice?: true
  /** Present (and `true`) only with `voice`, when the host keeps the voices secret until the end of the evening. */
  readonly voiceSealed?: true
  /**
   * Present only with `voice`, when a guest may take a voice message back themselves: the window in
   * seconds. Absent: they cannot, and the notice says to ask the organiser. Not `selfRemovalSeconds`: a
   * voice is never on a screen, so it can be taken back whatever its status.
   */
  readonly voiceRemovalSeconds?: number
  /**
   * Present only when a messaging channel carries photographs to this event (spec 27), as the channel names (`telegram`):
   * the notice then says they pass through that messenger first. Part of `revision` only in that case.
   */
  readonly channels?: readonly string[]
}

/** A notice and where this device stands with it: every read of the notice answers this. */
export interface PrivacyNoticeStateDto {
  readonly notice: PrivacyNoticeDto
  readonly acknowledgement: NoticeAcknowledgementStatus
}

/**
 * What a phone is told about the event a join code names, **before** it joins
 * (`GET /api/join/:code`). Everything a guest needs to confirm "yes, this is the wedding I am
 * at" and nothing else: this is the lookup an attacker can enumerate, so every field here is a
 * field they get too. No id, no owner, no quota, no counts, no theme.
 */
export interface JoinTargetDto {
  readonly slug: string
  readonly name: string
  /** True whenever this answers at all: the doors are open. */
  readonly acceptsGuests: boolean
  readonly allowCaptions: boolean
  readonly allowReactions: boolean
}

/** The name a guest's photos are now signed with (`PATCH /api/events/:slug/guests/:guestId`). */
export interface RenamedGuestDto {
  readonly guestId: string
  /** As stored, so trimmed and folded: what the wall will print. `null`: no name. */
  readonly displayName: string | null
}

/** What `DELETE /api/events/:slug/guests/me` removed, in the words the phone says it in. */
export interface ErasedContributionDto {
  readonly photos: number
  readonly clips: number
  /** Guestbook messages removed with them (spec 01). */
  readonly messages: number
}

/**
 * The recording behind a voice message, as its **author** reads it (spec 25): where its processing
 * stands and how long it is. The duration is the one measured on the output, `null` until `ready`.
 * Never a hash, a path or a size: the phone has no use for them and a DTO is a contract.
 */
export interface GuestbookVoiceDto {
  readonly state: 'reserved' | 'queued' | 'running' | 'ready' | 'failed'
  readonly durationMs: number | null
  /** The optional line the guest wrote with it (140 characters): content, never interface. */
  readonly caption: string | null
}

/** One of a guest's own guestbook messages (`GET /api/events/:slug/guestbook/mine`). */
export interface GuestbookEntryDto {
  readonly id: string
  /** `null` for a voice message (spec 25), whose words are its recording; a written one always has it. */
  readonly text: string | null
  readonly status: 'pending' | 'published' | 'rejected' | 'hidden'
  readonly createdAt: string
  /** The server's verdict (`GuestbookEntry.deletionVerdict`): the phone never recomputes it. */
  readonly canDelete: boolean
  /** The recording of a voice message, `null` for a written one (spec 25). */
  readonly voice: GuestbookVoiceDto | null
}

export interface MyGuestbookDto {
  readonly items: readonly GuestbookEntryDto[]
  /** Whether a new message would be taken now: the switch, the event's state and the window. */
  readonly accepting: boolean
  /** Whether published messages appear on the wall: said to their authors in the status. */
  readonly onWall: boolean
  /** Whether a voice message would be taken now: the button is shown on this and on nothing else. */
  readonly voiceAvailable: boolean
  /** The longest voice message this box takes, in seconds (`MAX_VOICE_SECONDS`): the phone stops there. */
  readonly voiceMaxSeconds: number
}

/**
 * The recording behind a voice message, as the **host's console** reads it (spec 25): the author's
 * view plus the size, for the card. Only `ready` voices are listed, so `durationMs` is always there
 * on a row; it stays nullable because the shape is the author's.
 */
export interface GuestbookQueueVoiceDto {
  readonly state: 'reserved' | 'queued' | 'running' | 'ready' | 'failed'
  readonly durationMs: number | null
  readonly bytes: number | null
  /** The optional line the guest wrote with it (140 characters): content, never interface. */
  readonly caption: string | null
}

/** One message in the host's reading of the guestbook (`GET /api/events/:slug/guestbook`). */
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

/** What a message just written answers (`POST /api/events/:slug/guestbook`). */
export interface CreatedGuestbookEntryDto {
  readonly id: string
  /** `null` for a voice message (spec 25), whose words are its recording; a written one always has it. */
  readonly text: string | null
  readonly status: 'pending' | 'published' | 'rejected' | 'hidden'
  readonly createdAt: string
  /** True when this was the same message sent a moment ago: nothing new was stored. */
  readonly duplicate: boolean
  /** The recording of a voice message, `null` for a written one (spec 25). */
  readonly voice: GuestbookVoiceDto | null
}

/** What a voice message just sent answers, `202`: the recording is queued, nothing is heard yet. */
export interface CreatedGuestbookVoiceDto {
  readonly entry: CreatedGuestbookEntryDto
}

export interface JoinResponseDto {
  readonly guestId: string
  readonly displayName: string | null
  readonly event: PublicEventDto
  /**
   * Beside the event rather than inside it: the notice is about the event, but whether it
   * has been read is about this device, and the two travel together on every response
   * that carries either.
   */
  readonly privacyNotice: PrivacyNoticeStateDto
}

/**
 * The three fields a clip adds to a row, repeated on each shape that carries them.
 *
 * **Written out rather than inherited from one shared interface**, deliberately.
 * `dtoContract.test.ts` compares each declaration's own members, so an `extends` would
 * hide these fields from it entirely — and hiding them is precisely the wrong outcome
 * while the web app has not been taught to read them: the record that it has not is
 * `UNREAD_BY_CLIENT` in that test, and there is nothing to record if the comparison
 * cannot see the field.
 *
 * Two properties matter, and both are about what an *older* client does with them.
 * `displayUrl` and `thumbUrl` point at the clip's **poster** rather than at a rendition
 * it does not have, so a client that has never heard of video renders a still frame
 * rather than a broken image. And `videoUrl` is `null` for a photograph rather than
 * absent, so nothing has to test for the key's existence.
 */
export interface WallItemDto {
  readonly id: string
  readonly displayUrl: string
  readonly thumbUrl: string
  readonly width: number
  readonly height: number
  readonly caption: string | null
  readonly authorName: string | null
  readonly createdAt: string
  /**
   * This photograph is the first its named sender has on the wall: the projector adds
   * "Première photo de Julie" the first time it shows it. `false` for a clip, for an
   * anonymous sender, for a host's own upload, and on any evening large enough that the
   * wall read was cut short (see `WallPlaylistView.firstFromGuest`).
   */
  readonly firstFromGuest: boolean
  readonly kind: MediaKind
  /** `null` for a photograph. The mp4, which answers `Range` requests. */
  readonly videoUrl: string | null
  /** `null` for a photograph. Milliseconds, measured on the stored file. */
  readonly durationMs: number | null
}

/**
 * What a guest is told about a clip that has no `photos` row yet.
 *
 * It exists because that window is real: between the upload and the transcode there is
 * nothing in the album to show them, and a guest who cannot tell whether it worked sends
 * it again. `photoId` names the row the job will produce and is present whatever the
 * status — it is fixed at staging — so a client can start watching for it immediately.
 */
export interface ClipJobDto {
  readonly clipJobId: string
  readonly status: ClipJobStatus
  readonly photoId: string
  /** The stable code behind a `failed` status; the client picks its French from it. */
  readonly failureCode: string | null
}

export interface WallResponseDto {
  readonly event: {
    readonly slug: string
    readonly name: string
    /** The printed start, an ISO-8601 instant; absent when the host gave none (spec 42). */
    readonly startsAt?: string
    /** The zone the day of `startsAt` is read in (spec 54), never the reader's; present with it. */
    readonly timeZone?: string
  }
  /**
   * Present (`true`) only while the wall is served in **preparation mode** (spec 38): the event is a
   * draft, the room shows a banner and the rehearsal's photograph alone. `acceptsGuests` is `false` then too,
   * without the evening being over.
   */
  readonly preparation?: true
  /**
   * The join code, because the wall doubles as the invitation.
   *
   * Someone arriving at 23:00 has only the screen to read, and the empty state exists
   * to tell the room how to join — so withholding the code here would break the
   * product to protect something the QR code on every table already gives away.
   *
   * It does widen one accepted risk: a leaked display URL now grants upload as well as
   * read. That is recorded in docs/SECURITY.md, and the mitigation is the one a host
   * already has — rotate the code.
   */
  readonly joinCode?: string
  /**
   * The absolute link the QR on the projector encodes, built from `PUBLIC_URL`.
   *
   * Here rather than assembled in the browser, and that is the whole point of the field.
   * The wall used to build it from `window.location.origin`, which is the address *this
   * screen* was opened on — so a projector pointed at `http://mini-pc.local:4300` printed
   * a QR for a hostname no guest's phone can resolve, and one behind a TLS-terminating
   * proxy printed plain `http`, on which the `Secure` guest cookie is never sent. It is
   * the 1.0 QR bug (CLAUDE.md §9 trap 1) with a different five-character mismatch: the
   * code beneath the QR was right and the link inside it was not.
   *
   * `PUBLIC_URL` is already validated as *the* origin a guest can reach this box on, and
   * `joinUrl` already built this same link for the host's own event page. The projector
   * was the one surface printing the QR a guest actually scans, and the one inventing its
   * own answer.
   */
  readonly joinUrl?: string
  /**
   * Whether the room may still be told to send photos: `acceptsGuests(status)`, which is a
   * live event and nothing else.
   *
   * The wall keeps playing after the host closes the event, and until this field the
   * projector could not know: it went on printing the QR and the code, and a guest who
   * scanned them landed on "not open". On a closed event the room draws neither the join
   * card nor the host's missions, which exist to prompt a photo that can no longer be sent.
   * It is `false` on a draft in preparation too, whose empty wall does draw the invitation
   * (see `preparation`). The event's status itself is not sent, because a wall never needed
   * more than these two answers, and an archived event is not served at all.
   */
  readonly acceptsGuests: boolean
  readonly revision: string
  readonly items: readonly WallItemDto[]
  readonly slideIntervalMs: number
  readonly kenBurnsDurationMs: number
  /** The effective layout: the event's choice if it made one, else the default (spec 13). */
  readonly layout: WallLayout
  /**
   * Whether `layout` is the host's choice for the event, so the wall knows to let it beat the
   * ambiance's suggestion (and to let the screen's own `L` and `?layout=` beat it).
   */
  readonly layoutChosen: boolean
  /**
   * The mixed wall's schedule, or `null` when it is off: a wall that has not been asked to
   * alternate says nothing about it. `layout` is the "wall" phase's (the other phase is
   * always `spotlight`).
   */
  readonly mixed: {
    readonly wallMs: number
    readonly slideshowMs: number
    readonly layout: WallLayout
    readonly anchorMs: number
  } | null
  /**
   * The souvenirs visible on the wall (spec 11): the server's total of published photos and clips,
   * not the length of `items`. `null` when neither wall switch below is on. Compared by the wall
   * apart from `revision`: a photo published beyond the window or a take-down moves only this.
   */
  readonly souvenirCount: number | null
  /** The host's switch for the counter « n souvenirs partagés » (spec 11). */
  readonly souvenirCounter: boolean
  /** The reveal gate of a disposable-camera evening and what waits for it (spec 23). */
  readonly reveal: WallRevealDto
  /** The host's switch for the brief « nouvelle photo » signal (spec 11). */
  readonly newPhotoSignal: boolean
  /** Whether a published photo takes the next slide (spec 13). */
  readonly freshLane: boolean
  /** Whether prints lean a few degrees (spec 13). */
  readonly tilt: boolean
  readonly showTime: boolean
  /**
   * The invitation card (spec 14): whether it shows on a populated wall, its scale (0.8 to 1.5, 1
   * is the card as it always was) and its corner. Public like the rest; carries no secret.
   * `qrOnly`: the QR without the prompt, the code and the address beside it.
   */
  readonly joinCard: {
    readonly visible: boolean
    readonly scale: number
    readonly placement: 'bottom-end' | 'bottom-start' | 'top-end' | 'top-start'
    readonly qrOnly: boolean
  }
  /**
   * The sound the wall may play for a new photo (spec 12). Optional, like `theme`, so an older
   * client ignores it. Public: it is what the room hears, and holds nothing sensitive.
   */
  readonly sound?: {
    readonly enabled: boolean
    readonly tone: 'bell' | 'chime' | 'drop' | 'pop'
    readonly volume: number
  }
  /** Whether the ambiance's moment may play on this wall (`wall.momentEnabled`, default true). */
  readonly momentEnabled: boolean
  readonly reactionsEnabled: boolean
  /** Guests may save a photograph from the feed (spec 24); read at the time of the request. */
  readonly guestSaveEnabled: boolean
  /**
   * The host's `guestSignupInvite`, for the guest feed (the projector reads this payload too and **never** renders
   * it). A boolean about the host's own preference: the web adds the box's condition (signup on).
   */
  readonly signupInvite: boolean
  /**
   * The host's prompts and how the room is answering them (roadmap §2.1).
   *
   * On this response rather than on a second request, for the same reason the theme is:
   * a projector runs unattended and every extra fetch is another thing that can be
   * half-applied. It is also what makes the panel current without polling — every signal
   * on the event's channel provokes one refetch of exactly this response.
   *
   * **Empty for the overwhelming majority of events**, which set no prompts at all, and
   * an empty array is what stops the wall drawing a panel.
   */
  readonly missions: readonly WallMissionDto[]
  /**
   * The guestbook, for the room (spec 01): present only when the host switched it on and its
   * messages for the wall, and at least one message is published. Never carries a guest id.
   * The rhythm and each card's duration are the server's, and `revision` does not cover it.
   */
  readonly guestbook?: WallGuestbookDto
  /**
   * What the room is meant to look like.
   *
   * On this response rather than on a second request, because the wall must not paint a
   * frame in the product's colours and then repaint in the host's: a projector that
   * blinks on every reload is a defect two hundred people notice. Arriving here, the
   * theme and the photos it themes are rendered together.
   */
  readonly theme: EventThemeDto
  /** The host's own words to their guests (spec 03): content, never translated. */
  readonly brand: EventBrandDto
  /**
   * The language this screen renders its own words in (roadmap 1.5). On this response for
   * the theme's reason — the projector must not paint one language and repaint in another
   * — and it is the only way the wall can know.
   *
   * Required, not optional, unlike `theme` and `missions`: those were added to a response
   * older clients already parsed, and this one ships with its reader.
   */
  readonly wallLanguage: EventLanguage
  /**
   * The server's clock at this read, in milliseconds (spec 10; spec 09 shares the field): the
   * anchor of every countdown on the wall, so two projectors with different clocks agree.
   */
  readonly serverNowMs: number
  /** The running challenge, or the one that just ended; `null` otherwise (spec 10). */
  readonly challenge: WallChallengeDto | null
  /**
   * The announcements the wall may read now and when to read again (spec 21). **Absent** when the
   * event has none left to come or is not live: a wall that does not use the feature is exactly
   * the wall it was.
   */
  readonly announcements?: WallAnnouncementsDto
  /**
   * What the wall remote control says of this wall (spec 40, ADR 0023). **Always present**, empty
   * (`paused: false`, nothing featured, QR card shown) for an event that is not `live`. Judged at
   * `serverNowMs`: a featuring or a hiding that is over is already `null`, and `featured` is kept only when
   * its photograph is in `items`. No host and no moderator is named, and neither is the pause's start.
   */
  readonly remote: WallRemoteDto
}

export type UploadOutcomeDto =
  | { readonly index: number; readonly status: 'accepted'; readonly photoId: string }
  | { readonly index: number; readonly status: 'duplicate'; readonly photoId: string }
  | { readonly index: number; readonly status: 'rejected'; readonly code: string }

export interface UploadResponseDto {
  readonly results: readonly UploadOutcomeDto[]
}

/** `GET /events/:slug/photos/mine`: the guest's own photos, and whether the event still takes more. */
export interface MyPhotosDto {
  readonly items: readonly GuestPhotoDto[]
  readonly acceptingUploads: boolean
  /**
   * The event's look **now**, so a guest who joined before the host changed it learns of it.
   *
   * The join's copy is a snapshot and the upload screen cannot refetch the event (there is no
   * readable "event by slug"), so this is the read it already makes that can carry the news.
   */
  readonly theme: EventThemeDto
  /** The host's own words to their guests (spec 03): content, never translated. */
  readonly brand: EventBrandDto
  /**
   * The roll (spec 23): how many poses this guest may take and how many the server counts as taken
   * (the count the upload cap itself uses), or `null` when the event has no cap. Read by the guest
   * about themselves only.
   */
  readonly shots: { readonly max: number; readonly taken: number } | null
  /** The reveal gate, as the wall and the gallery carry it. */
  readonly reveal: RevealDto
}

/**
 * The reveal gate of a disposable-camera evening, as every surface reads it (spec 23): **one
 * rule, one shape** (`revealView`). The wall, the guest's phone and the gallery carry the same
 * block, built from the same event and the same instant, so they cannot disagree about whether
 * the evening is shown. The clock is the server's (`serverNowMs`): a client anchors its own
 * countdown on it and never on its own clock.
 */
export interface RevealDto {
  /** The host's switch. `false`: the evening is the one it always was and every other field is moot. */
  readonly enabled: boolean
  /** `isRevealed` at `serverNowMs`: always `true` when the mode is off. */
  readonly revealed: boolean
  /** The hour, as an instant; `null` while the host reveals with the button. */
  readonly atMs: number | null
  readonly serverNowMs: number
  /** The film look on screen: `true` only with the mode on. Never a change to the bytes. */
  readonly film: boolean
}

/** The wall's block: the reveal, and how many published photographs are waiting for it. */
export interface WallRevealDto extends RevealDto {
  /**
   * An aggregate with no author and no name: the published photographs, until the reveal, so the
   * room can wait for them. `null` once revealed or with the mode off.
   */
  readonly readyCount: number | null
}

export interface GuestPhotoDto {
  readonly id: string
  readonly status: PhotoStatus
  readonly thumbUrl: string
  readonly caption: string | null
  readonly createdAt: string
  /**
   * Computed server-side from the grace window and the current status. The client
   * must not re-derive it: two implementations of the same rule drift, and then the
   * button is enabled for an action the server will refuse.
   */
  readonly canDelete: boolean
  /** The mission this was filed under, in the host's words, or `null` for none (or a deleted one). */
  readonly missionPrompt: string | null
  /** Whether this photo answers a timed challenge (spec 18). */
  readonly answeredChallenge: boolean
  /**
   * `status` is `published` but the evening is not revealed yet (spec 23): the phone draws the
   * photograph undeveloped and says it will be developed at the reveal. `status` itself stays
   * exact: the server never lies about what the host decided.
   */
  readonly awaitsReveal: boolean
  /** See {@link WallItemDto}. `thumbUrl` is the poster when this row is a clip. */
  readonly kind: MediaKind
  readonly videoUrl: string | null
  readonly durationMs: number | null
}

export interface ModerationPhotoDto {
  readonly id: string
  readonly status: PhotoStatus
  readonly thumbUrl: string
  readonly displayUrl: string
  readonly width: number
  readonly height: number
  readonly caption: string | null
  readonly authorName: string | null
  readonly byteSize: number
  readonly createdAt: string
  /** See {@link WallItemDto}. A host moderating a clip watches it before deciding. */
  readonly kind: MediaKind
  readonly videoUrl: string | null
  readonly durationMs: number | null
  /** The host's star (spec 08): on the moderation DTOs only, never a guest's, the wall's or the gallery's. */
  readonly highlighted: boolean
}

/** `POST …/guestbook/voice/keep-pending` (spec 25): how many ready, pending voice messages were published. */
export interface KeepPendingVoicesResponseDto {
  readonly kept: number
}

export interface BulkModerationResponseDto {
  readonly applied: readonly string[]
  readonly skipped: readonly string[]
}

export interface EventSettingsDto {
  readonly moderation: 'manual' | 'auto'
  readonly allowCaptions: boolean
  readonly allowReactions: boolean
  /**
   * The host's veto over video, and separate from whether the box *can* transcode one:
   * a deployment with no encoder refuses a clip with `clip.transcoderUnavailable`, which
   * is an apology, while this is a decision.
   */
  readonly allowClips: boolean
  /** The host's switch over a Telegram group sending its photographs (spec 27). */
  readonly allowTelegram: boolean
  /** The host's switch over written guestbook messages (spec 01). */
  readonly allowGuestbook: boolean
  /** The host's switch over saving another guest's photograph from the feed (spec 24). */
  readonly allowGuestSave: boolean
  /** Whether published messages appear on the projected wall (spec 01). */
  readonly guestbookOnWall: boolean
  /** Whether the guest pages invite a guest to open a wall of their own ("Create your wall" line). */
  readonly guestSignupInvite: boolean
  /**
   * What the host decides about voice messages (spec 25), as stored: off, not sealed and no opening
   * time on an event that predates them. `enabled` only has an effect while `allowGuestbook` is on.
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
  /** The host's own words to their guests (spec 03): content, never translated. */
  readonly brand: EventBrandDto
  /**
   * The language the projected wall speaks (roadmap 1.5). On the host's settings response
   * and **not** on `PublicEventDto`: putting it on the join response would invite a client
   * to prefer it over the guest's own choice, the single thing this field must never do.
   */
  readonly wallLanguage: EventLanguage
  /**
   * How the wall behaves for every screen (spec 13), as stored: `null` is "not chosen for the
   * event". The settings page and the wall's panel read and write this group.
   */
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
  /**
   * The reveal gate of the disposable-camera mode (spec 23), as stored: the hour is an instant
   * (`null` while the host reveals with the button). Partial on the way in (`PATCH`), whole here.
   */
  readonly reveal: {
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
  /** The photographs a shared gallery shows: `published` ones only (rejected and hidden are not). */
  readonly publishedCount: number
  readonly guestCount: number
  readonly usedBytes: number
  readonly createdAt: string
  /** The printed start, an ISO-8601 instant; absent when the host gave none (spec 42). */
  readonly startsAt?: string
  /** The zone the day of `startsAt` is read in (spec 54), never the reader's; present with it. */
  readonly timeZone?: string
  /** When the doors open by themselves, an ISO-8601 instant; absent when the host set none. */
  readonly scheduledOpenAt?: string
  /**
   * The event's look (spec 42), so each card of the dashboard wears its own ambiance as a preview.
   * The same value the guest screens already receive; `groundUrl` is always `null` here, because a
   * card paints no photograph.
   */
  readonly theme: EventThemeDto
  /**
   * `true` while the client that owns the event is suspended (roadmap §10.7): a member still reads
   * the event and every change is refused `403 client.suspended`. **Absent** otherwise.
   */
  readonly suspended?: boolean
  /**
   * What the caller is **in this event**: the one fact the dashboard needs to leave out the
   * lifecycle buttons a moderator's request would be refused (`403`). Whether a role may do a
   * thing stays the domain's call (`can(role, capability)`; `owner`, `cohost` or `moderator`); the console holds a hand-kept transcription of
   * that rule (`web/src/lib/eventLifecycle.ts`), which states the domain test's facts.
   */
  readonly role: EventRole
}

export interface EventPurgeDto {
  readonly at: string | null
  readonly notice: 14 | 3 | 1 | null
  /**
   * The event's client is being offboarded: the band says so from the first day, however far the
   * date is (a grace period may be a year).
   */
  readonly offboarding: boolean
  /**
   * The voice messages the purge would take unheard or undecided, in the **last week** before `at`
   * and `{ secret: 0, pending: 0 }` otherwise (spec 25): how many published recordings are still
   * kept secret, and how many wait for a decision and so will not be in the album.
   */
  readonly voices: PurgeVoicesDto
  /**
   * The server's clock when it answered, in milliseconds: what `at` is to be counted down against, so
   * a phone with a wrong clock does not lie about the day the album goes (the same field the timed
   * challenge carries).
   */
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
  /** Built from PUBLIC_URL here, so the QR code and the printed card cannot disagree. */
  readonly joinUrl: string
  /**
   * The quota the event's uploads are **judged against**: the number it was created with,
   * lowered to its client's `max_event_quota_bytes` when that is smaller (G2-16 / P3-17). The
   * host's meter is drawn against this and not against the stored number, which an operator
   * can have made a promise the box no longer keeps. Equal to the stored quota for an event with
   * no client, so a box that has none answers exactly as it always did.
   */
  readonly quotaBytes: number
  /**
   * When the event's live window closes (`opened_at + max_live_days`, an ISO-8601 instant), so
   * the host sees the end of it before the sweep acts. **Absent**, never `null`, for an event
   * with no window to announce: no client, no `max_live_days`, or one that has not opened yet.
   */
  readonly liveWindowEnd?: string
  /**
   * `true` while the client that owns the event is suspended (roadmap §10.7): a member still reads
   * the event and every change is refused `403 client.suspended`. **Absent** otherwise.
   */
  readonly suspended?: boolean
  /**
   * When the album will be deleted, and the last warning its owners were sent (spec 22). Never on a
   * guest's answer and never on the wall's: a host's own page only. `at` is an ISO-8601 instant, the
   * date the retention sweep acts on, or `null` when the album is not on a clock (a live event, or
   * one kept until a person deletes it); `notice` is the threshold of the last e-mail, 14, 3 or 1
   * day(s) before, or `null`. It says **nothing** of the operator's hold on the purge: a hold is
   * invisible to a host, who may be the person concerned. Optional in the type only so that a
   * fixture older than this field still compiles; every host answer carries it.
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
   * "the host does it". Distinct from `startsAt`, which is the printed start of the
   * party and moves nothing.
   */
  readonly scheduledOpenAt: string | null
  readonly scheduledCloseAt: string | null
  /**
   * When a sweep last threw a due instant away because the lifecycle refused it, or
   * `null`. The console shows it as a notice: the schedule the host set is gone, and
   * this is the only thing that says so. Saving any schedule clears it.
   */
  readonly scheduleDiscardedAt: string | null
  /**
   * The reveal gate at the server's clock (spec 23), for the console's band: the same block as the
   * wall's, with `readyCount` the published photographs held back (`null` once revealed or with the
   * mode off). The pending ones are `pendingCount`, which stay hidden after the reveal.
   */
  readonly reveal: WallRevealDto
  /**
   * How many guests' replies were written or changed since the caller last looked (spec 30), for the
   * badge of the event menu. **The owner's answer only**: absent for a moderator, who cannot read the
   * replies, and never on a guest's or the wall's answer.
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

export interface GuestListResponseDto {
  readonly items: readonly GuestDto[]
  readonly activeCount: number
}

export interface ModeratorDto {
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly role: EventRole
  readonly grantedAt: string
}

/**
 * The answer to an invitation (docs/API.md, `POST /api/events/:slug/moderators`): that it was
 * written, and until when it works — and, **only when no mail went out**, the link for the
 * inviter to pass on.
 *
 * What is deliberately absent, and was the whole of the 2.x answer: whether an account was
 * created, and its id. They said whether the address was already on the box, to whoever typed
 * it. The answer is now the same for an address that has an account and one that has not, and
 * `link` is a fact about the box and its relay, never about the address.
 */
export interface InvitationIssuedDto {
  readonly status: 'invited'
  readonly expiresAt: string
  readonly link?: string
}

/**
 * One moderator invitation that has not been accepted yet (`GET /api/events/:slug/moderators/invitations`):
 * that it exists, for whom, how it travelled and when it ends. Never the link, which the box does not keep.
 */
export interface ModeratorInvitationDto {
  readonly id: string
  readonly email: string
  readonly delivery: 'mail' | 'link'
  /** What accepting grants. Only an owner writes or withdraws a `cohost` one. */
  readonly role: 'moderator' | 'cohost'
  readonly createdAt: string
  readonly expiresAt: string
}

/**
 * What a link would do, for the page that asks its holder to accept: the purpose, the target's
 * name and when it ends. Nothing about the inviter, the address, or whether the address has an
 * account (`previewInvitation` says why).
 */
export interface InvitationPreviewDto {
  readonly kind: 'event' | 'client'
  readonly role: 'moderator' | 'cohost' | 'owner' | 'member'
  readonly targetName: string
  readonly expiresAt: string
  /**
   * The terms accepting agrees to (G2-20), **present only on a box that asks for them**: a
   * self-hosted box answers the four keys it always did, byte for byte. `url` is an https
   * address or a path on this site, and `version` is what the audit entry will say.
   */
  readonly terms?: { readonly url: string; readonly version: string }
}

/**
 * What was accepted and where the person lands: for an event its slug, which the page opens.
 * **No address and no account id**: the person who accepted has them, and a response that
 * carried the address would tell whoever holds a link whose mailbox it was.
 */
export interface InvitationAcceptedDto {
  readonly status: 'accepted'
  readonly kind: 'event' | 'client'
  readonly role: 'moderator' | 'cohost' | 'owner' | 'member'
  readonly targetName: string
  readonly eventSlug: string | null
}

export interface SessionUserDto {
  readonly userId: string
  readonly email: string
  readonly displayName: string | null
  readonly mustChangePassword: boolean
}

/**
 * Who `GET /api/auth/me` says is signed in: the identity the login answered with, plus the
 * one fact the account menu will need and a login cannot know it will need.
 *
 * `canOperateSite` is the account's **authority over the box** (`siteRole === 'operator'`,
 * read from storage on this request) — not whether the operator's console exists on this
 * instance. That is `features.siteAdmin` on `GET /api/about`, and the console entry the SPA
 * will offer (G2-15) needs both to be true. It grants nothing: `/api/site` is behind `requireOperator`
 * whatever this says.
 */
export interface CurrentUserDto extends SessionUserDto {
  readonly canOperateSite: boolean
  /** Where the account stands with the second factor (G2-13 / P3-15). */
  readonly secondFactor: SecondFactorStatusDto
  /**
   * The console's guided tours this account was already shown (`'eventPage'`), so the console
   * does not offer them by itself again, on this device or another. Grants nothing.
   */
  readonly toursSeen: readonly string[]
}

/**
 * What the console needs to decide between "carry on", "enrol", and "enter your code" — and
 * nothing it could use to attack the factor.
 *
 * - `available`: this box has a key, so an operator can enrol and a code can be checked.
 * - `enrolled`: the account has a confirmed authenticator.
 * - `verified`: **this session** has passed the second factor.
 * - `required`: this account must have, before `/api/site` answers: the box requires it of
 *   operators and the account is one. A console that sees `required && !verified` routes to
 *   the enrolment when `!enrolled`, and to the code prompt otherwise.
 */
export interface SecondFactorStatusDto {
  readonly available: boolean
  readonly enrolled: boolean
  readonly verified: boolean
  readonly required: boolean
}

/**
 * `POST /api/auth/login` for an account that has an authenticator: the password was right and
 * **no session was started**. The caller asks for a code and sends it to
 * `POST /api/auth/login/2fa`. Deliberately no identity in it.
 */
export interface SecondFactorRequiredDto {
  readonly secondFactorRequired: true
}

/**
 * `POST /api/auth/2fa/enroll`: the secret, once, in the two forms an authenticator takes it.
 * The URI carries the secret too — treat both as the secret they are (`no-store`).
 */
export interface TotpEnrolmentDto {
  readonly otpauthUri: string
  readonly secret: string
}

/** Recovery codes, shown once as `K7QM-2XTR-9PHD-4VNB`: only their digests are kept. */
export interface RecoveryCodesDto {
  readonly recoveryCodes: readonly string[]
}

export type SessionResponseDto =
  | { readonly authenticated: true; readonly user: CurrentUserDto }
  | { readonly authenticated: false }

export interface ReactionsResponseDto {
  readonly counts: ReactionCounts
  readonly mine: readonly ReactionKind[]
}

export interface TopPhotoDto {
  readonly photoId: string
  readonly thumbUrl: string
  readonly counts: ReactionCounts
  readonly total: number
}

// ------------------------------------------- moderation routes --

/**
 * One row of the moderation queue, as `web/src/lib/api/dto.ts` declares it and
 * docs/API.md §6 specifies it. The two declarations describe the same bytes.
 *
 * This row once carried the domain's four-column `QueueItem` projection and a
 * `hasCaption` boolean, on the argument that a caption "has to be read before
 * publishing" — which is the argument *against* a boolean: a badge saying text exists
 * is precisely what does not let the host read it. The moderator's job is to decide
 * what goes on a wall in front of a room, and the caption, the sender and the photo's
 * proportions are what that decision is made of. The console rendered all three from a
 * row that carried none of them, so a host moderating a real event read "par undefined"
 * and "undefined × undefined pixels" on every card.
 *
 * Note what is still absent. This row goes to a moderator rather than to the room, so
 * it may say more than a {@link WallItemDto} — but no content hash, storage key or
 * absolute path appears here, and `byteSize` is not on it because nothing renders it.
 */
export interface ModerationQueueItemDto {
  readonly id: string
  readonly status: PhotoStatus
  readonly thumbUrl: string
  readonly displayUrl: string
  /** Intrinsic size, so the grid does not reflow as thumbnails arrive over venue Wi-Fi. */
  readonly width: number
  readonly height: number
  /** The text that would be projected with the photo, not a badge saying there is one. */
  readonly caption: string | null
  /** `null` for an anonymous guest or a host's own upload; the client words that. */
  readonly authorName: string | null
  /**
   * The messaging channel the sender came through (spec 27: `telegram`), present only then. The console shows a badge
   * "via Telegram" and nothing else: no identifier of the sender crosses.
   */
  readonly via?: string
  readonly createdAt: string
  /**
   * See {@link WallItemDto}. A moderator deciding about a clip has to be able to watch
   * it — a poster frame is not a decision about fifteen seconds of video.
   */
  readonly kind: MediaKind
  readonly videoUrl: string | null
  readonly durationMs: number | null
  /**
   * The decisions this photo may take **now**, derived server-side from the status machine
   * (`allowedDecisionsFrom`). The console offers exactly these buttons: a client that kept
   * its own copy of the machine would offer "retirer de l'écran" on a photo that is not on
   * the screen and answer `photo.illegalTransition` to the click.
   */
  readonly allowedDecisions: readonly ModerationDecision[]
  /** The host's star (spec 08). */
  readonly highlighted: boolean
  /** The rehearsal's photograph (spec 38): drawn with a "Test" mark. Absent for every other. */
  readonly isTest?: true
}

export interface ModerationQueuePageDto {
  readonly items: readonly ModerationQueueItemDto[]
  /**
   * Across the whole event, not the page in hand: a badge that shrank to the page size
   * the moment the host applied a limit would under-report the work left.
   */
  readonly pendingCount: number
  readonly nextCursor: string | null
}

/** The admin gallery: the same photos as the queue, without the queue's ordering. */
export interface PhotoListResponseDto {
  readonly items: readonly ModerationPhotoDto[]
  readonly nextCursor: string | null
}

export interface TopPhotosResponseDto {
  readonly items: readonly TopPhotoDto[]
}

/**
 * One of the host's prompts, on the host's own console (roadmap 2.1).
 *
 * The three numbers are what a host at a laptop mid-evening actually wants: has anybody
 * answered this at all, how many photographs, how many different guests. None of them is
 * stored — they are counted over published photographs on every read, which is what makes
 * them fall again the moment a host takes a photograph down.
 *
 * What is absent is the list of photographs. A mission's photographs are ordinary
 * photographs and are already in the queue and the gallery; naming them here would be
 * the second gallery 2.1 says not to build.
 */
export interface MissionDto {
  readonly id: string
  /** As the host typed it. Content, never interface copy: nothing translates it. */
  readonly prompt: string
  readonly scope: MissionScope
  /** Has the room answered it at all? See `isAchieved`. */
  readonly achieved: boolean
  readonly publishedPhotos: number
  readonly completedByGuests: number
}

/**
 * A timed photo challenge as a host's launch answers it (spec 10). Instants are ISO 8601, the
 * prompt is the frozen copy. The wall and the phones read a different, smaller shape (PR 2).
 */
export interface ChallengeDto {
  readonly id: string
  readonly missionId: string | null
  readonly prompt: string
  readonly startedAt: string
  readonly endsAt: string
  readonly state: 'running'
}

export interface MissionListResponseDto {
  readonly items: readonly MissionDto[]
}

/**
 * One row of the guest's checklist.
 *
 * Deliberately narrower than {@link MissionDto}, and the omissions are the design.
 * `publishedPhotos` and `completedByGuests` are not here: a guest needs to know whether
 * there is still something for them to do, and a count of what everybody else has done
 * is a scoreboard. Section 7 of the roadmap rules out social features between guests,
 * and the cheapest way to build one by accident is to ship the numbers and let a screen
 * find a use for them.
 *
 * `scope` stays because it is what explains a ticked row the guest did not tick: "la
 * première danse" is answered once, by somebody, for everybody.
 */
export interface GuestMissionDto {
  readonly id: string
  readonly prompt: string
  readonly scope: MissionScope
  /** Whether this guest still has something to do about this prompt. */
  readonly done: boolean
}

/**
 * The timed challenge as a phone reads it (spec 10). No count of answers: a guest has no use for
 * a scoreboard (roadmap §7). `state` is the server's word; the phone only counts `endsAt` down,
 * against the `serverNowMs` of the same response.
 */
export interface GuestChallengeDto {
  readonly id: string
  /** The mission to preselect, or `null` if it has just been deleted. */
  readonly missionId: string | null
  /** The frozen copy of the prompt: content, never translated. */
  readonly prompt: string
  readonly endsAt: string
  readonly state: 'running' | 'ended'
}

export interface GuestMissionListResponseDto {
  readonly items: readonly GuestMissionDto[]
  /** The server's clock at this read, in milliseconds (spec 10; the same field as the wall's). */
  readonly serverNowMs: number
  /** `null` when no challenge runs or one ended more than twenty seconds ago. */
  readonly challenge: GuestChallengeDto | null
}

/**
 * The timed challenge as the wall reads it (spec 10): the frozen prompt, two instants, a state,
 * and **a count of published answers once it is over** (`null` while it runs, or when nobody
 * answered). No name, no guest id, no photograph.
 */
export interface WallChallengeDto {
  readonly id: string
  readonly prompt: string
  readonly startedAt: string
  readonly endsAt: string
  readonly state: 'running' | 'ended'
  readonly answers: number | null
}

/**
 * One scheduled announcement as the wall reads it (spec 21): the text (content, never translated),
 * its kind, the moment it appears and two integers. The phase is the wall's to derive from the
 * clock, so no state is sent.
 */
export interface WallAnnouncementDto {
  readonly id: string
  readonly text: string
  readonly kind: AnnouncementKind
  readonly at: string
  readonly durationSeconds: number
  readonly countdownSeconds: number
  /** When a host cut it short (spec 40), or `null`: the wall derives `over` from it. */
  readonly endedAt: string | null
}

/** The announcements whose text the wall may be given, and the server instant to read again at. */
export interface WallAnnouncementsDto {
  readonly items: readonly WallAnnouncementDto[]
  readonly nextReadAtMs: number
}

/** One announcement as the host's console reads it: the row, and its state at the server's clock. */
export interface AnnouncementDto {
  readonly id: string
  readonly text: string
  readonly kind: AnnouncementKind
  readonly at: string
  readonly durationSeconds: number
  readonly countdownSeconds: number
  /** When a host cut it short (spec 40), or `null`. */
  readonly endedAt: string | null
  readonly state: AnnouncementState
}

/** `remote` of `GET /events/:slug/wall` (spec 40): what every projector obeys. */
export interface WallRemoteDto {
  readonly paused: boolean
  /** The featured photograph: which one, and the instant it ends (ISO, the server's clock). */
  readonly featured: { readonly photoId: string; readonly until: string } | null
  /** The instant the hidden QR card comes back (ISO), or `null` when it is shown. */
  readonly qrHiddenUntil: string | null
  /** The host's moment while it plays ('tournee', 'maries'...): kind and its instants (ISO, the server's clock). */
  readonly moment: {
    readonly kind: string
    readonly startedAt: string
    readonly until: string
  } | null
}

/**
 * `GET`, `PUT` and `DELETE` of `/events/:slug/wall-remote[/pause|/featured|/qr]` (spec 40): the state as the host's
 * remote is shown it, at `serverNowMs`. `pausedAt` says since when (the pause has no expiry);
 * `featured` is `null` once its photograph is no longer on the wall.
 */
export interface WallRemoteResponseDto extends WallRemoteDto {
  readonly pausedAt: string | null
  readonly serverNowMs: number
  /** Open walls of the event now (spec 40, 2.8): a count of live wall streams, not a record. */
  readonly screens: number
  /**
   * The button the remote may show: the host's moment of this event's ambiance and its length in seconds;
   * `null` when moments are off for the event or the ambiance has no moment of the host's to launch.
   */
  readonly momentOffer: { readonly kind: string; readonly lengthSeconds: number } | null
}

/**
 * One group that sends its photographs to the event (spec 27). `title` is the host's own label for the group as
 * Telegram showed it; `photoCount` is how many media came through, never decremented by an erasure. Nothing here
 * identifies a conversation or a sender: no reference, no key, no name.
 */
export interface ChannelBindingDto {
  readonly id: string
  readonly channel: string
  readonly title: string
  readonly boundAt: string
  readonly photoCount: number
}

/** `GET /events/:slug/channels`: what the "Groupe Telegram" panel shows. */
export interface ChannelsResponseDto {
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

/** `GET /events/:slug/announcements`: the host's list, with the clock it was derived at. */
export interface AnnouncementListResponseDto {
  readonly announcements: readonly AnnouncementDto[]
  readonly serverNowMs: number
}

/** What a schedule, an edit and a launch answer. */
export interface AnnouncementResponseDto {
  readonly announcement: AnnouncementDto
}

/**
 * The host's reading of the event's guest invitation (spec 29). `configured` is `false` until the
 * host first saves or switches it on: the content is then all `null`, there is no link yet, and
 * `defaultTitle` and `defaultStartsAt` (the event's own name and date) are what the form starts
 * from. `url` is the absolute link, present as soon as a row exists, switched on or not.
 */
/** One practical block of an invitation (spec 33): `title` for `other` only, `url` an `https://` link or `null`. */
export interface PracticalInfoDto {
  readonly kind: 'dress' | 'stay' | 'travel' | 'kids' | 'gifts' | 'other'
  readonly title: string | null
  readonly text: string
  readonly url: string | null
}

/**
 * A moment of the replies' form (spec 30, lot 4) and its programme (spec 33): `day` counts from the
 * invitation's first day (absent on that day), `time` is `HH:MM` in its zone, `place` a venue's name.
 */
export interface RsvpMomentDto {
  readonly id: string
  readonly label: string
  readonly day?: number
  readonly time?: string
  readonly place?: string
}

/** `GET /api/i/:token/address`: the address a host keeps for guests who answer "yes" or "maybe" (spec 33). */
export interface GuestInviteAddressDto {
  readonly address: string | null
}

/** One course of the event's menu (spec 52): a label ('' when none) and its dishes. */
export interface MenuCourseDto {
  readonly label: string
  readonly dishes: readonly string[]
}

/** `GET|PUT /api/events/:slug/menu` (spec 52): the host's menu, `showOnInvite` included. */
export interface EventMenuDto {
  readonly courses: readonly MenuCourseDto[]
  readonly showOnInvite: boolean
}

export interface EventMenuResponseDto {
  readonly menu: EventMenuDto
}

export interface GuestInviteDto {
  readonly configured: boolean
  readonly enabled: boolean
  readonly url: string | null
  readonly title: string | null
  readonly startsAt: string | null
  readonly startTimeKnown: boolean
  readonly endsAt: string | null
  readonly timeZone: string | null
  readonly venueName: string | null
  readonly address: string | null
  readonly message: string | null
  readonly language: string
  readonly practicalInfo: readonly PracticalInfoDto[]
  readonly addressAfterReply: boolean
  readonly defaultTitle: string
  readonly defaultStartsAt: string | null
}

/** The event's look without its venue photograph: see {@link GuestInvitePageDto.theme}. */
export type GuestInviteThemeDto = Omit<EventThemeDto, 'groundUrl'>

/**
 * `GET /api/i/:token`: what the invitation's public page shows (spec 29). The state is the
 * server's and the page never recomputes it. `address` and `message` are **absent** once the event
 * is `over`; `joinUrl` (a path, `/join/<code>`) is present **only** while `joinable`; `logoUrl`
 * (a path) only when the event has a logo.
 */
export interface GuestInvitePageDto {
  /** The host's `guestSignupInvite`; the web adds the box's own condition (signup on). */
  readonly signupInvite: boolean
  /** Whether and how the guest may answer (spec 30); with `state: 'off'` the page shows no block. */
  readonly rsvp: GuestRsvpPageDto
  readonly state: 'upcoming' | 'joinable' | 'over' | 'cancelled'
  readonly title: string
  readonly when: {
    readonly startsAt: string
    /** `false`: `startsAt` only names the day, and no hour is to be shown. */
    readonly startTimeKnown: boolean
    readonly endsAt: string | null
    readonly timeZone: string
  }
  readonly venueName: string | null
  readonly address?: string | null
  /** Present, `true`, when the address is kept for guests who answer "yes" or "maybe" (spec 33). */
  readonly addressHidden?: true
  readonly message?: string | null
  /** The host's practical blocks (spec 33); absent once `over`. */
  readonly practicalInfo?: readonly PracticalInfoDto[]
  /** The host's menu (spec 52); absent once `over` or `cancelled`, when the host hid it, and when there is none. */
  readonly menu?: readonly MenuCourseDto[]
  readonly language: string
  /** The event's accent hue, 0 to 359 (the same as `theme.accentHue`). */
  readonly accentHue: number
  /**
   * The event's look (spec 42): ambiance, accent, fonts, frame and, for a `custom` ambiance, its
   * block: what the page needs to wear the ambiance. **No `groundUrl`, on purpose**: the host's venue
   * photograph is served under a path that contains the event's slug, which a page reached by a
   * token must never reveal. The page shows the ambiance's bundled ground, or none.
   */
  readonly theme: GuestInviteThemeDto
  readonly logoUrl?: string
  readonly joinUrl?: string
}

/** Why a cancel or restore writes to nobody (spec 45). */
export type GuestInviteNoMailReasonDto =
  'noAddress' | 'mailsOff' | 'inviteOff' | 'noRelay' | 'noStart' | 'begun' | 'noneTold' | 'unknown'

/**
 * `GET /events/:slug/guest-invite/cancellation` (spec 45): whether the party is cancelled and how many guests the next act
 * (cancel, or restore) writes to by e-mail. A number: never an address.
 */
export interface GuestInviteCancellationDto {
  readonly cancelled: boolean
  /** Whether the party can still be cancelled: `false` for a closed event. */
  readonly cancellable: boolean
  readonly willMail: number
  /** Why nobody will be written to when `willMail` is 0 (`null` otherwise): the dialog says it. */
  readonly reason: GuestInviteNoMailReasonDto | null
}

/** What every host route of the guest invitation answers. */
export interface GuestInviteResponseDto {
  readonly guestInvite: GuestInviteDto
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
export interface HostChallengeResponseDto {
  readonly serverNowMs: number
  readonly challenge: HostChallengeDto | null
  /** The texts of the event's past challenges, newest first, at most five (spec 18). */
  readonly recent: readonly string[]
}

/**
 * One prompt as the room sees it.
 *
 * `completedByGuests` is on this shape and not on the guest's for a reason that is about
 * what each screen draws rather than about who may know what: the wall renders a
 * per-guest prompt as a number because a tick would be wrong for something two hundred
 * people can each answer, and it renders a once-for-the-evening prompt as a tick. That
 * is the only place `scope` changes a pixel.
 *
 * There is no "answered at" here and therefore nothing a wall could use to celebrate a
 * completion for three seconds and then stop — see `WallMissionStanding` for why that
 * was declined.
 */
export interface WallGuestbookMessageDto {
  readonly id: string
  readonly text: string
  /** `null` for a guest who gave no name or whose row is gone. */
  readonly authorName: string | null
  readonly displayMs: number
}

export interface WallGuestbookDto {
  /** A message card comes up after this many photographs. */
  readonly everyNth: number
  readonly messages: readonly WallGuestbookMessageDto[]
}

export interface WallMissionDto {
  readonly id: string
  readonly prompt: string
  readonly scope: MissionScope
  readonly achieved: boolean
  readonly completedByGuests: number
}

// ----------------------------------------------------------- shared gallery --

/**
 * The event's shared gallery link as its owner sees it (roadmap §4.1).
 *
 * **No URL.** Only the token's digest is stored, so the console cannot show the address a
 * second time; it is on {@link ShareLinkCreatedDto}, once, and nowhere else. `available`
 * is what a guest opening it right now would get — computed by the rule the gallery
 * itself asks, so the console and a phone cannot disagree.
 */
export interface ShareLinkDto {
  readonly id: string
  readonly createdAt: string
  readonly expiresAt: string
  readonly hasPassword: boolean
  readonly available: boolean
}

/** `GET /events/:slug/share-link`: the current link, or `null` when there is none. */
export interface ShareLinkResponseDto {
  readonly link: ShareLinkDto | null
  /**
   * The mail of the link to the guests (spec 45, G7), numbers only: how many guests the next link would be mailed to
   * (`audience`, 0 when the box would write to nobody) and how the round of the current link stands.
   */
  readonly guestMail: { readonly audience: number; readonly round: AlbumMailRoundDto | null }
}

/**
 * How the guests' mail of the current link stands: the guests attempted (`planned`; while it is in flight, the guests it
 * writes to), the mails the relay took, the guests it did not leave for (the day's budget, a ceiling or the relay), and
 * whether the round is over.
 */
export interface AlbumMailRoundDto {
  readonly planned: number
  readonly sent: number
  readonly unsent: number
  readonly done: boolean
}

/** `GET /events/:slug/share-link/mail`: the round alone, what a page polls while the mails leave. */
export interface AlbumMailRoundResponseDto {
  readonly round: AlbumMailRoundDto | null
}

/** `POST /events/:slug/share-link`: the new link, and its address — the only time it exists. */
export interface ShareLinkCreatedDto {
  readonly link: ShareLinkDto
  readonly url: string
  /**
   * Present when the host asked to mail the guests: how many the mails are leaving for, and whether the plan failed (the
   * link exists all the same, and nobody is written to).
   */
  readonly guestMail?: { readonly sending: number; readonly degraded: boolean }
}

/**
 * `GET /gallery/:token`: what a guest opening the link is shown above the grid.
 *
 * Nothing here is sent before the password: a locked link answers `401` with no body but
 * the error, so a forwarded link does not even disclose whose wedding it is. That holds for
 * `startsAt` as for the name (spec 42): it exists on the open album's answer only.
 */
export interface GalleryDto {
  /** Content: the host's own words, shown exactly as typed. */
  readonly eventName: string
  /** The printed start, an ISO-8601 instant; absent when the host gave none (spec 42). */
  readonly startsAt?: string
  /** The zone the day of `startsAt` is read in (spec 54), never the reader's; present with it. */
  readonly timeZone?: string
  /** The event's look, so the guest's own phone wears the accent it chose. */
  readonly theme: EventThemeDto
  readonly photoCount: number
  readonly expiresAt: string
  /** The whole album as a ZIP. Signed, and good for an hour. */
  readonly archiveUrl: string
  /** Before the reveal the link opens and the grid is empty: the page says when (spec 23). */
  readonly reveal: RevealDto
  /** The host's `guestSignupInvite`; the web adds the box's own condition (signup on). */
  readonly signupInvite: boolean
}

/** One tile of the gallery's grid, with the three signed URLs a viewer needs. */
export interface GalleryPhotoDto {
  readonly id: string
  readonly kind: MediaKind
  readonly width: number
  readonly height: number
  /** Content, as the guest typed it; `null` when there is none. */
  readonly caption: string | null
  readonly previewUrl: string
  readonly viewUrl: string
  readonly downloadUrl: string
}

/** `GET /gallery/:token/photos`: one page, and the sealed cursor to the next. */
export interface GalleryPageDto {
  readonly items: readonly GalleryPhotoDto[]
  readonly nextCursor: string | null
  readonly reveal: RevealDto
}

/**
 * `GET /api/me/mail-preferences` (spec 32): the account's two switches and whether they mean anything on
 * this box (`available`: the mailer delivers and `HOST_MAIL_NOTICES` is not `off`).
 */
export interface MailPreferencesDto {
  /** The guests' replies (the calendar notices and the daily summary the owner ticks per event). */
  readonly rsvp: boolean
  /** The life of the account's events (an archive, a book or a film ready, the party over, the wall closing). */
  readonly event: boolean
  readonly available: boolean
}

/**
 * What a box can and cannot do, as the SPA reads it without probing for it.
 *
 * Additive on purpose: the instance-information endpoint grows one flag per capability
 * that a client would otherwise have to discover by trying (forgot-password, e-mail
 * invitations, content reports), and a client that does not know a flag ignores it.
 */
export interface AboutFeaturesDto {
  /**
   * `SITE_ADMIN=on` (docs/ROADMAP.md §10.9): the operator's namespace `/api/site` is
   * mounted. It is what the SPA reads instead of probing a path that answers 401 in one
   * mode and 404 in the other.
   */
  readonly siteAdmin: boolean
  /**
   * The box can mail a password-reset link (`SMTP_URL` is set). The sign-in page offers
   * "forgot your password?" only when this is `true`; with no relay the route answers
   * `404 feature.unavailable`, because a reset link shown on the screen of whoever typed an
   * address would be an account takeover. Always present, so a client reads `false` rather
   * than guessing from absence.
   */
  readonly forgotPassword: boolean
  /**
   * Self-service signup (spec 31): `off` (the default; the routes answer `404`), `review` (the
   * operator validates each account) or `open` (the account opens when the address is confirmed). The
   * sign-in page offers "Create an account" unless it is `off`. Always present.
   */
  readonly signup: SignupMode
  /**
   * The box writes the follow-up mails to its hosts (spec 32, ADR 0019): it can deliver mail
   * (`SMTP_URL` and `MAIL_FROM`) **and** `HOST_MAIL_NOTICES` is not `off`. The account page offers its two
   * "E-mails" switches, and an event's page the daily summary, only when this is `true`. Always present.
   */
  readonly hostMail: boolean
  /**
   * The box writes to the guests who gave an address (spec 45, ADR 0030): it can deliver mail (`SMTP_URL` and
   * `MAIL_FROM`) **and** `GUEST_MAILS` is `on`. The invitation's page offers its optional address field only when this
   * is `true`. Always present; a client that cannot read it treats it as `false`.
   */
  readonly guestMail: boolean
  /**
   * `ALLOW_CUSTOM_SLUGS` (P4-09 / D-14): a host may type the event's address. When `false`, a create
   * that sends a `slug` is refused with `400 event.customSlugNotAllowed`, so the creation form does not
   * offer the field at all. Always present.
   */
  readonly customSlugs: boolean
  /**
   * `EVENT_SLUG_SUFFIX` (P4-09 / D-14): `none` (an address derived from the name is the bare folded
   * name) or `random` (six random characters are always appended to it). The creation form's preview
   * says so rather than promise an address the box will not give. Always present.
   */
  readonly slugSuffix: SlugSuffixMode
}

/**
 * The operator's optional links, present **only when set** (roadmap G4-02): an instance
 * that asks for nothing answers `{}`, so a client has no key to render and a self-hosted
 * box says nothing about money. Additive, like `features`: a client ignores a key it does
 * not know.
 *
 * Neither link is a condition of anything. A donation buys no counterpart — no tier, no
 * badge, no priority — so there is no field here that could say who gave.
 */
export interface AboutLinksDto {
  /** `LEGAL_TERMS_URL`: the terms of use. An https address or a path on this site. */
  readonly terms?: string
  /** `LEGAL_PRIVACY_URL`: the privacy policy. An https address or a path on this site. */
  readonly privacy?: string
  /** `LEGAL_NOTICE_URL`: the legal notice. An https address or a path on this site. */
  readonly legalNotice?: string
  /** `SUPPORT_URL`: help for a host. An https address or a path on this site. */
  readonly support?: string
  /** `REPORT_URL`: where to report a piece of content (DSA art. 16). Same kinds of address. */
  readonly report?: string
  /** `DONATION_URL`: where to support the project. An https address. */
  readonly donate?: string
  /** `BUDGET_URL`: the public ledger the donations are accounted in. An https address. */
  readonly budget?: string
}

/**
 * Who runs this box (roadmap G2-17 / P3-18), present **only when the operator named
 * themselves**: a self-hosted box has no one to name and answers without the key.
 */
export interface AboutOperatorDto {
  /** `OPERATOR_NAME`. Plain text, never markup. */
  readonly name: string
  /** `OPERATOR_CONTACT_EMAIL`. Present only when set, and never without a `name`. */
  readonly contactEmail?: string
}

/**
 * `GET /api/about` — what this box is, and where its source is (roadmap G1-04 / P1-05).
 *
 * **`sourceUrl` is the AGPL section 13 offer.** A user of a network service is entitled
 * to the corresponding source of the version they are talking to, and this is the
 * address, machine-readable. There is no configuration that omits it and no flag that
 * hides it: the operator can say *where* the source is, never that there is none.
 */
export interface AboutDto {
  readonly name: string
  readonly version: string
  readonly license: 'AGPL-3.0-only'
  readonly sourceUrl: string
  /** Who runs the box. Absent until the operator names themselves; see {@link AboutOperatorDto}. */
  readonly operator?: AboutOperatorDto
  /** Operator links. Empty until the box has any to offer; see {@link AboutLinksDto}. */
  readonly links: AboutLinksDto
  readonly features: AboutFeaturesDto
}

/**
 * `GET /api/site/client-defaults` (free plan G2-18): the ceilings a client is created with
 * when the operator names none, which the console pre-fills its provisioning form with.
 *
 * **Seven of a client's nine ceilings**, the ones `NEW_CLIENT_*` can set: `liveAllowed` has no
 * default (a new client is allowed to open) and `periodStartedAt` is the day of provisioning,
 * supplied by the server. `null` is "no ceiling", which is every value on a box that set none.
 */
export interface ClientDefaultsDto {
  readonly ceilings: {
    readonly maxEvents: number | null
    readonly maxEventsPerPeriod: number | null
    readonly maxTotalBytes: number | null
    readonly maxEventQuotaBytes: number | null
    readonly maxRetentionDays: number | null
    readonly maxLiveDays: number | null
    readonly clipsAllowed: boolean
    readonly booksAllowed: boolean
    readonly channelsAllowed: boolean
  }
}

// ----------------------------------------------------------------- client space --

/**
 * The nine ceilings of a client, as the client reads them in its own space
 * (`GET /api/me/limits`, G2-16 / P3-17). `null` is "no ceiling". Copied field by field by
 * `toClientLimitsDto`: a field the domain grows later reaches a client only when somebody
 * decides it should.
 */
export interface CeilingsDto {
  readonly maxEvents: number | null
  readonly maxTotalBytes: number | null
  readonly maxEventQuotaBytes: number | null
  readonly maxRetentionDays: number | null
  readonly clipsAllowed: boolean
  readonly booksAllowed: boolean
  readonly channelsAllowed: boolean
  readonly liveAllowed: boolean
  readonly maxLiveDays: number | null
  readonly maxEventsPerPeriod: number | null
  readonly periodStartedAt: string | null
}

export type CeilingLevelDto = 'ok' | 'warning' | 'reached'

/** One ceiling that has a bound, against what the client has used of it. */
export interface CeilingMeterDto {
  readonly kind: 'events' | 'eventsPerPeriod' | 'storage'
  readonly used: number
  readonly max: number
  /** `warning` from 90 per cent, `reached` at 100: decided by the server, once. */
  readonly level: CeilingLevelDto
}

/** What a client has used against its ceilings. */
export interface ClientUsageDto {
  readonly events: number
  readonly eventsCreatedInPeriod: number
  /** The figure the byte ceiling is judged against, clips still queued included. */
  readonly usedBytes: number
}

export interface ClientLimitsDto {
  readonly id: string
  readonly name: string
  /** What the caller is in this client. */
  readonly role: 'owner' | 'member'
  /** Frozen by the operator: reading and exporting still work, writing does not. */
  readonly suspended: boolean
  readonly ceilings: CeilingsDto
  readonly usage: ClientUsageDto
  readonly meters: readonly CeilingMeterDto[]
  /** `YYYY-MM-DD`: the date given at signup, offered to an owner who has no evening yet; else `null`. */
  readonly firstEventDay: string | null
}

/** `GET /api/me/limits`: the caller's own clients and nobody else's. */
export interface MyLimitsDto {
  readonly clients: readonly ClientLimitsDto[]
}

/**
 * One line of the log of a client, as its owner reads it (`GET /api/client/audit`).
 *
 * **No account is named.** `actor` says what kind of actor did it and, for an integration, its
 * label; never the id of the operator or of the member behind it. `subject.id` is present for
 * a client and an invitation, which the owner can match against their own list, and **absent**
 * for an account, whose id means nothing to its reader and identifies a person.
 */
export interface ClientAuditEntryDto {
  readonly seq: number
  readonly at: string
  readonly action: string
  readonly actor: {
    readonly kind: 'operator' | 'member' | 'system' | 'integration'
    readonly label: string | null
  }
  readonly subject: { readonly type: string; readonly id?: string }
  /** Numbers, switches and instants: what the action's allow-list admits, and nothing typed. */
  readonly details: Readonly<Record<string, unknown>>
}

export interface ClientAuditPageDto {
  readonly items: readonly ClientAuditEntryDto[]
  /** The `before` of the next page, or `null` when this was the last one. */
  readonly next: number | null
}

export interface PendingInvitationDto {
  readonly id: string
  readonly email: string
  readonly role: 'owner' | 'member'
  readonly createdAt: string
  readonly expiresAt: string
}

export interface PendingInvitationsDto {
  readonly items: readonly PendingInvitationDto[]
}

// ------------------------------------------------------------ the operator's namespace --
//
// `/api/site` (G2-14 / P3-13). **Server-side declarations only**, until the console (G2-15) reads
// them: nothing in `web/` consumes these yet, so `dtoContract.test.ts` has no client shape to pair
// them with. What they may contain is decided upstream, by the closed field vocabulary of
// `domain/site/siteOverviewRows.ts`, and each is written field by field in
// `siteOverviewPresenter.ts`, never spread from a row.

/** One client of the box: a name, ceilings and sizes. Never an event, a member or a photograph. */
export interface SiteClientDto {
  readonly id: string
  readonly name: string
  /**
   * The occasion the person gave on the signup form that opened this client, while that request is
   * kept (30 days after the account opened); `null` otherwise.
   */
  readonly signupNote: string | null
  readonly createdAt: string
  readonly suspendedAt: string | null
  readonly purgeAfter: string | null
  readonly ceilings: CeilingsDto
  readonly eventsCreatedInPeriod: number
  readonly usage: {
    readonly eventCount: number
    readonly liveEventCount: number
    readonly memberCount: number
    readonly usedBytes: number
    /** When the newest photograph (or transcoded clip) in the client's albums arrived; `null` when none. */
    readonly lastPhotoAt: string | null
  }
}

export interface SiteClientPageDto {
  readonly items: readonly SiteClientDto[]
  /** The `after` of the next page, or `null` when this was the last one. */
  readonly next: string | null
}

/**
 * An event as the takedown screens read it (launch review S5; `/api/site/events/lookup` and
 * `/api/site/events/:eventId`): ids, a lifecycle status and two instants. **No name, no slug, no
 * join code**: the operator is told which event a report names, never what it is called.
 */
export interface SiteEventStateDto {
  readonly id: string
  readonly clientId: string | null
  readonly status: string
  readonly createdAt: string
  readonly takenDownAt: string | null
  readonly purgeHeldAt: string | null
}

/** `GET /api/site/events/lookup`: at most twenty events. */
export interface SiteEventLookupDto {
  readonly items: readonly SiteEventStateDto[]
}

/** A photograph named by its id: which event holds it and whether it is down. Nothing else. */
export interface SitePhotoStateDto {
  readonly id: string
  readonly eventId: string
  readonly takenDownAt: string | null
}

/** A guestbook message named by its id: which event holds it and whether it is down. Never its text. */
export interface SiteGuestbookStateDto {
  readonly id: string
  readonly eventId: string
  readonly takenDownAt: string | null
}

/** One event of a client, as shapes and sizes: no name, no slug, no join code, no photograph. */
export interface SiteEventDto {
  readonly id: string
  readonly status: string
  readonly createdAt: string
  readonly startsAt: string | null
  readonly openedAt: string | null
  readonly closedAt: string | null
  readonly quotaBytes: number
  readonly usedBytes: number
  readonly photoCount: number
}

/** The seven languages of the interface, the keys of a count per language. */
export type SiteLocaleCountsDto = Readonly<
  Record<'fr' | 'en' | 'de' | 'es' | 'it' | 'nl' | 'pt', number>
>

/** One event's figures on a client's stats page: counts, one closed language, a rhythm of counts. */
export interface SiteEventStatsDto {
  readonly eventId: string
  readonly clips: number
  readonly guests: number
  readonly senders: number
  readonly reactions: number
  readonly peakPerMinute: number
  readonly invitationLanguage: keyof SiteLocaleCountsDto | null
  readonly rhythmStart: string | null
  readonly rhythm: readonly number[]
}

/**
 * `GET /api/site/clients/:clientId/stats`: one client's figures, counts only (docs/API.md §1, spec 44).
 * `guestLocales` is `null` while no guest language is counted; `rhythm` is sends per 15-minute slot
 * from `rhythmStart`.
 */
export interface SiteClientStatsDto {
  readonly totals: {
    readonly photos: number
    readonly hostPhotos: number
    readonly clips: number
    readonly hostClips: number
    readonly clipDurationMs: number
    readonly guests: number
    readonly telegramGuests: number
    readonly senders: number
    readonly reactions: number
    readonly guestLocales: SiteLocaleCountsDto | null
  }
  readonly events: readonly SiteEventStatsDto[]
}

export interface SiteEventPageDto {
  readonly items: readonly SiteEventDto[]
  readonly next: string | null
}

/** One account: how it is recognised and what it may do. Never its hash, never its display name. */
export interface SiteAccountDto {
  readonly id: string
  readonly email: string
  readonly siteRole: 'none' | 'operator'
  readonly createdAt: string
  readonly lastLoginAt: string | null
  readonly disabledAt: string | null
  readonly mustChangePassword: boolean
  readonly ownedEventCount: number
  readonly clients: readonly { readonly clientId: string; readonly role: 'owner' | 'member' }[]
  /** The version of the terms the account last accepted, and when: the proof. `null` if none. */
  readonly termsVersion: string | null
  readonly termsAcceptedAt: string | null
}

export interface SiteAccountPageDto {
  readonly items: readonly SiteAccountDto[]
  readonly next: string | null
}

/**
 * `GET /api/site/activation`: the operator's activation funnel, counts only (docs/API.md §1, roadmap §10.4).
 * No id, name or address is in it; the two blocks count different things (accounts, events).
 */
export interface SiteActivationDto {
  readonly period: ActivationPeriod
  /** ISO start of the period; `null` for all time. */
  readonly since: string | null
  /** ISO instant the counts were taken. */
  readonly asOf: string
  /** Guest photographs that make an evening finished. */
  readonly finishedMinPhotos: number
  readonly accounts: { readonly created: number; readonly withEvent: number }
  readonly events: {
    readonly created: number
    readonly withGuestPhoto: number
    readonly finished: number
    readonly shared: number
  }
}

/** A response object as it goes on the wire: every instant an ISO string. */
export type Wire<T> = T extends Date
  ? string
  : T extends readonly (infer U)[]
    ? readonly Wire<U>[]
    : T extends object
      ? { readonly [K in keyof T]: Wire<T[K]> }
      : T

/** The seven languages the app is written in, as the statistics count them. */
export type StatsLocale = 'fr' | 'en' | 'de' | 'es' | 'it' | 'nl' | 'pt'
export type StatsLocaleCounts = Readonly<Record<StatsLocale, number>>
export type StatsChangeDirection = 'up' | 'down' | 'same'
export type StatsSignupStatus =
  'unconfirmed' | 'pending' | 'approving' | 'approved' | 'refused' | 'expired'

/** How a figure moved against the period of the same length before. `percent` is `null` from zero. */
export interface StatsChangeDto {
  readonly previous: number
  readonly percent: number | null
  readonly direction: StatsChangeDirection
}

export interface StatsSizeBucketDto {
  readonly bucket: string
  readonly events: number
}

/**
 * `GET /api/site/stats`: the operator's statistics of the instance over a period (spec 44, section 4). Counts,
 * sizes and instants only, in the closed vocabulary of `SITE_STATS_SHAPE`: no label, no id, no name. Written
 * out, and no comment inside the bodies, so that `dtoContract.test.ts` compares it with the web's; the presenter
 * checks it against the domain's `SiteStats`.
 */
export interface SiteStatsDto {
  readonly period: ActivationPeriod
  readonly since: string | null
  readonly asOf: string
  readonly finishedMinPhotos: number
  readonly activity: {
    readonly photos: number
    readonly clips: number
    readonly clipSeconds: number
    readonly guestsArrived: number
    readonly guestsChannel: number
    readonly senders: number
    readonly reactions: number
    readonly eventsHeld: number
    readonly medianPhotosPerEvent: number | null
    readonly bytesReceived: number
    readonly averagePhotoBytes: number | null
    readonly averageClipBytes: number | null
    readonly highlighted: number
    readonly changes: {
      readonly photos: StatsChangeDto
      readonly clips: StatsChangeDto
      readonly guestsArrived: StatsChangeDto
      readonly senders: StatsChangeDto
      readonly reactions: StatsChangeDto
      readonly eventsHeld: StatsChangeDto
      readonly bytesReceived: StatsChangeDto
    } | null
  }
  readonly daily: readonly {
    readonly day: string
    readonly photos: number
    readonly clips: number
  }[]
  /** 168 cells; `weekday` 0 is Monday, `hour` is the local hour, `average100` is the average times 100. */
  readonly heatmap: readonly {
    readonly weekday: number
    readonly hour: number
    readonly average100: number
  }[]
  readonly load: {
    readonly peakPerMinute: number
    readonly peakAt: string | null
    readonly busy: number
    readonly tooLarge: number
    readonly quotaReached: number
  }
  readonly origin: { readonly app: number; readonly channel: number; readonly host: number }
  readonly fate: {
    readonly published: number
    readonly pending: number
    readonly rejected: number
    readonly hidden: number
    readonly takenDown: number
  }
  readonly moderation: { readonly manual: number; readonly auto: number }
  readonly sizes: {
    readonly photos: readonly StatsSizeBucketDto[]
    readonly guests: readonly StatsSizeBucketDto[]
    readonly smallEvenings: { readonly events: number; readonly of: number }
  }
  readonly languages: {
    readonly hosts: StatsLocaleCounts
    readonly invitations: StatsLocaleCounts
    readonly guests: StatsLocaleCounts | null
    readonly signups: StatsLocaleCounts
  }
  readonly evenings: {
    readonly reactionsByKind: Readonly<Record<ReactionKind, number>>
    readonly withMissions: number
    readonly withoutMissions: number
    readonly missionPhotos: number
    readonly guestbookWords: number
    readonly guestbookVoices: number
    readonly eventsWithWords: number
    readonly invitationsOpen: number
    readonly rsvpYes: number
    readonly rsvpNo: number
    readonly households: number
    readonly announcements: number
    readonly remoteEvents: number
  }
  readonly albums: {
    readonly activeShareLinks: number
    readonly linkOpens: number
    readonly archiveDownloads: number
    readonly booksRequested: number
    readonly booksReady: number
    readonly reelsReady: number
    readonly purgeHeld: number
  }
  readonly accounts: {
    readonly clients: number
    readonly clientsCreated: number
    readonly clientsSuspended: number
    readonly accounts: number
    readonly accountsSeen: number
    readonly withSecondFactor: number
    readonly events: number
    readonly eventsCreated: number
    readonly eventsLive: number
    readonly ratings: number
    readonly averageRating10: number | null
    readonly feedbackNew: number
    readonly promisedBytes: number
    readonly usedBytes: number
    readonly signups: Readonly<Record<StatsSignupStatus, number>>
  }
}

/**
 * One line of the log as the **operator** reads it. Unlike the client's view it names the account
 * behind an `operator` or `member` actor, and it carries `details.reason` where an action has one.
 */
export interface SiteAuditEntryDto {
  readonly seq: number
  readonly at: string
  readonly action: string
  readonly actor: {
    readonly kind: 'operator' | 'member' | 'system' | 'integration'
    readonly userId: string | null
    readonly label: string | null
  }
  readonly subject: { readonly type: string; readonly id: string }
  readonly clientId: string | null
  /** Numbers, switches, instants and, for `client.ceilingsChanged`, the operator's `reason`. */
  readonly details: Readonly<Record<string, unknown>>
}

export interface SiteAuditPageDto {
  readonly items: readonly SiteAuditEntryDto[]
  /** The `before` of the next page, or `null` when this was the last one. */
  readonly next: number | null
}

/**
 * An invitation an operator wrote. **`link` is present only when no mail went out**, which is a
 * fact about the box's relay and never about the address: where a mailer delivers, this answer
 * holds no token and no link. `pendingApproval` says the link opens nothing until an owner of the
 * client has approved it (R1).
 */
export interface OperatorInvitationByMailDto {
  readonly id: string
  readonly delivery: 'mail'
  readonly expiresAt: string
  readonly pendingApproval: boolean
}

export interface OperatorInvitationByLinkDto {
  readonly id: string
  readonly delivery: 'link'
  readonly expiresAt: string
  readonly pendingApproval: boolean
  readonly link: string
}

/** A union, so that `{ delivery: 'mail', link }` is not a value the type can hold. */
export type OperatorInvitationDto = OperatorInvitationByMailDto | OperatorInvitationByLinkDto

export interface ProvisionedClientDto {
  readonly clientId: string
  readonly invitation: OperatorInvitationDto
}

/** What a changed set of ceilings now is, as the console reads it back. */
export interface ClientCeilingsChangedDto {
  readonly ceilings: CeilingsDto
  readonly eventsCreatedInPeriod: number
}

/**
 * What the operator is told of a password reset it asked for (R2). **`mail`** says it went to the
 * account's own mailbox and nothing else. `pendingApproval` carries the id an owner of the
 * account's client is asked to approve, which is not a secret. **`link` exists only** on a box
 * with no mail relay and `copyLinkWithOwnerApproval`, after another owner's approval.
 */
export interface OperatorPasswordResetByMailDto {
  readonly delivery: 'mail'
  readonly expiresAt: string
}

export interface OperatorPasswordResetPendingDto {
  readonly delivery: 'pendingApproval'
  readonly expiresAt: string
  readonly approvalId: string
}

export interface OperatorPasswordResetByLinkDto {
  readonly delivery: 'link'
  readonly expiresAt: string
  readonly link: string
}

/** A union: the link exists in the type only on the variant that is allowed to carry one. */
export type OperatorPasswordResetDto =
  OperatorPasswordResetByMailDto | OperatorPasswordResetPendingDto | OperatorPasswordResetByLinkDto

// ---------------------------------------------------------------- best-of (spec 08) --

/**
 * `GET /events/:eventSlug/book` and the `202` of `POST` (spec 04): the event's photo book.
 * `none` when the host never asked for one. No guest text, no path: the title and subtitle are
 * the host's own words, `failureCode` and `staleReason` are closed lists.
 */
export type AlbumBookDto =
  | {
      readonly status: 'none' /** The album as it is now, for the form: published photographs (clips left out) and written messages. */
      readonly albumCounts: {
        readonly photos: number
        readonly messages: number
      }
      /** What the box lets a book be: `BOOK_MAX_PHOTOS` ("every photograph" is refused above it) and `BOOK_PRINT_ENABLED`. */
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
      readonly options: {
        readonly title: string
        readonly subtitle: string
        readonly language: string
        readonly style:
          | 'classique'
          | 'magazine'
          | 'souvenir'
          | 'noir'
          | 'planche'
          | 'gazette'
          | 'collection'
          | 'riso'
        readonly selection:
          { readonly kind: 'all' } | { readonly kind: 'best'; readonly target: 60 | 120 | 200 }
        readonly showAuthors: boolean
        readonly showCaptions: boolean
        readonly includeGuestbook: boolean
        readonly printVersion: boolean
        readonly timeZone: string
        /** Spec 46: the design choices, present only once the host made one. */
        readonly cover?:
          | 'auto'
          | 'plain'
          | 'photoFull'
          | 'cloth'
          | 'masthead'
          | 'typeBig'
          | 'cahier'
          | 'roll'
          | undefined
        readonly opener?:
          'auto' | 'hour' | 'contact' | 'bandeau' | 'glassine' | 'tab' | 'flat' | undefined
        readonly endpapers?: 'none' | 'colour' | 'mosaic' | 'pattern' | undefined
        readonly guestbook?:
          'auto' | 'postcards' | 'letters' | 'columns' | 'cards' | 'pencil' | 'back' | undefined
        readonly timeline?: boolean | undefined
        readonly hourFooter?: boolean | undefined
        readonly emptyCases?: boolean | undefined
        readonly printPreset?: 'standard' | 'glued' | 'layflat' | 'noBleed' | undefined
        readonly autoRetouch?: boolean | undefined
        readonly missions?: boolean | undefined
      }
      /** The photographs the plan kept, once the render has begun. */
      readonly selectedCount: number | null
      /** Books finished for this event so far (spec 47): 0 until the first one. */
      readonly version: number
      /** The draft revision the book was validated from; `null` for an automatic book. */
      readonly fromDraftRevision: number | null
      /** Photographs published since the finished book was made (spec 53, P4); `0` for any other state. */
      readonly publishedSince: number
      readonly messagesSince: number
      /** The files of a finished book: the screen book, and the printer version's two when it was made. */
      readonly files?: {
        readonly screen: { readonly byteSize: number }
        readonly printInterior?: { readonly byteSize: number }
        readonly printCover?: { readonly byteSize: number }
      }
      /** Why a finished book has no printer version although the host asked for one. */
      readonly printSkipped: 'tooManyPages' | 'tooLarge' | null
      /** The album as it is now, for the form: published photographs (clips left out) and written messages. */
      readonly albumCounts: {
        readonly photos: number
        readonly messages: number
      }
      /** What the box lets a book be: `BOOK_MAX_PHOTOS` ("every photograph" is refused above it) and `BOOK_PRINT_ENABLED`. */
      readonly offer: {
        readonly maxPhotos: number
        readonly maxMessages: number
        readonly printVersion: boolean
      }
      /** Books the host may still ask for in the rolling day (spec 47). */
      readonly requestsLeftToday: number
      /** The host's draft of the book (spec 47), when there is one. */
      readonly draft: { readonly revision: number; readonly updatedAt: string } | null
      readonly requestedAt: string
      readonly doneAt: string | null
      readonly photoCount: number | null
      readonly skippedCount: number | null
      readonly pageCount: number | null
      readonly byteSize: number | null
      readonly expiresAt: string | null
      readonly failureCode: string | null
      readonly staleReason: string | null
    }

/**
 * The event's verified archive as the host's page reads it (spec 22). Numbers, instants, a digest
 * and closed codes: no guest text, no path and no photograph id. `canDeleteWithoutConfirmation` is
 * the domain's verdict (a complete archive sent in full after it was sealed), so the page does not
 * restate the rule. It says nothing of an operator's hold on the purge.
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

/**
 * The host's highlight reel as the panel reads it (spec 08). Numbers and a state: never a photo id
 * or a hash, and `stale` has no reason (the host must not learn that the operator acted).
 * `durationMs` and `byteSize` only on a montage that can be played, `failureCode` only on a
 * failed one.
 */
export type ReelStatusDto = 'queued' | 'running' | 'done' | 'failed' | 'stale'

export interface ReelDto {
  readonly status: ReelStatusDto
  readonly photoCount: number
  readonly durationMs?: number
  readonly byteSize?: number
  readonly failureCode?: string
  readonly updatedAt: string
}

/** `GET /events/:eventSlug/highlights`: how many favourites can be exported, and the montage. */
export interface FavouritePhotoDto {
  readonly id: string
  readonly thumbUrl: string
  readonly caption: string | null
}

export interface HighlightsDto {
  readonly count: number
  /** The first favourites, oldest first, at most 24: the count and the ZIP hold them all. */
  readonly photos: readonly FavouritePhotoDto[]
  readonly reel: ReelDto | null
}

/** `POST /events/:eventSlug/highlights/preselect`: how many stars it put. */
export interface PreselectHighlightsResponseDto {
  readonly added: number
}

// ------------------------------------------------------------------- statistics --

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
export interface EventStatsResponseDto {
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

/** A photograph of the book preview: its renditions (the API serves them) and the words printed with it. */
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
  readonly authorLabel: string | null
  /** Spec 53, P9: Polaroid prints only: the widths of the author's letters at 1 pt, to lay the name in the margin. */
  readonly nameAdvances?: readonly number[]
  readonly byline: string
  readonly hearts: number
  /** The hour in the book's zone, the real number among the evening's photographs, and the rank among the book's. */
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
  /** A contact sheet: the circled views (photograph ids) and its header words. */
  readonly circled: readonly string[]
  readonly sheet: { readonly plate: string; readonly views: string; readonly hours: string } | null
  /** A page of stickers: its empty cases and the range of numbers it covers. */
  readonly empties: readonly {
    readonly x: number
    readonly y: number
    readonly w: number
    readonly h: number
    readonly number: number
  }[]
  readonly stickerRange: string | null
  /** A dedication page: the host's words and signature. */
  readonly dedication?: { readonly text: string; readonly signature: string } | null
  /** A page of the host's own words. */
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

/**
 * `GET /events/:eventSlug/book/preview` (spec 26): the plan the PDF would be made from, for a moderator
 * of the event. It carries guest words (captions, first names, guest-book messages) on purpose: it is
 * the book's content, shown to the people who may ask for the book.
 */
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
  /** Spec 53, P8: the last page with the last photograph of the evening; `null` without one big enough. */
  readonly closing: BookPreviewClosingDto | null
  /** The host's line of the last page, above the mention. */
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

// ---------------------------------------------------------- guests' replies --

/** The form a host built (spec 30): what the invitation page asks guests. */
export interface RsvpFormDto {
  readonly maybe: boolean
  readonly partySize: { readonly enabled: boolean; readonly max: number }
  readonly kidsSeparate: boolean
  readonly diet: boolean
  readonly companionNames: boolean
  readonly meals: { readonly enabled: boolean; readonly options: readonly string[] }
  readonly questions: readonly {
    readonly id: string
    readonly label: string
    readonly kind: 'text' | 'choice'
    readonly options?: readonly string[]
  }[]
  readonly visibility: 'off' | 'count' | 'names'
  readonly capacity: number | null
  readonly moments: readonly RsvpMomentDto[]
  readonly absentNote: boolean
}

/**
 * What every host route of the replies' settings answers (spec 30): the switch, the deadline, the
 * manual closing, the form, and where the window stands **now** on the server's clock. `state` and
 * `closesAt` are `null` while the event has no invitation (`invited: false`); `erasedAt` is `null`
 * while there is no reply to erase. All dates are ISO-8601 instants except `deadline`, a local day.
 */
export interface RsvpSettingsDto {
  readonly invited: boolean
  readonly enabled: boolean
  readonly deadline: string | null
  readonly closedAt: string | null
  readonly form: RsvpFormDto
  readonly state: 'off' | 'open' | 'closed' | 'full' | null
  readonly closesAt: string | null
  readonly erasedAt: string | null
}

export interface RsvpFormResponseDto {
  readonly rsvpForm: RsvpSettingsDto
}

/** One reply as the host reads it. The guest's edit token is never part of it. */
export interface RsvpDto {
  readonly id: string
  /** The household of the guest list this reply answers for (lot 3), or `null`. */
  readonly householdId: string | null
  readonly name: string
  readonly answer: 'yes' | 'maybe' | 'no' | 'waitlist'
  readonly adults: number
  readonly kids: number
  readonly diet: string | null
  readonly message: string | null
  readonly source: 'open' | 'household' | 'host'
  /** The guest gave an address to be written to (spec 45): an envelope. **Never the address.** */
  readonly hasMail: boolean
  /** Promoting this reply from the waiting list would e-mail the guest now (spec 45, G3): the page says so on its button. */
  readonly mailOnPromote: boolean
  readonly details: {
    readonly companions: readonly string[]
    readonly meals: readonly string[]
    readonly answers: readonly {
      readonly questionId: string
      readonly label: string
      readonly value: string
    }[]
    readonly moments: readonly string[]
    readonly showName: boolean
  }
  readonly createdAt: string
  readonly updatedAt: string
}

export interface RsvpResponseDto {
  readonly rsvp: RsvpDto
  /**
   * Only on the answer to a promotion (`PUT …/rsvps/:id`, `waitlist` to `yes`) of a guest who gave an address (spec 45, G3): `sent`, `held`
   * (it waits for the day's budget, the box sends it later) or `unsent` (it could not leave). Absent otherwise.
   */
  readonly guestMail?: 'sent' | 'held' | 'unsent'
}

export interface RsvpStatsDto {
  readonly yes: {
    readonly responses: number
    readonly people: number
    readonly adults: number
    readonly kids: number
  }
  readonly maybe: { readonly responses: number; readonly people: number }
  readonly no: { readonly responses: number }
  readonly waitlist: { readonly responses: number; readonly people: number }
  readonly diets: readonly { readonly name: string; readonly diet: string }[]
  readonly meals: readonly { readonly label: string; readonly count: number }[]
  /** Households of the guest list with no reply, and the places kept for them (lot 3). */
  readonly noReply: { readonly households: number; readonly places: number }
  /** Who comes to each moment of the form today (lot 4), in the form's order. */
  readonly moments: readonly {
    readonly id: string
    readonly label: string
    readonly yes: { readonly responses: number; readonly people: number }
    readonly maybe: { readonly responses: number; readonly people: number }
  }[]
  /** The yes replies that come to no moment that exists today (told apart so they can be asked again). */
  readonly noMoment: { readonly responses: number; readonly people: number }
}

/** `GET /events/:slug/rsvps`: the replies page, with the settings beside it. */
export interface RsvpListResponseDto {
  readonly rsvpForm: RsvpSettingsDto
  readonly rsvps: readonly RsvpDto[]
  readonly stats: RsvpStatsDto
  /** How many replies were written or changed since the caller last looked. */
  readonly unseen: number
  /** The caller ticked the daily summary of the replies for this event (spec 32, R2). */
  readonly rsvpDigest: boolean
  /** How many replies gave an address (spec 45): a number, never the addresses. */
  readonly mailCount: number
  /** The invitation's own switch for the mails to guests (on by default). */
  readonly guestMails: boolean
  /** Mails to guests that could not leave in time (the day's limit): a number, nothing more. */
  readonly unsentGuestMails: number
}

/** What the invitation page says about answering (spec 30), as the guest reads it. */
export interface GuestRsvpPageDto {
  readonly state: 'off' | 'open' | 'closed' | 'full'
  readonly deadline: string | null
  readonly form: {
    readonly maybe: boolean
    readonly partySize: { readonly enabled: boolean; readonly max: number }
    readonly kidsSeparate: boolean
    readonly diet: boolean
    readonly companionNames: boolean
    readonly meals: { readonly enabled: boolean; readonly options: readonly string[] }
    readonly questions: readonly {
      readonly id: string
      readonly label: string
      readonly kind: 'text' | 'choice'
      readonly options?: readonly string[]
    }[]
    readonly visibility: 'off' | 'count' | 'names'
    readonly moments: readonly RsvpMomentDto[]
    readonly limited: boolean
  }
  /** A guest who answered "no" may leave a word in the guestbook (lot 4): allowed, and the guestbook takes entries now. */
  readonly absentNoteAvailable: boolean
  /** The invitation's switch for the mails to guests (spec 45); the page also needs `features.guestMail`. */
  readonly mailOffered: boolean
  /** Only when the host chose to show who comes: the people coming, and the first names allowed. */
  readonly proof?: { readonly count: number; readonly names: readonly string[] }
}

/** A guest's own reply, as they read it back. No id, no source: nothing they could not know. */
export interface GuestOwnRsvpDto {
  readonly name: string
  readonly answer: 'yes' | 'maybe' | 'no' | 'waitlist'
  readonly adults: number
  readonly kids: number
  readonly diet: string | null
  readonly message: string | null
  readonly companions: readonly string[]
  readonly meals: readonly string[]
  readonly answers: readonly {
    readonly questionId: string
    readonly label: string
    readonly value: string
  }[]
  /** Ids of the moments chosen (some may no longer be in the form: the page ignores those). */
  readonly moments: readonly string[]
  readonly showName: boolean
  /** A word was already left in the guestbook with this reply (lot 4): one per reply. */
  readonly absentNoteSent: boolean
  readonly updatedAt: string
}

/** The address a guest gave, as they read it back: masked (`a***@domaine.fr`), or `null`. */
export interface GuestMailDto {
  readonly masked: string
}

/** `201` of `POST /api/i/:token/absent-note`: said, and nothing else. */
export interface GuestAbsentNoteResponseDto {
  readonly absentNoteSent: true
}

export interface GuestOwnRsvpResponseDto {
  readonly rsvp: GuestOwnRsvpDto
  /** Spec 45: where the mails go, masked; `null` when the guest gave no address. */
  readonly mail: GuestMailDto | null
}

/**
 * `201` of `POST /api/i/:token/rsvp`: the reply, and the token to keep, shown once. A **household's**
 * reply has no token (its link is the key): that answer is a plain {@link GuestOwnRsvpResponseDto},
 * `201`, or `200` when the household's existing reply was changed.
 */
export interface GuestRsvpCreatedDto extends GuestOwnRsvpResponseDto {
  readonly editToken: string
  /** G1 is on its way (also said to the honeypot) or the call gave no address. */
  readonly receipt: 'sending' | 'none'
}

/** One household of the host's guest list, with the link's token and the reply that answers for it. */
export interface HouseholdDto {
  readonly id: string
  readonly name: string
  readonly places: number
  /** Ids of the moments it is invited to (lot 4), or `null` for all of the form's. */
  readonly moments: readonly string[] | null
  /** The personal link's secret: the page is `/i/<invitation token>#f=<this>`. */
  readonly token: string
  readonly remindedAt: string | null
  readonly createdAt: string
  readonly updatedAt: string
  /** The reply filed under this household, or `null` while it has none. */
  readonly reply: {
    readonly id: string
    readonly answer: 'yes' | 'maybe' | 'no' | 'waitlist'
    readonly people: number
  } | null
}

export interface HouseholdResponseDto {
  readonly household: HouseholdDto
}

export interface HouseholdListResponseDto {
  readonly households: readonly HouseholdDto[]
}

/** `POST …/households/import`: what was stored, and the lines left out with the reason. */
export interface HouseholdImportResponseDto {
  readonly households: readonly HouseholdDto[]
  readonly skipped: readonly {
    readonly line: number
    readonly reason: 'name' | 'places' | 'duplicate'
  }[]
}

/** What a household reads when it opens its link: nothing it did not already know, no token, no id. */
export interface GuestHouseholdResponseDto {
  readonly household: {
    readonly name: string
    readonly places: number
    /** The moments it is invited to (lot 4): only the form's today, empty when the form has none. */
    readonly moments: readonly RsvpMomentDto[]
    /** Its reply, when it gave one. */
    readonly rsvp?: GuestOwnRsvpDto
  }
  /** Spec 45: where the household's mails go, masked; `null` when it gave no address. */
  readonly mail: GuestMailDto | null
}

/**
 * `GET /push/key`: the box's public VAPID key (spec 30, lot 4), what a browser subscribes with, or `null` while
 * the box has no keys (push is off).
 */
export interface PushKeyResponseDto {
  readonly publicKey: string | null
}

/**
 * `POST /api/signup`'s answer (`202`; spec 31). `sent` is the same word for a new address, a known one, one with
 * a request waiting and one over its caps: the form is never an oracle. `busy` is the one exception, and says
 * nothing about an address: the whole box has reached its confirmations for the day.
 */
export interface SignupAnswerDto {
  readonly status: 'sent' | 'busy'
}

/**
 * What a confirmation link is, read without spending it (`GET /api/signup/confirm/:token`). `maskedEmail` is the
 * address with most of its local part hidden (`l•••@gmail.com`).
 */
export interface SignupPreviewDto {
  readonly state: 'usable' | 'spent' | 'expired'
  readonly maskedEmail: string
  /**
   * What the page shows (spec 37): `password` asks for a name and a password and opens the account on the press;
   * `button` is the button alone (mode `review`, or `open` held by the disk guard: the page does not say which).
   */
  readonly form: 'password' | 'button'
  /** The terms agreed to by opening the account here, or `null` on a box that asks for none. */
  readonly terms: { readonly url: string; readonly version: string } | null
}

/**
 * What pressing "Confirm" came to (`POST /api/signup/confirm/:token`). Never a link: when the
 * invitation goes by mail it is the mail that carries it, and with `signedIn` it never leaves the server.
 * `signIn` (spec 37): the account is open but the session could not be started; the person signs in with the
 * password they just chose.
 */
export interface SignupConfirmedDto {
  readonly next: 'review' | 'mail' | 'held' | 'signedIn' | 'signIn'
}

/** The three states the console lists (`approving` shows with `pending`: it is still waiting). */
export type SiteSignupStatus = 'pending' | 'approved' | 'refused'

/**
 * What the operator reads of a signup request (`GET /api/site/signups`, spec 31), written field by
 * field. The address, the space's name and the note are what a stranger typed: they are shown to an
 * operator, who needs them to decide, and to nobody else (`requireOperator` is the router's first line).
 */
export interface SiteSignupDto {
  readonly id: string
  readonly email: string
  readonly clientName: string
  readonly note: string | null
  /** `YYYY-MM-DD`. */
  readonly eventDate: string | null
  readonly locale: string
  readonly status: SiteSignupStatus
  readonly createdAt: string
  readonly confirmedAt: string | null
  readonly decidedAt: string | null
  readonly clientId: string | null
  /** An account already answers to this address: the person will have to sign in to accept. */
  readonly existingAccount: boolean
}

/** An announcement the operator wrote to the hosts, and how far it has gone (spec 32, A8). */
export interface SiteAnnouncementDto {
  readonly id: string
  readonly subject: string
  readonly text: string
  readonly link: string | null
  readonly createdAt: string
  /** When the last recipient was reached, `null` while it is going out. */
  readonly finishedAt: string | null
  /** How many accounts it reached so far. */
  readonly delivered: number
  /** How many accounts it is owed to in all: `delivered` plus those still owed while it goes out, `delivered` once finished. */
  readonly owed: number
}

/** What the announcements page reads: the size of the audience now, and the past announcements. */
export interface SiteAnnouncementListDto {
  readonly recipients: number
  readonly items: readonly SiteAnnouncementDto[]
}

/** What writing an announcement answers: its id and how many accounts it is owed to. */
export interface SiteAnnouncementSentDto {
  readonly id: string
  readonly recipients: number
}

/** What one origin collected over one period. Counters only. */
export interface SiteSignupOriginFiguresDto {
  readonly requested: number
  readonly opened: number
}

export interface SiteSignupOriginDto {
  readonly origin: 'gallery' | 'invitation' | 'feed' | 'direct'
  readonly last30: SiteSignupOriginFiguresDto
  readonly allTime: SiteSignupOriginFiguresDto
}

export interface SiteSignupOriginsDto {
  /** Always the four buckets, in a fixed order, zeros included. */
  readonly origins: readonly SiteSignupOriginDto[]
}

/** One page of the showcase site: its key (`guides-mur-photo-mariage`, `accueil`) and two periods of counters. */
export interface SiteSignupSitePageDto {
  readonly page: string
  readonly last30: SiteSignupOriginFiguresDto
  readonly allTime: SiteSignupOriginFiguresDto
}

export interface SiteSignupSitePagesDto {
  /** The busiest pages (at most twenty), busiest over the last 30 days first. */
  readonly pages: readonly SiteSignupSitePageDto[]
}

export interface SiteSignupPageDto {
  readonly items: readonly SiteSignupDto[]
  /** Requests waiting for a decision, whatever the page: the badge. */
  readonly pendingCount: number
  /** An opaque cursor for `before`, or `null` at the end. */
  readonly next: string | null
}

export type PreparationKey =
  | 'schedule'
  | 'appearance'
  | 'moderation'
  | 'invitations'
  | 'rsvps'
  | 'print'
  | 'rehearsal'
  | 'moderator'

/** One line of the preparation checklist (spec 38). `doneAt` is `null` for a line derived from the event itself. */
export interface PreparationItemDto {
  readonly key: PreparationKey
  /** The block of the list the line belongs to (spec 41). */
  readonly group: PreparationGroupKey
  readonly state: 'done' | 'todo' | 'hidden'
  readonly doneAt: string | null
  readonly optional: boolean
  /** `rehearsal` only: when the public wall was first seen open (the rehearsal's first half). */
  readonly wallSeenAt?: string | null
  /** `invitations` only: when the host agreed "Pas d'invitation", whether or not the invitation is on. */
  readonly declinedAt?: string | null
  /** `appearance` and `moderation`: present when the model chosen at the creation settled the line. */
  readonly byTemplate?: true
}

export type PreparationGroupKey = 'essentials' | 'invite' | 'dayOf'

/** A block of the list: from when it is advised (`null`: at once, or no start date), and whether it is now. */
export interface PreparationGroupDto {
  readonly key: PreparationGroupKey
  readonly advisedFrom: string | null
  readonly advisedNow: boolean
}

/**
 * `POST /events/:slug/preparation/test`: the rehearsal's link, **shown once**. Only the digest of the
 * token is kept, so nothing can read it again; the page draws the QR code and the link from this.
 */
export interface TestSessionDto {
  readonly link: string
  readonly token: string
  readonly expiresAt: string
}

/** `GET /events/:slug/preparation`: the checklist, `collapsed` decided by the server. */
export interface PreparationDto {
  readonly items: readonly PreparationItemDto[]
  readonly groups: readonly PreparationGroupDto[]
  /** The line to do next: the first required one to do, else the first optional one, else `null`. */
  readonly nextKey: PreparationKey | null
  readonly doneCount: number
  readonly requiredCount: number
  readonly allDone: boolean
  readonly dismissed: boolean
  readonly collapsed: boolean
  /** Where the rehearsal stands: `none` when no session is open. */
  readonly test: {
    readonly state: 'none' | 'waiting' | 'pending' | 'published' | 'rejected' | 'onWall'
    readonly expiresAt: string | null
  }
}

/* ---------------------------------------------------------------------------------------------- */
/* The hosts feedback (spec 43). Mirrors web/src/lib/api/dto/feedback.ts, which is the wire contract. */

export type FeedbackOccasion =
  'wedding' | 'birthday' | 'family' | 'friends' | 'company' | 'association' | 'other'

export type FeedbackRating = 1 | 2 | 3 | 4 | 5

export type FeedbackStatus = 'new' | 'published' | 'set_aside' | 'withdrawn'

/** The finished event the account is asked about. */
export interface FeedbackAskDto {
  readonly eventSlug: string
  readonly eventName: string
  readonly photoCount: number
  readonly startsAt: string | null
  /** The zone the day of `startsAt` is read in (spec 54). */
  readonly timeZone: string | null
}

/** The account's own feedback, as its author reads it back. */
export interface MyFeedbackDto {
  readonly rating: FeedbackRating
  readonly text: string
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  readonly createdAt: string
}

/** `GET /api/me/feedback`. */
export interface MyFeedbackStateDto {
  readonly enabled: boolean
  readonly site: string | null
  readonly ask: FeedbackAskDto | null
  readonly feedback: MyFeedbackDto | null
}

/** A row of the operator page. A `withdrawn` row has an empty `text` and no signature or occasion. */
export interface SiteFeedbackDto {
  readonly id: string
  readonly createdAt: string
  readonly rating: FeedbackRating
  readonly text: string
  readonly locale: string
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  readonly status: FeedbackStatus
  readonly clientName: string | null
  readonly photoCount: number
}

/** `POST /api/me/feedback`: the shape the page sends; the schema only checks its shape, the domain each bound. */
export interface FeedbackSubmission {
  readonly eventSlug: string
  readonly rating: FeedbackRating
  readonly text: string
  readonly publish: boolean
  readonly signatureName: string | null
  readonly occasion: FeedbackOccasion | null
  readonly locale: string
}

/** `PUT /api/me/feedback/ask`. */
export interface FeedbackAskDecision {
  readonly eventSlug: string
  readonly choice: 'later' | 'never'
}

/** `PATCH /api/me/feedback`: the one change an author may make, taking back the publication. */
export interface FeedbackPatch {
  readonly publish: false
}

/** `PATCH /api/site/feedback/:id`. */
export interface SiteFeedbackStatusPatch {
  readonly status: 'new' | 'published' | 'set_aside'
}

export interface SiteFeedbackListDto {
  readonly items: readonly SiteFeedbackDto[]
}

/**
 * `GET /api/site/diagnostic`: which optional capability of the box works (docs/API.md §1).
 * Closed ids and states, never a value: no host, address, key or token.
 */
export interface SiteDiagnosticCheckDto {
  readonly id: DiagnosticCheckId
  readonly state: DiagnosticState
}

export interface SiteDiagnosticDto {
  readonly checks: readonly SiteDiagnosticCheckDto[]
}

/**
 * `GET /api/site/server` (spec 44, section 3; docs/API.md): the box's room, pulse, load and services.
 * Counts, instants, flags and ids; the only free text is the two version strings of `identity` and the
 * client's name behind each open wall. Instants are ISO text. Disks the box could not read, and the figures that have no ceiling, are `null`.
 */
export interface SiteServerDto {
  readonly health: ServerHealthState
  readonly identity: {
    readonly appVersion: string
    readonly nodeVersion: string
    readonly appStartedAt: string
    readonly machineUptimeSeconds: number
    readonly cores: number
  }
  readonly disk: {
    readonly media: { readonly freeBytes: number; readonly totalBytes: number } | null
    readonly database: {
      readonly freeBytes: number
      readonly totalBytes: number
      readonly sameDiskAsMedia: boolean
    } | null
  }
  readonly memory: {
    readonly appBytes: number
    readonly appLimitBytes: number | null
    readonly heapBytes: number
    readonly rssBytes: number
    readonly machineTotalBytes: number
    readonly machineFreeBytes: number
  }
  readonly cpu: {
    readonly load1x100: number
    readonly load5x100: number
    readonly load15x100: number
  }
  readonly loop: { readonly p99Ms: number; readonly maxMs: number }
  readonly database: { readonly fileBytes: number; readonly walBytes: number } | null
  readonly temp: { readonly usedBytes: number; readonly totalBytes: number } | null
  readonly http: {
    readonly serverErrors24h: number
    readonly lastServerErrorAt: string | null
    readonly medianMs: number
    readonly p95Ms: number
  }
  readonly signupReserve: { readonly requiredBytes: number; readonly allows: boolean }
  readonly now: {
    readonly uploads: {
      readonly photosInFlight: number
      readonly photosMax: number
      readonly clipsInFlight: number
      readonly clipsMax: number
    }
    readonly photoProcessing: {
      readonly running: number
      readonly limit: number
      readonly waiting: number
    }
    readonly clips: {
      readonly converting: number
      readonly queued: number
      readonly averageSeconds: number | null
      readonly failed24h: number
    }
    readonly streams: { readonly open: number; readonly wallScreens: number }
    /** `streams.wallScreens` event by event, the most screens first. Never the event's name or slug. */
    readonly walls: readonly {
      readonly eventId: string
      readonly clientId: string | null
      readonly clientName: string | null
      readonly startsAt: string | null
      readonly screens: number
    }[]
    readonly liveEvents: number
  }
  readonly services: {
    readonly mailsToday: number
    readonly mailDailyCap: number | null
    readonly pushSubscriptions: number
    readonly telegramGroups: number
    readonly telegramLate: number
    readonly checks: readonly { readonly id: DiagnosticCheckId; readonly state: DiagnosticState }[]
  }
  readonly history: readonly {
    readonly at: string
    readonly memoryBytes: number
    readonly load1x100: number
    readonly loopP99Ms: number
  }[]
  readonly diskTrend: {
    readonly days: readonly {
      readonly at: string
      readonly usedBytes: number
      readonly freeBytes: number
    }[]
    readonly growthBytesPerDay: number
    readonly daysToFull: number | null
  }
}

/**
 * The host's draft of the photo book (spec 47), `GET /events/:eventSlug/book/draft`. Ids, numbers and the host's own words:
 * **never a guest's text** (a guest's caption, name or message is read again when the page is drawn). `proof` is the proof of
 * the draft read against what is published now; `tray` lists the published photographs the plan does not place, loved first,
 * sixty at a time.
 */
export interface BookDraftDto {
  readonly revision: number
  readonly options: BookOptionsV2
  readonly plan: BookPlan
  readonly edits: BookEdits
  readonly acks: readonly string[]
  readonly notices: readonly BookNotice[]
  readonly composedAt: string | null
  readonly proof: BookProof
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

/** The answer of an operation: the draft, and the operation that undoes it (redo sends the operation again). */
export interface BookDraftEditDto extends BookDraftDto {
  readonly inverse: BookEdit
}

/** The answer of a change of settings: the draft as it is (or, with `dryRun`, as it would be) and what it costs. */
export interface BookDraftOptionsDto extends BookDraftDto {
  readonly dryRun: boolean
  readonly report: RecomposeReport
}

/** `GET /api/events/:slug/date/notice` (spec 54): what saving this date would mail. Never an address. */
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
