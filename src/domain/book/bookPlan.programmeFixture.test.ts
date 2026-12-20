import { describe, expect, it } from 'vitest'
import type { RsvpMoment } from '../guestRsvps/rsvpForm'
import { chapterSubtitleWith, chapterTitleWith } from './bookHostTexts'
import { composeBook } from './bookPlan'
import { programmeLabelsOf, programmeSlotsOf } from './bookProgramme'
import { COUNTS, guest, makePhoto, MINUTE, OPTIONS } from './testing/bookFixtures'

/**
 * Spec 49, D2 (done by spec 47, PR 6): the check that the wedding of the spec's example reads as written.
 * "La cérémonie, 15 h, mairie de Saint-Aubin": the label is the title, the hours are the photographs' own
 * (not the programme's), the place comes after them, and the count last.
 */
describe('the programme names a chapter (spec 49, D2)', () => {
  /** Saturday 13 June 2026, 15:00 in Paris (13:00 UTC). */
  const STARTS = new Date(Date.UTC(2026, 5, 13, 13, 0))
  const moments: RsvpMoment[] = [
    { id: 'aaaaaaaa', label: 'La cérémonie', time: '15:00', place: 'mairie de Saint-Aubin' },
    { id: 'bbbbbbbb', label: 'Le dîner', time: '20:30', place: 'Salle des fêtes' },
  ]
  // The ceremony's photographs arrive from 15:05 to 15:38 Paris, the dinner's from 20:40.
  const at = (utcHour: number, utcMinute: number) =>
    new Date(Date.UTC(2026, 5, 13, utcHour, utcMinute))
  const photos = [
    ...Array.from({ length: 12 }, (_, i) =>
      makePhoto({
        createdAt: new Date(at(13, 5).getTime() + i * 3 * MINUTE),
        guestId: guest(i + 1),
      }),
    ),
    ...Array.from({ length: 12 }, (_, i) =>
      makePhoto({
        createdAt: new Date(at(18, 40).getTime() + i * 3 * MINUTE),
        guestId: guest(i + 1),
      }),
    ),
  ]

  const plan = composeBook(
    {
      photos,
      messages: [],
      counts: COUNTS,
      programme: programmeSlotsOf({ startsAt: STARTS, timeZone: 'Europe/Paris' }, moments),
    },
    OPTIONS,
  )
  const labels = programmeLabelsOf(moments)

  it('gives each chapter the moment it starts within half an hour of', () => {
    expect(plan.chapters.map((chapter) => chapter.programmeMomentId)).toEqual([
      'aaaaaaaa',
      'bbbbbbbb',
    ])
  })

  it('titles the chapter with the moment, and its subtitle with the photographs’ hours, the place, the count', () => {
    const [ceremony, dinner] = plan.chapters
    expect(chapterTitleWith(ceremony!, 'fr', undefined, labels)).toBe('La cérémonie')
    expect(chapterSubtitleWith(ceremony!, 'Europe/Paris', 'fr', undefined, labels)).toBe(
      'de 15 h 05 à 15 h 38 · mairie de Saint-Aubin · 12 photos',
    )
    expect(chapterTitleWith(dinner!, 'fr', undefined, labels)).toBe('Le dîner')
    expect(chapterSubtitleWith(dinner!, 'Europe/Paris', 'fr', undefined, labels)).toBe(
      'de 20 h 40 à 21 h 13 · Salle des fêtes · 12 photos',
    )
  })

  it('names nothing once the moment is gone from the invitation', () => {
    const gone = programmeLabelsOf([moments[1]!])
    expect(chapterTitleWith(plan.chapters[0]!, 'fr', undefined, gone)).not.toBe('La cérémonie')
  })
})
