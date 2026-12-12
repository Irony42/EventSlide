import { useEffect, useRef } from 'react'
import { cx } from '../classNames'
import { animates, gateAt, type FxAmbiance, type FxLevel } from '../../lib/particles/particles'
import type { FxArea } from '../../lib/particles/effects'
// Never `scenes.ts` here: it carries every ambiance (`lib/particles/loadAmbiance.ts`).
import { buildAmbientScene, buildBurstScene, type FxScene } from '../../lib/particles/buildScene'
import { loadAmbiance, peekAmbiance } from '../../lib/particles/loadAmbiance'
import { useLastingResize, useLoaded, WALL_RESIZE, type ResizeTolerance } from './fxLayerHooks'
import styles from './FxLayer.module.css'

export interface FxLayerProps {
  readonly ambiance: FxAmbiance
  /** `ambient`: behind the content, always playing. `burst`: in front, plays once per `pulse`. */
  readonly kind: 'ambient' | 'burst'
  /** What the surface may spend (`fxLevel`). `off` mounts nothing. */
  readonly level: FxLevel
  /** The share of the wall's caps: 1 on the wall, `GUEST_SHARE` on a phone. */
  readonly share?: number
  /** Burst only: a burst plays each time this number goes up (the count of arrivals seen so far). */
  readonly pulse?: number
  /**
   * Burst only: where the effects may land, as fractions of the layer. A function is asked at the
   * moment of the burst, with the layer's rectangle (the wall aims it at the tile that just arrived).
   */
  readonly area?: FxArea | ((layer: DOMRect) => FxArea | undefined) | undefined
  /** Burst only: the least time between two bursts, however many photographs land. */
  readonly minGapMs?: number
  /**
   * How much the layer's size must change before the scene is rebuilt: `WALL_RESIZE` (the default),
   * or `PHONE_RESIZE` on a guest's phone, whose URL bar makes the height jitter.
   */
  readonly resize?: ResizeTolerance
  /** The stacking of the surface (the layer itself only fills its parent). */
  readonly className?: string | undefined
}

/** At most one burst every this long: a hundred photographs landing together are one celebration. */
export const BURST_MIN_GAP_MS = 4000

/**
 * Mounts a scene of `lib/particles` on a div and wires the rules every surface shares: nothing at
 * level `off`, a still decor under `static`, a pause while the tab is hidden, the cleanup on
 * unmount, and the throttle of the burst.
 *
 * The ambiance's scenes are downloaded when the layer mounts (`loadAmbiance`, one chunk per
 * ambiance), so the layer is empty for a moment the first time; a pulse that comes before them
 * plays nothing.
 *
 * `data-fx-bursts` counts the bursts played, which is what an end-to-end test asserts: not pixels.
 */
export function FxLayer({
  ambiance,
  kind,
  level,
  share = 1,
  pulse = 0,
  area,
  minGapMs = BURST_MIN_GAP_MS,
  resize = WALL_RESIZE,
  className,
}: FxLayerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const scene = useRef<FxScene | null>(null)
  const seen = useRef(pulse)
  const lastBurst = useRef<number | null>(null)
  const mounted = kind === 'ambient' ? level !== 'off' : animates(level)
  const entry = useLoaded(ambiance, mounted, peekAmbiance, loadAmbiance)
  // Sprites are placed in pixels when the scene is built: a window that grows (F11, a projector
  // plugged in after load) rebuilds the scene once its size has settled.
  const fit = useLastingResize(ref, mounted, resize)

  useEffect(() => {
    const layer = ref.current
    if (layer === null || !mounted || entry === undefined) return undefined
    const made =
      kind === 'ambient'
        ? buildAmbientScene(ambiance, entry, layer, { level, share })
        : buildBurstScene(entry, layer, { level, share })
    scene.current = made
    if (document.hidden) made.pause()
    const onVisibility = (): void => (document.hidden ? made.pause() : made.resume())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      made.stop()
      scene.current = null
    }
  }, [ambiance, entry, kind, level, share, mounted, fit])

  useEffect(() => {
    if (kind !== 'burst' || pulse === seen.current) return
    seen.current = pulse
    const layer = ref.current
    const current = scene.current
    if (layer === null || current === null) return
    const now = Date.now()
    if (!gateAt(lastBurst.current, now, minGapMs)) return
    const where = typeof area === 'function' ? area(layer.getBoundingClientRect()) : area
    if (current.fire(where) === 0) return
    lastBurst.current = now
    layer.dataset['fxBursts'] = String(Number(layer.dataset['fxBursts'] ?? '0') + 1)
  }, [kind, pulse, area, minGapMs])

  if (!mounted) return null

  return (
    <div
      ref={ref}
      className={cx(styles['layer'], className)}
      aria-hidden="true"
      data-fx-layer={kind}
      data-fx-ambiance={ambiance}
      data-fx-level={level}
    />
  )
}
