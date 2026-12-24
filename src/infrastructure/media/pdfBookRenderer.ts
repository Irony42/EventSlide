import { once } from 'node:events'
import PDFDocument from 'pdfkit'
import type { BookChunk, BookFileKind } from '../../application/ports/bookFileStore'
import type {
  BookRenderInput,
  BookRenderer,
  PageTexts,
  PhotoSource,
} from '../../application/ports/bookRenderer'
import { folioEntriesOf, printFoliosOf } from '../../domain/book/bookFolio'
import type { PlanPage } from '../../domain/book/bookPlan'
import { printPresetOf, spineMm, SPINE_TITLE_MIN_MM } from '../../domain/book/bookPrintPresets'
import { BOOK_TEMPLATES, pageCountOf } from '../../domain/book/bookTemplates'
import type { PhotoId } from '../../domain/shared/ids'
import { facesOf } from './book/bookFonts'
import {
  MM,
  TRIM_PT,
  drawBackCover,
  drawFrontCover,
  drawPage,
  type DrawContext,
  type Mode,
} from './book/drawBook'
import { setPageBoxes, setPageLayout, setSrgbOutputIntent } from './book/pdfkitBoxes'
import { drawSpine } from './book/draw/covers'
import { buildSrgbProfile } from './book/srgbProfile'
import { meanLuminance, type Prepared } from './book/bookImages'
import type { EndpaperAssets } from './book/draw/endpapers'

/**
 * `BookRenderer` on `pdfkit` (spec 26, section 6): the book as up to three streamed PDFs, drawn
 * from the plan and from nothing else, square pages of 21 cm.
 *
 * - **Screen**: the cover alone, an inside-cover blank (so that plan page 1 is a right-hand page of
 *   the `TwoPageRight` layout and the double pages are the plan's own), then the plan's pages;
 *   a `wide` photograph is drawn in two halves.
 * - **Printer interior**: the same pages on 216 mm with 3 mm of bleed (`TrimBox`, `BleedBox`),
 *   `wide` replaced and the padding blanks inserted by the plan (`planForPrint`).
 * - **Printer cover**: two pages of 216 mm, the back then the front. No spine: its thickness is the
 *   printer's.
 *
 * **Pull-based, one page in memory.** The generator draws a plan page (all its files), hands over the
 * bytes pdfkit produced so far, and only then asks for the next page's photographs. A consumer that
 * stops reading stops the drawing. A photograph is decoded and cropped once at printer resolution,
 * the screen copy being a reduction of it. Nothing global is set on `sharp`.
 *
 * Fonts: `book/bookFonts.ts` (a designed face when shipped, Noto otherwise). The text the use case
 * hands over has been through `pdfSafeText`; right-to-left scripts are not supported.
 */

export interface PdfBookRendererOptions {
  /** `false` leaves the content streams readable: for the test that extracts text, never in production. */
  readonly compress?: boolean
}

const EMPTY_TEXTS: PageTexts = {
  captions: [],
  authors: [],
  missions: [],
  times: [],
  messages: [],
  photographers: [],
}

interface Sink {
  readonly kind: BookFileKind
  readonly doc: PDFKit.PDFDocument
  readonly queue: Buffer[]
  readonly mode: Mode
  finished: boolean
}

const srgbProfile = buildSrgbProfile()

const openSink = (
  kind: BookFileKind,
  mode: Mode,
  title: string,
  compress: boolean,
  layout: boolean,
): Sink => {
  const doc = new PDFDocument({
    size: [TRIM_PT, TRIM_PT],
    margin: 0,
    autoFirstPage: false,
    compress,
    ...(mode === 'print' ? { pdfVersion: '1.4' as const } : {}),
    info: { Title: title, Producer: 'EventSlide', Creator: 'EventSlide' },
  })
  const queue: Buffer[] = []
  doc.on('data', (chunk: Buffer) => queue.push(chunk))
  if (layout) setPageLayout(doc, 'TwoPageRight')
  if (mode === 'print') setSrgbOutputIntent(doc, srgbProfile)
  return { kind, doc, queue, mode, finished: false }
}

/**
 * A page of the sink: the cut size on screen, the cut size plus the bleed on each edge for the printer. The printer cover of a
 * preset that draws it as one sheet is `wide` points wide (two covers and the spine); the boxes say where the cut is. At 0 mm of
 * bleed the `BleedBox` is the `TrimBox`.
 */
const addPage = (sink: Sink, bleedPt: number, wide: number = TRIM_PT): void => {
  if (sink.mode !== 'print') {
    sink.doc.addPage({ size: [TRIM_PT, TRIM_PT], margin: 0 })
    return
  }
  const width = wide + 2 * bleedPt
  const height = TRIM_PT + 2 * bleedPt
  sink.doc.addPage({ size: [width, height], margin: 0 })
  setPageBoxes(
    sink.doc,
    [bleedPt, bleedPt, bleedPt + wide, bleedPt + TRIM_PT],
    [0, 0, width, height],
  )
}

