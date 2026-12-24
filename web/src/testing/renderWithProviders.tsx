import { render, type RenderResult } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import type { ReactElement, ReactNode } from 'react'
import { vi } from 'vitest'
import { AboutProvider } from '../lib/AboutProvider'
import { ApiProvider } from '../lib/ApiProvider'
import { SessionProvider } from '../lib/SessionProvider'
import { ToastProvider } from '../design-system/components/ToastProvider'
import { DEFAULT_EVENT_THEME } from '../design-system/eventTheme'
import { LocaleProvider } from '../lib/i18n/LocaleProvider'
import { installDialogStub } from './dialogStub'
import { aSiteClientDefaults, aSiteInvitation, CLIENT_ID, noCeilings } from './siteFixtures'
import type { Api } from '../lib/api/client'
import { ApiError } from '../lib/http'
import { QUIET_VOICE_BOOK } from './guestbookVoiceFixtures'
import type {
  AlbumBookDto,
  BookDraftDto,
  BookDraftEditDto,
  BookDraftOptionsDto,
  BookPreviewDto,
  BookPreviewPageDto,
  BookPreviewPhotoDto,
  AlbumExportDto,
  EventMenuDto,
  InvitationAcceptedDto,
  InvitationPreviewDto,
  ModeratorInviteResponse,
  WallRemoteResponseDto,
} from '../lib/api/dto'
import { aSiteServer } from './aSiteServer'
import { aSiteStats } from './aSiteStats'
import type { Locale } from '../lib/i18n/locale'
import type {
  About,
  AnnouncementDto,
  ClientLimitsDto,
  ClipJobDto,
  CurrentUserDto,
  EventStatsResponse,
  EventDto,
  EventSettingsDto,
  EventSummaryDto,
  GalleryDto,
  GalleryPhotoDto,
  GuestInviteDto,
  GuestInvitePageDto,
  GuestOwnRsvpDto,
  GuestOwnRsvpResponseDto,
  GuestRsvpCreatedDto,
  GuestRsvpPageDto,
  RsvpDto,
  RsvpFormResponseDto,
  RsvpListResponseDto,
  GuestHouseholdResponseDto,
  GuestInviteAddressDto,
  HouseholdDto,
  HouseholdImportResponseDto,
  HouseholdListResponseDto,
  HouseholdResponseDto,
  RsvpResponseDto,
  RsvpSettingsDto,
  RsvpStatsDto,
  GuestPhotoDto,
  GuestMissionDto,
  JoinResponse,
  MissionDto,
  ModeratorDto,
  ModerationDecision,
  ModerationPhotoDto,
  PhotoStatus,
  PreparationDto,
  PrivacyNoticeDto,
  PrivacyNoticeState,
  PublicEventDto,
  SessionResponse,
  ShareLinkDto,
  WallItemDto,
  WallAnnouncementDto,
  WallGuestbookMessageDto,
  WallMissionDto,
  WallResponse,
  ActivationPeriod,
} from '../lib/api/dto'

/**
 * The component-test harness.
 *
 * Two jobs: hand a component the providers it would have in the real app, and hand the
 * test a complete fake `Api` it can assert against. No test stubs `fetch`, and no test
 * imports the real `api` singleton — that is what makes a component test a statement
 * about the component rather than about the transport.
 */

installDialogStub()

/** Fixed, because a snapshot of "now" is a test that fails at midnight. */
const CREATED_AT = '2026-06-20T21:04:11.031Z'

export const aPublicEvent = (overrides: Partial<PublicEventDto> = {}): PublicEventDto => ({
  slug: 'camille-et-sacha',
  name: 'Camille & Sacha',
  allowCaptions: true,
  allowReactions: true,
  maxUploadBytes: 25_000_000,
  maxFilesPerUpload: 20,
  // Video on by default in tests, because the interesting cases are the ones where a
  // guest can actually send one; a screen that hides the control is one assertion away
  // with `allowClips: false`.
  allowClips: true,
  maxClipBytes: 80_000_000,
  maxClipSeconds: 15,
  // The default theme, so a component test asserts the product's own look unless it
  // says otherwise — the same starting point an event that chose nothing has.
  theme: DEFAULT_EVENT_THEME,
  ...overrides,
})

/**
 * One client as `GET /api/me/limits` answers for its own member: an owner of a client with a
 * ceiling on events and on storage, both well below their lines, so a test says what it moves.
 */
export const aClientLimits = (overrides: Partial<ClientLimitsDto> = {}): ClientLimitsDto => ({
  id: 'client-1',
  name: 'Atelier Alpha',
  role: 'owner',
  suspended: false,
  ceilings: {
    maxEvents: 5,
    maxTotalBytes: 5_000_000_000,
    maxEventQuotaBytes: null,
    maxRetentionDays: null,
    clipsAllowed: true,
    booksAllowed: true,
    channelsAllowed: false,
    liveAllowed: true,
    maxLiveDays: null,
    maxEventsPerPeriod: null,
    periodStartedAt: null,
  },
  usage: { events: 1, eventsCreatedInPeriod: 1, usedBytes: 1_000_000 },
  meters: [
    { kind: 'events', used: 1, max: 5, level: 'ok' },
    { kind: 'storage', used: 1_000_000, max: 5_000_000_000, level: 'ok' },
  ],
  firstEventDay: null,
  ...overrides,
})

/**
 * What `GET /api/about` answers. A recognisable build with its own source address, **not**
 * the build-time defaults the test run injects (`vitest.config.ts`), so a test can tell
 * "the footer is showing what the server said" from "the footer never heard back".
 */
export const anAbout = (overrides: Partial<About> = {}): About => ({
  name: 'EventSlide',
  version: '9.9.9-server',
  license: 'AGPL-3.0-only',
  sourceUrl: 'https://git.example.org/me/eventslide/tree/v9.9.9-server',
  links: {},
  // A box that set nothing: the host may type an address, and none gets a random ending.
  features: {
    siteAdmin: false,
    forgotPassword: false,
    hostMail: false,
    signup: 'off',
    customSlugs: true,
    slugSuffix: 'none',
  },
  ...overrides,
})

/** An open shared gallery, as a guest holding its link is shown it (roadmap §4.1). */
export const aGallery = (overrides: Partial<GalleryDto> = {}): GalleryDto => ({
  eventName: 'Camille & Sacha',
  theme: DEFAULT_EVENT_THEME,
  photoCount: 2,
  expiresAt: '2026-07-20T21:00:00.000Z',
  archiveUrl: '/api/gallery-media/link-1/album.zip?e=1&s=signature',
  signupInvite: true,
  ...overrides,
})

/**
 * One row of the host's list of evenings (`GET /api/events`), in the product's own look and with no
 * printed start (`startsAt` is absent, like the server leaves it out): a test says what it moves
 * (`startsAt`, `theme`) (spec 42).
 */
export const anEventSummary = (overrides: Partial<EventSummaryDto> = {}): EventSummaryDto => ({
  id: 'event-1',
  slug: 'camille-et-sacha',
  name: 'Camille & Sacha',
  status: 'live',
  photoCount: 42,
  pendingCount: 0,
  publishedCount: 42,
  guestCount: 18,
  usedBytes: 2_400_000,
  createdAt: CREATED_AT,
  theme: DEFAULT_EVENT_THEME,
  role: 'owner',
  ...overrides,
})

/** The page of a guest invitation, as a guest opening the link before the party is shown it (spec 29). */
export const aGuestInvitePage = (
  overrides: Partial<GuestInvitePageDto> = {},
): GuestInvitePageDto => ({
  signupInvite: true,
  state: 'upcoming',
  title: 'Léa fête ses 40 ans',
  when: {
    startsAt: '2026-12-12T18:00:00.000Z',
    startTimeKnown: true,
    endsAt: '2026-12-13T01:00:00.000Z',
    timeZone: 'Europe/Paris',
  },
  venueName: 'La Guinguette du Port',
  address: '12 quai de la Loire\n44000 Nantes',
  message: 'Apéro à 19 h, dîner à 20 h 30.',
  language: 'fr',
  accentHue: 305,
  // The same look as `accentHue` says, without a venue photograph (spec 42).
  theme: DEFAULT_EVENT_THEME,
  // Replies are not asked until a test says so: the page of spec 29 as it was.
  rsvp: aGuestRsvpPage({ state: 'off' }),
  ...overrides,
})

/** The host's reading of the replies' settings (spec 30): switched off, the defaults of a plain party. */
export const aRsvpSettings = (overrides: Partial<RsvpSettingsDto> = {}): RsvpSettingsDto => ({
  invited: true,
  enabled: false,
  deadline: null,
  closedAt: null,
  form: {
    maybe: true,
    partySize: { enabled: true, max: 4 },
    kidsSeparate: true,
    diet: true,
    companionNames: false,
    meals: { enabled: false, options: [] },
    questions: [],
    visibility: 'off',
    capacity: null,
    moments: [],
    absentNote: true,
  },
  state: 'off',
  closesAt: '2026-12-12T18:00:00.000Z',
  erasedAt: null,
  ...overrides,
})

