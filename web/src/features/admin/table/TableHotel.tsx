import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { initialOf } from '../../../lib/print/initialOf'
import { FaceQr, TableFace, Txt } from './TableFace'
import type {
  CarteFaceProps,
  DefisFaceProps,
  MenuFaceProps,
  PlaceFaceProps,
  TableCollectionDesign,
} from './tableCollections'
import { keepHyphens } from './keepHyphens'
import styles from './TableHotel.module.css'

/**
 * Hôtel (spec 52 §4): a room-service menu with a crest, a door hanger to tick, a « while you were
 * out » slip for each challenge and a room key fob for the name card. Surface: the host's paper,
 * brass and night blue; the host's colour is the hanger's band and the fob. Every word is in a strict
 * text box (`Txt`); the drawn things (hole, key, crest) carry no text of their own.
 */

function Crest({ initial }: { readonly initial: string }) {
  return (
    <svg className={styles['crest']} viewBox="0 0 80 98" aria-hidden="true">
      <path
        d="M40 4 C60 4 74 14 74 34 C74 62 56 82 40 94 C24 82 6 62 6 34 C6 14 20 4 40 4Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M40 10 C56 10 68 18 68 35 C68 59 53 76 40 87 C27 76 12 59 12 35 C12 18 24 10 40 10Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="0.8"
      />
      <text
        x="40"
        y="57"
        textAnchor="middle"
        fontFamily="Bodoni Moda"
        fontStyle="italic"
        fontWeight="500"
        fontSize="40"
        fill="var(--pd-tone)"
      >
        {initial}
      </text>
    </svg>
  )
}

function Key() {
  return (
    <svg className={styles['key']} viewBox="0 0 60 100" aria-hidden="true">
      <circle cx="40" cy="50" r="15" fill="none" stroke="currentColor" strokeWidth="3.2" />
      <circle cx="22" cy="50" r="7" fill="none" stroke="currentColor" strokeWidth="3" />
      <path
        d="M22 57v34M22 74h8M22 84h6"
        stroke="currentColor"
        strokeWidth="3.4"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

function Defis({ measure, qr, title, missions }: DefisFaceProps) {
  const text = useTranslations().printKit.tableKit.hotel
  return (
    <TableFace className={cx(styles['defisIn'])} kind="defis" measure={measure}>
      <div className={styles['head']}>
        <span className={styles['hole']} aria-hidden="true" />
        <Txt as="h3" className={styles['defisTitle']}>
          {text.defisTitle}
        </Txt>
        <Txt className={styles['defisEvent']}>{title}</Txt>
      </div>
      <div className={styles['body']}>
        <Txt className={styles['ask']}>{text.defisAsk}</Txt>
        <Txt as="ol" grow className={styles['list']}>
          {missions.map((mission, index) => (
            <li key={index}>
              <span className={styles['box']} aria-hidden="true" />
              <span>{mission}</span>
            </li>
          ))}
        </Txt>
      </div>
      <div className={styles['defisFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['caption']}>
          <Txt className={styles['captionTitle']}>{text.deskTitle}</Txt>
          <Txt className={styles['captionText']}>{text.deskText}</Txt>
        </div>
      </div>
    </TableFace>
  )
}

function Carte({ measure, qr, prompt, tableLabel }: CarteFaceProps) {
  const text = useTranslations().printKit.tableKit.hotel
  const ticks = [
    [text.called, false],
    [text.willReturn, false],
    [text.wantsPhoto, true],
    [text.urgentTick, false],
  ] as const
  return (
    <TableFace className={cx(styles['slip'])} kind="carte" measure={measure}>
      <Txt as="h3" className={styles['slipTitle']}>
        {text.absence}
      </Txt>
      {tableLabel === null ? null : (
        <div className={styles['field']}>
          <Txt className={styles['fieldLabel']}>{text.forLabel}</Txt>
          <Txt className={styles['fieldValue']}>{tableLabel}</Txt>
        </div>
      )}
      <div className={styles['ticks']}>
        {ticks.map(([label, on]) => (
          <div key={label} className={styles['tick']}>
            <i className={on ? styles['on'] : undefined} aria-hidden="true" />
            <Txt className={styles['tickText']}>{label}</Txt>
          </div>
        ))}
      </div>
      <Txt grow className={styles['message']}>
        {prompt}
      </Txt>
      <div className={styles['slipFoot']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <Txt className={styles['slipFootText']}>{text.reply}</Txt>
      </div>
    </TableFace>
  )
}

function Menu({ measure, qr, title, courses }: MenuFaceProps) {
  const text = useTranslations().printKit.tableKit
  const hotel = text.hotel
  return (
    <TableFace className={cx(styles['menu'])} kind="menu" measure={measure}>
      <Crest initial={initialOf(title)} />
      <Txt className={styles['menuEvent']}>{title}</Txt>
      <Txt className={styles['menuSub']}>{hotel.serviceTitle}</Txt>
      <div className={styles['rule']} aria-hidden="true" />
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
      <div className={styles['concierge']}>
        <FaceQr share={measure.qrShare}>{qr}</FaceQr>
        <div className={styles['caption']}>
          <Txt className={styles['captionTitle']}>{hotel.conciergeTitle}</Txt>
          <Txt className={styles['captionText']}>{hotel.conciergeText}</Txt>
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
      <Key />
      <div className={styles['fob']}>
        <span className={styles['fobHole']} aria-hidden="true" />
        {tableLabel === null ? null : <Txt className={styles['fobTable']}>{tableLabel}</Txt>}
        <Txt className={styles['fobName']}>
          <span>{keepHyphens(name)}</span>
        </Txt>
      </div>
    </TableFace>
  )
}

function PlaceBack({ measure, qr, person }: PlaceFaceProps) {
  const text = useTranslations().printKit.tableKit
  const hotel = text.hotel
  return (
    <TableFace className={cx(styles['back'])} kind="back" measure={measure}>
      <div className={styles['backText']}>
        <Txt className={styles['dnd']}>{hotel.dnd}</Txt>
        <Txt className={styles['hi']}>
          {keepHyphens(person.first === '' ? hotel.butPhotoNameless : hotel.butPhoto(person.first))}
        </Txt>
        <Txt className={styles['say']}>{hotel.say}</Txt>
        {person.meal === null ? null : (
          <Txt className={styles['meal']}>{text.placeMeal(person.meal)}</Txt>
        )}
      </div>
      <FaceQr share={measure.qrShare}>{qr}</FaceQr>
    </TableFace>
  )
}

export const HOTEL: TableCollectionDesign = {
  Defis,
  Carte,
  Menu,
  PlaceFront,
  PlaceBack,
}
