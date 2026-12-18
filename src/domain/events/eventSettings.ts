import type { ChannelKind } from '../channels/channelKind'
import type { ContentHash } from '../photos/contentHash'
import { DomainError } from '../shared/errors'
import { err, ok, type Result } from '../shared/result'
import { DEFAULT_EVENT_LANGUAGE, isEventLanguage, type EventLanguage } from './eventLanguage'
import {
  createEventTheme,
  DEFAULT_EVENT_THEME,
  restoreEventTheme,
  type EventThemeProps,
} from './eventTheme'
import {
  DEFAULT_WALL_SETTINGS,
  mergeWallSettings,
  wallSettingsViolation,
  type EventWallSettings,
  type EventWallSettingsPatch,
} from './eventWallSettings'
import {
  DEFAULT_REVEAL_SETTINGS,
  mergeRevealSettings,
  revealSettingsViolation,
  type EventRevealSettings,
  type EventRevealSettingsPatch,
} from './eventRevealSettings'
import {
  DEFAULT_GUESTBOOK_VOICE_SETTINGS,
  mergeGuestbookVoiceSettings,
  voiceOpensAtViolation,
  type EventGuestbookVoiceSettings,
  type EventGuestbookVoiceSettingsPatch,
} from './eventGuestbookVoiceSettings'
import { normalizeWelcomeMessage, restoreWelcomeMessage } from './welcomeMessage'

/**
 * The per-event policy a host can change without touching code.
 *
 * Every field has a default, because the create-event form asks for a name and nothing
 * else: a host setting up a wedding at 18:00 must not have to make seven policy
 * decisions first. The defaults are the safe ones — a decision before the wall, and
 * nothing deleted automatically.
 */

export const MODERATION_MODES = ['manual', 'auto'] as const

/**
 * `manual` holds every photo until a host decides. `auto` publishes on ingest and
 * records an `automatic` reviewer on the photo, so "how did that reach the screen"
 * always has an answer.
 */
export type ModerationMode = (typeof MODERATION_MODES)[number]

/** Narrows a value read back from the `settings` JSON column or from a form. */
export const isModerationMode = (value: unknown): value is ModerationMode =>
  typeof value === 'string' && (MODERATION_MODES as readonly string[]).includes(value)

const MS_PER_SECOND = 1_000

interface Range {
  readonly min: number
  readonly max: number
}

/** 0 turns the window off without turning the feature off; the ceiling is one day. */
const GRACE_SECONDS: Range = { min: 0, max: 86_400 }
/** Ten years. An upper bound only so that closedAt + retentionDays stays a real date. */
const RETENTION_DAYS: Range = { min: 1, max: 3_650 }
/** A cap is a fairness tool at a party, not a storage control — that is the quota. */
const MAX_PHOTOS_PER_GUEST: Range = { min: 1, max: 10_000 }

