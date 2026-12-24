import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto, BookPreviewPageDto, BookPreviewPhotoDto } from '../../../lib/api/dto'
import {
  aimStyle,
  containBox,
  framedAspect,
  framedStyle,
  type Aim,
  fitSize,
  polaroidRotation,
  ptPct,
  type SlotCaption,
  aimFor,
} from './bookGeometry'
import { frameCaptionSpan } from './bookPreviewMatch'
import { BookRollPerforations } from './BookRollPerforations'
import { keepPunctuationWithWord } from './bookPunctuation'
import styles from './BookPageView.module.css'

/**
 * Planche-contact in the preview (spec 46, 7.2), the way `draw/planche.ts` draws it in the PDF: a sheet of
 * film strips opens the chapter, the views circled in pencil are enlarged on the pages after it, a photograph
 * sits whole in a thin frame with its view number on a film chip. The pencil is a rotated ellipse here (the PDF
 * seeds a hand-drawn Bézier from the photograph's id), which the preview's banner says.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>
type Box = { x: number; y: number; w: number; h: number }

const boxVars = (box: Box): Vars => ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h })
const at = (box: Box, size: number): Vars => ({ ...boxVars(box), '--fs': size })
const MM = (value: number): number => (value / 210) * 100

const urlOf = (quality: 'thumb' | 'display', photo: BookPreviewPhotoDto): string =>
  quality === 'thumb' ? photo.thumbUrl : photo.displayUrl

export function ContactSheet({
  preview,
  page,
  quality,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
  readonly quality: 'thumb' | 'display'
}) {
  const circled = new Set(page.circled)
  const rows = Math.ceil(page.photos.length / 6)
  const [plateBox, nameBox, metaBox, noteBox] = page.boxes as [Box, Box, Box, Box]
  const chapter = preview.chapters[page.chapter ?? 0]
  return (
    <>
      {page.sheet === null ? null : (
        <>
          <p
            className={cx(styles['text'], styles['title'])}
            style={at(plateBox, fitSize(page.sheet.plate, plateBox, 24, 14))}
          >
            {page.sheet.plate}
          </p>
          <p
            className={cx(styles['text'], styles['authors'], styles['accentText'])}
            style={at(nameBox, fitSize(chapter?.title ?? '', nameBox, 17, 9))}
          >
            {chapter?.title}
          </p>
          <p
            className={cx(styles['text'], styles['authors'], styles['right'], styles['pre'])}
            style={at(metaBox, 12)}
          >
            {`${page.sheet.views}\n${page.sheet.hours}`}
          </p>
        </>
      )}
      {Array.from({ length: rows }, (_, row) => {
        const first = page.slots[row * 6]!
        return (
          <i
            key={row}
            className={styles['strip']}
            style={boxVars({ x: first.x - MM(4.25), y: first.y - MM(3), w: MM(171), h: MM(23.07) })}
            data-strip=""
          />
        )
      })}
      {page.photos.map((photo, i) => {
        const slot = page.slots[i]!
        return (
          <span key={photo.id}>
            <img
              className={styles['frame']}
              style={{ ...boxVars(slot), ...aimStyle(photo, slot, page.span, aimFor(slot)) }}
              src={urlOf(quality, photo)}
              alt=""
              loading="lazy"
            />
            <span
              className={cx(styles['text'], styles['authors'], styles['amber'])}
              style={at({ x: slot.x, y: slot.y + slot.h + MM(0.2), w: slot.w, h: MM(3.2) }, 6.5)}
            >
              {photo.selectionNumber}
            </span>
            {circled.has(photo.id) ? (
              <i
                className={styles['pencil']}
                style={
                  {
                    ...boxVars({
                      x: slot.x - MM(1.6),
                      y: slot.y - MM(1.1),
                      w: slot.w + MM(3.2),
                      h: slot.h + MM(2.2),
                    }),
                    '--rot': `${polaroidRotation(photo.id)}deg`,
                  } as Vars
                }
              />
            ) : null}
          </span>
        )
      })}
      {circled.size > 0 ? (
        <p className={cx(styles['text'], styles['body'], styles['soft'])} style={at(noteBox, 9)}>
          {preview.texts.circledNote}
        </p>
      ) : null}
    </>
  )
}

/** A photograph of a normal page: whole, thin frame, then the number on a film chip, the hour, the first name, the caption. */
export function FramePhoto({
  photo,
  slot,
  url,
  enlarged,
}: {
  readonly photo: BookPreviewPhotoDto
  readonly slot: Box & { readonly caption: SlotCaption; readonly focal?: Aim | null }
  readonly url: string
  readonly enlarged: boolean
}) {
  const large = slot.w >= 50
  const chipH = large ? 15 : 11
  const size = large ? 10 : 7.5
  const captionH = photo.caption === null ? 0 : (slot.caption.box?.h ?? 0)
  const room = chipH + 4 + captionH + (captionH > 0 ? 2 : 0)
  const avail = { ...slot, h: Math.max(slot.h - ptPct(room), MM(6)) }
  const frame = containBox(avail, framedAspect(photo, slot.w / slot.h, slot.focal))
  const top = frame.y + frame.h + ptPct(4)
  const label = `${photo.selectionNumber}${enlarged ? 'A' : ''}`
  const chipW = Math.max(chipH * 1.8, label.length * size * 0.7 + 8)
  const line = [photo.time, photo.author].filter(Boolean).join('  ')
  return (
    <>
      <img
        className={styles['frameFull']}
        style={{ ...boxVars(frame), ...framedStyle(photo, frame, slot.focal) }}
        src={url}
        alt=""
        loading="lazy"
      />
      <span
        className={cx(styles['text'], styles['authors'], styles['chip'], styles['center'])}
        style={at({ x: frame.x, y: top, w: ptPct(chipW), h: ptPct(chipH) }, size)}
      >
        {label}
      </span>
      <p
        className={cx(styles['text'], styles['authors'], styles['middleLeft'], styles['nowrap'])}
        style={at(
          {
            x: frame.x + ptPct(chipW + 6),
            y: top,
            w: Math.max(slot.w - ptPct(chipW + 6), 4),
            h: ptPct(chipH),
          },
          size,
        )}
      >
        {line}
      </p>
      {photo.caption === null || captionH === 0 ? null : (
        <p
          className={cx(styles['text'], styles['body'], styles['soft'])}
          style={at(
            {
              ...frameCaptionSpan(slot, frame.x, large),
              y: top + ptPct(chipH + 2),
              h: ptPct(captionH),
            },
            large ? 11 : 8,
          )}
        >
          {keepPunctuationWithWord(photo.caption)}
        </p>
      )}
    </>
  )
}

