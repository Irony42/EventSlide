import { useState, type MouseEvent } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Dialog } from '../../../design-system/components/Dialog'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import styles from './BookCropDialog.module.css'

export interface BookCropDialogProps {
  readonly open: boolean
  readonly imageUrl: string
  /** The centre the host chose (0 to 1), `null` when the book crops it itself. */
  readonly focal: { readonly x: number; readonly y: number } | null
  readonly busy: boolean
  readonly onSave: (focal: { readonly x: number; readonly y: number } | null) => void
  readonly onClose: () => void
}

const round = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) * 100) / 100

/**
 * « Recadrer »: the point to keep at the centre of the photograph. A touch on the picture or the two
 * sliders (a keyboard has the sliders) move it; the server clamps and applies it. Nothing here cuts the
 * photograph: the book keeps the whole file and only chooses where it is centred.
 */
export function BookCropDialog({
  open,
  imageUrl,
  focal,
  busy,
  onSave,
  onClose,
}: BookCropDialogProps) {
  const t = useTranslations()
  const e = t.bookEditor
  const [point, setPoint] = useState(focal ?? { x: 0.5, y: 0.5 })

  const touch = (event: MouseEvent<HTMLButtonElement>): void => {
    // A key press on the picture is a click with no position: the sliders are the keyboard's way.
    if (event.detail === 0) return
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) return
    setPoint({
      x: round((event.clientX - box.left) / box.width),
      y: round((event.clientY - box.top) / box.height),
    })
  }

  return (
    <Dialog
      open={open}
      title={e.cropTitle}
      description={e.cropHint}
      onClose={onClose}
      footer={
        <div className={styles['footer']}>
          <Button variant="ghost" disabled={busy} onClick={() => onSave(null)}>
            {e.cropAuto}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {e.cancel}
          </Button>
          <Button variant="primary" loading={busy} onClick={() => onSave(point)}>
            {e.cropSave}
          </Button>
        </div>
      }
    >
      <button
        type="button"
        className={styles['picture']}
        onClick={touch}
        aria-label={e.cropPicture}
      >
        <img src={imageUrl} alt="" />
        <i
          className={styles['target']}
          style={{ left: `${point.x * 100}%`, top: `${point.y * 100}%` }}
          aria-hidden="true"
        />
      </button>
      <label className={styles['slider']}>
        <span>{e.cropX}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(point.x * 100)}
          onChange={(event) => setPoint({ ...point, x: Number(event.target.value) / 100 })}
        />
      </label>
      <label className={styles['slider']}>
        <span>{e.cropY}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(point.y * 100)}
          onChange={(event) => setPoint({ ...point, y: Number(event.target.value) / 100 })}
        />
      </label>
    </Dialog>
  )
}
