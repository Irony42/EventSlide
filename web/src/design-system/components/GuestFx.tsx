import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { ThemeAmbiance } from '../../lib/api/dto'
import { cx } from '../classNames'
import { animates, fxLevel, gateAt, GUEST_SHARE, hasGuestFx } from '../../lib/particles/particles'
import type { FxLevel } from '../../lib/particles/particles'
import type { FxScene } from '../../lib/particles/scenes'
import {
  createGuestAmbient,
  createGuestBurst,
  hasGuestWahou,
  type GuestWahouAmbiance,
} from '../../lib/particles/guest'
import { BURST_MIN_GAP_MS, FxLayer, RESIZE_SETTLE_MS } from './FxLayer'
import fxStyles from './FxLayer.module.css'
import styles from './GuestFx.module.css'

const QUERY = '(prefers-reduced-motion: reduce)'

const subscribe = (onChange: () => void): (() => void) => {
  const list = window.matchMedia(QUERY)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}
const reducedNow = (): boolean => window.matchMedia(QUERY).matches

export interface GuestFxProps {
  /** The event's ambiance; the festive four and the nine « wahou » ones draw, nothing else does. */
  readonly ambiance: ThemeAmbiance | null | undefined
  /**
   * A burst plays each time this number goes up (the photographs the guest has sent). Leave it out
   * for a page that only wears the ambient layer (the welcome).
   */
  readonly pulse?: number
}

interface GuestLayerProps {
  readonly ambiance: GuestWahouAmbiance
  readonly kind: 'ambient' | 'burst'
  readonly level: FxLevel
  readonly pulse?: number
  readonly className?: string
}

/**
 * The phone's own scenes of the nine « wahou » ambiances on a div: the same rules as `FxLayer` (a
 * still decor under `static`, a pause while the tab is hidden, a rebuild once a lasting resize has
 * settled, the throttle of the burst), with the caps of the phone (`lib/particles/guest`).
 */
function GuestLayer({ ambiance, kind, level, pulse = 0, className }: GuestLayerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const scene = useRef<FxScene | null>(null)
  const seen = useRef(pulse)
  const lastBurst = useRef<number | null>(null)
  const mounted = kind === 'ambient' ? level !== 'off' : animates(level)
  const [fit, setFit] = useState(0)

  useEffect(() => {
    const layer = ref.current
    if (layer === null || !mounted || typeof ResizeObserver === 'undefined') return undefined
    let width = layer.clientWidth
    let height = layer.clientHeight
    let timer: ReturnType<typeof setTimeout> | null = null
    const watcher = new ResizeObserver(() => {
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(() => {
        timer = null
        const w = layer.clientWidth
        const h = layer.clientHeight
        // A phone's URL bar shows and hides while the guest scrolls: the height jitters by 6-8 %, the width does not.
        if (Math.abs(w - width) <= width * 0.05 && Math.abs(h - height) <= height * 0.25) return
        width = w
        height = h
        setFit((n) => n + 1)
      }, RESIZE_SETTLE_MS)
    })
    watcher.observe(layer)
    return () => {
      watcher.disconnect()
      if (timer !== null) clearTimeout(timer)
    }
  }, [mounted])

  useEffect(() => {
    const layer = ref.current
    if (layer === null || !mounted) return undefined
    const made =
      kind === 'ambient'
        ? createGuestAmbient(ambiance, layer, { level })
        : createGuestBurst(ambiance, layer, { level })
    scene.current = made
    if (document.hidden) made.pause()
    const onVisibility = (): void => (document.hidden ? made.pause() : made.resume())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      made.stop()
      scene.current = null
    }
  }, [ambiance, kind, level, mounted, fit])

  useEffect(() => {
    if (kind !== 'burst' || pulse === seen.current) return
    seen.current = pulse
    const layer = ref.current
    const current = scene.current
    if (layer === null || current === null) return
    const now = Date.now()
    if (!gateAt(lastBurst.current, now, BURST_MIN_GAP_MS)) return
    if (current.fire() === 0) return
    lastBurst.current = now
    layer.dataset['fxBursts'] = String(Number(layer.dataset['fxBursts'] ?? '0') + 1)
  }, [kind, pulse])

  if (!mounted) return null

  return (
    <div
      ref={ref}
      className={cx(fxStyles['layer'], className)}
      aria-hidden="true"
      data-fx-layer={kind}
      data-fx-ambiance={ambiance}
      data-fx-level={level}
      data-fx-surface="phone"
    />
  )
}

/**
 * The ambiances on a guest's phone (decision 4 of the 11/12 « wahou » pass, then « pas juste les
 * murs » the same evening). The festive four draw the wall's ambient layer at a third of its caps;
 * the nine others draw their own phone scenes (`lib/particles/guest`, the mock-up's caps). Both:
 * behind the page, and a small burst when a photograph is sent.
 *
 * Reduced motion leaves a still decor and no burst; a hidden tab pauses. There is no budget ladder
 * on a phone (`budget.ts`), so the level is `full` unless the guest asked for less. A custom look
 * draws nothing. Never mounted on the host's pages: only the guest's own surfaces render it.
 */
export function GuestFx({ ambiance, pulse }: GuestFxProps) {
  const reducedMotion = useSyncExternalStore(subscribe, reducedNow, () => false)
  const wahou = hasGuestWahou(ambiance)
  if (!wahou && !hasGuestFx(ambiance)) return null
  const level = fxLevel({ reducedMotion, budget: 0, frozen: false })
  return (
    <>
      <div className={styles['back']}>
        {wahou ? (
          <GuestLayer ambiance={ambiance} kind="ambient" level={level} />
        ) : (
          <FxLayer ambiance={ambiance} kind="ambient" level={level} share={GUEST_SHARE} />
        )}
      </div>
      {pulse === undefined ? null : (
        <div className={styles['front']}>
          {wahou ? (
            <GuestLayer ambiance={ambiance} kind="burst" level={level} pulse={pulse} />
          ) : (
            <FxLayer
              ambiance={ambiance}
              kind="burst"
              level={level}
              share={GUEST_SHARE}
              pulse={pulse}
            />
          )}
        </div>
      )}
    </>
  )
}
