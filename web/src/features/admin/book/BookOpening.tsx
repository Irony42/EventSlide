import type { CSSProperties } from 'react'
import type { BookPreviewPageDto } from '../../../lib/api/dto'
import { cx } from '../../../design-system/classNames'
import { GlassSheet } from './BookNoir'
import { keepPunctuationWithWord } from './bookPunctuation'
import styles from './BookOpening.module.css'
import page from './BookPageView.module.css'

/**
 * The large chapter opening (spec 53, P18), as `draw/opening.ts` draws it in the PDF: the server says where its parts go,
 * its hours a line each and the credit of the facing photograph. Sizes are the domain's (`OPENING`), pinned by the tests.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>
type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const at = (box: Box, size: number): Vars => ({
  '--x': box.x,
  '--y': box.y,
  '--w': box.w,
  '--h': box.h,
  '--fs': size,
})

export function ChapterOpening({
  opening,
  numeral,
  title,
  glass,
}: {
  readonly opening: NonNullable<BookPreviewPageDto['opening']>
  readonly numeral: string
  readonly title: string
  /** Album noir's tracing paper. */
  readonly glass: boolean
}) {
  const { layout, meta, credit } = opening
  const italic = layout.italic === 'authors' ? page['authors'] : page['body']
  const ink = glass ? styles['glassInk'] : undefined
  const soft = glass ? styles['glassSoft'] : undefined
  return (
    <>
      {glass ? <GlassSheet /> : null}
      {layout.numeral === null ? null : (
        <p
          className={cx(page['text'], page['title'], styles['numeral'])}
          style={at(layout.numeral, 26)}
          data-fit-min="20"
        >
          {numeral}
        </p>
      )}
      <div className={styles['opening']} style={at(layout.title, 0)}>
        <p
          className={cx(page['text'], page['title'], styles['line'], styles['title'], ink)}
          style={{ '--fs': 77, '--h': layout.title.h } as Vars}
          data-fit-min="30"
        >
          {keepPunctuationWithWord(title)}
        </p>
        <p
          className={cx(page['text'], italic, styles['line'], styles['meta'], soft)}
          style={{ '--fs': 20 } as Vars}
          data-fit-min="13"
        >
          {meta.map((line, i) => (
            <span key={`${i}-${line}`} className={styles['metaLine']}>
              {line}
            </span>
          ))}
        </p>
      </div>
      {credit === null ? null : (
        <p
          className={cx(page['text'], italic, styles['credit'], soft)}
          style={at(layout.credit, 14)}
          data-fit-min="10"
        >
          {credit}
        </p>
      )}
    </>
  )
}
