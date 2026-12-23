import { aimFor, aimStyle } from './bookGeometry'
import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { fitSize } from './bookGeometry'
import styles from './BookPageView.module.css'

/**
 * The covers and chapter openers the host may choose and no style draws by default (spec 49, PR 2), the way
 * `draw/typed.ts` draws them in the PDF: the giant title (`typeBig`), the school-notebook protector (`cahier`), the giant
 * hour (`hour`) and the colour tab (`tab`). The boxes are the PDF's, in millimetres of the 210 mm page.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>
type Box = { x: number; y: number; w: number; h: number }

const boxVars = (box: Box): Vars => ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h })
const at = (box: Box, size: number): Vars => ({ ...boxVars(box), '--fs': size })
/** A rectangle in millimetres of the 210 mm page, as percent of it. */
const mm = (x: number, y: number, w: number, h: number): Box => ({
  x: (x / 210) * 100,
  y: (y / 210) * 100,
  w: (w / 210) * 100,
  h: (h / 210) * 100,
})

const Hairline = ({
  x,
  y,
  w,
  accent = false,
}: {
  x: number
  y: number
  w: number
  accent?: boolean
}) => (
  <i
    className={cx(styles['hairline'], accent && styles['hairlineAccent'])}
    style={boxVars(mm(x, y, w, 0))}
  />
)

export function TypeBigCover({
  preview,
  photoUrl,
}: {
  readonly preview: BookPreviewDto
  readonly photoUrl: string
}) {
  const { cover, look } = preview
  // The preview always has a cover photograph (the PDF falls back to the full-height title without one).
  const title = mm(14, 14, 182, 124)
  const subtitleBox = mm(14, 176, 120, 16)
  return (
    <>
      <p
        className={cx(styles['text'], styles['title'], styles['left'])}
        style={at(title, fitSize(cover.title, title, 110, 14))}
      >
        {cover.title}
      </p>
      <Hairline x={14} y={168} w={28} accent />
      <img
        className={cx(styles['photo'], styles['outlined'])}
        style={{
          ...boxVars(mm(140, 146, 56, 37.3)),
          ...aimStyle(cover.photo, mm(140, 146, 56, 37.3), 1, aimFor(cover)),
        }}
        src={photoUrl}
        alt=""
        loading="lazy"
      />
      <p
        className={cx(styles['text'], styles['body'])}
        style={at(
          subtitleBox,
          fitSize(
            cover.subtitle,
            subtitleBox,
            Math.max(12, look.minBodySize),
            Math.max(9, look.minBodySize),
          ),
        )}
      >
        {cover.subtitle}
      </p>
    </>
  )
}

export function CahierCover({ preview }: { readonly preview: BookPreviewDto }) {
  const { cover, texts, look } = preview
  const words = texts.cahier
  const rows: readonly (readonly [string, string, number])[] = [
    [words.name, cover.title, 17],
    [words.subject, words.header, 15],
    [words.year, words.yearValue, 15],
  ]
  return (
    <>
      <i className={styles['flatColour']} />
      <p
        className={cx(styles['text'], styles['title'], styles['center'], styles['onAccent'])}
        style={at(mm(36, 34, 138, 20), fitSize(words.header, mm(36, 34, 138, 20), 20, 12))}
      >
        {words.header}
      </p>
      <i className={styles['card']} style={boxVars(mm(36, 64, 138, 92))} />
      {rows.map(([label, value, size], index) => {
        const top = 72 + index * 26
        const box = mm(71, top, 95, 18)
        return (
          <span key={label}>
            <p
              className={cx(styles['text'], styles['body'])}
              style={at(mm(44, top + 5, 24, 8), Math.max(11, look.minBodySize))}
            >
              {label}
            </p>
            <p
              className={cx(styles['text'], styles['title'])}
              style={at(box, fitSize(value, box, size, 11))}
            >
              {value}
            </p>
            <Hairline x={44} y={top + 19.5} w={122} />
          </span>
        )
      })}
      <p
        className={cx(styles['text'], styles['body'], styles['center'], styles['onAccent'])}
        style={at(
          mm(36, 166, 138, 12),
          fitSize(
            cover.subtitle,
            mm(36, 166, 138, 12),
            Math.max(10, look.minBodySize),
            Math.max(8, look.minBodySize),
          ),
        )}
      >
        {cover.subtitle}
      </p>
    </>
  )
}

export function HourOpener({
  preview,
  chapter,
}: {
  readonly preview: BookPreviewDto
  readonly chapter: BookPreviewDto['chapters'][number]
}) {
  const { look, texts } = preview
  const title = mm(14, 118, 182, 22)
  const subtitle = mm(14, 152, 182, 16)
  return (
    <>
      <p
        className={cx(styles['text'], styles['title'], styles['giant'])}
        style={at(mm(12, 14, 196, 96), 230)}
      >
        {chapter.hour}
        <span className={cx(styles['giantSuffix'], styles['accentText'])}>{texts.hourSuffix}</span>
      </p>
      <p
        className={cx(styles['text'], styles['title'])}
        style={at(title, fitSize(chapter.title, title, 40, 14))}
      >
        {chapter.title}
      </p>
      <Hairline x={14} y={146} w={28} accent />
      <p
        className={cx(styles['text'], styles['body'])}
        style={at(
          subtitle,
          fitSize(
            chapter.subtitle,
            subtitle,
            Math.max(11, look.minBodySize),
            Math.max(9, look.minBodySize),
          ),
        )}
      >
        {chapter.subtitle}
      </p>
    </>
  )
}

export function TabOpener({
  preview,
  chapter,
}: {
  readonly preview: BookPreviewDto
  readonly chapter: BookPreviewDto['chapters'][number]
}) {
  const { look } = preview
  const title = mm(30, 72, 160, 34)
  const subtitle = mm(30, 116, 160, 12)
  return (
    <>
      <p
        className={cx(
          styles['text'],
          styles['title'],
          styles['center'],
          styles['middle'],
          styles['tab'],
          styles['onAccent'],
        )}
        style={at(
          mm(0, 70, 14, 56),
          Math.max(12, Math.min(24, Math.floor(36 / (chapter.numeral.length * 0.65)))),
        )}
      >
        {chapter.numeral}
      </p>
      <p
        className={cx(styles['text'], styles['title'])}
        style={at(title, fitSize(chapter.title, title, 40, 14))}
      >
        {chapter.title}
      </p>
      <Hairline x={30} y={110} w={28} accent />
      <p
        className={cx(styles['text'], styles['body'])}
        style={at(
          subtitle,
          fitSize(
            chapter.subtitle,
            subtitle,
            Math.max(11, look.minBodySize),
            Math.max(9, look.minBodySize),
          ),
        )}
      >
        {chapter.subtitle}
      </p>
    </>
  )
}