/** One reply as the host reads it (spec 30): a yes of two adults and a child, typed by the guest. */
export const anRsvp = (overrides: Partial<RsvpDto> = {}): RsvpDto => ({
  id: 'd1000000-0000-4000-8000-000000000001',
  householdId: null,
  name: 'Léa Martin',
  answer: 'yes',
  adults: 2,
  kids: 1,
  diet: null,
  message: null,
  source: 'open',
  hasMail: false,
  mailOnPromote: false,
  details: { companions: [], meals: [], answers: [], moments: [], showName: false },
  createdAt: '2026-11-20T10:00:00.000Z',
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...overrides,
})

/** One household of the guest list (spec 30, lot 3): the Martins, four places, no reply yet. */
export const aHousehold = (overrides: Partial<HouseholdDto> = {}): HouseholdDto => ({
  id: 'd2000000-0000-4000-8000-000000000001',
  name: 'Famille Martin',
  places: 4,
  moments: null,
  token: '7QX0M4TZ2KD9WB3H',
  remindedAt: null,
  createdAt: '2026-11-23T10:00:00.000Z',
  updatedAt: '2026-11-23T10:00:00.000Z',
  reply: null,
  ...overrides,
})

/** The figures of no reply at all. */
export const anRsvpStats = (overrides: Partial<RsvpStatsDto> = {}): RsvpStatsDto => ({
  yes: { responses: 0, people: 0, adults: 0, kids: 0 },
  maybe: { responses: 0, people: 0 },
  no: { responses: 0 },
  waitlist: { responses: 0, people: 0 },
  diets: [],
  meals: [],
  noReply: { households: 0, places: 0 },
  moments: [],
  noMoment: { responses: 0, people: 0 },
  ...overrides,
})

/** What the page says about answering (spec 30): open, the form of a plain party, no deadline. */
export const aGuestRsvpPage = (overrides: Partial<GuestRsvpPageDto> = {}): GuestRsvpPageDto => ({
  state: 'open',
  deadline: null,
  form: {
    maybe: true,
    partySize: { enabled: true, max: 4 },
    kidsSeparate: true,
    diet: true,
    companionNames: false,
    meals: { enabled: false, options: [] },
    questions: [],
    visibility: 'off',
    moments: [],
    limited: false,
  },
  absentNoteAvailable: false,
  mailOffered: false,
  ...overrides,
})

/** A guest's own reply, as they read it back. */
export const aGuestOwnRsvp = (overrides: Partial<GuestOwnRsvpDto> = {}): GuestOwnRsvpDto => ({
  name: 'Léa Martin',
  answer: 'yes',
  adults: 2,
  kids: 1,
  diet: null,
  message: null,
  companions: [],
  meals: [],
  answers: [],
  moments: [],
  showName: false,
  absentNoteSent: false,
  updatedAt: '2026-11-20T10:00:00.000Z',
  ...overrides,
})

/** The host's reading of an invitation they have written and not yet switched on (spec 29). */
export const aGuestInviteHost = (overrides: Partial<GuestInviteDto> = {}): GuestInviteDto => ({
  configured: true,
  enabled: false,
  url: 'https://photos.example.test/i/7QX0M4TZ2KD9WB3H',
  title: 'Léa fête ses 40 ans',
  startsAt: '2027-12-11T18:00:00.000Z',
  startTimeKnown: true,
  endsAt: '2027-12-12T01:00:00.000Z',
  timeZone: 'Europe/Paris',
  venueName: 'La Guinguette du Port',
  address: '12 quai de la Loire\n44000 Nantes',
  message: 'Apéro à 19 h.',
  language: 'fr',
  practicalInfo: [],
  addressAfterReply: false,
  defaultTitle: 'Camille & Sacha',
  defaultStartsAt: null,
  ...overrides,
})

/** One tile of the gallery. The URLs name their rendition, so a test can tell them apart. */
export const aGalleryPhoto = (overrides: Partial<GalleryPhotoDto> = {}): GalleryPhotoDto => {
  const id = overrides.id ?? 'photo-1'
  return {
    id,
    kind: 'photo',
    width: 4032,
    height: 3024,
    caption: null,
    previewUrl: `/api/gallery-media/link-1/${id}/thumb?e=1&s=a`,
    viewUrl: `/api/gallery-media/link-1/${id}/display?e=1&s=b`,
    downloadUrl: `/api/gallery-media/link-1/${id}/original?e=1&s=c`,
    ...overrides,
  }
}

/** The host's current link, open, with no password. */
export const aShareLink = (overrides: Partial<ShareLinkDto> = {}): ShareLinkDto => ({
  id: 'link-1',
  createdAt: CREATED_AT,
  expiresAt: '2026-07-20T21:04:11.031Z',
  hasPassword: false,
  available: true,
  ...overrides,
})

/** One of the host's prompts, as the room sees it. Unanswered by default. */
export const aWallGuestbookMessage = (
  overrides: Partial<WallGuestbookMessageDto> = {},
): WallGuestbookMessageDto => ({
  id: 'entry-1',
  text: 'Une soirée merveilleuse',
  authorName: 'Léa',
  displayMs: 8_000,
  ...overrides,
})

/**
 * One scheduled announcement as the wall reads it (spec 21): a fullscreen one by default, five
 * minutes of countdown and thirty seconds on screen, `at` given in milliseconds of the server's clock.
 */
export const aWallAnnouncement = (
  atMs: number,
  overrides: Partial<WallAnnouncementDto> = {},
): WallAnnouncementDto => ({
  id: 'announcement-1',
  text: 'Le gâteau arrive',
  kind: 'fullscreen',
  at: new Date(atMs).toISOString(),
  durationSeconds: 30,
  countdownSeconds: 300,
  ...overrides,
})

export const aWallMission = (overrides: Partial<WallMissionDto> = {}): WallMissionDto => ({
  id: 'mission-1',
  prompt: 'un selfie avec les mariés',
  scope: 'guest',
  achieved: false,
  completedByGuests: 0,
  ...overrides,
})

/** One of the host's prompts, on the host's console. */
export const aMission = (overrides: Partial<MissionDto> = {}): MissionDto => ({
  id: 'mission-1',
  prompt: 'un selfie avec les mariés',
  scope: 'guest',
  achieved: false,
  publishedPhotos: 0,
  completedByGuests: 0,
  ...overrides,
})

/** One announcement on the host's console: a fullscreen card, thirty seconds, a five-minute countdown, upcoming. */
export const anAnnouncement = (overrides: Partial<AnnouncementDto> = {}): AnnouncementDto => ({
  id: 'announcement-1',
  text: 'Le gâteau arrive',
  kind: 'fullscreen',
  at: '2026-06-20T21:30:00.000Z',
  durationSeconds: 30,
  countdownSeconds: 300,
  state: 'upcoming',
  ...overrides,
})

/** The wall remote as the server answers it: nothing set, at a fixed server instant. */
export const aWallRemote = (
  overrides: Partial<WallRemoteResponseDto> = {},
): WallRemoteResponseDto => ({
  paused: false,
  pausedAt: null,
  featured: null,
  qrHiddenUntil: null,
  moment: null,
  momentOffer: null,
  serverNowMs: Date.now(),
  screens: 0,
  ...overrides,
})

/** One row of the guest's checklist. Still to do by default. */
export const aGuestMission = (overrides: Partial<GuestMissionDto> = {}): GuestMissionDto => ({
  id: 'mission-1',
  prompt: 'un selfie avec les mariés',
  scope: 'guest',
  done: false,
  ...overrides,
})

/**
 * What the product's default event tells a guest (roadmap §5.1): moderated, kept until the
 * host deletes it, fifteen minutes to take a photo back. The revision is whatever the
 * server would have minted; a test that cares about one sets it.
 */
export const aPrivacyNotice = (overrides: Partial<PrivacyNoticeDto> = {}): PrivacyNoticeDto => ({
  revision:
    'publication=afterReview;audiences=wall+guestFeed+organisers+sharedGallery;retention=none;selfRemoval=900;selfErase=phone',
  publication: 'afterReview',
  audiences: ['wall', 'guestFeed', 'organisers', 'sharedGallery'],
  retentionDays: null,
  selfRemovalSeconds: 900,
  ...overrides,
})

/**
 * A notice and where the device stands with it. **Already read, by default** — the
 * standing of every guest a screen test is not about, so the picker is on screen for
 * the tests that exercise it. A test about the notice says `none` or `outdated`.
 */
export const aPrivacyNoticeState = (
  overrides: Partial<PrivacyNoticeState> = {},
): PrivacyNoticeState => ({
  notice: aPrivacyNotice(),
  acknowledgement: 'current',
  ...overrides,
})

export const aJoinResponse = (overrides: Partial<JoinResponse> = {}): JoinResponse => ({
  guestId: 'guest-1',
  displayName: 'Léa',
  event: aPublicEvent(),
  // Unread: a join is where a new device arrives, and that is the realistic answer.
  privacyNotice: aPrivacyNoticeState({ acknowledgement: 'none' }),
  ...overrides,
})

