import { describe, expect, it } from 'vitest'
import {
  EVENT_TEMPLATE_KEYS,
  EVENT_TEMPLATE_PATCHES,
  retentionCapOf,
  type TemplatePatch,
  templateModerationLine,
  templateRetentionLine,
  templateSummary,
  templateTheme,
  templateWarning,
} from './eventTemplates'
import { DEFAULT_EVENT_THEME } from '../../design-system/eventTheme'
import { fr } from '../../lib/i18n/fr'
import type { EventSettingsDto } from '../../lib/api/dto'

const DEFAULT_THEME: EventSettingsDto['theme'] = DEFAULT_EVENT_THEME

/**
 * The host-facing half of roadmap 3.5: what a template card says it will do.
 *
 * The values themselves are the domain's and are pinned against this file by
 * `src/interface/http/presenters/eventTemplateContract.test.ts`. What is pinned here is
 * that every one of them is **said** — a card that silently under-reports what a host is
 * agreeing to is the exact failure a preset is supposed to prevent.
 */

/**
 * For each settings field, a fragment that appears in its line and in no other.
 *
 * `moderation` is two fragments because its line *is* the mode name; everything else is
 * labelled, which is what makes the label worth having.
 */
const FIELD_MARKS: readonly (readonly [field: string, mark: string])[] = [
  ['moderation', fr.admin.moderationAuto],
  ['moderation', fr.admin.moderationManual],
  ['allowClips', 'Vidéos'],
  ['allowGuestSelfDelete', 'Effacement'],
  ['reveal', fr.reveal.templateOn],
  ['reveal', fr.reveal.templateFilmOn],
  ['allowGuestSave', 'invités'],
  ['guestbookVoice', 'vocaux'],
  ['guestSelfDeleteGraceSeconds', fr.admin.selfDeleteGrace],
  ['retentionDays', fr.admin.retention],
  ['maxPhotosPerGuest', fr.admin.maxPhotosPerGuest],
  ['theme', fr.admin.theme],
]

describe('the moderation line every template carries', () => {
  it('reads the default (approval first) for a template that names no mode', () => {
    expect(templateModerationLine({}, fr)).toBe(fr.admin.templateModerationManual)
    expect(templateModerationLine({ moderation: 'manual' }, fr)).toBe(
      fr.admin.templateModerationManual,
    )
    expect(templateModerationLine({ moderation: 'auto' }, fr)).toBe(fr.admin.templateModerationAuto)
  })
})

