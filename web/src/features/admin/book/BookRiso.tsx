import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto, BookPreviewPageDto, BookPreviewPhotoDto } from '../../../lib/api/dto'
import {
  aimStyle,
  containBox,
  fitSize,
  framedAspect,
  framedStyle,
  ptPct,
  type SlotCaption,
  aimFor,
} from './bookGeometry'
import { ThankedNames } from './BookEnding'
import { keepPunctuationWithWord } from './bookPunctuation'
import styles from './BookPageView.module.css'

/**
 * Riso in the preview (spec 46, 7.5), the way `draw/riso.ts` draws it in the PDF: two inks on warm paper, the fixed blue
 * and the event's colour, photographs in one tint (an SVG filter here, levels and a halftone in the PDF), a disc of the
 * second ink multiplied over them, titles printed twice with a small offset, giant outlined numbers. The disc and the
 * doubled titles multiply (`mix-blend-mode`) as the screen book does; a light colour prints without the overlap, as the
 * server says (`preview.riso.light`). The grain, the night-photograph curve and the printer's pre-merged file are not
 * drawn: the preview says it is a preview.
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

const urlOf = (quality: 'thumb' | 'display', photo: BookPreviewPhotoDto): string =>
  quality === 'thumb' ? photo.thumbUrl : photo.displayUrl

/** The title's size past which the offset shrinks, as the PDF does (`LONG_TITLE`, 28 characters). */
const LONG_TITLE = 28

/**
 * The last step of the tone filter: a level (0 to 0.92, the same in the three channels) becomes the blend from the blue
 * (shadows, level 0) to the paper (highlights), as `duotone` in `src/infrastructure/media/book/bookImages.ts` prints it:
 * each channel is `blue + (paper - blue) * level`, with the paper `#efeee8` and the blue `#2f4bb8` of `RISO_TOKENS`.
 * (Until 3.26.1 it was `paper - (paper - blue) * level`, a negative: dark glasses came out paper-white.)
 */
export const RISO_TONE_MATRIX = '0.753 0 0 0 0.184  0 0.639 0 0 0.294  0 0 0.188 0 0.722  0 0 0 1 0'

/** The matrix and curve that turn a photograph into the blue tint of the PDF, once for the whole page. */
export function RisoFilters() {
  return (
    <svg className={styles['rsFilters']} width="0" height="0" aria-hidden="true" focusable="false">
      <filter id="rs-tone" colorInterpolationFilters="sRGB">
        <feColorMatrix
          type="matrix"
          values="0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0.2126 0.7152 0.0722 0 0  0 0 0 1 0"
        />
        <feComponentTransfer>
          <feFuncR type="gamma" amplitude="0.92" exponent="0.95" offset="0" />
          <feFuncG type="gamma" amplitude="0.92" exponent="0.95" offset="0" />
          <feFuncB type="gamma" amplitude="0.92" exponent="0.95" offset="0" />
        </feComponentTransfer>
        <feColorMatrix type="matrix" values={RISO_TONE_MATRIX} />
      </filter>
    </svg>
  )
}

/** A title printed twice: the second ink under the blue, offset by a little, the overlap darker where they meet. */
export function DoubledTitle({
  text,
  box,
  big,
  small,
  knock = false,
}: {
  readonly text: string
  readonly box: Box
  readonly big: number
  readonly small: number
  readonly knock?: boolean
}) {
  const size = fitSize(text, box, text.length > LONG_TITLE ? small : big, 12)
  const offset = text.length > LONG_TITLE ? 0.6 : 1.2
  return (
    <div
      className={cx(styles['text'], styles['rsTitle'], knock && styles['rsKnock'])}
      style={{ ...at(box, size), '--off': offset } as Vars}
      data-ornament="doubled"
    >
      <span className={styles['rsSecond']} aria-hidden="true">
        {text}
      </span>
      <span className={styles['rsFirst']}>{text}</span>
    </div>
  )
}