export interface EventSettingsProps {
  readonly moderation: ModerationMode
  readonly allowCaptions: boolean
  readonly allowReactions: boolean
  /**
   * Whether guests may send short video clips as well as photographs.
   *
   * The host's veto over the feature, and separate from whether the box *can* transcode
   * one: a deployment with no encoder refuses a clip with `clip.transcoderUnavailable`,
   * which is an apology, while this is a decision — some rooms do not want video on the
   * wall, and the guest is entitled to be told which of the two it was.
   *
   * Default on, like captions and reactions — but read that as "a host who has not
   * thought about it gets the feature", which is not the same sentence as "an upgraded
   * event gets it". An event created before migration 003 has a settings blob with no
   * such key, and `sqliteEventRepository.settingsOf` deliberately reads an **absent key
   * as `false`**: switching an 80 MB upload path and a CPU-bound encoder onto a wedding
   * that may be live right now is a change its host never consented to. The two answers
   * differ on purpose, and the adapter is where that difference is explained.
   *
   * A clip meets the same moderation as a photograph: held for a decision on a moderated
   * event, published as soon as it is transcoded on one that publishes on arrival
   * (`transcodeNextClip`). This sentence used to say every clip waits for a decision, which
   * is the kind of promise the privacy notice (roadmap §5.1) exists to stop being made.
   */
  readonly allowClips: boolean
  /**
   * Whether a Telegram group may send its photographs and films to this event (spec 27).
   *
   * The host's switch over the channel. **Off, for a new event and for every event that exists**: a bot
   * taking pictures from a group is something a host asks for, and an absent key reads as `false`
   * (`sqliteEventRepository.settingsOf`). It does nothing on a box that has no bot token, and nothing for
   * a client whose plan does not include it (`ClientCeilings.channelsAllowed`).
   */
  readonly allowTelegram: boolean
  /**
   * Whether guests may leave a written message in the guestbook (spec 01).
   *
   * The host's switch over the feature. **Off for an event that exists**: an absent key reads as
   * `false` (`sqliteEventRepository.settingsOf`), because opening a free-text channel onto a room
   * its host never agreed to is not a change an upgrade may make. A message meets the same
   * moderation as a photograph and follows the event's `moderation` mode.
   */
  readonly allowGuestbook: boolean
  /**
   * Whether a guest may save another guest's photograph from the feed (spec 24).
   *
   * The host's switch over the feature. **Off for an event that exists**: an absent key reads as
   * `false` (`sqliteEventRepository.settingsOf`), because letting guests carry copies of each
   * other's photographs home is not a change an upgrade may make for a host who was never asked.
   * A new event gets `true` (the Conference template turns it off).
   */
  readonly allowGuestSave: boolean
  /**
   * Whether published messages are shown on the projected wall. The reverse concession: an event
   * that predates the field reads `true`, because the host who turns the guestbook on has not
   * been asked to turn the wall on as well. It only matters once `allowGuestbook` has been on.
   */
  readonly guestbookOnWall: boolean
  /**
   * Whether the guest pages that sit after the party (the shared album, the invitation, the feed of the
   * evening's photographs) carry the discreet line that invites a guest to open a wall of their own. It
   * only shows where the box takes signups (`SIGNUP` is not `off`): the web reads that from `/api/about`.
   * **On for an event that exists too** (the reverse concession, as `guestbookOnWall`): decision of Pierre
   * of 17/12, called out in the release notes. The projected wall never carries it.
   */
  readonly guestSignupInvite: boolean
  readonly allowGuestSelfDelete: boolean
  readonly guestSelfDeleteGraceSeconds: number
  /** `null` keeps the album forever. */
  readonly retentionDays: number | null
  /** `null` is unlimited. */
  readonly maxPhotosPerGuest: number | null
  /**
   * How the event looks: an accent hue, a font pairing, and a frame style (roadmap 2.2).
   *
   * One object rather than three sibling fields, and read together the way
   * `eventScheduleBody` reads its two instants: they are one decision made on one form,
   * and the legibility rule is about the palette as a whole rather than about a field.
   *
   * Validated by `eventTheme.ts`, which is where the rule lives. An event that never
   * chose one holds `DEFAULT_EVENT_THEME`, which renders exactly as the product did
   * before this field existed — see `sqliteEventRepository.settingsOf` for what an
   * absent key means, which is a different question.
   */
  readonly theme: EventThemeProps
  /**
   * The language the **projected wall** renders its own words in (roadmap 1.5), beside the
   * theme rather than the guest switches because it is the same kind of decision: what the
   * room looks like. `eventLanguage.ts` has the argument.
   *
   * It reaches exactly one surface, which is what makes a French host running an
   * English-speaking conference representable: they set the wall to English, write their
   * prompts in English, and still read their own console in French.
   */
  readonly wallLanguage: EventLanguage
  /**
   * The digest of the host's own photograph of their venue, the ground of an ambiance that
   * photographs its own (ADR 0010, decision 8), or `null` for the bundled one.
   *
   * **Beside the theme and not in it, on purpose.** A theme is one decision made on one form and
   * replaced whole by `PATCH /settings`; the photograph arrives by its own route, as bytes, and
   * a host saving a new accent hue must not be able to drop it. Only `setVenuePhoto` and
   * `removeVenuePhoto` write it, and the settings route never forwards it.
   *
   * It is kept when the ambiance is changed away from one that shows it: the host's upload is
   * theirs to remove, not a side effect of trying another look.
   */
  readonly venuePhoto: ContentHash | null
  /**
   * The host's free welcome message (spec 03), shown on the join page, the guest upload
   * page and the empty wall. `null` is "no message". Held already normalised by
   * `welcomeMessage.ts`; content, never translated.
   */
  readonly welcomeMessage: string | null
  /**
   * The digest of the host's logo (spec 03), or `null` for none. **Beside the theme and not in it,
   * exactly as `venuePhoto` is**: the file arrives by its own route, and a settings save must not
   * be able to drop or name it. Only `setEventLogo` and `removeEventLogo` write it
   * (`withLogo`); the settings route never forwards it.
   */
  readonly logo: ContentHash | null
  /**
   * How the wall behaves for every screen of the event (spec 13): layout and rhythm for now.
   * Merged field by field, never replaced whole; `eventWallSettings.ts` has the argument.
   */
  readonly wall: EventWallSettings
  /**
   * The reveal gate of the "appareil jetable" mode (spec 23): whether the public sees the
   * published photographs yet. Merged field by field like `wall`; `eventRevealSettings.ts` has
   * the argument, and `eventSettings.revealDone` / `revealInPast` are judged by the use case,
   * which has the clock.
   */
  readonly reveal: EventRevealSettings
  /**
   * Voice messages in the guestbook (spec 25): off, not sealed, no opening time for every event
   * that exists and every new one. Merged field by field, like `wall`; see
   * `eventGuestbookVoiceSettings.ts` for the rule of a sealed book.
   */
  readonly guestbookVoice: EventGuestbookVoiceSettings
}

