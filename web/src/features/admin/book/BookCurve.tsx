import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewCurveDto, CurveShape } from '../../../lib/api/dto'
import { fitSize } from './bookGeometry'
import styles from './BookPageView.module.css'

/**
 * The evening's curve in the preview (spec 49, PR 5). The server lays every bar, rule and word out in percent of the cut page
 * for the style (`curveLayout`); this component only draws what it is given, so the preview and the PDF cannot disagree.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>

/** One point of the page, in percent of its width (the page is 595.28 pt wide). */
const PT_PCT = 100 / 595.28

const shapeKey = (shape: CurveShape, index: number): string => `${shape.k}-${index}`

export function Curve({ curve }: { readonly curve: BookPreviewCurveDto }) {
  const { palette } = curve
  const shapes = curve.shapes
  return (
    <>
      <svg
        className={styles['curveSvg']}
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="img"
        aria-label={curve.label}
        data-testid="book-curve"
      >
        {shapes.map((shape, index) => {
          const key = shapeKey(shape, index)
          switch (shape.k) {
            case 'rect': {
              const transform =
                shape.rot === undefined || shape.rot === 0
                  ? undefined
                  : `rotate(${shape.rot} ${shape.x + shape.w / 2} ${shape.y + shape.h / 2})`
              return (
                <rect
                  key={key}
                  x={shape.x}
                  y={shape.y}
                  width={shape.w}
                  height={shape.h}
                  rx={shape.r}
                  fill={shape.fill === null ? 'none' : palette[shape.fill]}
                  stroke={shape.stroke === undefined ? undefined : palette[shape.stroke]}
                  strokeWidth={shape.sw === undefined ? undefined : shape.sw * PT_PCT}
                  transform={transform}
                />
              )
            }
            case 'line':
              return (
                <line
                  key={key}
                  x1={shape.x1}
                  y1={shape.y1}
                  x2={shape.x2}
                  y2={shape.y2}
                  stroke={palette[shape.stroke]}
                  strokeWidth={shape.sw * PT_PCT}
                />
              )
            case 'poly':
              return (
                <polyline
                  key={key}
                  points={shape.points.map(([x, y]) => `${x},${y}`).join(', ')}
                  fill={shape.fill === null ? 'none' : palette[shape.fill]}
                  fillOpacity={shape.opacity}
                  stroke={shape.stroke === null ? 'none' : palette[shape.stroke]}
                  strokeWidth={shape.sw * PT_PCT}
                  strokeLinejoin="round"
                />
              )
            case 'ellipse':
              return (
                <ellipse
                  key={key}
                  cx={shape.cx}
                  cy={shape.cy}
                  rx={shape.rx}
                  ry={shape.ry}
                  fill="none"
                  stroke={palette[shape.stroke]}
                  strokeWidth={shape.sw * PT_PCT}
                  transform={
                    shape.rot === undefined
                      ? undefined
                      : `rotate(${shape.rot} ${shape.cx} ${shape.cy})`
                  }
                />
              )
            case 'text':
              return null
          }
        })}
      </svg>
      {shapes.map((shape, index) =>
        shape.k === 'text' ? (
          <p
            key={shapeKey(shape, index)}
            className={cx(
              styles['text'],
              styles[shape.role],
              shape.kicker === true && styles['kicker'],
            )}
            style={
              {
                '--x': shape.x,
                '--y': shape.y,
                '--w': shape.w,
                '--h': shape.h,
                '--fs': fitSize(shape.text, shape, shape.size, shape.min),
                color: palette[shape.color],
                textAlign: shape.align,
                ...(shape.noBreak === true ? { whiteSpace: 'nowrap' } : {}),
              } as Vars
            }
          >
            {shape.text}
          </p>
        ) : null,
      )}
    </>
  )
}
