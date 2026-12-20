
/**
 * The few things a PDF needs that `pdfkit` has no public option for: the `TrimBox` and `BleedBox` of a
 * page (the printer reads them to know where the book is cut) and the `PageLayout` of the document
 * (two pages side by side, the cover alone). They live in the page's dictionary and in the root of
 * the document, which `pdfkit` exposes only as internals, so this is the one place that touches them
 * and `pdfkitBoxes.test.ts` reads the PDF it produced to prove they landed.
 */

interface Internals {
  readonly page: { readonly dictionary: { readonly data: Record<string, unknown> } }
  readonly _root: { readonly data: Record<string, unknown> }
}

export type Box = readonly [number, number, number, number]

/** On the page being drawn: the cut and the bleed rectangles, in points from the bottom left. */
export const setPageBoxes = (doc: PDFKit.PDFDocument, trim: Box, bleed: Box): void => {
  const { data } = (doc as unknown as Internals).page.dictionary
  data['TrimBox'] = [...trim]
  data['BleedBox'] = [...bleed]
}

export type PageLayout = 'SinglePage' | 'TwoPageRight' | 'TwoPageLeft'

export const setPageLayout = (doc: PDFKit.PDFDocument, layout: PageLayout): void => {
  ;(doc as unknown as Internals)._root.data['PageLayout'] = layout
}

interface RefLike {
  write(chunk: Buffer): void
  end(): void
}

/** The name of the colour condition the intent declares: the profile is sRGB, whatever the printer's press. */
const INTENT_CONDITION = 'sRGB IEC61966-2.1'

/**
 * Tells the printer that the RGB of this document is sRGB, as an `OutputIntent` in the root of the
 * document with the profile embedded. The subtype is `GTS_PDFA1`, the convention for an RGB intent
 * that does not claim PDF/X. It touches only the document it is given. In `pdfkit` a plain JS string
 * is a PDF name and a `String` object is a PDF text: the identifiers are texts, the subtype a name.
 */
export const setSrgbOutputIntent = (doc: PDFKit.PDFDocument, profile: Buffer): void => {
  const pdf = doc as unknown as Internals & {
    ref(data: Record<string, unknown>): RefLike
  }
  const icc = pdf.ref({ N: 3, Alternate: 'DeviceRGB' })
  icc.write(profile)
  icc.end()
  const intent = pdf.ref({
    Type: 'OutputIntent',
    S: 'GTS_PDFA1',
    OutputConditionIdentifier: new String(INTENT_CONDITION),
    Info: new String(INTENT_CONDITION),
    RegistryName: new String('http://www.color.org'),
    DestOutputProfile: icc,
  })
  intent.end()
  pdf._root.data['OutputIntents'] = [intent]
}
