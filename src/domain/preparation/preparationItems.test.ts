import { describe, expect, it } from 'vitest'
import { DEFAULT_EVENT_THEME } from '../events/eventTheme'
import {
  appearanceDiffersFromDefault,
  isAcknowledgeableKey,
  preparationView,
  type PreparationFacts,
  type PreparationKey,
} from './preparationItems'

const NOW = new Date('2026-12-02T18:00:00.000Z')
const EARLIER = new Date('2026-12-02T17:00:00.000Z')
const LATER = new Date('2026-12-03T18:00:00.000Z')

const facts = (overrides: Partial<PreparationFacts> = {}): PreparationFacts => ({
  status: 'draft',
  startsAt: LATER,
  now: NOW,
  moderation: 'manual',
  theme: DEFAULT_EVENT_THEME,
  hasLogo: false,
  appearanceAckAt: null,
  moderationAckAt: null,
  printOpenedAt: null,
  wallSeenAt: null,
  testWallServedAt: null,
  hasOtherModerator: false,
  dismissedAt: null,
  ...overrides,
})

const stateOf = (view: ReturnType<typeof preparationView>, key: PreparationKey) =>
  view.items.find((item) => item.key === key)

describe('preparationView', () => {
  it('lists the lines in the order the host does things', () => {
    expect(preparationView(facts()).items.map((item) => item.key)).toEqual([
      'appearance',
      'moderation',
      'print',
      'wall',
      'test',
      'moderator',
    ])
  })

  it('has nothing ticked for an event nobody has touched', () => {
    const view = preparationView(facts())
    expect(view.doneCount).toBe(0)
    expect(view.requiredCount).toBe(5)
    expect(view.allDone).toBe(false)
    expect(view.items.every((item) => item.state !== 'done')).toBe(true)
  })

  it('ticks the appearance from the host agreeing, with the date', () => {
    const item = stateOf(preparationView(facts({ appearanceAckAt: EARLIER })), 'appearance')
    expect(item).toMatchObject({ state: 'done', doneAt: EARLIER })
  })

  it('ticks the appearance when the look differs from the default, with no date', () => {
    const view = preparationView(facts({ theme: { ...DEFAULT_EVENT_THEME, accentHue: 20 } }))
    expect(stateOf(view, 'appearance')).toMatchObject({ state: 'done', doneAt: null })
  })

  it('does not tick the moderation from the default mode alone', () => {
    expect(stateOf(preparationView(facts({ moderation: 'manual' })), 'moderation')?.state).toBe(
      'todo',
    )
  })

  it('ticks the moderation from the agreement, the printing and the wall from their dates', () => {
    const view = preparationView(
      facts({ moderationAckAt: EARLIER, printOpenedAt: EARLIER, wallSeenAt: NOW }),
    )
    expect(stateOf(view, 'moderation')).toMatchObject({ state: 'done', doneAt: EARLIER })
    expect(stateOf(view, 'print')).toMatchObject({ state: 'done', doneAt: EARLIER })
    expect(stateOf(view, 'wall')).toMatchObject({ state: 'done', doneAt: NOW })
  })

  it('ticks the rehearsal from the date the wall served its photograph, which outlives the erasure', () => {
    const todo = stateOf(preparationView(facts()), 'test')
    expect(todo).toMatchObject({ state: 'todo', optional: false })
    const done = stateOf(preparationView(facts({ testWallServedAt: NOW })), 'test')
    expect(done).toMatchObject({ state: 'done', doneAt: NOW })
  })

  it('offers the moderator line as optional, and ticks it from another member', () => {
    const todo = stateOf(preparationView(facts()), 'moderator')
    expect(todo).toMatchObject({ state: 'todo', optional: true })
    const done = stateOf(preparationView(facts({ hasOtherModerator: true })), 'moderator')
    expect(done?.state).toBe('done')
  })

  it('hides the moderator line under automatic moderation', () => {
    expect(stateOf(preparationView(facts({ moderation: 'auto' })), 'moderator')?.state).toBe(
      'hidden',
    )
  })

  it('counts only the required lines, so the optional one never blocks the end', () => {
    const view = preparationView(
      facts({
        appearanceAckAt: EARLIER,
        moderationAckAt: EARLIER,
        printOpenedAt: EARLIER,
        wallSeenAt: EARLIER,
        testWallServedAt: EARLIER,
      }),
    )
    expect(view.doneCount).toBe(5)
    expect(view.requiredCount).toBe(5)
    expect(view.allDone).toBe(true)
  })

  it('stays unfolded while there is something to do and the start is ahead', () => {
    expect(preparationView(facts()).collapsed).toBe(false)
    expect(preparationView(facts({ startsAt: null })).collapsed).toBe(false)
  })

  it('folds once everything required is done', () => {
    const view = preparationView(
      facts({
        appearanceAckAt: EARLIER,
        moderationAckAt: EARLIER,
        printOpenedAt: EARLIER,
        wallSeenAt: EARLIER,
        testWallServedAt: EARLIER,
      }),
    )
    expect(view.collapsed).toBe(true)
  })

  it('folds when the start time has passed, even with lines left', () => {
    expect(preparationView(facts({ startsAt: EARLIER })).collapsed).toBe(true)
    expect(preparationView(facts({ startsAt: NOW })).collapsed).toBe(true)
  })

  it.each(['live', 'closed', 'archived'] as const)('is folded once the event is %s', (status) => {
    expect(preparationView(facts({ status })).collapsed).toBe(true)
  })

  it('says whether the host hid it', () => {
    expect(preparationView(facts()).dismissed).toBe(false)
    expect(preparationView(facts({ dismissedAt: EARLIER })).dismissed).toBe(true)
  })
})

describe('appearanceDiffersFromDefault', () => {
  it('is false for the default theme with no logo', () => {
    expect(appearanceDiffersFromDefault(DEFAULT_EVENT_THEME, false)).toBe(false)
  })

  it.each([
    ['hue', { accentHue: 20 }],
    ['fonts', { fonts: 'serif' }],
    ['frame', { frame: 'square' }],
    ['ambiance', { ambiance: 'riviera' }],
  ] as const)('is true when the %s differs', (_name, change) => {
    expect(appearanceDiffersFromDefault({ ...DEFAULT_EVENT_THEME, ...change }, false)).toBe(true)
  })

  it('is true with a logo, and with a custom ambiance', () => {
    expect(appearanceDiffersFromDefault(DEFAULT_EVENT_THEME, true)).toBe(true)
    expect(
      appearanceDiffersFromDefault(
        {
          ...DEFAULT_EVENT_THEME,
          custom: { ground: 'dark' } as unknown as NonNullable<
            (typeof DEFAULT_EVENT_THEME)['custom']
          >,
        },
        false,
      ),
    ).toBe(true)
  })
})

describe('isAcknowledgeableKey', () => {
  it('accepts the three a host may state and refuses the wall and the rest', () => {
    expect(['appearance', 'moderation', 'print'].every(isAcknowledgeableKey)).toBe(true)
    expect(isAcknowledgeableKey('wall')).toBe(false)
    expect(isAcknowledgeableKey('moderator')).toBe(false)
    expect(isAcknowledgeableKey(3)).toBe(false)
  })
})
