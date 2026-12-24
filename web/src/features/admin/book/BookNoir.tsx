import type { CSSProperties, ReactNode } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto, BookPreviewPhotoDto } from '../../../lib/api/dto'
import {
  containBox,
  framedAspect,
  framedStyle,
  type Aim,
  cornerSizePt,
  cornersRotation,
  fitSize,
  ptPct,
  type SlotCaption,
  aimFor,
  aimStyle,
} from './bookGeometry'
import { keepPunctuationWithWord } from './bookPunctuation'
import styles from './BookPageView.module.css'

/**
 * Album noir in the preview (spec 46, 7.1), the way `draw/noir.ts` draws it in the PDF: photographs on
 * four corners with a white hairline, captions in gel pen, a cloth cover with the title in gilt, tracing
 * paper for the chapters. The fonts are the style's own when the app ships them, a serif and a hand
 * otherwise, which the preview's banner says.
 */

type Vars = CSSProperties & Record<`--${string}`, string | number>
type Box = { x: number; y: number; w: number; h: number }

const boxVars = (box: Box): Vars => ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h })
const at = (box: Box, size: number): Vars => ({ ...boxVars(box), '--fs': size })

const MM = (value: number): number => (value / 210) * 100

/** The four corners of a mount, inside a box whose own size is `cs` points. */
const Corners = ({ size }: { readonly size: number }) => (
  <>
    {['a', 'b', 'd', 'e'].map((place) => (
      <i
        key={place}
        className={cx(styles['corner'], styles[`corner-${place}`])}
        style={{ '--cs': size } as Vars}
      />
    ))}
  </>
)

/** A mount: the photograph in its box, a hairline, four corners, tilted by the photograph's hash. */
export function Mount({
  id,
  url,
  box,
  aim = {},
}: {
  readonly id: string
  readonly url: string
  readonly box: Box
  readonly aim?: CSSProperties
}) {
  const rotation = cornersRotation(id)
  return (
    <div
      className={styles['mount']}
      style={{ ...boxVars(box), '--rot': `${rotation}deg` } as Vars}
      data-mount=""
    >
      <img className={styles['mountPhoto']} style={aim} src={url} alt="" loading="lazy" />
      <Corners size={cornerSizePt(box)} />
    </div>
  )
}

export function NoirCover({
  preview,
  photoUrl,
}: {
  readonly preview: BookPreviewDto
  readonly photoUrl: string
}) {
  const { cover } = preview
  // A preview always has a cover photograph (the PDF's empty corners are for a book with none).
  const titleBox = { x: MM(20), y: MM(104), w: MM(170), h: MM(36) }
  const size = fitSize(cover.title, titleBox, 34, 14)
  const lineY = 146
  return (
    <>
      <i className={styles['cloth']} />
      <Mount
        id={cover.photo.id}
        url={photoUrl}
        box={{ x: MM(60), y: MM(40), w: MM(90), h: MM(60) }}
        aim={aimStyle(cover.photo, { w: MM(90), h: MM(60) }, 1, aimFor(cover))}
      />
      <p
        className={cx(
          styles['text'],
          styles['title'],
          styles['center'],
          styles['middle'],
          styles['gilt'],
        )}
        style={at(titleBox, size)}
      >
        {cover.title}
      </p>
      <i
        className={styles['giltRule']}
        style={boxVars({ x: 50 - MM(20), y: MM(lineY), w: MM(40), h: 0 })}
      />
      <p
        className={cx(
          styles['text'],
          styles['authors'],
          styles['center'],
          styles['italic'],
          styles['soft'],
        )}
        style={at({ x: MM(20), y: MM(lineY + 7), w: MM(170), h: MM(20) }, 12)}
      >
        {cover.subtitle}
      </p>
    </>
  )
}

/** The cloth behind the back cover (its text is drawn by the caller, in gilt). */
export const Cloth = () => <i className={styles['cloth']} />

/**
 * One photograph of a page on its corners, its caption in gel pen and its credit beneath. Mirrors
 * `drawCornerMount`: the room under the photograph is reserved, the photograph is contained whole.
 */
