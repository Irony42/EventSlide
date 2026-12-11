import { useEffect, useRef, useState } from 'react'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { animates, type FxAmbiance, type FxLevel } from '../../../lib/particles/particles'
import { MOMENTS } from '../../../lib/wallMoments'
import { SCRIPTS } from '../moments'
import type { MomentWords } from '../moments/kit'
import type { MomentWindow } from '../moments/schedule'
import styles from './WallMoment.module.css'

export interface WallMomentProps {
  readonly window: MomentWindow
  /** The server's time now: the moment joins where the room is, whatever this screen's own clock says. */
  readonly now: () => number
  readonly ambiance: FxAmbiance
  /** What the wall may spend (`fxLevel`): `static` (reduced motion, last budget rung) shows the words and moves nothing. */
  readonly level: FxLevel
}

/** The whole moment leaves over this long, ending exactly with the window. */
export const LEAVE_MS = 900

/**
 * A scripted moment, over the whole wall (see `moments/schedule.ts` for when it plays and
 * `moments/<key>.ts` for what each draws).
 *
 * A veil dims the photographs; the script draws its props and particles on its own layers and writes the
 * words; the whole moment fades out over its last second. The sentence is read once to a screen reader,
 * when the moment's words first appear (`role="status"`); everything visible is hidden from the
 * accessibility tree.
 *
 * ## Motion
 *
 * Only `transform` and `opacity`, through the Web Animations API. Under reduced motion or the last rung of
 * the frame budget (`level` `static`) no script runs: the words are simply there, for the length of the
 * window. A hidden tab stops the script, and the moment starts again at the right offset when it is
 * visible again, so every screen of a room stays on the same second.
 */
export function WallMoment({ window: moment, now, ambiance, level }: WallMomentProps) {
  const text = useTranslations()
  const copy = text.wall.moments
  const moving = animates(level)
  const spec = MOMENTS[moment.kind]
  const root = useRef<HTMLElement>(null)
  const layer = useRef<HTMLDivElement>(null)
  const extra = useRef<HTMLDivElement>(null)
  const big = useRef<HTMLHeadingElement>(null)
  const sub = useRef<HTMLParagraphElement>(null)
  const [hidden, setHidden] = useState(() => document.hidden)
  // The words are due from `leadMs` on (the date moments show a clock or an envelope before midnight).
  const [due, setDue] = useState(false)

  useEffect(() => {
    const onVisibility = (): void => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    const wait = spec.leadMs - Math.max(0, now() - moment.startMs)
    if (wait <= 0) {
      // The words are due as the moment mounts; only an effect knows the server's clock.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDue(true)
      return undefined
    }
    const timer = setTimeout(() => setDue(true), wait)
    return () => clearTimeout(timer)
  }, [now, moment.startMs, spec.leadMs])

  const words: MomentWords = {
    title: copy.title[moment.kind],
    sub: copy.sub[moment.kind],
    caption:
      moment.kind === 'halloween'
        ? copy.caption.halloween
        : moment.kind === 'valentine'
          ? copy.caption.valentine
          : '',
  }

  useEffect(() => {
    const host = root.current
    if (!moving || hidden || host === null) return undefined
    const stage = {
      root: host,
      layer: layer.current as HTMLElement,
      extra: extra.current as HTMLElement,
      big: big.current as HTMLElement,
      sub: sub.current as HTMLElement,
      words,
      level,
      rnd: Math.random,
    }
    const offset = Math.max(0, now() - moment.startMs)
    const remaining = Math.max(0, moment.lengthMs - offset)
    if (typeof host.animate === 'function') {
      host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, fill: 'backwards' })
      host.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: Math.min(LEAVE_MS, remaining),
        delay: Math.max(0, remaining - LEAVE_MS),
        fill: 'forwards',
      })
    }
    const run = SCRIPTS[moment.kind](stage, offset)
    return () => run.stop()
    // `words` is rebuilt every render from the same strings: the script is played once per window.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, hidden, moment.kind, moment.startMs, moment.lengthMs, level])

  const say = due ? copy.say[moment.kind] : ''
  // Without motion there is nothing to see before the words are due: no veil over the photographs yet.
  const visible = moving || due

  return (
    <>
      {/* Mounted from the first render, empty until the words are due: a live region inserted already filled is often not announced. */}
      <div role="status">
        <VisuallyHidden>{say}</VisuallyHidden>
      </div>
      {visible ? (
        <section
          ref={root}
          className={styles['moment']}
          data-wall-moment={moment.kind}
          data-moment-kind={moment.kind}
          data-moment-ambiance={ambiance}
          data-fx-level={level}
        >
          <div className={styles['veil']} aria-hidden="true" />
          <div ref={extra} className={styles['extra']} aria-hidden="true" data-moment-props="" />
          <div ref={layer} className={styles['fx']} aria-hidden="true" data-fx-layer="moment" />
          <div className={styles['body']} aria-hidden="true">
            <h2 ref={big} className={styles['big']}>
              {moving || !due ? null : words.title}
            </h2>
            <p ref={sub} className={styles['sub']}>
              {moving || !due ? null : words.sub}
            </p>
          </div>
        </section>
      ) : null}
    </>
  )
}
