import type { Transport } from '../../http'
import type { Locale } from '../../i18n/locale'
import type {
  BulkModerationResponse,
  EventBrandDto,
  EventDateNoticeDto,
  EventDto,
  EventSettingsDto,
  EventThemeDto,
  EventLanguage,
  EventStatus,
  EventSummaryDto,
  EventTemplateKey,
  ThemeAmbiance,
  EventStatsResponse,
  GuestListResponse,
  AnnouncementKind,
  AnnouncementListResponse,
  AnnouncementResponse,
  WallRemoteResponseDto,
  ChannelsResponse,
  ChallengeDto,
  HostChallengeResponse,
  GuestbookQueueDto,
  KeepPendingVoicesResponse,
  MissionDto,
  MissionListResponse,
  MissionScope,
  AcknowledgeableKey,
  AlbumBookDto,
  BookPreviewDto,
  BookDraftDto,
  BookEdit,
  BookDraftEditDto,
  BookDraftOptionsDto,
  BookOptionsV2,
  AlbumBookSelection,
  AlbumBookStyle,
  AlbumExportDto,
  HighlightsDto,
  ReelDto,
  ModerationDecision,
  ModerationQueueResponse,
  ModeratorDto,
  ModeratorInvitationDto,
  PreselectHighlightsResponse,
  ModeratorInviteResponse,
  PhotoStatus,
  PreparationDto,
  TestSessionDto,
  ShareLinkCreated,
  ShareLinkResponse,
  AlbumMailRoundResponse,
  TopPhotoDto,
} from '../dto'
import { encode } from './shared'

// What the event's host and moderators call, with the links the console builds.
/**
 * What `PATCH /settings` takes: the settings as read, plus the welcome message at the top level
 * (the `brand` block of the read side is read-only and ignored by the server).
 */
export interface EventSettingsPatch {
  readonly moderation?: EventSettingsDto['moderation']
  readonly allowCaptions?: boolean
  readonly allowReactions?: boolean
  readonly allowClips?: boolean
  readonly allowTelegram?: boolean
  readonly allowGuestSave?: boolean
  readonly allowGuestbook?: boolean
  readonly guestbookOnWall?: boolean
  readonly guestSignupInvite?: boolean
  /** Only the keys changed (spec 25): the server merges the group per key. */
  readonly guestbookVoice?: Partial<EventSettingsDto['guestbookVoice']>
  readonly allowGuestSelfDelete?: boolean
  readonly guestSelfDeleteGraceSeconds?: number
  readonly retentionDays?: number | null
  readonly maxPhotosPerGuest?: number | null
  /** Only the keys changed (spec 13): the server merges the group per key. */
  readonly wall?: Partial<EventSettingsDto['wall']>
  /**
   * Only the keys changed (spec 23), like `wall`: the server merges the group per key, so a save that
   * names `film` cannot forget the hour, and a form open since 17:00 cannot send back an hour the
   * console has since replaced by "Révéler maintenant". `at` is an instant with its offset.
   */
  readonly reveal?: Partial<NonNullable<EventSettingsDto['reveal']>>
  readonly theme?: EventThemeDto
  readonly brand?: EventBrandDto
  readonly wallLanguage?: EventSettingsDto['wallLanguage']
  readonly welcomeMessage?: string | null
}

export interface CreateEventInput {
  readonly name: string
  readonly slug?: string
  readonly startsAt?: string | null
  /** Spec 54: whether `startsAt` names an hour (absent: only its day), and the venue's zone. */
  readonly startTimeKnown?: boolean
  readonly timeZone?: string
  readonly quotaBytes?: number | null
  /**
   * The preset the event's settings start from (roadmap 3.5), or absent for the product
   * defaults.
   *
   * Optional and never `null`, unlike the two fields above it: those spell "no limit" and
   * "no printed start", and this one has no such value to spell. Absent is the only way
   * to say "no template", and it is what the server's schema accepts.
   */
  readonly template?: EventTemplateKey
  /**
   * The ambiance the event starts in, over the template's own (the in-season row of the create form).
   * Optional and never `null`, like `template`; never `custom`, which needs its own page.
   */
  readonly ambiance?: Exclude<ThemeAmbiance, 'custom'>
  /**
   * The language the event's projected wall will speak (roadmap 1.5).
   *
   * Sent by the create form as the language its host was reading at that moment — the one
   * signal anyone has about a screen nobody will be holding. It is a **snapshot**: nothing
   * re-reads the host's preference afterwards, so switching their own browser to English
   * next month does not move a projector in a room.
   *
   * Optional, like `template`, and absent means the product default rather than any tag.
   */
  readonly wallLanguage?: EventLanguage
}

