/** Longest a print waits for its faces: past it, a stand-in face is better than a button that does nothing. */
export const FACES_WAIT_MS = 4_000

const dialog = (): void => {
  // Some in-app browsers ship no `print()`.
  if (typeof window.print === 'function') window.print()
}

/** The last print asked for, until its dialog opens: an earlier one that still waits gives way to it. */
let wanted: object | null = null

/**
 * Opens the browser's print dialog once the faces the page is loading are in.
 *
 * A print face is downloaded only when a card wears it, so the first card of a design is drawn for a
 * moment in a stand-in, wider than the condensed faces: the texts that do not fit it are cut. The page
 * puts itself right when the faces arrive (`useFitText`), but the paper would keep that moment, since
 * the browser prints the page as it is.
 *
 * After the faces come two frames, for the texts to be fitted again with them. However many times the
 * button is pressed meanwhile, one dialog opens, and none for a host who left the page. What a card
 * built only while printing wears (`useIsPrinting`) is not waited for.
 */
export const openPrintDialog = (): void => {
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
  const paper = document.querySelector('[data-print="sheet"]')
  const mine = {}
  wanted = mine
  const open = () => {
    if (wanted !== mine) return
    wanted = null
    if (paper?.isConnected !== false) dialog()
  }
  if (fonts?.status !== 'loading') {
    open()
    return
  }
  window.setTimeout(open, FACES_WAIT_MS)
  void fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(open)))
}
