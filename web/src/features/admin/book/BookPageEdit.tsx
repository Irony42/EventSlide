import type { BookPreviewDto } from '../../../lib/api/dto'
import type { Sheet } from './bookSpreads'
import { targetsOf } from './bookTargets'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useBookPhone } from './useBookPhone'
import styles from './BookPageEdit.module.css'

export type ProofLevel = 'block' | 'check'

/** A place on a page: the page's id in the draft, and the slot's index in it. */
export interface SlotAt {
  readonly page: string
  readonly slot: number
}

/** What the editor puts over the pages: the places a photograph may be touched, and what the proof says of them. */
export interface PageEdit {
  /** The photograph whose sheet is open. */
  readonly selected: string | null
  /** A photograph is being moved: the next place touched is where it goes. */
  readonly moving: boolean
  /** The worst point of the proof on a photograph. */
  readonly marks: ReadonlyMap<string, ProofLevel>
  /** `byKeyboard`: chosen with Enter or Space, not with a pointer. */
  readonly onPick: (at: SlotAt, photoId: string, byKeyboard?: boolean) => void
  /** A photograph this page only repeats was chosen (the timeline, the guest book, the last page). */
  readonly onPickElsewhere?: (photoId: string, byKeyboard?: boolean) => void
  /** A photograph was dropped on another place. */
  readonly onDrop: (from: SlotAt, to: SlotAt) => void
  /** A page the book's options made (the curve of the evening): the settings, where the option is withdrawn. */
  readonly onOpenOption?: () => void
}

type Vars = React.CSSProperties & Record<`--${string}`, string | number>

const NO_EDIT_TEMPLATES: ReadonlySet<string> = new Set(['favourites', 'contactSheet'])

/**
 * The buttons laid over a page's photographs while the host edits: one per place, over the photograph as
 * drawn (a contained one is smaller than its slot), in percent of the page. A button is the only way to select a photograph (keyboard
 * included); it can also be dragged onto another place to swap the two. The photographs themselves
 * stay what `BookPageView` draws: this adds no pixel to the book.
 */
export function BookPageEdit({
  preview,
  sheet,
  edit,
}: {
  readonly preview: BookPreviewDto
  readonly sheet: Extract<Sheet, { kind: 'page' }>
  readonly edit: PageEdit
}) {
  const t = useTranslations()
  const phone = useBookPhone()
  const { page, half } = sheet
  const id = page.id
  if (page.template === 'timeline' && edit.onOpenOption !== undefined) {
    // The page is not the host's to move or take out: it comes from an option, which is withdrawn in the settings.
    return (
      <div className={styles['option']}>
        <span>{t.bookEditor.optionPage(t.admin.bookTimeline)}</span>
        <button type="button" className={styles['optionButton']} onClick={edit.onOpenOption}>
          {t.bookEditor.optionWithdraw}
        </button>
      </div>
    )
  }
  if (id === undefined || id === null || NO_EDIT_TEMPLATES.has(page.template)) return null
  const elsewhere = edit.onPickElsewhere

  return (
    <>
      {targetsOf(preview, sheet, false, !phone).photos.map((area, index) => {
        const { id: photoId, slot, box } = area
        // A photograph the page repeats is not the page's to move: it is only chosen.
        if (slot === null) {
          if (elsewhere === undefined) return null
          return (
            <button
              key={`repeated-${photoId}-${index}`}
              type="button"
              className={cx(styles['place'], edit.selected === photoId && styles['selected'])}
              style={{ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h } as Vars}
              aria-label={t.bookEditor.openPhoto(area.name)}
              data-repeated-photo={photoId}
              onClick={(event) => elsewhere(photoId, event.detail === 0)}
            />
          )
        }
        const at: SlotAt = { page: id, slot }
        const level = edit.marks.get(photoId)
        const label = t.bookEditor.photoButton(area.name, level ?? null)
        return (
          <button
            key={`${half ?? 'page'}-${photoId}-${index}`}
            type="button"
            className={cx(
              styles['place'],
              edit.selected === photoId && styles['selected'],
              edit.moving && styles['target'],
            )}
            style={{ '--x': box.x, '--y': box.y, '--w': box.w, '--h': box.h } as Vars}
            aria-label={label}
            aria-pressed={edit.selected === photoId}
            data-photo={photoId}
            data-page={id}
            draggable
            onClick={(event) => edit.onPick(at, photoId, event.detail === 0)}
            onDragStart={(event) => {
              event.dataTransfer.setData('text/plain', JSON.stringify(at))
              event.dataTransfer.effectAllowed = 'move'
            }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              try {
                const from = JSON.parse(event.dataTransfer.getData('text/plain')) as unknown
                if (
                  typeof from === 'object' &&
                  from !== null &&
                  'page' in from &&
                  'slot' in from &&
                  typeof from.page === 'string' &&
                  typeof from.slot === 'number'
                ) {
                  edit.onDrop({ page: from.page, slot: from.slot }, at)
                }
              } catch {
                // Something else was dropped here: not a photograph of the book.
              }
            }}
          >
            {level === undefined ? null : (
              <i className={cx(styles['flag'], styles[level])} aria-hidden="true">
                !
              </i>
            )}
          </button>
        )
      })}
    </>
  )
}
