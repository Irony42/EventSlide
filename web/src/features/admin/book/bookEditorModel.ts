import type {
  BookDraftDto,
  BookPreviewDto,
  BookPreviewPageDto,
  BookPreviewPhotoDto,
  BookProofDto,
  BookProofItemDto,
} from '../../../lib/api/dto'
import type { ProofLevel } from './BookPageEdit'
import { sheetsOf, type Sheet } from './bookSpreads'

/** Pure helpers of the editor: where things are in the draft's pages, and what the proof says of them. */

export interface PhotoPlace {
  readonly pageId: string
  readonly slot: number
  readonly page: BookPreviewPageDto
  readonly photo: BookPreviewPhotoDto
  /** The page's number in the book (the title page is 1). */
  readonly number: number
  /** The face to open the viewer on. */
  readonly face: number
}

/** Where a photograph sits in the pages the preview draws, or `null` (not in the book, or not drawn yet). */
export const placeOf = (
  preview: BookPreviewDto,
  photoId: string,
  onPage: string | null = null,
): PhotoPlace | null => {
  const sheets = sheetsOf(preview)
  for (let face = 0; face < sheets.length; face++) {
    const sheet = sheets[face]!
    if (sheet.kind !== 'page' || (sheet.half === 'right' && sheet.page.span === 2)) continue
    const id = sheet.page.id
    if (id === undefined || id === null) continue
    if (onPage !== null && id !== onPage) continue
    const slot = sheet.page.photos.findIndex((photo) => photo.id === photoId)
    if (slot >= 0 && sheet.page.slots[slot] !== undefined) {
      return {
        pageId: id,
        slot,
        page: sheet.page,
        photo: sheet.page.photos[slot]!,
        number: sheet.number,
        face: faceShowing(sheet.page, face),
      }
    }
  }
  return null
}

/**
 * The keys of the proof's texts (`textOverflow.textKey`) that a face of the book draws: the cover holds the
 * title and subtitle, a chapter opener its own two, a text page its title and body.
 */
export const textKeysOfSheet = (sheet: Sheet): readonly string[] => {
  if (sheet.kind === 'cover') return ['title', 'subtitle']
  if (sheet.kind === 'back') return ['back']
  if (sheet.kind !== 'page') return []
  const { page } = sheet
  switch (page.template) {
    case 'thanks':
      return ['thanksTitle']
    case 'end':
      return ['endNote']
    case 'dedication':
      return ['dedication', 'dedicationSignature']
    case 'textPage':
      return page.id == null ? [] : [`textPage:${page.id}`, `textPageTitle:${page.id}`]
    case 'chapter':
    case 'wide': {
      // The view draws a null chapter as the first one, and a double-page opener once, on its left face.
      if (page.template === 'wide' && sheet.half === 'right') return []
      const index = page.chapter ?? 0
      return [`chapter:${index}:title`, `chapter:${index}:subtitle`]
    }
    default:
      return []
  }
}

/**
 * Each photograph of the book once, at its first place: the favourites page and the contact sheet show photographs
 * that are already on a page of their own, and a caption belongs to the photograph, not to a place.
 */
export const photosOf = (preview: BookPreviewDto): readonly PhotoPlace[] => {
  const seen = new Set<string>()
  return placementsOf(preview).filter((place) => {
    if (seen.has(place.photo.id)) return false
    seen.add(place.photo.id)
    return true
  })
}

/** The face that draws a text of the proof, or `null` (not drawn in this plan). */
export const faceOfText = (
  preview: BookPreviewDto,
  textKey: string,
): { readonly face: number; readonly number: number | null } | null => {
  const sheets = sheetsOf(preview)
  for (let face = 0; face < sheets.length; face++) {
    const sheet = sheets[face]!
    if (textKeysOfSheet(sheet).includes(textKey)) {
      return { face, number: sheet.kind === 'page' ? sheet.number : null }
    }
  }
  return null
}

/**
 * A double page that shows its photograph whole draws it on the right-hand face alone (spec 53, P12): that is the
 * face to turn to, where one face is shown at a time.
 */
const faceShowing = (page: BookPreviewPageDto, face: number): number =>
  page.span === 2 && page.hero?.contain === true ? face + 1 : face

/** Every photograph the preview draws, in reading order, with its place. */
export const placementsOf = (preview: BookPreviewDto): readonly PhotoPlace[] => {
  const sheets = sheetsOf(preview)
  const places: PhotoPlace[] = []
  for (let face = 0; face < sheets.length; face++) {
    const sheet = sheets[face]!
    if (sheet.kind !== 'page' || (sheet.half === 'right' && sheet.page.span === 2)) continue
    const id = sheet.page.id
    if (id === undefined || id === null) continue
    sheet.page.photos.forEach((photo, slot) => {
      if (sheet.page.slots[slot] === undefined) return
      places.push({
        pageId: id,
        slot,
        page: sheet.page,
        photo,
        number: sheet.number,
        face: faceShowing(sheet.page, face),
      })
    })
  }
  return places
}

/** The face of a page, by its id, and the page's number. */
export const faceOfPageId = (
  preview: BookPreviewDto,
  pageId: string,
): { readonly face: number; readonly number: number } | null => {
  const sheets = sheetsOf(preview)
  for (let face = 0; face < sheets.length; face++) {
    const sheet = sheets[face]!
    if (sheet.kind === 'page' && sheet.page.id === pageId) return { face, number: sheet.number }
  }
  return null
}

/** The proof's points that stop (`block`) or want a look (`check`), red first. */
export const openPoints = (
  proof: BookProofDto,
): readonly { readonly item: BookProofItemDto; readonly level: ProofLevel }[] => [
  ...proof.block.map((item) => ({ item, level: 'block' as const })),
  ...proof.check.map((item) => ({ item, level: 'check' as const })),
]

