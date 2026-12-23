import { useRef, type CSSProperties, type ReactNode } from 'react'
import { cx } from '../../../design-system/classNames'
import type {
  BookPreviewDto,
  BookPreviewHourFootDto,
  BookPreviewPageDto,
  BookPreviewPhotoDto,
} from '../../../lib/api/dto'
import {
  containBox,
  framedAspect,
  framedStyle,
  FAVOURITE_MIN_HEARTS,
  fitSize,
  aimStyle,
  aimFor,
  RISO_WIDE_CAPTION,
  RISO_WIDE_H,
  polaroidFrame,
  polaroidRotation,
  ptPct,
  TRIM_PT,
  usedPct,
} from './bookGeometry'
import {
  POLAROID_MISSION,
  polaroidBandLines,
  polaroidNameLine,
  settlePolaroidName,
} from './bookPreviewMatch'
import { useBookTextFit } from './useBookTextFit'
import { Curve } from './BookCurve'
import { GuestbookObject } from './BookGuestbook'
import { PlainGuestbook } from './BookGuestbookPlain'
import { Completion, FlatCover, Series, StickerPage, StickerPhoto } from './BookCollection'
import { Letters, MastheadBack, MastheadCover, Ours, Signoff, WhiteFramePhoto } from './BookGazette'
import { Bandeau } from './BookGazetteLead'
import {
  FlatOpener,
  RisoBack,
  RisoCover,
  RisoEnd,
  RisoPhoto,
  RisoThanks,
  RisoTitle,
} from './BookRiso'
import { ContactSheet, FramePhoto, RollCover } from './BookPlanche'
import { ClosingPage, ThankedNames } from './BookEnding'
import { Cloth, CornerPhoto, Glassine, Mount, NoirCover } from './BookNoir'
import { BackTitle, DesignedCover } from './BookCoverDesign'
import { CahierCover, HourOpener, TabOpener, TypeBigCover } from './BookTyped'
import { Endpaper } from './BookEndpapers'
import { Folio } from './BookFolio'
import { BookPageEdit, type PageEdit } from './BookPageEdit'
import type { Sheet } from './bookSpreads'
import styles from './BookPageView.module.css'

/**
 * One face of the book, drawn in HTML and CSS the way `drawBook.ts` draws it in the PDF.
 *
 * It decides nothing: the server's plan says which template a page is, which photographs it holds,
 * where each sits in this style (`slots`), where the texts go (`boxes`) and every word that is printed
 * (the book's own language included). This file only puts them there, in the PDF's proportions: the
 * page is a container, a point of the PDF is `100cqw / 595.28`, so everything scales with the page,
 * from the big spread to the thumbnail of the strip.
 *
 * A browser cannot shrink a title to fit a box as the PDF does, so `fitSize` runs the same loop on an
 * estimate of the glyphs' width. Souvenir's kraft texture is a flat tone here, and Magazine's body
 * face (Inter) is the system sans: the app ships neither, and the preview says it is a preview.
 */

export interface BookPageViewProps {
  readonly preview: BookPreviewDto
  readonly sheet: Sheet
  /** `thumb` for the strip's miniatures, `display` for the open spread. */
  readonly quality: 'thumb' | 'display'
  /** The host's draft: the places of the photographs, touchable. Absent in every read-only view. */
  readonly edit?: PageEdit | undefined
  /** A text of this face does not fit its place: the face is framed in red (never clipped, never hidden). */
  readonly overflow?: boolean | undefined
}

type Vars = CSSProperties & Record<`--${string}`, string | number>

const pt = (size: number): Vars => ({ '--fs': size })

const boxVars = (box: { x: number; y: number; w: number; h: number }): Vars => ({
  '--x': box.x,
  '--y': box.y,
  '--w': box.w,
  '--h': box.h,
})

const at = (box: { x: number; y: number; w: number; h: number }, size?: number): Vars => ({
  ...boxVars(box),
  ...(size === undefined ? {} : pt(size)),
})

/** The chapter's text box of a chapter opening: the template's own, which a `wide` page borrows. */
const CHAPTER_BOX = { x: 20, y: 34, w: 60, h: 32 }

interface Context {
  readonly preview: BookPreviewDto
  readonly quality: 'thumb' | 'display'
}

const urlOf = (context: Context, photo: BookPreviewPhotoDto): string =>
  context.quality === 'thumb' ? photo.thumbUrl : photo.displayUrl

