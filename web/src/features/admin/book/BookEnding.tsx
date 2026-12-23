import type { CSSProperties } from 'react'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { cx } from '../../../design-system/classNames'
import { aimFor, aimStyle, fitSize } from './bookGeometry'
import { RisoFilters } from './BookRiso'
import styles from './BookEnding.module.css'
import page from './BookPageView.module.css'

/**
 * The two last pages (spec 53, P8), as the PDF draws them: the server lays out both (`layoutThanks`, `closingPageOf`),
 * this file only puts the lines and the photograph where it says.
 */

type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const at = (box: Box, size: number): CSSProperties =>
  ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h, '--fs': size }) as CSSProperties

/** The names of the thanks page, a line at a time: none of them can break. */
export function ThankedNames({ preview }: { readonly preview: BookPreviewDto }) {
  const { thanks } = preview
  return (
    <>
      {thanks.lines.map((line) => (
        <p
          key={`${line.box.x}-${line.box.y}`}
          className={cx(
            page['text'],
            page['body'],
            styles['name'],
            thanks.align === 'center' && page['center'],
          )}
          style={at(line.box, thanks.size)}
          // A face wider than the server's shrinks every line alike, never one name alone.
          data-fit-group="thanks"
        >
          {line.text}
        </p>
      ))}
    </>
  )
}

/** The last page: the last photograph of the evening, its line and the mention at the foot. */
export function ClosingPage({
  closing,
  quality,
  toned,
}: {
  readonly closing: NonNullable<BookPreviewDto['closing']>
  readonly quality: 'thumb' | 'display'
  /** Riso: the photograph in one ink, as the PDF retones it. */
  readonly toned: boolean
}) {
  const { photo, box, foot } = closing
  const url = quality === 'thumb' ? photo.thumbUrl : photo.displayUrl
  const onPhoto = foot.kind === 'shade'
  return (
    <>
      {toned ? <RisoFilters /> : null}
      <img
        className={cx(page['photo'], closing.contain && page['contain'], toned && styles['toned'])}
        style={{
          ...at(box, 0),
          ...(closing.contain ? {} : aimStyle(photo, box, 1, aimFor(closing))),
        }}
        src={url}
        alt=""
        loading="lazy"
      />
      {onPhoto ? (
        <i
          className={styles['shade']}
          style={at({ x: 0, y: foot.top, w: 100, h: 100 - foot.top }, 0)}
        />
      ) : null}
      {closing.rows.map((row) => (
        <p
          key={row.text}
          className={cx(
            page['text'],
            page[row.role],
            styles['row'],
            styles[row.align],
            onPhoto && styles['onPhoto'],
          )}
          style={at(row.box, fitSize(row.text, row.box, row.size, row.floor))}
          // Spec 53, P3: measured in the browser, it shrinks no further than in the PDF.
          data-fit-min={row.floor}
        >
          {row.text}
        </p>
      ))}
    </>
  )
}