/** The worst point of the proof on each photograph and on each page. */
export const marksOf = (
  proof: BookProofDto,
  preview: BookPreviewDto | null,
): {
  readonly photos: ReadonlyMap<string, ProofLevel>
  readonly pages: ReadonlyMap<string, ProofLevel>
} => {
  const photos = new Map<string, ProofLevel>()
  const pages = new Map<string, ProofLevel>()
  const raise = (map: Map<string, ProofLevel>, key: string, level: ProofLevel): void => {
    if (map.get(key) !== 'block') map.set(key, level)
  }
  for (const { item, level } of openPoints(proof)) {
    for (const photoId of item.photoIds ?? []) {
      raise(photos, photoId, level)
      const place = preview === null ? null : placeOf(preview, photoId)
      if (place !== null) raise(pages, place.pageId, level)
    }
    if (item.pageId !== undefined) raise(pages, item.pageId, level)
  }
  return { photos, pages }
}

/** The layouts a page of `count` photographs may wear (the server decides in the end: `book.editInvalid`). */
export const layoutsFor = (
  count: number,
  mount: string,
  /** Spec 53, P12: a style with whole pages offers one instead of `full`, which it draws as `single`. */
  heroPages = false,
): readonly string[] => {
  if (count === 1) return heroPages ? ['bleedPage', 'single'] : ['full', 'single']
  if (mount === 'sticker' && count === 4) return ['grid4']
  switch (count) {
    case 2:
      return ['twoStack', 'twoSide']
    case 3:
      return ['heroTwo', 'portraitHero', 'threePortraits']
    case 4:
      return ['grid4', 'grid4Portrait']
    case 6:
      return ['strip6']
    default:
      return []
  }
}

/**
 * The layouts this page may really wear, as the server judges a change (`setTemplate`): none on a mission's page or a
 * section opening, and on a double page only the one page it can fall back to.
 */
export const layoutsOfPage = (
  page: Pick<BookPreviewPageDto, 'template' | 'photos'>,
  mount: string,
  heroPages = false,
): readonly string[] => {
  if (NO_LAYOUT.has(page.template)) return []
  if (page.template === 'wide') return heroPages ? [] : ['full', 'single']
  return layoutsFor(page.photos.length, mount, heroPages)
}

/** Pages whose photographs no template places (`chapter`: La Gazette's section opening). */
const NO_LAYOUT: ReadonlySet<string> = new Set(['missionOpen', 'missionSheet', 'chapter'])

/** May « Make bigger » or « Make smaller » be asked of this page? */
export const resizable = (template: string, heroPages = false): boolean =>
  !NO_LAYOUT.has(template) && !(heroPages && template === 'wide')

/** The layout a page shows as chosen: a style with whole pages draws `full` as `single`. */
export const layoutShown = (template: string, heroPages = false): string =>
  heroPages && template === 'full' ? 'single' : template

/** Does the photograph have a page to itself, which « Make smaller » takes back? */
export const isBig = (template: string, heroPages = false): boolean =>
  template === 'wide' ||
  (heroPages ? template === 'bleedPage' || template === 'bleedSpread' : template === 'full')

/** What « Make bigger » and « Make smaller » ask for. */
export const resizedLayout = (template: string, heroPages = false): string =>
  isBig(template, heroPages) ? 'single' : heroPages ? 'bleedPage' : 'full'

/** The slots of a layout in percent of the page, for its miniature (the geometry of the server's templates). */
export const LAYOUT_SLOTS: Readonly<
  Record<string, readonly (readonly [number, number, number, number])[]>
> = {
  full: [[0, 0, 100, 100]],
  bleedPage: [[0, 0, 100, 100]],
  single: [[12, 10, 76, 66]],
  twoStack: [
    [17, 8, 66, 41],
    [17, 51, 66, 41],
  ],
  twoSide: [
    [8, 17, 41, 66],
    [51, 17, 41, 66],
  ],
  heroTwo: [
    [8, 8, 84, 52],
    [8, 63, 41, 29],
    [51, 63, 41, 29],
  ],
  portraitHero: [
    [8, 8, 51, 84],
    [61, 12, 31, 37],
    [61, 51, 31, 37],
  ],
  threePortraits: [
    [8, 12, 31, 37],
    [8, 51, 31, 37],
    [41, 8, 51, 84],
  ],
  grid4: [
    [8, 8, 41, 41],
    [51, 8, 41, 41],
    [8, 51, 41, 41],
    [51, 51, 41, 41],
  ],
  grid4Portrait: [
    [12, 8, 36, 41],
    [52, 8, 36, 41],
    [12, 51, 36, 41],
    [52, 51, 36, 41],
  ],
  strip6: [0, 1, 2, 3, 4, 5].map(
    (i) => [8 + (i % 3) * 28.75, 19 + Math.floor(i / 3) * 32, 26.5, 30] as const,
  ),
}

/** The kinds of the draft's `proof` the editor has a sentence for. */
export const proofSummary = (
  draft: BookDraftDto,
): { readonly red: number; readonly yellow: number; readonly green: number } => ({
  red: draft.proof.block.length,
  yellow: draft.proof.check.length,
  green: draft.proof.ok.length,
})

/** The limits of the texts (the server's `BOOK_EDIT_LIMITS`). */
export const BOOK_TEXT_LIMITS = {
  title: 80,
  subtitle: 80,
  back: 200,
  thanksTitle: 120,
  endNote: 300,
  dedicationText: 400,
  dedicationSignature: 60,
  chapterTitle: 60,
  chapterSubtitle: 80,
  textPageTitle: 60,
  textPageText: 600,
} as const
