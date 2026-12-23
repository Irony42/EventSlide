import type { CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type {
  BookPreviewDto,
  BookPreviewGazetteDto,
  BookPreviewPageDto,
  BookPreviewPhotoDto,
} from '../../../lib/api/dto'
import {
  NO_SLOT_CAPTION,
  containBox,
  framedAspect,
  framedStyle,
  type Aim,
  fitSize,
  ptPct,
  TRIM_PT,
  type SlotCaption,
} from './bookGeometry'
import styles from './BookPageView.module.css'

/**
 * La Gazette in the preview (spec 46, 7.3), the way `draw/gazette.ts` draws it in the PDF: a masthead front page, a
 * band and a headline for each section, photographs whole in a white frame with their credit line, the readers'
 * letters in two columns, the classifieds on the back, the masthead box at the end. Every line comes ready from the
 * server (`preview.gazette`, `chapters[].brief`): only the placing is here. The columns are CSS columns here
 * (pdfkit's in the PDF), which the preview's banner says.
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

/**
 * The width of a bold glyph as a share of its size, the widest the faces a browser may fall back on draw (a wide system
 * sans for digits and capitals, as on a machine without the web faces). An estimate too narrow clips the last word of a
 * band note, one too wide only shrinks it a half point.
 */
export const GLYPH_EM = 0.68

/** The size a one-line text keeps, shrunk until it fits the width (a browser cannot, as the PDF does, so the loop runs on an estimate). */
const lineSize = (text: string, widthPct: number, size: number, min: number): number => {
  const widthPt = (widthPct / 100) * TRIM_PT
  let current = size
  while (text.length * current * GLYPH_EM > widthPt && current > min) current -= 0.5
  return current
}

const DoubleRule = ({ box }: { readonly box: Box }) => (
  <i className={styles['gzDouble']} style={boxVars(box)} />
)

/** The share of a band the section name keeps when a note sits on its right: the note is the longer text (hours, a count). */
export const BAND_LEFT_SHARE = 0.55

/** A section band: the event's colour, the name of the section on the left and a note on the right. */
function Band({
  box,
  left,
  right,
}: {
  readonly box: Box
  readonly left: string
  readonly right: string | null
}) {
  const share = right === null ? 1 : BAND_LEFT_SHARE
  return (
    <div className={styles['gzBand']} style={boxVars(box)} data-band="">
      <span
        className={styles['gzBandText']}
        style={
          {
            '--fs': lineSize(left, box.w * share - ptPct(17), 11, 7),
            '--share': share * 100,
          } as Vars
        }
      >
        {left}
      </span>
      {right === null ? null : (
        <span
          className={cx(styles['gzBandText'], styles['right'])}
          style={
            {
              '--fs': lineSize(right, box.w * (1 - share) - ptPct(17), 11, 7),
              '--share': (1 - share) * 100,
            } as Vars
          }
        >
          {right}
        </span>
      )}
    </div>
  )
}

/**
 * A photograph whole in its white frame, the frame hugging it and centred in the slot, the credit line under the
 * frame and, on a large slot, the caption in italic under that.
 */
export function WhiteFramePhoto({
  photo,
  slot,
  url,
}: {
  readonly photo: BookPreviewPhotoDto
  readonly slot: Box & { readonly caption: SlotCaption; readonly focal?: Aim | null }
  readonly url: string
}) {
  const large = slot.w >= 50
  const pad = ptPct((large ? 1.6 : 1.1) * 2.835)
  const bylineH = large ? 14 : 10
  const captionH = photo.caption === null ? 0 : (slot.caption.box?.h ?? 0)
  const room = bylineH + 3 + (captionH > 0 ? captionH + 3 : 0)
  const avail = {
    x: slot.x + pad,
    y: slot.y + pad,
    w: slot.w - 2 * pad,
    h: Math.max(slot.h - ptPct(room) - 2 * pad, (6 / 210) * 100),
  }
  const shown = containBox(avail, framedAspect(photo, slot.w / slot.h, slot.focal))
  const frame = { x: shown.x - pad, y: shown.y - pad, w: shown.w + 2 * pad, h: shown.h + 2 * pad }
  const below = frame.y + frame.h + ptPct(3)
  const size = large ? 9 : 7
  return (
    <>
      <div
        className={styles['gzFrame']}
        style={{ ...boxVars(frame), '--pad': pad } as Vars}
        data-ornament="frame"
      >
        <img src={url} style={framedStyle(photo, shown, slot.focal)} alt="" loading="lazy" />
      </div>
      <p
        className={cx(styles['text'], styles['authors'], styles['center'], styles['nowrap'])}
        style={at(
          { x: slot.x, y: below, w: slot.w, h: ptPct(bylineH) },
          lineSize(photo.byline, slot.w, size, 6),
        )}
      >
        {photo.byline}
      </p>
      {captionH > 0 && photo.caption !== null ? (
        <p
          className={cx(styles['text'], styles['gzDek'], styles['center'])}
          style={at(
            { x: slot.x, y: below + ptPct(bylineH + 3), w: slot.w, h: ptPct(captionH) },
            fitSize(photo.caption, { w: slot.w, h: ptPct(captionH) }, 12.5, 8),
          )}
        >
          {photo.caption}
        </p>
      ) : null}
    </>
  )
}

/** The grid of sections at the foot of the front page: each one's name and its hours and count, four to a row. */
function SectionGrid({ preview, box }: { readonly preview: BookPreviewDto; readonly box: Box }) {
  return (
    <ol className={styles['gzGrid']} style={boxVars(box)}>
      {preview.chapters.slice(0, 8).map((chapter) => (
        <li key={chapter.index}>
          <span
            className={styles['authors']}
            data-fit-group="sections"
            data-fit-min="6.5"
          >{`${chapter.numeral} · ${chapter.title}`}</span>
          {/* Hours and count only, as on the PDF: a moment's place is too long for a cell. */}
          <span className={styles['body']} data-fit-group="sections" data-fit-min="6.5">
            {chapter.gridSubtitle ?? chapter.subtitle}
          </span>
        </li>
      ))}
    </ol>
  )
}

/** The front page: the nameplate between two ears, the headline, the standfirst, the photograph, the sections. */
export function MastheadCover({
  preview,
  photoUrl,
}: {
  readonly preview: BookPreviewDto
  readonly photoUrl: string
}) {
  const { gazette, cover } = preview
  if (gazette === null) return null
  const ear = (x: number, first: string, second: string) => (
    <div className={styles['gzEar']} style={boxVars(mm(x, 12, 38, 19))} data-ornament="ear">
      <span className={styles['authors']}>{first}</span>
      <span className={styles['authors']}>{second}</span>
    </div>
  )
  const lead = mm(15, 67, 180, 31)
  return (
    <>
      {ear(15, gazette.issue, gazette.edition)}
      {ear(157, gazette.photos, gazette.guests)}
      <p
        className={cx(styles['text'], styles['title'], styles['center'], styles['middle'])}
        style={at(mm(57, 8, 96, 26), lineSize(gazette.name, mm(57, 8, 96, 26).w, 54, 22))}
      >
        {gazette.name}
      </p>
      <DoubleRule box={mm(15, 36, 180, 2)} />
      <p
        className={cx(styles['text'], styles['authors'])}
        style={at(mm(15, 41, 180, 9), fitSize(cover.subtitle, mm(15, 41, 180, 9), 9, 6.5))}
      >
        {cover.subtitle}
      </p>
      {gazette.editions === null ? null : (
        <p
          className={cx(styles['text'], styles['body'], styles['nowrap'])}
          style={at(mm(15, 50.5, 180, 5), 9)}
        >
          {gazette.editions}
        </p>
      )}
      <i className={styles['gzHair']} style={boxVars(mm(15, 57, 180, 0.3))} />
      <Band box={mm(15, 59, 44, 6)} left={gazette.front} right={null} />
      <p
        className={cx(styles['text'], styles['title'])}
        style={at(lead, fitSize(cover.title, lead, 34, 16))}
      >
        {cover.title}
      </p>
      <p
        className={cx(styles['text'], styles['gzDek'])}
        style={at(mm(15, 99, 180, 13), fitSize(gazette.standfirst, mm(15, 99, 180, 13), 12.5, 8))}
      >
        {gazette.standfirst}
      </p>
      <WhiteFramePhoto
        photo={cover.photo}
        slot={{ ...mm(15, 113, 180, 64), caption: NO_SLOT_CAPTION, focal: cover.focal ?? null }}
        url={photoUrl}
      />
      <i className={styles['gzHair']} style={boxVars(mm(15, 178, 180, 0.3))} />
      <SectionGrid preview={preview} box={mm(15, 181, 180, 19)} />
    </>
  )
}

/** The back cover: the nameplate, "In this issue", the classified ads, the title and the mention. */
export function MastheadBack({ preview }: { readonly preview: BookPreviewDto }) {
  const { gazette } = preview
  if (gazette === null) return null
  const list = mm(15, 57, 180, 66)
  const step = Math.min(15, (list.h / 100 / Math.max(1, preview.contents.length)) * TRIM_PT)
  const size = Math.min(10.5, step * 0.62)
  return (
    <>
      <p
        className={cx(styles['text'], styles['title'], styles['center'], styles['middle'])}
        style={at(mm(15, 14, 180, 22), lineSize(gazette.name, mm(15, 14, 180, 22).w, 34, 16))}
      >
        {gazette.name}
      </p>
      <DoubleRule box={mm(15, 40, 180, 2)} />
      <p
        className={cx(styles['text'], styles['authors'], styles['nowrap'])}
        style={at(mm(15, 46, 120, 8), 14)}
      >
        {gazette.inIssue}
      </p>
      <ol
        className={cx(styles['text'], styles['contents'])}
        style={{ ...boxVars(list), '--step': step } as Vars}
      >
        {preview.contents.map((row) => (
          <li key={`${row.label}-${row.page}`} className={styles['row']}>
            <span className={styles['body']} style={{ '--fs': size } as Vars}>
              {row.label}
            </span>
            <i className={styles['leader']} />
            <span className={styles['authors']} style={{ '--fs': size } as Vars}>
              {row.page}
            </span>
          </li>
        ))}
      </ol>
      <i className={styles['gzClose']} style={boxVars(mm(15, 128, 180, 1.2))} />
      <p
        className={cx(styles['text'], styles['authors'], styles['nowrap'])}
        style={at(mm(15, 133, 180, 7), 11)}
      >
        {gazette.classifieds}
      </p>
      <div className={styles['gzAds']} style={boxVars(mm(15, 142, 180, 34))}>
        {gazette.ads.map((ad) => (
          <p
            key={ad}
            className={cx(styles['body'], styles['gzAd'])}
            data-ornament="ad"
            style={{ '--fs': 9.5 } as Vars}
          >
            {ad}
          </p>
        ))}
      </div>
      <p className={cx(styles['text'], styles['authors'])} style={at(mm(15, 182, 180, 6), 9)}>
        {preview.cover.title}
      </p>
      <p
        className={cx(styles['text'], styles['authors'], styles['center'], styles['faint'])}
        style={at(mm(25, 192, 160, 5), 8)}
      >
        {preview.texts.createdWith}
      </p>
    </>
  )
}

/** A section's opening page: the band, the headline, the lead photograph in its frame, the brief in three columns. */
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
  if (chapter === undefined || gazette === null) return null
  const headline = mm(12.6, 29, 184.8, 28)
  const lead = page.photos[0]
  const slot = page.slots[0]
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
        style={at(headline, fitSize(chapter.title, headline, 40, 20))}
      >
        {chapter.title}
      </p>
      {lead === undefined || slot === undefined ? null : (
        <WhiteFramePhoto photo={lead} slot={slot} url={urlOf(quality, lead)} />
      )}
      <div
        className={cx(styles['text'], styles['gzColumns'], styles['gzThree'])}
        style={at(mm(12.6, 152, 184.8, 44), 10)}
      >
        {chapter.brief.map((line) => (
          <p key={line} className={styles['body']}>
            {line}
          </p>
        ))}
      </div>
    </>
  )
}