export const aWallItem = (overrides: Partial<WallItemDto> = {}): WallItemDto => ({
  id: 'photo-1',
  displayUrl: '/api/events/camille-et-sacha/photos/photo-1/display',
  thumbUrl: '/api/events/camille-et-sacha/photos/photo-1/thumb',
  width: 2560,
  height: 1707,
  caption: 'Les confettis',
  authorName: 'Léa',
  createdAt: CREATED_AT,
  // A photograph unless a test says otherwise. The clip facet is `null`-valued rather
  // than absent on the wire, so no surface tests for a missing key.
  kind: 'photo',
  videoUrl: null,
  durationMs: null,
  ...overrides,
})

/**
 * A clip, as every surface that can hold one receives it.
 *
 * `thumbUrl` and `displayUrl` point at the **poster**, exactly as the server presents
 * them — which is what lets the four layouts that do not play video render one with no
 * branch of their own, and what a test would quietly lose by inventing its own row.
 */
export const aWallClip = (overrides: Partial<WallItemDto> = {}): WallItemDto =>
  aWallItem({
    id: 'clip-1',
    displayUrl: '/api/events/camille-et-sacha/photos/clip-1/poster',
    thumbUrl: '/api/events/camille-et-sacha/photos/clip-1/poster',
    kind: 'clip',
    videoUrl: '/api/events/camille-et-sacha/photos/clip-1/video',
    durationMs: 8_000,
    ...overrides,
  })

export const aWallResponse = (overrides: Partial<WallResponse> = {}): WallResponse => ({
  event: { slug: 'camille-et-sacha', name: 'Camille & Sacha' },
  // Present, because a real server presents it, and because the field is optional on the
  // DTO: an omitted key is invisible to the `Object.keys` walk in
  // `useWallPlaylist.settings.test.ts`, which would exempt it from the very enumeration
  // written to stop a settings field going uncompared. The same code as `anEventDto`
  // below, so a test that renders both reads one value.
  //
  // It also makes the wall's invitation real by default — the empty state carries the QR
  // and the code, and a wall with items reserves its bottom-right corner for the join
  // card. A test that wants the server build which presents no code has to delete the
  // key, not override it: `exactOptionalPropertyTypes` rejects `joinCode: undefined`
  // against an optional-but-not-nullable field. `WallPage.test.tsx` spells that out once,
  // as `withoutJoinCode`.
  joinCode: 'H7K2QM',
  // The link the QR encodes, as the server builds it from `PUBLIC_URL`. A different origin
  // from the jsdom page's on purpose: the wall must render *this* value, and a fixture that
  // matched `window.location.origin` would keep passing if the browser went back to
  // inventing the URL itself.
  joinUrl: 'https://photos.example/join/H7K2QM',
  // An open event, which is what nearly every wall is. Present rather than omitted for the
  // reason `joinCode` is: an omitted key is invisible to the enumeration in
  // `useWallPlaylist.settings.test.ts`, which is what guards the comparison of this field.
  acceptsGuests: true,
  revision: 'rev-1',
  items: [],
  slideIntervalMs: 8_000,
  // `interval + CROSSFADE_MS`, which is 800 — not 520. The wrong pair sat here and in
  // `docs/API.md` while three arguments in this change rest on that arithmetic.
  kenBurnsDurationMs: 8_800,
  layout: 'spotlight',
  // Present for the reason `theme` is: the sweep in `useWallPlaylist.settings.test.ts` must see it.
  layoutChosen: false,
  // Spec 11: present so the sweep in `useWallPlaylist.settings.test.ts` sees them.
  souvenirCount: null,
  souvenirCounter: false,
  newPhotoSignal: false,
  freshLane: true,
  tilt: true,
  showTime: false,
  joinCard: { visible: true, scale: 1, placement: 'bottom-end', qrOnly: false },
  sound: { enabled: false, tone: 'chime', volume: 50 },
  momentEnabled: true,
  reactionsEnabled: true,
  guestSaveEnabled: true,
  signupInvite: true,
  // The product's own look, which spreads no attribute at all — so a wall built from this
  // renders the DOM it rendered before theming existed, and every negative assertion about
  // that DOM still means what it says. It is here rather than omitted because `theme` is
  // optional on the response, and an omitted key is invisible to
  // `useWallPlaylist.settings.test.ts`, which enumerates what a real server sends: the
  // staleness guard had never once been asked about the theme.
  theme: DEFAULT_EVENT_THEME,
  // Empty, which is what nearly every event sends: a wall with no prompts draws no panel,
  // and the committed visual baselines are of exactly that wall. Present rather than
  // omitted for the reason `theme` is — an omitted key is invisible to the enumeration in
  // `useWallPlaylist.settings.test.ts`.
  missions: [],
  // The language the room's screen speaks. Present rather than omitted for the reason
  // `theme` and `missions` above are: the field is optional on the response, and an
  // omitted key is invisible to the `Object.keys` walk in
  // `useWallPlaylist.settings.test.ts` — which is the enumeration written precisely so a
  // settings field cannot go uncompared. A test that wants the server build which
  // predates the field deletes the key rather than overriding it.
  wallLanguage: 'fr',
  // The server's clock at the read, and no challenge: present rather than omitted for the same
  // reason (the enumeration in `useWallPlaylist.settings.test.ts` cannot see an omitted key).
  serverNowMs: 1_782_000_000_000,
  challenge: null,
  ...overrides,
})

export const aGuestPhoto = (overrides: Partial<GuestPhotoDto> = {}): GuestPhotoDto => ({
  id: 'photo-1',
  status: 'pending',
  thumbUrl: '/api/events/camille-et-sacha/photos/photo-1/thumb',
  caption: null,
  createdAt: CREATED_AT,
  // The server computes this from the grace window and the status. A component must
  // never recompute it: that divergence is why 1.0 offered a delete button that 403'd.
  canDelete: true,
  missionPrompt: null,
  answeredChallenge: false,
  kind: 'photo',
  videoUrl: null,
  durationMs: null,
  ...overrides,
})

/**
 * What the server's status machine answers for each status, as it reaches the wire.
 *
 * A fixture, not the rule: the rule is `allowedDecisionsFrom` on the server and its own
 * tests pin it. The console renders what it is told, and a test that wants a photo the
 * server would not offer a button on overrides `allowedDecisions` explicitly.
 */
const DECISIONS_FROM: Readonly<Record<PhotoStatus, readonly ModerationDecision[]>> = {
  pending: ['publish', 'reject'],
  published: ['reject', 'hide'],
  rejected: ['publish'],
  hidden: ['publish', 'reject'],
}

export const aModerationPhoto = (
  overrides: Partial<ModerationPhotoDto> = {},
): ModerationPhotoDto => ({
  id: 'photo-1',
  status: 'pending',
  allowedDecisions: DECISIONS_FROM[overrides.status ?? 'pending'],
  thumbUrl: '/api/events/camille-et-sacha/photos/photo-1/thumb',
  displayUrl: '/api/events/camille-et-sacha/photos/photo-1/display',
  width: 2560,
  height: 1707,
  caption: null,
  authorName: 'Léa',
  createdAt: CREATED_AT,
  kind: 'photo',
  videoUrl: null,
  durationMs: null,
  ...overrides,
})

/** The same row when it is fifteen seconds of video the host has to watch. */
export const aModerationClip = (overrides: Partial<ModerationPhotoDto> = {}): ModerationPhotoDto =>
  aModerationPhoto({
    id: 'clip-1',
    thumbUrl: '/api/events/camille-et-sacha/photos/clip-1/poster',
    displayUrl: '/api/events/camille-et-sacha/photos/clip-1/poster',
    kind: 'clip',
    videoUrl: '/api/events/camille-et-sacha/photos/clip-1/video',
    durationMs: 8_000,
    ...overrides,
  })

/** `wall` is partial in the overrides and merged key by key, as the server does. */
export const eventSettings = (
  overrides: Omit<Partial<EventSettingsDto>, 'wall'> & {
    wall?: Partial<EventSettingsDto['wall']>
  } = {},
): EventSettingsDto => {
  const { wall, ...rest } = overrides
  return {
    moderation: 'manual',
    allowCaptions: true,
    allowReactions: true,
    allowClips: true,
    allowTelegram: false,
    allowGuestbook: true,
    allowGuestSave: true,
    guestbookOnWall: true,
    guestSignupInvite: true,
    guestbookVoice: { enabled: false, sealed: false, opensAtMs: null },
    allowGuestSelfDelete: true,
    guestSelfDeleteGraceSeconds: 300,
    retentionDays: null,
    maxPhotosPerGuest: null,
    // Spec 23: off until the host turns the mode on.
    reveal: { enabled: false, at: null, film: false },
    theme: DEFAULT_EVENT_THEME,
    // French, which is what an event created before this setting existed reads back as —
    // and what a host who has not touched the control still has. A test that wants the
    // projector in another language overrides it.
    wallLanguage: 'fr',
    // Nothing chosen on the wall: today's behaviour (spec 13).
    wall: {
      layout: null,
      slideIntervalMs: null,
      freshLane: true,
      tilt: true,
      showTime: false,
      qrVisible: true,
      qrScale: 1,
      qrPlacement: 'bottom-end',
      qrOnly: true,
      soundEnabled: false,
      momentEnabled: true,
      soundTone: 'chime',
      soundVolume: 50,
      // Spec 11: both off until the host asks.
      souvenirCounter: false,
      newPhotoSignal: false,
      // Spec 09: off.
      mixedEnabled: false,
      mixedWallSeconds: 180,
      mixedSlideshowSeconds: 60,
      ...wall,
    },
    ...rest,
  }
}

