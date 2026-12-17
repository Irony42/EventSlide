import { rhythmPeak } from '../clientStatsFigures'
import styles from './RhythmSparkline.module.css'

const WIDTH = 120
const HEIGHT = 26

/**
 * Sends per quarter of an hour, as bars with no axis (`SiteEventStatsDto.rhythm`). One colour, the
 * accent: a single series needs no legend. The reader gets the sentence in `label`, as the image's
 * name and as the tooltip, since the bars alone say a shape and not a number.
 */
export function RhythmSparkline({
  rhythm,
  label,
}: {
  readonly rhythm: readonly number[]
  readonly label: string
}) {
  const peak = Math.max(1, rhythmPeak(rhythm))
  const step = WIDTH / rhythm.length
  const barWidth = Math.max(1.5, step - 2)

  return (
    <svg
      className={styles['spark']}
      width={WIDTH}
      height={HEIGHT}
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
    >
      <title>{label}</title>
      {rhythm.map((count, index) => {
        const height = Math.max(1, (count / peak) * (HEIGHT - 2))
        return (
          <rect
            // The slots are the positions of a fixed line; nothing is reordered.
            key={index}
            x={index * step}
            y={HEIGHT - height}
            width={barWidth}
            height={height}
            rx={1.5}
            className={styles['bar']}
          />
        )
      })}
    </svg>
  )
}
