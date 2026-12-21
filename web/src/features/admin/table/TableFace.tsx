import {
  createContext,
  useContext,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from 'react'
import { cx } from '../../../design-system/classNames'
import type { FaceMeasure } from './tableCollections'
import styles from './TableFace.module.css'

/** The floor the texts of the face being drawn shrink to, in `cqw`. */
const FloorContext = createContext(2.35)

/**
 * One face: a box that is `data-print-card` (the text fitting measures inside it) and a size
 * container. A face never decides its own width: the sheet's cell does, and the face fills it.
 */
export function TableFace({
  className,
  kind,
  measure,
  style,
  children,
}: {
  /** The collection's own class, on the face's inner box: padding, gap and direction. */
  readonly className: string
  /** `defis`, `carte`, `menu`, `front` or `back`: a hook for the tests and the stylesheet. */
  readonly kind: string
  readonly measure: FaceMeasure
  /** Custom properties the collection sets for this face alone (a card's own colour). */
  readonly style?: CSSProperties
  readonly children: ReactNode
}) {
  return (
    <FloorContext.Provider value={measure.floorCqw}>
      <div
        className={styles['face']}
        data-print-card="table"
        data-table-face={kind}
        style={{ '--face-ratio': `${measure.widthMm} / ${measure.heightMm}` } as CSSProperties}
      >
        <div className={cx(styles['in'], className)} style={style}>
          {children}
        </div>
      </div>
    </FloorContext.Provider>
  )
}

/**
 * A text of a table object: it shrinks to its box and never below the face's floor, it is never
 * cut with an ellipsis, and `data-clipped` marks one that still does not fit (spec 52 §6.2). Every
 * word of a face is in one: `auditFit` fails a loose one.
 */
export function Txt({
  as: Tag = 'div',
  className,
  grow = false,
  children,
}: {
  readonly as?: ElementType
  readonly className?: string | undefined
  /** Fills the room the design leaves, instead of keeping the box its content needs. */
  readonly grow?: boolean
  readonly children: ReactNode
}) {
  const floor = useContext(FloorContext)
  return (
    <Tag
      data-text=""
      data-fit=""
      data-fit-floor={(Math.ceil(floor * 1000) / 1000).toFixed(3)}
      data-fit-strict=""
      className={cx(grow ? styles['grow'] : styles['fixed'], className)}
    >
      {children}
    </Tag>
  )
}

/** The code on a face: `share` of the face's width, dark on white, with its own quiet zone. */
export function FaceQr({
  share,
  children,
}: {
  readonly share: number
  readonly children: ReactNode
}) {
  return (
    <div className={styles['qr']} style={{ '--qr-share': share } as CSSProperties}>
      {children}
    </div>
  )
}