export const anEventDto = (overrides: Partial<EventDto> = {}): EventDto => ({
  id: 'event-1',
  slug: 'camille-et-sacha',
  name: 'Camille & Sacha',
  status: 'live',
  photoCount: 0,
  pendingCount: 0,
  publishedCount: 0,
  guestCount: 0,
  usedBytes: 0,
  createdAt: CREATED_AT,
  joinCode: 'H7K2QM',
  joinUrl: 'https://photos.example/join/H7K2QM',
  quotaBytes: 5_000_000_000,
  settings: eventSettings(),
  startsAt: null,
  endsAt: null,
  timeZone: null,
  startTimeKnown: false,
  closedAt: null,
  scheduledOpenAt: null,
  scheduledCloseAt: null,
  scheduleDiscardedAt: null,
  role: 'owner',
  ...overrides,
})

/** A photograph of a book preview, as the API serves it. */
export const aPreviewPhoto = (
  id: string,
  overrides: Partial<BookPreviewPhotoDto> = {},
): BookPreviewPhotoDto => ({
  id,
  width: 4000,
  height: 3000,
  thumbUrl: `/api/events/camille/photos/${id}/thumb`,
  displayUrl: `/api/events/camille/photos/${id}/display`,
  caption: null,
  author: null,
  mission: null,
  missionLabel: null,
  authorLabel: null,
  hearts: 0,
  time: '21:47',
  photoNumber: 1,
  selectionNumber: 1,
  byline: 'Photo\u00a0: Léa, 21:47',
  ...overrides,
})

/** A page of a book preview; its slots default to none. */
export const aPreviewPage = (
  template: string,
  photos: readonly BookPreviewPhotoDto[] = [],
  boxes: BookPreviewPageDto['boxes'] = [],
  slots: BookPreviewPageDto['slots'] = [],
  overrides: Partial<BookPreviewPageDto> = {},
): BookPreviewPageDto => ({
  template,
  span: 1,
  chapter: null,
  photos,
  hourFoot: null,
  folio: null,
  slots,
  boxes,
  messages: [],
  lead: null,
  firstMessages: false,
  circled: [],
  sheet: null,
  empties: [],
  stickerRange: null,
  ...overrides,
})

/**
 * The plan of a small book: cover, the evening in numbers, a page of one photograph, a page of two,
 * the thanks and the closing page (six plan pages, eight in the file).
 */
export const aBookPreview = (overrides: Partial<BookPreviewDto> = {}): BookPreviewDto => ({
  style: 'classique',
  look: {
    fullBleed: false,
    polaroid: false,
    mount: 'none',
    cover: 'plain',
    captionStyle: 'plain',
    chapterOpener: 'centered',
    completionPage: false,
    minBodySize: 9,
  },
  colours: {
    paper: '#f8f5ef',
    ink: '#2b2622',
    accent: '#c9a56b',
    accentText: '#7a5a22',
    accentStrong: '#8f6a2a',
    accentInk: '#ffffff',
    accentOnGlass: '#444444',
    accentOnFilm: '#e0891f',
  },
  language: 'fr',
  cover: {
    title: 'Mariage',
    subtitle: '14 juin 2026',
    photo: aPreviewPhoto('p1'),
    front: null,
    roll: [],
    back: null,
  },
  pages: [
    aPreviewPage('title', [], [{ x: 20, y: 36, w: 60, h: 22 }]),
    aPreviewPage(
      'stats',
      [],
      [
        { x: 15, y: 26, w: 32, h: 20 },
        { x: 53, y: 26, w: 32, h: 20 },
        { x: 15, y: 54, w: 32, h: 20 },
        { x: 53, y: 54, w: 32, h: 20 },
      ],
    ),
    aPreviewPage(
      'single',
      [aPreviewPhoto('p1', { caption: 'Le gâteau', author: 'Léa' })],
      [{ x: 12, y: 80, w: 76, h: 6 }],
      [
        {
          x: 12,
          y: 10,
          w: 76,
          h: 66,
          contain: true,
          hero: true,
          caption: { room: 0, box: null, credit: null },
        },
      ],
    ),
    aPreviewPage(
      'twoStack',
      [aPreviewPhoto('p2'), aPreviewPhoto('p3')],
      [],
      [
        {
          x: 17,
          y: 8,
          w: 66,
          h: 41,
          contain: false,
          hero: false,
          caption: { room: 0, box: null, credit: null },
        },
        {
          x: 17,
          y: 51,
          w: 66,
          h: 41,
          contain: false,
          hero: false,
          caption: { room: 0, box: null, credit: null },
        },
      ],
    ),
    aPreviewPage(
      'thanks',
      [],
      [
        { x: 15, y: 12, w: 70, h: 8 },
        { x: 13, y: 30, w: 74, h: 50 },
      ],
    ),
    aPreviewPage(
      'end',
      [],
      [
        { x: 15, y: 40, w: 70, h: 10 },
        { x: 25, y: 86, w: 50, h: 4 },
      ],
    ),
  ],
  pageCount: 8,
  photoCount: 3,
  albumPhotos: 42,
  chapters: [],
  gazette: null,
  riso: null,
  curve: null,
  hourFooter: false,
  contents: [],
  stats: { photos: 3, photographers: 1, hearts: 0, messages: 0 },
  texts: {
    contents: 'Sommaire',
    statsTitle: 'La soirée en chiffres',
    statPhotos: 'photos partagées',
    statPhotographers: 'photographes',
    statHearts: 'cœurs envoyés',
    statMessages: "mots dans le livre d'or",
    favourites: 'Les coups de cœur',
    guestbook: "Le livre d'or",
    createdWith: 'Album créé avec EventSlide',
    circledNote: 'Les vues cerclées au crayon sont agrandies sur les pages suivantes.',
    emptyCase: 'non retenue',
    collectionComplete: 'Collection complète',
    cahier: {
      header: 'Les photos de la soirée',
      name: 'Nom',
      subject: 'Matière',
      year: 'Année',
      yearValue: '2026',
    },
    hourSuffix: '\u00a0h',
  },
  completion: { kept: 3, total: 3, holes: false },
  thanks: {
    heading: 'Merci à nos 1 photographes',
    headingBox: { x: 9, y: 9, w: 82, h: 12 },
    names: ['Léa'],
    size: 28,
    align: 'left',
    lines: [{ text: 'Léa', box: { x: 9, y: 24, w: 82, h: 6 } }],
  },
  closing: null,
  closingNotes: [],
  ...overrides,
})

/** The book's state when none was ever asked for: the album's counts, and what the box offers. */
export const aNoBook = (
  albumCounts: { photos: number; messages: number } = { photos: 42, messages: 0 },
  offer: { maxPhotos: number; maxMessages: number; printVersion: boolean } = {
    maxPhotos: 300,
    maxMessages: 60,
    printVersion: true,
  },
): AlbumBookDto => ({ status: 'none', albumCounts, offer, requestsLeftToday: 3, draft: null })

/** The host's draft of the book (spec 47): the plan of `aBookPreview` with its pages named, nothing edited, a clean proof. */
export const aBookDraft = (overrides: Partial<BookDraftDto> = {}): BookDraftDto => ({
  revision: 1,
  options: {
    title: 'Mariage',
    subtitle: '',
    language: 'fr',
    style: 'classique',
    selection: { kind: 'all' },
    showAuthors: true,
    showCaptions: true,
    includeGuestbook: false,
    printVersion: false,
    timeZone: 'Europe/Paris',
  },
  plan: {
    pages: [
      { id: 'p1', template: 'title', slots: [] },
      { id: 'p2', template: 'stats', slots: [] },
      { id: 'p3', template: 'single', slots: [{ photoId: 'p1' }] },
      { id: 'p4', template: 'twoStack', slots: [{ photoId: 'p2' }, { photoId: 'p3' }] },
      { id: 'p5', template: 'thanks', slots: [] },
      { id: 'p6', template: 'end', slots: [] },
    ],
  },
  edits: {
    texts: {},
    dedication: null,
    chapters: {},
    captions: {},
    coverPhoto: null,
    focal: {},
    removedPhotos: [],
    guestbook: { excluded: [], quote: null },
    textPages: [],
  },
  acks: [],
  notices: [],
  composedAt: '2026-12-19T10:00:00.000Z',
  proof: { block: [], check: [], acked: [], ok: [], info: [] },
  tray: {
    photos: [
      { id: 't1', thumbUrl: '/api/events/camille/photos/t1/thumb', hearts: 0 },
      { id: 't2', thumbUrl: '/api/events/camille/photos/t2/thumb', hearts: 0 },
    ],
    total: 2,
  },
  ...overrides,
})

