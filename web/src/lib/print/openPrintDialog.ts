/** Longest a print waits for its faces: past it, a stand-in face is better than a button that does nothing. */
export const FACES_WAIT_MS = 4_000

const dialog = (): void => {
  // Some in-app browsers ship no `print()`.
  if (typeof window.print === 'function') window.print()
}

/** Whether a print is waiting for its faces: asking again meanwhile asks for the same one. */
let waiting = false

/**
 * Opens the browser's print dialog once the faces of the page are in.
 *
 * A print face is downloaded only when a card wears it, so the first card of a design is drawn for a
 * moment in a stand-in, wider than the condensed faces: the texts that do not fit it are cut. The page
 * puts itself right when the faces arrive (`useFitText`), but the paper would keep that moment, since
 * the browser prints the page as it is.
 *
 * After the faces come two frames, for the texts to be fitted again and an invitation to give up a
 * block it has no room for. A host who left the page meanwhile no longer wants that print.
 */
export const openPrintDialog = (): void => {
  if (waiting) return
  const fonts = (document as Document & { fonts?: FontFaceSet }).fonts
  if (fonts?.status !== 'loading') {
    dialog()
    return
  }
  waiting = true
  const paper = document.querySelector('[data-print="sheet"]')
  let opened = false
  const open = () => {
    if (opened) return
    opened = true
    waiting = false
    window.clearTimeout(timer)
    if (paper?.isConnected !== false) dialog()
  }
  const timer = window.setTimeout(open, FACES_WAIT_MS)
  void fonts.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(open)))
}
