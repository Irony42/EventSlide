import { useId } from 'react'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { FaceQr, TableFace, Txt } from './TableFace'
import type {
  CarteFaceProps,
  DefisFaceProps,
  MenuFaceProps,
  PlaceFaceProps,
  TableCollectionDesign,
} from './tableCollections'
import { keepHyphens } from './keepHyphens'
import styles from './TableBistrot.module.css'

/**
 * Bistrot (spec 52 §4): a loyalty card with a « good for one photo » stamp, the bill, a menu with
 * the day's slate for the QR, and a book of matches for the name card. Surface: the host's paper;
 * the host's colour is the band, the stamp and the matchbook cover, the rest are the mock-up's own
 * inks (`--bis-*`, `TableBistrot.module.css`). Every word is in a strict text box (`Txt`); the
 * ring of the stamp is drawing, an SVG path.
 */

/** The circle the ring runs on, in the stamp's own units (a box of 100), and its length. */
const RING_RADIUS = 37
const RING_LENGTH = Math.round(2 * Math.PI * RING_RADIUS * 100) / 100
/** The ring's letters: their size, and the space between two before `textLength` spreads them. */
const RING_FONT = 10.5
const RING_SPACING = 1

/** About what a letter takes in Barlow Condensed 600, in em: enough to count the turns. */
const letterEm = (letter: string): number => {
  if (/[\sijl1I·.,:;!'’]/.test(letter)) return 0.21
  if (/[frt()-]/.test(letter)) return 0.3
  if (/[mwMW%@&#ŒœÆæ—…]/.test(letter)) return 0.62
  if (letter <= '\u024f' || /[–€“”]/.test(letter)) return 0.44
  // The face has no other letter. The fallback's fill a square in these scripts, and less in others.
  return /[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}\p{ExtPict}]/u.test(letter) ? 1 : 0.6
}

/**
 * The ring of the stamp: the words and the table, turned round the seal a whole number of times, never
 * cut: the whole number nearest to what the circle holds at `RING_SPACING`; `textLength` spreads the
 * rest between the letters. A single turn wider than the circle has its letters narrowed instead,
 * or they would lie over each other.
 */
const ringOf = (
  words: string,
  table: string | null,
): { readonly text: string; readonly adjust: 'spacing' | 'spacingAndGlyphs' } => {
  const phrase = `${table === null ? words : `${words} · ${table}`} · `
  // An accent on its own and an emoji's joiner take no room.
  const letters = [...phrase].filter((letter) => !/[\p{M}\p{Cf}]/u.test(letter))
  const width = letters.reduce((sum, letter) => sum + letterEm(letter), 0) * RING_FONT
  const turns = Math.max(1, Math.round(RING_LENGTH / (width + letters.length * RING_SPACING)))
  return {
    // The last space is a no-break one: SVG drops a plain one, and the ring would close too tight.
    text: `${phrase.repeat(turns).trimEnd()}\u00a0`,
    adjust: width > RING_LENGTH ? 'spacingAndGlyphs' : 'spacing',
  }
}

function Stamp({ words, table, mark }: { words: string; table: string | null; mark: string }) {
  const id = `ring-${useId().replace(/:/g, '')}`
  const ring = ringOf(words, table)
  // On the text and on its path: Firefox reads the length on the first only, WebKit on the second.
  const fit = { textLength: RING_LENGTH, lengthAdjust: ring.adjust }
  return (
    <svg className={styles['stamp']} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <path
          id={id}
          d={`M${50 - RING_RADIUS} 50 a${RING_RADIUS} ${RING_RADIUS} 0 1 1 ${2 * RING_RADIUS} 0 a${RING_RADIUS} ${RING_RADIUS} 0 1 1 ${-2 * RING_RADIUS} 0`}
        />
      </defs>
      <circle cx="50" cy="50" r="47" fill="none" stroke="currentColor" strokeWidth="3" />
      <circle cx="50" cy="50" r="28" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <text
        className={styles['stampRing']}
        fill="currentColor"
        fontSize={RING_FONT}
        letterSpacing={RING_SPACING}
        {...fit}
      >
        <textPath href={`#${id}`} {...fit}>
          {ring.text}
        </textPath>
      </text>
      <text className={styles['stampMark']} x="50" y="60" textAnchor="middle" fill="currentColor">
        {mark}
      </text>
    </svg>
  )
}

function Defis({ measure, qr, mark, title, tableLabel, missions }: DefisFaceProps) {
  const text = useTranslations().printKit.tableKit
  const kit = text.bistrot
  return (
    <TableFace className={cx(styles['defisIn'])} kind="defis" measure={measure}>
      <div className={styles['band']}>
        <Stamp words={kit.stampWords} table={tableLabel} mark={mark} />
        <Txt className={styles['bandTitle']}>{kit.loyaltyTitle}</Txt>
        <Txt className={styles['bandEvent']}>{keepHyphens(title)}</Txt>
      </div>
      <div className={styles['frame']}>
        <Txt as="ol" grow className={styles['cases']}>
          {missions.map((mission, index) => (
            <li key={index}>
              <span className={styles['spot']}>{index + 1}</span>
              <span>{mission}</span>
            </li>
          ))}
        </Txt>
      </div>
      <div className={styles['foot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['footText']}>
          <Txt className={styles['stampHere']}>{kit.stampHere}</Txt>
          <Txt className={styles['loyaltyHow']}>{kit.loyaltyHow}</Txt>
        </div>
      </div>
    </TableFace>
  )
}

function Carte({ measure, qr, prompt, title, tableLabel }: CarteFaceProps) {
  const kit = useTranslations().printKit.tableKit.bistrot
  return (
    <TableFace className={cx(styles['carte'])} kind="carte" measure={measure}>
      <Txt className={styles['bill']}>{kit.bill}</Txt>
      <div className={styles['meta']}>
        <Txt className={styles['metaTitle']}>{keepHyphens(title)}</Txt>
        {tableLabel === null ? null : <Txt className={styles['metaTable']}>{tableLabel}</Txt>}
      </div>
      <div className={styles['dots']} />
      <Txt grow className={styles['line']}>
        <span className={styles['qty']}>{kit.billQty}</span>
        {prompt}
      </Txt>
      <div className={styles['total']}>
        <Txt className={styles['totalLabel']}>{kit.billTotal}</Txt>
        <Txt className={styles['totalValue']}>{kit.billOne}</Txt>
      </div>
      <div className={styles['billFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <Txt className={styles['billCta']}>{kit.billCta}</Txt>
      </div>
    </TableFace>
  )
}

function Menu({ measure, qr, title, courses }: MenuFaceProps) {
  const text = useTranslations().printKit.tableKit
  const kit = text.bistrot
  return (
    <TableFace className={cx(styles['menu'])} kind="menu" measure={measure}>
      <Txt className={styles['menuBig']}>{text.menuTitle}</Txt>
      <Txt className={styles['menuEvent']}>{keepHyphens(title)}</Txt>
      <svg className={styles['ornament']} viewBox="0 0 120 10" aria-hidden="true">
        <path d="M2 5h44M74 5h44" stroke="currentColor" strokeWidth="0.8" />
        <path
          d="M50 5c3-4 7-4 10 0c3 4 7 4 10 0c-3-4-7-4-10 0c-3 4-7 4-10 0z"
          fill="none"
          stroke="currentColor"
          strokeWidth="0.9"
        />
        <circle cx="60" cy="5" r="1.3" fill="currentColor" />
      </svg>
      {courses.length === 0 ? (
        <div className={styles['blanks']} aria-hidden="true">
          <span />
          <span />
          <span />
          <span />
        </div>
      ) : (
        <Txt as="ol" grow className={styles['courses']}>
          {courses.map((course, index) => (
            <li key={index}>
              {course.label === '' ? null : <h4>{course.label}</h4>}
              <div>
                {course.dishes.map((dish, at) => (
                  <span key={at}>
                    {at === 0 ? null : <span className={styles['or']}>{text.menuOr}</span>}
                    <span>{dish}</span>
                  </span>
                ))}
              </div>
            </li>
          ))}
        </Txt>
      )}
      <div className={styles['slate']}>
        <div className={styles['slateQr']}>
          <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        </div>
        <div className={styles['slateText']}>
          <Txt className={styles['slateMain']}>{kit.slate}</Txt>
          <Txt className={styles['slateHow']}>{kit.slateHow}</Txt>
        </div>
      </div>
    </TableFace>
  )
}

function PlaceFront({ measure, person, tableLabel }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  const name = person.name !== '' ? person.name : text.companionOf(person.ofGuest ?? '')
  return (
    <TableFace className={cx(styles['front'])} kind="front" measure={measure}>
      <div className={styles['cover']}>
        <Txt grow className={styles['name']}>
          <span className={styles['nameIn']}>{keepHyphens(name)}</span>
        </Txt>
        {tableLabel === null ? null : <Txt className={styles['tableMark']}>{tableLabel}</Txt>}
      </div>
      <Txt className={styles['lid']}>{text.bistrot.lid}</Txt>
      <div className={styles['striker']} />
    </TableFace>
  )
}

function PlaceBack({ measure, qr, person }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  return (
    <TableFace className={cx(styles['back'])} kind="back" measure={measure}>
      <div className={styles['matches']} aria-hidden="true">
        {Array.from({ length: 6 }, (_, at) => (
          <span key={at} className={styles['match']} />
        ))}
      </div>
      <div className={styles['right']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['backText']}>
          <Txt className={styles['hello']}>
            {keepHyphens(
              person.first === '' ? text.placeHelloNameless : text.placeHello(person.first),
            )}
          </Txt>
          <Txt className={styles['strike']}>{text.bistrot.strike}</Txt>
          {person.meal === null ? null : (
            <Txt className={styles['meal']}>{text.bistrot.tonight(person.meal)}</Txt>
          )}
        </div>
      </div>
    </TableFace>
  )
}

export const BISTROT: TableCollectionDesign = {
  Defis,
  Carte,
  Menu,
  PlaceFront,
  PlaceBack,
}
