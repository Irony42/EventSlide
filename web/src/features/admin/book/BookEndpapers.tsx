import { aimStyle } from './bookGeometry'
import { useId, type CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto, BookPreviewPageDto } from '../../../lib/api/dto'
import styles from './BookEndpapers.module.css'

type Vars = CSSProperties & Record<`--${string}`, string>

/** One face of the folded endpaper sheet, drawn as the PDF draws it: the preview carries the colours, the motif and the tiles. */
export function Endpaper({
  preview,
  page,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
}) {
  const id = useId()
  const endpapers = preview.endpapers
  const face = page.endpaper
  if (endpapers == null || face == null) return null
  if (endpapers.kind === 'colour') {
    const { ground, texture, mark } = endpapers.flat
    const vars: Vars = { '--ep-ground': ground, '--ep-mark': mark }
    return (
      <div
        className={cx(
          styles['flat'],
          texture === 'folds' && styles['folds'],
          texture === 'dots' && styles['dots'],
        )}
        style={vars}
        data-endpaper="colour"
        data-texture={texture}
      />
    )
  }
  if (endpapers.kind === 'pattern') {
    const { paper, accent } = preview.colours
    const ink = endpapers.ink
    const motif =
      endpapers.variant === 0 ? (
        <>
          <path d="M10.5 3 15 10.5 10.5 18 6 10.5Z" fill={accent} />
          {[
            [0, 0],
            [21, 0],
            [0, 21],
            [21, 21],
          ].map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="2" fill={ink} />
          ))}
          <path d="M10.5 8.5v4M8.5 10.5h4" stroke={paper} strokeWidth="0.8" />
        </>
      ) : endpapers.variant === 1 ? (
        <>
          <circle cx="10.5" cy="10.5" r="5" fill={accent} />
          <circle cx="10.5" cy="10.5" r="2" fill={paper} />
          <path d="M0 0l3 3M21 0l-3 3M0 21l3-3M21 21l-3-3" stroke={ink} strokeWidth="1.1" />
        </>
      ) : (
        <>
          <path d="M2 10.5c4-6 8-6 8.5 0s4.5 6 8.5 0" fill="none" stroke={accent} strokeWidth="2" />
          <path d="M2 17c4-3 8-3 8.5 0s4.5 3 8.5 0" fill="none" stroke={ink} strokeWidth="0.9" />
          <circle cx="10.5" cy="3" r="1.2" fill={ink} />
        </>
      )
    const pattern = `ep-${id}`
    return (
      <div className={styles['pattern']} data-endpaper="pattern" data-variant={endpapers.variant}>
        <svg className={styles['motifs']} viewBox="0 0 210 210" aria-hidden="true">
          <defs>
            <pattern id={pattern} width="21" height="21" patternUnits="userSpaceOnUse">
              {motif}
            </pattern>
          </defs>
          <rect width="210" height="210" fill={paper} />
          <rect width="210" height="210" fill={`url(#${pattern})`} />
        </svg>
      </div>
    )
  }
  return (
    <div className={styles['mosaic']} data-endpaper="mosaic">
      {face.cells.map((cell, at) => {
        const crop = endpapers.tileCrops?.[cell]
        return (
          <img
            key={at}
            className={styles['tile']}
            style={crop === undefined ? undefined : aimStyle(crop, { w: 1, h: 1 }, 1, crop.focal)}
            src={endpapers.tileUrls[cell]}
            alt=""
            loading="lazy"
            decoding="async"
          />
        )
      })}
    </div>
  )
}
