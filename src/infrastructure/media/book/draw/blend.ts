/**
 * Transparency groups pdfkit does not expose (spec 46, B5 spike): the `Multiply` blend mode of an `ExtGState`.
 *
 * pdfkit knows only `ca` and `CA` (opacity). A blend mode is one more key of the same dictionary, so it is written by hand:
 * a graphics state `<< /Type /ExtGState /BM /Multiply >>` is made once per document, registered in the page's resources and
 * selected with `gs`. It stays in force until the surrounding `restore`, so every use is wrapped in `save` and `restore`.
 *
 * **The screen book uses it; the printer version never does** (`multiplied` draws the pre-merged colour instead), because some
 * printers' flattening turns a multiplied area into a visible box.
 */

interface PageWithStates {
  readonly ext_gstates: Record<string, unknown>
}

const registry = new WeakMap<PDFKit.PDFDocument, { state: unknown; name: string }>()

const stateOf = (doc: PDFKit.PDFDocument): { state: unknown; name: string } => {
  let entry = registry.get(doc)
  if (entry === undefined) {
    const raw = doc as unknown as {
      ref(dictionary: object): { end(): void }
    }
    const state = raw.ref({ Type: 'ExtGState', BM: 'Multiply' })
    state.end()
    entry = { state, name: 'GsMultiply' }
    registry.set(doc, entry)
  }
  return entry
}

/** Runs `draw` with everything it paints multiplied into what is already on the page. */
export const multiplied = (doc: PDFKit.PDFDocument, draw: () => void): void => {
  const { state, name } = stateOf(doc)
  const page = (doc as unknown as { page: PageWithStates }).page
  page.ext_gstates[name] = state
  doc.save()
  doc.addContent(`/${name} gs`)
  draw()
  doc.restore()
}
