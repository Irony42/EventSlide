import { describe, expect, it } from 'vitest'
import { DEFAULT_EVENT_THEME } from '../../../design-system/eventTheme'
import {
  aWallGuestbookMessage,
  aWallMission,
  aWallResponse,
} from '../../../testing/renderWithProviders'
import { SETTINGS_EXEMPT, sameSettings } from './useWallPlaylist'
import type {
  EventThemeDto,
  WallGuestbookMessageDto,
  WallMissionDto,
  WallResponse,
  WallAnnouncementDto,
  WallChallengeDto,
  WallRemoteDto,
} from '../../../lib/api/dto'

/**
 * The guard on the guard.
 *
 * `sameSettings` decides whether a refetch reaches a running projector, and it is a list
 * of hand-written comparisons. It is complete today; the day somebody adds a tenth field
 * to the wall response it silently is not, and the symptom is the one roadmap 2.2 was
 * written to fix — the room never learns, and on an empty wall never learns at all,
 * because `revision` fingerprints `items` and nothing else.
 *
 * So rather than trusting the list, this walks the response a real server sends and
 * requires every key to be either compared or deliberately exempted. A new field fails
 * here, by name, before it can fail at a wedding.
 */
describe('every field of the wall response is accounted for', () => {
  it.each(
    Object.keys(aWallResponse()).filter(
      // `joinCard` is an object the generic walk cannot move; its three fields are walked below.
      (key) => !SETTINGS_EXEMPT.includes(key) && key !== 'joinCard' && key !== 'sound',
    ),
  )('notices a change to %s', (key) => {
    const kept = aWallResponse()
    const fresh = aWallResponse()

    // A value of the right shape but a different content, whatever the field holds.
    const changed: Record<string, unknown> = { ...fresh }
    const current: unknown = changed[key]
    changed[key] =
      typeof current === 'number'
        ? current + 1
        : typeof current === 'string'
          ? `${current}-moved`
          : typeof current === 'boolean'
            ? !current
            : { ...(current as object), name: 'Une autre soirée', accentHue: 250 }

    expect(sameSettings(kept, changed as unknown as typeof fresh)).toBe(false)
  })

  /**
   * And one level down, because the theme is an object and the walk above is not recursive.
   *
   * This is the hole roadmap 11.5 fell into and the reason it is worth writing out: the
   * enumeration only ever saw the response's top level, `theme` arrives there as one value,
   * and `material` was added to the wire and compared nowhere while this file stayed green.
   * A change to it would then have reached a running projector only when the next
   * photograph moved `revision` — which on the empty wall a host is looking at while they
   * choose is never.
   */
  it('notices the host writing, changing or clearing the welcome message', () => {
    // `brand` is not in `aWallResponse`'s shape, so the sweep above cannot see it, and a message
    // changed on the empty wall the host is looking at moves no photograph and so no `revision`.
    const withMessage = (welcomeMessage: string | null) => ({
      ...aWallResponse(),
      brand: { welcomeMessage, logoUrl: null },
    })

    expect(sameSettings(withMessage(null), withMessage('Bienvenue'))).toBe(false)
    expect(sameSettings(withMessage('Bienvenue'), withMessage('Autre'))).toBe(false)
    expect(sameSettings(withMessage('Bienvenue'), withMessage(null))).toBe(false)
    expect(sameSettings(withMessage('Bienvenue'), withMessage('Bienvenue'))).toBe(true)
  })

  it('notices the host uploading, replacing or removing the logo', () => {
    const withLogo = (logoUrl: string | null) => ({
      ...aWallResponse(),
      brand: { welcomeMessage: null, logoUrl },
    })
    const one = `/api/events/soiree/logo/${'a'.repeat(64)}`
    const two = `/api/events/soiree/logo/${'b'.repeat(64)}`

    expect(sameSettings(withLogo(null), withLogo(one))).toBe(false)
    expect(sameSettings(withLogo(one), withLogo(two))).toBe(false)
    expect(sameSettings(withLogo(one), withLogo(null))).toBe(false)
    expect(sameSettings(withLogo(one), withLogo(one))).toBe(true)
  })

  describe('the scheduled announcements (spec 21)', () => {
    // `announcements` is not in `aWallResponse`'s shape (absent is what a wall without any sends), so
    // the sweep above cannot see it, and an announcement scheduled or edited moves no photograph.
    const at = '2026-11-16T21:00:00.000Z'
    const one: WallAnnouncementDto = {
      id: 'a1',
      text: 'Gâteau',
      kind: 'fullscreen',
      at,
      durationSeconds: 30,
      countdownSeconds: 300,
    }
    const withItems = (items: readonly WallAnnouncementDto[], nextReadAtMs = 1_000) => ({
      ...aWallResponse(),
      announcements: { items, nextReadAtMs },
    })

    it.each([
      ['id', { ...one, id: 'a2' }],
      ['text', { ...one, text: 'Discours' }],
      ['kind', { ...one, kind: 'discreet' as const }],
      ['at', { ...one, at: '2026-11-16T21:00:01.000Z' }],
      ['durationSeconds', { ...one, durationSeconds: 31 }],
      ['countdownSeconds', { ...one, countdownSeconds: 60 }],
      ['endedAt', { ...one, endedAt: '2026-11-16T21:00:10.000Z' }],
    ] as const)('notices a change to an announcement’s %s', (_field, moved) => {
      expect(sameSettings(withItems([one]), withItems([moved]))).toBe(false)
      expect(sameSettings(withItems([one]), withItems([{ ...one }]))).toBe(true)
    })

    it('notices an announcement scheduled, deleted or added to another', () => {
      expect(sameSettings(aWallResponse(), withItems([one]))).toBe(false)
      expect(sameSettings(withItems([one]), aWallResponse())).toBe(false)
      expect(sameSettings(withItems([one]), withItems([one, { ...one, id: 'a2' }]))).toBe(false)
    })

    it('notices the instant the server asked to read again at: the wall’s timer is armed to it', () => {
      expect(sameSettings(withItems([one], 1_000), withItems([one], 2_000))).toBe(false)
    })
  })

  describe('the wall remote control (spec 40)', () => {
    // `remote` is not in `aWallResponse`'s shape (absent is an older server), so the sweep above
    // cannot see it, and a host pressing a button moves no photograph.
    const until = '2026-12-02T21:00:00.000Z'
    const later = '2026-12-02T21:00:01.000Z'
    const remote: WallRemoteDto = {
      paused: false,
      featured: { photoId: 'p1', until },
      qrHiddenUntil: until,
      moment: null,
    }
    const withRemote = (value: WallRemoteDto) => ({ ...aWallResponse(), remote: value })

    it.each([
      ['paused', { ...remote, paused: true }],
      ['featured photograph', { ...remote, featured: { photoId: 'p2', until } }],
      ['featured deadline', { ...remote, featured: { photoId: 'p1', until: later } }],
      ['featuring taken away', { ...remote, featured: null }],
      ['hidden card deadline', { ...remote, qrHiddenUntil: later }],
      ['card shown again', { ...remote, qrHiddenUntil: null }],
      [
        'moment launched',
        { ...remote, moment: { kind: 'maries', startedAt: until, until: later } },
      ],
      [
        'moment relaunched',
        { ...remote, moment: { kind: 'maries', startedAt: later, until: later } },
      ],
      [
        'moment of another kind',
        { ...remote, moment: { kind: 'feu', startedAt: until, until: later } },
      ],
    ] as const)('notices a change to the remote’s %s', (_field, moved) => {
      expect(sameSettings(withRemote(remote), withRemote(moved))).toBe(false)
      expect(sameSettings(withRemote(remote), withRemote({ ...remote }))).toBe(true)
    })

    it('notices a moment that ends (the host cut it)', () => {
      const playing = { ...remote, moment: { kind: 'maries', startedAt: until, until: later } }
      expect(sameSettings(withRemote(playing), withRemote(remote))).toBe(false)
      expect(
        sameSettings(
          withRemote(playing),
          withRemote({ ...playing, moment: { ...playing.moment } }),
        ),
      ).toBe(true)
      const shortened = {
        ...playing,
        moment: { ...playing.moment, until: '2026-12-02T21:00:00.500Z' },
      }
      expect(sameSettings(withRemote(playing), withRemote(shortened))).toBe(false)
    })

    it('notices the host turning the moment setting on or off', () => {
      expect(
        sameSettings(
          { ...aWallResponse(), momentEnabled: true },
          { ...aWallResponse(), momentEnabled: false },
        ),
      ).toBe(false)
    })

    it('notices a remote that appears or goes', () => {
      expect(sameSettings(aWallResponse(), withRemote(remote))).toBe(false)
      expect(sameSettings(withRemote(remote), aWallResponse())).toBe(false)
    })
  })

  it('notices the host replacing or removing the venue photo', () => {
    // `groundUrl` is not a key of DEFAULT_EVENT_THEME, so the sweep below cannot see it.
    const kept = aWallResponse()
    const withPhoto = {
      ...aWallResponse(),
      theme: {
        ...DEFAULT_EVENT_THEME,
        groundUrl: '/api/events/e/venue-photo/abc',
      } as unknown as EventThemeDto,
    }
    expect(sameSettings(kept, withPhoto)).toBe(false)
    expect(sameSettings(withPhoto, kept)).toBe(false)
  })

  it.each([
    ['ground', { ground: 'light', groundHue: 40, faces: 'noces' }],
    ['groundHue', { ground: 'dark', groundHue: 41, faces: 'noces' }],
    ['faces', { ground: 'dark', groundHue: 40, faces: 'cabaret' }],
  ] as const)('notices a change to theme.custom.%s', (_key, moved) => {
    // `custom` is not a key of DEFAULT_EVENT_THEME, so the sweep below cannot see it.
    const base = { ground: 'dark', groundHue: 40, faces: 'noces' } as const
    const themed = (custom: typeof base | typeof moved): EventThemeDto => ({
      ...DEFAULT_EVENT_THEME,
      ambiance: 'custom',
      custom,
    })
    const kept = { ...aWallResponse(), theme: themed(base) }
    const changed = { ...aWallResponse(), theme: themed(moved) }

    expect(sameSettings(kept, changed)).toBe(false)
    expect(sameSettings(kept, { ...aWallResponse(), theme: themed(base) })).toBe(true)
  })

  it.each([
    ['visible', { visible: false, scale: 1, placement: 'bottom-end', qrOnly: false }],
    ['scale', { visible: true, scale: 1.05, placement: 'bottom-end', qrOnly: false }],
    ['placement', { visible: true, scale: 1, placement: 'top-start', qrOnly: false }],
    ['qrOnly', { visible: true, scale: 1, placement: 'bottom-end', qrOnly: true }],
  ] as const)('notices a change to joinCard.%s (spec 14)', (_key, moved) => {
    const kept = aWallResponse()

    expect(sameSettings(kept, { ...aWallResponse(), joinCard: moved })).toBe(false)
    expect(sameSettings(kept, aWallResponse())).toBe(true)
  })

  it.each([
    ['enabled', { enabled: true, tone: 'chime', volume: 50 }],
    ['tone', { enabled: false, tone: 'pop', volume: 50 }],
    ['volume', { enabled: false, tone: 'chime', volume: 51 }],
  ] as const)('notices a change to sound.%s (spec 12)', (_key, moved) => {
    const kept = aWallResponse()

    expect(sameSettings(kept, { ...aWallResponse(), sound: moved })).toBe(false)
    expect(sameSettings(kept, aWallResponse())).toBe(true)
  })

  it.each(Object.keys(DEFAULT_EVENT_THEME))('notices a change to theme.%s', (key) => {
    const kept = aWallResponse()
    const theme: Record<string, unknown> = { ...DEFAULT_EVENT_THEME }
    const current: unknown = theme[key]
    theme[key] = typeof current === 'number' ? current + 1 : `${String(current)}-moved`

    const changed = { ...aWallResponse(), theme: theme as unknown as EventThemeDto }

    expect(sameSettings(kept, changed)).toBe(false)
  })

  /**
   * And one level down again, for the same reason and one shape further.
   *
   * `missions` is an **array** of objects, so the top-level walk above changes it by
   * replacing it wholesale — which trips the length comparison and would pass whatever
   * the per-field comparisons said. Each field a row actually draws is pinned here.
   *
   * The one that matters most is `prompt`, and it is the least obvious: a host correcting
   * a typo mid-evening moves no photograph, so `revision` does not change, and a wall that
   * did not compare it would keep showing the typo for the rest of a quiet stretch.
   */
  it.each(Object.keys(aWallMission()))('notices a change to missions[].%s', (key) => {
    const kept = { ...aWallResponse(), missions: [aWallMission()] }
    const row: Record<string, unknown> = { ...aWallMission() }
    const current: unknown = row[key]
    row[key] =
      typeof current === 'number'
        ? current + 1
        : typeof current === 'boolean'
          ? !current
          : `${String(current)}-moved`

    const changed = { ...aWallResponse(), missions: [row as unknown as WallMissionDto] }

    expect(sameSettings(kept, changed)).toBe(false)
  })

  it('notices a prompt the host has added or removed', () => {
    const none = { ...aWallResponse(), missions: [] }
    const one = { ...aWallResponse(), missions: [aWallMission()] }

    expect(sameSettings(none, one)).toBe(false)
    expect(sameSettings(one, none)).toBe(false)
  })

  it.each(Object.keys(aWallGuestbookMessage()))(
    'notices a change to guestbook.messages[].%s',
    (key) => {
      const book = { everyNth: 6, messages: [aWallGuestbookMessage()] }
      const row: Record<string, unknown> = { ...aWallGuestbookMessage() }
      const current: unknown = row[key]
      row[key] = typeof current === 'number' ? current + 1 : `${String(current)}-moved`

      const changed = {
        everyNth: 6,
        messages: [row as unknown as WallGuestbookMessageDto],
      }

      expect(
        sameSettings(
          { ...aWallResponse(), guestbook: book },
          { ...aWallResponse(), guestbook: changed },
        ),
      ).toBe(false)
    },
  )

  it('notices a message published or taken off, and a change of rhythm', () => {
    const none = aWallResponse()
    const one = {
      ...aWallResponse(),
      guestbook: { everyNth: 6, messages: [aWallGuestbookMessage()] },
    }
    const slower = { ...one, guestbook: { everyNth: 9, messages: one.guestbook.messages } }

    expect(sameSettings(none, one)).toBe(false)
    expect(sameSettings(one, none)).toBe(false)
    expect(sameSettings(one, slower)).toBe(false)
    expect(sameSettings(one, { ...one })).toBe(true)
  })

  it('says nothing changed when nothing did', () => {
    expect(sameSettings(aWallResponse(), aWallResponse())).toBe(true)
  })
})