export function CornerPhoto({
  photo,
  slot,
  url,
}: {
  readonly photo: BookPreviewPhotoDto
  readonly slot: Box & { readonly caption: SlotCaption; readonly focal?: Aim | null }
  readonly url: string
}) {
  const large = slot.w >= 50
  const parts = [photo.authorLabel, photo.missionLabel].filter(
    (line): line is string => line !== null,
  )
  // One line on a large photograph; on a small one a line each, as the PDF's `drawCornerMount`.
  const credits = large && parts.length > 0 ? [parts.join('  ·  ')] : parts
  const captionSize = large ? 15 : 13
  const creditSize = large ? 12 : 8
  const creditH = credits.length * (creditSize + 5)
  const captionH = photo.caption === null ? 0 : (slot.caption.box?.h ?? 0)
  const gap = captionH + creditH === 0 ? 0 : 6
  const avail = { ...slot, h: slot.h - ptPct(captionH + creditH + gap) }
  const frame = containBox(avail, framedAspect(photo, slot.w / slot.h, slot.focal))
  const below = frame.y + frame.h + ptPct(2.83 + gap)
  const lines: ReactNode[] = []
  if (photo.caption !== null && captionH > 0) {
    lines.push(
      <p
        key="caption"
        className={cx(styles['text'], styles['caption'], styles['center'])}
        style={at({ x: slot.x, y: below, w: slot.w, h: ptPct(captionH) }, captionSize)}
        data-fit-min={large ? 13 : 10}
      >
        {keepPunctuationWithWord(photo.caption)}
      </p>,
    )
  }
  for (const [i, credit] of credits.entries()) {
    lines.push(
      <p
        key={credit}
        className={cx(
          styles['text'],
          styles['authors'],
          styles['center'],
          styles['soft'],
          styles['nowrap'],
        )}
        style={at(
          {
            x: slot.x,
            y: below + ptPct(captionH + i * (creditSize + 5)),
            w: slot.w,
            h: ptPct(creditSize + 5),
          },
          creditSize,
        )}
      >
        {credit}
      </p>,
    )
  }
  return (
    <>
      <Mount id={photo.id} url={url} box={frame} aim={framedStyle(photo, frame, slot.focal)} />
      {lines}
    </>
  )
}

/** The tracing paper of a chapter opening, and its frame. */
export const GlassSheet = () => (
  <>
    <i className={styles['glass']} />
    <i
      className={styles['glassFrame']}
      style={boxVars({ x: MM(12), y: MM(12), w: MM(186), h: MM(186) })}
    />
  </>
)

/** A chapter opener on tracing paper: the numeral large, the name, an accent rule, the hours and count. */
export function Glassine({
  numeral,
  title,
  subtitle,
}: {
  readonly numeral: string
  readonly title: string
  readonly subtitle: string
}) {
  return (
    <>
      <GlassSheet />
      <p
        className={cx(
          styles['text'],
          styles['title'],
          styles['center'],
          styles['middle'],
          styles['glassInk'],
        )}
        style={at({ x: MM(30), y: MM(28), w: MM(150), h: MM(60) }, 130)}
      >
        {numeral}
      </p>
      <p
        className={cx(
          styles['text'],
          styles['title'],
          styles['center'],
          styles['middle'],
          styles['glassInk'],
        )}
        style={at(
          { x: MM(30), y: MM(92), w: MM(150), h: MM(18) },
          fitSize(title, { w: MM(150), h: MM(18) }, 32, 14),
        )}
      >
        {title}
      </p>
      <i
        className={styles['glassRule']}
        style={boxVars({ x: MM(94), y: MM(113), w: MM(22), h: 0 })}
      />
      <p
        className={cx(
          styles['text'],
          styles['authors'],
          styles['center'],
          styles['italic'],
          styles['glassSoft'],
        )}
        style={at({ x: MM(30), y: MM(120), w: MM(150), h: MM(30) }, 12)}
      >
        {subtitle}
      </p>
    </>
  )
}
