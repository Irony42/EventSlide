import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { BookPreviewDto } from '../../../lib/api/dto'
import type { OpenTarget } from './bookOpenTarget'
import type { Sheet } from './bookSpreads'
import { targetsOf, type Box } from './bookTargets'
import { cx } from '../../../design-system/classNames'
import { useBookPhone } from './useBookPhone'
import styles from './BookPageEdit.module.css'

export interface PageOpen {
  /** A photograph or a text of the book was chosen: the editor opens on it. */
  readonly onOpen: (target: OpenTarget) => void
  /** The cover is the workshop's own setting: no draft is made for it. */
  readonly onOpenCover: () => void
  /** The printer's version is chosen: the back then carries a text of the host's. */
  readonly printed: boolean
}

type Vars = React.CSSProperties & Record<`--${string}`, string | number>

const WHOLE: Box = { x: 0, y: 0, w: 100, h: 100 }

const vars = (box: Box): Vars => ({ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h })

/**
 * The buttons laid over a face of the workshop's preview (spec 53, P16): one per photograph, one over the whole face
 * for its printed text (under the photographs' own), and one over each text drawn among them. Where nothing can be
 * edited there is no button. It adds no pixel to the book.
 */
export function BookPageOpen({
  preview,
  sheet,
  open,
}: {
  readonly preview: BookPreviewDto
  readonly sheet: Sheet
  readonly open: PageOpen
}) {
  const t = useTranslations()
  const e = t.bookEditor
  const phone = useBookPhone()
  const { whole, photos, texts } = targetsOf(preview, sheet, open.printed, !phone)
  const number = sheet.kind === 'page' ? sheet.number : 0
  const textButton = (textKey: string, box: Box, className: string | undefined) => (
    <button
      key={textKey}
      type="button"
      className={cx(styles['place'], className)}
      style={vars(box)}
      aria-label={e.openText}
      data-open-text={textKey}
      onClick={() => open.onOpen({ kind: 'text', textKey })}
    />
  )
  return (
    <>
      {whole === null ? null : whole.kind === 'cover' ? (
        <button
          type="button"
          className={cx(styles['place'], styles['whole'])}
          style={vars(WHOLE)}
          aria-label={e.openCover}
          onClick={open.onOpenCover}
        />
      ) : (
        textButton(whole.textKey, WHOLE, styles['whole'])
      )}
      {photos.map(({ id, name, box }, index) => (
        <button
          key={`${id}-${index}`}
          type="button"
          className={styles['place']}
          style={vars(box)}
          aria-label={e.openPhoto(name)}
          data-open-photo={id}
          onClick={() => open.onOpen({ kind: 'photo', photoId: id, number })}
        />
      ))}
      {texts.map(({ textKey, box }) => textButton(textKey, box, styles['over']))}
    </>
  )
}
