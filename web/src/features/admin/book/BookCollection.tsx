import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto, BookPreviewPageDto, BookPreviewPhotoDto } from '../../../lib/api/dto'
import {
  FAVOURITE_MIN_HEARTS,
  NO_SLOT_CAPTION,
  framedAspect,
  framedStyle,
  type Aim,
  fitSize,
  ptPct,
  stickerFrame,
  stickerTilt,
  type SlotCaption,
} from './bookGeometry'
import styles from './BookPageView.module.css'

/**
 * Collection in the preview (spec 46, 7.4), the way `draw/collection.ts` draws it in the PDF: every photograph
 * is a white sticker a hair crooked, with the yellow pastille of its real number, the first name and the hour
 * under it; a case the selection left out is a pale square with its number.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>
type Box = { x: number; y: number; w: number; h: number }

const boxVars = (box: Box): Vars => ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h })
const at = (box: Box, size: number): Vars => ({ ...boxVars(box), '--fs': size })
const MM = (value: number): number => (value / 210) * 100
/** The navy band of the flat cover: the last 24 mm of the sheet, where the PDF draws it (`drawFlatCover`). */
const FLAT_BAND = { x: 0, y: MM(186), w: 100, h: MM(24) }
const SUBTITLE_BOX = { x: MM(16), y: MM(188), w: MM(178), h: MM(10) }
const pad3 = (n: number): string => String(n).padStart(3, '0')

export function StickerPhoto({
  photo,
  slot,
  url,
  hero,
  loved,
}: {
  readonly photo: BookPreviewPhotoDto
  readonly slot: Box & { readonly caption: SlotCaption; readonly focal?: Aim | null }
  readonly url: string
  readonly hero: boolean
  readonly loved: boolean
}) {
  const { frame, photo: inner } = stickerFrame(
    slot,
    framedAspect(photo, slot.w / slot.h, slot.focal),
    hero,
    slot.caption.room,
  )
  const size = hero ? 11 : 7.5
  const label = [photo.author, photo.time].filter(Boolean).join('  ')
  return (
    <>
      <div
        className={cx(styles['sticker'], loved && styles['silver'])}
        style={{ ...boxVars(frame), '--rot': `${stickerTilt(photo.id)}deg` } as Vars}
        data-sticker=""
      >
        <img
          className={styles['stickerPhoto']}
          style={
            {
              '--px': ((inner.x - frame.x) / frame.w) * 100,
              '--py': ((inner.y - frame.y) / frame.h) * 100,
              '--pw': (inner.w / frame.w) * 100,
              '--ph': (inner.h / frame.h) * 100,
              ...framedStyle(photo, inner, slot.focal),
            } as Vars
          }
          src={url}
          alt=""
          loading="lazy"
        />
        <span
          className={cx(styles['stickerLabel'], styles['authors'])}
          style={{ '--fs': size } as Vars}
        >
          {label}
        </span>
        <span
          className={cx(styles['pastille'], styles['title'])}
          style={
            { '--fs': hero ? 16 : 9, '--pw-mm': hero ? 17 : 10.5, '--ph-mm': hero ? 8 : 5 } as Vars
          }
        >
          {pad3(photo.photoNumber)}
        </span>
      </div>
      {photo.caption !== null && slot.caption.box !== null ? (
        <p
          className={cx(styles['text'], styles['body'], styles['center'])}
          style={at(
            {
              x: slot.x,
              y: frame.y + frame.h + ptPct(slot.caption.room - slot.caption.box.h),
              w: slot.w,
              h: ptPct(slot.caption.box.h),
            },
            11,
          )}
        >
          {photo.caption}
        </p>
      ) : null}
    </>
  )
}

export function StickerPage({
  preview,
  page,
  quality,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
  readonly quality: 'thumb' | 'display'
}) {
  const heading = page.boxes[0]!
  return (
    <>
      {page.stickerRange === null ? null : (
        <p
          className={cx(styles['text'], styles['title'])}
          style={at(heading, fitSize(page.stickerRange, heading, 22, 12))}
        >
          {page.stickerRange}
        </p>
      )}
      {page.photos.map((photo, i) => (
        <StickerPhoto
          key={photo.id}
          photo={photo}
          slot={page.slots[i]!}
          url={quality === 'thumb' ? photo.thumbUrl : photo.displayUrl}
          hero={false}
          loved={photo.hearts >= FAVOURITE_MIN_HEARTS}
        />
      ))}
      {page.empties.map((empty) => (
        <div
          key={empty.number}
          className={styles['emptyCase']}
          style={boxVars(empty)}
          data-empty-case=""
        >
          <span className={styles['title']} style={{ '--fs': 20 } as Vars}>
            {pad3(empty.number)}
          </span>
          <span className={styles['body']} style={{ '--fs': 8 } as Vars}>
            {preview.texts.emptyCase}
          </span>
        </div>
      ))}
    </>
  )
}

