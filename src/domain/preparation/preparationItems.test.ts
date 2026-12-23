import { describe, expect, it } from 'vitest'
import { eventTemplateSettings, type EventTemplateKey } from '../events/eventTemplate'
import { DEFAULT_EVENT_THEME } from '../events/eventTheme'
import {
  appearanceDiffersFromDefault,
  DAY_OF_ADVISED_DAYS_BEFORE,
  INVITE_ADVISED_DAYS_BEFORE,
  isAcknowledgeableKey,
  isRetractableKey,
  preparationView,
  type PreparationFacts,
  type PreparationKey,
} from './preparationItems'

const NOW = new Date('2026-12-02T18:00:00.000Z')
const EARLIER = new Date('2026-12-02T17:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000
const LATER = new Date('2026-12-03T18:00:00.000Z')

const CREATED = new Date('2026-12-01T09:00:00.000Z')

const facts = (overrides: Partial<PreparationFacts> = {}): PreparationFacts => ({
  status: 'draft',
  startsAt: LATER,
  scheduledOpenAt: null,
  invitationStartsAt: null,
  createdAt: CREATED,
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
  invitationEnabled: false,
  invitationsDeclinedAt: null,
  hasGuestList: false,
  ...overrides,
})

const stateOf = (view: ReturnType<typeof preparationView>, key: PreparationKey) =>
  view.items.find((item) => item.key === key)

const ALL_REQUIRED: Partial<PreparationFacts> = {
  appearanceAckAt: EARLIER,
  moderationAckAt: EARLIER,
  printOpenedAt: EARLIER,
  testWallServedAt: EARLIER,
  invitationEnabled: true,
}

const groupOf = (view: ReturnType<typeof preparationView>, key: string) =>
  view.groups.find((group) => group.key === key)

describe('preparationView', () => {
  it('lists the lines in the order the host does things, each in its group', () => {
    const items = preparationView(facts()).items
    expect(items.map((item) => [item.key, item.group])).toEqual([
      ['schedule', 'essentials'],
      ['appearance', 'essentials'],
      ['moderation', 'essentials'],
      ['invitations', 'invite'],
      ['rsvps', 'invite'],
      ['print', 'dayOf'],
      ['rehearsal', 'dayOf'],
      ['moderator', 'dayOf'],
    ])
  })

  it('has only the schedule ticked for an event that has a start and nothing else', () => {
    const view = preparationView(facts())
    expect(view.doneCount).toBe(1)
    expect(view.requiredCount).toBe(6)
    expect(view.allDone).toBe(false)
  })

  it('ticks the schedule from the start date alone, with no date of its own', () => {
    expect(stateOf(preparationView(facts({ startsAt: null })), 'schedule')).toMatchObject({
      state: 'todo',
      doneAt: null,
    })
    expect(stateOf(preparationView(facts()), 'schedule')).toMatchObject({
      state: 'done',
      doneAt: null,
    })
  })

  // Revue UX 07/12, G3: the create form never sends `startsAt`, so the line never ticked.
  it('ticks the schedule from the automatic opening or from the invitation start, when no start was printed', () => {
    const none = { startsAt: null, scheduledOpenAt: null, invitationStartsAt: null }
    expect(stateOf(preparationView(facts(none)), 'schedule')?.state).toBe('todo')
    expect(
      stateOf(preparationView(facts({ ...none, scheduledOpenAt: LATER })), 'schedule'),
    ).toMatchObject({ state: 'done', doneAt: null })
    expect(
      stateOf(preparationView(facts({ ...none, invitationStartsAt: LATER })), 'schedule')?.state,
    ).toBe('done')
  })

  it('keeps the schedule ticked once the evening is no longer a draft, whatever the dates became', () => {
    const none = { startsAt: null, scheduledOpenAt: null, invitationStartsAt: null }
    expect(stateOf(preparationView(facts({ ...none, status: 'live' })), 'schedule')?.state).toBe(
      'done',
    )
  })

  it('dates the groups and the start of the evening from the first date given, the printed start first', () => {
    const none = { startsAt: null, scheduledOpenAt: null, invitationStartsAt: null }
    const fromOpening = preparationView(facts({ ...none, scheduledOpenAt: LATER }))
    expect(groupOf(fromOpening, 'invite')?.advisedFrom).toEqual(
      new Date(LATER.getTime() - INVITE_ADVISED_DAYS_BEFORE * DAY),
    )
    const printedWins = preparationView(
      facts({ startsAt: LATER, invitationStartsAt: EARLIER, scheduledOpenAt: EARLIER }),
    )
    expect(groupOf(printedWins, 'invite')?.advisedFrom).toEqual(
      new Date(LATER.getTime() - INVITE_ADVISED_DAYS_BEFORE * DAY),
    )
    const invitationBeforeOpening = preparationView(
      facts({ ...none, invitationStartsAt: LATER, scheduledOpenAt: EARLIER }),
    )
    expect(groupOf(invitationBeforeOpening, 'invite')?.advisedFrom).toEqual(
      new Date(LATER.getTime() - INVITE_ADVISED_DAYS_BEFORE * DAY),
    )
    // A start already passed folds the list, whichever date it came from.
    expect(preparationView(facts({ ...none, invitationStartsAt: EARLIER })).collapsed).toBe(true)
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

  it('ticks the moderation and the printing from their dates', () => {
    const view = preparationView(facts({ moderationAckAt: EARLIER, printOpenedAt: EARLIER }))
    expect(stateOf(view, 'moderation')).toMatchObject({ state: 'done', doneAt: EARLIER })
    expect(stateOf(view, 'print')).toMatchObject({ state: 'done', doneAt: EARLIER })
  })

  it('ticks the invitations from the invitation being on, with no date', () => {
    expect(stateOf(preparationView(facts()), 'invitations')).toMatchObject({
      state: 'todo',
      optional: false,
    })
    expect(
      stateOf(preparationView(facts({ invitationEnabled: true })), 'invitations'),
    ).toMatchObject({ state: 'done', doneAt: null })
  })

  it('ticks the invitations from the agreement "no invitation", with its date', () => {
    const item = stateOf(preparationView(facts({ invitationsDeclinedAt: EARLIER })), 'invitations')
    expect(item).toMatchObject({ state: 'done', doneAt: EARLIER, declinedAt: EARLIER })
  })

  it('reports the agreement on the line even when the invitation is on', () => {
    const item = stateOf(
      preparationView(facts({ invitationEnabled: true, invitationsDeclinedAt: EARLIER })),
      'invitations',
    )
    expect(item).toMatchObject({ state: 'done', doneAt: null, declinedAt: EARLIER })
  })

  it('reports no agreement when none was given', () => {
    expect(stateOf(preparationView(facts()), 'invitations')?.declinedAt).toBeNull()
  })

  it('hides the replies until the invitation is on', () => {
    expect(stateOf(preparationView(facts()), 'rsvps')).toMatchObject({
      state: 'hidden',
      optional: true,
    })
  })

  it('hides the replies while the invitation is off, even if "no invitation" was agreed or a guest list exists', () => {
    const view = preparationView(facts({ invitationsDeclinedAt: EARLIER, hasGuestList: true }))
    expect(stateOf(view, 'rsvps')?.state).toBe('hidden')
  })

  it('shows the replies when the invitation is on: a switched-on invitation wins over "no invitation"', () => {
    const view = preparationView(facts({ invitationEnabled: true, invitationsDeclinedAt: EARLIER }))
    expect(stateOf(view, 'rsvps')).toMatchObject({ state: 'todo', optional: true })
  })

  it('offers the replies as optional once the invitation is on, and ticks them from a guest list', () => {
    const todo = stateOf(preparationView(facts({ invitationEnabled: true })), 'rsvps')
    expect(todo).toMatchObject({ state: 'todo', optional: true })
    const done = stateOf(
      preparationView(facts({ invitationEnabled: true, hasGuestList: true })),
      'rsvps',
    )
    expect(done).toMatchObject({ state: 'done', doneAt: null })
  })

  it('ticks the rehearsal from the date the wall served its photograph, which outlives the erasure', () => {
    const todo = stateOf(preparationView(facts()), 'rehearsal')
    expect(todo).toMatchObject({ state: 'todo', optional: false })
    const done = stateOf(preparationView(facts({ testWallServedAt: NOW })), 'rehearsal')
    expect(done).toMatchObject({ state: 'done', doneAt: NOW })
  })

  it('carries the wall seen as a sub-fact of the rehearsal, ticking nothing alone', () => {
    const view = preparationView(facts({ wallSeenAt: EARLIER }))
    expect(stateOf(view, 'rehearsal')).toMatchObject({ state: 'todo', wallSeenAt: EARLIER })
    expect(stateOf(preparationView(facts()), 'rehearsal')?.wallSeenAt).toBeNull()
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

  it('counts only the required lines, so the optional ones never block the end', () => {
    const view = preparationView(facts(ALL_REQUIRED))
    expect(view.doneCount).toBe(6)
    expect(view.requiredCount).toBe(6)
    expect(view.allDone).toBe(true)
  })

  it('stays unfolded while there is something to do and the start is ahead', () => {
    expect(preparationView(facts()).collapsed).toBe(false)
    expect(preparationView(facts({ startsAt: null })).collapsed).toBe(false)
  })

  it('folds once everything required is done', () => {
    expect(preparationView(facts(ALL_REQUIRED)).collapsed).toBe(true)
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

  describe('nextKey', () => {
    it('is the first required line to do, in the order of the list', () => {
      expect(preparationView(facts({ startsAt: null })).nextKey).toBe('schedule')
      expect(preparationView(facts()).nextKey).toBe('appearance')
      expect(preparationView(facts({ appearanceAckAt: EARLIER })).nextKey).toBe('moderation')
    })

    it('prefers a required line to do over an optional one that comes before it', () => {
      // The replies (optional) come before the printing (required): the printing is next.
      const view = preparationView(
        facts({ appearanceAckAt: EARLIER, moderationAckAt: EARLIER, invitationEnabled: true }),
      )
      expect(view.nextKey).toBe('print')
    })

    it('falls back on the first optional line to do once the required ones are done', () => {
      expect(preparationView(facts(ALL_REQUIRED)).nextKey).toBe('rsvps')
      expect(preparationView(facts({ ...ALL_REQUIRED, hasGuestList: true })).nextKey).toBe(
        'moderator',
      )
    })

    it('is null when nothing is left to do, hidden lines not counting', () => {
      const view = preparationView(
        facts({ ...ALL_REQUIRED, hasGuestList: true, hasOtherModerator: true }),
      )
      expect(view.nextKey).toBeNull()
      const declined = preparationView(
        facts({
          ...ALL_REQUIRED,
          invitationEnabled: false,
          invitationsDeclinedAt: EARLIER,
          moderation: 'auto',
        }),
      )
      expect(declined.nextKey).toBeNull()
    })
  })

  describe('groups', () => {
    it('lists the three groups in order', () => {
      expect(preparationView(facts()).groups.map((group) => group.key)).toEqual([
        'essentials',
        'invite',
        'dayOf',
      ])
    })

    it('dates the groups from the start, with named constants', () => {
      expect(INVITE_ADVISED_DAYS_BEFORE).toBe(42)
      expect(DAY_OF_ADVISED_DAYS_BEFORE).toBe(7)
      const view = preparationView(facts())
      expect(groupOf(view, 'essentials')?.advisedFrom).toBeNull()
      expect(groupOf(view, 'invite')?.advisedFrom).toEqual(new Date(LATER.getTime() - 42 * DAY))
      expect(groupOf(view, 'dayOf')?.advisedFrom).toEqual(new Date(LATER.getTime() - 7 * DAY))
    })

    it('has no date for a group without a start', () => {
      const view = preparationView(facts({ startsAt: null }))
      expect(view.groups.map((group) => group.advisedFrom)).toEqual([null, null, null])
      expect(view.groups.map((group) => group.advisedNow)).toEqual([true, false, false])
    })

    it('advises the essentials at once while one is to do, and no more once done', () => {
      expect(groupOf(preparationView(facts()), 'essentials')?.advisedNow).toBe(true)
      const done = preparationView(facts({ appearanceAckAt: EARLIER, moderationAckAt: EARLIER }))
      expect(groupOf(done, 'essentials')?.advisedNow).toBe(false)
    })

    it('advises the invitations from 42 days before, to the millisecond', () => {
      const edge = LATER.getTime() - 42 * DAY
      const at = (now: number) =>
        groupOf(preparationView(facts({ now: new Date(now) })), 'invite')?.advisedNow
      expect(at(edge - 1)).toBe(false)
      expect(at(edge)).toBe(true)
    })

    it('advises the day-of group from 7 days before, to the millisecond', () => {
      const edge = LATER.getTime() - 7 * DAY
      const at = (now: number) =>
        groupOf(preparationView(facts({ now: new Date(now) })), 'dayOf')?.advisedNow
      expect(at(edge - 1)).toBe(false)
      expect(at(edge)).toBe(true)
    })

    it('does not advise a group whose required lines are all done, optional ones aside', () => {
      const view = preparationView(facts({ ...ALL_REQUIRED, now: new Date(LATER.getTime() - DAY) }))
      expect(groupOf(view, 'invite')?.advisedNow).toBe(false)
      expect(groupOf(view, 'dayOf')?.advisedNow).toBe(false)
    })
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
  it('accepts the four a host may state and refuses the wall and the rest', () => {
    expect(['appearance', 'moderation', 'print', 'invitations'].every(isAcknowledgeableKey)).toBe(
      true,
    )
    expect(isAcknowledgeableKey('wall')).toBe(false)
    expect(isAcknowledgeableKey('rehearsal')).toBe(false)
    expect(isAcknowledgeableKey('moderator')).toBe(false)
    expect(isAcknowledgeableKey(3)).toBe(false)
  })
})

describe('isRetractableKey', () => {
  it('accepts the no-invitation agreement alone', () => {
    expect(isRetractableKey('invitations')).toBe(true)
    expect(isRetractableKey('print')).toBe(false)
    expect(isRetractableKey('appearance')).toBe(false)
    expect(isRetractableKey(undefined)).toBe(false)
  })
})

/** The facts of an event just created from a model: its look, its mode, and the agreement the creation writes. */
const fromModel = (key: EventTemplateKey, overrides: Partial<PreparationFacts> = {}) => {
  const settings = eventTemplateSettings(key)
  return facts({
    theme: settings.theme,
    moderation: settings.moderation,
    moderationAckAt: CREATED,
    ...overrides,
  })
}

const marked = (overrides: PreparationFacts): readonly PreparationKey[] =>
  preparationView(overrides)
    .items.filter((item) => item.byTemplate === true)
    .map((item) => item.key)

describe('the lines a model settled at the creation', () => {
  it.each(['wedding', 'birthday', 'conference', 'party', 'disposable'] as const)(
    'says so for the look and the moderation of a new %s',
    (key) => {
      expect(marked(fromModel(key))).toEqual(['appearance', 'moderation'])
    },
  )

  it('leaves the count and the ticks as they were', () => {
    const view = preparationView(fromModel('wedding', { startsAt: null }))
    expect([view.doneCount, view.requiredCount]).toEqual([2, 6])
    expect(stateOf(view, 'moderation')).toMatchObject({ state: 'done', doneAt: CREATED })
  })

  it('says nothing for an agreement the host gave later, even on the look of a model', () => {
    expect(marked(fromModel('wedding', { moderationAckAt: EARLIER }))).toEqual([])
  })

  it('says nothing for an event nobody created from a model', () => {
    expect(marked(facts())).toEqual([])
    expect(marked(facts({ moderationAckAt: CREATED }))).toEqual([])
  })

  it('drops the moderation mark once the mode is no longer the model’s', () => {
    expect(marked(fromModel('wedding', { moderation: 'auto' }))).toEqual(['appearance'])
  })

  it('drops the look mark once the host chose another ambiance, a logo or kept the look', () => {
    const theme = { ...eventTemplateSettings('wedding').theme, ambiance: 'bivouac' as const }
    expect(marked(fromModel('wedding', { theme }))).toEqual(['moderation'])
    expect(marked(fromModel('wedding', { hasLogo: true }))).toEqual(['moderation'])
    expect(marked(fromModel('wedding', { appearanceAckAt: EARLIER }))).toEqual(['moderation'])
  })

  it('takes a custom ambiance for nobody’s look, even over a model’s colour, face and frame', () => {
    const theme = {
      ...eventTemplateSettings('wedding').theme,
      ambiance: 'custom' as const,
      custom: { ground: 'dark', groundHue: 40, faces: 'cabaret' } as const,
    }
    expect(marked(fromModel('wedding', { theme }))).toEqual([])
  })

  it('marks nothing once the look is no model’s: which one set the mode is then unknown', () => {
    const theme = { ...eventTemplateSettings('wedding').theme, frame: 'square' as const }
    expect(marked(fromModel('wedding', { theme }))).toEqual([])
  })
})