/** The preview of `aBookDraft`: the pages carry their ids, as the draft preview serves them. */
export const aBookDraftPreview = (overrides: Partial<BookPreviewDto> = {}): BookPreviewDto => {
  const base = aBookPreview()
  return {
    ...base,
    pages: base.pages.map((page, index) => ({ ...page, id: `p${index + 1}` })),
    ...overrides,
  }
}

/** A book of the given status, with the choices the form opens on by default. */
export const aBook = (
  status: 'queued' | 'running' | 'done' | 'failed' | 'stale',
  overrides: Partial<Extract<AlbumBookDto, { options: unknown }>> = {},
): Extract<AlbumBookDto, { options: unknown }> => ({
  status,
  options: {
    title: 'Mariage',
    subtitle: '',
    language: 'fr',
    style: 'classique',
    selection: { kind: 'all' },
    showAuthors: true,
    showCaptions: true,
    includeGuestbook: false,
    printVersion: false,
    timeZone: 'Europe/Paris',
  },
  requestedAt: '2026-06-14T20:00:00.000Z',
  doneAt: null,
  photoCount: null,
  skippedCount: null,
  pageCount: null,
  byteSize: null,
  selectedCount: null,
  version: 0,
  requestsLeftToday: 3,
  draft: null,
  fromDraftRevision: null,
  publishedSince: 0,
  messagesSince: 0,
  printSkipped: null,
  expiresAt: null,
  failureCode: null,
  staleReason: null,
  albumCounts: { photos: 42, messages: 0 },
  offer: { maxPhotos: 300, maxMessages: 60, printVersion: true },
  ...overrides,
})

/** The event's archive, `sealed` and complete by default: the case the host wants. */
export const anAlbumExport = (overrides: Partial<AlbumExportDto> = {}): AlbumExportDto => ({
  status: 'sealed',
  requestedAt: '2026-12-02T14:00:00.000Z',
  sealedAt: '2026-12-02T14:03:00.000Z',
  expiresAt: '2026-12-09T14:03:00.000Z',
  entries: 4812,
  skipped: 0,
  bytes: 6_200_000_000,
  sha256: '9f2c'.repeat(16),
  servedAt: null,
  staleReason: null,
  failure: null,
  canDeleteWithoutConfirmation: false,
  ...overrides,
})

/**
 * A clip job, as `POST .../clips` and `GET .../clips/:id` both answer it.
 *
 * `queued` by default, because that is what a fresh upload actually returns — the bytes
 * have landed and the worker has not taken them yet. Defaulting to `done` would let every
 * test skip the window this surface exists for.
 */
export const aClipJob = (overrides: Partial<ClipJobDto> = {}): ClipJobDto => ({
  clipJobId: 'clip-job-1',
  status: 'queued',
  photoId: 'clip-1',
  failureCode: null,
  ...overrides,
})

/** What a link to moderate "Camille & Sacha" shows its holder (G2-09). */
export const anInvitationPreview = (
  overrides: Partial<InvitationPreviewDto> = {},
): InvitationPreviewDto => ({
  kind: 'event',
  role: 'moderator',
  targetName: 'Camille & Sacha',
  expiresAt: '2026-06-27T21:00:00.000Z',
  ...overrides,
})

/** The answer to accepting it, for an event: where to go is the slug. */
export const anInvitationAccepted = (
  overrides: Partial<InvitationAcceptedDto> = {},
): InvitationAcceptedDto => ({
  status: 'accepted',
  kind: 'event',
  role: 'moderator',
  targetName: 'Camille & Sacha',
  eventSlug: 'camille-et-sacha',
  ...overrides,
})

/** The statistics of an event nobody has joined: every figure at zero. */
export const anEventStats = (overrides: Partial<EventStatsResponse> = {}): EventStatsResponse => ({
  uploads: { total: 0, byQuarter: [] },
  photos: { pending: 0, published: 0, rejected: 0, hidden: 0 },
  guests: { joined: 0, contributors: 0, revoked: 0, activeNow: 0 },
  reactions: { total: 0, byKind: { love: 0, laugh: 0, wow: 0, cheers: 0, clap: 0 } },
  topContributors: [],
  anonymousContributors: { guests: 0, photos: 0 },
  engagement: null,
  ...overrides,
})

export const aSessionUser = (overrides: Partial<CurrentUserDto> = {}): CurrentUserDto => ({
  userId: 'user-1',
  email: 'organisation@example.com',
  displayName: 'Camille',
  mustChangePassword: false,
  canOperateSite: false,
  // A box with no key, as a stock install: nothing offered, nothing required.
  secondFactor: { available: false, enrolled: false, verified: false, required: false },
  // Seen, so the event page's first-visit tour does not cover every test of that page; a test
  // about the tour says `toursSeen: []`.
  toursSeen: ['eventPage'],
  ...overrides,
})

/**
 * The preparation checklist of a draft with nothing done (spec 38): six required lines and the optional
 * ones, in the server's order. A test states what it changes.
 */
export const aPreparation = (overrides: Partial<PreparationDto> = {}): PreparationDto => ({
  items: [
    { key: 'schedule', group: 'essentials', state: 'todo', doneAt: null, optional: false },
    { key: 'appearance', group: 'essentials', state: 'todo', doneAt: null, optional: false },
    { key: 'moderation', group: 'essentials', state: 'todo', doneAt: null, optional: false },
    { key: 'invitations', group: 'invite', state: 'todo', doneAt: null, optional: false },
    { key: 'rsvps', group: 'invite', state: 'hidden', doneAt: null, optional: true },
    { key: 'print', group: 'dayOf', state: 'todo', doneAt: null, optional: false },
    { key: 'rehearsal', group: 'dayOf', state: 'todo', doneAt: null, optional: false },
    { key: 'moderator', group: 'dayOf', state: 'todo', doneAt: null, optional: true },
  ],
  groups: [
    { key: 'essentials', advisedFrom: null, advisedNow: true },
    { key: 'invite', advisedFrom: null, advisedNow: false },
    { key: 'dayOf', advisedFrom: null, advisedNow: false },
  ],
  nextKey: 'schedule',
  doneCount: 0,
  requiredCount: 6,
  allDone: false,
  dismissed: false,
  collapsed: false,
  test: { state: 'none', expiresAt: null },
  ...overrides,
})

/**
 * A complete fake `Api`.
 *
 * Every method resolves to an empty-but-valid DTO, so a test states only the responses
 * it cares about. Every method is a `vi.fn()`, so a test can assert what the component
 * asked the server to do — `expect(api.moderate).toHaveBeenCalledWith(slug, id, 'publish')`.
 *
 * Empty-but-valid, not empty-or-missing: a fake that returned `undefined` for a list
 * would make the loading and empty states indistinguishable, and those two are the
 * states people actually hit at an event.
 */