/**
 * A partial update. Absent means "leave it alone", `null` means "no limit" — two
 * different intents from the same settings form, which is why
 * `exactOptionalPropertyTypes` is on and why these fields are not merged with `??`.
 */
export type EventSettingsPatch = Partial<
  Omit<EventSettingsProps, 'wall' | 'reveal' | 'guestbookVoice'>
> & {
  /** Partial: only the keys present are written (spec 13). */
  readonly wall?: EventWallSettingsPatch
  /** Partial too (spec 23): `at` is the one key a host may name with the clock watching. */
  readonly reveal?: EventRevealSettingsPatch
  /** Partial as well: the settings page and "open now" write different keys (spec 25). */
  readonly guestbookVoice?: EventGuestbookVoiceSettingsPatch
}

const DEFAULTS: EventSettingsProps = {
  moderation: 'manual',
  allowCaptions: true,
  allowReactions: true,
  allowClips: true,
  // Off for a new event too (spec 27): connecting a group is the host's act, not a default.
  allowTelegram: false,
  // On for a **new** event (decision of Pierre, spec 01 Q1), now that the host can moderate it. An
  // event that already exists is read back as off (`settingsBooleanAddedLater`), so an upgrade
  // opens nothing for a host who was never asked.
  allowGuestbook: true,
  // On for a **new** event (spec 24); an event that already exists reads back as off.
  allowGuestSave: true,
  guestbookOnWall: true,
  guestSignupInvite: true,
  allowGuestSelfDelete: true,
  guestSelfDeleteGraceSeconds: 900,
  retentionDays: null,
  maxPhotosPerGuest: null,
  theme: DEFAULT_EVENT_THEME,
  wallLanguage: DEFAULT_EVENT_LANGUAGE,
  venuePhoto: null,
  welcomeMessage: null,
  logo: null,
  wall: DEFAULT_WALL_SETTINGS,
  reveal: DEFAULT_REVEAL_SETTINGS,
  guestbookVoice: DEFAULT_GUESTBOOK_VOICE_SETTINGS,
}