/** A series opens on a band of the event's colour. */
export function Series({
  preview,
  index,
}: {
  readonly preview: BookPreviewDto
  readonly index: number
}) {
  const chapter = preview.chapters[index]
  if (chapter === undefined) return null
  const nameBox = { x: MM(14), y: MM(30), w: MM(182), h: MM(54) }
  const title = chapter.title.toUpperCase()
  return (
    <>
      <i className={styles['collectionBand']} style={{ '--h': 47.6 } as Vars} />
      <p
        className={cx(styles['text'], styles['title'], styles['onAccent'])}
        style={at({ x: MM(14), y: MM(14), w: MM(150), h: MM(12) }, 20)}
      >
        {chapter.series}
      </p>
      <p
        className={cx(styles['text'], styles['title'], styles['onAccent'], styles['middle'])}
        style={at(nameBox, fitSize(title, nameBox, 60, 20))}
      >
        {title}
      </p>
      <p
        className={cx(styles['text'], styles['authors'])}
        style={at({ x: MM(14), y: MM(112), w: MM(182), h: MM(12) }, 12)}
      >
        {chapter.subtitle}
      </p>
      <p
        className={cx(styles['text'], styles['body'])}
        style={at({ x: MM(14), y: MM(132), w: MM(182), h: MM(10) }, 11)}
      >
        {chapter.stickers}
      </p>
    </>
  )
}

/** The cover: flat colour, the title huge, the sticker of the cover photograph, a navy band under. */
export function FlatCover({
  preview,
  photoUrl,
}: {
  readonly preview: BookPreviewDto
  readonly photoUrl: string
}) {
  const { cover } = preview
  const titleBox = { x: MM(16), y: MM(16), w: MM(120), h: MM(60) }
  const title = cover.title.toUpperCase()
  return (
    <>
      <i className={styles['flatColour']} />
      <i className={styles['silverEdge']} />
      <i className={styles['navyBand']} style={boxVars(FLAT_BAND)} data-band="" />
      <p
        className={cx(styles['text'], styles['title'], styles['onAccent'])}
        style={at(titleBox, fitSize(title, titleBox, 60, 20))}
      >
        {title}
      </p>
      <StickerPhoto
        photo={cover.photo}
        slot={{
          x: MM(78),
          y: MM(84),
          w: MM(112),
          h: MM(92),
          caption: NO_SLOT_CAPTION,
          focal: cover.focal ?? null,
        }}
        url={photoUrl}
        hero
        loved={false}
      />
      <p
        className={cx(styles['text'], styles['authors'], styles['white'])}
        style={at(SUBTITLE_BOX, 11)}
        data-subtitle=""
      >
        {cover.subtitle}
      </p>
    </>
  )
}

/** The tally: "Collection complete", a bar of what is stuck, then the thanks. */
export function Completion({ preview }: { readonly preview: BookPreviewDto }) {
  const { completion, thanks, texts } = preview
  const outOf = completion.holes ? completion.total : completion.kept
  const share = outOf === 0 ? 0 : (completion.kept / outOf) * 100
  const joined = thanks.names.map((p) => `${p.name} (${p.photoCount})`).join('  ·  ')
  const list = { x: 13, y: 45, w: 74, h: 44 }
  return (
    <>
      <p
        className={cx(styles['text'], styles['title'])}
        style={at({ x: 7, y: 6, w: 86, h: 12 }, 34)}
      >
        {texts.collectionComplete.toUpperCase()}
      </p>
      <i className={styles['track']} style={boxVars({ x: 7, y: 21, w: 66, h: 9 })} data-track="" />
      <i
        className={styles['trackFill']}
        style={boxVars({ x: 7, y: 21, w: (66 * share) / 100, h: 9 })}
      />
      <p
        className={cx(styles['text'], styles['title'], styles['middle'], styles['navyText'])}
        style={at({ x: 75, y: 21, w: 18, h: 9 }, 22)}
        data-tally=""
      >
        {`${completion.kept} / ${outOf}`}
      </p>
      <p
        className={cx(styles['text'], styles['title'], styles['center'])}
        style={at({ x: 15, y: 36, w: 70, h: 6 }, 18)}
      >
        {thanks.heading}
      </p>
      <p
        className={cx(styles['text'], styles['body'], styles['center'])}
        style={at(list, fitSize(joined, list, 12, 9))}
      >
        {joined}
      </p>
    </>
  )
}
