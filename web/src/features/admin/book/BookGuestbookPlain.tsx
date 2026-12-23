import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto, BookPreviewPageDto } from '../../../lib/api/dto'
import styles from './BookGuestbookPlain.module.css'
import pageStyles from './BookPageView.module.css'

type Vars = CSSProperties & Record<`--${string}`, string | number>
type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
type Layout = NonNullable<BookPreviewPageDto['guestbookPlain']>
type Text = NonNullable<Layout['heading']>
type Photo = NonNullable<Layout['photo']>

/** `box`, in percent of the page, as percent of the box it sits in (a taped note turns its words with it). */
const within = (box: Box, outer: Box | null): Box =>
  outer === null
    ? box
    : {
        x: ((box.x - outer.x) / outer.w) * 100,
        y: ((box.y - outer.y) / outer.h) * 100,
        w: (box.w / outer.w) * 100,
        h: (box.h / outer.h) * 100,
      }

const boxVars = (box: Box): Vars => ({
  '--x': box.x,
  '--y': box.y,
  '--w': box.w,
  '--h': box.h,
})

/** The size and the line the measurer found, so the browser stacks the lines as the PDF does. */
const textVars = (text: Text, outer: Box | null): Vars => ({
  ...boxVars(within(text.box, outer)),
  '--fs': text.size,
  '--lh': text.lineHeight / text.size,
})

/** The guest's photograph, in its own shape (nothing is cut), and the line that names it. */
function GuestPhoto({ photo, src }: { readonly photo: Photo; readonly src: string }) {
  const outer = photo.print?.frame ?? null
  const image = (
    <img className={styles['photo']} style={boxVars(within(photo.image, outer))} src={src} alt="" />
  )
  return (
    <>
      {photo.print === null ? (
        image
      ) : (
        <div
          className={styles['note']}
          style={{ ...boxVars(photo.print.frame), '--tilt': `${photo.print.tilt}deg` } as Vars}
        >
          <span className={styles['tape']} style={boxVars(within(photo.print.tape, outer))} />
          {image}
        </div>
      )}
      <p
        className={cx(pageStyles['text'], pageStyles['body'], styles['line'])}
        style={textVars(photo.caption, null)}
      >
        {photo.captionText}
      </p>
    </>
  )
}

/** Spec 53, P7: the plain guest book, painted where the domain's layout puts it (`draw/guestbookPlain.ts` draws the same). */
export function PlainGuestbook({
  preview,
  page,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
}) {
  const layout = page.guestbookPlain
  if (layout === undefined) return null
  const align = layout.align === 'center' ? pageStyles['center'] : undefined
  const line = (role: 'title' | 'body' | 'authors', extra?: string): string =>
    cx(pageStyles['text'], pageStyles[role], styles['line'], align, extra)
  return (
    <>
      {layout.heading === null ? null : (
        <p className={line('title')} style={textVars(layout.heading, null)}>
          {preview.texts.guestbook}
        </p>
      )}
      {layout.mark === null ? null : (
        <p className={line('title', pageStyles['accentText'])} style={textVars(layout.mark, null)}>
          “
        </p>
      )}
      {layout.photo === null || page.messagePhoto === undefined ? null : (
        <GuestPhoto photo={layout.photo} src={page.messagePhoto.displayUrl} />
      )}
      {layout.items.map((item, i) => {
        const message = page.messages[i]
        if (message === undefined) return null
        const note = item.note
        const outer = note?.frame ?? null
        const words = (
          <>
            {note === null ? null : (
              <span className={styles['tape']} style={boxVars(within(note.tape, outer))} />
            )}
            <p className={line('body')} style={textVars(item.text, outer)}>
              {message.text}
            </p>
            {item.author === null || message.author === null ? null : (
              <p
                className={line('authors', pageStyles['accentText'])}
                style={textVars(item.author, outer)}
              >
                {message.author}
              </p>
            )}
          </>
        )
        return note === null ? (
          <div key={`${message.text}-${i}`} className={styles['block']}>
            {words}
          </div>
        ) : (
          <div
            key={`${message.text}-${i}`}
            className={styles['note']}
            style={{ ...boxVars(note.frame), '--tilt': `${note.tilt}deg` } as Vars}
          >
            {words}
          </div>
        )
      })}
    </>
  )
}
