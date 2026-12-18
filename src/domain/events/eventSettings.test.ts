import { describe, expect, it } from 'vitest'
import { DEFAULT_REVEAL_SETTINGS } from './eventRevealSettings'
import { DEFAULT_WALL_SETTINGS } from './eventWallSettings'
import { ContentHash } from '../photos/contentHash'
import type { DomainError } from '../shared/errors'
import type { Result } from '../shared/result'
import { EventSettings, isModerationMode, type EventSettingsPatch } from './eventSettings'
import { DEFAULT_EVENT_THEME } from './eventTheme'

const unwrap = (result: Result<EventSettings, DomainError>): EventSettings => {
  if (!result.ok) throw new Error(`unexpected domain error: ${result.error.code}`)
  return result.value
}

describe('EventSettings defaults', () => {
  it('says voice is on for guests only while the guestbook is open as well (spec 25, rule 13)', () => {
    const on = (patch: EventSettingsPatch): EventSettings => {
      const built = EventSettings.create({
        guestbookVoice: { enabled: true, sealed: true },
        ...patch,
      })
      if (!built.ok) throw new Error(built.error.code)
      return built.value
    }

    expect(on({ allowGuestbook: true }).allowGuestbookVoice).toBe(true)
    expect(on({ allowGuestbook: false }).allowGuestbookVoice).toBe(false)
    expect(EventSettings.default().allowGuestbookVoice).toBe(false)
    // The switch itself is left as the host set it, and so is the secret.
    expect(on({ allowGuestbook: false }).guestbookVoice.enabled).toBe(true)
    expect(on({ allowGuestbook: false }).guestbookVoiceSealed).toBe(true)
    expect(EventSettings.default().guestbookVoiceSealed).toBe(false)
  })

  it('connects no Telegram group by default, for a new event as for one that exists (spec 27)', () => {
    expect(EventSettings.default().allowTelegram).toBe(false)
  })

  it('holds every photo for a decision, so nothing reaches the wall unmoderated', () => {
    expect(EventSettings.default().moderation).toBe('manual')
  })

  it('opens the guestbook for a new event and shows its messages on the wall', () => {
    // Pierre, spec 01 Q1: on for new events. An event that exists is read back as off, which the
    // SQLite repository test holds (`settingsBooleanAddedLater`).
    const settings = EventSettings.default()

    expect([settings.allowGuestbook, settings.guestbookOnWall]).toEqual([true, true])
  })

  it('invites the guests of a new event to open a wall of their own', () => {
    expect(EventSettings.default().guestSignupInvite).toBe(true)
  })

  it('patches the signup invitation alone and leaves the other settings alone', () => {
    const before = EventSettings.default()
    const off = unwrap(before.with({ guestSignupInvite: false }))

    expect(off.guestSignupInvite).toBe(false)
    expect({ ...off.toProps(), guestSignupInvite: true }).toEqual(before.toProps())
    expect(unwrap(off.with({ moderation: 'auto' })).guestSignupInvite).toBe(false)
  })

  it('lets guests save a photograph on a new event (spec 24)', () => {
    expect(EventSettings.default().allowGuestSave).toBe(true)
  })

  it('keeps allowGuestSave through a patch that does not name it, and turns it off when told', () => {
    const off = unwrap(EventSettings.create({ allowGuestSave: false }))

    expect(unwrap(off.with({ moderation: 'auto' })).allowGuestSave).toBe(false)
    expect(unwrap(EventSettings.default().with({ moderation: 'auto' })).allowGuestSave).toBe(true)
    expect(unwrap(EventSettings.default().with({ allowGuestSave: false })).allowGuestSave).toBe(
      false,
    )
  })

  it('lets a guest caption, react and take back their own photo', () => {
    const settings = EventSettings.default()

    expect(settings.allowCaptions).toBe(true)
    expect(settings.allowReactions).toBe(true)
    expect(settings.allowGuestSelfDelete).toBe(true)
  })

  it('never deletes anything on its own and puts no cap on a guest', () => {
    const settings = EventSettings.default()

    expect(settings.retentionDays).toBeNull()
    expect(settings.maxPhotosPerGuest).toBeNull()
  })

  it('looks exactly as the product did before theming existed', () => {
    // The whole point of the default theme: an event nobody themed must render byte for
    // byte what it rendered yesterday, or every committed wall baseline is wrong.
    //
    // The literal, not `DEFAULT_EVENT_THEME` — `DEFAULTS.theme` *is* that constant, so
    // comparing the two would pass whatever either of them became. 305 is the hue
    // `tokens.css` declares, `sans` the stack it already resolves to, `soft` the radius
    // the wall already draws.
    expect(EventSettings.default().theme).toEqual({
      accentHue: 305,
      fonts: 'sans',
      frame: 'soft',
      ambiance: 'eventslide',
    })
  })

  it('hands out a default theme nothing can edit under another event', () => {
    // `{ ...DEFAULTS }` is a shallow copy, so every unthemed event shares one theme
    // object. Frozen, that sharing is free; unfrozen it is a mutation away from
    // recolouring every event on the box at once.
    expect(Object.isFrozen(EventSettings.default().theme)).toBe(true)
    expect(EventSettings.default().theme).toBe(DEFAULT_EVENT_THEME)
  })

  it('hands each caller its own props, so nothing can edit the defaults themselves', () => {
    const one = EventSettings.default()
    const other = EventSettings.default()

    expect(one.toProps()).not.toBe(other.toProps())
  })

  it('gives a guest fifteen minutes to take a photo back', () => {
    expect(EventSettings.default().guestSelfDeleteGraceSeconds).toBe(900)
  })

  it('exposes the grace window in milliseconds, the unit the Photo predicates use', () => {
    expect(EventSettings.default().guestSelfDeleteGraceMs).toBe(900_000)
  })
})

