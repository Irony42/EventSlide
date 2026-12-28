import { guestbookObjectOf } from '../../../../domain/book/bookGuestbook'
import type { OrnamentTrace } from '../draw/context'
import type { BookMission } from '../../../../domain/book/bookMissions'
import type { MissionId } from '../../../../domain/shared/ids'
import type { EndpaperAssets } from '../draw/endpapers'
import { resolveEndpapers } from '../../../../domain/book/bookEndpapers'
import { openSync, type Font } from 'fontkit'
import PDFDocument from 'pdfkit'
import sharp from 'sharp'
import type { BookRenderInput, PageTexts } from '../../../../application/ports/bookRenderer'
import { leadSources } from '../../../../domain/book/bookGazetteLead'
import { isHeroTemplate } from '../../../../domain/book/bookHeroPage'
import { BOOK_TEMPLATES } from '../../../../domain/book/bookTemplates'
import { folioEntriesOf } from '../../../../domain/book/bookFolio'
import { pickCoverPhoto } from '../../../../domain/book/bookCover'
import { coverPhotosOf } from '../../../../domain/book/bookCoverPhotos'
import type { BookMessage, BookPhoto } from '../../../../domain/book/bookInput'
import type { ProgrammeLabels, ProgrammeSlot } from '../../../../domain/book/bookProgramme'
import { autoRetouchOf, type BookOptionsV2 } from '../../../../domain/book/bookOptionsV2'
import { bookNumbers, composeBook, type PlanPage } from '../../../../domain/book/bookPlan'
import { resolveStyleDef } from '../../../../domain/book/bookStyleResolve'
import { resolveBookColours, type BookStyleDef } from '../../../../domain/book/bookStyles'
import { BOOK_TEXTS } from '../../../../domain/book/bookTexts'
import {
  COUNTS,
  OPTIONS,
  guest,
  makeMessage,
  makePhoto,
} from '../../../../domain/book/testing/bookFixtures'
import type { PhotoId } from '../../../../domain/shared/ids'
import { facesOf, type Faces } from '../bookFonts'
import type { Prepared } from '../bookImages'
import {
  TRIM_PT,
  drawBackCover,
  drawFrontCover,
  drawPage,
  type DrawContext,
  type TextTrace,
} from '../drawBook'

const jpegs = new Map<string, Promise<Uint8Array>>()

/**
 * A real JPEG of a flat colour: the renderer decodes, crops and embeds it like a guest's photograph. Encoded once per
 * size and shade; every caller gets the same bytes, which nothing may write into (`sharp` and `pdfkit` only read them).
 */
export const jpeg = (width: number, height: number, shade = 120): Promise<Uint8Array> => {
  const key = `${width}x${height}:${shade}`
  let made = jpegs.get(key)
  if (made === undefined) {
    made = sharp({ create: { width, height, channels: 3, background: { r: shade, g: 80, b: 60 } } })
      .jpeg()
      .toBuffer()
    jpegs.set(key, made)
  }
  return made
}

/** For each `photo` port built by `renderInputOf`: the size of the flat JPEG it answers for each photograph. */
const flatSources = new WeakMap<BookRenderInput['photo'], ReadonlyMap<string, string>>()

/** Screen images already prepared from a flat JPEG, by its size instead of the photograph's id. */
const preparedScreens = new Map<string, Prepared>()

/**
 * The `prepared` map of one page, backed by what earlier pages (and books) of this test file prepared. Two flat JPEGs
 * of one size are the same bytes, so a screen image (`screen|id|box|fit|crop`, `draw/images.ts`) depends on nothing
 * else: `drawOne` passes no `luma` (no lift) and a screen image is never sharpened. Only those keys are shared: the
 * others (Riso's tones) also depend on the style's inks. A test that gives its own `photo` port shares nothing.
 */
class PagePrepared extends Map<string, Prepared> {
  constructor(private readonly sizes: ReadonlyMap<string, string> | undefined) {
    super()
  }

  private sharedKey(key: string): string | null {
    const [kind, id, ...rest] = key.split('|')
    const size = this.sizes?.get(id ?? '')
    return kind !== 'screen' || size === undefined ? null : [size, ...rest].join('|')
  }

