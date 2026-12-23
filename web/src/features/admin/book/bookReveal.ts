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