describe('EventSettings.create', () => {
  it('keeps the defaults for every field the host did not set', () => {
    const settings = unwrap(EventSettings.create({ moderation: 'auto' }))

    expect(settings.moderation).toBe('auto')
    expect(settings.guestSelfDeleteGraceSeconds).toBe(900)
  })

  it('takes every value the host did set', () => {
    const settings = unwrap(
      EventSettings.create({
        moderation: 'auto',
        allowCaptions: false,
        allowReactions: false,
        allowClips: false,
        allowTelegram: true,
        allowGuestbook: true,
        allowGuestSave: false,
        guestbookOnWall: false,
        guestSignupInvite: false,
        allowGuestSelfDelete: false,
        guestSelfDeleteGraceSeconds: 60,
        retentionDays: 30,
        maxPhotosPerGuest: 20,
        theme: {
          accentHue: 345,
          fonts: 'serif',
          frame: 'round',
          ambiance: 'guinguette',
        },
        wallLanguage: 'de',
        wall: { layout: 'mosaic', slideIntervalMs: 12_000 },
        guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_800_000_000_000 },
      }),
    )

    expect([settings.allowGuestbook, settings.guestbookOnWall]).toEqual([true, false])
    expect(settings.toProps()).toEqual({
      moderation: 'auto',
      allowCaptions: false,
      allowReactions: false,
      allowClips: false,
      allowTelegram: true,
      allowGuestbook: true,
      allowGuestSave: false,
      guestbookOnWall: false,
      guestSignupInvite: false,
      allowGuestSelfDelete: false,
      guestSelfDeleteGraceSeconds: 60,
      retentionDays: 30,
      maxPhotosPerGuest: 20,
      theme: {
        accentHue: 345,
        fonts: 'serif',
        frame: 'round',
        ambiance: 'guinguette',
      },
      wallLanguage: 'de',
      venuePhoto: null,
      welcomeMessage: null,
      logo: null,
      wall: { ...DEFAULT_WALL_SETTINGS, layout: 'mosaic', slideIntervalMs: 12_000 },
      reveal: DEFAULT_REVEAL_SETTINGS,
      guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_800_000_000_000 },
    })
  })

  it('accepts a zero grace window, which turns the window off without the feature', () => {
    const settings = unwrap(
      EventSettings.create({ guestSelfDeleteGraceSeconds: EventSettings.graceSecondsRange.min }),
    )

    expect(settings.guestSelfDeleteGraceSeconds).toBe(0)
  })

  it('accepts a grace window of a whole day', () => {
    const settings = unwrap(
      EventSettings.create({ guestSelfDeleteGraceSeconds: EventSettings.graceSecondsRange.max }),
    )

    expect(settings.guestSelfDeleteGraceSeconds).toBe(86_400)
  })

  it.each([[-1], [86_401], [900.5]])(
    'refuses a grace window of %p seconds',
    (guestSelfDeleteGraceSeconds: number) => {
      const result = EventSettings.create({ guestSelfDeleteGraceSeconds })

      expect(!result.ok && result.error.code).toBe('eventSettings.graceSecondsInvalid')
    },
  )

  it('reports the range it enforced, so the form can phrase it in French', () => {
    const result = EventSettings.create({ guestSelfDeleteGraceSeconds: -1 })

    expect(!result.ok && result.error.details).toEqual({ min: 0, max: 86_400 })
  })

  it.each([[EventSettings.retentionDaysRange.min], [EventSettings.retentionDaysRange.max]])(
    'accepts a retention policy of %p days',
    (retentionDays: number) => {
      const settings = unwrap(EventSettings.create({ retentionDays }))

      expect(settings.retentionDays).toBe(retentionDays)
    },
  )

  it.each([[0], [3_651], [30.5]])(
    'refuses a retention policy of %p days',
    (retentionDays: number) => {
      const result = EventSettings.create({ retentionDays })

      expect(!result.ok && result.error.code).toBe('eventSettings.retentionDaysInvalid')
    },
  )

  it('reads an explicit null retention policy as keep the album forever', () => {
    const settings = unwrap(EventSettings.create({ retentionDays: null }))

    expect(settings.retentionDays).toBeNull()
  })

  it.each([[EventSettings.maxPhotosPerGuestRange.min], [EventSettings.maxPhotosPerGuestRange.max]])(
    'accepts a cap of %p photos per guest',
    (maxPhotosPerGuest: number) => {
      const settings = unwrap(EventSettings.create({ maxPhotosPerGuest }))

      expect(settings.maxPhotosPerGuest).toBe(maxPhotosPerGuest)
    },
  )

  it.each([[0], [10_001], [12.5]])(
    'refuses a cap of %p photos per guest',
    (maxPhotosPerGuest: number) => {
      const result = EventSettings.create({ maxPhotosPerGuest })

      expect(!result.ok && result.error.code).toBe('eventSettings.maxPhotosPerGuestInvalid')
    },
  )

  it('reads an explicit null cap as unlimited', () => {
    const settings = unwrap(EventSettings.create({ maxPhotosPerGuest: null }))

    expect(settings.maxPhotosPerGuest).toBeNull()
  })

  it('reports a bad setting as a parse failure, not a conflict', () => {
    const result = EventSettings.create({ retentionDays: 0 })

    expect(!result.ok && result.error.kind).toBe('invalid')
  })
})

