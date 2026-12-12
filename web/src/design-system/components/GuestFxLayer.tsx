import { useEffect, useRef } from 'react'
import { cx } from '../classNames'
import { animates, gateAt, GUEST_SHARE, type FxLevel } from '../../lib/particles/particles'
import type { FxScene } from '../../lib/particles/buildScene'
import type { GuestFxAmbiance } from '../../lib/particles/particles'
import {
  buildGuestAmbient,
  buildGuestBurst,
  loadGuestDecor,
  peekGuestDecor,
  type GuestWahouAmbiance,
} from '../../lib/particles/guest/scene'
import { BURST_MIN_GAP_MS, FxLayer } from './FxLayer'
import { PHONE_RESIZE, useLastingResize, useLoaded } from './fxLayerHooks'
import fxStyles from './FxLayer.module.css'

interface GuestLayerProps {
  readonly ambiance: GuestWahouAmbiance
  readonly kind: 'ambient' | 'burst'
  readonly level: FxLevel
  readonly pulse?: number | undefined
  readonly className?: string
}

/**
 * The phone's own scenes of the nine « wahou » ambiances on a div: the same rules as `FxLayer` (a
 * still decor under `static`, a pause while the tab is hidden, a rebuild once a lasting resize has
 * settled, the throttle of the burst), with the caps of the phone (`lib/particles/guest`). The
 * ambiance's phone scenes are downloaded when the layer mounts (`loadGuestDecor`).
 */
function GuestLayer({ ambiance, kind, level, pulse = 0, className }: GuestLayerProps) {
  const ref = useRef<HTMLDivElement>(null)
  const scene = useRef<FxScene | null>(null)
  const seen = useRef(pulse)
  const lastBurst = useRef<number | null>(null)
  const mounted = kind === 'ambient' ? level !== 'off' : animates(level)
  const entry = useLoaded(ambiance, mounted, peekGuestDecor, loadGuestDecor)
  const fit = useLastingResize(ref, mounted, PHONE_RESIZE)

  useEffect(() => {
    const layer = ref.current
    if (layer === null || !mounted || entry === undefined) return undefined
    const made =
      kind === 'ambient'
        ? buildGuestAmbient(ambiance, entry, layer, { level })
        : buildGuestBurst(entry, layer, { level })
    scene.current = made
    if (document.hidden) made.pause()
    const onVisibility = (): void => (document.hidden ? made.pause() : made.resume())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      made.stop()
      scene.current = null
    }
  }, [ambiance, entry, kind, level, mounted, fit])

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

export interface GuestFxLayerProps {
  /** Which decor: one of the nine draws its phone scenes, one of the festive four the wall's. */
  readonly decor:
    | { readonly wahou: true; readonly ambiance: GuestWahouAmbiance }
    | { readonly wahou: false; readonly ambiance: GuestFxAmbiance }
  readonly kind: 'ambient' | 'burst'
  readonly level: FxLevel
  readonly pulse?: number | undefined
}

/**
 * One layer of a guest's phone decor, downloaded after the page has painted (`GuestFx` loads this
 * module): the nine « wahou » ambiances draw their own phone scenes, the festive four the wall's
 * layer at `GUEST_SHARE` of its caps. Both rebuild only for a lasting resize (`PHONE_RESIZE`): a
 * phone's URL bar makes the height jitter.
 */
export function GuestFxLayer({ decor, kind, level, pulse }: GuestFxLayerProps) {
  if (decor.wahou)
    return <GuestLayer ambiance={decor.ambiance} kind={kind} level={level} pulse={pulse} />
  return (
    <FxLayer
      ambiance={decor.ambiance}
      kind={kind}
      level={level}
      share={GUEST_SHARE}
      pulse={pulse ?? 0}
      resize={PHONE_RESIZE}
    />
  )
}
