import { useId, type CSSProperties } from 'react'
import { cx } from '../../../design-system/classNames'
import type { AlbumBookStyle, BookPreviewDto } from '../../../lib/api/dto'
import { BOOK_STYLES } from '../../../lib/bookStyle'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import classique from '../bookStyles/classique.svg'
import magazine from '../bookStyles/magazine.svg'
import magazineOver from '../bookStyles/magazine-over.svg'
import collection from '../bookStyles/collection.svg'
import gazette from '../bookStyles/gazette.svg'
import noir from '../bookStyles/noir.svg'
import noirOver from '../bookStyles/noir-over.svg'
import planche from '../bookStyles/planche.svg'
import plancheOver from '../bookStyles/planche-over.svg'
import riso from '../bookStyles/riso.svg'
import risoOver from '../bookStyles/riso-over.svg'
import souvenir from '../bookStyles/souvenir.svg'
import { aimFor, aimStyle } from './bookGeometry'
import styles from './BookStyleCards.module.css'

/** The drawing of each style, the window in it (percent of the drawing) and what is drawn back over the photograph. */
const CARDS: Readonly<
  Record<
    AlbumBookStyle,
    {
      readonly drawing: string
      readonly window: {
        readonly x: number
        readonly y: number
        readonly w: number
        readonly h: number
      }
      readonly over?: string
      readonly tilt?: number
      readonly duotone?: boolean
    }
  >
> = {
  classique: { drawing: classique, window: { x: 14, y: 11, w: 72, h: 54 } },
  magazine: { drawing: magazine, window: { x: 0, y: 0, w: 100, h: 100 }, over: magazineOver },
  souvenir: { drawing: souvenir, window: { x: 24, y: 12, w: 52, h: 44 }, tilt: -3 },
  noir: { drawing: noir, window: { x: 17.8, y: 13.8, w: 64.4, h: 48.4 }, over: noirOver, tilt: 1 },
  planche: { drawing: planche, window: { x: 49, y: 37, w: 16, h: 9 }, over: plancheOver },
  gazette: { drawing: gazette, window: { x: 16, y: 52, w: 68, h: 23 } },
  collection: { drawing: collection, window: { x: 62, y: 14, w: 24, h: 24 }, tilt: -0.8 },
  riso: { drawing: riso, window: { x: 0, y: 0, w: 100, h: 56 }, over: risoOver, duotone: true },
}

/** The centre the drawings turn their tilted prints about. */
const TILT_ORIGIN: Readonly<Partial<Record<AlbumBookStyle, string>>> = {
  souvenir: '50% 40%',
  noir: '50% 42%',
  collection: '74% 30%',
}

export interface BookStyleCardsProps {
  readonly value: AlbumBookStyle
  /** The book as planned: its cover photograph goes in the window of each drawing. Without it, the drawing alone. */
  readonly preview?: BookPreviewDto | null | undefined
  readonly onChange: (style: AlbumBookStyle) => void
}

/** The eight styles as a radio group of small cards. No layout assumption: the cards fill whatever holds them. */
export function BookStyleCards({ value, preview, onChange }: BookStyleCardsProps) {
  const t = useTranslations()
  const group = useId()
  const cover = preview?.cover
  return (
    <div className={styles['cards']} data-style-cards>
      {BOOK_STYLES.map((option) => {
        const card = CARDS[option]
        const percent = (n: number): string => `${n}%`
        const window: CSSProperties = {
          insetInlineStart: percent(card.window.x),
          insetBlockStart: percent(card.window.y),
          inlineSize: percent(card.window.w),
          blockSize: percent(card.window.h),
        }
        return (
          <label key={option} className={styles['card']}>
            <input
              type="radio"
              className={styles['radio']}
              name={`${group}-style`}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
              // Named by the style alone: the hint inside the label is its description, read once.
              aria-labelledby={`${group}-${option}-name`}
              aria-describedby={`${group}-${option}`}
            />
            <span className={styles['art']}>
              <img className={styles['drawing']} src={card.drawing} alt="" />
              {cover === undefined ? null : (
                <>
                  <span
                    className={styles['turned']}
                    style={{
                      rotate: card.tilt === undefined ? undefined : `${card.tilt}deg`,
                      transformOrigin: TILT_ORIGIN[option],
                    }}
                  >
                    <img
                      className={cx(styles['photo'], card.duotone && styles['duotone'])}
                      style={{ ...window, ...aimStyle(cover.photo, card.window, 1, aimFor(cover)) }}
                      src={cover.photo.thumbUrl}
                      alt=""
                      data-cover-window={option}
                    />
                  </span>
                  {card.over === undefined ? null : (
                    <img className={styles['over']} src={card.over} alt="" />
                  )}
                </>
              )}
            </span>
            <span id={`${group}-${option}-name`} className={styles['name']}>
              {t.admin.bookStyleNames[option]}
            </span>
            <span id={`${group}-${option}`} className="visually-hidden">
              {t.admin.bookStyleHints[option]}
            </span>
          </label>
        )
      })}
    </div>
  )
}
