import type { BookPreviewDto } from '../../../lib/api/dto'
import type { UiText } from '../../../lib/i18n/translations'
import { CURVE_OFFERED_FROM, type BookChoices, type BookLimits } from './bookOptions'

/** The folded line of each group of settings (spec 53, P15): what is chosen, in the words of the page. */
export const styleSummary = (t: UiText, choices: BookChoices): string =>
  t.bookPage.groupStyleSummary(
    t.admin.bookStyleNames[choices.style],
    t.admin.bookStyleHints[choices.style],
  )

export const coverSummary = (
  t: UiText,
  choices: BookChoices,
  preview: BookPreviewDto | null | undefined,
): string => {
  const author = choices.showAuthors ? (preview?.cover.photo.author ?? null) : null
  return [
    choices.title.trim() === '' ? t.bookPage.groupNoTitle : choices.title,
    choices.cover === 'auto' ? '' : t.admin.bookCoverKinds[choices.cover],
    author === null ? '' : t.bookPage.groupCoverBy(author),
  ]
    .filter((part) => part !== '')
    .join(', ')
}

export const contentSummary = (
  t: UiText,
  choices: BookChoices,
  limits: BookLimits,
  hideCaptions: boolean,
): string => {
  const all = choices.all && limits.photos <= limits.maxPhotos
  const words = t.bookPage.groupContentWords
  return [
    all ? t.admin.bookSelectionAll(limits.photos) : t.admin.bookSelectionBest,
    choices.showAuthors ? words.shownAuthors : '',
    !hideCaptions && choices.showCaptions ? words.shownCaptions : '',
    limits.messages > 0 && choices.guestbook ? words.shownGuestbook : '',
    choices.missions ? words.shownMissions : '',
    choices.timeline && limits.photos >= CURVE_OFFERED_FROM ? words.shownTimeline : '',
    choices.hourFooter ? words.shownHourFooter : '',
  ]
    .filter((part) => part !== '')
    .join(', ')
}

/** What the book writes: the dedication (none before a draft), the chapters and the captioned photographs. */
export const textsSummary = (t: UiText, preview: BookPreviewDto | null | undefined): string => {
  if (preview === null || preview === undefined) return ''
  // A photograph repeated (the favourites) has one caption. One La Gazette's columns quote is printed there and not under
  // its photograph: it counts too.
  const captioned = new Set(
    preview.pages.flatMap((page) => [
      ...page.photos.filter((photo) => photo.caption !== null).map((photo) => photo.id),
      ...(page.lead?.words.flatMap((word) => word.photoId ?? []) ?? []),
    ]),
  )
  const dedication = preview.pages.some((page) => page.template === 'dedication')
  // A chapter whose two texts are printed nowhere has nothing to write.
  const chapters = preview.chapters.filter(
    (chapter) => chapter.printed.title || chapter.printed.subtitle,
  ).length
  return t.bookPage.groupTextsSummary(chapters, captioned.size, dedication)
}

export const printSummary = (t: UiText, choices: BookChoices, limits: BookLimits): string =>
  limits.printOffered && choices.print
    ? t.bookPage.groupPrintBoth(t.admin.bookPrintPresets[choices.printPreset])
    : t.bookPage.groupPrintScreen
