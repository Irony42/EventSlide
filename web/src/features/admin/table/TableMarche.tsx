import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { stitchLayout, stitchPath } from '../../../lib/print/crossStitch'
import { isScriptCovered } from '../../../lib/print/scriptCover'
import { FaceQr, TableFace, Txt } from './TableFace'
import type {
  CarteFaceProps,
  DefisFaceProps,
  MenuFaceProps,
  PlaceFaceProps,
  TableCollectionDesign,
} from './tableCollections'
import { keepHyphens } from './keepHyphens'
import styles from './TableMarche.module.css'

/**
 * Marché (spec 52 §4): a greengrocer's slate and a kitchen drawer. The menu is a tea towel with
 * its word cross-stitched, the challenges a shopping list on ruled paper with a post-it for the QR,
 * the cards recipe cards, the name card a price tag on a chalk slate with a kraft label behind.
 * Surface: paper. Every word is in a strict text box (`Txt`); the stitched word and the check boxes
 * are drawings. Hand-lettered faces are Latin only: a text they cannot draw is set whole in Source
 * Serif 4 (`scriptClass`).
 */

/** A text that falls back to Source Serif 4 when the hand-lettered face has no glyph for it. */
const scriptClass = (...texts: readonly string[]): string | undefined =>
  texts.every(isScriptCovered) ? undefined : styles['plain']

const eventLine = (title: string, tableLabel: string | null): string =>
  tableLabel === null ? title : `${title}, ${tableLabel}`