export const fakeApi = (overrides: Partial<Api> = {}): Api => ({
  about: vi.fn(async () => anAbout()),
  join: vi.fn(async () => aJoinResponse()),
  wall: vi.fn(async () => aWallResponse()),

  uploadPhotos: vi.fn(async () => ({ results: [] })),
  // `queued`, which is what a fresh upload actually answers: the bytes have landed and
  // the worker has not taken them yet. `done` as a default would make every clip test
  // skip the polling this surface exists for.
  uploadClip: vi.fn(async () => aClipJob()),
  clipJob: vi.fn(async () => aClipJob()),
  myPhotos: vi.fn(async () => ({ items: [] })),
  // Empty, which is what nearly every event answers: a host who set no prompts is the
  // common case, and the checklist renders nothing at all for them.
  myMissions: vi.fn(async () => ({ items: [] })),
  // Already read, matching `aPrivacyNoticeState`: a screen test about photos must not
  // have the picker replaced by the notice the moment this answers.
  privacyNotice: vi.fn(async () => aPrivacyNoticeState()),
  acknowledgePrivacyNotice: vi.fn(async () => aPrivacyNoticeState()),
  // No messages, and no longer accepting: the guestbook card is off unless a test turns it on.
  myGuestbook: vi.fn(async () => ({
    items: [],
    accepting: true,
    onWall: true,
    voiceAvailable: false,
    voiceMaxSeconds: 60,
  })),
  writeGuestbookEntry: vi.fn(async (_slug: string, text: string) => ({
    id: 'entry-1',
    text,
    status: 'pending' as const,
    createdAt: CREATED_AT,
    duplicate: false,
    voice: null,
  })),
  // Accepted and queued, which is what the route answers: nothing is heard before the worker has run.
  leaveVoiceMessage: vi.fn(async () => ({
    entry: {
      id: 'voice-1',
      text: null,
      status: 'pending' as const,
      createdAt: CREATED_AT,
      duplicate: false,
      voice: { state: 'queued' as const, durationMs: null, caption: null },
    },
  })),
  deleteMyGuestbookEntry: vi.fn(async () => undefined),
  deleteMyPhoto: vi.fn(async () => undefined),
  eraseMyContribution: vi.fn(async () => ({ photos: 0, clips: 0 })),
  // A JPEG-typed blob under the name the server would choose, which is what every save test
  // starts from; a test that is about a refusal overrides it.
  savePhoto: vi.fn(async () => ({
    blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' }),
    fileName: 'camille-et-sacha-0123456789ab.jpg',
  })),
  react: vi.fn(async () => undefined),
  withdrawReaction: vi.fn(async () => undefined),
  reactions: vi.fn(async () => ({
    counts: { love: 0, laugh: 0, wow: 0, cheers: 0, clap: 0 },
    mine: [],
  })),

  login: vi.fn(async () => aSessionUser()),
  logout: vi.fn(async () => undefined),
  // Unauthenticated by default: `/api/auth/me` answers 200 with this on a first visit,
  // so a test that forgets to log in exercises the redirect rather than a 401 branch.
  session: vi.fn(async (): Promise<SessionResponse> => ({ authenticated: false })),
  changePassword: vi.fn(async () => undefined),
  deleteOwnAccount: vi.fn(async () => undefined),
  // The same answer for every address, which is what the server gives.
  requestPasswordReset: vi.fn(async () => undefined),
  confirmPasswordReset: vi.fn(async () => undefined),
  // The one answer a signup gets whatever the address; a test about the busy day overrides it.
  requestSignup: vi.fn(async () => ({ status: 'sent' as const })),
  signupPreview: vi.fn(async () => ({
    state: 'usable' as const,
    maskedEmail: 'l•••@example.org',
    form: 'button' as const,
    terms: null,
  })),
  confirmSignup: vi.fn(async () => ({ next: 'mail' as const })),
  revokeOtherSessions: vi.fn(async () => undefined),
  markTourSeen: vi.fn(async () => undefined),
  invitation: vi.fn(async () => anInvitationPreview()),
  acceptInvitation: vi.fn(async () => anInvitationAccepted()),
  loginSecondFactor: vi.fn(async () => aSessionUser()),
  enrollSecondFactor: vi.fn(async () => ({
    otpauthUri: 'otpauth://totp/EventSlide:organisation%40example.com?secret=JBSWY3DPEHPK3PXP',
    secret: 'JBSWY3DPEHPK3PXP',
  })),
  confirmSecondFactor: vi.fn(async () => ({ recoveryCodes: ['K7QM-2XTR-9PHD-4VNB'] })),
  stepUp: vi.fn(async () => undefined),
  regenerateRecoveryCodes: vi.fn(async () => ({ recoveryCodes: ['K7QM-2XTR-9PHD-4VNB'] })),
  disableSecondFactor: vi.fn(async () => undefined),

  myLimits: vi.fn(async () => ({ clients: [] })),
  clientAudit: vi.fn(async () => ({ items: [], next: null })),
  pendingInvitations: vi.fn(async () => ({ items: [] })),
  approveInvitation: vi.fn(async () => undefined),

  // The operator's console: empty pages and a no-op for every write, so a test states only the
  // answers it is about. Nothing here is a photograph or an event's name, because none is sent.
  siteClients: vi.fn(async () => ({ items: [], next: null })),
  siteClientEvents: vi.fn(async () => ({ items: [], next: null })),
  siteClientStats: vi.fn(async () => ({
    totals: {
      photos: 0,
      hostPhotos: 0,
      clips: 0,
      hostClips: 0,
      clipDurationMs: 0,
      guests: 0,
      telegramGuests: 0,
      senders: 0,
      reactions: 0,
      guestLocales: null,
    },
    events: [],
  })),
  siteAccounts: vi.fn(async () => ({ items: [], next: null })),
  siteActivation: vi.fn(async (period: ActivationPeriod) => ({
    period,
    since: null,
    asOf: '2026-12-05T12:00:00.000Z',
    finishedMinPhotos: 10,
    accounts: { created: 0, withEvent: 0 },
    events: { created: 0, withGuestPhoto: 0, finished: 0, shared: 0 },
  })),
  siteDiagnostic: vi.fn(async () => ({ checks: [] })),
  siteServer: vi.fn(async () => aSiteServer()),
  siteStats: vi.fn(async () => aSiteStats()),
  siteAudit: vi.fn(async () => ({ items: [], next: null })),
  siteClientDefaults: vi.fn(async () => aSiteClientDefaults()),
  siteLookupEvents: vi.fn(async () => ({ items: [] })),
  siteEventState: vi.fn(async () => {
    throw new Error('siteEventState: a test states its own answer')
  }),
  sitePhotoState: vi.fn(async () => {
    throw new Error('sitePhotoState: a test states its own answer')
  }),
  siteGuestbookState: vi.fn(async () => {
    throw new Error('siteGuestbookState: a test states its own answer')
  }),
  siteTakeDownGuestbookEntry: vi.fn(async () => undefined),
  siteRestoreGuestbookEntry: vi.fn(async () => undefined),
  siteTakeDownPhoto: vi.fn(async () => undefined),
  siteRestorePhoto: vi.fn(async () => undefined),
  siteTakeDownEvent: vi.fn(async () => undefined),
  siteRestoreEvent: vi.fn(async () => undefined),
  siteHoldEventPurge: vi.fn(async () => undefined),
  siteReleaseEventPurge: vi.fn(async () => undefined),
  siteProvisionClient: vi.fn(async () => ({
    clientId: CLIENT_ID,
    invitation: aSiteInvitation(),
  })),
  siteRenameClient: vi.fn(async () => undefined),
  siteSetCeilings: vi.fn(async () => ({ ceilings: noCeilings(), eventsCreatedInPeriod: 0 })),
  siteOffboardClient: vi.fn(async () => undefined),
  siteEraseClient: vi.fn(async () => undefined),
  siteDisableAccount: vi.fn(async () => undefined),
  siteEnableAccount: vi.fn(async () => undefined),
  siteDeleteAccount: vi.fn(async () => undefined),
  siteSuspendClient: vi.fn(async () => undefined),
  siteResumeClient: vi.fn(async () => undefined),
  siteInviteToClient: vi.fn(async () => ({ invitation: aSiteInvitation() })),
  siteResetPassword: vi.fn(async () => ({
    delivery: 'mail' as const,
    expiresAt: '2026-06-20T22:00:00.000Z',
  })),
  siteSignups: vi.fn(async () => ({ items: [], pendingCount: 0, next: null })),
  siteSignupOrigins: vi.fn(async () => ({
    origins: (['gallery', 'invitation', 'feed', 'direct'] as const).map((origin) => ({
      origin,
      last30: { requested: 0, opened: 0 },
      allTime: { requested: 0, opened: 0 },
    })),
  })),
  siteSignupPages: vi.fn(async () => ({ pages: [] })),
  siteAnnouncements: vi.fn(async () => ({ recipients: 3, items: [] })),
  siteSendAnnouncement: vi.fn(async () => ({ id: 'a-1', recipients: 3 })),
  siteApproveSignup: vi.fn(async () => ({
    clientId: CLIENT_ID,
    invitation: aSiteInvitation(),
  })),
  siteRefuseSignup: vi.fn(async () => undefined),

  listEvents: vi.fn(async () => ({ items: [] })),
  createEvent: vi.fn(async () => anEventDto()),
  duplicateEvent: vi.fn(async () => anEventDto()),
  getEvent: vi.fn(async () => anEventDto()),
  updateSettings: vi.fn(async () => anEventDto()),
  putVenuePhoto: vi.fn(async () => anEventDto()),
  removeVenuePhoto: vi.fn(async () => anEventDto()),
  putEventLogo: vi.fn(async () => anEventDto()),
  removeEventLogo: vi.fn(async () => anEventDto()),
  setEventStatus: vi.fn(async () => anEventDto()),
  setSchedule: vi.fn(async () => anEventDto()),
  revealEvent: vi.fn(async () => anEventDto()),
  rotateJoinCode: vi.fn(async () => anEventDto()),
  setEventDate: vi.fn(async () => anEventDto()),
  eventDateNotice: vi.fn(async () => ({
    willMail: 0,
    reason: 'inviteOff' as const,
    sendsAt: null,
  })),
  purgeEvent: vi.fn(async () => undefined),

  moderationQueue: vi.fn(async () => ({ items: [], pendingCount: 0, nextCursor: null })),
  guestbookQueue: vi.fn(async () => ({ items: [], pendingCount: 0, ...QUIET_VOICE_BOOK })),
  decideGuestbookEntry: vi.fn(async () => undefined),
  guestbookVoiceUrl: (slug: string, entryId: string) =>
    `/api/events/${slug}/guestbook/${entryId}/voice`,
  openGuestbookVoice: vi.fn(async () => undefined),
  keepPendingVoices: vi.fn(async () => ({ kept: 0 })),
  moderate: vi.fn(async () => undefined),
  deletePhoto: vi.fn(async () => undefined),
  moderateBulk: vi.fn(async () => ({ applied: [], skipped: [] })),
  topPhotos: vi.fn(async () => ({ items: [] })),
  highlightPhoto: vi.fn(async () => undefined),
  unhighlightPhoto: vi.fn(async () => undefined),
  preselectHighlights: vi.fn(async () => ({ added: 0 })),
  highlights: vi.fn(async () => ({ count: 0 })),
  // The checklist of a draft with nothing done yet (spec 38).
  preparation: vi.fn(async () => aPreparation()),
  acknowledgePreparation: vi.fn(async (_slug: string, key) => ({ key })),
  retractPreparation: vi.fn(async () => undefined),
  startTestSession: vi.fn(async () => ({
    link: 'http://localhost:4300/join/H7K2QM?test=the-key',
    token: 'the-key',
    expiresAt: '2026-12-02T18:20:00.000Z',
  })),
  endTestSession: vi.fn(async () => undefined),
  // No archive yet: the server's own answer, so a test of the band states only what it cares about.
  albumExport: vi.fn(async (): Promise<AlbumExportDto> => {
    throw new ApiError(404, 'export.notFound')
  }),
  requestAlbumExport: vi.fn(async () => anAlbumExport({ status: 'queued' })),
  albumBook: vi.fn(async (): Promise<AlbumBookDto> => aNoBook()),
  albumBookPreview: vi.fn(async (): Promise<BookPreviewDto> => aBookPreview()),
  requestAlbumBook: vi.fn(async (): Promise<AlbumBookDto> => aNoBook()),
  validateBookDraft: vi.fn(async (): Promise<AlbumBookDto> => aNoBook()),
  deleteAlbumBook: vi.fn(async () => undefined),
  // No draft: the server's own answer.
  bookDraft: vi.fn(async (): Promise<BookDraftDto> => {
    throw new ApiError(404, 'book.notFound')
  }),
  createBookDraft: vi.fn(async (): Promise<BookDraftDto> => aBookDraft()),
  bookDraftPreview: vi.fn(async (): Promise<BookPreviewDto> => aBookDraftPreview()),
  editBookDraft: vi.fn(async (): Promise<BookDraftEditDto> => ({
    ...aBookDraft({ revision: 2 }),
    inverse: { op: 'restorePhoto', photoId: 'p1' },
  })),
  recomposeBookDraft: vi.fn(async (): Promise<BookDraftOptionsDto> => ({
    ...aBookDraft({ revision: 2 }),
    dryRun: false,
    report: { lostChapterTitles: [], rearrangedPages: 0, planKept: true },
  })),
  deleteBookDraft: vi.fn(async () => undefined),
  requestReel: vi.fn(async () => ({
    status: 'queued' as const,
    photoCount: 3,
    updatedAt: '2026-11-02T10:00:00.000Z',
  })),

  listGuests: vi.fn(async () => ({ items: [], activeCount: 0 })),
  getEventStats: vi.fn(async () => anEventStats()),
  revokeGuest: vi.fn(async () => undefined),

  listModerators: vi.fn(async () => ({ items: [] })),
  // `{ status, expiresAt }`, as the server answers when the invitation went out by e-mail:
  // a 201 with no link in it. A test about the box with no relay brings its own answer.
  inviteModerator: vi.fn(async (): Promise<ModeratorInviteResponse> => ({
    status: 'invited',
    expiresAt: '2026-06-27T21:00:00.000Z',
  })),
  revokeModerator: vi.fn(async () => undefined),
  changeMemberRole: vi.fn(
    async (_slug: string, userId: string, role: 'moderator' | 'cohost'): Promise<ModeratorDto> => ({
      userId,
      email: 'membre@example.com',
      displayName: null,
      role,
      grantedAt: '2026-06-20T10:00:00.000Z',
    }),
  ),
  listModeratorInvitations: vi.fn(async () => ({ items: [] })),
  revokeModeratorInvitation: vi.fn(async () => undefined),

  listMissions: vi.fn(async () => ({ items: [] })),
  createMission: vi.fn(async (): Promise<MissionDto> => aMission()),
  updateMission: vi.fn(async () => undefined),
  deleteMission: vi.fn(async () => undefined),
  getChallenge: vi.fn(async () => ({ serverNowMs: Date.now(), challenge: null, recent: [] })),
  startChallenge: vi.fn(async () => ({
    id: 'challenge-1',
    missionId: null,
    prompt: '',
    startedAt: new Date().toISOString(),
    endsAt: new Date().toISOString(),
    state: 'running' as const,
  })),
  stopChallenge: vi.fn(async () => undefined),
  listAnnouncements: vi.fn(async () => ({ announcements: [], serverNowMs: Date.now() })),
  createAnnouncement: vi.fn(async () => ({ announcement: anAnnouncement() })),
  updateAnnouncement: vi.fn(async () => ({ announcement: anAnnouncement() })),
  launchAnnouncement: vi.fn(async () => ({ announcement: anAnnouncement() })),
  deleteAnnouncement: vi.fn(async () => undefined),
  resumeWallRemote: vi.fn(async () => aWallRemote()),
  wallRemote: vi.fn(async () => aWallRemote()),
  pauseWallRemote: vi.fn(async () => aWallRemote({ paused: true })),
  featureWallPhoto: vi.fn(async () => aWallRemote()),
  clearWallFeatured: vi.fn(async () => aWallRemote()),
  hideWallQr: vi.fn(async () => aWallRemote()),
  showWallQr: vi.fn(async () => aWallRemote()),
  launchWallMoment: vi.fn(async () => aWallRemote()),
  endAnnouncement: vi.fn(async () => ({ announcement: anAnnouncement() })),

  // No bot by default (spec 27): the messaging section and panel stay out of every other page's way.
  channels: vi.fn(async () => ({
    available: false,
    botUsername: null,
    allowed: true,
    readsAllMessages: null,
    bindings: [],
  })),
  unlinkChannel: vi.fn(async () => undefined),

  // No link by default: the panel's first state is the one a host meets first.
  shareLink: vi.fn(async () => ({ link: null })),
  albumMailRound: vi.fn(async () => ({ round: null })),
  createShareLink: vi.fn(async () => ({
    link: aShareLink(),
    url: 'https://photos.example.test/g/le-jeton-du-lien',
  })),
  revokeShareLink: vi.fn(async () => undefined),
  gallery: vi.fn(async () => aGallery()),
  guestInvitePage: vi.fn(async (): Promise<GuestInvitePageDto> => aGuestInvitePage()),
  guestMailStop: vi.fn(async (): Promise<void> => undefined),
  guestRecoverRequest: vi.fn(async () => ({ requested: true as const })),
  guestRecoverConfirm: vi.fn(async () => ({ editToken: 'recovered-token-123' })),
  guestRsvpCreate: vi.fn(async (): Promise<GuestRsvpCreatedDto> => ({
    rsvp: aGuestOwnRsvp(),
    editToken: 'token-1',
  })),
  guestRsvp: vi.fn(async (): Promise<GuestOwnRsvpResponseDto> => ({ rsvp: aGuestOwnRsvp() })),
  guestRsvpUpdate: vi.fn(async (): Promise<GuestOwnRsvpResponseDto> => ({ rsvp: aGuestOwnRsvp() })),
  guestRsvpDelete: vi.fn(async (): Promise<void> => undefined),
  guestInviteAddress: vi.fn(async (): Promise<GuestInviteAddressDto> => ({
    address: '12 quai de la Loire\n44000 Nantes',
  })),
  guestHousehold: vi.fn(async (): Promise<GuestHouseholdResponseDto> => ({
    household: { name: 'Famille Martin', places: 4, moments: [] },
  })),
  guestHouseholdRsvpCreate: vi.fn(async (): Promise<GuestOwnRsvpResponseDto> => ({
    rsvp: aGuestOwnRsvp(),
  })),
  guestHouseholdRsvpUpdate: vi.fn(async (): Promise<GuestOwnRsvpResponseDto> => ({
    rsvp: aGuestOwnRsvp(),
  })),
  guestHouseholdRsvpDelete: vi.fn(async (): Promise<void> => undefined),
  rsvps: vi.fn(async (): Promise<RsvpListResponseDto> => ({
    rsvpForm: aRsvpSettings({ enabled: true, state: 'open' }),
    rsvps: [],
    stats: anRsvpStats(),
    unseen: 0,
    rsvpDigest: false,
  })),
  addRsvp: vi.fn(async (): Promise<RsvpResponseDto> => ({ rsvp: anRsvp() })),
  updateRsvp: vi.fn(async (): Promise<RsvpResponseDto> => ({ rsvp: anRsvp() })),
  deleteRsvp: vi.fn(async (): Promise<void> => undefined),
  markRsvpsSeen: vi.fn(async (): Promise<void> => undefined),
  setRsvpDigest: vi.fn(async (): Promise<void> => undefined),
  mailPreferences: vi.fn(async () => ({ rsvp: true, event: true, available: true })),
  setMailPreferences: vi.fn(async (): Promise<void> => undefined),
  // A box that does not ask for feedback (`HOST_FEEDBACK=off`, the default): no card anywhere.
  myFeedback: vi.fn(async () => ({ enabled: false, site: null, ask: null, feedback: null })),
  submitFeedback: vi.fn(async () => ({
    rating: 5 as const,
    text: '',
    publish: false,
    signatureName: null,
    occasion: null,
    createdAt: '2026-12-04T10:00:00.000Z',
  })),
  decideFeedbackAsk: vi.fn(async (): Promise<void> => undefined),
  unpublishFeedback: vi.fn(async () => ({
    rating: 5 as const,
    text: '',
    publish: false,
    signatureName: null,
    occasion: null,
    createdAt: '2026-12-04T10:00:00.000Z',
  })),
  deleteFeedback: vi.fn(async (): Promise<void> => undefined),
  siteFeedback: vi.fn(async () => ({ items: [] })),
  setSiteFeedbackStatus: vi.fn(async (id: string) => ({
    id,
    createdAt: '2026-12-04T10:00:00.000Z',
    rating: 5 as const,
    text: '',
    locale: 'fr',
    publish: false,
    signatureName: null,
    occasion: null,
    status: 'new' as const,
    clientName: null,
    eventName: null,
    photoCount: 0,
  })),
  deleteSiteFeedback: vi.fn(async (): Promise<void> => undefined),
  // Browser notifications off, as on a box with no VAPID keys: the checkbox is not offered.
  guestAbsentNote: vi.fn(async () => ({ absentNoteSent: true as const })),
  pushKey: vi.fn(async () => ({ publicKey: null })),
  subscribePush: vi.fn(async (): Promise<void> => undefined),
  unsubscribePush: vi.fn(async (): Promise<void> => undefined),
  unsubscribePushEverywhere: vi.fn(async (): Promise<void> => undefined),
  households: vi.fn(async (): Promise<HouseholdListResponseDto> => ({ households: [] })),
  addHousehold: vi.fn(async (): Promise<HouseholdResponseDto> => ({ household: aHousehold() })),
  updateHousehold: vi.fn(async (): Promise<HouseholdResponseDto> => ({ household: aHousehold() })),
  deleteHousehold: vi.fn(async (): Promise<void> => undefined),
  importHouseholds: vi.fn(async (): Promise<HouseholdImportResponseDto> => ({
    households: [],
    skipped: [],
  })),
  rotateHousehold: vi.fn(async (): Promise<HouseholdResponseDto> => ({ household: aHousehold() })),
  remindHousehold: vi.fn(async (): Promise<HouseholdResponseDto> => ({ household: aHousehold() })),
  fileRsvpUnderHousehold: vi.fn(async (): Promise<RsvpResponseDto> => ({ rsvp: anRsvp() })),
  rsvpExportUrl: (slug: string, view: 'all' | 'caterer' = 'all'): string =>
    `/api/events/${slug}/rsvps/export?view=${view}`,
  rsvpForm: vi.fn(async (): Promise<RsvpFormResponseDto> => ({ rsvpForm: aRsvpSettings() })),
  saveRsvpForm: vi.fn(async (): Promise<RsvpFormResponseDto> => ({ rsvpForm: aRsvpSettings() })),
  closeRsvps: vi.fn(async (): Promise<RsvpFormResponseDto> => ({
    rsvpForm: aRsvpSettings({ state: 'closed' }),
  })),
  reopenRsvps: vi.fn(async (): Promise<RsvpFormResponseDto> => ({ rsvpForm: aRsvpSettings() })),
  guestInvite: vi.fn(async () => ({ guestInvite: aGuestInviteHost() })),
  saveGuestInvite: vi.fn(async () => ({ guestInvite: aGuestInviteHost() })),
  getEventMenu: vi.fn(async () => ({ menu: { courses: [], showOnInvite: true } })),
  saveEventMenu: vi.fn(async (_slug: string, menu: EventMenuDto) => ({ menu })),
  enableGuestInvite: vi.fn(async () => ({ guestInvite: aGuestInviteHost({ enabled: true }) })),
  disableGuestInvite: vi.fn(async () => ({ guestInvite: aGuestInviteHost() })),
  guestInviteCancellation: vi.fn(async () => ({ cancelled: false, willMail: 0 })),
  cancelGuestInvite: vi.fn(async () => undefined),
  restoreGuestInvite: vi.fn(async () => undefined),
  rotateGuestInviteToken: vi.fn(async () => ({ guestInvite: aGuestInviteHost() })),
  unlockGallery: vi.fn(async () => undefined),
  galleryPhotos: vi.fn(async () => ({
    items: [aGalleryPhoto({ id: 'photo-1' }), aGalleryPhoto({ id: 'photo-2' })],
    nextCursor: null,
  })),

  albumUrl: vi.fn((slug: string) => `/api/events/${slug}/album.zip`),
  reelUrl: vi.fn((slug: string) => `/api/events/${slug}/highlights/reel.mp4`),
  bestOfUrl: vi.fn((slug: string) => `/api/events/${slug}/best-of.zip`),
  albumExportUrl: vi.fn((slug: string) => `/api/events/${slug}/export.zip`),
  albumBookUrl: vi.fn((slug: string) => `/api/events/${slug}/book.pdf`),
  albumBookPrintUrl: vi.fn((slug: string) => `/api/events/${slug}/book-print.pdf`),
  albumBookCoverUrl: vi.fn((slug: string) => `/api/events/${slug}/book-cover.pdf`),
  streamUrl: vi.fn((slug: string) => `/api/events/${slug}/stream`),
  moderationStreamUrl: vi.fn((slug: string) => `/api/events/${slug}/moderation/stream`),
  guestFeedStreamUrl: vi.fn((slug: string) => `/api/events/${slug}/feed/stream`),

  ...overrides,
})