describe('the mixed wall in the wall response (spec 09)', () => {
  const schedule = {
    wallMs: 180_000,
    slideshowMs: 60_000,
    layout: 'mosaic',
    anchorMs: 1_000,
  } as const
  const withMixed = (mixed: NonNullable<WallResponse['mixed']> | null) => ({
    ...aWallResponse(),
    mixed,
  })

  it('ignores the server time, which changes on every read', () => {
    expect(
      sameSettings({ ...aWallResponse(), serverNowMs: 1 }, { ...aWallResponse(), serverNowMs: 2 }),
    ).toBe(true)
  })

  it('notices the mode turned on or off mid-evening', () => {
    expect(sameSettings(withMixed(null), withMixed(schedule))).toBe(false)
    expect(sameSettings(withMixed(schedule), withMixed(null))).toBe(false)
    expect(sameSettings(withMixed(null), withMixed(null))).toBe(true)
    expect(sameSettings(aWallResponse(), withMixed(null))).toBe(true)
  })

  it.each([
    ['the wall duration', { wallMs: 90_000 }],
    ['the slideshow duration', { slideshowMs: 30_000 }],
    ['the layout of the wall phase', { layout: 'collage' }],
    ['the anchor', { anchorMs: 2_000 }],
  ] as const)('notices a change to %s', (_name, change) => {
    expect(sameSettings(withMixed(schedule), withMixed({ ...schedule, ...change }))).toBe(false)
  })

  it('keeps the same schedule as the same', () => {
    expect(sameSettings(withMixed(schedule), withMixed({ ...schedule }))).toBe(true)
  })
})

