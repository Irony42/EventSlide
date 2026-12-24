import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDayDto } from '../../../lib/api/dto/host'
import { aimStyle } from './bookGeometry'
import { RisoFilters } from './BookRiso'
import styles from './BookDayPage.module.css'
import page from './BookPageView.module.css'

type Vars = CSSProperties & Record<`--${string}`, number>
type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const vars = (box: Box): Vars => ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h })

/**
 * Spec 53, P10: a `contents` or `stats` page of the day's timeline. It decides nothing: `bookDayOf` chose the columns, the
 * photographs, the words and their places; the PDF draws the same value (`draw/day.ts`). `toned` is Riso's one ink.
 */
export function DayPage({
  day,
  toned,
}: {
  readonly day: BookPreviewDayDto
  readonly toned: boolean
}) {
  const image = (
    photo: BookPreviewDayDto['tiles'][number]['photo'],
    box: Box,
    className: string | undefined,
    key: string,
  ) => (
    <img
      key={key}
      className={cx(className, toned && styles['toned'])}
      style={{ ...vars(box), ...aimStyle(photo, box, 1, photo.focal ?? photo.autoFocal) }}
      src={photo.url}
      alt=""
      loading="lazy"
      decoding="async"
    />
  )
  return (
    <>
      {toned ? <RisoFilters /> : null}
      {day.photo === null
        ? null
        : image(day.photo, { x: 0, y: 0, w: 100, h: 100 }, styles['whole'], 'whole')}
      {day.rules.map((rule) => (
        <span
          key={`${rule.x}-${rule.y}`}
          className={cx(styles['rule'], rule.ink === 'accent' && styles['accentRule'])}
          style={vars({ ...rule, h: 0 })}
        />
      ))}
      {day.tiles.map((tile, i) => image(tile.photo, tile.box, styles['tile'], `tile-${i}`))}
      {day.texts.map((text, i) => (
        <p
          key={i}
          className={cx(
            page['text'],
            page[text.role],
            text.valign === 'middle' && page['middle'],
            text.ink === 'accent' && page['accentText'],
            styles['line'],
          )}
          style={{
            ...vars(text.box),
            ...({ '--fs': text.size } as Vars),
            textAlign: text.align === 'left' ? 'start' : text.align === 'right' ? 'end' : 'center',
            justifyContent: text.align === 'right' ? 'flex-end' : 'flex-start',
          }}
          data-fit-min={text.floor}
          data-day-text=""
        >
          {text.text}
        </p>
      ))}
    </>
  )
}