describe('EventSettings.with', () => {
  it('changes the field the host edited', () => {
    const settings = unwrap(EventSettings.default().with({ moderation: 'auto' }))

    expect(settings.moderation).toBe('auto')
  })

  it('leaves every other field as it was', () => {
    const before = unwrap(EventSettings.create({ retentionDays: 30, allowReactions: false }))

    const after = unwrap(before.with({ moderation: 'auto' }))

    expect(after.retentionDays).toBe(30)
    expect(after.allowReactions).toBe(false)
  })

  it('leaves the original settings untouched', () => {
    const before = EventSettings.default()

    unwrap(before.with({ moderation: 'auto' }))

    expect(before.moderation).toBe('manual')
  })

  it('clears a retention policy when the host explicitly asks for no expiry', () => {
    const before = unwrap(EventSettings.create({ retentionDays: 30 }))

    const after = unwrap(before.with({ retentionDays: null }))

    expect(after.retentionDays).toBeNull()
  })

  it('keeps the current retention policy when the patch does not mention it', () => {
    const before = unwrap(EventSettings.create({ retentionDays: 30 }))

    const after = unwrap(before.with({ allowCaptions: false }))

    expect(after.retentionDays).toBe(30)
  })

  it('refuses a patch that would put a field out of range', () => {
    const before = EventSettings.default()

    const result = before.with({ maxPhotosPerGuest: 0 })

    expect(!result.ok && result.error.code).toBe('eventSettings.maxPhotosPerGuestInvalid')
  })

  it('takes a theme as one decision, never half of one', () => {
    // Replaced whole rather than merged: the legibility rule judges the three choices
    // together, so a patch carrying only a hue must not leave a font behind from before.
    const before = unwrap(
      EventSettings.create({
        theme: {
          accentHue: 250,
          fonts: 'serif',
          frame: 'round',
          ambiance: 'guinguette',
        },
      }),
    )

    const after = unwrap(
      before.with({
        theme: {
          accentHue: 345,
          fonts: 'sans',
          frame: 'soft',
          ambiance: 'guinguette',
        },
      }),
    )

    expect(after.theme).toEqual({
      accentHue: 345,
      fonts: 'sans',
      frame: 'soft',
      ambiance: 'guinguette',
    })
  })

  it('keeps the theme when the patch does not mention it', () => {
    const before = unwrap(
      EventSettings.create({
        theme: {
          accentHue: 250,
          fonts: 'serif',
          frame: 'round',
          ambiance: 'guinguette',
        },
      }),
    )

    const after = unwrap(before.with({ allowCaptions: false }))

    expect(after.theme.accentHue).toBe(250)
  })

  it('holds no venue photograph until one is set, and clears it on null', () => {
    const digest = ContentHash.create('cd'.repeat(32))
    if (!digest.ok) throw new Error('fixture digest')
    const settings = EventSettings.default()
    expect(settings.venuePhoto).toBeNull()

    const named = unwrap(settings.with({ venuePhoto: digest.value }))
    const cleared = unwrap(named.with({ venuePhoto: null }))

    expect(named.venuePhoto?.value).toBe(digest.value.value)
    expect(cleared.venuePhoto).toBeNull()
  })

  it('holds no welcome message by default', () => {
    expect(EventSettings.default().welcomeMessage).toBeNull()
  })

  it('keeps the welcome message when a patch does not mention it', () => {
    const set = unwrap(EventSettings.default().with({ welcomeMessage: 'Bienvenue !' }))

    expect(unwrap(set.with({ allowCaptions: false })).welcomeMessage).toBe('Bienvenue !')
  })

  it('clears the welcome message on null', () => {
    const set = unwrap(EventSettings.default().with({ welcomeMessage: 'Bienvenue !' }))

    expect(unwrap(set.with({ welcomeMessage: null })).welcomeMessage).toBeNull()
  })

  it('judges a welcome message the host chooses, and cleans it', () => {
    expect(unwrap(EventSettings.create({ welcomeMessage: '  Salut   toi  ' })).welcomeMessage).toBe(
      'Salut toi',
    )
    const refused = EventSettings.default().with({ welcomeMessage: 'x'.repeat(281) })
    expect(!refused.ok && refused.error.code).toBe('eventSettings.welcomeTooLong')
  })

  it('does not re-judge a stored welcome message when another setting is saved', () => {
    const stored = unwrap(
      EventSettings.restore({
        ...EventSettings.default().toProps(),
        welcomeMessage: 'x'.repeat(500),
      }),
    )

    expect(unwrap(stored.with({ allowCaptions: false })).welcomeMessage).toBe('x'.repeat(500))
  })

  it('restores a welcome message that breaks the rule without throwing', () => {
    const restored = (welcomeMessage: unknown): string | null =>
      unwrap(
        EventSettings.restore({
          ...EventSettings.default().toProps(),
          welcomeMessage: welcomeMessage as string | null,
        }),
      ).welcomeMessage

    expect(restored('y'.repeat(500))).toBe('y'.repeat(500))
    expect(restored(42)).toBeNull()
  })

  it('names and clears the venue photograph without touching a single other setting', () => {
    const digest = ContentHash.create('cd'.repeat(32))
    if (!digest.ok) throw new Error('fixture digest')
    const before = unwrap(EventSettings.create({ retentionDays: 30, allowCaptions: false }))

    const named = before.withVenuePhoto(digest.value)
    const cleared = named.withVenuePhoto(null)

    expect(named.venuePhoto?.value).toBe(digest.value.value)
    expect({ ...named.toProps(), venuePhoto: null }).toEqual(before.toProps())
    expect(cleared.toProps()).toEqual(before.toProps())
    // A new value: the original is not edited under whoever holds it.
    expect(before.venuePhoto).toBeNull()
  })

  it('keeps the venue photograph when the host saves something else, a theme included', () => {
    // The photograph arrives by its own route, so a settings save that never mentions it
    // must not be able to drop it: that is the whole reason it sits beside the theme.
    const digest = ContentHash.create('cd'.repeat(32))
    if (!digest.ok) throw new Error('fixture digest')
    const named = unwrap(EventSettings.default().with({ venuePhoto: digest.value }))

    const after = unwrap(
      named.with({
        allowCaptions: false,
        theme: { ...DEFAULT_EVENT_THEME, ambiance: 'guinguette' },
      }),
    )

    expect(after.venuePhoto?.value).toBe(digest.value.value)
  })

  it('refuses a theme the legibility rule rejects, and says which rule', () => {
    const result = EventSettings.default().with({
      theme: {
        accentHue: 160,
        fonts: 'sans',
        frame: 'soft',
        ambiance: 'guinguette',
      },
    })

    expect(!result.ok && result.error.code).toBe('eventTheme.accentTooCloseToStatus')
  })
})

