import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewFolioDto } from '../../../lib/api/dto/host'
import { fitSize, ptPct } from './bookGeometry'
import styles from './BookFolio.module.css'
import page from './BookPageView.module.css'

/** Spec 53, P6: the number of the page and the name of its part of the book, placed by the server as in the PDF. */
export function Folio({ folio }: { readonly folio: BookPreviewFolioDto }) {
  const { box, size, title } = folio
  // The room left to the name, as the PDF counts it: the line less the number and the space after it.
  const room = box.w - ptPct(folio.number.length * size * 0.6) - folio.gap
  const titleSize =
    title === null ? size : fitSize(title, { w: room, h: ptPct(size * 1.2) }, size, folio.minSize)
  return (
    <p
      className={cx(styles['folio'], folio.side === 'right' && styles['right'])}
      data-folio={folio.side}
      style={
        {
          '--x': box.x,
          '--y': box.y,
          '--w': box.w,
          '--h': box.h,
          '--folio-gap': folio.gap,
        } as CSSProperties
      }
    >
      <span
        className={cx(page['authors'], styles['number'])}
        style={{ '--fs': size, color: folio.numberColor } as CSSProperties}
      >
        {folio.number}
      </span>
      {title === null ? null : (
        <span
          className={cx(page['body'], styles['name'])}
          style={{ '--fs': titleSize, color: folio.titleColor } as CSSProperties}
        >
          {title}
        </span>
      )}
    </p>
  )
}
