import type { CSSProperties, ReactNode } from 'react'
import { cx } from '../../../design-system/classNames'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import type { UndrawnInvitationDesign } from '../../../lib/print/printDesigns'
import type { InvitationOnlyDesign } from '../../../lib/print/printDesigns'
import type { DesignProps, PrintCardInvitation, PrintSurface } from './PrintCard'
import { TEXT, useSetText } from './PrintCardNewDesigns'
import { wordIndexIn } from '../../../lib/invite/cardTexts'
import { quotesOf } from '../../../lib/print/quotes'
import { Photo } from './PrintCardParts'
import { Bocal } from './PrintInvitationBocal'
import { Carnet } from './PrintInvitationCarnet'
import { Cuvee } from './PrintInvitationCuvee'
import { Roneo } from './PrintInvitationRoneo'
import styles from './PrintInvitationNew.module.css'

/**
 * The invitation-only designs of spec 46 (`INVITATION_ONLY_DESIGNS`), one function each, drawn in
 * three compositions: the **paper** card (A6 and A5), the **square** and the **story** image. The
 * image has no QR (a phone cannot scan itself): it prints the link as a reply line.
 *
 * Every text is a box that carries `data-text data-fit data-fit-floor data-fit-strict` (spec 46
 * §4.2): it shrinks to 7 pt and is then reported, never cut. What is drawing (the ruling, the
 * stamp's frame, the tape, the circle round a word) is `data-ornament` or an SVG.
 */

/** The first line of the paper and the square (14 mm); the story starts lower, under its spiral. */
const TOP: Readonly<Record<PrintSurface, number>> = { paper: 13.33, square: 13.33, story: 24.6 }
/** The ruled sheet in millimetres, as the page is (105 wide). */
const SHEET: Readonly<Record<PrintSurface, readonly [number, number]>> = {
  paper: [105, 148.5],
  square: [105, 105],
  story: [105, 186.67],
}
/** The pen's strokes, in the host's colour: ruling lines run at 1.05 mm per cqw. */
const MM = 1.05

/** One typed line of the page: height is a whole number of ruled lines, and it rests on the rule. */
function Row({
  className,
  lines = 1,
  size,
  children,
  ...rest
}: {
  readonly className?: string | undefined
  readonly lines?: number
  /** The type's size in cqw: the box only ever shrinks it, to 2.35. */
  readonly size: number
  readonly children: ReactNode
  readonly 'data-household-name'?: true
  /** A link or an address: it may break anywhere a long one needs. */
  readonly 'data-address'?: true
}) {
  const style = { '--n': String(lines), '--size': `${size}cqw` } as CSSProperties
  return (
    <div
      className={cx(styles['row'], lines === 1 && styles['one'], className)}
      style={style}
      {...TEXT}
      {...rest}
    >
      {children}
    </div>
  )
}

/** The ruled paper: the page **is** the sheet, so the ruling runs behind the image too. */
function Ruling({ surface }: { readonly surface: PrintSurface }) {
  const [w, h] = SHEET[surface]
  const y0 = TOP[surface] * MM
  const major: string[] = []
  const minor: string[] = []
  for (let y = y0 - 8 * Math.ceil(y0 / 8); y < h; y += 8) {
    major.push(`M0 ${y.toFixed(2)}H${w}`)
    for (const k of [2, 4, 6]) minor.push(`M0 ${(y + k).toFixed(2)}H${w}`)
  }
  const vertical: string[] = []
  for (let x = 7.75; x < w; x += 8) vertical.push(`M${x} 0V${h}`)
  return (
    <svg className={styles['rule']} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <path d={major.join('')} className={styles['ruleMajor']} />
      <path d={minor.join('')} className={styles['ruleMinor']} />
      <path d={vertical.join('')} className={styles['ruleGrid']} />
      <path d={`M14.4 0V${h}M15.9 0V${h}`} className={styles['ruleMargin']} />
    </svg>
  )
}

/** The pen's loop round a word: a wobbly stroke that overshoots where it started. */
const CIRCLE =
  'M10 31 C 6 12, 38 3, 62 5 C 92 8, 100 25, 86 39 C 70 50, 26 50, 12 40 C 4 33, 7 21, 22 14 C 27 11, 31 10, 36 9'

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** « the word » with one of its words circled, and the last word glued to the closing mark. */
function Quote({
  message,
  circled,
  lang,
}: {
  readonly message: string
  readonly circled: string | null
  readonly lang: string
}) {
  const set = useSetText()
  const [open, close] = quotesOf(lang)
  const at = circled === null ? -1 : wordIndexIn(message, circled)
  const head = at < 0 ? message : message.slice(0, at)
  const word = at < 0 || circled === null ? '' : message.slice(at, at + circled.length)
  const tail = at < 0 || circled === null ? '' : message.slice(at + circled.length)
  // The last word keeps the closing mark: it never sits alone at the start of a line.
  const glue = (text: string): ReactNode => {
    const k = text.lastIndexOf(' ')
    return (
      <>
        {set(text.slice(0, k + 1))}
        <span className={styles['nowrap']}>
          {set(text.slice(k + 1))}
          {close}
        </span>
      </>
    )
  }
  if (at < 0)
    return (
      <>
        {open}
        {glue(message)}
      </>
    )
  const ring = (
    <span className={styles['circled']} data-circled="">
      {set(word)}
      <svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true">
        <path d={CIRCLE} />
      </svg>
    </span>
  )
  if (!tail.includes(' ')) {
    return (
      <>
        {open}
        {set(head)}
        <span className={styles['nowrap']}>
          {ring}
          {set(tail)}
          {close}
        </span>
      </>
    )
  }
  return (
    <>
      {open}
      {set(head)}
      {ring}
      {glue(tail)}
    </>
  )
}

