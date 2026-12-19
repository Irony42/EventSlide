import { describe, expect, it } from 'vitest'
import { chapterSubtitleText } from '../../../domain/book/bookChapters'
import { emptyEdits } from '../../../domain/book/bookDraft'
import { chapterSubtitleWith, chapterTitleWith, hostTextsOf } from '../../../domain/book/bookHostTexts'
import { BOOK_STYLES } from '../../../domain/book/bookOptionsV2'
import type { ProgrammeLabels, ProgrammeSlot } from '../../../domain/book/bookProgramme'
import { MINUTE, T0, guest, makePhoto } from '../../../domain/book/testing/bookFixtures'
import { album, drawAll, renderInputOf } from './testing/renderFixtures'

/**
 * Spec 47, PR 6: a chapter named from the invitation's programme, in every style, with the longest label (40
 * characters) and the longest place (80) the invitation lets a host write. Drawn strict: a text that does not fit
 * its box makes `drawText` throw.
 */

const LABEL = 'Le grand dîner des familles réunies !!!!'
const PLACE = 'Domaine des Grands Chênes, salle de réception du premier étage, côté parc'

/** `album(28)` is two chapters: minutes 0 to 13, then from 314. */
const SLOTS: readonly ProgrammeSlot[] = [
  { id: 'aaaaaaaa', atMs: T0 + 5 * MINUTE },
  { id: 'bbbbbbbb', atMs: T0 + 310 * MINUTE },
]
const LABELS: ProgrammeLabels = new Map([
  ['aaaaaaaa', { label: LABEL, place: PLACE }],
  ['bbbbbbbb', { label: 'Brunch', place: null }],
])

describe.each(BOOK_STYLES)('%s, chapters named from the programme', (style) => {
  it('draws the label as the chapter title and the place in the subtitle, nothing cut', async () => {
    expect(LABEL).toHaveLength(40)
    const input = await renderInputOf({
      photos: album(28),
      options: { style, includeGuestbook: false },
      programme: { slots: SLOTS, labels: LABELS },
    })
    expect(input.plan.chapters.map((chapter) => chapter.programmeMomentId)).toEqual(['aaaaaaaa', 'bbbbbbbb'])

    const pages = await drawAll(input, { strict: true })
    const traces = pages.flatMap((page) => page.trace)

    // The label is drawn (upper-cased in Collection), whole.
    const titles = traces.filter((t) => t.text.toUpperCase().includes(LABEL.toUpperCase()))
    expect(titles.length).toBeGreaterThan(0)
    expect(titles.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
    expect(traces.some((t) => t.text.includes('Brunch'.slice(0, 6)))).toBe(true)
    // The place is in the subtitle, where the style draws one (Planche keeps the hours only).
    const subtitle = chapterSubtitleText(input.plan.chapters[0]!, input.timeZone, input.language, LABELS)
    expect(subtitle).toContain(` · ${PLACE} · `)
    const placed = traces.filter((t) => t.text.includes(PLACE))
    if (style !== 'planche') expect(placed.length).toBeGreaterThan(0)
    expect(placed.every((t) => !t.overflowed && t.h <= t.boxH + 0.5)).toBe(true)
  })

  it('draws the time-of-day titles when the moments are gone (nothing is drawn from a stale id)', async () => {
    const input = await renderInputOf({
      photos: album(28),
      options: { style, includeGuestbook: false },
      programme: { slots: SLOTS, labels: new Map() },
    })
    const traces = (await drawAll(input, { strict: true })).flatMap((page) => page.trace)
    expect(traces.some((t) => t.text.toUpperCase().includes(LABEL.toUpperCase()))).toBe(false)
    expect(traces.some((t) => t.text.includes(PLACE))).toBe(false)
  })
})

describe('gazette, eight chapters named from the programme', () => {
  it('draws the cover grid whole: a label too wide for its cell gives way to the time-of-day title there', async () => {
    // Eight chapters of seven photographs, three hours apart.
    const photos = Array.from({ length: 8 }, (_, c) =>
      Array.from({ length: 7 }, (_, i) => makePhoto({ minute: c * 180 + i, guestId: guest(i + 1) })),
    ).flat()
    const slots = Array.from({ length: 8 }, (_, c) => ({
      id: `0000000${c}`,
      atMs: T0 + c * 180 * MINUTE,
    }))
    const labels: ProgrammeLabels = new Map(slots.map((slot) => [slot.id, { label: LABEL, place: PLACE }]))
    const input = await renderInputOf({
      photos,
      options: { style: 'gazette', includeGuestbook: false },
      programme: { slots, labels },
    })
    expect(input.plan.chapters).toHaveLength(8)
    expect(input.plan.chapters.every((chapter) => chapter.programmeMomentId !== undefined)).toBe(true)
    const traces = (await drawAll(input, { strict: true })).flatMap((page) => page.trace)
    // The opener and the contents still carry the whole label.
    expect(traces.some((t) => t.text.includes(LABEL))).toBe(true)
  })
})

describe('precedence: the host\'s words over the programme\'s label over the automatic title', () => {
  it('draws the host title and subtitle where she wrote them, the label elsewhere, and no place under her subtitle', async () => {
    const base = await renderInputOf({
      photos: album(28),
      options: { style: 'classique', includeGuestbook: false },
      programme: { slots: SLOTS, labels: LABELS },
    })
    const host = hostTextsOf({
      ...emptyEdits(),
      chapters: { 0: { subtitle: 'Sous-titre de Léa' }, 1: { title: 'Titre de Léa' } },
    })
    const traces = (await drawAll({ ...base, host }, { strict: true })).flatMap((page) => page.trace)
    const drawn = (text: string) => traces.some((t) => t.text.includes(text))
    // Chapter 0: the programme's label stays (the host wrote only the subtitle), her subtitle replaces hours and place.
    expect(drawn(LABEL)).toBe(true)
    expect(drawn('Sous-titre de Léa')).toBe(true)
    expect(drawn(PLACE)).toBe(false)
    // Chapter 1: her title wins over "Brunch".
    expect(drawn('Titre de Léa')).toBe(true)
    expect(drawn('Brunch')).toBe(false)
  })

  it('orders host > programme > automatic in the shared helpers', async () => {
    const input = await renderInputOf({
      photos: album(28),
      options: { style: 'classique', includeGuestbook: false },
      programme: { slots: SLOTS, labels: LABELS },
    })
    const chapter = input.plan.chapters[0]!
    const auto = chapterTitleWith({ ...chapter, programmeMomentId: undefined }, 'fr', undefined, LABELS)
    expect(chapterTitleWith(chapter, 'fr', undefined, LABELS)).toBe(LABEL)
    expect(chapterTitleWith(chapter, 'fr', undefined, new Map())).toBe(auto)
    const host = hostTextsOf({ ...emptyEdits(), chapters: { 0: { title: 'Titre de Léa' } } })
    expect(chapterTitleWith(chapter, 'fr', host, LABELS)).toBe('Titre de Léa')
    expect(chapterSubtitleWith(chapter, 'Europe/Paris', 'fr', host, LABELS)).toContain(PLACE)
  })
})
