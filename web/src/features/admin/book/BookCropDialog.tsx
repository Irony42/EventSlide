import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Dialog } from '../../../design-system/components/Dialog'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { aimFor, aimStyle, focalRegion, MAX_ZOOM, MIN_ZOOM, type Aim } from './bookGeometry'
import styles from './BookCropDialog.module.css'

export interface BookCropDialogProps {
  readonly open: boolean
  readonly imageUrl: string
  /** The photograph's own size: the frame is drawn over it in its real proportions. */
  readonly photo: { readonly width: number; readonly height: number }
  /** The shape of the photograph's box on the page (width over height). */
  readonly aspect: number
  /** The crop the host chose, `null` when the book crops it itself. */
  readonly focal: Aim | null
  /** Where the page shows it without one (spec 53, P2): the dialog opens on that framing. `null`: the centre. */
  readonly autoFocal?: Aim | null
  readonly busy: boolean
  readonly onSave: (focal: Aim | null) => void
  readonly onClose: () => void
}

const round = (value: number): number => Math.round(value * 10000) / 10000
const between = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), max)
/** A key press moves the frame by this share of the photograph (ten times that with Shift). */
const STEP = 0.02

/**
 * « Recadrer »: the photograph, and over it the frame of its box on the page: what is inside is kept, what is outside is dimmed.
 * Dragging (a mouse, one finger) moves the frame, the slider, the wheel and a pinch zoom it, the arrow keys move it for a
 * keyboard. The frame can never leave the photograph: the rule is `focalRegion`, the one the page preview and the PDF use.
 */