const pick = <T>(update: T | undefined, current: T): T => (update === undefined ? current : update)

const violation = (value: number, range: Range, code: string): DomainError | null =>
  Number.isInteger(value) && value >= range.min && value <= range.max
    ? null
    : DomainError.invalid(code, { min: range.min, max: range.max })

const nullableViolation = (value: number | null, range: Range, code: string): DomainError | null =>
  value === null ? null : violation(value, range, code)

/**
 * Validated for the reason `moderation` is narrowed rather than trusted: the type is
 * enough for a caller inside this build, but `restore` is handed props assembled from an
 * opaque JSON column that an administrator can open in an editor. A tag with no table
 * would render the fallback language on a projector with nothing saying why.
 */
const languageViolation = (value: EventLanguage): DomainError | null =>
  isEventLanguage(value) ? null : DomainError.invalid('eventSettings.wallLanguageInvalid')

/**
 * Which of the theme's two checks apply, in `eventTheme.ts`.
 *
 * A host **choosing** a theme is judged on legibility; a theme **read back** is judged
 * only on shape. That asymmetry has one reason and it is written out where the two
 * functions are defined: a legibility rule somebody tightens must refuse the next choice,
 * not brick the events that were configured under the old one.
 */
type ThemeCheck = (theme: EventThemeProps) => Result<EventThemeProps, DomainError>

/** The welcome message is judged as a choice only when the patch makes one. */
type WelcomeCheck = (raw: string | null) => Result<string | null, DomainError>

const restoreWelcome: WelcomeCheck = (raw) => ok(restoreWelcomeMessage(raw))

/**
 * The checked theme, or the error that refused it.
 *
 * The value matters, not only the verdict: the read path answers `ok` with the **default
 * theme** for a stored hue that is not a point on the circle, because a cosmetic field
 * must not be able to fail `findById` and take the wall, the join page and the settings
 * page down with it. Dropping the returned value and keeping the merged one would store
 * the malformed hue anyway and make that fallback a no-op.
 */
const checkedTheme = (
  theme: EventThemeProps,
  check: ThemeCheck,
): { theme: EventThemeProps; failure: null } | { theme: null; failure: DomainError } => {
  const validated = check(theme)
  return validated.ok
    ? { theme: validated.value, failure: null }
    : { theme: null, failure: validated.error }
}

export class EventSettings {
  private constructor(private readonly props: EventSettingsProps) {}

  /** A copy, so `toProps()` can never hand a caller the module-level defaults object. */
  static default(): EventSettings {
    return new EventSettings({ ...DEFAULTS })
  }

  static create(patch: EventSettingsPatch): Result<EventSettings, DomainError> {
    return EventSettings.build(DEFAULTS, patch, createEventTheme, normalizeWelcomeMessage)
  }

  /**
   * A partial update, validated as a whole so one field cannot be saved out of range.
   *
   * **The theme is judged as a choice only when the patch makes one.** A host saving
   * "allow reactions: off" has chosen nothing about colour, so their stored theme is
   * rebuilt on the read path's terms — shape, not legibility.
   *
   * Without that distinction the split between `createEventTheme` and
   * `restoreEventTheme` is defeated on the one path a host uses every day. Raise
   * `MIN_STATUS_SEPARATION`, or move `--success` a few degrees, and an event themed
   * under the old rule keeps rendering — the read path is lenient by design — while
   * every save on its settings page answers `400 eventTheme.accentTooCloseToStatus`
   * about a field the host did not touch. Moderation mode, retention, the per-guest
   * cap and the self-delete window all become unsavable, and the lenient read path is
   * what makes it silent: nothing else in the product complains.
   */
  with(patch: EventSettingsPatch): Result<EventSettings, DomainError> {
    const check = patch.theme === undefined ? restoreEventTheme : createEventTheme
    const welcome = patch.welcomeMessage === undefined ? restoreWelcome : normalizeWelcomeMessage
    return EventSettings.build(this.props, patch, check, welcome)
  }

