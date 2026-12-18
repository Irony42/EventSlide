import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { duotoneOf, duotoneWidth, hashOf, rgbOfCss, type Rgb } from '../../../lib/print/duotone'
import { tiltOf } from '../../../lib/print/typewriter'
import type { DesignProps, PrintCardInvitation, PrintSurface } from './PrintCard'
import { TEXT, useSetText } from './PrintCardNewDesigns'
import styles from './PrintInvitationRoneo.module.css'

/**
 * Ronéo (spec 46 §6.2): the leaflet of an association, run off on a duplicator. **One ink**: the
 * host's colour (`--pd-tone`) for the stencil title, the typed lines, the rules and the photograph
 * thresholded into the ink and its wash; the stamp is the one red thing on it. Three compositions:
 * the A6 and A5 paper, the square and the story, where the sheet is pinned on a tinted ground.
 *
 * Every text is a box carrying `data-text data-fit data-fit-floor data-fit-strict` (§4.2); the
 * body is **one** box holding several typed paragraphs, as the mock-up's, and the programme another.
 * The lines are askew by a few hundredths of a degree (`tiltOf`), a paragraph at a time.
 */

/** What a typed paragraph is askew by, as CSS variables. */
const tiltStyle = (text: string, line: number): CSSProperties => {
  const { rotate, shift } = tiltOf(text, line)
  return { '--rot': `${rotate.toFixed(2)}deg`, '--dx': `${shift.toFixed(2)}cqw` } as CSSProperties
}

/** A box of text, placed by the caller's class and measure; it only shrinks, down to 2.35cqw. */
function Box({
  className,
  size,
  style,
  children,
  ...rest
}: {
  readonly className?: string | undefined
  /** The type's size in cqw: the box only ever shrinks it. */
  readonly size: number
  readonly style?: CSSProperties
  readonly children: ReactNode
  readonly 'data-household-name'?: true
  readonly 'data-address'?: true
}) {
  return (
    <div
      className={className}
      style={{ ...style, '--size': `${size}cqw` } as CSSProperties}
      {...TEXT}
      {...rest}
    >
      {children}
    </div>
  )
}

/** One typed paragraph of the body. */
function Typed({
  text,
  line,
  bold,
  className,
  children,
}: {
  /** The text it holds, for its seed. */
  readonly text: string
  readonly line: number
  readonly bold?: boolean
  readonly className?: string | undefined
  readonly children: ReactNode
}) {
  return (
    <p
      className={cx(styles['typed'], bold === true && styles['bold'], className)}
      style={tiltStyle(text, line)}
    >
      {children}
    </p>
  )
}

/** The pointing hand of a leaflet, drawn in line. */
function Hand({ className }: { readonly className?: string | undefined }) {
  return (
    <svg className={cx(styles['hand'], className)} viewBox="0 0 64 31" aria-hidden="true">
      <path d="M1 8H11V25H1Z" />
      <path d="M11 8H27V26H11Z" />
      <path d="M14 8C16 2.5 25 2.5 30 8" />
      <path d="M26 8H58a3 3 0 0 1 0 6H28Z" />
      <path d="M26 14H44a2.8 2.8 0 0 1 0 5.6H26Z" />
      <path d="M26 19.6H42a2.6 2.6 0 0 1 0 5.2H26Z" />
      <path d="M26 24.8H38a2.4 2.4 0 0 1 0 4.8H26Z" />
    </svg>
  )
}

/** A paper clip on the corner of the sheet. */
function Clip({ className }: { readonly className: string | undefined }) {
  return (
    <svg className={cx(styles['clip'], className)} viewBox="0 0 24 56" aria-hidden="true">
      <path d="M6 16V40a8 8 0 0 0 16 0V9a5.5 5.5 0 0 0-11 0V38" />
    </svg>
  )
}

/** The ink's rule, hand-pulled: a wavering line across the sheet. */
function Rule({ className }: { readonly className: string | undefined }) {
  return (
    <svg
      className={cx(styles['rule'], className)}
      viewBox="0 0 100 3"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0 1.4C6 .6 9 2.2 15 1.4S26 .5 34 1.3 44 2.4 52 1.4 63 .6 70 1.5 82 2.3 88 1.2 97 1 100 1.6" />
    </svg>
  )
}

/** The text of the stamp: « À noter » for a save-the-date, else the host's own choice. */
const useStampText = (invitation: PrintCardInvitation): string => {
  const t = useTranslations().guestInvite.card
  if (invitation.short) return t.noted
  return invitation.stamp === 'gratuit' ? t.stampFree : t.stampVenez
}