  override get(key: string): Prepared | undefined {
    const shared = this.sharedKey(key)
    return super.get(key) ?? (shared === null ? undefined : preparedScreens.get(shared))
  }

  override set(key: string, value: Prepared): this {
    const shared = this.sharedKey(key)
    if (shared !== null) preparedScreens.set(shared, Object.freeze(value))
    return super.set(key, value)
  }
}

/** Landscape, portrait and square photographs a minute apart, each by its own guest. */
export const album = (
  count: number,
  reactions: (i: number) => number = () => 0,
  missionOf: (i: number) => MissionId | null = () => null,
): BookPhoto[] =>
  Array.from({ length: count }, (_, i) => {
    const shape = [
      [4000, 3000],
      [3000, 4000],
      [3000, 3000],
    ][i % 3] as [number, number]
    return makePhoto({
      minute: i < 14 ? i : 300 + i,
      width: shape[0],
      height: shape[1],
      guestId: guest(i % 5),
      reactions: reactions(i),
      missionId: missionOf(i),
    })
  })

export interface FixtureSetup {
  readonly photos: BookPhoto[]
  readonly messages?: BookMessage[]
  readonly options?: Partial<BookOptionsV2>
  readonly captions?: (i: number) => string | null
  readonly missions?: (i: number) => string | null
  /** Spec 49: the missions the photographs answer (`album`'s third argument). */
  readonly missionList?: readonly BookMission[]
  readonly messageTexts?: Record<string, string>
  readonly author?: string
  readonly photographerName?: (i: number) => string
  readonly title?: string
  readonly subtitle?: string
  /** Spec 47, PR 6: moments placed in time (composition) and their words (drawing). */
  readonly programme?: {
    readonly slots: readonly ProgrammeSlot[]
    readonly labels: ProgrammeLabels
  }
}