export interface RenderWithProvidersOptions {
  readonly api?: Api
  /** The initial location, e.g. `/e/camille-et-sacha/upload`. */
  readonly route?: string
  /**
   * A route pattern to mount `ui` under, for a component that reads `useParams`.
   * Without it the element is rendered directly and `useParams` is empty.
   */
  readonly path?: string
  /**
   * The language to render in. **French unless a test says otherwise**, which is what
   * keeps every test written before roadmap 1.5 asserting the copy it always did.
   *
   * Passed explicitly rather than detected, so no assertion depends on the language the
   * machine running the suite happens to have configured — the same reason `CREATED_AT`
   * above is a fixed instant.
   */
  readonly locale?: Locale
  /**
   * Whether to mount a `SessionProvider` around `ui`. **Yes unless a test says otherwise**:
   * a host-screen component under test has no `HostLayout` above it. A test of the route
   * table passes `false`, so that the provider `HostLayout` mounts is the one under test and
   * a layout that forgot it fails loudly instead of being served by this one.
   */
  readonly session?: boolean
}

export interface RenderWithProvidersResult extends RenderResult {
  readonly api: Api
}

/**
 * Render inside the app's providers.
 *
 * The providers live in a `wrapper`, so `rerender` from the returned result keeps them
 * — re-rendering into a fresh provider tree would reset every toast and refetch.
 */
