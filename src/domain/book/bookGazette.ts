import type { EventLanguage } from '../events/eventLanguage'
import type { BookPlan } from './bookPlan'
import { BOOK_TEXTS } from './bookTexts'
import { formatClock, localParts } from './bookTime'

/**
 * What La Gazette says about the evening (spec 46, 7.3): every figure comes from the plan, only the words around it are
 * the style's. Shared by the PDF drawing and by the host's preview, so both print the same lines.
 */

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

const clock = (ms: number, timeZone: string, language: EventLanguage): string => {
  const parts = localParts(ms, timeZone)
  return formatClock(parts.hour, parts.minute, language)
}

/** The hours a span reads in: "from 18:02 to 23:40", or "at 18:02" when it starts and ends on the same minute. */
const span = (
  startMs: number,
  endMs: number,
  timeZone: string,
  language: EventLanguage,
): string => {
  const start = clock(startMs, timeZone, language)
  const end = clock(endMs, timeZone, language)
  const texts = BOOK_TEXTS[language]
  return start === end ? texts.timeAt(start) : texts.timeRange(start, end)
}

/** The most hearts a photograph of each chapter received (0 when none did): the pages between a chapter's opening and the next. */
export const chapterTopHearts = (plan: BookPlan): readonly number[] => {
  const tops = plan.chapters.map(() => 0)
  let current = -1
  for (const page of plan.pages) {
    // The pages after the chapters (the missions, the favourites) hold copies of photographs the chapters already counted.
    if (page.template === 'favourites' || page.missionId !== undefined) break
    if (page.chapter !== undefined) current = page.chapter
    if (current < 0) continue
    for (const slot of page.slots)
      tops[current] = Math.max(tops[current]!, plan.hearts[slot.photoId] ?? 0)
  }
  return tops
}

/**
 * The brief under a section's headline: how many photographs came and when, the heart count of the most loved one
 * when there is one, and the order the pages follow. Three short paragraphs, which the page sets in three columns.
 */
export const chapterBrief = (
  plan: BookPlan,
  index: number,
  timeZone: string,
  language: EventLanguage,
): readonly string[] => {
  const chapter = plan.chapters[index]
  if (chapter === undefined) return []
  const words = BOOK_TEXTS[language].gazette
  const lines = [
    words.briefArrived(
      chapter.photoCount,
      capitalise(span(chapter.startMs, chapter.endMs, timeZone, language)),
    ),
  ]
  const hearts = chapterTopHearts(plan)[index]!
  if (hearts > 0) lines.push(words.briefLoved(hearts))
  lines.push(words.briefOrder)
  return lines
}

/** "4 editions, from 18:02 to 23:40", or `null` when the book has no chapter. */
export const editionsLine = (
  plan: BookPlan,
  timeZone: string,
  language: EventLanguage,
): string | null => {
  const first = plan.chapters[0]
  const last = plan.chapters[plan.chapters.length - 1]
  if (first === undefined || last === undefined) return null
  return BOOK_TEXTS[language].gazette.editions(
    plan.chapters.length,
    span(first.startMs, last.endMs, timeZone, language),
  )
}

/**
 * The standfirst of the front page: the evening in counts. The photographs and the photographers are counted in the
 * singular and the plural of the language; hearts and words in the guest book (whose labels are plural) are told only when
 * there are several, so a small evening never reads "1 photos" or "0 hearts". The apostrophe is the typographic one.
 */
export const standfirst = (plan: BookPlan, language: EventLanguage): string => {
  const texts = BOOK_TEXTS[language]
  const n = (value: number): string => value.toLocaleString(language)
  const items = [
    texts.photoCount(plan.counts.photos),
    texts.gazette.guests(plan.counts.photographers),
  ]
  if (plan.counts.hearts > 1) items.push(`${n(plan.counts.hearts)} ${texts.statHearts}`)
  if (plan.includedMessages > 1) items.push(`${n(plan.includedMessages)} ${texts.statMessages}`)
  return items.join(', ').replace(/'/g, '\u2019') + '.'
}
