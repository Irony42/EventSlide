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
import styles from './TableEssentiel.module.css'

/**
 * Essentiel, the default collection (spec 52 §4): a numbered sheet, a card per challenge, a
 * typographic menu and a plain tent card. Surface: the host's paper; every word of it is in a
 * strict text box (`Txt`) and the QR is dark on white.
 */

function Defis({ measure, qr, title, tableLabel, missions }: DefisFaceProps) {
  const text = useTranslations().printKit.tableKit
  return (
    <TableFace className={cx(styles['defisIn'])} kind="defis" measure={measure}>
      <Txt className={styles['title']}>{keepHyphens(title)}</Txt>
      <Txt className={styles['heading']}>{text.defisHeading}</Txt>
      <Txt as="ol" grow className={styles['list']}>
        {missions.map((mission, index) => (
          <li key={index}>
            <span className={styles['number']}>{index + 1}</span>
            <span>{mission}</span>
          </li>
        ))}
      </Txt>
      <div className={styles['foot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['caption']}>
          {tableLabel === null ? null : <Txt className={styles['captionTable']}>{tableLabel}</Txt>}
          <Txt className={styles['captionText']}>{text.defisHow}</Txt>
        </div>
      </div>
    </TableFace>
  )
}

function Carte({ measure, qr, prompt, number, total }: CarteFaceProps) {
  const text = useTranslations().printKit.tableKit
  return (
    <TableFace className={cx(styles['carte'])} kind="carte" measure={measure}>
      <div className={styles['cardTop']}>
        <Txt className={styles['cardNumber']}>{text.cardNumber(number)}</Txt>
        <Txt className={styles['cardOf']}>{text.cardOf(total)}</Txt>
      </div>
      <Txt grow className={styles['prompt']}>
        {prompt}
      </Txt>
      <div className={styles['cardFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <Txt className={styles['cardFootText']}>{text.cardCta}</Txt>
      </div>
    </TableFace>
  )
}

function Menu({ measure, qr, title, courses }: MenuFaceProps) {
  const text = useTranslations().printKit.tableKit
  return (
    <TableFace className={cx(styles['menu'])} kind="menu" measure={measure}>
      <Txt className={styles['menuBig']}>{text.menuTitle}</Txt>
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
      <div className={styles['menuFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <Txt className={styles['menuFootText']}>{text.menuQr}</Txt>
      </div>
    </TableFace>
  )
}

function PlaceFront({ measure, person, tableLabel }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  const name = person.name !== '' ? person.name : text.companionOf(person.ofGuest ?? '')
  return (
    <TableFace className={cx(styles['front'])} kind="front" measure={measure}>
      <Txt grow className={styles['name']}>
        {keepHyphens(name)}
      </Txt>
      {tableLabel === null ? null : <Txt className={styles['tableMark']}>{tableLabel}</Txt>}
    </TableFace>
  )
}

function PlaceBack({ measure, qr, person }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  return (
    <TableFace className={cx(styles['back'])} kind="back" measure={measure}>
      <FaceQr share={measure.qrShare}>{qr}</FaceQr>
      <div className={styles['backText']}>
        <Txt className={styles['hello']}>
          {keepHyphens(
            person.first === '' ? text.placeHelloNameless : text.placeHello(person.first),
          )}
        </Txt>
        <Txt className={styles['say']}>{text.placeSay}</Txt>
        {person.meal === null ? null : (
          <Txt className={styles['meal']}>{text.placeMeal(person.meal)}</Txt>
        )}
      </div>
    </TableFace>
  )
}

export const ESSENTIEL: TableCollectionDesign = {
  Defis,
  Carte,
  Menu,
  PlaceFront,
  PlaceBack,
}