describe('isModerationMode', () => {
  it.each([['manual'], ['auto']])('recognises %s', (value: string) => {
    expect(isModerationMode(value)).toBe(true)
  })

  it.each([['automatic'], ['MANUAL'], [''], [42], [null], [undefined], [{ mode: 'auto' }]])(
    'refuses %p, which a stored settings blob could still contain',
    (value: unknown) => {
      expect(isModerationMode(value)).toBe(false)
    },
  )
})

describe('a theme the current rule would refuse, on an event that already has one', () => {
  /**
   * The asymmetry between `createEventTheme` and `restoreEventTheme` exists so that a
   * legibility rule tightened on Tuesday does not take somebody's Saturday wedding off
   * the screen. It was defeated on the one path a host uses every day: `with` judged the
   * *stored* theme as a fresh choice on every save, so an unrelated patch answered
   * `eventTheme.accentTooCloseToStatus` and made every setting on the page unsavable
   * until the host also changed a colour they never chose.
   *
   * Hue 30 stands in for "legal when it was chosen, refused by today's rule" — it is
   * eight degrees from `--danger`, which `restore` accepts on shape and `create`
   * refuses on legibility.
   */
  const stored = {
    accentHue: 30,
    fonts: 'sans',
    frame: 'soft',
    ambiance: 'guinguette',
  } as const

  it('is read back without being re-judged', () => {
    const restored = EventSettings.restore({
      ...EventSettings.default().toProps(),
      theme: stored,
    })

    expect(restored.ok).toBe(true)
  })

  it('does not block a patch that changes something else entirely', () => {
    const settings = unwrap(
      EventSettings.restore({ ...EventSettings.default().toProps(), theme: stored }),
    )

    const saved = settings.with({ allowReactions: false })

    expect(saved.ok).toBe(true)
    expect(unwrap(saved).theme.accentHue).toBe(30)
  })

  it('still refuses the host who chooses that colour themselves', () => {
    const settings = unwrap(
      EventSettings.restore({ ...EventSettings.default().toProps(), theme: stored }),
    )

    const chosen = settings.with({
      theme: {
        accentHue: 30,
        fonts: 'serif',
        frame: 'soft',
        ambiance: 'guinguette',
      },
    })

    expect(chosen.ok).toBe(false)
    expect(!chosen.ok && chosen.error.code).toBe('eventTheme.accentTooCloseToStatus')
  })
})