describe('the timed challenge (spec 10)', () => {
  const challenge = (overrides: Partial<WallChallengeDto> = {}) => ({
    id: 'c1',
    prompt: 'un selfie',
    startedAt: '2026-06-20T21:00:00.000Z',
    endsAt: '2026-06-20T21:02:00.000Z',
    state: 'running' as const,
    answers: null,
    ...overrides,
  })
  const withChallenge = (value: WallChallengeDto | null) => ({
    ...aWallResponse(),
    challenge: value,
  })

  it('notices a challenge starting, ending or being stopped, none of which moves a photograph', () => {
    expect(sameSettings(withChallenge(null), withChallenge(challenge()))).toBe(false)
    expect(sameSettings(withChallenge(challenge()), withChallenge(null))).toBe(false)
    expect(
      sameSettings(withChallenge(challenge()), withChallenge(challenge({ state: 'ended' }))),
    ).toBe(false)
    expect(
      sameSettings(
        withChallenge(challenge()),
        withChallenge(challenge({ endsAt: '2026-06-20T21:00:30.000Z' })),
      ),
    ).toBe(false)
  })

  it('notices the number of answers arriving, and a different challenge or prompt', () => {
    expect(
      sameSettings(
        withChallenge(challenge({ state: 'ended' })),
        withChallenge(challenge({ state: 'ended', answers: 3 })),
      ),
    ).toBe(false)
    expect(sameSettings(withChallenge(challenge()), withChallenge(challenge({ id: 'c2' })))).toBe(
      false,
    )
    expect(
      sameSettings(withChallenge(challenge()), withChallenge(challenge({ prompt: 'autre' }))),
    ).toBe(false)
  })

  it('does not re-render a running wall for the server clock alone, which moves at every read', () => {
    const kept = withChallenge(challenge())
    const fresh = { ...withChallenge(challenge()), serverNowMs: 1_782_000_001_000 }

    expect(sameSettings(kept, fresh)).toBe(true)
  })
})