/** The red stamp, tilted, in its double frame. The text inside is a box of its own, shrunk to the frame. */
function Stamp({
  text,
  className,
  wrap = false,
}: {
  readonly text: string
  readonly className: string | undefined
  /** A narrow stamp that sets its words on two lines. */
  readonly wrap?: boolean
}) {
  const set = useSetText()
  return (
    <div className={cx(styles['stamp'], className)} data-ornament="">
      <Box className={cx(styles['stampText'], wrap && styles['stampWrap'])} size={wrap ? 4.1 : 4.6}>
        {set(text)}
      </Box>
    </div>
  )
}

/** What the photograph is drawn at: its box's width over its height, and its share of the card. */
interface PhotoBox {
  readonly ratio: number
  readonly share: number
}

/** The colour of `--pd-tone` where the card is drawn, as sRGB; `null` where nothing can read it. */
const readTone = (host: HTMLElement): Rgb | null => {
  const probe = document.createElement('span')
  probe.style.color = 'var(--pd-tone)'
  host.appendChild(probe)
  const resolved = getComputedStyle(probe).color
  host.removeChild(probe)
  return resolved === '' ? null : rgbOfCss(resolved)
}

/**
 * The host's photograph thresholded into the ink and its wash (`duotoneOf`, drawn at the size it is
 * printed at). Until it is made, or where there is no canvas (a test, an old browser), the plain
 * photograph shows in grey, thinned on the wash: never nothing, never a coloured photo.
 */
function DuotonePhoto({
  url,
  box,
  surface,
  focusX,
  focusY,
  className,
}: {
  readonly url: string
  readonly box: PhotoBox
  readonly surface: PrintSurface
  readonly focusX: number
  readonly focusY: number
  readonly className: string | undefined
}) {
  const host = useRef<HTMLDivElement>(null)
  /** `undefined` until the ink is read, `null` where it cannot be. */
  const [ink, setInk] = useState<Rgb | null | undefined>(undefined)
  const [made, setMade] = useState<{ readonly key: string; readonly src: string } | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const seen = useRef<string | null>(null)
  const width = duotoneWidth(surface, box.share)
  const pictureKey = useMemo(() => hashOf(url), [url])
  const key = `${pictureKey}|${box.ratio}|${focusX}|${focusY}|${width}|${ink?.join(',')}`

  // The ink is the card's `--pd-tone`, which changes with the host's colour. Its text is compared after
  // every layout (one style read); the canvas that turns it into sRGB is only made when it changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const element = host.current
    if (element === null) return
    const raw = getComputedStyle(element).getPropertyValue('--pd-tone').trim()
    if (raw === seen.current && ink !== undefined) return
    seen.current = raw
    const next = readTone(element)
    const same =
      next === ink || (next !== null && ink != null && next.every((c, i) => c === ink[i]))
    if (!same) setInk(next)
  })

  useEffect(() => {
    if (ink == null) return
    let cancelled = false
    duotoneOf({ url, ratio: box.ratio, focusX, focusY, width, ink }).then(
      (src) => {
        if (!cancelled) setMade({ key, src })
      },
      () => {
        if (!cancelled) setFailed(key)
      },
    )
    return () => {
      cancelled = true
    }
  }, [ink, url, box.ratio, focusX, focusY, width, key])

  const src = made !== null && made.key === key ? made.src : null
  // What a capture or a print waits for: `pending` until the two inks are made, then `ready`; `fallback` where they cannot be.
  const state = src !== null ? 'ready' : ink === null || failed === key ? 'fallback' : 'pending'
  return (
    <div
      ref={host}
      className={cx(styles['photo'], className)}
      data-ornament=""
      data-duotone={state}
    >
      <img
        src={src ?? url}
        alt=""
        className={src === null ? styles['plain'] : undefined}
        style={
          src === null ? ({ objectPosition: `${focusX}% ${focusY}%` } as CSSProperties) : undefined
        }
      />
    </div>
  )
}

/** « Samedi 13 mars »: the weekday, the day and the month, as the mock-up sets the date (the year is on the page). */
const dayOf = (invitation: PrintCardInvitation): string =>
  invitation.dayLong.charAt(0).toUpperCase() + invitation.dayLong.slice(1)

/** The place and the address, on one typed line. */
const placeOf = (invitation: PrintCardInvitation): string => {
  const address = invitation.address?.replace(/\s*\n\s*/g, ', ') ?? null
  return [invitation.venue, address].filter((part) => part !== null && part !== '').join(', ')
}

/** The readable link without the sentence the other designs wrap it in. */
const bareLink = (invitation: PrintCardInvitation): string =>
  invitation.link.trim().split(/\s+/u).pop() ?? invitation.link

/** The link with a break allowed after each slash, and nowhere else: a broken id is hard to type. */
function Link({ text }: { readonly text: string }) {
  const parts = text.split('/')
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={`${index}|${part}`}>
          {index === 0 ? null : (
            <>
              /<wbr />
            </>
          )}
          {part}
        </Fragment>
      ))}
    </>
  )
}

