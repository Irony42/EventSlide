import { useSyncExternalStore } from 'react'
import type { ThemeAmbiance } from '../../lib/api/dto'
import { fxLevel, hasGuestFx } from '../../lib/particles/particles'
import { hasGuestWahou } from '../../lib/particles/guest/keys'
import { useLoaded } from './fxLayerHooks'
import type { GuestFxLayerProps } from './GuestFxLayer'
import { loadGuestFxLayer, peekGuestFxLayer } from './guestFxLoader'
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

/**
 * The ambiances on a guest's phone (decision 4 of the 11/12 « wahou » pass, then « pas juste les
 * murs » the same evening). The festive four draw the wall's ambient layer at a third of its caps;
 * the nine others draw their own phone scenes (`lib/particles/guest`, the mock-up's caps). Both:
 * behind the page, and a small burst when a photograph is sent.
 *
 * Reduced motion leaves a still decor and no burst; a hidden tab pauses. There is no budget ladder
 * on a phone (`budget.ts`), so the level is `full` unless the guest asked for less. A custom look
 * draws nothing. Never mounted on the host's pages: only the guest's own surfaces render it.
 *
 * The decor is never part of the guest's first download: this component only asks whether the event
 * wears one, and the layers (`GuestFxLayer`, the particle engine, the ambiance's scenes) arrive
 * after the page has painted. Until then, nothing is drawn; a pulse before then plays nothing.
 */
export function GuestFx({ ambiance, pulse }: GuestFxProps) {
  const reducedMotion = useSyncExternalStore(subscribe, reducedNow, () => false)
  const wahou = hasGuestWahou(ambiance)
  const festive = hasGuestFx(ambiance)
  const layers = useLoaded('layer', wahou || festive, peekGuestFxLayer, loadGuestFxLayer)
  let decor: GuestFxLayerProps['decor']
  if (wahou) decor = { wahou: true, ambiance }
  else if (festive) decor = { wahou: false, ambiance }
  else return null
  if (layers === undefined) return null
  const { GuestFxLayer } = layers
  const level = fxLevel({ reducedMotion, budget: 0, frozen: false })
  return (
    <>
      <div className={styles['back']}>
        <GuestFxLayer decor={decor} kind="ambient" level={level} />
      </div>
      {pulse === undefined ? null : (
        <div className={styles['front']}>
          <GuestFxLayer decor={decor} kind="burst" level={level} pulse={pulse} />
        </div>
      )}
    </>
  )
}
