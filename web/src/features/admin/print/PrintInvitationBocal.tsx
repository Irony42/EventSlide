import { useId, type CSSProperties, type ReactNode } from 'react'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import {
  bareLink,
  capital,
  oneLine,
  splitOccasion,
  startOf,
} from '../../../lib/print/invitationLines'
import type { DesignProps } from './PrintCard'
import { TEXT, useSetText } from './PrintCardNewDesigns'
import { Photo } from './PrintCardParts'
import styles from './PrintInvitationBocal.module.css'

/**
 * Bocal (spec 46 §6.4): a jar of jam. A gingham lid with a scalloped edge and a bow of twine, and a
 * white label on the jar that parodies the preserve's mentions: « Mis en fête le », « À consommer
 * sans modération chez », « Contient : des amis » (which becomes « Pour : <foyer> » on a card made for
 * one household). The host's colour is the gingham; the ink of the label is fixed.
 *
 * Three compositions: the A6 and A5 paper (the lid, the label tilted 1.5°, the QR in its corner), the
 * square (a gingham ground, the label pinned in the middle, the link written under the mentions) and
 * the story (the lid, the label, then the link). The programme of the evening, when the host prints
 * it, is the label's « Composition : » list.
 *
 * **Eco mode**: the gingham is a 25 % screen (one pale square per cell) and the lid stays readable.
 *
 * Every text is a box carrying `data-text data-fit data-fit-floor data-fit-strict` (§4.2): it only
 * shrinks, to 2.35cqw, and is then reported, never cut. The lid, the bow, the label, the flags and the
 * photograph are `data-ornament`: no text crosses them.
 */

/** One pattern of the gingham: cells of `cell` cqw, the host's colour on rose bands (or a 25 % screen in eco). */
function Gingham({
  id,
  cell,
  eco,
}: {
  readonly id: string
  readonly cell: number
  readonly eco: boolean
}) {
  return (
    <pattern id={id} width={2 * cell} height={2 * cell} patternUnits="userSpaceOnUse">
      {eco ? (
        <rect width={cell} height={cell} className={styles['ecoCell']} />
      ) : (
        <>
          <rect width={2 * cell} height={cell} className={styles['rose']} />
          <rect width={cell} height={2 * cell} className={styles['rose']} />
          <rect width={cell} height={cell} className={styles['colour']} />
        </>
      )}
    </pattern>
  )
}

/** The scalloped lower edge of the lid: a zigzag from the right to the left. */
const ZIG_BOTTOM = 26
const zigzag = (): string => {
  let path = ''
  const n = 26
  const step = (98.5 - 1.5) / n
  for (let i = 0; i <= n; i++) {
    path += ` L${(98.5 - i * step).toFixed(2)} ${ZIG_BOTTOM + (i % 2 === 1 ? 0 : 3.2)}`
  }
  return path
}
const LID = `M15 3 H85 L98.5 ${ZIG_BOTTOM}${zigzag()} L1.5 ${ZIG_BOTTOM} Z`
const PLEATS = Array.from({ length: 9 }, (_, i) => {
  const x1 = 18 + i * 8
  const x2 = 6 + i * 11.1
  return `M${x1} 3Q${(x1 + (x2 - x1) * 0.3).toFixed(2)} 16 ${x2.toFixed(2)} ${ZIG_BOTTOM - 1}`
}).join('')
const STRING = `M2 ${ZIG_BOTTOM + 4.6}Q50 ${ZIG_BOTTOM + 7.2} 98 ${ZIG_BOTTOM + 4.6}`

/** The twine's bow: two loops and two tails, in the string's colour. */
function Bow() {
  return (
    <g className={styles['bow']}>
      <path d="M20 15C12 3 3 9 11 16C16 20 20 17 20 15C28 3 37 9 29 16C24 20 20 17 20 15" />
      <path d="M19 17C16 22 14 26 12 29M21 17C25 22 27 25 29 28" />
    </g>
  )
}

/** The lid of the jar, across the top of the paper and the story: gingham, pleats, string and a bow. */
function Lid({ eco }: { readonly eco: boolean }) {
  const id = useId()
  const b = ZIG_BOTTOM
  return (
    <svg
      className={styles['lid']}
      viewBox="0 0 100 33"
      preserveAspectRatio="xMidYMin meet"
      aria-hidden="true"
      data-ornament=""
    >
      <defs>
        <Gingham id={id} cell={2.7} eco={eco} />
      </defs>
      <path d={LID} fill={`url(#${id})`} />
      <path d={PLEATS} className={styles['pleats']} />
      <path d={STRING} className={styles['twine']} />
      <path d={STRING} className={styles['twineStitch']} />
      <g className={styles['lidBow']}>
        <path
          d={`M64 ${b + 5.9}C56 ${b + 0.5} 52 ${b + 6} 60 ${b + 7.5}C66 ${b + 8.2} 66 ${b + 5.9} 64 ${b + 5.9}C72 ${b + 0.5} 76 ${b + 6} 68 ${b + 7.5}C62 ${b + 8.2} 62 ${b + 5.9} 64 ${b + 5.9}`}
        />
        <path
          d={`M63 ${b + 7}C60 ${b + 11} 58 ${b + 14} 56 ${b + 12.5}M65 ${b + 7}C68 ${b + 11} 70 ${b + 13.5} 72 ${b + 12.2}`}
        />
      </g>
    </svg>
  )
}

