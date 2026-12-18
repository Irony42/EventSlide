import { describe, expect, it } from 'vitest'
import { ContentHash } from '../photos/contentHash'
import {
  carriedOverSettings,
  REVEAL_DECISIONS,
  SETTINGS_DECISIONS,
  VOICE_DECISIONS,
  WALL_DECISIONS,
} from './eventDuplicate'
import { DEFAULT_REVEAL_SETTINGS } from './eventRevealSettings'
import { DEFAULT_GUESTBOOK_VOICE_SETTINGS } from './eventGuestbookVoiceSettings'
import { EventSettings, type EventSettingsProps } from './eventSettings'
import { createEventTheme, DEFAULT_EVENT_THEME } from './eventTheme'
import { DEFAULT_WALL_SETTINGS } from './eventWallSettings'

const hash = (digit: string): ContentHash => {
  const parsed = ContentHash.create(digit.repeat(ContentHash.hexLength))
  if (!parsed.ok) throw new Error('fixture hash refused')
  return parsed.value
}

const must = <T>(result: { ok: true; value: T } | { ok: false; error: { code: string } }): T => {
  if (!result.ok) throw new Error(`fixture refused: ${result.error.code}`)
  return result.value
}

/** Every field moved off its default, instants and file hashes included. */
const customised = (): EventSettings => {
  const base = must(
    EventSettings.create({
      moderation: 'auto',
      allowCaptions: false,
      allowReactions: false,
      allowClips: false,
      allowTelegram: true,
      allowGuestbook: false,
      allowGuestSave: false,
      guestbookOnWall: false,
      allowGuestSelfDelete: false,
      guestSelfDeleteGraceSeconds: 30,
      retentionDays: 90,
      maxPhotosPerGuest: 12,
      theme: {
        ...DEFAULT_EVENT_THEME,
        accentHue: 40,
        frame: 'square',
        ambiance: 'custom',
        custom: { ground: 'dark', groundHue: 200, faces: 'eventslide' },
      },
      wallLanguage: 'de',
      welcomeMessage: 'Bienvenue chez nous',
      wall: {
        layout: 'mosaic',
        slideIntervalMs: 12_000,
        mixedEnabled: true,
        mixedWallSeconds: 90,
        mixedSlideshowSeconds: 45,
        mixedAnchorMs: 1_700_000_000_000,
        souvenirCounter: true,
        newPhotoSignal: true,
        freshLane: false,
        tilt: false,
        showTime: true,
        qrVisible: false,
        qrScale: 1.25,
        qrPlacement: 'top-start',
        qrOnly: false,
        soundEnabled: true,
        soundTone: 'bell',
        soundVolume: 80,
        momentEnabled: false,
      },
      reveal: { enabled: true, at: new Date('2026-06-21T01:00:00.000Z'), film: true },
      guestbookVoice: { enabled: true, sealed: true, opensAtMs: 1_700_000_100_000 },
    }),
  )
  return base.withLogo(hash('a')).withVenuePhoto(hash('b'))
}

const carried = (source: EventSettings): EventSettings => must(carriedOverSettings(source))