describe('the template summary', () => {
  it.each(EVENT_TEMPLATE_KEYS)('says something about every setting %s changes', (key) => {
    // The guard that matters. Adding a field to a preset in the domain without a sentence
    // for it here would otherwise ship a card that is quietly wrong rather than obviously
    // incomplete.
    const patch = EVENT_TEMPLATE_PATCHES[key]

    // The reveal and voice groups are one key on the wire and one line per switch they name on the card.
    const expected = Object.entries(patch).reduce(
      (sum, [field, value]) =>
        sum +
        (field === 'reveal' || field === 'guestbookVoice'
          ? Object.keys(value as object).length
          : 1),
      0,
    )

    expect(templateSummary(patch, fr)).toHaveLength(expected)
  })

  it.each(EVENT_TEMPLATE_KEYS)('says nothing about a setting %s leaves alone', (key) => {
    // A template is what it differs on, so a line about an untouched field would be a
    // promise of a change that does not happen.
    //
    // General, and it was not: it used to check one string, `retentionNever`, that no
    // template can produce — so it could only have failed if somebody added a template
    // that set retention to "keep forever", and passed the rest of the time by saying
    // nothing. Now every field the formatter knows about is checked against every
    // template that leaves it alone, which is thirteen real assertions across the four.
    const patch: TemplatePatch = EVENT_TEMPLATE_PATCHES[key]
    const said = templateSummary(patch, fr).join(' ')

    for (const [field, mark] of FIELD_MARKS) {
      if (field in patch) continue
      expect(said).not.toContain(mark)
    }
  })

  it('has a sentence for every field any template in the catalogue uses', () => {
    // The same rule read from the other end, and the one that survives a preset being
    // deleted: it names the fields rather than counting them.
    const fields = [
      ...new Set(EVENT_TEMPLATE_KEYS.flatMap((key) => Object.keys(EVENT_TEMPLATE_PATCHES[key]))),
    ]

    expect(fields).toEqual(
      expect.arrayContaining([
        'moderation',
        'allowClips',
        'allowGuestSelfDelete',
        'reveal',
        'guestSelfDeleteGraceSeconds',
        'retentionDays',
        'maxPhotosPerGuest',
        'theme',
      ]),
    )
  })

  it('says nothing at all about a template that changes nothing', () => {
    expect(templateSummary({}, fr)).toEqual([])
  })

  it('words a moderation mode the way the settings form does', () => {
    // Two screens, one sentence. A host reading "Publier automatiquement" on the card and
    // something else on the settings page would have to work out whether they are the
    // same setting.
    expect(templateSummary({ moderation: 'auto' }, fr)).toEqual([fr.admin.moderationAuto])
    expect(templateSummary({ moderation: 'manual' }, fr)).toEqual([fr.admin.moderationManual])
  })

  it('says which way a video switch was thrown, not that it was touched', () => {
    expect(templateSummary({ allowClips: false }, fr)).toEqual([fr.admin.templateClipsOff])
    expect(templateSummary({ allowClips: true }, fr)).toEqual([fr.admin.templateClipsOn])
  })

  it('says which way the photo-by-photo erasure was thrown (spec 23)', () => {
    expect(templateSummary({ allowGuestSelfDelete: false }, fr)).toEqual([
      fr.admin.templateSelfDeleteOff,
    ])
    expect(templateSummary({ allowGuestSelfDelete: true }, fr)).toEqual([
      fr.admin.templateSelfDeleteOn,
    ])
  })

  it('says the mode and the film look, each only when the template names it (spec 23)', () => {
    expect(templateSummary({ reveal: { enabled: true, film: true } }, fr)).toEqual([
      fr.reveal.templateOn,
      fr.reveal.templateFilmOn,
    ])
    expect(templateSummary({ reveal: { film: false } }, fr)).toEqual([fr.reveal.templateFilmOff])
    expect(templateSummary({ reveal: { enabled: false } }, fr)).toEqual([fr.reveal.templateOff])
  })

  it('says which way the guest-save switch was thrown, not that it was touched', () => {
    expect(templateSummary({ allowGuestSave: false }, fr)).toEqual([fr.admin.templateGuestSaveOff])
    expect(templateSummary({ allowGuestSave: true }, fr)).toEqual([fr.admin.templateGuestSaveOn])
  })

  it('says which way the voice switch was thrown, and says nothing of the keys it leaves alone', () => {
    expect(templateSummary({ guestbookVoice: { enabled: true } }, fr)).toEqual([
      fr.admin.templateVoiceOn,
    ])
    expect(templateSummary({ guestbookVoice: { enabled: false } }, fr)).toEqual([
      fr.admin.templateVoiceOff,
    ])
    // The one evening that keeps the book secret says so in a line of its own (spec 25 section 7).
    expect(templateSummary({ guestbookVoice: { sealed: true } }, fr)).toEqual([
      fr.admin.templateVoiceSealed,
    ])
    expect(templateSummary({ guestbookVoice: { enabled: true, sealed: true } }, fr)).toEqual([
      fr.admin.templateVoiceOn,
      fr.admin.templateVoiceSealed,
    ])
  })

  it('words a grace window in the unit the settings form uses', () => {
    expect(templateSummary({ guestSelfDeleteGraceSeconds: 3600 }, fr)).toEqual([
      `${fr.admin.selfDeleteGrace} : ${fr.admin.graceHours(1)}`,
    ])
  })

  it('says that a retention deletes, rather than printing a bare duration', () => {
    // The assertion that would have caught it. "30 jours après la fin de l’évènement" on
    // its own has no verb, and the most natural reading of it is that the album
    // *stays up* for thirty days. What happens is `purgeExpiredEvents` removing the media
    // tree and the event row, and nothing anywhere in this product warns a host that an
    // expiry is due — so this card is the only place it is ever said, and it has to say
    // it. On the settings page the same string is an option inside a select already
    // headed "Suppression automatique", which is why it reads correctly there and did
    // not here.
    const line = templateSummary({ retentionDays: 30 }, fr)[0] ?? ''

    expect(line).toContain(fr.admin.retention)
    expect(line).toContain(fr.admin.retentionDays(30))
  })

  it('names the act that starts the clock, which is ending the evening and not a bare "la fin"', () => {
    // `Event.expiresAt` reads `closedAt` and answers `null` until the host ends the
    // evening, so a bare "après la fin" named something the server does not measure: the same
    // words meant "never" to a host who leaves the wall open and a real countdown to one
    // who ends it that night. It says "la fin de la soirée", the act the button
    // ("Terminer la soirée") and the badge ("Terminée") name.
    expect(fr.admin.retentionDays(30)).toContain('la fin de la soirée')
  })

  it('says what keeping everything is, rather than answering "Jamais" to no question', () => {
    // `retentionNever` is the right word for an option in a list headed "Suppression
    // automatique". On a card with no such heading it is a bare adverb, and what it
    // stands for — photographs of other people's families kept indefinitely — is the
    // thing ROADMAP section 7 says must not pass as a neutral default.
    expect(templateSummary({ retentionDays: null }, fr)).toEqual([fr.admin.retentionUnlimited])
  })

  it('words a per-guest cap, including the absence of one', () => {
    expect(templateSummary({ maxPhotosPerGuest: 25 }, fr)).toEqual([
      `${fr.admin.maxPhotosPerGuest} : 25`,
    ])
    expect(templateSummary({ maxPhotosPerGuest: null }, fr)).toEqual([
      `${fr.admin.maxPhotosPerGuest} : ${fr.admin.maxPhotosUnlimited}`,
    ])
  })

  it('names a theme by the names the settings form shows for it', () => {
    // Not by its hue angle: 345 is not something a host can act on, and "Rose" is the
    // word the appearance section will use for the same choice.
    expect(
      templateSummary(
        {
          theme: {
            accentHue: 345,
            fonts: 'serif',
            frame: 'round',
            ambiance: 'eventslide',
          },
        },
        fr,
      ),
    ).toEqual([
      `${fr.admin.theme} : ${fr.admin.themeAccentNames.rose}, ${fr.admin.themeFontsNames.serif}, ${fr.admin.themeFrameNames.round}`,
    ])
  })

  it('names only the part of a theme that moves', () => {
    // The assertion that would have caught it. A patch's theme is a whole object, because
    // `EventSettings` replaces a theme rather than merging one — so `birthday`, which
    // wants a different frame and nothing else, has to restate the default hue and the
    // default font pairing. Rendered as written that is "Apparence : Violet, Moderne,
    // Coins très arrondis", two thirds of which is no change: the same "promises a change
    // and makes none" the catalogue's own rule 1 forbids, one level below where ring 1
    // can see it.
    const frameOnly = {
      accentHue: 305,
      fonts: 'sans',
      frame: 'round',
      ambiance: 'eventslide',
    } as const

    expect(templateSummary({ theme: frameOnly }, fr)).toEqual([
      `${fr.admin.theme} : ${fr.admin.themeFrameNames.round}`,
    ])
  })

  it('says nothing about a theme that is the product’s own', () => {
    // Not reachable from the catalogue — a theme identical to the default is a restated
    // default and ring 1 refuses it — but the alternative to answering `null` here is a
    // dangling "Apparence : " on a card.
    expect(
      templateSummary(
        {
          theme: {
            accentHue: 305,
            fonts: 'sans',
            frame: 'soft',
            ambiance: 'eventslide',
          },
        },
        fr,
      ),
    ).toEqual([])
  })

  it.each(EVENT_TEMPLATE_KEYS)('claims no unchanged part of %s’s theme', (key) => {
    // The same rule over the real catalogue, so a fifth template cannot reintroduce it.
    const theme = EVENT_TEMPLATE_PATCHES[key].theme
    if (theme === undefined) throw new Error(`${key} has no theme to check`)

    const line = templateSummary({ theme }, fr).join('')

    if (theme.accentHue === 305) expect(line).not.toContain(fr.admin.themeAccentNames.violet)
    if (theme.fonts === 'sans') expect(line).not.toContain(fr.admin.themeFontsNames.sans)
    if (theme.frame === 'soft') expect(line).not.toContain(fr.admin.themeFrameNames.soft)
  })

  it('drops the whole theme line rather than leaving a label with nothing after it', () => {
    expect(templateSummary({ moderation: 'auto', theme: DEFAULT_THEME }, fr)).toEqual([
      fr.admin.moderationAuto,
    ])
  })

  it('leaves out a colour it has no name for rather than printing an angle', () => {
    // Unreachable from the catalogue — the domain's own tests refuse a preset on an
    // uncurated hue, precisely so the settings form can show what was chosen — but the
    // type allows any angle, and a bare "137" on a card would be worse than silence.
    const theme: EventSettingsDto['theme'] = {
      accentHue: 137,
      fonts: 'serif',
      frame: 'round',
      ambiance: 'eventslide',
    }

    expect(templateSummary({ theme }, fr)).toEqual([
      `${fr.admin.theme} : ${fr.admin.themeFontsNames.serif}, ${fr.admin.themeFrameNames.round}`,
    ])
  })
})

