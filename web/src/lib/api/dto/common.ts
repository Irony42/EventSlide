// The vocabulary every audience shares: statuses, themes, templates and the public About.

/**
 * The wire format, transcribed from docs/API.md.
 *
 * Deliberately duplicated rather than imported from `src/`: the web app talks to the
 * server over HTTP only, so the DTO is an explicit contract. Sharing the server's
 * types would make every internal rename a silently breaking API change, and lint
 * forbids the import.
 */

/**
 * The reveal gate of a disposable-camera evening, as the wall, the guest's phone and the gallery
 * carry it (spec 23): one rule, one shape, built by the server from its own clock. A client anchors
 * a countdown on `serverNowMs` and never on its own clock, and never recomputes `revealed`.
 */
export interface RevealDto {
  /** The host's switch. `false`: the evening is the one it always was. */
  readonly enabled: boolean
  /** Whether the evening is shown at `serverNowMs`; always `true` with the mode off. */
  readonly revealed: boolean
  /** The hour, as an instant; `null` while the host reveals with the button. */
  readonly atMs: number | null
  readonly serverNowMs: number
  /** The film look on screen, `true` only with the mode on. Never a change to the bytes. */
  readonly film: boolean
}
/** The wall's block: the reveal, and how many published photographs wait for it. */
export interface WallRevealDto extends RevealDto {
  /** An aggregate with no author; `null` once revealed or with the mode off. */
  readonly readyCount: number | null
}
export type PhotoStatus = 'pending' | 'published' | 'rejected' | 'hidden'
export type EventStatus = 'draft' | 'live' | 'closed' | 'archived'
export type ModerationDecision = 'publish' | 'reject' | 'hide'
export type ReactionKind = 'love' | 'laugh' | 'wow' | 'cheers' | 'clap'
export type WallLayout =
  'spotlight' | 'mosaic' | 'polaroid' | 'filmstrip' | 'collage' | 'split' | 'clothesline'
/**
 * The language an event's projected wall speaks (roadmap 1.5).
 *
 * The same five tags as `SUPPORTED_LOCALES`, written out again rather than imported: this
 * file is the **wire**, and the wire must not change shape because the app added or
 * dropped a table. `parseLocale` is the join, and the only place either knows the other.
 */
export type EventLanguage = 'fr' | 'de' | 'en' | 'es' | 'it' | 'nl' | 'pt'
export type EventRole = 'owner' | 'cohost' | 'moderator'
/**
 * What a row on the wall actually is.
 *
 * Consulted where a **rule** differs and nowhere else. Everything mechanical about a
 * clip already arrives resolved: `thumbUrl` and `displayUrl` point at its poster frame,
 * so a surface that does not care renders a still and needs no branch at all.
 */
export type MediaKind = 'photo' | 'clip'
/**
 * The life of one transcode, as the guest's phone polls it.
 *
 * A separate machine from `PhotoStatus`, and deliberately: a clip that is still
 * transcoding has no photo row at all, which is what makes "a half-encoded clip reached
 * the projector" unrepresentable rather than filtered out. `reserved` is a window of
 * milliseconds that only a second upload of the same file can observe; a fresh upload
 * answers `queued`.
 */
export type ClipJobStatus = 'reserved' | 'queued' | 'running' | 'done' | 'failed'
export type ReactionCounts = Record<ReactionKind, number>
/** The font pairing and the frame style an event's theme selects (roadmap 2.2). */
export type ThemeFonts = 'sans' | 'serif'
export type ThemeFrame = 'soft' | 'square' | 'round'
/** The ambiance the guest's phone and the wall wear (docs/adr/0010-event-ambiances.md). */
export type ThemeAmbiance =
  | 'eventslide'
  | 'guinguette'
  | 'riviera'
  | 'champs'
  | 'bivouac'
  | 'cabaret'
  | 'noces'
  | 'veillee'
  | 'flocons'
  | 'minuit'
  | 'champagne'
  | 'billetdoux'
  | 'sortilege'
  | 'custom'
/** The designed ambiances a custom one may borrow its faces from (ADR 0011). */
export type ThemeFaces = Exclude<ThemeAmbiance, 'custom'>
/** The polarity of a custom ambiance's surfaces and inks. */
export type ThemeGround = 'light' | 'dark'
/** The host's own ambiance (ADR 0011): a polarity, a tint angle and borrowed faces. */
export interface ThemeCustom {
  readonly ground: ThemeGround
  /** Degrees on the oklch hue circle, 0-359. */
  readonly groundHue: number
  readonly faces: ThemeFaces
}
/**
 * The preset an event's settings are created from (roadmap 3.5).
 *
 * A **request** vocabulary and nothing else. It rides on `POST /api/events`, is applied
 * once, and never comes back: no response in this file carries it, because the event
 * stores the values rather than the name of where they came from. If one ever appears on
 * an `EventDto`, the template has stopped being a copy and started being an attachment —
 * see `src/domain/events/eventTemplate.ts` for why that is the wrong product.
 */
export type EventTemplateKey = 'wedding' | 'birthday' | 'conference' | 'party' | 'disposable'
/**
 * Who one of the host's prompts is asked of (roadmap §2.1).
 *
 * `guest` is answered once per guest — "un selfie avec les mariés", which two hundred
 * people can each do. `event` is answered once for the room — "la première danse", which
 * happens once, and which one guest's photograph therefore ticks for everybody.
 */
export type MissionScope = 'guest' | 'event'
/**
 * The two kinds of scheduled announcement (spec 21): a card in the middle of the wall, or a
 * discreet text laid over the photographs.
 */
