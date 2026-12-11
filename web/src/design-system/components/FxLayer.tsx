import { useEffect, useRef } from 'react'
import { cx } from '../classNames'
import { animates, gateAt, type FxAmbiance, type FxLevel } from '../../lib/particles/particles'
import {
  createAmbientScene,
  createBurstScene,
  type FxArea,
  type FxScene,
} from '../../lib/particles/scenes'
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
  /** Burst only: where the effects may land, as fractions of the layer. */
  readonly area?: FxArea | undefined
  /** Burst only: the least time between two bursts, however many photographs land. */
  readonly minGapMs?: number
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
  className,
}: FxLayerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const scene = useRef<FxScene | null>(null)
  const seen = useRef(pulse)
  const lastBurst = useRef<number | null>(null)
  const mounted = kind === 'ambient' ? level !== 'off' : animates(level)

  useEffect(() => {
    const layer = ref.current
    if (layer === null || !mounted) return undefined
    const made =
      kind === 'ambient'
        ? createAmbientScene(ambiance, layer, { level, share })
        : createBurstScene(ambiance, layer, { level, share })
    scene.current = made
    if (document.hidden) made.pause()
    const onVisibility = (): void => (document.hidden ? made.pause() : made.resume())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      made.stop()
      scene.current = null
    }
  }, [ambiance, kind, level, share, mounted])

  useEffect(() => {
    if (kind !== 'burst' || pulse === seen.current) return
    seen.current = pulse
    const layer = ref.current
    const current = scene.current
    if (layer === null || current === null) return
    const now = Date.now()
    if (!gateAt(lastBurst.current, now, minGapMs)) return
    if (current.fire(area) === 0) return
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