export function BookPageView({ preview, sheet, quality, edit, overflow }: BookPageViewProps) {
  const context: Context = { preview, quality }
  const face = useRef<HTMLDivElement>(null)
  useBookTextFit(face, quality === 'thumb')
  const colours: Vars = {
    '--bk-paper': preview.colours.paper,
    '--bk-ink': preview.colours.ink,
    '--bk-accent': preview.colours.accent,
    '--bk-accent-text': preview.colours.accentText,
    '--bk-accent-strong': preview.colours.accentStrong,
    '--bk-accent-on-glass': preview.colours.accentOnGlass,
    '--bk-accent-on-film': preview.colours.accentOnFilm,
    '--bk-accent-ink': preview.colours.accentInk,
    ...(preview.riso === null ? {} : { '--bk-overlap': preview.riso.overlap }),
  }
  return (
    <div
      ref={face}
      className={cx(styles['sheet'], styles[preview.style])}
      style={colours}
      data-book-page=""
      data-overflow={overflow === true ? 'true' : undefined}
      data-kind={sheet.kind === 'page' ? sheet.page.template : sheet.kind}
    >
      <div className={styles['in']}>
        {content(context, sheet)}
        {overflow === true ? <span className={styles['overflowFrame']} aria-hidden="true" /> : null}
        {edit !== undefined && sheet.kind === 'page' ? (
          <BookPageEdit page={sheet.page} half={sheet.half} edit={edit} />
        ) : null}
      </div>
    </div>
  )
}

const content = (context: Context, sheet: Sheet): ReactNode => {
  switch (sheet.kind) {
    case 'cover':
      return <Cover context={context} />
    case 'back':
      return <BackCover context={context} />
    case 'inside':
    case 'blank':
      return null
    case 'page':
      return (
        <>
          <PlanPage context={context} page={sheet.page} half={sheet.half} />
          {sheet.page.hourFoot == null ? null : <HourFoot foot={sheet.page.hourFoot} />}
          {sheet.page.folio == null ? null : <Folio folio={sheet.page.folio} />}
        </>
      )
  }
}

/** Spec 49, PR 5: the hour of the page's first photograph, in its foot (the PDF's, set by the server). */
function HourFoot({ foot }: { readonly foot: BookPreviewHourFootDto }) {
  return (
    <p
      className={cx(styles['text'], styles['body'], foot.kicker && styles['kicker'])}
      style={
        {
          ...at(foot.box, foot.size),
          color: foot.color,
          textAlign: foot.align,
          whiteSpace: 'nowrap',
        } as Vars
      }
    >
      {foot.text}
    </p>
  )
}

// ------------------------------------------------------------------ covers --

/** The photograph of the back cover, where the server says, mounted the way the style mounts its photographs. */
function BackPhoto({
  context,
  back,
}: {
  readonly context: Context
  readonly back: NonNullable<BookPreviewDto['cover']['back']>
}) {
  const { look } = context.preview
  const { photo } = back
  const box = back.layout.photo
  const aim = aimStyle(photo, box, 1, aimFor(photo))
  if (look.mount === 'corners')
    return <Mount id={photo.id} url={urlOf(context, photo)} box={box} aim={aim} />
  // A Polaroid holds its photograph whole: only the host's own crop applies to it.
  if (look.mount === 'polaroid')
    return (
      <PolaroidPhoto
        context={context}
        photo={photo}
        slot={box}
        caption={null}
        mission={null}
        focal={photo.focal ?? null}
      />
    )
  return (
    <img
      className={styles['photo']}
      style={{ ...boxVars(box), ...aim }}
      src={urlOf(context, photo)}
      alt=""
      loading="lazy"
    />
  )
}

/** The short rule under a title: `share` of the box's width, centred, `y` percent down the page. */
const Rule = ({
  box,
  share,
  y,
  gilt = false,
}: {
  box: { x: number; w: number }
  share: number
  y: number
  gilt?: boolean
}) => (
  <i
    className={cx(styles['rule'], gilt && styles['giltLine'])}
    style={{ '--x': box.x + (box.w * (1 - share)) / 2, '--w': box.w * share, '--y': y } as Vars}
  />
)