/** The readers' letters: a band, then the guest book flowing in two columns, each message followed by its author. */
export function Letters({
  gazette,
  page,
}: {
  readonly gazette: BookPreviewGazetteDto
  readonly page: BookPreviewPageDto
}) {
  return (
    <>
      <Band
        box={mm(12.6, 12.6, 184.8, 9)}
        left={gazette.letters}
        right={page.firstMessages ? gazette.lettersCount : null}
      />
      <DoubleRule box={mm(12.6, 24, 184.8, 2)} />
      <div
        className={cx(styles['text'], styles['gzColumns'], styles['gzTwo'])}
        style={at(mm(12.6, 30, 184.8, 165), 10.5)}
      >
        {page.messages.map((message, i) => (
          <div key={`${message.text}-${i}`} className={styles['gzLetter']}>
            {message.text
              .split('\n')
              .filter((line) => line.trim() !== '')
              .map((line, j) => (
                <p key={j} className={styles['body']}>
                  {line}
                </p>
              ))}
            {message.author === null ? null : (
              <p className={cx(styles['body'], styles['gzName'])}>{`— ${message.author}`}</p>
            )}
          </div>
        ))}
      </div>
    </>
  )
}

/** The page before the last: the thanks, then the masthead box ("l'ours") in two columns. */
export function Ours({
  gazette,
  preview,
}: {
  readonly gazette: BookPreviewGazetteDto
  readonly preview: BookPreviewDto
}) {
  const { thanks } = preview
  const joined = thanks.names.map((p) => `${p.name} (${p.photoCount})`).join('  ·  ')
  const heading = mm(12.6, 30, 184.8, 30)
  const list = mm(12.6, 64, 184.8, 84)
  return (
    <>
      <Band box={mm(12.6, 12.6, 184.8, 9)} left={gazette.ours} right={null} />
      <DoubleRule box={mm(12.6, 24, 184.8, 2)} />
      <p
        className={cx(styles['text'], styles['title'])}
        style={at(heading, fitSize(thanks.heading, heading, 28, 14))}
      >
        {thanks.heading}
      </p>
      <p
        className={cx(styles['text'], styles['body'], styles['thanksList'], styles['gzLeft'])}
        style={at(
          list,
          fitSize(
            joined,
            list,
            Math.max(12, preview.look.minBodySize),
            Math.max(7, preview.look.minBodySize),
          ),
        )}
      >
        {joined}
      </p>
      <i className={styles['gzClose']} style={boxVars(mm(12.6, 156, 184.8, 1.2))} />
      <div
        className={cx(styles['text'], styles['gzColumns'], styles['gzTwo'])}
        style={at(mm(12.6, 162, 184.8, 30), 10.5)}
      >
        <p className={styles['body']}>{gazette.made}</p>
        <p className={styles['body']}>{gazette.circulation}</p>
      </div>
    </>
  )
}

/** The closing page's sign-off, in the headline face, under a double rule. */
export function Signoff({ gazette }: { readonly gazette: BookPreviewGazetteDto }) {
  const box = mm(15, 30, 180, 24)
  return (
    <>
      <p
        className={cx(styles['text'], styles['title'], styles['center'])}
        style={at(box, fitSize(gazette.signoff, box, 30, 16))}
      >
        {gazette.signoff}
      </p>
      <DoubleRule box={mm(60, 58, 90, 2)} />
    </>
  )
}
