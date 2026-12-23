import { describe, expect, it } from 'vitest'
import type { PreparationDto, PreparationItemDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import { aPreparation } from '../../../testing/renderWithProviders'
import {
  adviceDateOf,
  canUndoDecline,
  cardMode,
  cellsOf,
  daysUntil,
  isAgreement,
  LINE_GLYPH,
  LINE_PATH,
  lateLines,
  nextItem,
  otherLines,
  pageBar,
  pageLines,
  preparationHeading,
  sectionPrepared,
  shownItems,
} from './preparationView'

const item = (
  key: PreparationItemDto['key'],
  state: PreparationItemDto['state'],
  more: Partial<PreparationItemDto> = {},
): PreparationItemDto => ({
  key,
  group: 'essentials',
  state,
  doneAt: null,
  optional: false,
  ...more,
})

const prep = (overrides: Partial<PreparationDto>): PreparationDto => aPreparation(overrides)

describe('cellsOf', () => {
  it('has a cell per required line shown, in order, and none for an optional or a hidden one', () => {
    const cells = cellsOf(aPreparation())
    expect(cells.map((cell) => cell.key)).toEqual([
      'schedule',
      'appearance',
      'moderation',
      'invitations',
      'print',
      'rehearsal',
    ])
  })

  it('marks the rehearsal half done when only the wall was seen, and a done line done', () => {
    const cells = cellsOf(
      prep({
        items: [
          item('schedule', 'done'),
          item('rehearsal', 'todo', { wallSeenAt: '2026-12-02T10:00:00.000Z' }),
          item('print', 'todo', { wallSeenAt: '2026-12-02T10:00:00.000Z' }),
        ],
      }),
    )
    expect(cells.map((cell) => cell.state)).toEqual(['done', 'partial', 'todo'])
  })

  it('keeps a finished rehearsal done, not half', () => {
    const cells = cellsOf(
      prep({ items: [item('rehearsal', 'done', { wallSeenAt: '2026-12-02T10:00:00.000Z' })] }),
    )
    expect(cells.map((cell) => cell.state)).toEqual(['done'])
  })

  it('does not call a rehearsal half done before the wall was seen', () => {
    const cells = cellsOf(prep({ items: [item('rehearsal', 'todo', { wallSeenAt: null })] }))
    expect(cells.map((cell) => cell.state)).toEqual(['todo'])
  })
})

describe('cardMode', () => {
  it('is ready when everything required is done, even before the start time', () => {
    expect(cardMode(prep({ allDone: true, collapsed: false }))).toBe('ready')
  })
  it('is late when the server folded it with lines left', () => {
    expect(cardMode(prep({ allDone: false, collapsed: true }))).toBe('late')
  })
  it('is going otherwise', () => {
    expect(cardMode(prep({ allDone: false, collapsed: false }))).toBe('going')
  })
})

describe('nextItem', () => {
  it('is the line the server names', () => {
    expect(nextItem(prep({ nextKey: 'print' }))?.key).toBe('print')
  })
  it('is nothing when the server names none, or names a line already done', () => {
    expect(nextItem(prep({ nextKey: null }))).toBeNull()
    expect(nextItem(prep({ nextKey: 'schedule', items: [item('schedule', 'done')] }))).toBeNull()
  })
})

describe('otherLines', () => {
  it('names at most three lines to do, after the next one, in the list order', () => {
    const keys = otherLines(aPreparation()).map((line) => line.key)
    expect(keys).toEqual(['appearance', 'moderation', 'invitations'])
  })

  it('skips what is done and what is hidden, and keeps an optional line', () => {
    const lines = otherLines(
      prep({
        nextKey: 'schedule',
        items: [
          item('schedule', 'todo'),
          item('appearance', 'done'),
          item('rsvps', 'hidden', { optional: true }),
          item('moderator', 'todo', { optional: true }),
        ],
      }),
    )
    expect(lines.map((line) => line.key)).toEqual(['moderator'])
  })
})

describe('lateLines', () => {
  it('is the required lines still to do, not the optional ones', () => {
    const lines = lateLines(
      prep({
        items: [
          item('print', 'todo'),
          item('moderator', 'todo', { optional: true }),
          item('schedule', 'done'),
        ],
      }),
    )
    expect(lines.map((line) => line.key)).toEqual(['print'])
  })
})

describe('shownItems', () => {
  it('drops the hidden lines', () => {
    expect(shownItems(aPreparation()).some((line) => line.state === 'hidden')).toBe(false)
  })
})

describe('adviceDateOf', () => {
  const data = prep({
    groups: [
      { key: 'essentials', advisedFrom: null, advisedNow: true },
      { key: 'invite', advisedFrom: '2027-05-03T00:00:00.000Z', advisedNow: false },
      { key: 'dayOf', advisedFrom: '2027-06-07T00:00:00.000Z', advisedNow: true },
    ],
  })

  it('gives the date a group is advised from while it is not yet', () => {
    expect(adviceDateOf(data, item('invitations', 'todo', { group: 'invite' }))).toBe(
      '2027-05-03T00:00:00.000Z',
    )
  })
  it('gives nothing once the group is advised', () => {
    expect(adviceDateOf(data, item('print', 'todo', { group: 'dayOf' }))).toBeNull()
  })
})

describe('isAgreement', () => {
  it('is true for the three lines the host may agree to, and false for the kit and the facts', () => {
    expect(isAgreement('appearance')).toBe(true)
    expect(isAgreement('moderation')).toBe(true)
    expect(isAgreement('invitations')).toBe(true)
    expect(isAgreement('print')).toBe(false)
    expect(isAgreement('schedule')).toBe(false)
  })
})

describe('daysUntil', () => {
  const now = new Date(2027, 4, 21, 23, 30).getTime()
  it('counts calendar days, not 24 hour periods', () => {
    expect(daysUntil(new Date(2027, 4, 22, 0, 10).toISOString(), now)).toBe(1)
    expect(daysUntil(new Date(2027, 4, 21, 8, 0).toISOString(), now)).toBe(0)
    expect(daysUntil(new Date(2027, 5, 14, 18, 0).toISOString(), now)).toBe(24)
  })
  it('is negative once the day has passed, and null when unreadable', () => {
    expect(daysUntil(new Date(2027, 4, 20, 12, 0).toISOString(), now)).toBe(-1)
    expect(daysUntil('nope', now)).toBeNull()
  })
})

describe('preparationHeading', () => {
  it('asks to prepare while there is a next step', () => {
    expect(preparationHeading(aPreparation(), fr).title).toBe(fr.preparation.title)
  })
  it('answers that all is ready once everything is done', () => {
    expect(preparationHeading(aPreparation({ allDone: true }), fr).title).toBe(
      fr.preparation.allReady,
    )
  })
  it('counts what is left once the start time has passed, under its own small title', () => {
    const heading = preparationHeading(
      aPreparation({ collapsed: true, doneCount: 4, requiredCount: 6 }),
      fr,
    )
    expect(heading.title).toBe(fr.preparation.remaining(2))
    expect(heading.eyebrow).toBe(fr.preparation.eyebrowLate)
  })
})

describe('pageLines and sectionPrepared', () => {
  it('gives the settings two lines, and hides none that the server shows', () => {
    const data = prep({})
    expect(pageLines(data, 'settings').map((line) => line.key)).toEqual(['schedule', 'moderation'])
    expect(pageLines(data, 'rsvps')).toEqual([])
    expect(pageLines(data, 'wall')).toEqual([])
  })

  it('ticks an entry only when every line it stands for is done', () => {
    const half = prep({
      items: [item('schedule', 'done'), item('moderation', 'todo')],
    })
    expect(sectionPrepared(half, 'settings')).toBe(false)
    const both = prep({ items: [item('schedule', 'done'), item('moderation', 'done')] })
    expect(sectionPrepared(both, 'settings')).toBe(true)
  })

  it('ticks nothing for a page that has no line, nor for a line the server hides', () => {
    const data = prep({ items: [item('rsvps', 'hidden')] })
    expect(sectionPrepared(data, 'rsvps')).toBe(false)
    expect(sectionPrepared(data, 'wall')).toBe(false)
  })
})

describe('canUndoDecline', () => {
  const declined = (replies: PreparationItemDto['state']) =>
    prep({
      items: [
        item('invitations', 'done', { declinedAt: '2026-12-01T10:00:00.000Z' }),
        item('rsvps', replies),
      ],
    })

  it('is true while "no invitation" stands and the replies line is hidden', () => {
    expect(canUndoDecline(declined('hidden'))).toBe(true)
  })

  it('is false once the invitation is on, even if the word was given before', () => {
    expect(canUndoDecline(declined('todo'))).toBe(false)
  })

  it('is false when no word was given', () => {
    expect(
      canUndoDecline(prep({ items: [item('invitations', 'done'), item('rsvps', 'hidden')] })),
    ).toBe(false)
  })
})

describe('pageBar', () => {
  it('is nothing for a page that is no line of the list', () => {
    expect(pageBar(prep({}), 'wall')).toBeNull()
  })

  it('names the first line still to do, and offers the word only on a line to do', () => {
    const bar = pageBar(
      prep({ items: [item('schedule', 'done'), item('moderation', 'todo')] }),
      'settings',
    )
    expect(bar?.current.key).toBe('moderation')
    expect(bar?.done).toBe(false)
    expect(bar?.agreements).toEqual(['moderation'])
  })

  it('offers no word once the page is done, and says so', () => {
    const bar = pageBar(prep({ items: [item('appearance', 'done')] }), 'appearance')
    expect(bar?.done).toBe(true)
    expect(bar?.agreements).toEqual([])
  })

  it('points at the next line to do after this page, wrapping round, never at itself', () => {
    const data = prep({
      items: [
        item('schedule', 'todo'),
        item('appearance', 'todo'),
        item('moderation', 'todo'),
        item('print', 'todo'),
      ],
    })
    expect(pageBar(data, 'appearance')?.next?.key).toBe('moderation')
    expect(pageBar(data, 'print')?.next?.key).toBe('schedule')
    expect(pageBar(prep({ items: [item('appearance', 'todo')] }), 'appearance')?.next).toBeNull()
  })
})

describe('the maps of the eight lines', () => {
  it('gives every line a page and a glyph', () => {
    const keys = [
      'schedule',
      'appearance',
      'moderation',
      'invitations',
      'rsvps',
      'print',
      'rehearsal',
      'moderator',
    ]
    expect(Object.keys(LINE_PATH).sort()).toEqual([...keys].sort())
    expect(Object.keys(LINE_GLYPH).sort()).toEqual([...keys].sort())
  })
})

describe('daysUntil in the evening’s zone (spec 54)', () => {
  it('counts the calendar days of the venue, whatever the reader’s clock', () => {
    // 11:30 UTC on 10 December is already the 11th in Kiritimati (+14), the evening's own day.
    const now = Date.parse('2027-12-10T11:30:00.000Z')

    expect(daysUntil('2027-12-11T06:00:00.000Z', now, 'Pacific/Kiritimati')).toBe(0)
    expect(daysUntil('2027-12-11T06:00:00.000Z', now, 'UTC')).toBe(1)
  })
})
