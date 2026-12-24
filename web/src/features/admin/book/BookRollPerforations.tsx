import { ROLL_HOLE, ROLL_STRIP, rollHoles } from './bookPreviewMatch'
import styles from './BookRollPerforations.module.css'

/** The sprocket holes of one film strip of the Planche-contact cover, where the PDF punches them. */
export function BookRollPerforations({ style }: { readonly style: React.CSSProperties }) {
  return (
    <svg
      className={styles['holes']}
      style={style}
      viewBox={`0 0 ${ROLL_STRIP.w} ${ROLL_STRIP.h}`}
      aria-hidden="true"
      data-perforations=""
    >
      {rollHoles().map((hole) => (
        <rect
          key={`${hole.x}-${hole.y}`}
          x={hole.x}
          y={hole.y}
          width={ROLL_HOLE.w}
          height={ROLL_HOLE.h}
          rx={ROLL_HOLE.radius}
        />
      ))}
    </svg>
  )
}