type BodyMode = 'paper' | 'square' | 'story' | 'withProgramme' | 'afterProgramme'

/**
 * The typed paragraphs of one body box. `withProgramme` is what stays above the programme (the
 * date and the place); `afterProgramme` what follows it (the word and the link); the others are the
 * whole of the text. The date is left out where the sheet above already prints it.
 */
function BodyText({
  invitation,
  mode,
  withDate = true,
}: {
  readonly invitation: PrintCardInvitation
  readonly mode: BodyMode
  readonly withDate?: boolean
}) {
  const t = useTranslations().guestInvite.card
  const set = useSetText()
  const after = mode === 'afterProgramme'
  const full = !after && mode !== 'withProgramme'
  const date =
    invitation.short && invitation.year !== null
      ? `${dayOf(invitation)} ${invitation.year}`
      : dayOf(invitation) +
        (invitation.hours === '' || invitation.short ? '' : `, ${invitation.hours}`)
  const place = placeOf(invitation)
  const link = bareLink(invitation)
  // The paper's own programme replaces the link: the QR is there, and the room is the programme's.
  const linkLine = mode === 'paper' ? invitation.moments.length === 0 : mode !== 'withProgramme'
  return (
    <>
      {!after && withDate ? (
        <Typed text={date} line={1} bold>
          {set(date)}
        </Typed>
      ) : null}
      {!after && !invitation.short && place !== '' ? (
        <Typed text={place} line={2}>
          {set(place)}
        </Typed>
      ) : null}
      {!after && !invitation.short && invitation.dress !== null && mode !== 'withProgramme' ? (
        <Typed text={invitation.dress} line={3}>
          {t.dress}
          {set(invitation.dress)}
        </Typed>
      ) : null}
      {(after || full) && invitation.message !== null ? (
        <div className={styles['message']}>
          <Hand />
          <Typed text={invitation.message} line={4}>
            {set(invitation.message)}
            {invitation.more === null ? null : <> {set(invitation.more)}</>}
          </Typed>
        </div>
      ) : null}
      {(after || full) && invitation.short ? (
        <Typed text={invitation.moreLabel} line={5}>
          {set(invitation.moreLabel)}
        </Typed>
      ) : null}
      {(after || full) && linkLine ? (
        <Typed text={link} line={6} className={styles['linkLine']}>
          {invitation.replyOn ? t.replyLink : t.detailsLink}
          <Link text={link} />
        </Typed>
      ) : null}
    </>
  )
}

/** « Au programme : » and its moments, in one box. */
function Programme({
  invitation,
  className,
  size,
}: {
  readonly invitation: PrintCardInvitation
  readonly className: string | undefined
  readonly size: number
}) {
  const t = useTranslations().guestInvite.card
  const set = useSetText()
  return (
    <Box className={cx(styles['programme'], className)} size={size}>
      <Typed text={t.programme} line={9} bold className={styles['programmeHead']}>
        {t.programme}
      </Typed>
      {invitation.moments.map((moment) => (
        <div key={`${moment.when}|${moment.label}`} className={styles['moment']}>
          {moment.when === '' ? null : <b>{set(moment.when)}</b>}
          <span>{set(moment.label)}</span>
        </div>
      ))}
    </Box>
  )
}

/** « Pour : <foyer> », typed above the stamp, on a card made for one household. */
function Household({
  name,
  className,
}: {
  readonly name: string
  readonly className: string | undefined
}) {
  const t = useTranslations().guestInvite.card
  const set = useSetText()
  return (
    <Box className={cx(styles['household'], className)} size={4} data-household-name>
      {t.forHousehold}
      {set(name)}
    </Box>
  )
}

const PAPER_PHOTO: PhotoBox = { ratio: 42 / 27, share: 42 }
const SQUARE_PHOTO: PhotoBox = { ratio: 74 / 17, share: 74 * 0.86 }
const STORY_PHOTO: PhotoBox = { ratio: 70 / 20, share: 70 * 0.84 }