  /**
   * Rebuild what a repository read back, rather than what a host is choosing.
   *
   * Every range is still enforced — a stored policy the domain refuses means the file was
   * hand-edited or written by another program, and defaulting it silently is the failure
   * this strictness exists to prevent. The theme is the one field judged differently, and
   * `restoreEventTheme` says why: a legibility rule somebody tightens must refuse the
   * next choice, not take a wedding that is live right now off the screen.
   */
  static restore(props: EventSettingsProps): Result<EventSettings, DomainError> {
    return EventSettings.build(DEFAULTS, props, restoreEventTheme, restoreWelcome)
  }

  private static build(
    base: EventSettingsProps,
    patch: EventSettingsPatch,
    checkTheme: ThemeCheck,
    checkWelcome: WelcomeCheck,
  ): Result<EventSettings, DomainError> {
    const merged: EventSettingsProps = {
      moderation: pick(patch.moderation, base.moderation),
      allowCaptions: pick(patch.allowCaptions, base.allowCaptions),
      allowReactions: pick(patch.allowReactions, base.allowReactions),
      allowClips: pick(patch.allowClips, base.allowClips),
      allowTelegram: pick(patch.allowTelegram, base.allowTelegram),
      allowGuestbook: pick(patch.allowGuestbook, base.allowGuestbook),
      allowGuestSave: pick(patch.allowGuestSave, base.allowGuestSave),
      guestbookOnWall: pick(patch.guestbookOnWall, base.guestbookOnWall),
      guestSignupInvite: pick(patch.guestSignupInvite, base.guestSignupInvite),
      allowGuestSelfDelete: pick(patch.allowGuestSelfDelete, base.allowGuestSelfDelete),
      guestSelfDeleteGraceSeconds: pick(
        patch.guestSelfDeleteGraceSeconds,
        base.guestSelfDeleteGraceSeconds,
      ),
      retentionDays: pick(patch.retentionDays, base.retentionDays),
      maxPhotosPerGuest: pick(patch.maxPhotosPerGuest, base.maxPhotosPerGuest),
      // Replaced whole, never merged field by field: a half-applied theme is a palette
      // nobody chose, and the rule below judges them together.
      theme: pick(patch.theme, base.theme),
      wallLanguage: pick(patch.wallLanguage, base.wallLanguage),
      venuePhoto: pick(patch.venuePhoto, base.venuePhoto),
      welcomeMessage: pick(patch.welcomeMessage, base.welcomeMessage),
      logo: pick(patch.logo, base.logo),
      wall: mergeWallSettings(base.wall, patch.wall),
      reveal: mergeRevealSettings(base.reveal, patch.reveal),
      guestbookVoice: mergeGuestbookVoiceSettings(base.guestbookVoice, patch.guestbookVoice),
    }

    const failure =
      languageViolation(merged.wallLanguage) ??
      wallSettingsViolation(merged.wall) ??
      revealSettingsViolation(merged.reveal) ??
      voiceOpensAtViolation(merged.guestbookVoice) ??
      violation(
        merged.guestSelfDeleteGraceSeconds,
        GRACE_SECONDS,
        'eventSettings.graceSecondsInvalid',
      ) ??
      nullableViolation(
        merged.retentionDays,
        RETENTION_DAYS,
        'eventSettings.retentionDaysInvalid',
      ) ??
      nullableViolation(
        merged.maxPhotosPerGuest,
        MAX_PHOTOS_PER_GUEST,
        'eventSettings.maxPhotosPerGuestInvalid',
      )

    if (failure !== null) return err(failure)

    const theme = checkedTheme(merged.theme, checkTheme)
    if (theme.failure !== null) return err(theme.failure)

    const welcome = checkWelcome(merged.welcomeMessage)
    if (!welcome.ok) return err(welcome.error)

    return ok(new EventSettings({ ...merged, theme: theme.theme, welcomeMessage: welcome.value }))
  }

  get moderation(): ModerationMode {
    return this.props.moderation
  }