/** A hand-drawn box to tick: a square that is never quite square, a different one for each line. */
function CheckBox({ seed }: { readonly seed: number }) {
  const jitter = (step: number) => ((seed * 37 + step * 13) % 7) / 10 - 0.3
  const points = [
    [3 + jitter(1), 3 + jitter(2)],
    [17 + jitter(3), 2.6 + jitter(4)],
    [17.4 + jitter(5), 17 + jitter(6)],
    [2.6 + jitter(7), 17.3 + jitter(8)],
  ]
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path
        d={`M${points.map(([x, y]) => `${x} ${y}`).join(' L')} Z`}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The menu's word, cross-stitched: one pair of stitches per lit pixel of the 5 x 7 font. */
function Stitched({ word, label }: { readonly word: string; readonly label: string }) {
  const layout = stitchLayout(word)
  return (
    <svg
      className={styles['stitch']}
      viewBox={`-0.5 -0.5 ${layout.columns + 1} ${layout.rows + 1}`}
      role="img"
      aria-label={label}
    >
      <path
        d={stitchPath(layout)}
        fill="none"
        stroke="currentColor"
        strokeWidth="0.22"
        strokeLinecap="round"
      />
    </svg>
  )
}

function Defis({ measure, qr, title, tableLabel, missions }: DefisFaceProps) {
  const text = useTranslations().printKit.tableKit.marche
  return (
    <TableFace className={cx(styles['defisIn'])} kind="defis" measure={measure}>
      <div className={styles['glue']} aria-hidden="true" />
      <div className={styles['paper']}>
        <Txt className={cx(styles['listTitle'])}>{text.listTitle}</Txt>
        <Txt className={cx(styles['listEvent'], scriptClass(eventLine(title, tableLabel)))}>
          {keepHyphens(eventLine(title, tableLabel))}
        </Txt>
        <Txt as="ol" grow className={styles['items']}>
          {missions.map((mission, index) => (
            <li key={index}>
              <CheckBox seed={index + 1} />
              <span className={scriptClass(mission)}>{mission}</span>
            </li>
          ))}
        </Txt>
        <div className={styles['post']}>
          <FaceQr share={measure.qrShare}>{qr}</FaceQr>
          <div className={styles['postText']}>
            <Txt className={styles['postTitle']}>{text.listPostTitle}</Txt>
            <Txt className={styles['postBody']}>{text.listPostText}</Txt>
          </div>
        </div>
      </div>
    </TableFace>
  )
}

function Carte({ measure, qr, title, tableLabel, prompt, number }: CarteFaceProps) {
  const text = useTranslations().printKit.tableKit.marche
  return (
    <TableFace className={cx(styles['carte'])} kind="carte" measure={measure}>
      <div className={styles['head']}>
        <Txt className={styles['recipeNumber']}>{text.recipeNumber(number)}</Txt>
        <Txt className={cx(styles['recipeEvent'], scriptClass(eventLine(title, tableLabel)))}>
          {keepHyphens(eventLine(title, tableLabel))}
        </Txt>
      </div>
      <div className={styles['lines']}>
        <Txt grow className={cx(styles['prompt'])}>
          {prompt}
        </Txt>
        <Txt className={styles['ingredients']}>
          <b>{text.recipeIngredients}</b> {text.recipeIngredientsText}
        </Txt>
      </div>
      <div className={styles['cardFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <Txt className={styles['cardFootText']}>{text.recipeCta}</Txt>
      </div>
    </TableFace>
  )
}

function Menu({ measure, qr, title, courses }: MenuFaceProps) {
  const text = useTranslations().printKit.tableKit
  return (
    <TableFace className={cx(styles['menu'])} kind="menu" measure={measure}>
      <div className={styles['stripes']} aria-hidden="true" />
      <div className={styles['body']}>
        <Stitched word={text.marche.stitchedMenu} label={text.menuTitle} />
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
                {course.label === '' ? null : (
                  <h4 className={scriptClass(course.label)}>{course.label}</h4>
                )}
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
        <div className={styles['patch']}>
          <FaceQr share={measure.qrShare}>{qr}</FaceQr>
          <div className={styles['patchText']}>
            <Txt className={styles['patchTitle']}>{text.marche.menuPatchTitle}</Txt>
            <Txt grow className={styles['patchBody']}>
              {text.marche.menuPatchText}
            </Txt>
          </div>
        </div>
      </div>
      <div className={styles['stripes']} aria-hidden="true" />
    </TableFace>
  )
}

function PlaceFront({ measure, person, tableLabel }: PlaceFaceProps) {
  const kit = useTranslations().printKit.tableKit
  const text = kit.marche
  const name = person.name !== '' ? person.name : kit.companionOf(person.ofGuest ?? '')
  return (
    <TableFace className={cx(styles['front'])} kind="front" measure={measure}>
      <div className={styles['slate']}>
        <div className={styles['top']}>
          {tableLabel === null ? null : (
            <Txt className={cx(styles['tableMark'], scriptClass(tableLabel))}>{tableLabel}</Txt>
          )}
          <Txt className={styles['category']}>{text.placeCategory}</Txt>
        </div>
        <Txt grow className={cx(styles['name'], scriptClass(name))}>
          {keepHyphens(name)}
        </Txt>
        <Txt className={styles['price']}>{text.placePrice}</Txt>
      </div>
    </TableFace>
  )
}

function PlaceBack({ measure, qr, person }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit.marche
  const hello = person.first === '' ? text.placeHelloNameless : text.placeHello(person.first)
  return (
    <TableFace className={cx(styles['back'])} kind="back" measure={measure}>
      <div className={styles['label']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
      </div>
      <div className={styles['backText']}>
        <Txt className={cx(styles['hello'], scriptClass(hello))}>{keepHyphens(hello)}</Txt>
        <Txt className={styles['say']}>{text.placeSay}</Txt>
        {person.meal === null ? null : (
          <Txt className={cx(styles['meal'], scriptClass(person.meal))}>
            {text.placeMeal(person.meal)}
          </Txt>
        )}
      </div>
    </TableFace>
  )
}

export const MARCHE: TableCollectionDesign = {
  Defis,
  Carte,
  Menu,
  PlaceFront,
  PlaceBack,
}