/** The stamp, in the host's colour: the answer date, or « à noter » when nothing can be answered. */
function Stamp({
  invitation,
  className,
}: {
  readonly invitation: PrintCardInvitation
  readonly className: string | undefined
}) {
  const t = useTranslations().guestInvite.card
  const set = useSetText()
  const [first, second] =
    invitation.reply === null ? [t.noted, invitation.dayMonth] : [t.replyBefore, invitation.reply]
  return (
    <div className={cx(styles['stamp'], className)} data-ornament="">
      <div className={styles['stampLine']} {...TEXT}>
        {set(first)}
      </div>
      <div className={styles['stampLine']} {...TEXT}>
        {set(second)}
      </div>
    </div>
  )
}

/** Where the guest answers or reads on: the link, as « Répondre : … » only while replies are on. */
function LinkLine({
  invitation,
  link,
  className,
  lines = 2,
}: {
  readonly invitation: PrintCardInvitation
  readonly link: string
  readonly className?: string | undefined
  readonly lines?: number
}) {
  const t = useTranslations().guestInvite.card
  return (
    <Row className={cx(styles['link'], className)} lines={lines} size={3.3} data-address>
      {invitation.replyOn ? t.replyLink : t.detailsLink}
      {link}
    </Row>
  )
}

/** The readable link without the sentence the other designs wrap it in. */
const bareLink = (invitation: PrintCardInvitation): string =>
  invitation.link.trim().split(/\s+/u).pop() ?? invitation.link

/**
 * How many ruled lines the host's word may take. `used` counts the rows of the other texts (date,
 * place, address, household, tenue, the link of an image); the « Sujet » row, the gap and the title
 * are fixed. `cap` is what the surface holds before something else is in the way: the
 * photograph or the programme on paper (row 9 to 10), the margin of the bottom edge on an image.
 */
const wordLines = (surface: PrintSurface, used: number, programme: boolean): number => {
  const fixed = surface === 'story' ? 6 : 4
  const cap = surface === 'paper' ? (programme ? 9 : 10) : surface === 'square' ? 10 : 19
  return Math.max(1, Math.min(surface === 'story' ? 4 : 3, cap - fixed - used))
}

/**
 * Cahier Seyès: a page of an exercise book. « Sujet : » and the party on the ruled lines, the date
 * in highlighter, a word circled in the host's pen, the QR taped on (paper) and a stamp in the
 * host's colour. The paper card keeps a column on the left for the photo, or for the programme.
 */