export function Roneo({
  texts,
  invitation,
  household,
  qr,
  photoUrl,
  surface,
  focusX,
  focusY,
}: DesignProps) {
  if (invitation === undefined) throw new Error('a Ronéo card needs its invitation')
  const set = useSetText()
  const stamp = useStampText(invitation)
  const programme = !invitation.short && invitation.moments.length > 0
  const hasPhoto = photoUrl !== null && !(surface !== 'story' && programme)
  const photo = (box: PhotoBox, className: string | undefined) =>
    photoUrl === null ? null : (
      <DuotonePhoto
        url={photoUrl}
        box={box}
        surface={surface}
        focusX={focusX}
        focusY={focusY}
        className={className}
      />
    )
  const title = (className: string | undefined, size: number) => (
    <Box className={cx(styles['title'], className)} size={size}>
      {set(texts.title)}
    </Box>
  )

  if (surface === 'paper') {
    const bodyHeight = (programme ? 92 - 49.5 : 92 - 50.5) - (household === undefined ? 0 : 4.6)
    return (
      <div className={styles['page']} data-surface="paper">
        <Clip className={styles['clipPaper']} />
        {title(styles['titlePaper'], 11)}
        <Rule className={programme ? styles['rulePaperP'] : styles['rulePaper']} />
        <Box
          className={cx(styles['body'], programme ? styles['bodyPaperP'] : styles['bodyPaper'])}
          size={4.2}
          data-address
          style={{ '--h': `${bodyHeight}cqw` } as CSSProperties}
        >
          <BodyText invitation={invitation} mode="paper" />
        </Box>
        {household === undefined ? null : (
          <Household name={household} className={styles['householdPaper']} />
        )}
        {programme ? (
          <Programme invitation={invitation} className={styles['programmePaper']} size={3.3} />
        ) : hasPhoto ? (
          photo(PAPER_PHOTO, styles['photoPaper'])
        ) : null}
        {programme || hasPhoto ? (
          <Stamp text={stamp} className={styles['stampPaperLow']} />
        ) : (
          <>
            <Stamp text={stamp} className={styles['stampPaperMid']} />
            <Hand className={styles['handPaper']} />
          </>
        )}
        <div className={styles['qrSpot']}>{qr}</div>
      </div>
    )
  }

  const square = surface === 'square'
  const withPhoto = square ? hasPhoto : photoUrl !== null
  const narrowTitle = square && (withPhoto || programme)
  return (
    <div className={styles['page']} data-tint="" data-surface={surface}>
      <div className={square ? styles['sheetSquare'] : styles['sheetStoryTop']}>
        <Clip className={square ? styles['clipSquare'] : styles['clipStory']} />
        {title(
          square
            ? cx(styles['titleSquare'], narrowTitle && styles['titleSquareNarrow'])
            : styles['titleStory'],
          square ? 8.4 : 12,
        )}
        <Rule className={square ? styles['ruleSquare'] : styles['ruleStory']} />
        {withPhoto
          ? photo(
              square ? SQUARE_PHOTO : STORY_PHOTO,
              square ? styles['photoSquare'] : styles['photoStory'],
            )
          : null}
        {!square && !withPhoto ? (
          <Box className={styles['storyDate']} size={6}>
            {set(
              dayOf(invitation) +
                (invitation.short && invitation.year !== null ? ` ${invitation.year}` : ''),
            )}
          </Box>
        ) : null}
        {square && !programme ? (
          <Box
            className={cx(
              styles['body'],
              withPhoto ? styles['bodySquarePhoto'] : styles['bodySquare'],
            )}
            size={4.6}
            data-address
          >
            <BodyText invitation={invitation} mode="square" />
          </Box>
        ) : null}
        {square && programme ? (
          <>
            <Box className={cx(styles['body'], styles['bodySquareHead'])} size={4.6} data-address>
              <BodyText invitation={invitation} mode="withProgramme" />
            </Box>
            <Programme invitation={invitation} className={styles['programmeSquare']} size={3.6} />
            <Box className={cx(styles['body'], styles['bodySquareTail'])} size={3.8} data-address>
              <BodyText invitation={invitation} mode="afterProgramme" />
            </Box>
          </>
        ) : null}
        {square ? (
          <Stamp
            text={stamp}
            className={narrowTitle ? styles['stampSquareTop'] : styles['stampSquareLow']}
            wrap={narrowTitle}
          />
        ) : (
          <Stamp
            text={stamp}
            className={withPhoto ? styles['stampStoryPhoto'] : styles['stampStory']}
          />
        )}
      </div>
      {square ? null : (
        <div className={styles['sheetStoryBottom']}>
          <Box
            className={cx(
              styles['body'],
              styles['bodyStory'],
              programme && styles['bodyStoryHead'],
            )}
            size={5.2}
            data-address
          >
            <BodyText
              invitation={invitation}
              mode={programme ? 'withProgramme' : 'story'}
              withDate={withPhoto || programme}
            />
          </Box>
          {programme ? (
            <>
              <Programme invitation={invitation} className={styles['programmeStory']} size={3.8} />
              <Box className={cx(styles['body'], styles['bodyStoryTail'])} size={4} data-address>
                <BodyText invitation={invitation} mode="afterProgramme" />
              </Box>
            </>
          ) : null}
        </div>
      )}
    </div>
  )
}
