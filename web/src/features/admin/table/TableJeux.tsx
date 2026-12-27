import type { CSSProperties, ReactNode } from 'react'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { BOARD_PATH, gooseBoardOf, type GooseFiller } from '../../../lib/print/gooseBoard'
import { FaceQr, TableFace, Txt } from './TableFace'
import type {
  CarteFaceProps,
  DefisFaceProps,
  MenuFaceProps,
  PlaceFaceProps,
  TableCollectionDesign,
} from './tableCollections'
import { keepHyphens } from './keepHyphens'
import styles from './TableJeux.module.css'

/**
 * Jeux (spec 52 §4): a tarot blade for the menu, a goose board for the challenges, a « seven
 * families » card for each challenge and a playing card for the name card. Surface: the host's paper,
 * a game's red, blue, yellow and green; the host's colour is the red. The board's squares come from
 * `gooseBoardOf` (pure, tested); every word is in a strict text box (`Txt`).
 */

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'] as const

const DRAWINGS: Readonly<Record<GooseFiller, ReactNode>> = {
  goose: (
    <svg viewBox="0 0 60 44" aria-hidden="true">
      <path
        d="M10 30c4 8 22 10 34 4c6-3 8-9 6-14c-3 4-8 5-14 3c-6-2-9-8-9-13c0-5 4-8 8-7l6 1l-5-4c-7-2-14 2-14 10c0 6 3 10 6 13c-8-3-15-1-18 7z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="30" cy="7" r="1.4" fill="currentColor" />
      <path d="M24 38v5M32 39v4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  ),
  bridge: (
    <svg viewBox="0 0 60 44" aria-hidden="true">
      <path
        d="M4 30h52M4 22h52M10 22v8M50 22v8M14 30c4-10 28-10 32 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      <path
        d="M4 36c6-3 10 3 16 0s10 3 16 0s10 3 16 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  ),
  well: (
    <svg viewBox="0 0 60 44" aria-hidden="true">
      <path
        d="M16 40V24h28v16M16 30h28M16 35h28M30 24v16M23 30v5M37 30v5M12 24h36M14 24V8h32v16M10 8h40"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
    </svg>
  ),
}

const TONES = ['tonePrimary', 'toneBlue', 'toneYellow'] as const

function Defis({ measure, qr, title, tableLabel, missions }: DefisFaceProps) {
  const text = useTranslations().printKit.tableKit.jeux
  const captions: Readonly<Record<GooseFiller, string>> = {
    goose: text.goose,
    bridge: text.bridge,
    well: text.well,
  }
  const squares = gooseBoardOf(missions.length)
  return (
    <TableFace className={cx(styles['boardIn'])} kind="defis" measure={measure}>
      <div className={styles['grid']}>
        {squares.map((square, at) => {
          const [row, column] = BOARD_PATH[at]!
          const place = { gridRow: row + 1, gridColumn: column + 1 } satisfies CSSProperties
          if (square.kind === 'start' || square.kind === 'end') {
            return (
              <div key={at} className={cx(styles['cell'], styles['edge'])} style={place}>
                <Txt className={styles['edgeTitle']}>
                  {square.kind === 'start' ? text.start : text.finish}
                </Txt>
                {square.kind === 'end' ? (
                  <Txt className={styles['edgeText']}>{text.finishText}</Txt>
                ) : tableLabel === null ? null : (
                  <Txt className={styles['edgeText']}>{tableLabel}</Txt>
                )}
              </div>
            )
          }
          if (square.kind === 'filler') {
            return (
              <div key={at} className={cx(styles['cell'], styles['filler'])} style={place}>
                <Txt className={styles['fillerNo']}>{square.number}</Txt>
                <span className={styles['drawing']} data-drawing="" aria-hidden="true">
                  {DRAWINGS[square.filler]}
                </span>
                <Txt className={styles['fillerText']}>{captions[square.filler]}</Txt>
              </div>
            )
          }
          return (
            <div
              key={at}
              className={cx(styles['cell'], styles[TONES[square.number % 3] as string])}
              style={place}
            >
              <Txt className={styles['no']}>{square.number}</Txt>
              <span className={styles['check']} aria-hidden="true" />
              <Txt grow className={styles['challenge']}>
                {missions[square.index]}
              </Txt>
            </div>
          )
        })}
        <div className={styles['center']}>
          <div className={styles['centerText']}>
            <Txt className={styles['boardTitle']}>{text.boardTitle}</Txt>
            <Txt className={styles['boardEvent']}>{keepHyphens(title)}</Txt>
            <Txt grow className={styles['rules']}>
              {text.boardRules}
            </Txt>
          </div>
          <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        </div>
      </div>
    </TableFace>
  )
}

function Carte({ measure, qr, prompt, number, total, tableLabel }: CarteFaceProps) {
  const text = useTranslations().printKit.tableKit.jeux
  const families = [
    ['var(--pd-color)', 'var(--pd-on-color)'],
    ['var(--pd-jeu-blue)', 'var(--pd-paper)'],
    ['var(--pd-jeu-green)', 'var(--pd-paper)'],
    ['var(--pd-ink)', 'var(--pd-paper)'],
  ] as const
  const [family, on] = families[(number - 1) % families.length]!
  return (
    <TableFace
      className={cx(styles['carte'])}
      kind="carte"
      measure={measure}
      style={{ '--fam': family, '--fam-on': on } as CSSProperties}
    >
      <div className={styles['fam']}>
        <Txt className={styles['famSmall']}>{text.familyIn}</Txt>
        {tableLabel === null ? null : <Txt className={styles['famName']}>{tableLabel}</Txt>}
        <Txt className={styles['famSmall']}>{text.iAsk}</Txt>
      </div>
      <div className={styles['mid']}>
        <Txt className={styles['big']}>{number}</Txt>
        <Txt grow className={styles['prompt']}>
          {prompt}
        </Txt>
        <Txt className={styles['fams']}>
          {Array.from({ length: total }, (_, k) => (
            <span key={k} className={k + 1 === number ? styles['on'] : undefined}>
              {k + 1}
            </span>
          ))}
        </Txt>
      </div>
      <div className={styles['carteFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <Txt className={styles['carteFootText']}>{text.won}</Txt>
      </div>
    </TableFace>
  )
}

function Menu({ measure, qr, title, courses }: MenuFaceProps) {
  const text = useTranslations().printKit.tableKit
  const jeux = text.jeux
  return (
    <TableFace className={cx(styles['menu'])} kind="menu" measure={measure}>
      <Txt className={styles['arcana']}>XXI</Txt>
      <div className={styles['menuMid']}>
        <Txt className={styles['menuEvent']}>{keepHyphens(title)}</Txt>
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
                <span className={styles['round']}>{ROMAN[index]}</span>
                <div>
                  {course.label === '' ? null : <h4>{course.label}</h4>}
                  <div>
                    {course.dishes.map((dish, at) => (
                      <span key={at}>
                        {at === 0 ? null : <span className={styles['or']}>{text.menuOr}</span>}
                        <span>{dish}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </Txt>
        )}
      </div>
      <div className={styles['banner']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['bannerText']}>
          <Txt className={styles['bannerTitle']}>{jeux.menuName}</Txt>
          <Txt className={styles['bannerSay']}>{jeux.menuText}</Txt>
        </div>
      </div>
    </TableFace>
  )
}

function PlaceFront({ measure, person, tableLabel, mark }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  const name = person.name !== '' ? person.name : text.companionOf(person.ofGuest ?? '')
  return (
    <TableFace className={cx(styles['front'])} kind="front" measure={measure}>
      <Txt className={cx(styles['index'], styles['topLeft'])}>
        {mark}
        <i aria-hidden="true">♥</i>
      </Txt>
      <Txt className={cx(styles['index'], styles['bottomRight'])}>
        {mark}
        <i aria-hidden="true">♥</i>
      </Txt>
      <div className={styles['centre']}>
        <Txt className={styles['name']}>
          <span>{keepHyphens(name)}</span>
        </Txt>
        {tableLabel === null ? null : <Txt className={styles['tableMark']}>{tableLabel}</Txt>}
      </div>
    </TableFace>
  )
}

function PlaceBack({ measure, qr, person }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  const jeux = text.jeux
  return (
    <TableFace className={cx(styles['back'])} kind="back" measure={measure}>
      <div className={styles['window']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['backText']}>
          <Txt className={styles['hi']}>
            {keepHyphens(person.first === '' ? jeux.playNameless : jeux.play(person.first))}
          </Txt>
          <Txt className={styles['say']}>{jeux.say}</Txt>
          {person.meal === null ? null : (
            <Txt className={styles['meal']}>{text.placeMeal(person.meal)}</Txt>
          )}
        </div>
      </div>
    </TableFace>
  )
}

export const JEUX: TableCollectionDesign = {
  Defis,
  Carte,
  Menu,
  PlaceFront,
  PlaceBack,
}
