import { type CSSProperties, type ReactNode } from 'react'
import { cx } from '../../../design-system/classNames'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { quotesOf } from '../../../lib/print/quotes'
import type { DesignProps, PrintCardInvitation, PrintSurface } from './PrintCard'
import { TEXT, useSetText } from './PrintCardNewDesigns'
import styles from './PrintInvitationCarnet.module.css'

/**
 * Carnet de bal (spec 46 §6.3): a dance card with a cord. The programme of the evening, drawn from
 * the moments of the replies' form (`programmeOf`, through `inviteCardOf`), is the **matter** of the
 * design, not an option: the last line is left empty (« Votre danse : »), or says who the card is for
 * (« Pour : <foyer> ») on a card made for one household. With **no moment** the card falls back to
 * one large line of date and place, and no programme block.
 *
 * Three compositions: the A6 and A5 paper (a green band at the head, the cord down the left edge),
 * the square (a sheet pinned on a green ground), and the story (two sheets: the cover, then the
 * programme). The host's colour is the cord alone; no text depends on it.
 *
 * Every text is a box carrying `data-text data-fit data-fit-floor data-fit-strict` (§4.2): it only
 * shrinks, to 2.35cqw, and is then reported, never cut. The band, the sheets, the photograph and the
 * hole are `data-ornament`: no text crosses them.
 */

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** A box of text: placed by the caller's class, sized in cqw by `--size`, only ever shrunk. */
function Box({
  className,
  size,
  children,
  ...rest
}: {
  readonly className?: string | undefined
  /** The type's size in cqw: the box only ever shrinks it. */
  readonly size: number
  readonly children: ReactNode
  readonly 'data-household-name'?: true
  /** A place or a link: it may break at a hyphen (a name never does). */
  readonly 'data-address'?: true
}) {
  return (
    <div
      className={className}
      style={{ '--size': `${size}cqw` } as CSSProperties}
      {...TEXT}
      {...rest}
    >
      {children}
    </div>
  )
}

/** « the word », its last word glued to the closing mark so the mark never stands alone on a line. */
function Quoted({ message }: { readonly message: string }) {
  const { locale } = useLocale()
  const set = useSetText()
  const [open, close] = quotesOf(locale)
  const cut = message.lastIndexOf(' ')
  return (
    <>
      {open}
      {set(message.slice(0, cut + 1))}
      <span className={styles['nowrap']}>
        {set(message.slice(cut + 1))}
        {close}
      </span>
    </>
  )
}

