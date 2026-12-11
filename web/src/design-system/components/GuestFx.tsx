import { useSyncExternalStore } from 'react'
import type { ThemeAmbiance } from '../../lib/api/dto'
import { fxLevel, GUEST_SHARE, isFxAmbiance } from '../../lib/particles/particles'
import { FxLayer } from './FxLayer'
import styles from './GuestFx.module.css'

const QUERY = '(prefers-reduced-motion: reduce)'

const subscribe = (onChange: () => void): (() => void) => {
  const list = window.matchMedia(QUERY)
  list.addEventListener('change', onChange)
  return () => list.removeEventListener('change', onChange)
}
const reducedNow = (): boolean => window.matchMedia(QUERY).matches

export interface GuestFxProps {
  /** The event's ambiance; only the four festive ones draw anything. */
  readonly ambiance: ThemeAmbiance | null | undefined
  /**
   * A burst plays each time this number goes up (the photographs the guest has sent). Leave it out
   * for a page that only wears the ambient layer (the welcome).
   */
  readonly pulse?: number
}

/**
 * The festive ambiances on a guest's phone (decision 4 of the 11/12 « wahou » pass): the wall's
 * ambient layer at a third of its caps behind the page, and a small burst when a photograph is sent.
 *
 * Reduced motion leaves a still decor and no burst; a hidden tab pauses (`FxLayer`). There is no
 * budget ladder on a phone (`budget.ts`), so the level is `full` unless the guest asked for less.
 * Never mounted on the host's pages: only the guest's own surfaces render it.
 */
export function GuestFx({ ambiance, pulse }: GuestFxProps) {
  const reducedMotion = useSyncExternalStore(subscribe, reducedNow, () => false)
  if (!isFxAmbiance(ambiance)) return null
  const level = fxLevel({ reducedMotion, budget: 0, frozen: false })
  return (
    <>
      <div className={styles['back']}>
        <FxLayer ambiance={ambiance} kind="ambient" level={level} share={GUEST_SHARE} />
      </div>
      {pulse === undefined ? null : (
        <div className={styles['front']}>
          <FxLayer
            ambiance={ambiance}
            kind="burst"
            level={level}
            share={GUEST_SHARE}
            pulse={pulse}
          />
        </div>
      )}
    </>
  )
}
