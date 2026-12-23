import { describe, expect, it } from 'vitest'
import {
  deadlineNote,
  draftDiffers,
  draftOfEvent,
  editDraft,
  guestsWouldBeTold,
  inputOfDraft,
  type DateDraft,
} from './eveningDateDraft'

const EVENT = {
  startsAt: '2027-12-11T18:00:00.000Z',
  startTimeKnown: true,
  timeZone: 'Europe/Paris',
  endsAt: '2027-12-12T01:00:00.000Z',
}
const SAVED = draftOfEvent(EVENT, 'Europe/Paris')
const NOW = Date.parse('2027-11-01T12:00:00.000Z')

const edit = (patch: Partial<DateDraft>, from: DateDraft = SAVED): DateDraft =>
  editDraft(from, patch)

describe('draftOfEvent', () => {
  it('reads the date on the clock of the venue, not of the reader', () => {
    expect(draftOfEvent(EVENT, 'Asia/Tokyo')).toMatchObject({
      day: '2027-12-11',
      time: '19:00',
      end: '2027-12-12T02:00',
      timeZone: 'Europe/Paris',
    })
  })

  it('shows no hour for a day-only date', () => {
    const draft = draftOfEvent({ ...EVENT, startTimeKnown: false, endsAt: null }, 'Europe/Paris')

    expect([draft.day, draft.time]).toEqual(['2027-12-11', ''])
  })

  it('takes the browser’s zone for an evening with no date', () => {
    const draft = draftOfEvent(
      { startsAt: null, startTimeKnown: false, timeZone: null, endsAt: null },
      'America/Montreal',
    )

    expect(draft).toMatchObject({ day: '', timeZone: 'America/Montreal' })
  })
})

describe('editDraft: the end follows the start', () => {
  it('moves the end by as much as the start moves, a day and two hours', () => {
    expect(edit({ day: '2027-12-18' }).end).toBe('2027-12-19T02:00')
    expect(edit({ time: '21:00' }).end).toBe('2027-12-12T04:00')
  })

  it('keeps the gap while a year is being typed', () => {
    let draft = SAVED
    for (const day of ['0002-12-11', '0020-12-11', '0202-12-11', '2028-12-11']) {
      draft = edit({ day }, draft)
    }

    expect(draft.end).toBe('2028-12-12T02:00')
  })

  it('leaves an end the host typed alone', () => {
    expect(edit({ end: '2027-12-12T05:00' }).end).toBe('2027-12-12T05:00')
  })
})

describe('draftDiffers', () => {
  it('says nothing of the zone while there is no day', () => {
    const empty = draftOfEvent(
      { startsAt: null, startTimeKnown: false, timeZone: null, endsAt: null },
      'Europe/Paris',
    )

    expect(draftDiffers({ ...empty, timeZone: 'UTC' }, empty)).toBe(false)
    expect(draftDiffers(SAVED, SAVED)).toBe(false)
    expect(draftDiffers(edit({ end: '' }), SAVED)).toBe(true)
  })
})

describe('inputOfDraft', () => {
  it('sends the whole date, read in the venue’s zone', () => {
    expect(inputOfDraft(SAVED)).toEqual({ ok: true, input: EVENT })
  })

  it('sends noon with no known hour and no end', () => {
    expect(inputOfDraft(edit({ time: '' }))).toEqual({
      ok: true,
      input: {
        startsAt: '2027-12-11T11:00:00.000Z',
        startTimeKnown: false,
        timeZone: 'Europe/Paris',
        endsAt: null,
      },
    })
  })

  it('sends nothing at all for an emptied day', () => {
    expect(inputOfDraft(edit({ day: '' }))).toEqual({
      ok: true,
      input: { startsAt: null, startTimeKnown: false, timeZone: null, endsAt: null },
    })
  })

  it('names the field whose hour the clocks skip', () => {
    expect(inputOfDraft(edit({ day: '2027-03-28', time: '02:30', end: '' }))).toEqual({
      ok: false,
      field: 'time',
      reason: 'nonexistent',
    })
  })
})

describe('guestsWouldBeTold', () => {
  it('is another day, or an hour added or moved', () => {
    const dayOnly = draftOfEvent({ ...EVENT, startTimeKnown: false, endsAt: null }, 'UTC')

    expect(guestsWouldBeTold(edit({ day: '2027-12-18' }), SAVED)).toBe(true)
    expect(guestsWouldBeTold(edit({ time: '20:00' }), SAVED)).toBe(true)
    expect(guestsWouldBeTold(edit({ timeZone: 'UTC' }), SAVED)).toBe(true)
    expect(guestsWouldBeTold(edit({ time: '12:00' }, dayOnly), dayOnly)).toBe(true)
  })

  it('is not the hour taken away, nor the end alone', () => {
    expect(guestsWouldBeTold(edit({ time: '' }), SAVED)).toBe(false)
    expect(guestsWouldBeTold(edit({ end: '2027-12-12T03:00' }), SAVED)).toBe(false)
  })
})

describe('deadlineNote', () => {
  const replies = (deadline: string | null, enabled = true) => ({ enabled, deadline })
  const moved = edit({ day: '2027-12-18' })

  it('says nothing without a deadline, with replies off, or while the day stays', () => {
    expect(deadlineNote(replies(null), moved, SAVED, NOW)).toBeNull()
    expect(deadlineNote(replies('2027-12-01', false), moved, SAVED, NOW)).toBeNull()
    expect(deadlineNote(replies('2027-12-01'), edit({ time: '20:00' }), SAVED, NOW)).toBeNull()
  })

  it('says the replies are closed once the deadline has passed', () => {
    expect(deadlineNote(replies('2027-10-31'), moved, SAVED, NOW)).toBe('closed')
  })

  it('says a deadline on or after the new day now closes at the start', () => {
    expect(deadlineNote(replies('2027-12-18'), moved, SAVED, NOW)).toBe('after')
  })

  it('otherwise says it stays where it is', () => {
    expect(deadlineNote(replies('2027-12-01'), moved, SAVED, NOW)).toBe('stays')
  })
})