export const renderWithProviders = (
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
): RenderWithProvidersResult => {
  const api = options.api ?? fakeApi()
  const route = options.route ?? '/'
  const path = options.path
  const locale = options.locale ?? 'fr'
  const session = options.session ?? true

  /** One scope for the whole test: a component under test never crosses the area's border. */
  const Session = ({ children }: { readonly children: ReactNode }) =>
    session ? <SessionProvider scope="test">{children}</SessionProvider> : <>{children}</>

  const Providers = ({ children }: { readonly children: ReactNode }) => (
    <LocaleProvider initialLocale={locale}>
      <MemoryRouter initialEntries={[route]}>
        <ApiProvider api={api}>
          {/* `main.tsx` mounts the first, `HostLayout` the second: a component under test
              has neither above it, so both are here. Neither asks the server until a reader
              mounts. A route-level test opts out of the second (`session: false`). */}
          <AboutProvider>
            <Session>
              <ToastProvider>
                {path === undefined ? (
                  children
                ) : (
                  <Routes>
                    <Route path={path} element={children} />
                  </Routes>
                )}
              </ToastProvider>
            </Session>
          </AboutProvider>
        </ApiProvider>
      </MemoryRouter>
    </LocaleProvider>
  )

  // `Object.assign` rather than a spread: Testing Library's `RenderResult` is an
  // intersection with a mapped type over the query helpers, and TypeScript loses the
  // mapped half when it infers the type of an object-literal spread — so a spread
  // compiles to a result with no `getByRole`.
  return Object.assign(render(ui, { wrapper: Providers }), { api })
}
