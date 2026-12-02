import { describe, expect, it } from 'vitest'
import type { PreparationItemDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import { aPreparation } from '../../../testing/renderWithProviders'
import { lineSentence, type LineFacts } from './preparationSentences'

const facts: LineFacts = { startsAt: null, moderation: 'manual', ambiance: 'riviera' }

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