  get allowCaptions(): boolean {
    return this.props.allowCaptions
  }

  get allowReactions(): boolean {
    return this.props.allowReactions
  }

  get allowClips(): boolean {
    return this.props.allowClips
  }

  get allowTelegram(): boolean {
    return this.props.allowTelegram
  }

  /** The messaging channels the host connected: what the privacy notice says (spec 27). */
  get channels(): readonly ChannelKind[] {
    return this.props.allowTelegram ? ['telegram'] : []
  }

  get allowGuestbook(): boolean {
    return this.props.allowGuestbook
  }

  get allowGuestSave(): boolean {
    return this.props.allowGuestSave
  }

  get guestbookOnWall(): boolean {
    return this.props.guestbookOnWall
  }

  get guestSignupInvite(): boolean {
    return this.props.guestSignupInvite
  }

  get allowGuestSelfDelete(): boolean {
    return this.props.allowGuestSelfDelete
  }

  get guestSelfDeleteGraceSeconds(): number {
    return this.props.guestSelfDeleteGraceSeconds
  }

  /** The Photo entity's permission predicates work in milliseconds. */
  get guestSelfDeleteGraceMs(): number {
    return this.props.guestSelfDeleteGraceSeconds * MS_PER_SECOND
  }

  get retentionDays(): number | null {
    return this.props.retentionDays
  }

  get maxPhotosPerGuest(): number | null {
    return this.props.maxPhotosPerGuest
  }

  get theme(): EventThemeProps {
    return this.props.theme
  }

  get wallLanguage(): EventLanguage {
    return this.props.wallLanguage
  }

  get venuePhoto(): ContentHash | null {
    return this.props.venuePhoto
  }

  get welcomeMessage(): string | null {
    return this.props.welcomeMessage
  }

  get logo(): ContentHash | null {
    return this.props.logo
  }

  get wall(): EventWallSettings {
    return this.props.wall
  }
  get guestbookVoice(): EventGuestbookVoiceSettings {
    return this.props.guestbookVoice
  }

  /**
   * Whether voice messages are on **for the guests of this event** (spec 25, rule 13): the host's
   * switch, and only while the guestbook is open, which they depend on. What a guest is told in the
   * privacy notice, and so deliberately not the box's capability (`voice.available`, the transcoder):
   * that is a fact about the box, not a promise made to a guest.
   */
  get allowGuestbookVoice(): boolean {
    return this.props.allowGuestbook && this.props.guestbookVoice.enabled
  }

  /** Whether the voices are kept secret until the end of the evening (the group's `sealed`). */
  get guestbookVoiceSealed(): boolean {
    return this.props.guestbookVoice.sealed
  }

  get reveal(): EventRevealSettings {
    return this.props.reveal
  }

  /** The same settings with the host's logo named, or cleared with `null`: `withVenuePhoto`'s reasoning. */
  withLogo(logo: ContentHash | null): EventSettings {
    return new EventSettings({ ...this.props, logo })
  }

  /**
   * The same settings with the host's venue photograph named, or cleared with `null`.
   *
   * Not `with`: that judges a whole merged set of fields, and this changes the one that has no
   * range, no legibility rule and no relation to another field. The rest is already valid, since
   * it is what this object holds, so there is nothing here that can fail and so no `Result` for a
   * caller to carry a branch for that nothing can reach.
   */
  withVenuePhoto(venuePhoto: ContentHash | null): EventSettings {
    return new EventSettings({ ...this.props, venuePhoto })
  }

  /** Snapshot for the repository to serialise into the `settings` JSON column. */
  toProps(): EventSettingsProps {
    return this.props
  }

  /**
   * Exposed so the zod schema at the HTTP boundary and the host-facing form can state
   * the same bounds instead of restating them and drifting.
   */
  static readonly graceSecondsRange = GRACE_SECONDS
  static readonly retentionDaysRange = RETENTION_DAYS
  static readonly maxPhotosPerGuestRange = MAX_PHOTOS_PER_GUEST
}