/** A giant number, hollow: a thin line of the blue, over the flat colour. */
export function Outline({
  text,
  box,
  size,
  align,
  middle = false,
}: {
  readonly text: string
  readonly box: Box
  readonly size: number
  readonly align: 'center' | 'right'
  /** Centred in the height of its box, as the PDF places a figure. */
  readonly middle?: boolean
}) {
  return (
    <p
      className={cx(styles['text'], styles['rsOutline'], styles[align], middle && styles['middle'])}
      style={at(box, size)}
      aria-hidden="true"
    >
      {text}
    </p>
  )
}

/** The disc of the second ink, past the corner of a photograph. */
function Disc({ box, light }: { readonly box: Box; readonly light: boolean }) {
  return (
    <i
      className={cx(styles['rsDisc'], light && styles['rsDiscLight'])}
      style={boxVars(box)}
      data-ornament="disc"
    />
  )
}

/** A photograph in one tint. */
function ToneImage({
  url,
  box,
  fit,
  aim = {},
}: {
  readonly url: string
  readonly box: Box
  readonly fit: boolean
  readonly aim?: CSSProperties
}) {
  return (
    <img
      className={cx(styles['rsTone'], fit && styles['rsContain'])}
      style={{ ...boxVars(box), ...aim }}
      src={url}
      alt=""
      loading="lazy"
    />
  )
}

const RegMark = ({ x, y }: { readonly x: number; readonly y: number }) => (
  <i className={styles['rsReg']} style={boxVars(mm(x, y, 6, 6))} />
)

/** The first name and the hour, as `labelOf` of the PDF joins them. */
const labelOf = (photo: BookPreviewPhotoDto): string =>
  [photo.author, photo.time]
    .filter((part): part is string => part !== null && part !== '')
    .join(', ')

export function RisoCover({
  preview,
  photoUrl,
}: {
  readonly preview: BookPreviewDto
  readonly photoUrl: string
}) {
  const light = preview.riso?.light ?? false
  return (
    <>
      <RisoFilters />
      <ToneImage
        url={photoUrl}
        box={mm(0, 0, 210, 118)}
        fit={false}
        aim={aimStyle(preview.cover.photo, mm(0, 0, 210, 118), 1, aimFor(preview.cover))}
      />
      <Disc box={mm(146, -14, 76, 76)} light={light} />
      <DoubledTitle text={preview.cover.title} box={mm(14, 124, 182, 56)} big={52} small={28} />
      <p
        className={cx(styles['text'], styles['authors'], styles['left'])}
        style={at(mm(14, 183, 140, 14), 11)}
      >
        {preview.cover.subtitle}
      </p>
      <RegMark x={184} y={184} />
    </>
  )
}

export function RisoBack({
  preview,
  url = null,
  aim = {},
}: {
  readonly preview: BookPreviewDto
  /** The photograph of the back cover, when it has one, and where it is cropped. */
  readonly url?: string | null
  readonly aim?: CSSProperties
}) {
  const riso = preview.riso
  const back = preview.cover.back?.layout
  const date = back?.aside ?? mm(14, 84, 182, 20)
  return (
    <>
      <i className={styles['rsBlue']} />
      <p
        className={cx(styles['text'], styles['title'], styles['left'], styles['onPaper'])}
        style={at(mm(14, 14, 182, 66), fitSize(preview.cover.title, mm(14, 14, 182, 66), 34, 14))}
      >
        {preview.cover.title}
      </p>
      <p
        className={cx(styles['text'], styles['body'], styles['left'], styles['onPaper'])}
        style={at(date, 11)}
      >
        {preview.cover.subtitle}
      </p>
      {url === null || back === undefined ? null : (
        <>
          <RisoFilters />
          {/* The paper slip the PDF prints the photograph on. */}
          <i className={styles['rsSlip']} style={boxVars(back.photo)} />
          <ToneImage url={url} box={back.photo} fit={false} aim={aim} />
        </>
      )}
      {riso === null || riso.light ? null : (
        <>
          <div
            className={styles['rsStrip']}
            style={boxVars(mm(14, 150, 182, 40))}
            data-ornament="strip"
          >
            <i className={styles['rsSwatchBlue']} />
            <i className={styles['rsSwatchAccent']} />
            <i className={styles['rsSwatchBoth']} />
          </div>
          <p
            className={cx(styles['text'], styles['body'], styles['left'], styles['onPaper'])}
            style={at(mm(14, 196, 182, 6), 9)}
          >
            {riso.proof}
          </p>
        </>
      )}
    </>
  )
}

