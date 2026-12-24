/**
 * On a phone the photograph's sheet covers the foot of the screen and the editor's title is pinned at its top:
 * the page is scrolled so that the photograph touched shows between the two. The title's height is read, not
 * assumed (it is pinned only on a screen tall enough, and grows with the text).
 */
export function revealPage(stage: HTMLElement, editor: Element): void {
  const head = editor.querySelector<HTMLElement>('[data-book-head]')
  const pinned =
    head !== null && getComputedStyle(head).position === 'sticky' ? head.offsetHeight : 0
  stage.style.scrollMarginBlockStart = `${pinned}px`
  // Both moves are immediate: the page scrolls smoothly, and what is measured next would be where it still is.
  stage.scrollIntoView?.({ block: 'start', behavior: 'instant' })

  const photo = stage.querySelector('button[aria-pressed="true"]')
  const sheet = editor.querySelector('[data-book-side]')
  if (photo === null || sheet === null) return
  const box = photo.getBoundingClientRect()
  // Low on the page it is still under the sheet: up it goes, never higher than the title allows.
  const by = Math.min(box.bottom - sheet.getBoundingClientRect().top, box.top - pinned)
  if (by > 0) window.scrollBy({ top: by, behavior: 'instant' })
}

/**
 * The same, on a screen that is still settling: an editor just opened on a photograph changes its layout after
 * the first measure (the viewer goes to one page at a time, inside a stage that keeps its size). The photograph
 * is shown again for a moment, until the host touches anything. Returns what stops it.
 */
export function followReveal(stage: HTMLElement, editor: Element): () => void {
  revealPage(stage, editor)
  const gestures = ['pointerdown', 'wheel', 'keydown'] as const
  const again = window.setInterval(() => revealPage(stage, editor), EVERY_MS)
  const stop = (): void => {
    window.clearInterval(again)
    window.clearTimeout(end)
    for (const gesture of gestures) window.removeEventListener(gesture, stop, true)
  }
  const end = window.setTimeout(stop, SETTLE_MS)
  for (const gesture of gestures) window.addEventListener(gesture, stop, true)
  return stop
}

const EVERY_MS = 150
const SETTLE_MS = 1_500