/** The square's ground: gingham all over, cells of 4.2 cqw. */
function Ground({ eco }: { readonly eco: boolean }) {
  const id = useId()
  return (
    <svg
      className={styles['ground']}
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      aria-hidden="true"
      data-ornament=""
    >
      <defs>
        <Gingham id={id} cell={4.2} eco={eco} />
      </defs>
      <rect width="100" height="100" fill={`url(#${id})`} />
    </svg>
  )
}

/** The bow knotted on the square's ground, above the label. */
function BowOnGround() {
  return (
    <svg className={styles['groundBow']} viewBox="0 0 40 30" aria-hidden="true" data-ornament="">
      <Bow />
    </svg>
  )
}

/** A box of text: sized by the stylesheet, only ever shrunk. */
function Box({
  className,
  children,
  ...rest
}: {
  readonly className?: string | undefined
  readonly children: ReactNode
  readonly 'data-household-name'?: true
  /** A place or a link: it may break at a hyphen (a name never does). */
  readonly 'data-address'?: true
}) {
  return (
    <div className={className} {...TEXT} {...rest}>
      {children}
    </div>
  )
}

/** A mention and the line the label writes under it. */
function Item({ mention, children }: { readonly mention: string; readonly children: ReactNode }) {
  return (
    <>
      <div className={styles['mention']}>{mention}</div>
      <div className={styles['value']}>{children}</div>
    </>
  )
}

export function Bocal({
  texts,
  invitation,
  household,
  qr,
  photoUrl,
  surface,
  focusX,
  focusY,
}: DesignProps) {
  if (invitation === undefined) throw new Error('a Bocal card needs its invitation')
  const t = useTranslations().guestInvite.card
  const { locale } = useLocale()
  const set = useSetText()
  const { short, eco } = invitation
  const paper = surface === 'paper'
  const square = surface === 'square'
  const story = surface === 'story'
  const photo = photoUrl !== null
  const [occasion, rest] = splitOccasion(texts.title, t.jarOccasions, t.jarDefault)
  // « chez » is on the jar already: « À consommer sans modération chez Léa ».
  const venue =
    invitation.venue === null
      ? null
      : locale === 'fr'
        ? invitation.venue.replace(/^chez\s+/iu, '')
        : invitation.venue
  const where = [venue, invitation.address === null ? null : oneLine(invitation.address)]
    .filter((part) => part !== null && part !== '')
    .join(', ')
  const when =
    capital(invitation.dayLong) +
    (short
      ? invitation.year === null
        ? ''
        : ` ${invitation.year}`
      : startOf(invitation.hours) === ''
        ? ''
        : `, ${startOf(invitation.hours)}`)
  const programme = !short && invitation.moments.length > 0
  const link = bareLink(invitation)

  const state = {
    'data-surface': surface,
    'data-photo': photo ? '' : undefined,
    'data-eco': eco ? '' : undefined,
    'data-programme': programme ? '' : undefined,
    'data-household': household !== undefined ? '' : undefined,
  }

  const label = (
    <div className={styles['label']} data-ornament="">
      <div className={styles['head']}>
        <i className={styles['flag']} data-ornament="" />
        <Box className={styles['occasion']}>{set(occasion)}</Box>
        <i className={styles['flag']} data-ornament="" />
      </div>
      {photo ? (
        <div
          className={styles['photo']}
          style={{ '--fx': `${focusX}%`, '--fy': `${focusY}%` } as CSSProperties}
          data-ornament=""
        >
          <Photo url={photoUrl} />
        </div>
      ) : null}
      <div className={styles['flow']}>
        <Box className={styles['title']}>{set(rest)}</Box>
        {household === undefined ? (
          <Box className={styles['contains']}>
            {short || photo ? t.jarContains : t.jarContainsMore}
          </Box>
        ) : (
          <Box className={styles['contains']} data-household-name>
            {t.forHousehold}
            {set(household)}
          </Box>
        )}
        <Box className={styles['items']}>
          <Item mention={t.jarMadeOn}>{set(when)}</Item>
          <Item mention={short ? t.jarEatSoon : t.jarEatAt}>
            {short ? t.jarAddressSoon : set(where)}
          </Item>
          {programme ? (
            <div className={styles['composition']}>
              <div className={styles['mention']}>{t.jarComposition}</div>
              {invitation.moments.map((moment) => (
                <div key={`${moment.when}|${moment.label}`} className={styles['moment']}>
                  <b>{moment.when === '' ? null : set(moment.when)}</b>
                  <span>{set(moment.label)}</span>
                </div>
              ))}
            </div>
          ) : short ? null : (
            <>
              {invitation.dress === null ? null : (
                <Item mention={t.jarDress}>{set(invitation.dress)}</Item>
              )}
              {invitation.message === null ? null : (
                <Item mention={t.jarAdvice}>
                  {set(invitation.message)}
                  {invitation.more === null ? null : <> {set(invitation.more)}</>}
                </Item>
              )}
            </>
          )}
        </Box>
      </div>
      {paper ? (
        <div className={styles['qrSpot']}>{qr}</div>
      ) : square ? (
        <Box className={styles['linkRow']} data-address>
          {invitation.replyOn ? t.replyLink : t.detailsLink}
          {link}
        </Box>
      ) : null}
    </div>
  )

  return (
    <div className={styles['page']} {...state}>
      {square ? <Ground eco={eco} /> : <Lid eco={eco} />}
      {label}
      {square ? <BowOnGround /> : null}
      {story ? (
        <>
          <Box className={styles['open']}>{t.jarOpen}</Box>
          <Box className={styles['openLink']} data-address>
            {link}
          </Box>
        </>
      ) : null}
    </div>
  )
}