/**
 * `POST /api/events/:slug/duplicate`: the three things only the host can say about the new
 * evening. Look, language, client and quota come from the source, and the server refuses a body that
 * names them, so this type has no field for them.
 */
export interface DuplicateEventInput {
  readonly name: string
  readonly slug?: string
  readonly startsAt?: string | null
  readonly startTimeKnown?: boolean
  readonly timeZone?: string
}

/** `PATCH /api/events/:slug/date` (spec 54): the whole date, `null` for what there is not. */
export interface EventDateInput {
  readonly startsAt: string | null
  readonly startTimeKnown: boolean
  readonly timeZone: string | null
  readonly endsAt: string | null
}

/**
 * The scheduled opening and closing, as ISO-8601 instants with an offset.
 *
 * Both halves travel every time, `null` meaning "the host does this one by hand".
 * Nothing on the wire carries a wall-clock time or a timezone: the host picks a local
 * time in a `datetime-local` field, the browser resolves it against its own zone — the
 * laptop is at the venue — and only the instant is sent.
 */
export interface EventScheduleInput {
  readonly scheduledOpenAt: string | null
  readonly scheduledCloseAt: string | null
} /**
 * One prompt as the host writes it (roadmap §2.1).
 *
 * Both fields every time, on create and on edit alike: they are one decision made on one
 * row of one form, and sending half of it would let a scope be persisted beside a prompt
 * the server refused.
 */
export interface MissionInput {
  readonly prompt: string
  readonly scope: MissionScope
} /**
 * What the host may change on an announcement (spec 21): a field left out is left as it was.
 */
export interface AnnouncementPatchInput {
  /** One line, 80 characters: content, never translated. */
  readonly text?: string
  readonly kind?: AnnouncementKind
  /** An instant with its offset (ISO 8601): the console resolves the host's "22:00" to one. */
  readonly at?: string
  readonly durationSeconds?: number
  readonly countdownSeconds?: number
}
/** A new announcement: the text is the one thing it cannot do without, and no `at` is a launch. */
export interface AnnouncementInput extends AnnouncementPatchInput {
  readonly text: string
}
/** What the host puts in front of the room (spec 40): one photograph, for 15, 30, 60 or 600 seconds. */
export interface WallFeatureInput {
  readonly photoId: string
  readonly seconds: 15 | 30 | 60 | 600
}
/** A timed photo challenge as the host launches it (spec 10). */
export interface ChallengeInput {
  /** The challenge's own text (spec 18): one line, 60 characters at most. */
  readonly prompt: string
  /** The mission it was taken from, if the host chose it there; only a link. */
  readonly missionId?: string
  readonly durationSeconds: number
} /**
 * The host's shared gallery link as they choose it (roadmap §4.1). Both optional, and
 * each sent only when chosen: absent is the server's month and no password, and an empty
 * password field is "no password" rather than a 400.
 */
export interface ShareLinkInput {
  readonly expiresInDays?: number
  readonly password?: string
  /** Also mail the link to the guests who gave an address (spec 45, G7). */
  readonly mailGuests?: boolean
} /**
 * What the host's invitation form sends: the address, and the language of the page, which is
 * the language the invitation is mailed in. No password and no name — the person chooses
 * both when they accept (roadmap §10.3).
 */
/** What the host chose in the book form. */
export interface AlbumBookInput {
  readonly title: string
  readonly subtitle: string
  readonly language?: string
  readonly style: AlbumBookStyle
  readonly selection: AlbumBookSelection
  readonly showAuthors: boolean
  readonly showCaptions: boolean
  readonly includeGuestbook: boolean
  readonly missions?: boolean
  /** Spec 49: the endpapers; absent: none. */
  readonly endpapers?: string | undefined
  /** Spec 49: how the guest book words are drawn; absent: the style's own look. */
  readonly guestbook?: string | undefined
  readonly printVersion: boolean
  /** Spec 49, PR 5: the evening's curve, and the hour in the foot of a page of photographs. */
  readonly timeline?: boolean
  readonly hourFooter?: boolean
  /** Spec 46/49: absent is the style's own. */
  readonly cover?: string
  readonly opener?: string
  /** Spec 48: `false` turns the automatic retouch off; absent leaves it on. */
  readonly autoRetouch?: boolean | undefined
  /** The browser's own zone: the dates of the book are written in it. */
  readonly timeZone: string
}