/** The input of a book the way the use case builds it, with real JPEGs. */
export const renderInputOf = async (setup: FixtureSetup): Promise<BookRenderInput> => {
  const options: BookOptionsV2 = { ...OPTIONS, ...setup.options }
  const messages = setup.messages ?? []
  const plan = composeBook(
    {
      photos: setup.photos,
      messages,
      counts: { ...COUNTS, messages: messages.length },
      ...(setup.programme === undefined ? {} : { programme: setup.programme.slots }),
      ...(setup.missionList === undefined ? {} : { missions: setup.missionList }),
    },
    options,
  )
  const bytes = new Map<string, Uint8Array>()
  const sizes = new Map<string, string>()
  for (const photo of setup.photos) {
    bytes.set(photo.id, await jpeg(photo.width / 10, photo.height / 10))
    sizes.set(photo.id, `${photo.width / 10}x${photo.height / 10}`)
  }
  const photoOf: BookRenderInput['photo'] = async (id) => bytes.get(id) as Uint8Array
  flatSources.set(photoOf, sizes)
  const texts = BOOK_TEXTS[options.language]
  const style = resolveStyleDef(options.style, options)
  const headAspectOf = (page: PlanPage): number | null => {
    const head = setup.photos.find((p) => p.id === page.slots[0]?.photoId)
    return head === undefined ? null : head.width / head.height
  }
  const leadOf = (page: PlanPage): PageTexts['lead'] => {
    if (page.template !== 'chapter' || style.chapterOpener !== 'bandeau') return undefined
    const lead = setup.photos.find((p) => p.id === page.slots[0]?.photoId)
    const author = setup.author ?? 'Zoë'
    return {
      aspect: lead === undefined ? null : lead.width / lead.height,
      words: leadSources(plan, options.style, page.chapter ?? 0).flatMap((source) => {
        const text =
          source.kind === 'message'
            ? (setup.messageTexts?.[source.messageId] ?? 'Merci')
            : setup.captions?.(setup.photos.findIndex((p) => p.id === source.photoId))
        return text == null
          ? []
          : [{ text, author, ...(source.kind === 'caption' ? { photoId: source.photoId } : {}) }]
      }),
    }
  }
  const pageTexts = async (page: PlanPage): Promise<PageTexts> => ({
    ...(leadOf(page) === undefined ? {} : { lead: leadOf(page)! }),
    ...(isHeroTemplate(page.template)
      ? { heroPhoto: setup.photos.find((p) => p.id === page.slots[0]!.photoId)! }
      : {}),
    ...(page.template === 'missionOpen' ? { headAspect: headAspectOf(page) } : {}),
    captions: page.slots.map((_, i) => setup.captions?.(i) ?? null),
    authors: page.slots.map(() => setup.author ?? 'Zoë'),
    missions: page.slots.map((_, i) => setup.missions?.(i) ?? null),
    times: page.slots.map(() => '21:47'),
    messages: (page.messageIds ?? []).map((id) => ({
      text: setup.messageTexts?.[id] ?? 'Merci',
      author: setup.author ?? 'Zoë',
    })),
    photographers:
      page.template === 'thanks'
        ? plan.photographers.map((p, i) => ({
            name: setup.photographerName?.(i) ?? `Invité ${i + 1}`,
            photoCount: p.photoCount,
          }))
        : [],
  })
  const numbers = bookNumbers(plan, setup.photos)
  const coverPhotos = coverPhotosOf(
    plan,
    resolveStyleDef(options.style, options),
    pickCoverPhoto(plan),
    numbers.selectionNumbers,
    null,
  )
  return {
    plan,
    numbers,
    printPages: null,
    retouch: autoRetouchOf(options),
    style: resolveStyleDef(options.style, options),
    guestbook: guestbookObjectOf(options.style, options.guestbook),
    colours: resolveBookColours(options.style, 345),
    language: options.language,
    timeZone: options.timeZone,
    ...(options.hourFooter === true ? { hourFooter: true } : {}),
    texts,
    ...(setup.programme === undefined ? {} : { programme: setup.programme.labels }),
    cover: {
      title: setup.title ?? 'Mariage de Léa',
      subtitle: setup.subtitle ?? '14 juin 2026',
      photoId: pickCoverPhoto(plan),
      roll: coverPhotos.roll,
      backPhotoId: coverPhotos.back,
      photoAuthor: setup.author ?? 'Zoë',
      photoTime: '21:47',
    },
    moments: Object.fromEntries(
      setup.photos.map((p) => [
        p.id,
        { at: p.createdAt.getTime(), width: p.width, height: p.height },
      ]),
    ),
    logo: null,
    endpapers: resolveEndpapers(
      options.endpapers,
      options.style,
      resolveBookColours(options.style, 345),
      setup.photos,
      'event-test',
      pickCoverPhoto(plan),
    ),
    photo: photoOf,
    thumb: async (id) => bytes.get(id) as Uint8Array,
    pageTexts,
    closing: { videosNote: texts.videosNotIncluded(2), voicesNote: null, extraMessagesNote: null },
  }
}

export interface DrawnPage {
  readonly name: string
  readonly trace: TextTrace[]
  readonly ornaments: OrnamentTrace[]
  /** The bytes of the PDF the page was drawn into (uncompressed). */
  readonly pdf: Buffer
}

const parsedFaces = new Map<string, Font>()

/**
 * Gives a page's document the faces already parsed: `pdfkit` otherwise reads and parses each font file again for every
 * document, which was most of what drawing a page cost. Registered under the very path the drawing asks `doc.font` for,
 * so the drawing is unchanged; each document still makes its own subset of the face.
 */
const registerFaces = (doc: PDFKit.PDFDocument, faces: Faces): void => {
  for (const path of new Set([...Object.values(faces.paths), faces.fallback.regular, faces.fallback.bold])) {
    let font = parsedFaces.get(path)
    if (font === undefined) {
      font = openSync(path)
      parsedFaces.set(path, font)
    }
    // `pdfkit` takes an opened `fontkit` face as it takes a path; its types do not say so.
    doc.registerFont(path, font as unknown as Buffer)
  }
}