export function BookCropDialog({
  open,
  imageUrl,
  photo,
  aspect,
  focal,
  autoFocal = null,
  busy,
  onSave,
  onClose,
}: BookCropDialogProps) {
  const t = useTranslations()
  const e = t.bookEditor
  // Opens on the framing the page shows.
  const [shown] = useState<Required<Aim>>(() => {
    const at = aimFor({ focal, autoFocal })
    return { x: at?.x ?? 0.5, y: at?.y ?? 0.5, zoom: at?.zoom ?? 1 }
  })
  const [aim, setAim] = useState<Required<Aim>>(shown)
  const stage = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{
    centre: { x: number; y: number }
    from: { x: number; y: number }
    distance: number
    zoom: number
  } | null>(null)

  const region = focalRegion(photo, aspect, aim)
  /** The aim with its centre moved to where the frame really is (so a drag never piles up past an edge). */
  const settle = (next: Required<Aim>): Required<Aim> => {
    const r = focalRegion(photo, aspect, next)
    return {
      x: round((r.left + r.width / 2) / photo.width),
      y: round((r.top + r.height / 2) / photo.height),
      zoom: round(between(next.zoom, MIN_ZOOM, MAX_ZOOM)),
    }
  }
  const frame = {
    left: (region.left / photo.width) * 100,
    top: (region.top / photo.height) * 100,
    width: (region.width / photo.width) * 100,
    height: (region.height / photo.height) * 100,
  }

  const distance = (): number => {
    const [a, b] = [...pointers.current.values()]
    return a === undefined || b === undefined ? 0 : Math.hypot(a.x - b.x, a.y - b.y)
  }
  const begin = (): void => {
    gesture.current = {
      centre: { x: aim.x, y: aim.y },
      from: [...pointers.current.values()][0] ?? { x: 0, y: 0 },
      distance: distance(),
      zoom: aim.zoom,
    }
  }

  const down = (event: PointerEvent<HTMLDivElement>): void => {
    // Only the main button: a right click opens a menu that swallows the release.
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width === 0 || box.height === 0) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    event.currentTarget.setPointerCapture?.(event.pointerId)
    if (pointers.current.size === 1) {
      const px = (event.clientX - box.left) / box.width
      const py = (event.clientY - box.top) / box.height
      const inside =
        px >= frame.left / 100 &&
        px <= (frame.left + frame.width) / 100 &&
        py >= frame.top / 100 &&
        py <= (frame.top + frame.height) / 100
      // A touch outside the frame brings the frame there, then goes on as a drag.
      if (!inside) setAim(settle({ ...aim, x: px, y: py }))
      const centre = inside ? { x: aim.x, y: aim.y } : settle({ ...aim, x: px, y: py })
      gesture.current = {
        centre,
        from: { x: event.clientX, y: event.clientY },
        distance: 0,
        zoom: aim.zoom,
      }
    } else begin()
  }

  const move = (event: PointerEvent<HTMLDivElement>): void => {
    const start = gesture.current
    if (!pointers.current.has(event.pointerId) || start === null) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const box = event.currentTarget.getBoundingClientRect()
    if (pointers.current.size >= 2) {
      const now = distance()
      if (start.distance > 0 && now > 0) {
        setAim((current) => settle({ ...current, zoom: start.zoom * (now / start.distance) }))
      }
      return
    }
    setAim((current) =>
      settle({
        ...current,
        x: start.centre.x + (event.clientX - start.from.x) / box.width,
        y: start.centre.y + (event.clientY - start.from.y) / box.height,
      }),
    )
  }

  const up = (event: PointerEvent<HTMLDivElement>): void => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size > 0) begin()
    else gesture.current = null
  }

  const keys = (event: KeyboardEvent<HTMLDivElement>): void => {
    const step = event.shiftKey ? STEP * 10 : STEP
    const by: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const move = by[event.key]
    if (move !== undefined) {
      event.preventDefault()
      setAim((current) => settle({ ...current, x: current.x + move[0], y: current.y + move[1] }))
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault()
      setAim((current) => settle({ ...current, zoom: current.zoom + 0.1 }))
    } else if (event.key === '-') {
      event.preventDefault()
      setAim((current) => settle({ ...current, zoom: current.zoom - 0.1 }))
    }
  }

  // The wheel zooms. React listens to it passively, which forbids stopping the page from scrolling: a native listener.
  useEffect(() => {
    const node = stage.current
    if (node === null) return undefined
    const wheel = (event: WheelEvent): void => {
      event.preventDefault()
      const factor = event.deltaY < 0 ? 1.1 : 1 / 1.1
      setAim((current) => settle({ ...current, zoom: current.zoom * factor }))
    }
    node.addEventListener('wheel', wheel, { passive: false })
    return () => node.removeEventListener('wheel', wheel)
    // `settle` only reads the photograph and the box, which do not change while the dialog is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  // Saved without a move while the book chose the crop: it stays the book's.
  const untouched =
    focal === null && aim.x === shown.x && aim.y === shown.y && aim.zoom === shown.zoom
  const saved: Aim = aim.zoom > MIN_ZOOM ? aim : { x: aim.x, y: aim.y }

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
          <Button variant="primary" loading={busy} onClick={() => onSave(untouched ? null : saved)}>
            {e.cropSave}
          </Button>
        </div>
      }
    >
      <div className={styles['body']}>
        <div
          ref={stage}
          className={styles['stage']}
          style={{
            aspectRatio: `${photo.width} / ${photo.height}`,
            ['--ratio' as string]: photo.width / photo.height,
          }}
          role="group"
          tabIndex={0}
          aria-label={e.cropPicture}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onLostPointerCapture={up}
          onKeyDown={keys}
        >
          <img src={imageUrl} alt="" draggable={false} />
          <div
            className={styles['frame']}
            data-testid="crop-frame"
            style={{
              left: `${frame.left}%`,
              top: `${frame.top}%`,
              width: `${frame.width}%`,
              height: `${frame.height}%`,
            }}
          />
        </div>
        <label className={styles['zoom']}>
          <span>{e.cropZoom}</span>
          <input
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={aim.zoom}
            onKeyDown={(event) => {
              // The thumb drags finely (0.01); an arrow key moves a tenth, so the keyboard gets somewhere.
              const sign = ['ArrowRight', 'ArrowUp'].includes(event.key)
                ? 1
                : ['ArrowLeft', 'ArrowDown'].includes(event.key)
                  ? -1
                  : 0
              if (sign === 0) return
              event.preventDefault()
              setAim((current) => settle({ ...current, zoom: current.zoom + sign * 0.1 }))
            }}
            onChange={(event) =>
              setAim((current) => settle({ ...current, zoom: Number(event.target.value) }))
            }
          />
          <output>{`${aim.zoom.toFixed(1)}×`}</output>
        </label>
        <figure className={styles['preview']}>
          <figcaption>{e.cropPreview}</figcaption>
          <div
            className={styles['box']}
            style={{ aspectRatio: String(aspect) }}
            data-testid="crop-preview"
          >
            <img src={imageUrl} alt="" style={aimStyle(photo, { w: aspect, h: 1 }, 1, aim)} />
          </div>
        </figure>
      </div>
    </Dialog>
  )
}