/** What the preview of the book is planned from: the options of the request, without the printer version. */
export interface AlbumBookPreviewInput {
  readonly title: string
  readonly subtitle: string
  readonly style: AlbumBookStyle
  readonly selection: AlbumBookSelection
  readonly showAuthors: boolean
  readonly showCaptions: boolean
  readonly includeGuestbook: boolean
  readonly timeline?: boolean
  readonly hourFooter?: boolean
  readonly missions?: boolean
  readonly endpapers?: string | undefined
  readonly guestbook?: string | undefined
  readonly timeZone: string
  readonly cover?: string
  readonly opener?: string
}

export interface ModeratorInvitationInput {
  readonly email: string
  readonly locale: Locale
  /** Absent means a moderator. Only the owner may ask for `cohost`. */
  readonly role?: 'moderator' | 'cohost'
}

export const hostApi = (transport: Transport) => ({
  listEvents: (signal?: AbortSignal): Promise<{ items: readonly EventSummaryDto[] }> =>
    transport.get('/api/events', undefined, signal),

  createEvent: (input: CreateEventInput): Promise<EventDto> => transport.post('/api/events', input),

  /** "Repartir d'une de vos soirées": a draft copy of this event's configuration, owned by the caller. */
  duplicateEvent: (slug: string, input: DuplicateEventInput): Promise<EventDto> =>
    transport.post(`/api/events/${encode(slug)}/duplicate`, input),

  getEvent: (slug: string, signal?: AbortSignal): Promise<EventDto> =>
    transport.get(`/api/events/${encode(slug)}`, undefined, signal),

  updateSettings: (slug: string, settings: EventSettingsPatch): Promise<EventDto> =>
    transport.patch(`/api/events/${encode(slug)}/settings`, settings),

  /**
   * Puts up, or replaces, the host's own photograph of their venue (ADR 0010, decision 8).
   *
   * A multipart `PUT` with one part, `photo`, and answers the event: its theme now carries the
   * photograph's URL. Over `fetch` and not `upload`, which is a guest's `POST` with progress: this
   * file is one phone photograph, and the CSRF retry the plain transport has is worth more here
   * than a progress bar. The name and type the browser attaches are the server's to ignore.
   */
  putVenuePhoto: (slug: string, file: File): Promise<EventDto> => {
    const form = new FormData()
    form.append('photo', file)
    return transport.put(`/api/events/${encode(slug)}/venue-photo`, form)
  },

  /** Takes it down: the ambiance shows its bundled ground again. Idempotent. */
  removeVenuePhoto: (slug: string): Promise<EventDto> =>
    transport.del(`/api/events/${encode(slug)}/venue-photo`),

  /**
   * Sends, or replaces, the event's logo (spec 03): a multipart `PUT` with one part, `file`, that
   * answers the event, whose `brand.logoUrl` is then the stored file. The name and type the browser
   * attaches are the server's to ignore; the format is identified from the bytes.
   */
  putEventLogo: (slug: string, file: File): Promise<EventDto> => {
    const form = new FormData()
    form.append('file', file)
    return transport.put(`/api/events/${encode(slug)}/logo`, form)
  },

  /** Takes the logo down. Idempotent. */
  removeEventLogo: (slug: string): Promise<EventDto> =>
    transport.del(`/api/events/${encode(slug)}/logo`),

  setEventStatus: (slug: string, status: EventStatus): Promise<EventDto> =>
    transport.post(`/api/events/${encode(slug)}/status`, { status }),

  /**
   * "Révéler maintenant" (spec 23): no body, the instant is the server's. Any moderator; idempotent
   * (an evening already revealed answers the event as it is). Answers the event, whose `reveal` is
   * then the truth.
   */
  revealEvent: (slug: string): Promise<EventDto> =>
    transport.post(`/api/events/${encode(slug)}/reveal`),

  setSchedule: (slug: string, schedule: EventScheduleInput): Promise<EventDto> =>
    transport.patch(`/api/events/${encode(slug)}/schedule`, schedule),

  setEventDate: (slug: string, date: EventDateInput): Promise<EventDto> =>
    transport.patch(`/api/events/${encode(slug)}/date`, date),

  /** What saving this date would mail: a number, from when, and at 0 why. */
  eventDateNotice: (
    slug: string,
    date: EventDateInput,
    signal?: AbortSignal,
  ): Promise<EventDateNoticeDto> =>
    transport.get(
      `/api/events/${encode(slug)}/date/notice`,
      {
        startsAt: date.startsAt ?? undefined,
        startTimeKnown: String(date.startTimeKnown),
        timeZone: date.timeZone ?? undefined,
      },
      signal,
    ),

  rotateJoinCode: (slug: string): Promise<EventDto> =>
    transport.post(`/api/events/${encode(slug)}/join-code`),

  purgeEvent: (slug: string): Promise<void> => transport.del(`/api/events/${encode(slug)}`),

  /**
   * No `cursor`, deliberately: the queue answers `nextCursor: null` and cannot be
   * cursor-paged — the ordering is applied to the whole filtered set before `limit`, so
   * there is no stable position to resume from. `moderationQueueQuery` refuses one, so
   * sending it would be a 400 for the whole request. The paged surface is the gallery.
   */
  moderationQueue: (
    slug: string,
    query: { status?: PhotoStatus | 'all'; limit?: number; by?: 'published' } = {},
    signal?: AbortSignal,
  ): Promise<ModerationQueueResponse> =>
    transport.get(
      `/api/events/${encode(slug)}/moderation`,
      {
        ...(query.status ? { status: query.status } : {}),
        ...(query.limit ? { limit: query.limit } : {}),
        ...(query.by ? { by: query.by } : {}),
      },
      signal,
    ),

  /**
   * `ifStatus` is the precondition an undo sends (spec 39): the decision applies only if the photo is
   * in that status now, otherwise `409 moderation.statusChanged` and nothing changes.
   */
  moderate: (
    slug: string,
    photoId: string,
    decision: ModerationDecision,
    ifStatus?: PhotoStatus,
  ): Promise<void> =>
    transport.patch(`/api/events/${encode(slug)}/photos/${encode(photoId)}/status`, {
      decision,
      ...(ifStatus === undefined ? {} : { ifStatus }),
    }),

  /** The host's reading of the guestbook: pending first. No cursor (a book is bounded at 500). */
  guestbookQueue: (
    slug: string,
    signal?: AbortSignal,
    query: { status?: PhotoStatus | 'all'; limit?: number } = {},
  ): Promise<GuestbookQueueDto> =>
    transport.get(
      `/api/events/${encode(slug)}/guestbook`,
      {
        ...(query.status && query.status !== 'all' ? { status: query.status } : {}),
        limit: query.limit ?? 500,
      },
      signal,
    ),

  decideGuestbookEntry: (
    slug: string,
    entryId: string,
    decision: ModerationDecision,
  ): Promise<void> =>
    transport.patch(`/api/events/${encode(slug)}/guestbook/${encode(entryId)}/status`, {
      decision,
    }),

  /**
   * Where a voice message's recording is read from (spec 25): the `src` of the console's `<audio>`.
   * A URL and not a fetch: the browser streams it with ranges and the session cookie goes with it.
   * The server answers `403 guestbook.voiceSealed` while the secret holds, which the card never asks
   * for: it shows no player then.
   */
  guestbookVoiceUrl: (slug: string, entryId: string): string =>
    `/api/events/${encode(slug)}/guestbook/${encode(entryId)}/voice`,

  /** "Ouvrir maintenant" (spec 25): the owner lifts the secret for good. `200` with no body, also when it was open. */
  openGuestbookVoice: (slug: string): Promise<void> =>
    transport.post(`/api/events/${encode(slug)}/guestbook/voice/open`),

  /** "Garder les N messages en attente" (spec 25): every ready, pending voice is published at once. */
  keepPendingVoices: (slug: string): Promise<KeepPendingVoicesResponse> =>
    transport.post(`/api/events/${encode(slug)}/guestbook/voice/keep-pending`),

  moderateBulk: (
    slug: string,
    photoIds: readonly string[],
    decision: ModerationDecision,
  ): Promise<BulkModerationResponse> =>
    transport.post(`/api/events/${encode(slug)}/moderation/bulk`, { photoIds, decision }),

  /**
   * Deletes a photo for good: its row, its files and its place in the album, the book, the reel
   * and the archive. A moderator may delete any photo of their event, whatever its status
   * (`Photo.canBeDeletedBy`); nothing takes it back. `204`.
   */
  deletePhoto: (slug: string, photoId: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/photos/${encode(photoId)}`),

  /** Stars a published photo as a favourite (spec 08). Idempotent. */
  highlightPhoto: (slug: string, photoId: string): Promise<void> =>
    transport.put(`/api/events/${encode(slug)}/photos/${encode(photoId)}/highlight`),

  unhighlightPhoto: (slug: string, photoId: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/photos/${encode(photoId)}/highlight`),

  /** Stars the `limit` most liked photos; never removes a star. */
  preselectHighlights: (slug: string, limit: number): Promise<PreselectHighlightsResponse> =>
    transport.post(`/api/events/${encode(slug)}/highlights/preselect`, { limit }),

  /** The photo book (spec 04): its state, a request for one, and throwing it away. */
  albumBook: (slug: string, signal?: AbortSignal): Promise<AlbumBookDto> =>
    transport.get(`/api/events/${encode(slug)}/book`, undefined, signal),

  /** The plan a book of these options would have, for the live preview (nothing is written). */
  albumBookPreview: (
    slug: string,
    input: AlbumBookPreviewInput,
    signal?: AbortSignal,
  ): Promise<BookPreviewDto> =>
    transport.get(
      `/api/events/${encode(slug)}/book/preview`,
      {
        title: input.title,
        ...(input.subtitle === '' ? {} : { subtitle: input.subtitle }),
        style: input.style,
        ...(input.cover === undefined ? {} : { cover: input.cover }),
        ...(input.opener === undefined ? {} : { opener: input.opener }),
        selection: input.selection.kind,
        ...(input.selection.kind === 'best' ? { target: input.selection.target } : {}),
        showAuthors: String(input.showAuthors),
        showCaptions: String(input.showCaptions),
        includeGuestbook: String(input.includeGuestbook),
        ...(input.timeline === undefined ? {} : { timeline: input.timeline ? '1' : '0' }),
        ...(input.hourFooter === undefined ? {} : { hourFooter: input.hourFooter ? '1' : '0' }),
        ...(input.missions === true ? { missions: '1' } : {}),
        ...(input.endpapers === undefined ? {} : { endpapers: input.endpapers }),
        ...(input.guestbook === undefined ? {} : { guestbook: input.guestbook }),
        timeZone: input.timeZone,
      },
      signal,
    ),

  requestAlbumBook: (slug: string, body: AlbumBookInput): Promise<AlbumBookDto> =>
    transport.post(`/api/events/${encode(slug)}/book`, body),

  /** Validating a draft (spec 47): the revision the host read, and their word that they read the texts, the captions and the names. */
  validateBookDraft: (slug: string, revision: number): Promise<AlbumBookDto> =>
    transport.post(`/api/events/${encode(slug)}/book`, {
      fromDraft: { revision },
      acknowledged: true,
    }),

  deleteAlbumBook: (slug: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/book`),

  /** The host's draft of the book (spec 47): read (the tray by sixty from `tray`), made from the settings, dropped. */
  bookDraft: (slug: string, tray: number, signal?: AbortSignal): Promise<BookDraftDto> =>
    transport.get(
      `/api/events/${encode(slug)}/book/draft`,
      tray === 0 ? undefined : { tray },
      signal,
    ),
  createBookDraft: (slug: string, body: AlbumBookInput): Promise<BookDraftDto> =>
    transport.post(`/api/events/${encode(slug)}/book/draft`, body),
  /** The draft's pages as the preview draws them, with the fit of every text and where it comes from. */
  bookDraftPreview: (slug: string, signal?: AbortSignal): Promise<BookPreviewDto> =>
    transport.get(`/api/events/${encode(slug)}/book/draft/preview`, undefined, signal),
  /** One operation, on the revision the host read: `409 book.draftConflict` when it moved. */
  editBookDraft: (slug: string, revision: number, edit: BookEdit): Promise<BookDraftEditDto> =>
    transport.post(`/api/events/${encode(slug)}/book/draft/edits`, { revision, edit }),
  /** New settings on the draft: `dryRun` answers what it would cost without changing anything. The body is the whole of the options. */
  recomposeBookDraft: (
    slug: string,
    revision: number,
    options: BookOptionsV2,
    dryRun: boolean,
  ): Promise<BookDraftOptionsDto> =>
    transport.put(`/api/events/${encode(slug)}/book/draft/options`, { revision, options, dryRun }),
  deleteBookDraft: (slug: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/book/draft`),

  /** The verified archive of the album (spec 22): its state (`404 export.notFound` when there is none), and asking for one. */
  albumExport: (slug: string, signal?: AbortSignal): Promise<AlbumExportDto> =>
    transport.get(`/api/events/${encode(slug)}/export`, undefined, signal),

  /** `202`: the archive is queued, the host's screen is told by `export.changed` when it moves. */
  requestAlbumExport: (slug: string): Promise<AlbumExportDto> =>
    transport.post(`/api/events/${encode(slug)}/export`),

  highlights: (slug: string, signal?: AbortSignal): Promise<HighlightsDto> =>
    transport.get(`/api/events/${encode(slug)}/highlights`, undefined, signal),

  /** The preparation checklist of a draft (spec 38): every line ticked from a fact the server saw. */
  preparation: (slug: string, signal?: AbortSignal): Promise<PreparationDto> =>
    transport.get(`/api/events/${encode(slug)}/preparation`, undefined, signal),

  /** The host's word on a line: "Garder celle-ci", "Garder ce réglage", or the kit opened for printing. */
  acknowledgePreparation: (slug: string, key: AcknowledgeableKey): Promise<{ key: string }> =>
    transport.post(`/api/events/${encode(slug)}/preparation/ack`, { key }),

  /** Takes "Pas d'invitation" back (the only agreement that can be). */
  retractPreparation: (slug: string, key: 'invitations'): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/preparation/ack/${encode(key)}`),

  /** "Tester mon événement": a new rehearsal (the old one is erased). The link is **shown once**. */
  startTestSession: (slug: string): Promise<TestSessionDto> =>
    transport.post(`/api/events/${encode(slug)}/preparation/test`),

  /** "Oui, tout marche" and "Effacer et abandonner": erases the rehearsal now. */
  endTestSession: (slug: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/preparation/test`),

  /** Asks for the montage of the favourites (spec 08): `202`, then the panel reads its state. */
  requestReel: (slug: string): Promise<ReelDto> =>
    transport.post(`/api/events/${encode(slug)}/highlights/reel`),

  topPhotos: (slug: string, signal?: AbortSignal): Promise<{ items: readonly TopPhotoDto[] }> =>
    transport.get(`/api/events/${encode(slug)}/top-photos`, undefined, signal),

  listGuests: (slug: string, signal?: AbortSignal): Promise<GuestListResponse> =>
    transport.get(`/api/events/${encode(slug)}/guests`, undefined, signal),

  /** The host statistics page: derived figures, read again as the evening goes on (spec 05). */
  getEventStats: (slug: string, signal?: AbortSignal): Promise<EventStatsResponse> =>
    transport.get(`/api/events/${encode(slug)}/stats`, undefined, signal),

  revokeGuest: (slug: string, guestId: string): Promise<void> =>
    transport.post(`/api/events/${encode(slug)}/guests/${encode(guestId)}/revoke`),

  listModerators: (
    slug: string,
    signal?: AbortSignal,
  ): Promise<{ items: readonly ModeratorDto[] }> =>
    transport.get(`/api/events/${encode(slug)}/moderators`, undefined, signal),

  inviteModerator: (
    slug: string,
    input: ModeratorInvitationInput,
  ): Promise<ModeratorInviteResponse> =>
    transport.post(`/api/events/${encode(slug)}/moderators`, input),

  listModeratorInvitations: (
    slug: string,
    signal?: AbortSignal,
  ): Promise<{ items: readonly ModeratorInvitationDto[] }> =>
    transport.get(`/api/events/${encode(slug)}/moderators/invitations`, undefined, signal),

  revokeModeratorInvitation: (slug: string, invitationId: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/moderators/invitations/${encode(invitationId)}`),

  revokeModerator: (slug: string, userId: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/moderators/${encode(userId)}`),

  /** The owner makes a member co-host, or moderator again. */
  changeMemberRole: (
    slug: string,
    userId: string,
    role: 'moderator' | 'cohost',
  ): Promise<ModeratorDto> =>
    transport.patch(`/api/events/${encode(slug)}/moderators/${encode(userId)}`, { role }),

  /**
   * The host's list, with how the room is answering it (roadmap §2.1).
   *
   * No paging: `MAX_MISSIONS_PER_EVENT` is twelve, so the whole list is the page.
   */
  listMissions: (slug: string, signal?: AbortSignal): Promise<MissionListResponse> =>
    transport.get(`/api/events/${encode(slug)}/missions`, undefined, signal),

  createMission: (slug: string, input: MissionInput): Promise<MissionDto> =>
    transport.post(`/api/events/${encode(slug)}/missions`, input),

  /**
   * Both fields every time, and it answers `204`.
   *
   * A prompt and who it is asked of are one decision on one row of one form. The server
   * returns nothing because an edit touches no photograph and therefore has no reason to
   * re-count them — padding the answer with zeros would put a false number on the wire.
   * The caller refetches the list, which it is doing anyway on the `mission.changed`
   * signal this edit publishes.
   */
  updateMission: (slug: string, missionId: string, input: MissionInput): Promise<void> =>
    transport.patch(`/api/events/${encode(slug)}/missions/${encode(missionId)}`, input),

  /** Removes the prompt. Every photograph filed under it stays, unfiled. */
  deleteMission: (slug: string, missionId: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/missions/${encode(missionId)}`),

  /** What the console draws "Lancer" or "Arrêter" from: the running challenge, and the server's clock. */
  getChallenge: (slug: string, signal?: AbortSignal): Promise<HostChallengeResponse> =>
    transport.get(`/api/events/${encode(slug)}/challenge`, undefined, signal),

  /** Launches one of the event's missions for `durationSeconds` (15 to 1800). A moderator's. */
  startChallenge: (slug: string, input: ChallengeInput): Promise<ChallengeDto> =>
    transport.post(`/api/events/${encode(slug)}/challenge`, input),

  /** Stops the running challenge; `204` with nothing running, too. */
  stopChallenge: (slug: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/challenge`),

  /** The host's list, with the server's clock the states were derived at (spec 21). */
  listAnnouncements: (slug: string, signal?: AbortSignal): Promise<AnnouncementListResponse> =>
    transport.get(`/api/events/${encode(slug)}/announcements`, undefined, signal),

  /** Schedules an announcement, or launches it when `at` is absent. */
  createAnnouncement: (slug: string, input: AnnouncementInput): Promise<AnnouncementResponse> =>
    transport.post(`/api/events/${encode(slug)}/announcements`, input),

  /** Only the fields sent change; the server says which states allow which. */
  updateAnnouncement: (
    slug: string,
    id: string,
    input: AnnouncementPatchInput,
  ): Promise<AnnouncementResponse> =>
    transport.patch(`/api/events/${encode(slug)}/announcements/${encode(id)}`, input),

  /** "Lancer maintenant" and "Relancer": the server's clock, no countdown. */
  launchAnnouncement: (slug: string, id: string): Promise<AnnouncementResponse> =>
    transport.post(`/api/events/${encode(slug)}/announcements/${encode(id)}/launch`),

  /** In any state; one on screen leaves the wall at its next read. */
  deleteAnnouncement: (slug: string, id: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/announcements/${encode(id)}`),

  /**
   * "Reprendre pour tous les écrans" (spec 40): lifts the pause every projector obeys. Idempotent, a
   * moderator’s, and the answer is the wall remote’s state as the server holds it.
   */
  resumeWallRemote: (slug: string): Promise<WallRemoteResponseDto> =>
    transport.del(`/api/events/${encode(slug)}/wall-remote/pause`),

  /** The wall remote as the server holds it (spec 40): a moderator's read, `409 wallRemote.eventNotOpen` outside `live`. */
  wallRemote: (slug: string, signal?: AbortSignal): Promise<WallRemoteResponseDto> =>
    transport.get(`/api/events/${encode(slug)}/wall-remote`, undefined, signal),

  /** "Mettre tous les écrans en pause": idempotent; the pause ends only with `resumeWallRemote`. */
  pauseWallRemote: (slug: string): Promise<WallRemoteResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/wall-remote/pause`),

  /** Puts one photograph in front of the room for `seconds` (15, 30, 60 or 600), replacing the previous one. */
  featureWallPhoto: (slug: string, input: WallFeatureInput): Promise<WallRemoteResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/wall-remote/featured`, input),

  /** "Retirer de l’avant": the featuring stops at once. */
  clearWallFeatured: (slug: string): Promise<WallRemoteResponseDto> =>
    transport.del(`/api/events/${encode(slug)}/wall-remote/featured`),

  /**
   * Launches the moment of the event's ambiance on every screen at once (« Vive les mariés »...).
   * No body: the kind comes from the ambiance. Idempotent while it plays; `409 wallRemote.momentDisabled`
   * when the host switched moments off, `wallRemote.noMoment` when the ambiance has none to launch.
   */
  launchWallMoment: (slug: string): Promise<WallRemoteResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/wall-remote/moment`),

  /** Hides the join card on every screen for ten minutes. */
  hideWallQr: (slug: string): Promise<WallRemoteResponseDto> =>
    transport.put(`/api/events/${encode(slug)}/wall-remote/qr`),

  /** Brings the join card back before the ten minutes are up. */
  showWallQr: (slug: string): Promise<WallRemoteResponseDto> =>
    transport.del(`/api/events/${encode(slug)}/wall-remote/qr`),

  /** "Couper l’annonce": ends one that is counting down or showing, on every screen at once. A moderator's. */
  endAnnouncement: (slug: string, id: string): Promise<AnnouncementResponse> =>
    transport.post(`/api/events/${encode(slug)}/announcements/${encode(id)}/end`),

  /** The groups that send their photographs to the event, and whether this box has a bot (spec 27). A moderator's read. */
  channels: (slug: string, signal?: AbortSignal): Promise<ChannelsResponse> =>
    transport.get(`/api/events/${encode(slug)}/channels`, undefined, signal),

  /** The group stops sending its photographs here; the owner's. */
  unlinkChannel: (slug: string, bindingId: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/channels/${encode(bindingId)}`),

  /** The host's link: its status, never its address, which is not stored. */
  shareLink: (slug: string, signal?: AbortSignal): Promise<ShareLinkResponse> =>
    transport.get(`/api/events/${encode(slug)}/share-link`, undefined, signal),

  /** The round of the guests' mail of the current link, alone: what a page polls while the mails leave. */
  albumMailRound: (slug: string, signal?: AbortSignal): Promise<AlbumMailRoundResponse> =>
    transport.get(`/api/events/${encode(slug)}/share-link/mail`, undefined, signal),

  /** A new link, replacing the current one. The answer carries the address, once. */
  createShareLink: (slug: string, input: ShareLinkInput): Promise<ShareLinkCreated> =>
    transport.post(`/api/events/${encode(slug)}/share-link`, {
      ...(input.expiresInDays === undefined ? {} : { expiresInDays: input.expiresInDays }),
      ...(input.password === undefined || input.password === ''
        ? {}
        : { password: input.password }),
      ...(input.mailGuests === true ? { mailGuests: true } : {}),
    }),

  revokeShareLink: (slug: string): Promise<void> =>
    transport.del(`/api/events/${encode(slug)}/share-link`),

  /** Built here so the ZIP link and the wall link cannot drift from the API doc. */
  albumUrl: (slug: string): string => `/api/events/${encode(slug)}/album.zip`,

  /** The sealed archive (spec 22): a file of known size, an `ETag`, resumable. */
  albumExportUrl: (slug: string): string => `/api/events/${encode(slug)}/export.zip`,

  /** The finished photo book (spec 04), and the two files of its printer version (spec 26). */
  albumBookUrl: (slug: string): string => `/api/events/${encode(slug)}/book.pdf`,
  albumBookPrintUrl: (slug: string): string => `/api/events/${encode(slug)}/book-print.pdf`,
  albumBookCoverUrl: (slug: string): string => `/api/events/${encode(slug)}/book-cover.pdf`,

  /** The favourites as a ZIP (spec 08). */
  /** The finished montage, streamed with `Range`; every request is re-checked by the server. */
  reelUrl: (slug: string): string => `/api/events/${encode(slug)}/highlights/reel.mp4`,

  bestOfUrl: (slug: string): string => `/api/events/${encode(slug)}/best-of.zip`,

  /** The wall's channel. Public, because a projector has nobody to sign it in. */
  streamUrl: (slug: string): string => `/api/events/${encode(slug)}/stream`,

  /**
   * The console's channel. Same frames, `requireRole('moderator')` in front of them.
   *
   * Distinct from `streamUrl` on purpose, and not an alias for it. The console used to
   * open the public one: nothing looked broken, because the frames are identical — but a
   * screen that decides what reaches the room was holding an unauthenticated connection
   * to the one endpoint whose authorised twin exists precisely to avoid that. The two
   * will stop being identical the day moderation has to see rejected photos.
   */
  moderationStreamUrl: (slug: string): string => `/api/events/${encode(slug)}/moderation/stream`,
})
