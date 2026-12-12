import { useEffect, useRef } from 'react'
import { VisuallyHidden } from '../../../design-system/components/VisuallyHidden'
import { animates, type FxAmbiance, type FxLevel } from '../../../lib/particles/particles'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { MOMENT_TIMING, type MomentFrame } from '../midnightMoment'
import { playFinale } from '../momentFinale'
import styles from './WallMidnightMoment.module.css'

export interface WallMidnightMomentProps {
  readonly frame: MomentFrame
  readonly ambiance: FxAmbiance
  /** What the wall may spend (`fxLevel`): `static` (`momentLevel`: reduced motion, or a wall that gave its decor up) shows the words and moves nothing. */
  readonly level: FxLevel
}

/** The greeting leaves over this long, ending exactly with the moment. */
const LEAVE_MS = 1200

const canAnimate = (node: HTMLElement | null): node is HTMLElement =>
  node !== null && typeof node.animate === 'function'

/**
 * The midnight moment, over the whole wall (see `midnightMoment.ts` for when it plays).
 *
 * A veil dims the photographs; the countdown (31/12), the clock (24/12) or the greeting is printed
 * in the ambiance's display face; behind the greeting a finale is drawn with the shared effects of
 * `lib/particles`. The words are read once to a screen reader, when the greeting appears
 * (`role="status"`); everything visible is hidden from the accessibility tree.
 *
 * ## Motion
 *
 * Only `transform` and `opacity`, through the Web Animations API. Under reduced motion or from the first
 * rung of the frame budget (`level` `static`) nothing is animated and no finale is drawn: the words are
 * simply there, and change with the frame.
 */
export function WallMidnightMoment({ frame, ambiance, level }: WallMidnightMomentProps) {
  const text = useTranslations()
  const moving = animates(level)
  const root = useRef<HTMLElement>(null)
  const word = useRef<HTMLParagraphElement>(null)
  const greetingBlock = useRef<HTMLDivElement>(null)
  const fxLayer = useRef<HTMLDivElement>(null)
  const greeting = frame.step === 'greeting'
  const greetingRemaining = MOMENT_TIMING[frame.kind].greetingMs - frame.sinceGreetingMs

  // The veil and the words come in once.
  useEffect(() => {
    if (!moving || !canAnimate(root.current)) return
    root.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, fill: 'backwards' })
  }, [moving])

  // Each digit and each clock second lands with a small pop.
  useEffect(() => {
    if (!moving || !canAnimate(word.current)) return
    word.current.animate(
      [
        { transform: 'scale(1.35)', opacity: 0.2 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1)' },
    )
  }, [moving, frame.digit, frame.clock])

  // The greeting rises, then the whole moment leaves with the end of the window.
  useEffect(() => {
    if (!moving || !greeting) return
    if (canAnimate(greetingBlock.current)) {
      greetingBlock.current.animate(
        [
          { transform: 'translateY(60px) scale(0.6)', opacity: 0 },
          { transform: 'translateY(-8px) scale(1.06)', opacity: 1, offset: 0.65 },
          { transform: 'none', opacity: 1 },
        ],
        { duration: 1100, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' },
      )
    }
    if (canAnimate(root.current)) {
      root.current.animate([{ opacity: 1 }, { opacity: 0 }], {
        duration: LEAVE_MS,
        delay: greetingRemaining - LEAVE_MS,
        fill: 'forwards',
      })
    }
    // Once per greeting: the remaining time at its first frame is what the exit is timed from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moving, greeting])

  // The finale, for the length of the greeting.
  useEffect(() => {
    const layer = fxLayer.current
    if (!moving || !greeting || layer === null) return undefined
    const finale = playFinale(ambiance, layer, level)
    if (document.hidden) finale.pause()
    const onVisibility = (): void => (document.hidden ? finale.pause() : finale.resume())
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      finale.stop()
    }
  }, [moving, greeting, ambiance, level])

  const greetingText =
    frame.kind === 'newYear' ? text.wall.momentNewYear : text.wall.momentChristmas
  const say =
    frame.step !== 'greeting'
      ? ''
      : frame.kind === 'newYear'
        ? text.wall.momentNewYearSay(frame.year)
        : text.wall.momentChristmasSay

  return (
    <section
      ref={root}
      className={styles['moment']}
      data-wall-moment={frame.kind}
      data-moment-step={frame.step}
      data-moment-ambiance={ambiance}
      data-fx-level={level}
    >
      <div role="status">
        <VisuallyHidden>{say}</VisuallyHidden>
      </div>
      <div className={styles['veil']} aria-hidden="true" />
      <div ref={fxLayer} className={styles['fx']} aria-hidden="true" data-fx-layer="moment" />
      <div className={styles['body']} aria-hidden="true">
        {frame.step === 'countdown' ? (
          <p ref={word} className={styles['digit']} data-moment-digit={frame.digit}>
            {frame.digit}
          </p>
        ) : null}
        {frame.step === 'clock' ? (
          <>
            <p className={styles['caption']}>{text.wall.momentClock}</p>
            <p ref={word} className={styles['clock']} data-moment-clock={frame.clock}>
              {frame.clock}
            </p>
          </>
        ) : null}
        {greeting ? (
          <div ref={greetingBlock} className={styles['body']}>
            <h2 className={styles['greeting']}>{greetingText}</h2>
            {frame.kind === 'newYear' ? (
              <p className={styles['year']} data-moment-year={frame.year}>
                {frame.year}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  )
}