export function RisoTitle({ preview }: { readonly preview: BookPreviewDto }) {
  return (
    <>
      <RisoFilters />
      <Disc box={mm(150, 20, 40, 40)} light={preview.riso?.light ?? false} />
      <DoubledTitle text={preview.cover.title} box={mm(14, 66, 182, 70)} big={48} small={28} />
      <p
        className={cx(styles['text'], styles['authors'], styles['left'])}
        style={at(mm(14, 144, 182, 24), 12)}
      >
        {preview.cover.subtitle}
      </p>
    </>
  )
}

/** A chapter opens on the event's colour, flat, with its number hollow and its name printed twice. */
export function FlatOpener({
  preview,
  chapter,
}: {
  readonly preview: BookPreviewDto
  readonly chapter: BookPreviewDto['chapters'][number]
}) {
  const light = preview.riso?.light ?? false
  return (
    <>
      <i className={styles['rsFlat']} data-ornament="flat" />
      <Outline
        text={String(chapter.index + 1)}
        // The PDF's own box (`drawFlatOpener`): the figure ends above the title.
        box={mm(-6, 2, 230, 122)}
        size={430}
        align="center"
        middle
      />
      <DoubledTitle
        text={chapter.title}
        box={mm(14, 134, 182, 44)}
        big={56}
        small={38}
        knock={!light}
      />
      <p
        className={cx(styles['text'], styles['body'], styles['left'], styles['onAccent'])}
        style={at(mm(14, 184, 182, 10), 11)}
      >
        {chapter.subtitle}
      </p>
    </>
  )
}

/**
 * A photograph in one tint with its label under it. A lone photograph has the page to itself: its rank hollow behind it,
 * a disc past its corner. A `full` page bleeds, with a strip of paper for the label.
 */