/** The cord's strokes, in the host's colour: the line, the stitches of light along it, the tassel. */
function Cord({
  d,
  viewHeight,
  tassel,
}: {
  readonly d: string
  readonly viewHeight: number
  readonly tassel: readonly [number, number] | null
}) {
  let fringe = ''
  if (tassel !== null) {
    const [x, y] = tassel
    for (let i = 0; i < 15; i++) {
      const angle = (i - 7) * 0.15
      const length = 6.4 + (i % 3) * 0.6
      fringe += `M${x} ${y + 1}L${(x + Math.sin(angle) * length).toFixed(2)} ${(y + 1 + Math.cos(angle) * length).toFixed(2)}`
    }
  }
  return (
    <svg
      className={styles['cord']}
      viewBox={`0 0 100 ${viewHeight}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className={styles['cordLine']} d={d} />
      <path className={styles['cordStitch']} d={d} />
      {tassel === null ? null : (
        <>
          <path className={styles['tassel']} d={fringe} />
          <circle className={styles['ball']} cx={tassel[0]} cy={tassel[1]} r="1.5" />
        </>
      )}
    </svg>
  )
}

/** The pencil kept at the foot of the card, in line. */
function Pencil({ className }: { readonly className: string | undefined }) {
  return (
    <svg
      className={cx(styles['pencil'], className)}
      viewBox="0 0 64 7"
      aria-hidden="true"
      data-ornament=""
    >
      <rect x="0" y="1" width="6" height="5" rx="1" className={styles['pencilEraser']} />
      <rect x="6" y="1" width="2.2" height="5" className={styles['pencilBand']} />
      <rect x="8.2" y="1" width="40" height="5" className={styles['pencilBody']} />
      <path d="M48.2 1L62 3.5L48.2 6Z" className={styles['pencilWood']} />
      <path d="M58.6 2.7L62 3.5L58.6 4.3Z" className={styles['pencilLead']} />
      <path d="M8.2 3.5H48" className={styles['pencilShine']} />
    </svg>
  )
}

/** The place and the address, on one line. */
const placeOf = (invitation: PrintCardInvitation): string =>
  [invitation.venue, invitation.address?.replace(/\s*\n\s*/g, ', ') ?? null]
    .filter((part) => part !== null && part !== '')
    .join(', ')

/** The readable link without the sentence the other designs wrap it in. */
const bareLink = (invitation: PrintCardInvitation): string =>
  invitation.link.trim().split(/\s+/u).pop() ?? invitation.link

/** What each composition draws the cord with: its path, the height of its box and its tassel. */
const CORD: Readonly<
  Record<
    PrintSurface,
    {
      readonly d: string
      readonly height: number
      readonly tassel: readonly [number, number] | null
    }
  >
> = {
  paper: {
    d: 'M16.5 4.2C9 3.8 7 10 11.3 11.5S12.5 20 10.4 28S8.6 46 9.8 56S9.5 62 9.5 66',
    height: 141.4,
    tassel: [9.5, 67],
  },
  square: {
    d: 'M20 5C11 4 10 12 13.2 12.6S16 20 12 28S8 52 10.5 78S6 94 12 98',
    height: 100,
    tassel: null,
  },
  story: {
    d: 'M23 8.4C14 7.5 13 15 16.2 15.5S19 24 14 40S8 60 14 80S10 120 14 150S10 172 12 176',
    height: 177.8,
    tassel: null,
  },
}

export function Carnet({
  texts,
  invitation,
  household,
  qr,
  photoUrl,
  surface,
  focusX,
  focusY,
}: DesignProps) {
  if (invitation === undefined) throw new Error('a Carnet de bal card needs its invitation')
  const t = useTranslations().guestInvite.card
  const set = useSetText()
  const { short } = invitation
  const programme = !short && invitation.moments.length > 0
  const paper = surface === 'paper'
  const story = surface === 'story'
  const place = placeOf(invitation)
  // As in the mock-up, the date line gives the start (« 18 h 30 »); the end is on the page of the invitation.
  const start = invitation.hours.split(' – ')[0] ?? ''
  const date =
    capital(invitation.dayLong) +
    (short
      ? invitation.year === null
        ? ''
        : ` ${invitation.year}`
      : start === ''
        ? ''
        : `, ${start}`)
  const withHousehold = household !== undefined
  const photo = photoUrl !== null

  // The head of the card: the title, and the date with the place under it.
  const title = (
    <Box className={styles['title']} size={story ? 9.4 : paper ? 8.2 : 7.4}>
      {set(texts.title)}
    </Box>
  )
  const dateBlock =
    short && story ? (
      <Box className={styles['when']} size={story ? 4.8 : 4.3}>
        <b>{set(date)}</b>
      </Box>
    ) : programme || story ? (
      <Box className={styles['when']} size={story ? 4.8 : 4.3} data-address>
        <b>{set(date)}</b>
        {short || place === '' ? null : <span>{set(place)}</span>}
      </Box>
    ) : null

  // The programme: the heading, the rows (the hour, a leader, the moment), the line left to fill.
  const programmeBlock = programme ? (
    <>
      <Box className={styles['heading']} size={story ? 4.4 : 3.6}>
        {set(t.eveningProgramme)}
      </Box>
      <Box className={styles['rows']} size={story ? 5 : 4}>
        {invitation.moments.map((moment) => (
          <div key={`${moment.when}|${moment.label}`} className={styles['row']} data-moment="">
            <b className={styles['hour']}>{moment.when === '' ? null : set(moment.when)}</b>
            <span className={styles['leader']} aria-hidden="true" />
            <span className={styles['moment']}>{set(moment.label)}</span>
          </div>
        ))}
      </Box>
    </>
  ) : null

  // The last line: « Pour : <foyer> » on a household's card, else « Votre danse : » and a line to fill.
  const lastLine = withHousehold ? (
    <Box className={cx(styles['last'], styles['forHousehold'])} size={4} data-household-name>
      {t.forHousehold}
      {set(household)}
    </Box>
  ) : programme ? (
    <Box className={cx(styles['last'], styles['dance'])} size={story ? 5 : 4}>
      <span>{t.dance}</span>
      <span className={styles['fill']} aria-hidden="true" />
    </Box>
  ) : null

  // With no moment: one large line of date and place, no programme block.
  const big = !programme ? (
    <Box className={styles['big']} size={story ? 8.6 : 9} data-address>
      <b>{set(short ? date : capital(invitation.dayLong))}</b>
      {short ? (
        <span className={styles['soon']}>{set(invitation.moreLabel)}</span>
      ) : (
        <>
          {invitation.hours === '' ? null : (
            <span className={styles['hours']}>{set(invitation.hours)}</span>
          )}
          {story || invitation.venue === null ? null : (
            <span className={styles['venue']}>{set(invitation.venue)}</span>
          )}
          {story || invitation.address === null ? null : (
            <span className={styles['where']}>
              {set(invitation.address.replace(/\s*\n\s*/g, ', '))}
            </span>
          )}
        </>
      )}
    </Box>
  ) : null

  const word =
    invitation.message !== null || invitation.dress !== null ? (
      <Box className={styles['word']} size={story ? 4.4 : 4.2}>
        {invitation.message === null ? null : <Quoted message={invitation.message} />}
        {invitation.message === null || invitation.more === null ? null : (
          <> {set(invitation.more)}</>
        )}
        {invitation.dress === null ? null : (
          <span className={styles['dress']}>
            {t.dress}
            {set(invitation.dress)}
          </span>
        )}
      </Box>
    ) : null

  const link = (
    <Box className={styles['link']} size={story ? 4 : 3.3} data-address>
      {invitation.replyOn ? t.replyLink : t.detailsLink}
      {bareLink(invitation)}
    </Box>
  )

  const picture = photo ? (
    <div
      className={styles['photo']}
      style={{ '--fx': `${focusX}%`, '--fy': `${focusY}%` } as CSSProperties}
      data-ornament=""
    >
      <img src={photoUrl} alt="" />
    </div>
  ) : null

  const cord = CORD[surface]
  const state = {
    'data-surface': surface,
    'data-programme': programme ? '' : undefined,
    'data-photo': photo ? '' : undefined,
    'data-household': withHousehold ? '' : undefined,
  }

  if (paper) {
    return (
      <div className={styles['page']} {...state}>
        <div className={styles['band']} data-ornament="" />
        <i className={styles['hole']} data-ornament="" />
        {title}
        {dateBlock}
        {programmeBlock}
        {big}
        {lastLine}
        {word}
        <Pencil className={styles['pencilPaper']} />
        {picture}
        <div className={styles['qrSpot']}>{qr}</div>
        <Cord d={cord.d} viewHeight={cord.height} tassel={cord.tassel} />
      </div>
    )
  }

  if (!story) {
    return (
      <div className={styles['page']} {...state}>
        <div className={styles['layer']}>
          <div className={styles['sheet']} data-ornament="" />
          <div className={styles['band']} data-ornament="" />
          <i className={styles['hole']} data-ornament="" />
          {title}
          {dateBlock}
          {programmeBlock}
          {big}
          {lastLine}
          {word}
          {link}
          {picture}
          <Cord d={cord.d} viewHeight={cord.height} tassel={null} />
        </div>
      </div>
    )
  }

  // The story: the cover sheet (title, date, place), then the programme sheet, the cord across both.
  return (
    <div className={styles['page']} {...state}>
      <div className={styles['layerTop']}>
        <div className={cx(styles['sheet'], styles['sheetTop'])} data-ornament="" />
        <i className={styles['hole']} data-ornament="" />
        {title}
        {dateBlock}
        {picture}
      </div>
      <div className={styles['layerBottom']}>
        <div className={cx(styles['sheet'], styles['sheetBottom'])} data-ornament="" />
        {programmeBlock}
        {big}
        {lastLine}
        {word}
        {link}
      </div>
      <Cord d={cord.d} viewHeight={cord.height} tassel={null} />
    </div>
  )
}
