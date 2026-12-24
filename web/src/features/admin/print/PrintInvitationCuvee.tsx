import { Fragment, type CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { bareLink, capital, oneLine, placeOf, startOf } from '../../../lib/print/invitationLines'
import { quotesOf } from '../../../lib/print/quotes'
import type { DesignProps, PrintSurface } from './PrintCard'
import { TEXT, useSetText } from './PrintCardNewDesigns'
import { Photo } from './PrintCardParts'
import styles from './PrintInvitationCuvee.module.css'

/**
 * Cuvée (spec 46 §6.5): the label of a bottle given as a present. A collar (« Mis en fête à la
 * propriété »), an **oval cartouche** with a double rule that holds the title, the vintage drawn from
 * the date and either the host's photograph or « Appellation Soirée Contrôlée », the date and the
 * place under it, and a back label at the foot whose QR plays the bar code, with the jokes
 * (« Teneur en bons moments : 100 % »). The host's colour is the bottle green (`--pd-tone`, a fixed
 * lightness: the ink and the full collar read on white). Only the host's title is printed: the app
 * never adds « Cuvée ».
 *
 * Three compositions: the A6 and A5 paper (the label alone), the square (the label on a green panel)
 * and the story (a bottle's neck over the label, the link under it).
 *
 * **No text ever crosses the cartouche**: every text that is in the oval sits inside its inner rule
 * (`data-oval` on the drawing, measured by `tests/e2e/fixtures/textFit.ts`); every other text is
 * clear of it. Every text is a box carrying `data-text data-fit data-fit-floor data-fit-strict`
 * (§4.2): it only shrinks, to 2.35cqw, and is then reported, never cut.
 */

interface Place {
  /** The label's own width and height, and where it sits on the page (cqw). */
  readonly w: number
  readonly h: number
  readonly left: number
  readonly top: number
  readonly collar: { readonly y: number; readonly h: number }
  readonly oval: { readonly cy: number; readonly rx: number; readonly ry: number }
  readonly date: { readonly y: number; readonly h: number }
  readonly back: { readonly y: number; readonly h: number; readonly qr: boolean }
}

const PLACES: Readonly<Record<PrintSurface, Place>> = {
  paper: {
    w: 88,
    h: 134,
    left: 6,
    top: 3,
    collar: { y: 3, h: 9.5 },
    oval: { cy: 42.5, rx: 41, ry: 28.5 },
    date: { y: 72, h: 17.5 },
    back: { y: 90, h: 43.5, qr: true },
  },
  square: {
    w: 80,
    h: 88,
    left: 10,
    top: 6,
    collar: { y: 4, h: 8 },
    oval: { cy: 33.5, rx: 35, ry: 20.5 },
    date: { y: 55, h: 17.5 },
    back: { y: 73, h: 14.5, qr: false },
  },
  story: {
    w: 80,
    h: 104,
    left: 10,
    top: 55,
    collar: { y: 5, h: 9 },
    oval: { cy: 42, rx: 35, ry: 23 },
    date: { y: 66.5, h: 19.5 },
    back: { y: 88, h: 14, qr: false },
  },
}

/** A placed box: its place in the label, in cqw, as custom properties the stylesheet reads. */
const at = (x: number, y: number, w: number, h: number, size?: number): CSSProperties =>
  ({
    '--x': x,
    '--y': y,
    '--w': w,
    '--h': h,
    ...(size === undefined ? {} : { '--size': `${size}cqw` }),
  }) as CSSProperties

/** A link breaks after a slash, never inside a segment (an identifier is not cut in two). */
function Link({ value }: { readonly value: string }) {
  const parts = value.split('/')
  return (
    <>
      {parts.map((part, index) => (
        <Fragment key={`${index}|${part}`}>
          <span className={styles['nowrap']}>
            {part}
            {index < parts.length - 1 ? '/' : null}
          </span>
          {index < parts.length - 1 ? <wbr /> : null}
        </Fragment>
      ))}
    </>
  )
}

/** The bottle's neck, drawn over the green of the story. */
function Bottle() {
  return (
    <svg className={styles['bottle']} viewBox="0 0 100 60" aria-hidden="true" data-ornament="">
      <g fill="none">
        <path d="M44 0V16C44 24 36 28 30 40C27 46 26 54 26 60M56 0V16C56 24 64 28 70 40C73 46 74 54 74 60" />
        <path d="M43 7H57M43 12H57" />
      </g>
    </svg>
  )
}

export function Cuvee({
  texts,
  invitation,
  household,
  qr,
  photoUrl,
  surface,
  focusX,
  focusY,
}: DesignProps) {
  if (invitation === undefined) throw new Error('a Cuvée card needs its invitation')
  const t = useTranslations().guestInvite.card
  const { locale } = useLocale()
  const set = useSetText()
  const { short, collar } = invitation
  const l = PLACES[surface]
  const paper = surface === 'paper'
  const story = surface === 'story'
  const photo = photoUrl !== null
  const cx0 = l.w / 2
  const { cy, rx, ry } = l.oval
  const programme = !short && invitation.moments.length > 0
  const vintage = invitation.year
  const link = bareLink(invitation)
  const place = placeOf(invitation)
  const [open, close] = quotesOf(locale)

  // The title, the vintage and the appellation (or the photograph) live inside the oval.
  const titleW = rx * 1.08
  const titleSize = rx * (photo ? 0.17 : 0.205)
  const titleH = ry * (photo ? 0.46 : 0.6)
  const titleY = cy - ry * 0.6
  const vintageY = titleY + titleH + ry * 0.02
  const vintageSize = rx * 0.145
  const appellationY = cy + ry * (paper ? 0.42 : 0.32)

  const date =
    capital(invitation.day) +
    (short || startOf(invitation.hours) === '' ? '' : `, ${startOf(invitation.hours)}`)
  const dateX = paper ? 2 : 3
  const dateW = l.w - (paper ? 4 : 6)

  // The back label: the jokes and the link, or the household's name when the card is for one.
  const backQr = l.back.qr
  const hasHousehold = household !== undefined
  const b = l.back
  const message =
    invitation.message === null || short ? null : (
      <>
        {open}
        {set(invitation.message)}
        {invitation.more === null ? null : <> {set(invitation.more)}</>}
        {close}
      </>
    )

  const back = (
    <>
      <div className={styles['back']} style={at(2, b.y, l.w - 4, b.h)} data-ornament="" />
      {backQr ? (
        <div
          className={styles['backText']}
          style={at(5.2, b.y + 2.2, l.w - 5.2 - 39 - 5.8, b.h - 4.4)}
        >
          {hasHousehold ? (
            <div
              className={cx(styles['household'], styles['forHousehold'])}
              {...TEXT}
              data-household-name
              style={{ '--size': '3.4cqw' } as CSSProperties}
            >
              {t.forHousehold}
              {set(household)}
            </div>
          ) : null}
          <div
            className={styles['jokes']}
            {...TEXT}
            style={{ '--size': '3.4cqw' } as CSSProperties}
          >
            {programme ? (
              <>
                <p className={styles['grey']}>{t.cuveeTasting}</p>
                {invitation.moments.map((moment) => (
                  <p key={`${moment.when}|${moment.label}`} className={styles['moment']}>
                    <b>{moment.when === '' ? null : set(moment.when)}</b>{' '}
                    <span>{set(moment.label)}</span>
                  </p>
                ))}
              </>
            ) : (
              <>
                <p>
                  <b>{t.cuveeContent}</b>
                </p>
                {message === null || hasHousehold ? null : (
                  <p className={styles['soft']}>{message}</p>
                )}
                {hasHousehold ? null : <p className={styles['soft']}>{t.cuveeClean}</p>}
              </>
            )}
          </div>
          <div
            className={styles['linkLine']}
            {...TEXT}
            data-address
            style={{ '--size': '3.4cqw' } as CSSProperties}
          >
            {invitation.replyOn ? t.replyLink : t.detailsLink}
            <Link value={link} />
          </div>
        </div>
      ) : (
        <div className={styles['backText']} style={at(5, b.y + 2.2, l.w - 10, b.h - 4.4)}>
          {hasHousehold ? (
            <div
              className={cx(styles['household'], styles['forHousehold'])}
              {...TEXT}
              data-household-name
              style={{ '--size': '3.4cqw' } as CSSProperties}
            >
              {t.forHousehold}
              {set(household)}
            </div>
          ) : (
            <div
              className={styles['household']}
              {...TEXT}
              style={{ '--size': '3.4cqw' } as CSSProperties}
            >
              {t.cuveeContent}
            </div>
          )}
          {/* The story prints the link once, under the label (`reply`). */}
          {short || story ? null : (
            <div
              className={cx(styles['linkLine'], styles['once'])}
              {...TEXT}
              data-address
              style={{ '--size': '3.4cqw' } as CSSProperties}
            >
              {link}
            </div>
          )}
        </div>
      )}
      {backQr ? (
        <div
          className={styles['qrSpot']}
          style={at(l.w - 2 - 2.4 - 39, b.y + (b.h - 39) / 2, 39, 39)}
        >
          {qr}
        </div>
      ) : null}
    </>
  )

  const label = (
    <div className={styles['lab']} style={at(l.left, l.top, l.w, l.h)}>
      <div
        className={cx(styles['collar'], collar === 'full' && styles['collarFull'])}
        style={at(3, l.collar.y, l.w - 6, l.collar.h)}
        data-ornament=""
      >
        <div
          className={styles['collarText']}
          {...TEXT}
          style={{ '--size': paper ? '3.3cqw' : '3cqw' } as CSSProperties}
        >
          {t.cuveeCollar}
        </div>
      </div>
      <svg
        className={styles['oval']}
        style={at(cx0 - rx, cy - ry, 2 * rx, 2 * ry)}
        viewBox={`0 0 ${2 * rx} ${2 * ry}`}
        aria-hidden="true"
        data-ornament=""
        data-oval=""
        data-oval-inset="2"
      >
        <ellipse
          cx={rx}
          cy={ry}
          rx={rx - 0.3}
          ry={ry - 0.3}
          className={styles['rule']}
          strokeWidth=".55"
        />
        <ellipse
          cx={rx}
          cy={ry}
          rx={rx - 2}
          ry={ry - 2}
          className={styles['rule']}
          strokeWidth=".25"
        />
      </svg>
      <div
        className={styles['title']}
        style={at(cx0 - titleW / 2, titleY, titleW, titleH, titleSize)}
        {...TEXT}
      >
        <span>{set(texts.title)}</span>
      </div>
      {vintage === null || short ? null : (
        <div
          className={styles['vintage']}
          style={at(cx0 - rx * 0.6, vintageY, rx * 1.2, vintageSize * 1.2, vintageSize)}
          {...TEXT}
        >
          {t.cuveeVintage} {vintage}
        </div>
      )}
      {photo ? (
        <div
          className={styles['photo']}
          style={
            {
              ...at(cx0 - rx * 0.4, vintageY + ry * 0.33, rx * 0.8, ry * 0.44),
              '--fx': `${focusX}%`,
              '--fy': `${focusY}%`,
            } as CSSProperties
          }
          data-ornament=""
        >
          <Photo url={photoUrl} />
        </div>
      ) : (
        <div
          className={styles['appellation']}
          style={at(cx0 - rx * 0.55, appellationY, rx * 1.1, 4.6, 3.2)}
          {...TEXT}
        >
          {t.cuveeAppellation}
        </div>
      )}
      <div
        className={styles['date']}
        style={at(dateX, l.date.y, dateW, l.date.h, 3.4)}
        {...TEXT}
        data-address
      >
        <b>{set(date)}</b>
        {short ? (
          <span>{t.cuveeLater}</span>
        ) : (
          <>
            {place === '' ? null : (
              <span>
                {set(invitation.venue === null ? oneLine(invitation.address ?? '') : place)}
              </span>
            )}
            {invitation.dress === null ? null : (
              <em>
                {t.dress}
                {set(invitation.dress)}
              </em>
            )}
          </>
        )}
      </div>
      {back}
    </div>
  )

  const state = {
    'data-surface': surface,
    'data-photo': photo ? '' : undefined,
    'data-collar': collar,
    'data-programme': programme ? '' : undefined,
  }

  if (paper) {
    return (
      <div className={styles['page']} {...state}>
        {label}
      </div>
    )
  }
  return (
    <div className={styles['page']} {...state}>
      {story ? <Bottle /> : <div className={styles['frame']} data-ornament="" />}
      <div
        className={styles['panel']}
        style={story ? at(8, 49, 84, 112) : at(8, 6, 84, 88)}
        data-ornament=""
      />
      {label}
      {story ? (
        <div className={styles['reply']} style={at(0, 167, 100, 6, 4)} {...TEXT} data-address>
          {invitation.replyOn ? t.replyLink : t.detailsLink}
          {link}
        </div>
      ) : null}
    </div>
  )
}