export type AnnouncementKind = 'fullscreen' | 'discreet'
/** Where an announcement is in time, in the words the host's list uses. Derived, never stored. */
export type AnnouncementState = 'upcoming' | 'counting' | 'showing' | 'over'
/**
 * How one event looks, as three settled choices rather than as colours.
 *
 * **No colour crosses this wire.** `accentHue` is an angle; the lightness and chroma that
 * turn it into a palette are declared once in `tokens.css`, which stays the only file in
 * the product holding a raw colour. `design-system/eventTheme.ts` applies it as
 * `--accent-hue` on the surface that carries it.
 */
/** What the host says to their guests (spec 03): content, shown as written. */
export interface EventBrandDto {
  readonly welcomeMessage: string | null
  readonly logoUrl: string | null
}
export interface EventThemeDto {
  /** Degrees on the oklch hue circle, 0-359. The server refuses one it cannot read. */
  readonly accentHue: number
  readonly fonts: ThemeFonts
  readonly frame: ThemeFrame
  readonly ambiance: ThemeAmbiance
  /** Present exactly when `ambiance` is `custom` (ADR 0011); absent from the wire otherwise. */
  readonly custom?: ThemeCustom
  /**
   * Where the host's own photograph of their venue is served, replacing the ambiance's bundled
   * ground (ADR 0010, decision 8), or `null`. A path on this origin that names the photograph's
   * digest, so it changes when the photograph does.
   *
   * Optional on the client alone, and only because a theme a tab stored before this field
   * existed has none: the server always sends it. `readEventTheme` is what lets one through.
   */
  readonly groundUrl?: string | null
}
/**
 * What a box can and cannot do, read without probing. Additive: a client that does not
 * know a flag ignores it. Mirrors `AboutFeaturesDto` on the server.
 */
export interface AboutFeatures {
  /**
   * `SITE_ADMIN=on`: the operator's namespace is mounted on this box. What the SPA reads
   * to decide whether to offer `/admin/site` — never a request that answers 401 in one
   * mode and 404 in the other.
   */
  readonly siteAdmin: boolean
  /**
   * The box can send mail, so `POST /api/auth/password-reset/request` is not
   * `404 feature.unavailable` and the sign-in page may offer "Forgot your password?"
   * (G2-08 / P3-09). Read with `false` for a server that does not say, which is the one
   * that must not offer a link to a page that cannot work.
   */
  readonly forgotPassword: boolean
  /**
   * `SIGNUP` (spec 31): whether a visitor can ask for an account themselves. `off` hides every
   * signup surface; `review` and `open` offer the form (the operator validates each account in
   * the first, the account opens by itself in the second). Read as `off` for a server that does
   * not say, which is the one that must not offer a link to a page that cannot work.
   */
  readonly signup: SignupMode
  /**
   * The box writes the follow-up mails to its hosts (spec 32): it can deliver mail and the operator did
   * not switch them off. The account's "E-mails" switches and an event's daily summary are offered only
   * when this is `true`. Read as `false` for a server that does not say.
   */
  readonly hostMail: boolean
  /** The box sends mail to guests (spec 45): `MAIL_FROM`, an SMTP host and `GUEST_MAILS=on`. Read as `false` for a server that does not say. */
  readonly guestMail?: boolean
  /**
   * `ALLOW_CUSTOM_SLUGS`: a host may type the event's address. When `false` the server refuses a create
   * that sends one (`400 event.customSlugNotAllowed`), so the creation form does not offer the field.
   * Read as `false` for a server that does not say: the form then sends no slug, which always works.
   */
  readonly customSlugs: boolean
  /**
   * `EVENT_SLUG_SUFFIX`: whether the server appends six random characters to an address derived from
   * the name. The creation form's preview shows that ending. Read as `none` for a server that does not say.
   */
  readonly slugSuffix: SlugSuffixMode
}
/** The three values of `SIGNUP`, as `GET /api/about` words them. */
export type SignupMode = 'off' | 'review' | 'open'
/** The two values of `EVENT_SLUG_SUFFIX`, as `GET /api/about` words them. */
export type SlugSuffixMode = 'none' | 'random'
/**
 * The operator's optional links, each present only when the operator set it (roadmap
 * G4-02). Mirrors `AboutLinksDto` on the server. A donation buys no counterpart, so
 * nothing here says who gave or what they get.
 */
export interface AboutLinks {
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
  /** `DONATION_URL`: where to support the project. */
  readonly donate?: string
  /** `BUDGET_URL`: the public ledger the donations are accounted in. */
  readonly budget?: string
}
/**
 * Who runs this box (roadmap G2-17 / P3-18), present only when the operator named
 * themselves. Mirrors `AboutOperatorDto` on the server.
 */
export interface AboutOperator {
  /** `OPERATOR_NAME`. Plain text. */
  readonly name: string
  /** `OPERATOR_CONTACT_EMAIL`. Present only when set. */
  readonly contactEmail?: string
}
/**
 * `GET /api/about`: what this box is, its licence and **where its source is** (roadmap
 * G1-04 / P1-05) — the AGPL section 13 offer. Mirrors `AboutDto` on the server.
 */
export interface About {
  readonly name: string
  readonly version: string
  readonly license: 'AGPL-3.0-only'
  readonly sourceUrl: string
  /** Who runs the box. Absent until the operator names themselves; see {@link AboutOperator}. */
  readonly operator?: AboutOperator
  /** Operator links. Empty until the box has any to offer; see {@link AboutLinks}. */
  readonly links: AboutLinks
  readonly features: AboutFeatures
}
