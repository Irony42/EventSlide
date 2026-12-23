import { useTranslations } from '../../../lib/i18n/useTranslations'
import { textKeysOfSheet } from './bookEditorModel'
import { drawnBox } from './bookGeometry'
import type { OpenTarget } from './bookOpenTarget'
import type { Sheet } from './bookSpreads'
import { cx } from '../../../design-system/classNames'
import styles from './BookPageEdit.module.css'

export interface PageOpen {
  /** A photograph or a text of the book was chosen: the editor opens on it. */
  readonly onOpen: (target: OpenTarget) => void
  /** The cover is the workshop's own setting: no draft is made for it. */
  readonly onOpenCover: () => void
}

type Vars = React.CSSProperties & Record<`--${string}`, string | number>

/** Pages that repeat photographs found elsewhere, or that an option made: nothing on them is the host's to open. */
const NOT_OPENABLE: ReadonlySet<string> = new Set([
  'favourites',
  'contactSheet',
  'timeline',
  'endpaper',
])

const WHOLE: Vars = { '--x': 0, '--y': 0, '--w': 100, '--h': 100 }

/**
 * The buttons laid over a face of the workshop's preview (spec 53, P16): one per photograph, and one over the whole
 * face for its printed text, under the photographs' own. It adds no pixel to the book.
 */
export function BookPageOpen({ sheet, open }: { readonly sheet: Sheet; readonly open: PageOpen }) {
  const t = useTranslations()
  const e = t.bookEditor
  if (sheet.kind === 'cover') {
    return (
      <button
        type="button"
        className={cx(styles['place'], styles['whole'])}
        style={WHOLE}
        aria-label={e.openCover}
        onClick={open.onOpenCover}
      />
    )
  }
  const textKey = textKeysOfSheet(sheet)[0]
  const page = sheet.kind === 'page' && !NOT_OPENABLE.has(sheet.page.template) ? sheet : null
  return (
    <>
      {textKey === undefined ? null : (
        <button
          type="button"
          className={cx(styles['place'], styles['whole'])}
          style={WHOLE}
          aria-label={e.openText}
          data-open-text={textKey}
          onClick={() => open.onOpen({ kind: 'text', textKey })}
        />
      )}
      {page?.page.slots.map((slot, index) => {
        const photo = page.page.photos[index]
        if (photo === undefined) return null
        const box = page.page.span === 2 ? { x: 0, y: 0, w: 100, h: 100 } : drawnBox(slot, photo)
        return (
          <button
            key={`${photo.id}-${index}`}
            type="button"
            className={styles['place']}
            style={{ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h } as Vars}
            aria-label={e.openPhoto(photo.author ?? photo.byline)}
            data-open-photo={photo.id}
            onClick={() => open.onOpen({ kind: 'photo', photoId: photo.id, number: page.number })}
          />
        )
      })}
    </>
  )
}
