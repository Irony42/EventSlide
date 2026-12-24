import { describe, expect, it } from 'vitest'
import type { PreparationItemDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import { aPreparation } from '../../../testing/renderWithProviders'
import { lineSentence, type LineFacts } from './preparationSentences'

const facts: LineFacts = {
  startsAt: null,
  startTimeKnown: true,
  timeZone: 'Europe/Paris',
  moderation: 'manual',
  ambiance: 'riviera',
}

const line = (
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

const say = (item: PreparationItemDto, over: Partial<LineFacts> = {}, items = [item]) =>
  lineSentence(item, aPreparation({ items }), { ...facts, ...over }, fr, 'fr')

describe('lineSentence', () => {
  it('says why a line to do matters', () => {
    expect(say(line('print', 'todo'))).toBe(fr.preparation.why.print)
  })

  it('says the ambiance that was chosen, by its name', () => {
    expect(say(line('appearance', 'done'))).toContain(fr.admin.themeAmbianceNames['riviera'])
  })

  it('says who sees the photos first, as set', () => {
    expect(say(line('moderation', 'done'))).toBe(fr.preparation.chosen.moderationManual)
    expect(say(line('moderation', 'done'), { moderation: 'auto' })).toBe(
      fr.preparation.chosen.moderationAuto,
    )
  })

  it('says the invitation was declined only while it is off', () => {
    const declined = line('invitations', 'done', { declinedAt: '2026-12-01T10:00:00.000Z' })
    expect(say(declined, {}, [declined, line('rsvps', 'hidden')])).toBe(
      fr.preparation.chosen.invitationDeclined,
    )
    expect(say(declined, {}, [declined, line('rsvps', 'todo')])).toBe(
      fr.preparation.chosen.invitationOn,
    )
  })

  it('says when a done line was ticked, or only that it is done', () => {
    expect(say(line('print', 'done'))).toBe(fr.preparation.done)
    expect(say(line('print', 'done', { doneAt: '2026-12-01T10:00:00.000Z' }))).not.toBe(
      fr.preparation.done,
    )
  })
})

describe('lineSentence, what each done line says', () => {
  const stamp = '2026-12-01T10:00:00.000Z'

  it('says the evening’s date for a done schedule, or only that it is done when none is known', () => {
    expect(say(line('schedule', 'done'), { startsAt: '2027-06-07T16:00:00.000Z' })).toMatch(
      /2027|juin/,
    )
    expect(say(line('schedule', 'done'))).toBe(fr.preparation.done)
  })

  it('names an ambiance the table does not know as it is written, with the day it was chosen', () => {
    const sentence = say(line('appearance', 'done', { doneAt: stamp }), { ambiance: 'sur-mesure' })
    expect(sentence).toContain('sur-mesure')
    expect(sentence).toContain('·')
    expect(say(line('appearance', 'done'), { ambiance: 'sur-mesure' })).not.toContain('·')
  })

  it('says the replies line in one sentence, and stamps the other done lines', () => {
    expect(say(line('rsvps', 'done'))).toBe(fr.preparation.chosen.rsvps)
    for (const key of ['rehearsal', 'moderator'] as const) {
      expect(say(line(key, 'done'))).toBe(fr.preparation.done)
      const stamped = say(line(key, 'done', { doneAt: stamp }))
      expect(stamped).not.toBe(fr.preparation.done)
      expect(stamped).toBe(say(line('print', 'done', { doneAt: stamp })))
    }
  })
})

describe('the date line (spec 54)', () => {
  const dated = (over: Partial<LineFacts>): string =>
    say(line('schedule', 'done'), { startsAt: '2027-06-07T16:00:00.000Z', ...over })

  it('shows the hour of the venue, and none when none is known', () => {
    expect(dated({ timeZone: 'America/New_York' })).toMatch(/12:00/)
    expect(dated({ startTimeKnown: false })).not.toMatch(/\d\d:\d\d/)
  })
})

describe('lineSentence: a line the model settled (spec 54, 5.14)', () => {
  const item: PreparationItemDto = {
    key: 'appearance',
    group: 'essentials',
    state: 'done',
    doneAt: null,
    optional: false,
  }

  it('adds that the model settled it, to check if needed', () => {
    expect(say({ ...item, byTemplate: true })).toBe(`${say(item)} · ${fr.preparation.byTemplate}`)
  })
})