/** The head of a roll of film: three strips of four frames, the cover photograph in the first, the title in pencil. */
export function RollCover({
  preview,
  photoUrl,
}: {
  readonly preview: BookPreviewDto
  readonly photoUrl: string
}) {
  const { cover } = preview
  const titleBox = { x: MM(21), y: MM(142), w: MM(168), h: MM(34) }
  return (
    <>
      <i className={styles['film']} />
      {[0, 1, 2].map((row) => (
        <span key={row}>
          <i
            className={styles['strip']}
            style={boxVars({ x: MM(21), y: MM(22 + row * 38), w: MM(168), h: MM(34) })}
          />
          <BookRollPerforations
            style={boxVars({ x: MM(21), y: MM(22 + row * 38), w: MM(168), h: MM(34) })}
          />
          {[0, 1, 2, 3].map((column) => {
            const box = {
              x: MM(26 + column * 40),
              y: MM(22 + row * 38 + 5),
              w: MM(36),
              h: MM(24),
            }
            return row === 0 && column === 0 ? (
              <img
                key={column}
                className={styles['frame']}
                style={{ ...boxVars(box), ...aimStyle(cover.photo, box, 1, aimFor(cover)) }}
                src={photoUrl}
                alt=""
              />
            ) : (
              <i key={column} className={styles['emptyFrame']} style={boxVars(box)} />
            )
          })}
        </span>
      ))}
      <p
        className={cx(styles['text'], styles['title'], styles['onFilm'], styles['middleLeft'])}
        style={at(titleBox, fitSize(cover.title, titleBox, 36, 14))}
        data-fit-min="14"
      >
        {cover.title}
      </p>
      <p
        className={cx(styles['text'], styles['authors'], styles['holeInk'])}
        style={at({ x: MM(21), y: MM(178), w: MM(168), h: MM(14) }, 12)}
      >
        {cover.subtitle}
      </p>
    </>
  )
}
