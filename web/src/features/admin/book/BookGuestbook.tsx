import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto, BookPreviewPageDto } from '../../../lib/api/dto'
import { fitColumnsSize, fitSize } from './bookGeometry'
import styles from './BookGuestbook.module.css'
import pageStyles from './BookPageView.module.css'

type Vars = CSSProperties & Record<`--${string}`, string | number>
type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const boxVars = (box: Box, size?: number): Vars => ({
  '--x': box.x,
  '--y': box.y,
  '--w': box.w,
  '--h': box.h,
  ...(size === undefined ? {} : { '--fs': size }),
})

/** The pieces drawn around the text of a place, in percent of the page, as `draw/guestbookObjects.ts` draws them. */
const decor = (
  object: string,
  frame: Box,
  text: Box,
  author: Box,
  solo: boolean,
): { readonly className: string; readonly style: Vars }[] => {
  const mm = (value: number): number => value / 2.1
  const piece = (className: string, box: Box): { className: string; style: Vars } => ({
    className,
    style: boxVars(box),
  })
  switch (object) {
    case 'postcards': {
      const w = frame.w * 0.13
      const stamp = { x: frame.x + frame.w - mm(6) - w, y: frame.y + mm(6), w, h: w * 1.2 }
      const cx = stamp.x - mm(10)
      const cy = stamp.y + stamp.h / 2
      const divider = (text.x + text.w + author.x) / 2
      return [
        piece('divider', { x: divider, y: frame.y + mm(6), w: 0, h: frame.h - mm(12) }),
        piece('stamp', stamp),
        piece('postmark', { x: cx - mm(8), y: cy - mm(8), w: mm(16), h: mm(16) }),
        ...[0, 1, 2].map((i) =>
          piece('address', {
            x: author.x,
            y: author.y + author.h + mm(4) + i * mm(9),
            w: author.w,
            h: 0,
          }),
        ),
      ].filter((p) => (p.style['--y'] as number) < frame.y + frame.h - mm(3))
    }
    case 'letters':
      return [
        piece('crease', { x: frame.x, y: frame.y + frame.h / 3, w: frame.w, h: 0 }),
        piece('crease', { x: frame.x, y: frame.y + (frame.h * 2) / 3, w: frame.w, h: 0 }),
        piece('letterhead', {
          x: frame.x + frame.w / 2 - mm(7),
          y: frame.y + mm(7),
          w: mm(14),
          h: 0,
        }),
      ]
    case 'cards':
      return [piece('header', { x: frame.x, y: text.y - mm(3), w: frame.w, h: 0 })]
    case 'pencil': {
      const len = mm(solo ? 40 : 30)
      return [
        piece('margin', { x: text.x - mm(4), y: frame.y, w: 0, h: frame.h }),
        piece('pencil', {
          x: frame.x + frame.w - mm(8) - len,
          y: author.y + mm(2),
          w: len * 0.94,
          h: mm(4),
        }),
      ]
    }
    case 'back':
      return [
        piece('tape', { x: frame.x + mm(6), y: frame.y - mm(2.5), w: mm(16), h: mm(5) }),
        piece('tape', { x: frame.x + frame.w - mm(22), y: frame.y - mm(2.5), w: mm(16), h: mm(5) }),
        piece('under', { x: text.x, y: author.y + author.h + mm(1), w: text.w, h: 0 }),
      ]
    default:
      return []
  }
}

/**
 * The guest book drawn as an object (spec 49, PR 4): postcards, letter paper, columns, index cards, a pencil, the back of a
 * print. The places come from the server (`guestbookPlaces`, the domain's own boxes, the PDF's too); this only paints them.
 */
export function GuestbookObject({
  preview,
  page,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
}) {
  const object = preview.look.guestbook ?? 'plain'
  const places = page.guestbookPlaces ?? []
  const solo = page.messages.length <= 1
  const floor = preview.look.minBodySize
  const dark = preview.style === 'noir'
  const heading = (
    <>
      {page.firstMessages ? (
        <p
          className={cx(pageStyles['text'], pageStyles['title'], pageStyles['center'])}
          style={boxVars({ x: 7.1, y: 3.8, w: 85.8, h: 5.7 }, 14)}
        >
          {preview.texts.guestbook}
        </p>
      ) : null}
    </>
  )
  if (object === 'columns') {
    const place = places[0]
    if (place === undefined) return heading
    const paragraphs = page.messages.flatMap((message) => [
      ...message.text.split('\n').filter((line) => line.trim() !== ''),
      ...(message.author === null ? [] : [`— ${message.author}`]),
    ])
    const size = Math.max(fitColumnsSize(paragraphs, place.text, 11.5, floor), floor)
    return (
      <div className={styles['root']} data-object={object}>
        {heading}
        <div
          className={cx(pageStyles['text'], pageStyles['gzColumns'], pageStyles['gzTwo'])}
          style={boxVars(place.text, size)}
        >
          {page.messages.map((message, i) => (
            <div key={`${message.text}-${i}`} className={pageStyles['gzLetter']}>
              {message.text
                .split('\n')
                .filter((line) => line.trim() !== '')
                .map((line, j) => (
                  <p key={j} className={pageStyles['body']}>
                    {line}
                  </p>
                ))}
              {message.author === null ? null : (
                <p
                  className={cx(pageStyles['body'], pageStyles['gzName'])}
                >{`— ${message.author}`}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    )
  }
  return (
    <div className={styles['root']} data-object={object} data-dark={dark ? 'true' : undefined}>
      {heading}
      {page.messages.map((message, i) => {
        const place = places[i]
        if (place === undefined) return null
        return (
          <div key={`${message.text}-${i}`}>
            <div className={styles['sheet']} style={boxVars(place.frame)} />
            {decor(object, place.frame, place.text, place.author, solo).map((piece, j) => (
              <span
                key={j}
                className={cx(styles['piece'], styles[piece.className])}
                style={piece.style}
              />
            ))}
            <p
              className={cx(pageStyles['text'], pageStyles['body'], styles['message'])}
              style={boxVars(
                place.text,
                Math.max(fitSize(message.text, place.text, solo ? 15 : 12, floor), floor),
              )}
            >
              {message.text}
            </p>
            {message.author === null ? null : (
              <p
                className={cx(pageStyles['text'], pageStyles['authors'], styles['author'])}
                style={boxVars(
                  place.author,
                  Math.max(fitSize(message.author, place.author, 9, floor), floor),
                )}
              >
                {object === 'postcards' ? message.author : `— ${message.author}`}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}