function Cover({ context }: { readonly context: Context }) {
  const { preview } = context
  const { cover, look } = preview
  const photo = cover.photo
  if (cover.front !== null)
    return (
      <DesignedCover
        preview={preview}
        layout={cover.front}
        urlOf={(shown) => urlOf(context, shown)}
      />
    )
  if (look.cover === 'cloth')
    return <NoirCover preview={preview} photoUrl={urlOf(context, photo)} />
  if (look.cover === 'roll') return <RollCover preview={preview} photoUrl={urlOf(context, photo)} />
  if (look.cover === 'flatColour')
    return <FlatCover preview={preview} photoUrl={urlOf(context, photo)} />
  if (look.cover === 'masthead')
    return <MastheadCover preview={preview} photoUrl={urlOf(context, photo)} />
  if (look.cover === 'duotone')
    return <RisoCover preview={preview} photoUrl={urlOf(context, photo)} />
  if (look.cover === 'typeBig')
    return <TypeBigCover preview={preview} photoUrl={urlOf(context, photo)} />
  if (look.cover === 'cahier') return <CahierCover preview={preview} />
  if (look.cover === 'photoFull') {
    const box = { x: 8, y: 66 + ptPct(14), w: 84, h: 22 }
    const size = fitSize(cover.title, box, 60, 24)
    const used = usedPct(cover.title, box.w, size)
    return (
      <>
        <img
          className={styles['bleed']}
          style={aimStyle(photo, { w: 100, h: 100 }, 1, aimFor(cover))}
          src={urlOf(context, photo)}
          alt=""
          loading="lazy"
        />
        <i className={styles['shade']} />
        <p
          className={cx(styles['text'], styles['title'], styles['left'], styles['onPhoto'])}
          style={at(box, size)}
        >
          {cover.title}
        </p>
        <p
          className={cx(styles['text'], styles['authors'], styles['kicker'], styles['light'])}
          style={at({ ...box, y: box.y + used + ptPct(10), h: 4 }, Math.max(9, look.minBodySize))}
        >
          {cover.subtitle}
        </p>
      </>
    )
  }
  const box = { x: 12, y: 72, w: 76, h: 14 }
  const size = fitSize(cover.title, box, 32, 14)
  const used = usedPct(cover.title, box.w, size)
  return (
    <>
      {look.polaroid ? (
        <PolaroidPhoto
          context={context}
          photo={photo}
          slot={{ x: 17, y: 8, w: 66, h: 62 }}
          caption={null}
          mission={null}
          focal={cover.focal ?? null}
        />
      ) : (
        <img
          className={styles['photo']}
          style={{
            ...boxVars({ x: 14, y: 10, w: 72, h: 56 }),
            ...aimStyle(photo, { w: 72, h: 56 }, 1, aimFor(cover)),
          }}
          src={urlOf(context, photo)}
          alt=""
          loading="lazy"
        />
      )}
      <p className={cx(styles['text'], styles['title'], styles['center'])} style={at(box, size)}>
        {cover.title}
      </p>
      <Rule box={box} share={0.2} y={box.y + used + ptPct(8)} />
      <p
        className={cx(styles['text'], styles['body'], styles['center'])}
        style={at(
          { ...box, y: box.y + used + ptPct(18), h: 8 },
          fitSize(
            cover.subtitle,
            { w: box.w, h: ptPct(24) },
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

function BackCover({ context }: { readonly context: Context }) {
  const { preview } = context
  // Spec 53, P11: the back of the style's own cover carries a photograph, mounted as the style mounts them.
  const { back } = preview.cover
  if (preview.look.cover === 'masthead')
    return (
      <>
        <MastheadBack preview={preview} />
        {back === null ? null : <BackPhoto context={context} back={back} />}
      </>
    )
  if (preview.look.cover === 'duotone')
    return (
      <RisoBack
        preview={preview}
        url={back === null ? null : urlOf(context, back.photo)}
        aim={back === null ? {} : aimStyle(back.photo, back.layout.photo, 1, aimFor(back.photo))}
      />
    )
  const box = { x: 15, y: 36, w: 70, h: 14 }
  const size = fitSize(preview.cover.title, box, 22, 12)
  const used = usedPct(preview.cover.title, box.w, size)
  const cloth = preview.look.cover === 'cloth'
  const roll = preview.look.cover === 'roll'
  const flat = preview.look.cover === 'flatColour'
  return (
    <>
      {cloth ? <Cloth /> : null}
      {roll ? <i className={styles['film']} /> : null}
      {flat ? <i className={styles['flatColour']} /> : null}
      {back === null ? null : <BackPhoto context={context} back={back} />}
      {back !== null && back.layout.title !== null ? (
        <BackTitle preview={preview} box={back.layout.title} />
      ) : (
        <>
          <p
            className={cx(
              styles['text'],
              styles['title'],
              styles['center'],
              cloth && styles['gilt'],
              roll && styles['onFilm'],
              flat && styles['onAccent'],
            )}
            style={at(box, size)}
          >
            {preview.cover.title}
          </p>
          <Rule box={box} share={0.2} y={box.y + used + ptPct(8)} gilt={cloth} />
          <p
            className={cx(
              styles['text'],
              styles['body'],
              styles['center'],
              cloth && styles['soft'],
              roll && styles['holeInk'],
              flat && styles['onAccent'],
            )}
            style={at(
              { ...box, y: box.y + used + ptPct(18), h: 8 },
              Math.max(10, preview.look.minBodySize),
            )}
          >
            {preview.cover.subtitle}
          </p>
        </>
      )}
      <p
        className={cx(
          styles['text'],
          styles['authors'],
          styles['center'],
          styles['faint'],
          cloth && styles['soft'],
          roll && styles['holeInk'],
          flat && styles['onAccent'],
        )}
        style={at({ x: 25, y: 86, w: 50, h: 4 }, Math.max(8, preview.look.minBodySize))}
      >
        {preview.texts.createdWith}
      </p>
    </>
  )
}

// -------------------------------------------------------------- plan pages --

function PlanPage({
  context,
  page,
  half,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
  readonly half: 'left' | 'right' | null
}) {
  const { preview } = context
  const body = (size: number): number => Math.max(size, preview.look.minBodySize)
  const loud = preview.style === 'magazine'
  const { texts } = preview
  switch (page.template) {
    case 'title':
      if (preview.style === 'riso') return <RisoTitle preview={preview} />
      return <TitlePage context={context} page={page} />
    case 'contents':
      return <Contents context={context} page={page} />
    case 'stats': {
      const cells: [number, string][] = [
        [preview.stats.photos, texts.statPhotos],
        [preview.stats.photographers, texts.statPhotographers],
        [preview.stats.hearts, texts.statHearts],
        [preview.stats.messages, texts.statMessages],
      ]
      return (
        <>
          <p
            className={cx(
              styles['text'],
              styles['authors'],
              styles['center'],
              styles['accentText'],
              loud && styles['kicker'],
            )}
            style={at({ x: 15, y: 12, w: 70, h: 6 }, body(10))}
          >
            {texts.statsTitle}
          </p>
          {cells.map(([value, label], i) => (
            <div
              key={label}
              className={cx(styles['text'], styles['stat'])}
              style={boxVars(page.boxes[i]!)}
            >
              <span
                className={cx(styles['title'], styles['accentText'])}
                style={pt(loud ? 54 : 38)}
              >
                {value.toLocaleString(preview.language)}
              </span>
              <span className={styles['body']} style={pt(body(11))}>
                {label}
              </span>
            </div>
          ))}
        </>
      )
    }
    case 'chapter':
      return <Chapter context={context} page={page} overPhoto={false} />
    case 'quote': {
      if (page.guestbookPlain !== undefined) return <PlainGuestbook preview={preview} page={page} />
      const message = page.messages[0]
      if (message === undefined) return null
      const box = page.boxes[0]!
      return (
        <>
          <p
            className={cx(
              styles['text'],
              styles['title'],
              styles['center'],
              styles['accentText'],
              styles['quoteMark'],
            )}
            style={at(box, 44)}
          >
            “
          </p>
          <p
            className={cx(styles['text'], styles['body'], styles['center'], styles['quote'])}
            style={at(box, fitSize(message.text, { w: box.w, h: box.h * 0.78 }, 15, 9))}
          >
            {message.text}
          </p>
          {message.author === null ? null : (
            <p
              className={cx(
                styles['text'],
                styles['authors'],
                styles['center'],
                styles['accentText'],
              )}
              style={at({ ...box, y: box.y + box.h - ptPct(10), h: 5 }, body(9))}
            >
              {message.author}
            </p>
          )}
        </>
      )
    }
    case 'messages':
      if (page.guestbookPlaces !== undefined)
        return <GuestbookObject preview={preview} page={page} />
      if (preview.style === 'gazette' && preview.gazette !== null)
        return <Letters gazette={preview.gazette} page={page} />
      return <PlainGuestbook preview={preview} page={page} />
    case 'contactSheet':
      return <ContactSheet preview={preview} page={page} quality={context.quality} />
    case 'sticker6':
      return <StickerPage preview={preview} page={page} quality={context.quality} />
    case 'thanks': {
      if (preview.style === 'riso') return <RisoThanks preview={preview} page={page} />
      if (preview.look.completionPage) return <Completion preview={preview} />
      if (preview.style === 'gazette' && preview.gazette !== null)
        return <Ours gazette={preview.gazette} preview={preview} />
      const { heading, headingBox } = preview.thanks
      return (
        <>
          <p
            className={cx(styles['text'], styles['title'])}
            style={at(headingBox, fitSize(heading, headingBox, 28, 12))}
          >
            {heading}
          </p>
          <ThankedNames preview={preview} />
        </>
      )
    }
    case 'end':
      if (preview.closing !== null)
        return (
          <ClosingPage
            closing={preview.closing}
            quality={context.quality}
            toned={preview.style === 'riso'}
          />
        )
      if (preview.style === 'riso') return <RisoEnd preview={preview} />
      return (
        <>
          {preview.style !== 'gazette' || preview.gazette === null ? null : (
            <Signoff gazette={preview.gazette} />
          )}
          {preview.endNote == null ? null : (
            <p
              className={cx(styles['text'], styles['body'], styles['center'], styles['middle'])}
              style={at(
                preview.endNote.box,
                fitSize(preview.endNote.text, preview.endNote.box, body(11), body(7)),
              )}
            >
              {preview.endNote.text}
            </p>
          )}
          <p
            className={cx(styles['text'], styles['body'], styles['center'], styles['notes'])}
            style={at(page.boxes[0]!, body(11))}
          >
            {preview.closingNotes.map((note) => (
              <span key={note}>{note}</span>
            ))}
          </p>
          <p
            className={cx(styles['text'], styles['authors'], styles['center'], styles['faint'])}
            style={at(page.boxes[1]!, body(8))}
          >
            {texts.createdWith}
          </p>
        </>
      )
    case 'favourites':
      return (
        <>
          <p
            className={cx(
              styles['text'],
              styles['authors'],
              styles['center'],
              styles['accentText'],
              loud && styles['kicker'],
            )}
            style={at({ x: 15, y: 4.9, w: 70, h: 2.8 }, 8.5)}
          >
            {texts.favourites}
          </p>
          <Photos context={context} page={page} />
        </>
      )
    case 'blank':
      return null
    case 'timeline':
      return preview.curve === null ? null : <Curve curve={preview.curve} />
    case 'missionOpen':
    case 'missionSheet':
      return <Mission context={context} page={page} />
    case 'endpaper':
      return <Endpaper preview={preview} page={page} />
    case 'dedication': {
      const { dedication } = page
      if (dedication == null) return null
      const [words, signature] = [page.boxes[0]!, page.boxes[1]!]
      const size = fitSize(dedication.text, words, 15, Math.max(9, preview.look.minBodySize))
      const used = usedPct(dedication.text, words.w, size)
      return (
        <>
          <p
            className={cx(
              styles['text'],
              styles['body'],
              styles['center'],
              styles['middle'],
              styles['italic'],
            )}
            style={at(words, size)}
          >
            {dedication.text}
          </p>
          {dedication.signature === '' ? null : (
            <Rule box={words} share={0.3} y={words.y + (words.h + used) / 2 + ptPct(12)} />
          )}
          <p
            className={cx(
              styles['text'],
              styles['authors'],
              styles['center'],
              styles['accentText'],
            )}
            style={at(signature, body(11))}
          >
            {dedication.signature}
          </p>
        </>
      )
    }
    case 'textPage': {
      const { textPage } = page
      if (textPage == null) return null
      const [heading, text] = [page.boxes[0]!, page.boxes[1]!]
      const size = fitSize(textPage.title, heading, loud ? 30 : 22, 14)
      return (
        <>
          <p
            className={cx(styles['text'], styles['title'], styles['center'])}
            style={at(heading, size)}
          >
            {textPage.title}
          </p>
          <p
            className={cx(styles['text'], styles['body'])}
            style={at(
              text,
              fitSize(textPage.text, text, body(12), Math.max(8, preview.look.minBodySize)),
            )}
          >
            {textPage.text}
          </p>
        </>
      )
    }
    case 'wide':
      return <Wide context={context} page={page} half={half ?? 'left'} />
    default:
      return <Photos context={context} page={page} />
  }
}

/**
 * The two pages of a mission (spec 49): the label, the prompt (the guests' words, fitted, never cut), how many answered, and the
 * photographs in the places the plan gives them, mounted by the style as everywhere else. The PDF's own flourishes (the
 * Gazette's band, the Collection's pastille, the Riso doubled title) are the PDF's: the preview says it is a preview.
 */
function Mission({
  context,
  page,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
}) {
  const { preview } = context
  const mission = page.mission
  if (mission === null || mission === undefined) return <Photos context={context} page={page} />
  const open = page.template === 'missionOpen'
  const loud = preview.style === 'magazine'
  const [kicker, prompt, count] = page.boxes as [PreviewBoxLike, PreviewBoxLike, PreviewBoxLike]
  const align = loud ? styles['left'] : styles['center']
  const size = open ? (loud ? 36 : 30) : loud ? 22 : 18
  const note = open ? mission.answers : mission.others
  return (
    <>
      <p
        className={cx(
          styles['text'],
          styles['authors'],
          styles['kicker'],
          preview.look.mount === 'corners' ? styles['soft'] : styles['accentText'],
          align,
        )}
        style={at(kicker, 10)}
      >
        {mission.kicker}
      </p>
      {mission.prompt === null ? null : (
        <p
          className={cx(styles['text'], styles['title'], align, open && styles['middle'])}
          style={at(prompt, fitSize(mission.prompt, prompt, size, open ? 12 : 9))}
        >
          {mission.prompt}
        </p>
      )}
      {note === null ? null : (
        <p
          className={cx(styles['text'], styles['body'], align)}
          style={at(count, Math.max(open ? 13 : 9, preview.look.minBodySize))}
        >
          {note}
        </p>
      )}
      <Photos context={context} page={page} />
    </>
  )
}

interface PreviewBoxLike {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

function TitlePage({
  context,
  page,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
}) {
  const { preview } = context
  const box = page.boxes[0]!
  const size = fitSize(preview.cover.title, box, 34, 16)
  const used = usedPct(preview.cover.title, box.w, size)
  return (
    <>
      <p
        className={cx(styles['text'], styles['title'], styles['center'], styles['middle'])}
        style={at(box, size)}
      >
        {preview.cover.title}
      </p>
      <Rule box={box} share={0.3} y={box.y + (box.h + used) / 2 + ptPct(10)} />
      <p
        className={cx(styles['text'], styles['body'], styles['center'])}
        style={at(
          { ...box, y: box.y + box.h + ptPct(14), h: 8 },
          Math.max(12, preview.look.minBodySize),
        )}
      >
        {preview.cover.subtitle}
      </p>
    </>
  )
}

function Contents({
  context,
  page,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
}) {
  const { preview } = context
  const loud = preview.style === 'magazine'
  const body = Math.max(12, preview.look.minBodySize)
  const heading = page.boxes[0]!
  const list = page.boxes[1]!
  const rows = preview.contents
  const listHeightPt = (list.h / 100) * TRIM_PT
  const step = Math.min(26, listHeightPt / Math.max(1, rows.length))
  // A long title wraps and pushes the next entry down, as in the PDF: the list shrinks (to 8 pt) until it fits the page.
  const labelWidthPt = (list.w / 100) * TRIM_PT * 0.86 - 28
  const heightAt = (size: number): number =>
    rows.reduce((sum, row) => {
      const lines = Math.max(1, Math.ceil((row.label.length * 0.5 * size) / labelWidthPt))
      return sum + (lines === 1 ? (step * size) / body : lines * size * 1.2 + size * 0.9)
    }, 0)
  let size = body
  while (
    heightAt(size) > listHeightPt &&
    size > Math.min(body, Math.max(8, preview.look.minBodySize))
  )
    size -= 0.5
  return (
    <>
      <p
        className={cx(styles['text'], styles['title'], styles['center'])}
        style={at(heading, loud ? 32 : 24)}
      >
        {preview.texts.contents}
      </p>
      <ol
        className={cx(styles['text'], styles['contents'])}
        style={{ ...boxVars(list), '--step': (step * size) / body } as Vars}
      >
        {rows.map((row) => (
          <li key={`${row.label}-${row.page}`} className={styles['row']}>
            <span className={styles['body']} style={pt(size)}>
              {row.label}
            </span>
            <i className={styles['leader']} />
            <span
              className={cx(styles['authors'], styles['accentText'])}
              style={pt(Math.min(size, Math.max(10, preview.look.minBodySize)))}
            >
              {row.page}
            </span>
          </li>
        ))}
      </ol>
    </>
  )
}

function Chapter({
  context,
  page,
  overPhoto,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
  readonly overPhoto: boolean
}) {
  const { preview } = context
  const chapter = preview.chapters[page.chapter ?? 0]
  if (chapter === undefined) return null
  if (preview.look.chapterOpener === 'flat' && !overPhoto) {
    return <FlatOpener preview={preview} chapter={chapter} />
  }
  if (preview.look.chapterOpener === 'hour' && !overPhoto) {
    return <HourOpener preview={preview} chapter={chapter} />
  }
  if (preview.look.chapterOpener === 'tab' && !overPhoto) {
    return <TabOpener preview={preview} chapter={chapter} />
  }
  if (preview.look.chapterOpener === 'bandeau' && !overPhoto) {
    return <Bandeau preview={preview} page={page} quality={context.quality} />
  }
  if (preview.look.chapterOpener === 'series' && !overPhoto) {
    return <Series preview={preview} index={page.chapter ?? 0} />
  }
  if (preview.look.chapterOpener === 'glassine' && !overPhoto) {
    return <Glassine numeral={chapter.numeral} title={chapter.title} subtitle={chapter.subtitle} />
  }
  const loud = preview.style === 'magazine'
  const box = page.boxes[0] ?? CHAPTER_BOX
  const body = Math.max(11, preview.look.minBodySize)
  return (
    <div
      className={cx(styles['text'], styles['chapter'], overPhoto && styles['overPhoto'])}
      style={boxVars(box)}
    >
      <span className={cx(styles['title'], styles['chapterNumeral'])} style={pt(loud ? 72 : 40)}>
        {chapter.numeral}
      </span>
      <span
        className={cx(styles['title'], styles['chapterTitle'])}
        style={pt(fitSize(chapter.title, { w: box.w, h: 22 }, loud ? 36 : 26, 14))}
      >
        {chapter.title}
      </span>
      <i className={styles['chapterRule']} />
      <span
        className={cx(loud ? styles['authors'] : styles['body'], loud && styles['kicker'])}
        style={pt(body)}
      >
        {chapter.subtitle}
      </span>
    </div>
  )
}

function Wide({
  context,
  page,
  half,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
  readonly half: 'left' | 'right'
}) {
  const photo = page.photos[0]
  if (photo === undefined) return null
  const wideSlot = page.slots[0]
  // Riso keeps a strip of paper under a double page, for its caption (`draw/riso.ts`).
  const riso = context.preview.look.mount === 'duotone'
  const box = { w: 100, h: riso ? RISO_WIDE_H : 100 }
  return (
    <>
      <div className={styles['wide']}>
        <img
          className={cx(styles['wideImage'], half === 'right' && styles['wideRight'])}
          // A double page always crops, whatever its mount: aimed even when the slot says "contain".
          style={{
            ...(riso ? { blockSize: `${RISO_WIDE_H}%` } : {}),
            ...(wideSlot === undefined ? {} : aimStyle(photo, box, page.span, aimFor(wideSlot))),
          }}
          src={urlOf(context, photo)}
          alt=""
          loading="lazy"
        />
      </div>
      {half === 'left' ? <Chapter context={context} page={page} overPhoto /> : null}
      {half === 'right' && photo.caption !== null ? (
        <p
          className={cx(styles['text'], styles['body'], !riso && styles['wideCaption'])}
          style={
            // The strip is the foot of the page: a long caption shrinks, as in the PDF, rather than run off it.
            riso
              ? at(RISO_WIDE_CAPTION, fitSize(photo.caption, RISO_WIDE_CAPTION, 10, 7))
              : at({ x: 6, y: 90, w: 88, h: 4 }, 10)
          }
          // The floor of the PDF's strip (`draw/riso.ts`).
          data-fit-min={riso ? 7 : undefined}
        >
          {photo.caption}
        </p>
      ) : null}
    </>
  )
}

// ------------------------------------------------------------------ photos --

function Photos({
  context,
  page,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
}) {
  const { preview } = context
  // A page of names only (the server's rule): no caption, mission or hearts. Nor La Gazette's byline: with no hour on
  // such a page, its PDF prints none.
  // A mission page prints no hearts either (spec 53, P13): the PDF draws none on either of the two.
  const missionPage = page.template === 'missionOpen' || page.template === 'missionSheet'
  const printed = page.namesOnly
    ? page.photos.map((p) => ({ ...p, caption: null, missionLabel: null, hearts: 0, byline: '' }))
    : missionPage
      ? page.photos.map((p) => ({ ...p, hearts: 0 }))
      : page.photos
  return (
    <>
      {printed.map((photo, index) => {
        const slot = page.slots[index]!
        if (preview.look.mount === 'frame') {
          const enlarged = preview.pages.some((p) => p.circled.includes(photo.id))
          return (
            <FramePhoto
              key={photo.id}
              photo={photo}
              slot={slot}
              url={urlOf(context, photo)}
              enlarged={enlarged}
            />
          )
        }
        if (preview.look.mount === 'duotone') {
          return (
            <RisoPhoto
              key={photo.id}
              preview={preview}
              photo={photo}
              slot={slot}
              template={page.template}
              hero={slot.hero}
              contain={slot.contain}
              quality={context.quality}
              focal={aimFor(slot)}
              span={page.span}
            />
          )
        }
        if (preview.look.mount === 'whiteFrame') {
          return (
            <WhiteFramePhoto key={photo.id} photo={photo} slot={slot} url={urlOf(context, photo)} />
          )
        }
        if (preview.look.mount === 'sticker') {
          return (
            <StickerPhoto
              key={photo.id}
              photo={photo}
              slot={slot}
              url={urlOf(context, photo)}
              hero={page.slots[index]!.hero}
              loved={photo.hearts >= FAVOURITE_MIN_HEARTS}
            />
          )
        }
        if (preview.look.mount === 'corners') {
          return (
            <CornerPhoto key={photo.id} photo={photo} slot={slot} url={urlOf(context, photo)} />
          )
        }
        if (preview.look.polaroid) {
          return (
            <PolaroidPhoto
              key={photo.id}
              context={context}
              photo={photo}
              slot={slot}
              caption={photo.caption}
              mission={photo.missionLabel}
              signature={photo.author}
              focal={slot.focal ?? null}
              span={page.span}
            />
          )
        }
        return (
          <FlatPhoto key={photo.id} context={context} page={page} photo={photo} index={index} />
        )
      })}
    </>
  )
}

/** `object-position` of a photograph the host aimed: what the PDF crops to (spec 47, 4.10). Nothing for the book's own crop. */
const aimOf = (
  photo: BookPreviewPhotoDto,
  slot: BookPreviewPageDto['slots'][number],
  span: number,
): CSSProperties => (slot.contain ? {} : aimStyle(photo, slot, span, aimFor(slot)))

function FlatPhoto({
  context,
  page,
  photo,
  index,
}: {
  readonly context: Context
  readonly page: BookPreviewPageDto
  readonly photo: BookPreviewPhotoDto
  readonly index: number
}) {
  const { preview } = context
  const slot = page.slots[index]!
  const full = page.template === 'full'
  const bleeds = preview.look.fullBleed && full
  const framed = slot.focal
  // A photograph with its words under it takes the box they leave it, of the same shape as its slot.
  const room = slot.under === undefined ? slot : { ...slot, ...slot.under.photo }
  const shown = slot.contain ? containBox(room, framedAspect(photo, slot.w / slot.h, framed)) : room
  const cropped = framed != null
  const lone = page.template === 'single' || (full && preview.style === 'classique')
  const loud = preview.style === 'magazine'
  const accentBody = Math.max(8, preview.look.minBodySize)
  const under = slot.under
  let credit: ReactNode = null
  if (lone) {
    credit = (
      <div
        className={cx(styles['text'], styles['credit'])}
        style={
          { ...boxVars({ x: slot.x, y: shown.y + shown.h, w: slot.w, h: 7 }), '--gap': 6 } as Vars
        }
      >
        {photo.caption === null ? null : (
          <span className={styles['body']} style={pt(11)}>
            {photo.caption}
          </span>
        )}
        {photo.author === null ? null : (
          <span className={cx(styles['authors'], styles['accentText'])} style={pt(accentBody)}>
            {photo.author}
          </span>
        )}
        {photo.missionLabel === null ? null : (
          <span className={styles['body']} style={pt(9)}>
            {photo.missionLabel}
          </span>
        )}
      </div>
    )
  } else if (bleeds && (photo.caption !== null || photo.author !== null)) {
    credit = (
      <p
        className={cx(styles['text'], styles['band'], styles['body'])}
        style={pt(11)}
        data-fit-min="9"
      >
        <span className={styles['pre']}>
          {[photo.caption, photo.author].filter(Boolean).join('\n')}
        </span>
      </p>
    )
  } else if (under !== undefined) {
    credit = (
      <>
        {under.caption === null ? null : (
          <p
            className={cx(styles['text'], styles['under'], styles['body'])}
            style={{ ...boxVars(under.caption.box), ...pt(under.caption.size) }}
          >
            {under.caption.text}
          </p>
        )}
        {under.credit === null ? null : (
          <p
            className={cx(styles['text'], styles['under'], styles['authors'], styles['accentText'])}
            style={{ ...boxVars(under.credit.box), ...pt(under.credit.size) }}
          >
            {under.credit.text}
          </p>
        )}
      </>
    )
  }
  return (
    <>
      <img
        className={cx(styles['photo'], slot.contain && styles['contain'], bleeds && styles['edge'])}
        style={{
          ...boxVars(
            bleeds ? { x: 0, y: 0, w: 100, h: 100 } : slot.contain && cropped ? shown : room,
          ),
          ...(slot.contain
            ? framedStyle(photo, shown, framed)
            : aimOf(photo, bleeds ? { ...slot, x: 0, y: 0, w: 100, h: 100 } : room, page.span)),
        }}
        src={urlOf(context, photo)}
        alt=""
        loading="lazy"
      />
      {credit}
      {loud && photo.hearts > 0 && slot.hero ? (
        <span
          className={cx(styles['hearts'], styles['authors'])}
          style={{ ...boxVars(bleeds ? { x: 0, y: 0, w: 0, h: 0 } : shown), ...pt(8) }}
        >
          {`♥ ${photo.hearts}`}
        </span>
      ) : null}
    </>
  )
}

function PolaroidPhoto({
  context,
  photo,
  slot,
  caption,
  mission,
  signature = null,
  focal = null,
  span = 1,
}: {
  readonly context: Context
  readonly photo: BookPreviewPhotoDto
  readonly slot: { x: number; y: number; w: number; h: number }
  readonly caption: string | null
  readonly mission: string | null
  /** Spec 53, P9: the first name in the margin of a print on a page; the covers carry none. */
  readonly signature?: string | null
  /** The point the host aimed at, and the page widths of the box (spec 47, 4.10). */
  readonly focal?: { readonly x: number; readonly y: number } | null
  readonly span?: number
}) {
  const used = caption !== null || mission !== null
  const framed = (room: number) =>
    polaroidFrame(
      slot,
      framedAspect(photo, slot.w / slot.h, focal),
      polaroidRotation(photo.id),
      room,
    )
  const name = settlePolaroidName(
    signature,
    photo.nameAdvances ?? [],
    used,
    framed(0).bandPt,
    (room) => (framed(room).photo.w / 100) * TRIM_PT,
  )
  const nameRoom = name.room
  const { frame, photo: inner, bandPt, padPct } = framed(nameRoom)
  const lines = polaroidBandLines(bandPt, caption !== null, mission !== null)
  // A line of the band, placed from the frame's foot (the photograph ends where the band begins).
  const line = (at: { top: number; h: number }): Vars => ({
    '--pad': padPct,
    '--top': bandPt + nameRoom - at.top - at.h,
    '--line': at.h,
  })
  const vars: Vars = {
    ...boxVars(frame),
    '--rot': `${polaroidRotation(photo.id)}deg`,
    '--band': bandPt,
  }
  return (
    <div className={styles['polaroid']} style={vars}>
      <img
        className={styles['polaroidPhoto']}
        style={
          {
            '--px': ((inner.x - frame.x) / frame.w) * 100,
            '--py': ((inner.y - frame.y) / frame.h) * 100,
            '--pw': (inner.w / frame.w) * 100,
            '--ph': (inner.h / frame.h) * 100,
            ...aimStyle(photo, inner, span, focal),
          } as Vars
        }
        src={urlOf(context, photo)}
        alt=""
        loading="lazy"
      />
      {caption === null ? null : (
        <span className={cx(styles['polaroidCaption'], styles['body'])} style={line(lines.caption)}>
          {caption}
        </span>
      )}
      {mission === null || lines.mission === null ? null : (
        <span
          className={cx(styles['polaroidMission'], styles['authors'], styles['accentText'])}
          style={line(lines.mission)}
          data-fit-min={POLAROID_MISSION.floor}
        >
          {mission}
        </span>
      )}
      {name.name === null ? null : (
        <span
          className={cx(styles['polaroidName'], styles['authors'])}
          style={{
            ...line(polaroidNameLine(bandPt, used, name.name.h)),
            fontSize: `calc(${name.name.size} * var(--pt))`,
          }}
        >
          {name.name.lines.length === 1
            ? name.name.lines[0]
            : name.name.lines.map((part, i) => <span key={i}>{part}</span>)}
        </span>
      )}
      <i className={styles['tape']} />
    </div>
  )
}
