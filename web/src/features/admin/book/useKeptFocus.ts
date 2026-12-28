import { useCallback, useEffect, useRef } from 'react'

/** The editor's screens: the focus is never sent to a neighbour from beyond the one that held it. */
const SCREENS = '[data-book-editor], [data-book-phone], [data-book-fullscreen]'
const CONTROLS =
  'button, input, select, textarea, summary, a[href], [tabindex]:not([tabindex="-1"])'
const SHEET = '[data-book-sheet]'
/** The fields a host writes in: the ones that open a phone's keyboard. */
const WRITTEN = 'textarea, input:not([type="checkbox"], [type="radio"], [type="range"])'
/** How many of the last controls held are remembered, for when the last ones went with their sheet. */
const REMEMBERED = 8

interface Held {
  readonly node: HTMLElement
  /** Its name when it was held: a button that shows it is busy may be renamed before it goes. */
  readonly name: string
  /** What held it, nearest first, up to its screen (not included). Read while it was there. */
  readonly around: readonly HTMLElement[]
}

const usable = (node: HTMLElement): boolean =>
  node.isConnected && !node.matches(':disabled') && node.closest('[hidden], [inert]') === null

/** Focuses without scrolling; false when the node did not take it. */
const give = (node: HTMLElement): boolean => {
  if (!usable(node)) return false
  node.focus({ preventScroll: true })
  return document.activeElement === node
}

const nameOf = (node: Element): string => node.getAttribute('aria-label') ?? node.textContent ?? ''

const heldBy = (node: HTMLElement): Held => {
  const around: HTMLElement[] = []
  if (node.closest(SCREENS) !== null) {
    for (let at = node.parentElement; at !== null && !at.matches(SCREENS); at = at.parentElement) {
      around.push(at)
    }
  }
  return { node, name: nameOf(node), around }
}

const controlsIn = (box: Element): HTMLElement[] =>
  Array.from(box.querySelectorAll<HTMLElement>(CONTROLS))

/**
 * The place of `held` in `box`, which is still there: the control itself, or the one of the same name drawn in its
 * stead; off, the next one, else
 * the one before; gone without a namesake, the first of the box.
 */
const within = (box: Element, { node, name }: Held): boolean => {
  const anchor = node.isConnected ? node : controlsIn(box).find((c) => nameOf(c) === name)
  if (anchor !== undefined && give(anchor)) return true
  const controls = controlsIn(box).filter(usable)
  const following =
    anchor === undefined
      ? undefined
      : controls.find((c) => anchor.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING)
  // Undo with nothing left hands over to redo, the last button of a row to the one before it.
  const next = following ?? (anchor === undefined ? controls[0] : controls.at(-1))
  return next !== undefined && give(next)
}

/** The control nearest to `held` in what still holds it, or the sheet that holds it now. */
const neighbour = (held: Held): boolean => {
  const { node, name, around } = held
  const sheet = around.find((box) => box.matches(SHEET))
  if (sheet !== undefined && !sheet.isConnected) {
    // Drawn again (another photograph in its place): the same control there. Put down: nothing here.
    const now = document.querySelector<HTMLElement>(SHEET)
    if (now === null) return false
    const twin = controlsIn(now).find((c) => nameOf(c) === name)
    return (twin !== undefined && give(twin)) || give(now)
  }
  for (const box of around) {
    if (!box.isConnected) continue
    if (box === sheet) return (usable(node) && give(node)) || give(sheet)
    if (within(box, held)) return true
  }
  return false
}

/** Was in a dialog that has since shut: what asked for the dialog is where the host was. */
const wentWithDialog = ({ around }: Held): boolean =>
  around.some((box) => box.matches('dialog') && !(box.isConnected && box.hasAttribute('open')))

const restore = (all: readonly Held[]): void => {
  const held = all.filter((h) => !wentWithDialog(h))
  const last = held.at(-1)
  if (last === undefined) return
  // A field the editor never turns off: still there and without the focus, the host left it (a phone's « Done »
  // sends the page no key and no touch), and giving it back could bring the keyboard up again.
  if (last.node.matches(WRITTEN) && usable(last.node)) return
  if (give(last.node) || neighbour(last)) return
  // A sheet put down took its controls with it: back to what opened it, as when it is closed.
  for (let i = held.length - 2; i >= 0; i -= 1) if (give(held[i]!.node)) return
  const book = document.querySelector<HTMLElement>(
    `:is(${SCREENS}) [aria-roledescription="carousel"]`,
  )
  if (book !== null) {
    give(book)
    return
  }
  // A book emptied of its last photograph has no pages: what says so stands in their place.
  const emptied = document.querySelector<HTMLElement>(`:is(${SCREENS}) [data-book-emptied]`)
  if (emptied !== null) give(emptied)
}

/**
 * Keeps a keyboard host's place through an action of the editor. Its buttons are disabled while the change is saved,
 * and a browser drops the focus of a disabled or removed control on the page's body, where nothing picks it up.
 *
 * From the moment a save starts until the host's next key or touch: whenever the focus is on the body, it goes back to
 * the control last held, else to its neighbour (or the sheet that held it), else to what was held before, else to the
 * book. A focus that is anywhere else was put there, and stays. A field the host was writing in is never given the
 * focus back while it is there. After a pointer it does nothing: no ring appears and no phone keyboard opens.
 *
 * The function returned does the same for an action that saves nothing and takes its own control away.
 */
export const useKeptFocus = (saving: boolean): (() => void) => {
  const held = useRef<readonly Held[]>([])
  const armed = useRef(false)
  const busy = useRef(saving)
  const keyboard = useRef(true)

  const settle = useRef(() => {
    if (!armed.current || busy.current || !keyboard.current) return
    if (document.activeElement === document.body) restore(held.current)
  })

  useEffect(() => {
    const note = (event: FocusEvent): void => {
      const node = event.target
      if (!(node instanceof HTMLElement)) return
      held.current = [...held.current.filter((h) => h.node !== node), heldBy(node)].slice(
        -REMEMBERED,
      )
    }
    // A new gesture: the host has moved on from the action that was saved.
    const moveOn = (byKeyboard: boolean) => (): void => {
      keyboard.current = byKeyboard
      if (!busy.current) armed.current = false
    }
    const onKey = moveOn(true)
    const onPointer = moveOn(false)
    // What was saved may be drawn well after: a preview that arrives, a dialog or a sheet that closes.
    const watcher = new MutationObserver(() => settle.current())
    watcher.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden', 'open', 'inert'],
    })
    document.addEventListener('focusin', note)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onPointer, true)
    return () => {
      watcher.disconnect()
      document.removeEventListener('focusin', note)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onPointer, true)
    }
  }, [])

  useEffect(() => {
    busy.current = saving
    if (saving) armed.current = true
    else settle.current()
  }, [saving])

  return useCallback(() => {
    armed.current = true
  }, [])
}
