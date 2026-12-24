import { Eyebrow } from '../../../design-system/components/Eyebrow'
import type { RevealDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { glueNumbers } from '../../../lib/glueNumbers'
import { awaitsReveal } from '../../../lib/revealGate'
import { useRevealWhen } from '../../../lib/useRevealWhen'
import styles from './GuestRoll.module.css'

/** The most poses drawn as boxes: more would take the pinned pane over a thumb's budget. */
const MAX_BOXES = 40

export interface GuestRollProps {
  /** Poses left by the phone's count (`posesLeft`), or `null` with no cap. */
  readonly left: number | null
  /** The roll's size, or `null` with no cap. */
  readonly max: number | null
  /** Whether the guest has not used a pose yet: the roll is then "fresh" rather than counted. */
  readonly fresh: boolean
  /** The reveal gate as the server last said it, `null` for a server that predates it. */
  readonly reveal: RevealDto | null
  /** The server's clock less this phone's, for the countdown. */
  readonly offsetMs: number
  /**
   * One line, without the boxes, while the first privacy notice stands under it: its button has to be on
   * the first screen of a small phone (spec 55, 3.10).
   */
  readonly compact?: boolean
}

/**
 * The hour line, alone so the countdown's one-second render touches nothing else on the screen.
 * Not a live region: a countdown read out every minute is noise, and the moment that matters (the
 * photographs being developed) is announced once by the list.
 */
function RevealLine({
  reveal,
  offsetMs,
  compact,
}: {
  readonly reveal: RevealDto
  readonly offsetMs: number
  readonly compact: boolean
}) {
  const text = useTranslations()
  const when = useRevealWhen(reveal, offsetMs)
  if (when.atMs === null) {
    // By hand: the sentence is long, and the notice under the one-line roll says it.
    if (compact) return null
    return (
      <p className={styles['line']} data-testid="guest-reveal">
        {text.reveal.guestManual}
      </p>
    )
  }
  // The day and the hour are said once, in the sentence under the event's name (`GuestIntro`): here
  // only what that sentence cannot say, the time left, kept on one line.
  const left =
    when.left === 'soon' || when.left === null
      ? text.reveal.soon
      : text.reveal.countdown(when.left.hours, when.left.minutes)
  return (
    <p className={styles['line']} data-testid="guest-reveal">
      {glueNumbers(left)}
    </p>
  )
}

/**
 * The roll and the hour of a disposable-camera evening, at the top of the upload screen (spec 23).
 *
 * Text, never an icon alone, at the base size and above the 44 px floor of a tap target (it is not
 * one, but it is read at arm's length in a dark room). Nothing at all with no cap and no hour, and
 * nothing at zero poses: the composer says "Pellicule terminée" there, and saying it twice is noise.
 */
export function GuestRoll({ left, max, fresh, reveal, offsetMs, compact = false }: GuestRollProps) {
  const text = useTranslations()
  const held = awaitsReveal(reveal ?? undefined)
  const showPoses = left !== null && max !== null && left > 0
  if (!showPoses && !held) return null
  if (compact) {
    if (!showPoses && reveal?.atMs === null) return null
    return (
      <div className={styles['compact']} data-testid="guest-roll">
        {showPoses ? (
          <p className={styles['compactPart']} data-testid="guest-poses">
            {text.reveal.poses(left)}
          </p>
        ) : null}
        {held && reveal !== null ? (
          <RevealLine reveal={reveal} offsetMs={offsetMs} compact />
        ) : null}
      </div>
    )
  }
  return (
    <section className={styles['roll']} data-testid="guest-roll">
      {/* The carton's eyebrow (spec 42): the name of the evening's mode. */}
      <Eyebrow>{text.reveal.title}</Eyebrow>
      {showPoses ? (
        <>
          <p className={styles['poses']} data-testid="guest-poses">
            {fresh ? text.reveal.freshRoll(max) : text.reveal.poses(left)}
          </p>
          {/* One small box a pose, full for the ones taken: the words above are what is read. Past
              more than forty poses the boxes would fill the pinned pane, so the words stand alone. */}
          {max > MAX_BOXES ? null : (
            <span className={styles['boxes']} aria-hidden="true" data-testid="guest-boxes">
              {Array.from({ length: max }, (_, index) => (
                <span
                  key={index}
                  className={styles['box']}
                  data-taken={index < max - left ? '' : undefined}
                />
              ))}
            </span>
          )}
        </>
      ) : null}
      {held && reveal !== null ? (
        <RevealLine reveal={reveal} offsetMs={offsetMs} compact={false} />
      ) : null}
    </section>
  )
}
