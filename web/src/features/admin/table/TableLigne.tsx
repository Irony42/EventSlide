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
import styles from './TableLigne.module.css'

/**
 * Ligne (spec 52 §4): a transport map. The challenges are the stops of a line that ends at the wall,
 * each card is a station sign, the menu is a set of direction signs, the name card a street plate.
 * The host's colour is the line and its round badges (`--pd-color`, the ink on it `--pd-on-color`);
 * the signs are enamel blue and green (`--lig-*`, `tokens.css`).
 *
 * The stations, the line and the terminus ring are fixed `cqw`, not `em`: the list is a fitted text
 * whose size changes, and a drawing in `em` would slide off the line it is meant to sit on.
 */

/** A badge: the number of the line (the table), or the station. A text, so it is fitted too. */
function Round({ className, children }: { className: string; children: string }) {
  return <Txt className={cx(styles['round'], className)}>{children}</Txt>
}

function Defis({ measure, qr, mark, title, missions }: DefisFaceProps) {
  const kit = useTranslations().printKit.tableKit.ligne
  return (
    <TableFace className={cx(styles['defisIn'])} kind="defis" measure={measure}>
      <div className={styles['top']}>
        <Round className={cx(styles['topRound'])}>{mark}</Round>
        <div className={styles['topText']}>
          <Txt className={styles['topTitle']}>{kit.defisTitle}</Txt>
          <Txt className={styles['topEvent']}>{keepHyphens(title)}</Txt>
        </div>
      </div>
      <Txt as="ol" grow className={styles['stops']}>
        {missions.map((mission, index) => (
          <li key={index}>
            <span className={styles['station']} />
            <span>{mission}</span>
          </li>
        ))}
      </Txt>
      <div className={styles['link']} />
      <div className={styles['term']}>
        <span className={styles['ring']} />
        <div className={styles['termText']}>
          <Txt className={styles['terminus']}>{kit.terminus}</Txt>
          <Txt className={styles['termHow']}>{kit.defisHow}</Txt>
        </div>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
      </div>
    </TableFace>
  )
}

function Carte({ measure, qr, prompt, number, total }: CarteFaceProps) {
  const kit = useTranslations().printKit.tableKit.ligne
  return (
    <TableFace className={cx(styles['carte'])} kind="carte" measure={measure}>
      <div className={styles['row']}>
        <Round className={cx(styles['cardRound'])}>{String(number)}</Round>
        <Txt className={styles['rowText']}>{kit.station(number, total)}</Txt>
      </div>
      <Txt grow className={styles['prompt']}>
        {prompt}
      </Txt>
      <div className={styles['cardFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['cardFootText']}>
          <Txt className={styles['transfer']}>{kit.transfer}</Txt>
          <Txt className={styles['cardCta']}>{kit.cardCta}</Txt>
        </div>
      </div>
    </TableFace>
  )
}

const ARROW = (
  <svg className={styles['arrow']} viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M4 12h14M13 6l6 6-6 6"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

function Menu({ measure, qr, mark, title, courses }: MenuFaceProps) {
  const text = useTranslations().printKit.tableKit
  const kit = text.ligne
  const numbered = /^\d+$/.test(mark)
  return (
    <TableFace className={cx(styles['menu'])} kind="menu" measure={measure}>
      <div className={styles['head']}>
        <Round className={cx(styles['headRound'])}>{mark}</Round>
        <div className={styles['headText']}>
          <Txt className={styles['headLine']}>
            {numbered ? kit.menuLine(Number(mark)) : kit.menuLineNameless}
          </Txt>
          <Txt className={styles['headSub']}>{kit.toDessert}</Txt>
        </div>
      </div>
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
                <div className={styles['sign']}>
                  <span>{course.label}</span>
                  {ARROW}
                </div>
              )}
              <div className={styles['dishes']}>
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
      <div className={styles['menuTerm']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['menuTermText']}>
          <Txt className={styles['transferPhotos']}>{kit.transferPhotos}</Txt>
          <Txt className={styles['menuCta']}>{kit.menuCta}</Txt>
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
      {tableLabel === null ? null : <Txt className={styles['cartouche']}>{tableLabel}</Txt>}
      <Txt className={styles['place']}>{text.ligne.plate}</Txt>
      <Txt className={styles['plateName']}>
        <span className={styles['plateNameIn']}>{keepHyphens(name)}</span>
      </Txt>
    </TableFace>
  )
}

function PlaceBack({ measure, qr, mark, person }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  const kit = text.ligne
  return (
    <TableFace className={cx(styles['back'])} kind="back" measure={measure}>
      <div className={styles['backText']}>
        <div className={styles['corr']}>
          <Round className={cx(styles['corrRound'])}>{mark}</Round>
          <Txt className={styles['corrText']}>{kit.transfer}</Txt>
        </div>
        <Txt className={styles['hello']}>
          {keepHyphens(person.first === '' ? kit.helloNameless : kit.hello(person.first))}
        </Txt>
        <Txt className={styles['say']}>{kit.say}</Txt>
        {person.meal === null ? null : (
          <Txt className={styles['meal']}>{text.placeMeal(person.meal)}</Txt>
        )}
      </div>
      <FaceQr share={measure.qrShare}>{qr}</FaceQr>
    </TableFace>
  )
}

export const LIGNE: TableCollectionDesign = {
  Defis,
  Carte,
  Menu,
  PlaceFront,
  PlaceBack,
}
