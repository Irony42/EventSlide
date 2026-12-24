import type { CSSProperties } from 'react'
import type { BookPreviewDto, BookPreviewPageDto } from '../../../lib/api/dto'
import { cx } from '../../../design-system/classNames'
import { aimFor, aimStyle, containBox, framedAspect, framedStyle } from './bookGeometry'
import { keepPunctuationWithWord } from './bookPunctuation'
import styles from './BookHero.module.css'
import page from './BookPageView.module.css'

/**
 * A whole page or one face of the double page (spec 53, P12), as the PDF draws it (`draw/bleed.ts`): the server says
 * whether the photograph fills or is shown whole, and where its words go. Boxes are percent of the template's own width.
 */

type Box = { readonly x: number; readonly y: number; readonly w: number; readonly h: number }

const at = (box: Box, size: number): CSSProperties =>
  ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h, '--fs': size }) as CSSProperties

export function HeroPage({
  preview,
  page: plan,
  half,
  quality,
}: {
  readonly preview: BookPreviewDto
  readonly page: BookPreviewPageDto
  readonly half: 'left' | 'right' | null
  readonly quality: 'thumb' | 'display'
}) {
  const photo = plan.photos[0]
  const slot = plan.slots[0]
  const hero = plan.hero
  if (photo === undefined || slot === undefined || hero === undefined) return null
  const span = plan.span
  const url = quality === 'thumb' ? photo.thumbUrl : photo.displayUrl
  const over = !hero.contain
  // A photograph shown whole keeps its shape: its room is measured in pages, then put back in percent of the width.
  const room = { ...slot, x: slot.x * span, w: slot.w * span }
  const shown = containBox(room, framedAspect(photo, room.w / room.h, slot.focal ?? null))
  const whole = { ...shown, x: shown.x / span, w: shown.w / span }
  const author = Math.max(9, preview.look.minBodySize)
  // Spec 53, P18: a name the facing opening credits is not written twice.
  const name = hero.credited === true ? null : photo.author
  const hasWords = photo.caption !== null || name !== null
  return (
    <div
      className={cx(styles['spread'], span === 2 && half === 'right' && styles['right'])}
      style={{ '--span': span } as CSSProperties}
    >
      <img
        className={cx(page['photo'], !over && page['contain'])}
        style={{
          ...at(over ? slot : whole, 0),
          ...(over
            ? aimStyle(photo, { w: 100, h: 100 }, span, aimFor(slot))
            : framedStyle(photo, whole, slot.focal ?? null)),
        }}
        src={url}
        alt=""
        loading="lazy"
      />
      {over && hasWords ? <i className={styles['shade']} /> : null}
      {photo.caption === null ? null : (
        <p
          className={cx(page['text'], page['body'], styles['words'], over && styles['onPhoto'])}
          style={at(hero.caption, over ? 14 : 11)}
          data-fit-min={over ? 8 : 7}
        >
          {keepPunctuationWithWord(photo.caption)}
        </p>
      )}
      {name === null ? null : (
        <p
          className={cx(
            page['text'],
            page['authors'],
            styles['words'],
            styles['author'],
            over && styles['onPhoto'],
          )}
          style={at(hero.author, author)}
          data-fit-min="7"
        >
          {name}
        </p>
      )}
    </div>
  )
}
