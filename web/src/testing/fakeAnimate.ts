import { afterEach, beforeEach, vi } from 'vitest'

/** What a test can read about the animations the effects started. */
export interface FakeAnimations {
  /** Every animation ever started, in order. */
  readonly started: FakeAnimation[]
  /** Finishes every animation still running (the pool removes the node). */
  readonly finishAll: () => void
}

export interface FakeAnimation {
  readonly keyframes: Keyframe[]
  readonly timing: KeyframeAnimationOptions
  paused: boolean
  cancelled: boolean
  onfinish: (() => void) | null
  oncancel: (() => void) | null
  pause: () => void
  play: () => void
  cancel: () => void
  finish: () => void
}

/**
 * jsdom has no Web Animations: this puts a stand-in on `HTMLElement.prototype.animate` for the
 * length of each test, so a pool can be driven (finish, cancel, pause) and its caps asserted.
 * Call it in a `describe`; read the result's `started` in the test.
 */
export const useFakeAnimate = (): FakeAnimations => {
  const started: FakeAnimation[] = []
  const real = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate')

  beforeEach(() => {
    started.length = 0
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      writable: true,
      value(this: HTMLElement, keyframes: Keyframe[], timing: KeyframeAnimationOptions) {
        const animation: FakeAnimation = {
          keyframes,
          timing,
          paused: false,
          cancelled: false,
          onfinish: null,
          oncancel: null,
          pause: () => {
            animation.paused = true
          },
          play: () => {
            animation.paused = false
          },
          cancel: () => {
            animation.cancelled = true
            animation.oncancel?.()
          },
          finish: () => animation.onfinish?.(),
        }
        started.push(animation)
        return animation as unknown as Animation
      },
    })
  })

  afterEach(() => {
    if (real === undefined) Reflect.deleteProperty(HTMLElement.prototype, 'animate')
    else Object.defineProperty(HTMLElement.prototype, 'animate', real)
    vi.useRealTimers()
  })

  return { started, finishAll: () => [...started].forEach((a) => a.finish()) }
}