describe('the warning a template carries', () => {
  it.each(['birthday', 'party'] as const)('discloses what auto publishing does, on %s', (key) => {
    // The assertion that would have caught it. `EventSettingsPage` mounts an `aria-live`
    // region so this exact string is announced the instant a host selects `auto` there,
    // because publishing without validation "says so at the moment the host selects it —
    // not in a paragraph they read last week". Picking one of these two templates is that
    // moment, and the card said only "Publier automatiquement".
    expect(EVENT_TEMPLATE_PATCHES[key].moderation).toBe('auto')
    expect(templateWarning(EVENT_TEMPLATE_PATCHES[key], fr)).toBe(fr.admin.moderationAutoWarning)
  })

  it.each(['wedding', 'conference'] as const)('warns about nothing on %s', (key) => {
    // These two leave moderation at `manual`, so there is nothing to disclose and a
    // standing caution would only teach a host to ignore the one that matters.
    expect(templateWarning(EVENT_TEMPLATE_PATCHES[key], fr)).toBeNull()
  })

  it('uses the settings page’s own words, not a second wording for the same choice', () => {
    expect(templateWarning({ moderation: 'auto' }, fr)).toBe(fr.admin.moderationAutoWarning)
  })

  it('covers video as well as photographs, because auto publishes both', () => {
    // `transcodeNextClip` stamps a finished clip with an `automatic` reviewer under
    // `auto` exactly as photo ingest does, and neither template touches `allowClips` — so
    // a guest's video can reach the projector with nobody having watched it. The warning
    // named only photos, which is the half a host would have checked.
    expect(fr.admin.moderationAutoWarning).toContain('vidéos')
  })
})