export function RisoPhoto({
  preview,
  photo,
  slot,
  template,
  hero,
  contain,
  quality,
  focal = null,
  span = 1,
}: {
  readonly preview: BookPreviewDto
  readonly photo: BookPreviewPhotoDto
  readonly slot: Box & { readonly caption: SlotCaption }
  readonly template: string
  readonly hero: boolean
  readonly contain: boolean
  readonly quality: 'thumb' | 'display'
  /** The point the host aimed at (spec 47, 4.10), and the page widths of the box. */
  readonly focal?: { readonly x: number; readonly y: number } | null
  readonly span?: number
}) {
  const light = preview.riso?.light ?? false
  const url = urlOf(quality, photo)
  if (template === 'full') {
    const strip = ptPct((14 / 25.4) * 72)
    return (
      <>
        <RisoFilters />
        <ToneImage
          url={url}
          box={{ x: 0, y: 0, w: 100, h: 100 - strip }}
          fit={false}
          aim={aimStyle(photo, { w: 100, h: 100 - strip }, span, focal)}
        />
        <p
          className={cx(styles['text'], styles['authors'], styles['left'], styles['nowrap'])}
          style={at(
            {
              x: (14 / 210) * 100,
              y: 100 - strip + ptPct(3.5 * 2.835),
              w: (150 / 210) * 100,
              h: ptPct(8 * 2.835),
            },
            11,
          )}
        >
          {labelOf(photo)}
        </p>
      </>
    )
  }
  const size = hero ? 11 : 7.5
  const caption = slot.caption.room
  const captionBox = slot.caption.box
  const band = ptPct(size * 1.25 + 5 + caption)
  const area = { x: slot.x, y: slot.y, w: slot.w, h: Math.max(slot.h - band, (6 / 210) * 100) }
  const shown = contain ? containBox(area, framedAspect(photo, slot.w / slot.h, focal)) : area
  const big = hero && template === 'single'
  const discBox = big ? discOf(shown) : null
  return (
    <>
      <RisoFilters />
      {big ? (
        <Outline
          text={String(photo.photoNumber)}
          box={mm(60, 98, 140, 100)}
          size={250}
          align="right"
        />
      ) : null}
      <ToneImage
        url={url}
        box={shown}
        fit={false}
        aim={contain ? framedStyle(photo, shown, focal) : aimStyle(photo, shown, span, focal)}
      />
      {discBox === null ? null : <Disc box={discBox} light={light} />}
      {captionBox !== null && photo.caption !== null ? (
        <p
          className={cx(styles['text'], styles['title'], styles['left'])}
          style={at(
            { x: shown.x, y: shown.y + shown.h + ptPct(4), w: shown.w, h: ptPct(captionBox.h) },
            fitSize(photo.caption, { w: shown.w, h: ptPct(captionBox.h) }, 18, 9),
          )}
        >
          {keepPunctuationWithWord(photo.caption)}
        </p>
      ) : null}
      <p
        className={cx(styles['text'], styles['authors'], styles['left'], styles['nowrap'])}
        style={at(
          {
            x: shown.x,
            y: shown.y + shown.h + ptPct(4 + caption),
            w: shown.w,
            h: ptPct(size * 1.25 + 1),
          },
          size,
        )}
      >
        {labelOf(photo)}
      </p>
    </>
  )
}

/** The disc of a lone photograph: 0.42 of its short side across, its centre past the bottom-right corner (`discOf` of the domain). */
const discOf = (box: Box): Box => {
  const sidePt = Math.min(box.w, box.h) // percent of the page, both axes being the page's
  const d = 0.42 * sidePt
  const cx = box.x + box.w + 0.13 * d
  const cy = box.y + box.h + 0.13 * d
  return { x: cx - d / 2, y: cy - d / 2, w: d, h: d }
}

export function RisoThanks({
  preview,
  page,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
}) {
  void page
  return (
    <>
      <DoubledTitle
        text={preview.riso?.thanks ?? ''}
        box={mm(14, 18, 182, 60)}
        big={78}
        small={40}
      />
      <p
        className={cx(styles['text'], styles['authors'], styles['left'])}
        style={at(mm(14, 96, 182, 14), 12)}
      >
        {preview.thanks.heading}
      </p>
      <ThankedNames preview={preview} />
    </>
  )
}

export function RisoEnd({ preview }: { readonly preview: BookPreviewDto }) {
  const endNote = preview.endNote ?? null
  const body = Math.max(7, preview.look.minBodySize)
  return (
    <>
      <DoubledTitle text={preview.riso?.bye ?? ''} box={mm(14, 52, 182, 44)} big={40} small={24} />
      {/* The host's line takes the room under the goodbye; the notes move down to leave it, as in the PDF. */}
      {endNote === null ? null : (
        <p
          className={cx(styles['text'], styles['body'], styles['left'], styles['pre'])}
          style={at(endNote.box, fitSize(endNote.text, endNote.box, Math.max(11, body), body))}
        >
          {endNote.text}
        </p>
      )}
      <p
        className={cx(styles['text'], styles['body'], styles['left'], styles['notes'])}
        style={at(endNote === null ? mm(14, 110, 182, 60) : mm(14, 130, 182, 44), 11)}
      >
        {preview.closingNotes.map((note) => (
          <span key={note}>{note}</span>
        ))}
      </p>
      <p
        className={cx(styles['text'], styles['authors'], styles['left'], styles['faint'])}
        style={at(mm(14, 184, 160, 8), 8)}
      >
        {preview.texts.createdWith}
      </p>
    </>
  )
}