export function Seyes({
  texts,
  invitation,
  household,
  qr,
  photoUrl,
  surface,
  focusX,
  focusY,
}: DesignProps) {
  if (invitation === undefined) throw new Error('a Seyès card needs its invitation')
  const t = useTranslations().guestInvite.card
  const { locale } = useLocale()
  const set = useSetText()
  const paper = surface === 'paper'
  const story = surface === 'story'
  const address = invitation.address
  const addressLines = address === null ? 0 : address.length > 38 ? 2 : 1
  const hasVenue = invitation.venue !== null
  // A venue may hold 80 characters: one ruled line cuts a long one at the sheet's edge. The second line
  // is taken from the date, which needs one only: the page keeps its height, and the word stays clear of
  // the code.
  const venueLines = invitation.venue === null ? 0 : invitation.venue.length > 38 ? 2 : 1
  const hasProgramme = paper && invitation.moments.length > 0
  const used =
    1 +
    (story ? 1 + 4 : 2) +
    1 +
    (hasVenue ? 1 : 0) +
    addressLines +
    1 +
    (household === undefined ? 0 : 1) +
    (invitation.dress === null ? 0 : 1) +
    (paper ? 0 : 2)
  const lines = wordLines(surface, used, hasProgramme)
  // As in the mock-up: the weekday, the day, the month and the start (« Samedi 13 mars, 20 h »). The year and
  // the end time made the line the narrowest of the page once shrunk to fit; the page of the invitation has them.
  const start = invitation.hours.split(' – ')[0] ?? ''
  const date = capital(invitation.dayLong) + (start === '' ? '' : `, ${start}`)
  const flow = { '--y0': `${TOP[surface]}cqw` } as CSSProperties
  const link = bareLink(invitation)
  const photo = paper && photoUrl !== null && !hasProgramme

  return (
    <div className={styles['page']} data-surface={surface}>
      <Ruling surface={surface} />
      {story ? <Binding /> : null}
      <div className={styles['flow']} style={flow}>
        <Row size={4.2}>{t.subject}</Row>
        <div className={styles['gap']} aria-hidden="true" />
        <Row
          className={cx(styles['title'], story && styles['storyTitle'])}
          lines={story ? 4 : 2}
          size={story ? 8.4 : 6.6}
        >
          {set(texts.title)}
        </Row>
        <Row className={styles['date']} lines={venueLines === 2 ? 1 : 2} size={4.9}>
          <span className={styles['highlight']}>{set(date)}</span>
        </Row>
        {hasVenue ? (
          <Row lines={venueLines} size={4.3}>
            {set(invitation.venue ?? '')}
            {address === null ? null : ','}
          </Row>
        ) : null}
        {address === null ? null : (
          <Row lines={addressLines} size={4.3} data-address>
            {address.replace(/\s*\n\s*/g, ', ')}
          </Row>
        )}
        {household === undefined ? null : (
          <Row size={4.2} data-household-name>
            {t.forHousehold}
            {set(household)}
          </Row>
        )}
        {invitation.message === null ? null : (
          <Row className={styles['word']} lines={lines} size={4}>
            <Quote message={invitation.message} circled={invitation.circled} lang={locale} />
            {invitation.more === null ? null : <> {set(invitation.more)}</>}
          </Row>
        )}
        {invitation.dress === null ? null : (
          <Row size={4}>
            {t.dress}
            {set(invitation.dress)}
          </Row>
        )}
        {paper ? null : (
          <LinkLine invitation={invitation} link={link} className={styles['replyLine']} />
        )}
      </div>
      {hasProgramme ? (
        <div className={styles['side']} style={{ '--row': '9' } as CSSProperties}>
          <Row className={styles['sideHead']} size={3.5}>
            {t.programme}
          </Row>
          {invitation.moments.map((moment) => (
            <Row key={`${moment.when}|${moment.label}`} className={styles['moment']} size={3.1}>
              {moment.when === '' ? null : <b>{set(moment.when)}</b>}
              {set(moment.label)}
            </Row>
          ))}
        </div>
      ) : null}
      {photo ? (
        <>
          <div
            className={styles['photo']}
            style={{ '--fx': `${focusX}%`, '--fy': `${focusY}%` } as CSSProperties}
            data-ornament=""
          >
            <Photo url={photoUrl} />
          </div>
          <div className={cx(styles['tape'], styles['tapePhoto'])} data-ornament="" />
        </>
      ) : null}
      <Stamp
        invitation={invitation}
        className={
          story
            ? styles['stampStory']
            : surface === 'square'
              ? styles['stampSquare']
              : styles['stampPaper']
        }
      />
      {paper ? (
        <>
          <LinkLine invitation={invitation} link={link} className={styles['sideLink']} />
          <div className={styles['qrSpot']}>{qr}</div>
          <div className={cx(styles['tape'], styles['tapeQrA'])} data-ornament="" />
          <div className={cx(styles['tape'], styles['tapeQrB'])} data-ornament="" />
        </>
      ) : null}
    </div>
  )
}

/** A notebook's spiral across the top of the story, and three punched holes down its left edge. */
function Binding() {
  const rings = Array.from({ length: 17 }, (_, i) => i)
  return (
    <>
      <svg className={styles['spiral']} viewBox="0 0 100 12" aria-hidden="true">
        {rings.map((i) => (
          <g key={i}>
            <rect
              x={5.8 + i * 5.45}
              y="2.1"
              width="1.5"
              height="6"
              rx=".75"
              className={styles['ring']}
            />
            <circle cx={6.55 + i * 5.45} cy="5.4" r="1.7" className={styles['ringEye']} />
          </g>
        ))}
      </svg>
      <div className={styles['holes']} aria-hidden="true">
        {[38, 88, 138].map((y) => (
          <i key={y} className={styles['hole']} style={{ top: `${y}cqw` }} data-ornament="" />
        ))}
      </div>
    </>
  )
}

/** The invitation-only designs that are drawn. Each PR of the lot adds its own (P7: Seyès, P8: Ronéo, P9: Carnet de bal, ...). */
export const INVITATION_LAYOUTS: Readonly<
  Record<Exclude<InvitationOnlyDesign, UndrawnInvitationDesign>, (props: DesignProps) => ReactNode>
> = {
  seyes: Seyes,
  roneo: Roneo,
  carnet: Carnet,
  bocal: Bocal,
  cuvee: Cuvee,
}