describe('templateTheme', () => {
  it.each(EVENT_TEMPLATE_KEYS)('hands the preview the theme %s itself sets', (key) => {
    // The very object the card's "Apparence" line is printed from, so the picture and the
    // sentence beside it cannot be about two different themes.
    expect(templateTheme(key)).toBe(EVENT_TEMPLATE_PATCHES[key].theme)
  })

  it('hands the preview nothing for "Sans modèle", which sets no theme', () => {
    expect(templateTheme(null)).toBeNull()
  })
})

describe('the retention a card announces to an account with a ceiling', () => {
  const capped = (days: number): string =>
    `${fr.admin.retention} : ${fr.admin.retentionDays(days)}, ${fr.admin.templateRetentionCapNote}`
  const plain = (days: number): string => `${fr.admin.retention} : ${fr.admin.retentionDays(days)}`

  // The cases of `ClientCeilings.clampRetention` (src/domain/clients/clientCeilings.ts), which is the rule.
  it.each([
    ['shortens a longer template to the ceiling, and says whose limit it is', 90, 30, capped(30)],
    ['gives "keep for ever" the ceiling too', null, 30, capped(30)],
    ['leaves a template at the ceiling as it is', 30, 30, plain(30)],
    ['never lengthens a shorter template', 30, 90, plain(30)],
    ['changes nothing without a ceiling', 90, null, plain(90)],
    ['keeps "for ever" without a ceiling', null, null, fr.admin.retentionUnlimited],
  ] as const)('%s', (_rule, requested, cap, line) => {
    expect(templateRetentionLine(requested, fr, cap)).toBe(line)
  })

  it('is the line the summary of a template carries', () => {
    expect(templateSummary(EVENT_TEMPLATE_PATCHES.wedding, fr, 30)).toContain(capped(30))
  })
})

describe('whose ceiling a creation from the form answers to', () => {
  const client = (maxRetentionDays: number | null) => ({ ceilings: { maxRetentionDays } })

  it.each([
    ['takes the ceiling of the one client', true, false, [client(30)], 30],
    ['gives the operator none, whatever it belongs to', true, true, [client(30)], null],
    ['has none for an account in no client', true, false, [], null],
    [
      'says nothing for an account in several, which the form cannot place',
      true,
      false,
      [client(30), client(90)],
      'unknown',
    ],
    ['says nothing before the box has answered', false, false, [], 'unknown'],
  ] as const)('%s', (_rule, known, operator, clients, cap) => {
    expect(retentionCapOf({ known, operator, clients })).toBe(cap)
  })
})
