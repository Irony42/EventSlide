import { cx } from '../../../design-system/classNames'
import type {
  BookPreviewDto,
  BookPreviewLeadBoxDto,
  BookPreviewPageDto,
  BookPreviewPhotoDto,
} from '../../../lib/api/dto'
import { aimFor, fitSize, framedStyle, type Aim } from './bookGeometry'
import { Band, DoubleRule } from './BookGazette'
import { keepPunctuationWithWord } from './bookPunctuation'
import styles from './BookPageView.module.css'
import lead from './BookGazetteLead.module.css'

/**
 * A section's opening page of La Gazette (spec 53, P14), the way `draw/gazette.ts` draws it in the PDF: the band, the
 * headline, the facts, the lead photograph cropped into its white frame and the columns of words the book already shows.
 * The server places everything (`page.lead`, millimetres of the page); only the drawing is here.
 */

/** A rectangle in millimetres of the 210 mm page, as percent of it. */
const mm = (x: number, y: number, w: number, h: number) => ({
  x: (x / 210) * 100,
  y: (y / 210) * 100,
  w: (w / 210) * 100,
  h: (h / 210) * 100,
})

const box = (b: BookPreviewLeadBoxDto) => mm(b.x, b.y, b.w, b.h)

const boxStyle = (b: BookPreviewLeadBoxDto, size?: number) => {
  const { x, y, w, h } = box(b)
  return {
    '--x': x,
    '--y': y,
    '--w': w,
    '--h': h,
    ...(size === undefined ? {} : { '--fs': size }),
  } as React.CSSProperties
}

/** The print: cropped to its box, at the point the host aimed when there is one. */
function LeadPrint({
  photo,
  place,
  focal,
  border,
  url,
}: {
  /** The white border, in millimetres. */
  readonly border: number
  readonly photo: BookPreviewPhotoDto
  readonly place: BookPreviewLeadBoxDto
  readonly focal: Aim | null
  readonly url: string
}) {
  const frame = {
    x: place.x - border,
    y: place.y - border,
    w: place.w + 2 * border,
    h: place.h + 2 * border,
  }
  return (
    <div
      className={lead['frame']}
      style={{ ...boxStyle(frame), '--pad': (border / 210) * 100 } as React.CSSProperties}
      data-ornament="frame"
    >
      <img src={url} style={framedStyle(photo, box(place), focal)} alt="" loading="lazy" />
    </div>
  )
}

export function Bandeau({
  preview,
  page,
  quality,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
  readonly quality: 'thumb' | 'display'
}) {
  const chapter = preview.chapters[page.chapter ?? 0]
  const gazette = preview.gazette
  if (chapter === undefined || gazette === null || page.lead === null) return null
  const layout = page.lead
  const { headline, dek } = layout
  const brief = chapter.brief.join(' ')
  const photo = page.photos[0]
  const byline = layout.byline
  const caption = layout.caption
  return (
    <>
      <Band
        box={mm(12.6, 12.6, 184.8, 9)}
        left={`${gazette.name} · ${chapter.numeral}`}
        right={chapter.subtitle}
      />
      <DoubleRule box={mm(12.6, 24, 184.8, 2)} />
      <p
        className={cx(styles['text'], styles['title'])}
        style={boxStyle(headline, fitSize(chapter.title, box(headline), 40, 20))}
        data-fit-min="20"
      >
        {chapter.title}
      </p>
      <p
        className={cx(styles['text'], styles['gzDek'])}
        style={boxStyle(dek, fitSize(brief, box(dek), 11, 7.5))}
        data-fit-min="7.5"
      >
        {brief}
      </p>
      {photo === undefined || layout.photo === null ? null : (
        <LeadPrint
          photo={photo}
          place={layout.photo}
          border={layout.frame}
          focal={aimFor(page.slots[0] ?? {})}
          url={quality === 'thumb' ? photo.thumbUrl : photo.displayUrl}
        />
      )}
      {photo === undefined || byline === null ? null : (
        <p
          className={cx(styles['text'], styles['authors'], styles['center'], styles['nowrap'])}
          style={boxStyle(byline, fitSize(photo.byline, box(byline), 9, 6))}
          data-fit-min="6"
        >
          {photo.byline}
        </p>
      )}
      {photo?.caption == null || caption === null ? null : (
        <p
          className={cx(styles['text'], styles['gzDek'], styles['center'])}
          style={boxStyle(caption, layout.captionSize)}
          data-fit-min="8"
        >
          {keepPunctuationWithWord(photo.caption)}
        </p>
      )}
      {layout.columns === null ? null : (
        <div
          className={lead['columns']}
          style={
            {
              ...boxStyle(layout.columns),
              '--count': layout.columns.count,
              '--fs': layout.columns.size,
              '--signature-fs': layout.columns.signatureSize,
            } as React.CSSProperties
          }
          data-lead-columns=""
        >
          {Array.from({ length: layout.columns.count }, (_, column) => (
            <div key={column} className={lead['column']}>
              {layout.words
                .filter((word) => word.column === column)
                .map((word, i) => (
                  <div key={`${word.text}-${i}`} className={lead['word']}>
                    {word.text
                      .split('\n')
                      .filter((line) => line.trim() !== '')
                      .map((line, j) => (
                        <p key={j} className={styles['body']}>
                          {line}
                        </p>
                      ))}
                    {word.author === null ? null : (
                      <p className={cx(styles['authors'], lead['signature'])}>— {word.author}</p>
                    )}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