export const createPdfBookRenderer = ({
  compress = true,
}: PdfBookRendererOptions = {}): BookRenderer => ({
  async *render(input: BookRenderInput): AsyncIterable<BookChunk> {
    const printPages = input.printPages
    const withPrint = printPages !== null
    const preset = printPresetOf(input)
    const bleedPt = preset.bleedMm * MM
    // The spine counts the pages the printer will really bind: the plan's own, endpapers and padding blanks included.
    const spineAt = printPages === null ? 0 : spineMm(pageCountOf(printPages), preset)
    const spread = withPrint && preset.cover === 'spread'
    const title = input.cover.title
    const screen = openSink('screen', 'screen', title, compress, true)
    const interior = withPrint ? openSink('printInterior', 'print', title, compress, false) : null
    const cover = withPrint ? openSink('printCover', 'print', title, compress, false) : null
    const sinks = [screen, interior, cover].filter((sink): sink is Sink => sink !== null)
    const faces = facesOf(input.style)

    const drain = function* (): Generator<BookChunk> {
      for (const sink of sinks) {
        while (sink.queue.length > 0) yield { kind: sink.kind, bytes: sink.queue.shift() as Buffer }
      }
    }

    // Spec 49: a mosaic endpaper's small thumbnails, read once and cut once per file, whatever the number of faces.
    const endpaperAssets: EndpaperAssets = { thumbs: new Map<PhotoId, Uint8Array>(), tiles: new Map() }

    // One photograph's bytes at a time (spec 48, A1): an original weighs 4 to 15 MB, and the two halves of a double page, the
    // screen then the printer draw of a page, read the same one in a row. What is kept is what was prepared, not the bytes.
    let held: { readonly id: PhotoId; readonly from: PhotoSource; readonly bytes: Uint8Array } | null =
      null
    const source = async (id: PhotoId, from: PhotoSource): Promise<Uint8Array> => {
      if (held !== null && held.id === id && held.from === from) return held.bytes
      held = null
      const bytes = await input.photo(id, from)
      held = { id, from, bytes }
      return bytes
    }

    // The light of each photograph, a number kept for the book: measured on its thumb, never on the original.
    const lumas = new Map<PhotoId, number>()
    const luma = async (id: PhotoId): Promise<number> => {
      let mean = lumas.get(id)
      if (mean === undefined) {
        mean = await meanLuminance(await input.thumb(id))
        lumas.set(id, mean)
      }
      return mean
    }

    let printOff = false
    const quoted = new Map<PlanPage, ReadonlySet<PhotoId>>()
    const contextFor = (
      sink: Sink,
      ids: ReadonlySet<PhotoId>,
      prepared: Map<string, Prepared>,
      texts: PageTexts,
    ): DrawContext => ({
      doc: sink.doc,
      mode: sink.mode,
      bleedPt,
      // Once the printer version is dropped the screen pages stop preparing printer-size images for it.
      withPrint: withPrint && !printOff,
      input,
      faces,
      has: (id) => ids.has(id),
      source,
      luma,
      prepared,
      texts,
      quoted,
      endpaper: endpaperAssets,
    })

    let finished = false
    try {
      // ---------------------------------------------------------------- covers --
      const coverIds = new Set<PhotoId>()
      const { photoId, roll = [], backPhotoId = null } = input.cover
      for (const id of [photoId, ...roll, backPhotoId]) if (id !== null) coverIds.add(id)
      const coverPrepared = new Map<string, Prepared>()
      addPage(screen, 0)
      await drawFrontCover(contextFor(screen, coverIds, coverPrepared, EMPTY_TEXTS))
      addPage(screen, 0) // the inside of the cover
      await drawPage(contextFor(screen, new Set(), new Map(), EMPTY_TEXTS), blankPage, {
        firstMessages: false,
      })
      if (cover !== null) {
        if (spread) {
          // One sheet, back · spine · front. Each face is drawn as its own page, clipped at its cut edge on the spine side
          // (its outer bleed stays) and moved to its place; the spine is a plain strip between them.
          const spinePt = spineAt * MM
          const sheet = 2 * TRIM_PT + spinePt + 2 * bleedPt
          const height = TRIM_PT + 2 * bleedPt
          addPage(cover, bleedPt, 2 * TRIM_PT + spinePt)
          const frontAt = TRIM_PT + spinePt
          const face = async (from: number, to: number, shift: number, draw: () => Promise<void>): Promise<void> => {
            cover.doc.save()
            cover.doc.rect(from, 0, to - from, height).clip()
            cover.doc.translate(shift, 0)
            await draw()
            cover.doc.restore()
          }
          const ctxOf = (): DrawContext => contextFor(cover, coverIds, coverPrepared, EMPTY_TEXTS)
          drawSpine(
            ctxOf(),
            { left: bleedPt + TRIM_PT, width: spinePt, height },
            spineAt >= SPINE_TITLE_MIN_MM,
          )
          await face(0, bleedPt + TRIM_PT, 0, () => drawBackCover(ctxOf()))
          await face(bleedPt + TRIM_PT + spinePt, sheet, frontAt, () => drawFrontCover(ctxOf()))
        } else {
          addPage(cover, bleedPt)
          await drawBackCover(contextFor(cover, coverIds, coverPrepared, EMPTY_TEXTS))
          addPage(cover, bleedPt)
          await drawFrontCover(contextFor(cover, coverIds, coverPrepared, EMPTY_TEXTS))
        }
      }
      yield* drain()

      if (input.endpapers?.kind === 'mosaic') {
        const thumbs = endpaperAssets.thumbs as Map<PhotoId, Uint8Array>
        for (const id of input.endpapers.tiles) {
          thumbs.set(id, await input.thumb(id))
          await new Promise<void>((resolve) => setImmediate(resolve))
        }
      }

      // ----------------------------------------------------------------- pages --
      let leaf = 0
      let printLeaf = 0
      // A `wide` photograph is two printer pages (a chapter page and a photograph) unless the preset keeps it whole.
      const wides =
        input.plan.pages.filter((page) => page.template === 'wide').length -
        (printPages?.filter((page) => page.template === 'wide').length ?? 0)
      const padding =
        printPages === null ? 0 : printPages.length - (input.plan.pages.length + wides)
      let printAt = 0
      let firstMessages = true
      // Spec 53, P6: the plan's own page numbers, which the printer version keeps.
      const folios = folioEntriesOf(input.plan, input.language, input.host, input.programme)
      const printFolios =
        printPages === null ? [] : printFoliosOf(input.plan.pages, folios, printPages)
      for (const [planAt, page] of input.plan.pages.entries()) {
        const folio = folios[planAt]!
        const texts =
          page.slots.length > 0 ||
          page.messageIds !== undefined ||
          page.template === 'thanks' ||
          // Spec 53, P18: an opening has no photograph of its own, and still credits the one it faces.
          page.template === 'chapter'
            ? await input.pageTexts(page)
            : EMPTY_TEXTS
        const ids = new Set<PhotoId>(page.slots.map((slot) => slot.photoId))
        if (texts.messagePhoto != null) ids.add(texts.messagePhoto.photoId)
        const prepared = new Map<string, Prepared>()
        const isMessages = page.template === 'messages'

        if (BOOK_TEMPLATES[page.template].span === 2) {
          for (const half of ['left', 'right'] as const) {
            addPage(screen, 0)
            await drawPage(contextFor(screen, ids, prepared, texts), page, {
              firstMessages: false,
              half,
            })
          }
        } else {
          addPage(screen, 0)
          await drawPage(contextFor(screen, ids, prepared, texts), page, {
            folio,
            firstMessages,
            leaf: page.template === 'endpaper' ? leaf++ : 0,
          })
        }

        if (interior !== null && printPages !== null && !printOff) {
          // The printer pages that stand for this plan page: a `wide` is a chapter page and a
          // photograph, `thanks` comes after the padding blanks.
          const keptWide = printPages[printAt]?.template === 'wide'
          const count =
            page.template === 'wide' ? (keptWide ? 1 : 2) : page.template === 'thanks' ? padding + 1 : 1
          for (const [at, printed] of printPages.slice(printAt, printAt + count).entries()) {
            // A double page the preset keeps whole (layflat) is two pages of one photograph, as on screen.
            for (const half of BOOK_TEMPLATES[printed.template].span === 2
              ? (['left', 'right'] as const)
              : [undefined]) {
              addPage(interior, bleedPt)
              await drawPage(contextFor(interior, ids, prepared, texts), printed, {
                folio: printFolios[printAt + at],
                firstMessages: half === undefined ? firstMessages : false,
                leaf: printed.template === 'endpaper' ? printLeaf++ : 0,
                ...(half === undefined ? {} : { half }),
              })
            }
          }
          printAt += count
        }
        if (isMessages) firstMessages = false

        // The printer version was dropped while it was written: nothing more is drawn for it.
        if (!printOff && input.printStopped?.() === true) printOff = true

        // Between two pages, so the wall's SSE and the guests' uploads on this same process are
        // not starved by a long book.
        await new Promise<void>((resolve) => setImmediate(resolve))
        yield* drain()
      }

      finished = true
      const ended = sinks.map((sink) => once(sink.doc, 'end'))
      for (const sink of sinks) sink.doc.end()
      await Promise.all(ended)
      yield* drain()
    } finally {
      // A consumer that stopped early, or a failure, must not leave a document open.
      if (!finished) for (const sink of sinks) sink.doc.end()
    }
  },
})

const blankPage: PlanPage = { template: 'blank', slots: [] }