/**
 * The language the room's screen speaks (roadmap 1.5).
 *
 * The decisions worth protecting here are the two that are easy to get wrong later: the
 * default an event with no opinion gets, and the refusal of a tag the client has no
 * table for. `eventLanguage.ts` argues what the field means; this says what the settings
 * object does with it.
 */
describe('the wall language', () => {
  it('is French for a host who never chose one', () => {
    expect(EventSettings.default().wallLanguage).toBe('fr')
  })

  it('is kept exactly as the host set it', () => {
    expect(unwrap(EventSettings.create({ wallLanguage: 'de' })).wallLanguage).toBe('de')
  })

  it('survives a change to an unrelated setting', () => {
    // The thing a partial update must never do: a host toggling reactions on the settings
    // page has said nothing about language, and `pick` leaving it alone is what stops the
    // projector reverting to French mid-evening.
    const german = unwrap(EventSettings.create({ wallLanguage: 'de' }))
    const changed = unwrap(german.with({ allowReactions: false }))

    expect(changed.wallLanguage).toBe('de')
    expect(changed.allowReactions).toBe(false)
  })

  it('refuses a language this build has no table for', () => {
    // The type says `EventLanguage`, so this can only arrive from outside the build — a
    // hand-edited settings blob, or another program writing the column. Storing it would
    // put a projector on a language nothing can render, silently.
    const result = EventSettings.create({ wallLanguage: 'pl' as 'fr' })

    expect(result.ok).toBe(false)
    expect(!result.ok && result.error.code).toBe('eventSettings.wallLanguageInvalid')
  })

  it('refuses one on the read path too, rather than defaulting it silently', () => {
    // `restore` is lenient about the *theme* on purpose — a tightened legibility rule
    // must not take a live wedding off the screen — and that leniency does not extend
    // here. A stored language outside the vocabulary is not a rule that moved under an
    // event; it is a value no version of this product ever wrote.
    const result = EventSettings.restore({
      ...EventSettings.default().toProps(),
      wallLanguage: 'pl' as 'fr',
    })

    expect(result.ok).toBe(false)
    expect(!result.ok && result.error.code).toBe('eventSettings.wallLanguageInvalid')
  })
})

describe('EventSettings logo', () => {
  const digest = ContentHash.create('ef'.repeat(32))
  if (!digest.ok) throw new Error('fixture digest')

  it('holds no logo until one is named, and names and clears it without touching any other setting', () => {
    const before = unwrap(EventSettings.create({ retentionDays: 30, welcomeMessage: 'Salut' }))
    expect(before.logo).toBeNull()

    const named = before.withLogo(digest.value)
    const cleared = named.withLogo(null)

    expect(named.logo?.value).toBe(digest.value.value)
    expect({ ...named.toProps(), logo: null }).toEqual(before.toProps())
    expect(cleared.toProps()).toEqual(before.toProps())
  })

  it('keeps the logo across a settings patch that does not mention it', () => {
    const named = EventSettings.default().withLogo(digest.value)

    expect(unwrap(named.with({ allowCaptions: false })).logo?.value).toBe(digest.value.value)
  })
})
