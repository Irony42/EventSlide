import type { BookPreviewPageDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { LAYOUT_SLOTS } from './bookEditorModel'
import styles from './BookPhotoSheet.module.css'

export interface BookLayoutTilesProps {
  readonly layouts: readonly string[]
  readonly current: BookPreviewPageDto['template']
  readonly label: string
  readonly busy: boolean
  readonly onPick: (template: string) => void
}

/** The page layouts a page can take, one small plan each: shared by the photograph's sheet and the full-screen toolbar. */
export function BookLayoutTiles({ layouts, current, label, busy, onPick }: BookLayoutTilesProps) {
  const t = useTranslations()
  const e = t.bookEditor
  return (
    <div className={styles['layouts']} role="group" aria-label={label}>
      {layouts.map((template) => (
        <button
          key={template}
          type="button"
          className={styles['layout']}
          aria-pressed={current === template}
          disabled={busy}
          onClick={() => onPick(template)}
        >
          <span className={styles['plan']} aria-hidden="true">
            {(LAYOUT_SLOTS[template] ?? []).map(([x, y, w, h], index) => (
              <i
                key={index}
                style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
              />
            ))}
          </span>
          <span>{(e.layouts as Record<string, string>)[template] ?? template}</span>
        </button>
      ))}
    </div>
  )
}
