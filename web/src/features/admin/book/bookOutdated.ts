import type { AlbumBookStyle, BookOptionsV2 } from '../../../lib/api/dto'
import { initialChoices, optionsOf, type BookLimits, type StoredBook } from './bookOptions'

/** The settings a book is made of, as the form would send them: what two books are compared on. */
export type MadeSettings = ReturnType<typeof optionsOf>

/** Why the PDF on the server is no longer the book on screen (spec 53, P4). */
export type OutdatedReason =
  | { readonly kind: 'style'; readonly style: AlbumBookStyle }
  | { readonly kind: 'settings' }
  | { readonly kind: 'pages' }
  | { readonly kind: 'handPages' }
  | { readonly kind: 'photos'; readonly count: number }
  | { readonly kind: 'messages'; readonly count: number }

/**
 * The options of a stored book or draft as the form would send them today. Both sides of a comparison go
 * through the same path, so an old book that never stored a newer choice is not said to have changed.
 */
export const settingsAsMade = (options: BookOptionsV2, limits: BookLimits): MadeSettings =>
  optionsOf(
    // A stored book has its title and its style: the event only ever fills in for a first book.
    initialChoices(
      { options },
      { name: options.title, ambiance: 'eventslide' },
      limits.photos,
      limits.maxPhotos,
    ),
    limits,
  )

/**
 * A title as the server stores it: one line, nothing invisible, its spaces collapsed. Both sides of the
 * comparison go through it, so it only has to forgive what the server cleans.
 */
const singleLine = (text: string): string =>
  text
    .replace(/\s+/gu, ' ')
    .replace(/\p{Cf}/gu, '')
    .replace(/ {2,}/g, ' ')
    .trim()

/** The settings that change the PDF, the style apart: the browser's time zone is not one the host chose. */
const comparable = (settings: MadeSettings): string =>
  JSON.stringify(
    Object.entries({
      ...settings,
      title: singleLine(settings.title),
      subtitle: singleLine(settings.subtitle ?? ''),
    })
      .filter(([key, value]) => key !== 'style' && key !== 'timeZone' && value !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  )

/**
 * Whether the pages the host is editing are other than the ones in the PDF: a draft of another revision, or
 * one composed after the book was asked. An automatic book's draft has nothing of its own until it is edited.
 */
export const pagesEditedSince = (
  book: Pick<StoredBook, 'fromDraftRevision' | 'requestedAt'>,
  draft: { readonly revision: number; readonly composedAt: string | null },
): boolean => {
  if (book.fromDraftRevision === null) return draft.revision > 1
  return (
    book.fromDraftRevision !== draft.revision ||
    (draft.composedAt !== null && book.requestedAt < draft.composedAt)
  )
}

export interface OutdatedFacts {
  /** The PDF's settings, and the ones on screen. */
  readonly made: MadeSettings
  readonly shown: MadeSettings
  readonly pagesEdited: boolean
  /** The PDF holds pages edited by hand, and the screen shows the automatic book. */
  readonly handPages?: boolean
  readonly publishedSince: number
  readonly messagesSince: number
}

/** The reasons, the most visible first; none when the PDF is up to date. */
export const outdatedReasons = ({
  made,
  shown,
  pagesEdited,
  handPages = false,
  publishedSince,
  messagesSince,
}: OutdatedFacts): readonly OutdatedReason[] => [
  ...(made.style === shown.style ? [] : [{ kind: 'style', style: shown.style } as const]),
  ...(comparable(made) === comparable(shown) ? [] : [{ kind: 'settings' } as const]),
  ...(pagesEdited ? [{ kind: 'pages' } as const] : []),
  ...(handPages ? [{ kind: 'handPages' } as const] : []),
  ...(publishedSince > 0 ? [{ kind: 'photos', count: publishedSince } as const] : []),
  ...(messagesSince > 0 ? [{ kind: 'messages', count: messagesSince } as const] : []),
]