describe('the reveal gate of a disposable-camera evening (spec 23)', () => {
  // `reveal` is not in `aWallResponse`'s shape (absent is what an ordinary evening sends), so the
  // sweep above cannot see it, and a reveal that moves no photograph moves no `revision`.
  const block = {
    enabled: true,
    revealed: false,
    atMs: 1_800_000_060_000,
    serverNowMs: 1_800_000_000_000,
    film: false,
    readyCount: 12,
  }
  const withReveal = (overrides: Partial<typeof block> = {}) => ({
    ...aWallResponse(),
    reveal: { ...block, ...overrides },
  })

  it.each([
    ['enabled', { enabled: false }],
    ['revealed', { revealed: true }],
    ['atMs', { atMs: 1_800_000_120_000 }],
    ['film', { film: true }],
    ['readyCount', { readyCount: 13 }],
  ] as const)('notices a change to reveal.%s', (_field, moved) => {
    expect(sameSettings(withReveal(), withReveal(moved))).toBe(false)
  })

  it('does not notice the server’s clock moving: the reveal timer is armed from the first reading', () => {
    expect(sameSettings(withReveal(), withReveal({ serverNowMs: 1_800_000_010_000 }))).toBe(true)
  })

  it('notices the block appearing or disappearing', () => {
    expect(sameSettings(aWallResponse(), withReveal())).toBe(false)
    expect(sameSettings(withReveal(), aWallResponse())).toBe(false)
    expect(sameSettings(aWallResponse(), aWallResponse())).toBe(true)
  })
})
