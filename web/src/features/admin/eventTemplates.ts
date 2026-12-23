import { accentNameFor, DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'
import { graceLabel } from './settingsLabels'
import type { EventSettingsDto, EventTemplateKey, EventThemeDto } from '../../lib/api/dto'
import type { UiText } from '../../lib/i18n/translations'

/**
 * The five presets the create form offers (roadmap 3.5, spec 23), as the host sees them.
 *
 * The **rule** is server-side, in `src/domain/events/eventTemplate.ts`: what each
 * template sets and why. This file knows how to show one, which is a different job and
 * the reason the values appear twice.
 *
 * They appear twice rather than travelling on the wire because four fixed constants do
 * not deserve a round trip on a form that has not been submitted yet, and because this
 * repository already has an answer for "the client needs a fact the domain owns": mirror
 * it and pin the mirror. `src/interface/http/presenters/eventTemplateContract.test.ts`
 * reads this file and fails if a value here and a value there ever differ, exactly as
 * `eventThemeContract.test.ts` does for the palette and `wallLayoutContract.test.ts` for
 * the layout table.
 *
 * ## Why the card shows a diff
 *
 * `EVENT_TEMPLATE_PATCHES` holds what each template **changes**, not a whole settings
 * object, because that is the shape the domain keeps it in — a template is defined by
 * what this kind of evening differs on. The host-facing consequence is the useful one:
 * the card renders the patch, so it lists exactly what choosing a template does and
 * cannot claim a change that will not happen.
 */

/**
 * The catalogue, in the order the create form offers it.
 *
 * Typed against the wire vocabulary in `lib/api/dto.ts` rather than deriving the type
 * from the array, the way `design-system/eventTheme.ts` does for the font pairings: the
 * server decides what a template key may be, and a fifth name invented here would fail to
 * compile instead of reaching a form as an option the API refuses.
 */
export const EVENT_TEMPLATE_KEYS: readonly EventTemplateKey[] = [
  'wedding',
  'birthday',
  'conference',
  'party',
  'disposable',
]

/**
 * What a template may change: the settings as the wire carries them, except that two groups are partial,
 * as in the domain. The reveal group (a template names `enabled` and `film` and no hour: the hour is the
 * host's, and a restated `at: null` would be a default restated); and the voice group, which the server
 * merges key by key (a template that turns voice on does not restate `sealed` and `opensAtMs`).
 */
export type TemplatePatch = Partial<Omit<EventSettingsDto, 'reveal' | 'guestbookVoice'>> & {
  readonly reveal?: Partial<NonNullable<EventSettingsDto['reveal']>>
  readonly guestbookVoice?: Partial<EventSettingsDto['guestbookVoice']>
}

/**
 * What each template changes, mirroring `TEMPLATES` in the domain.
 *
 * Do not edit one half of this without the other; the contract test is what will tell
 * you, and it reads this literal out of this file's source. Keep it a plain literal —
 * a value computed here would be invisible to it.
 */
export const EVENT_TEMPLATE_PATCHES: Readonly<Record<EventTemplateKey, TemplatePatch>> = {
  wedding: {
    guestSelfDeleteGraceSeconds: 3600,
    retentionDays: 365,
    guestbookVoice: { enabled: true },
    theme: {
      accentHue: 345,
      fonts: 'serif',
      frame: 'round',
      ambiance: 'champs',
    },
  },
  birthday: {
    moderation: 'auto',
    retentionDays: 90,
    theme: {
      accentHue: 305,
      fonts: 'sans',
      frame: 'round',
      ambiance: 'eventslide',
    },
  },
  conference: {
    allowGuestSave: false,
    allowClips: false,
    retentionDays: 30,
    maxPhotosPerGuest: 25,
    theme: {
      accentHue: 250,
      fonts: 'sans',
      frame: 'square',
      ambiance: 'eventslide',
    },
  },
  party: {
    moderation: 'auto',
    retentionDays: 30,
    theme: {
      accentHue: 195,
      fonts: 'sans',
      frame: 'soft',
      ambiance: 'bivouac',
    },
  },
  disposable: {
    moderation: 'auto',
    allowClips: false,
    allowGuestSelfDelete: false,
    retentionDays: 90,
    maxPhotosPerGuest: 27,
    reveal: { enabled: true, film: true },
    // The voice book is on and kept secret: on this evening it opens at the reveal (`isVoiceOpen`), one
    // moment when everything develops (spec 25 section 7). The hour is the host's, so none is named.
    guestbookVoice: { enabled: true, sealed: true },
    theme: {
      accentHue: 305,
      fonts: 'sans',
      frame: 'square',
      ambiance: 'guinguette',
    },
  },
}

/**
 * Whether the photos wait for the host before the screen, said for **every** template (revue UX
 * 07/12, H11): the cards only list what a template changes, so two that leave the default alone said
 * nothing about it and the host could not compare them. A template that names no mode keeps the
 * product's default, which is manual.
 */
export const templateModerationLine = (patch: TemplatePatch, text: UiText): string =>
  (patch.moderation ?? 'manual') === 'manual'
    ? text.admin.templateModerationManual
    : text.admin.templateModerationAuto

const MODERATION_LABELS: Readonly<
  Record<EventSettingsDto['moderation'], (text: UiText) => string>
> = {
  manual: (text) => text.admin.moderationManual,
  auto: (text) => text.admin.moderationAuto,
}

/**
 * The theme, as the names of the parts that **move**.
 *
 * A patch's `theme` is a whole object — `EventSettings` replaces a theme rather than
 * merging one, for the good reason that a half-applied palette is a palette nobody chose
 * — so a template that wants a different frame has to restate the accent and the font
 * pairing it is not changing. `birthday` does exactly that, and rendering the object as
 * written produced "Apparence : Violet, Moderne, Coins très arrondis" where two of the
 * three are the product's own defaults and no change at all.
 *
 * That is the failure the catalogue's own rule 1 forbids — a line that promises a change
 * and makes none — one level deeper than the rule can see, because ring 1 compares the
 * theme as one value. The catalogue cannot express a partial theme and should not try, so
 * the diff is taken here, against the same default the wire and the wall use.
 *
 * `accentNameFor` answers `null` for an angle outside the four the picker offers. No
 * template can be on one — the domain's own tests refuse it, for this exact reason — so
 * an unnamed colour is left out rather than printed as an angle a host cannot act on.
 *
 * `null` when nothing moves, which the catalogue cannot produce (a theme identical to the
 * default is a restated default and ring 1 refuses it) but a caller can ask for.
 */
const themeLine = (theme: EventSettingsDto['theme'], text: UiText): string | null => {
  const accent = theme.accentHue === DEFAULT_EVENT_THEME.accentHue ? null : theme.accentHue
  const accentName = accent === null ? null : accentNameFor(accent)

  const parts = [
    ...(accentName === null ? [] : [text.admin.themeAccentNames[accentName]]),
    ...(theme.fonts === DEFAULT_EVENT_THEME.fonts ? [] : [text.admin.themeFontsNames[theme.fonts]]),
    ...(theme.frame === DEFAULT_EVENT_THEME.frame ? [] : [text.admin.themeFrameNames[theme.frame]]),
    // The world the evening wears, when it is not the product's own (ADR 0010).
    ...(theme.ambiance === DEFAULT_EVENT_THEME.ambiance
      ? []
      : [text.admin.themeAmbianceNames[theme.ambiance]]),
  ]

  return parts.length === 0 ? null : `${text.admin.theme} : ${parts.join(', ')}`
}

/**
 * The most days the account may keep a new event, as far as the form knows: a number, `null` for no
 * ceiling, or `'unknown'` while nobody has said, in which case no duration may be announced.
 */
export type RetentionCap = number | null | 'unknown'

/**
 * The ceiling a creation from the form answers to, as `createEvent` picks it: the operator's events
 * take no client's, and a member of one client takes that client's. The form names no client, so an
 * account in several is refused by the server, and there is nothing true to announce.
 */
export const retentionCapOf = ({
  known,
  operator,
  clients,
}: {
  readonly known: boolean
  readonly operator: boolean
  readonly clients: readonly { readonly ceilings: { readonly maxRetentionDays: number | null } }[]
}): RetentionCap => {
  if (!known) return 'unknown'
  if (operator || clients.length === 0) return null
  const [only, ...others] = clients
  return only === undefined || others.length > 0 ? 'unknown' : only.ceilings.maxRetentionDays
}

/**
 * How long a new event will really be kept, for an account with this ceiling.
 *
 * The rule is `ClientCeilings.clampRetention` (`src/domain/clients/clientCeilings.ts`), applied by
 * `createEvent` without refusing anything, mirrored here so that a card cannot promise more than the
 * event will get: "keep for ever" and a longer retention both become the ceiling, and the line then
 * says whose limit it is.
 *
 * Labelled, unlike on the settings page where the same string is an option inside a select already
 * headed "Suppression automatique". Bare on a card it read "30 jours après la fin de l’évènement"
 * with no verb, words that a host can reasonably take to mean the album *stays up* that long. What
 * actually happens is `purgeExpiredEvents` deleting the media tree and the event row, and nothing
 * in this product warns anyone it is coming, so the card is the only place it is ever said.
 */
export const templateRetentionLine = (
  requested: number | null,
  text: UiText,
  cap: number | null,
): string => {
  if (cap !== null && (requested === null || requested > cap)) {
    return `${text.admin.retention} : ${text.admin.retentionDays(cap)}, ${text.admin.templateRetentionCapNote}`
  }
  return requested === null
    ? text.admin.retentionUnlimited
    : `${text.admin.retention} : ${text.admin.retentionDays(requested)}`
}

/**
 * One line per setting a template changes, in a fixed order and in the host's own
 * language.
 *
 * Formatting, not a rule: what the values are is the domain's, and this decides how to
 * say them. `eventTemplates.test.ts` asserts that **every** key any template carries
 * produces a line, so adding a field to a preset without a sentence for it fails there
 * rather than shipping a card that quietly under-reports what the host is agreeing to.
 */
export const templateSummary = (
  patch: TemplatePatch,
  text: UiText,
  cap: number | null = null,
): readonly string[] => {
  const lines: string[] = []

  if (patch.moderation !== undefined) lines.push(MODERATION_LABELS[patch.moderation](text))
  if (patch.allowClips !== undefined) {
    lines.push(patch.allowClips ? text.admin.templateClipsOn : text.admin.templateClipsOff)
  }
  if (patch.allowGuestSelfDelete !== undefined) {
    lines.push(
      patch.allowGuestSelfDelete
        ? text.admin.templateSelfDeleteOn
        : text.admin.templateSelfDeleteOff,
    )
  }
  if (patch.allowGuestSave !== undefined) {
    lines.push(
      patch.allowGuestSave ? text.admin.templateGuestSaveOn : text.admin.templateGuestSaveOff,
    )
  }
  // The voice group says its switch, and, on the one evening that keeps the book secret, when it opens.
  if (patch.guestbookVoice?.enabled !== undefined) {
    lines.push(
      patch.guestbookVoice.enabled ? text.admin.templateVoiceOn : text.admin.templateVoiceOff,
    )
  }
  if (patch.guestbookVoice?.sealed === true) lines.push(text.admin.templateVoiceSealed)
  if (patch.guestSelfDeleteGraceSeconds !== undefined) {
    lines.push(
      `${text.admin.selfDeleteGrace} : ${graceLabel(patch.guestSelfDeleteGraceSeconds, text)}`,
    )
  }
  if (patch.retentionDays !== undefined) {
    lines.push(templateRetentionLine(patch.retentionDays, text, cap))
  }
  if (patch.maxPhotosPerGuest !== undefined) {
    lines.push(
      `${text.admin.maxPhotosPerGuest} : ${
        patch.maxPhotosPerGuest === null
          ? text.admin.maxPhotosUnlimited
          : String(patch.maxPhotosPerGuest)
      }`,
    )
  }
  if (patch.reveal !== undefined) {
    // The two switches of the group, each said when the template names it: the mode and the film look.
    if (patch.reveal.enabled !== undefined) {
      lines.push(patch.reveal.enabled ? text.reveal.templateOn : text.reveal.templateOff)
    }
    if (patch.reveal.film !== undefined) {
      lines.push(patch.reveal.film ? text.reveal.templateFilmOn : text.reveal.templateFilmOff)
    }
  }
  if (patch.theme !== undefined) {
    const theme = themeLine(patch.theme, text)
    if (theme !== null) lines.push(theme)
  }

  return lines
}

/**
 * The one thing a template can set that the product refuses to let a host choose in
 * silence.
 *
 * `EventSettingsPage` mounts an `aria-live` region so `moderationAutoWarning` is
 * announced the instant a host selects `auto`, and its comment says why: publishing
 * without validation is the one setting that can put something unwanted on a screen in
 * front of two hundred people, "so it says so at the moment the host selects it — not in
 * a paragraph they read last week". Picking `birthday` or `party` on the create form
 * **is** that moment, and the card showed only "Publier automatiquement".
 *
 * Here rather than in the picker, because "auto needs a warning" is a judgement about the
 * product and not about markup — the component asks what to say and renders it.
 *
 * The values are not softened by this. A host who is told what `auto` does and picks it
 * anyway has allowed it, which is the same standard the settings page holds them to.
 */
export const templateWarning = (patch: TemplatePatch, text: UiText): string | null =>
  patch.moderation === 'auto' ? text.admin.moderationAutoWarning : null

/**
 * The theme a template would give an event, for the miniature beside its card.
 *
 * A lookup into the table above and nothing more: which appearance a template sets is the
 * domain's rule and the table's content, and the preview asks for it rather than restating
 * it. `null` for "Sans modèle" and for a patch that carries no theme, which is what the
 * server stores for an event nobody themed and what `themeSurfaceProps` renders as the
 * product's own look — so the preview of "no template" is the defaults without this file
 * naming one.
 */
export const templateTheme = (key: EventTemplateKey | null): EventThemeDto | null =>
  key === null ? null : (EVENT_TEMPLATE_PATCHES[key].theme ?? null)