describe('carriedOverSettings', () => {
  it('carries every configuration field of the source settings', () => {
    const source = customised().toProps()
    const copy = carried(customised()).toProps()

    const configuration = (props: EventSettingsProps) => ({
      ...props,
      allowTelegram: null,
      logo: null,
      venuePhoto: null,
      wall: { ...props.wall, mixedAnchorMs: null },
      reveal: { ...props.reveal, at: null },
      guestbookVoice: { ...props.guestbookVoice, opensAtMs: null },
    })

    expect(configuration(copy)).toEqual(configuration(source))
    // Guards the comparison itself: the fixture really moved each carried field off its default.
    expect(copy.moderation).toBe('auto')
    expect(copy.wall.layout).toBe('mosaic')
    expect(copy.wall.momentEnabled).toBe(false)
    expect(copy.reveal.film).toBe(true)
    expect(copy.guestbookVoice.sealed).toBe(true)
    expect(copy.wallLanguage).toBe('de')
  })

  it('never carries an instant: reveal time, voice opening time, mixed-slideshow anchor', () => {
    const copy = carried(customised()).toProps()

    expect(copy.reveal.at).toBeNull()
    expect(copy.guestbookVoice.opensAtMs).toBeNull()
    expect(copy.wall.mixedAnchorMs).toBeNull()
  })

  it('resets the reveal time and keeps the reveal switch', () => {
    const copy = carried(customised()).toProps()

    expect(copy.reveal).toEqual({ ...DEFAULT_REVEAL_SETTINGS, enabled: true, film: true })
    expect(copy.guestbookVoice).toEqual({
      ...DEFAULT_GUESTBOOK_VOICE_SETTINGS,
      enabled: true,
      sealed: true,
    })
    expect(copy.wall.mixedAnchorMs).toBe(DEFAULT_WALL_SETTINGS.mixedAnchorMs)
  })

  it('resets the Telegram switch because bindings are never copied', () => {
    expect(customised().allowTelegram).toBe(true)
    expect(carried(customised()).allowTelegram).toBe(false)
  })

  it('starts with no logo and no venue photo until their files are copied', () => {
    const source = customised()
    expect(source.logo).not.toBeNull()
    expect(source.venuePhoto).not.toBeNull()

    const copy = carried(source)

    expect(copy.logo).toBeNull()
    expect(copy.venuePhoto).toBeNull()
  })

  it('keeps a custom ambiance whole', () => {
    expect(carried(customised()).theme).toEqual(customised().theme)
    expect(carried(customised()).theme.custom).toEqual({
      ground: 'dark',
      groundHue: 200,
      faces: 'eventslide',
    })
  })

  it('keeps a theme the current legibility rule would refuse', () => {
    // 160 is a hue `createEventTheme` refuses today; a stored theme that predates the rule must
    // still copy, as it still renders.
    const stale = { ...DEFAULT_EVENT_THEME, accentHue: 160 }
    expect(createEventTheme(stale).ok).toBe(false)
    const source = must(
      EventSettings.restore({ ...EventSettings.default().toProps(), theme: stale }),
    )

    expect(carried(source).theme.accentHue).toBe(160)
  })

  it('does not alias the source: the copy is a new settings object', () => {
    const source = customised()

    expect(carried(source)).not.toBe(source)
  })

  it('answers the refusal of a source whose settings the domain would refuse', () => {
    const broken = { toProps: () => ({ ...EventSettings.default().toProps(), retentionDays: 0 }) }

    const result = carriedOverSettings(broken)

    expect(!result.ok && result.error.code).toBe('eventSettings.retentionDaysInvalid')
  })
})

describe('the carry table', () => {
  const keysOf = (value: object): string[] => Object.keys(value).sort()

  it('classifies every key of EventSettingsProps', () => {
    // Fails when a settings field is added without a decision about whether a copy takes it.
    expect(keysOf(SETTINGS_DECISIONS)).toEqual(keysOf(EventSettings.default().toProps()))
  })

  it('classifies every key of the wall, reveal and voice settings', () => {
    expect(keysOf(WALL_DECISIONS)).toEqual(keysOf(DEFAULT_WALL_SETTINGS))
    expect(keysOf(REVEAL_DECISIONS)).toEqual(keysOf(DEFAULT_REVEAL_SETTINGS))
    expect(keysOf(VOICE_DECISIONS)).toEqual(keysOf(DEFAULT_GUESTBOOK_VOICE_SETTINGS))
  })

  it('names the nested groups as nested and nothing else', () => {
    const nested = Object.entries(SETTINGS_DECISIONS)
      .filter(([, decision]) => decision === 'nested')
      .map(([key]) => key)

    expect(nested.sort()).toEqual(['guestbookVoice', 'reveal', 'wall'])
  })
})
