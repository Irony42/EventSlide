import { useEffect, useLayoutEffect, useRef } from 'react'

export interface WallShortcuts {
  readonly onTogglePause: () => void
  /** `1` for the next photo, `-1` for the previous one. */
  readonly onStep: (step: number) => void
  readonly onToggleFullscreen: () => void
  readonly onCycleLayout: () => void
  readonly onToggleHelp: () => void
  /**
   * Escape. It closes the help panel and nothing else: the browser itself uses the key to
   * leave fullscreen, and a host who presses it twice while setting the projector up must
   * not take the invitation off the wall for the night (MUR-5). Hiding the QR is `Q`.
   */
  readonly onDismiss: () => void
  /** `Q`: put the corner QR away, or bring it back. */
  readonly onToggleQr: () => void
  /**
   * `R`: open the settings panel (spec 13). **Absent unless this browser holds the owner's session**,
   * and then the key does nothing at all: it is not a hidden feature a guest could stumble on.
   */
  readonly onOpenPanel?: (() => void) | undefined
  /**
   * `X` and `Z` (spec 39): take the photo on screen off the wall, and put the last one back. **Absent
   * unless this browser holds the owner's session**, and then the keys do nothing at all.
   */
  readonly onRemoveCurrent?: (() => void) | undefined
  readonly onUndoRemoval?: (() => void) | undefined
  /** `S` (spec 12): this screen carries the speakers. A key press is the gesture a browser wants. */
  readonly onActivateSound?: () => void
}

/** A control the browser already operates with these keys owns them. */
const HANDS_OFF = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A'])

const ignores = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || HANDS_OFF.has(target.tagName)
}

/**
 * The keyboard, for the host who does walk up to the projector.
 *
 * The wall assumes no input device — it has to run for eight hours untouched — but the
 * one person who touches it is a host who wants to hold a photo while a speech happens,
 * or skip past one, without opening the admin console on another machine.
 *
 * The listener is bound once and reads the current handlers through a ref: rebinding a
 * window listener on every render of a screen that re-renders on every SSE signal is
 * how a long-running page accumulates work it never gives back.
 */
export const useWallKeyboard = (shortcuts: WallShortcuts): void => {
  const shortcutsRef = useRef(shortcuts)

  // A layout effect, not a passive one: the handlers must be the ones of the commit the room is
  // looking at. A passive effect runs after the paint, and a key pressed in between ran the
  // handlers of the previous render: `Q` swallowed because the render that drew the invitation had
  // not yet told the key that the invitation existed (CI, webkit-mobile, wall-portrait-fit).
  useLayoutEffect(() => {
    shortcutsRef.current = shortcuts
  }, [shortcuts])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      // A browser or OS shortcut is not ours to intercept.
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (ignores(event.target)) return

      const handlers = shortcutsRef.current

      switch (event.key) {
        case ' ':
          // Without this the page also scrolls, which on a projector shows the letterbox.
          event.preventDefault()
          handlers.onTogglePause()
          return
        case 'ArrowRight':
        case 'ArrowDown':
          event.preventDefault()
          handlers.onStep(1)
          return
        case 'ArrowLeft':
        case 'ArrowUp':
          event.preventDefault()
          handlers.onStep(-1)
          return
        case '?':
          event.preventDefault()
          handlers.onToggleHelp()
          return
        case 'Escape':
          handlers.onDismiss()
          return
        default:
          break
      }

      switch (event.key.toLowerCase()) {
        case 'f':
          event.preventDefault()
          handlers.onToggleFullscreen()
          return
        case 'l':
          event.preventDefault()
          handlers.onCycleLayout()
          return
        case 'q':
          event.preventDefault()
          handlers.onToggleQr()
          return
        case 'r':
          if (handlers.onOpenPanel === undefined) return
          event.preventDefault()
          handlers.onOpenPanel()
          return
        case 'x':
          // A held key repeats: it must not take the next photos off one after another.
          if (event.repeat || handlers.onRemoveCurrent === undefined) return
          event.preventDefault()
          handlers.onRemoveCurrent()
          return
        case 'z':
          if (event.repeat || handlers.onUndoRemoval === undefined) return
          event.preventDefault()
          handlers.onUndoRemoval()
          return
        case 's':
          event.preventDefault()
          handlers.onActivateSound?.()
          return
        default:
          return
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
}