/** Draws one page of the plan (or a cover) on a document of its own, tracing every text. */
export const drawOne = async (
  input: BookRenderInput,
  name: string,
  draw: (ctx: DrawContext) => Promise<void>,
  options: {
    readonly strict?: boolean
    readonly page?: PlanPage
    readonly ornaments?: OrnamentTrace[][]
    readonly leaf?: number
    readonly quoted?: DrawContext['quoted']
  } = {},
): Promise<DrawnPage> => {
  const doc = new PDFDocument({
    size: [TRIM_PT, TRIM_PT],
    margin: 0,
    autoFirstPage: true,
    compress: false,
  })
  const chunks: Buffer[] = []
  registerFaces(doc, facesOf(input.style))
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const done = new Promise<void>((resolve) => doc.on('end', () => resolve()))
  const wanted = [...(options.page?.slots.map((s) => s.photoId) ?? []), ...[input.cover.photoId, ...(input.cover.roll ?? []), input.cover.backPhotoId].filter(
    (id): id is PhotoId => id !== null && id !== undefined,
  )]
  const ids = new Set<PhotoId>(wanted)
  const trace: TextTrace[] = []
  const ornaments: OrnamentTrace[] = []
  const endpaper: EndpaperAssets = { thumbs: new Map(), tiles: new Map() }
  for (const id of input.endpapers?.tiles ?? []) (endpaper.thumbs as Map<PhotoId, Uint8Array>).set(id, await input.photo(id, 'display'))
  await draw({
    endpaper,
    doc,
    mode: 'screen',
    withPrint: false,
    input,
    faces: facesOf(input.style),
    has: (id) => ids.has(id),
    source: (id) => input.photo(id, 'display'),
    prepared: new PagePrepared(flatSources.get(input.photo)),
    quoted: options.quoted,
    texts:
      options.page !== undefined
        ? await input.pageTexts(options.page)
        : await input.pageTexts({ template: 'blank', slots: [] } as unknown as PlanPage),
    trace,
    ornaments,
    ...(options.strict === true ? { strict: true } : {}),
  } as DrawContext)
  doc.end()
  await done
  return { name, trace, ornaments, pdf: Buffer.concat(chunks) }
}

/** Every page of the plan, and the covers, drawn one by one. */
export const drawAll = async (
  input: BookRenderInput,
  options: {
    readonly strict?: boolean
    readonly ornaments?: OrnamentTrace[][]
    /** Only the pages that pass (and no cover): a bench of one kind of page. */
    readonly only?: (page: PlanPage) => boolean
  } = {},
): Promise<DrawnPage[]> => {
  const { only, ...rest } = options
  const drawing = { ...rest, quoted: new Map() }
  const out: DrawnPage[] =
    only === undefined
      ? [
          await drawOne(input, 'front', (ctx) => drawFrontCover(ctx), drawing),
          await drawOne(input, 'back', (ctx) => drawBackCover(ctx), drawing),
        ]
      : []
  let first = true
  let leaf = 0
  const folios = folioEntriesOf(input.plan, input.language, input.host, input.programme)
  for (const [i, page] of input.plan.pages.entries()) {
    if (only !== undefined && !only(page)) continue
    const halves = BOOK_TEMPLATES[page.template].span === 2 ? (['left', 'right'] as const) : ([undefined] as const)
    for (const half of halves) {
      out.push(
        await drawOne(
          input,
          `${i}:${page.template}${half ?? ''}`,
          (ctx) =>
            drawPage(ctx, page, { firstMessages: first, leaf, folio: folios[i], ...(half !== undefined ? { half } : {}) }),
          { ...drawing, page },
        ),
      )
    }
    if (page.template === 'messages') first = false
    if (page.template === 'endpaper') leaf += 1
  }
  return out
}

export { makeMessage }

/**
 * Are the style's own faces in the repository? A bench that measures text at the size the style's face
 * needs means nothing in the Noto stand-in, which is wider, so it is skipped for a style whose faces are
 * not shipped yet (`bookFonts.test.ts` fails for that style, which is the signal that matters).
 */
export const facesShipped = (style: BookStyleDef): boolean =>
  Object.values(facesOf(style).designed).every(Boolean)
