import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { BookCaptionField } from './BookCaptionField'
import {
  CaptionIcon,
  CloseIcon,
  CoverIcon,
  CropIcon,
  EnlargeIcon,
  LayoutIcon,
  RemoveIcon,
  ReplaceIcon,
  ShrinkIcon,
  SwapIcon,
} from './BookFsIcons'
import { BookLayoutTiles } from './BookLayoutTiles'
import type { BookPhotoSheetProps } from './BookPhotoSheet'
import { isBig, layoutShown, layoutsOfPage, resizable } from './bookEditorModel'
import {
  FS_DOCK_BELOW_PX,
  placePopover,
  placeToolbar,
  type Box,
  type Point,
} from './bookFsGeometry'
import styles from './BookFsToolbar.module.css'

type Popover = 'caption' | 'layout' | null

const boxIn = (node: Element, stage: DOMRect): Box => {
  const r = node.getBoundingClientRect()
  return { left: r.left - stage.left, top: r.top - stage.top, width: r.width, height: r.height }
}

interface FsToolProps {
  readonly icon: ReactNode
  readonly label: string
  readonly busy: boolean
  readonly onClick: () => void
  readonly pressed?: boolean
  /** Opens a popover: `undefined` for a plain action. */
  readonly expanded?: boolean
  readonly danger?: boolean
  readonly buttonRef?: Ref<HTMLButtonElement>
}

/** One tool of the bar: a glyph over a short name (the name is also its title). */
function FsTool({ icon, label, busy, onClick, pressed, expanded, danger, buttonRef }: FsToolProps) {
  return (
    <button
      ref={buttonRef}
      type="button"
      className={cx(styles['tool'], danger === true && styles['danger'])}
      aria-label={label}
      title={label}
      disabled={busy}
      onClick={onClick}
      {...(pressed === undefined ? {} : { 'aria-pressed': pressed })}
      {...(expanded === undefined
        ? {}
        : { 'aria-haspopup': 'dialog' as const, 'aria-expanded': expanded })}
    >
      {icon}
      <span className={styles['label']}>{label}</span>
    </button>
  )
}

/**
 * The tools of the photograph touched, floating by it inside the full-screen editor: the same operations as the
 * photograph's sheet beside the book (it takes the sheet's own props, so the editor hands both the same handlers).
 * It is drawn in the stage's box, next to the selected place: inside it near its foot, else under it, else over it,
 * and as a bar docked at the foot on a phone. The two popovers (the caption, the layouts) open by their button.
 */
export function BookFsToolbar({
  sheet,
  face,
  claimFocus,
}: {
  readonly sheet: BookPhotoSheetProps
  /** The face the book is on: the place of the photograph moves with it (or leaves the stage). */
  readonly face: number
  readonly claimFocus: () => boolean
}) {
  const t = useTranslations()
  const e = t.bookEditor
  const { place, draft, preview, busy, mode } = sheet
  const { photo, page } = place
  const [open, setOpen] = useState<Popover>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const popRef = useRef<HTMLDivElement>(null)
  const captionButton = useRef<HTMLButtonElement>(null)
  const layoutButton = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<{ bar: Point | null; pop: Point | null }>({ bar: null, pop: null })

  const mission = page.template === 'missionOpen' || page.template === 'missionSheet'
  const layouts = layoutsOfPage(page, preview.look.mount, preview.look.heroPages)
  const isCover = draft.edits.coverPhoto === photo.id
  const alone = page.photos.length === 1
  const big = isBig(page.template, preview.look.heroPages)
  const canLayout = layouts.length >= 2 || !mission

  // Escape puts the popover down first, before the editor takes the drawer, the selection or the full screen.
  useEffect(() => {
    if (open === null) return undefined
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      setOpen(null)
      ;(open === 'caption' ? captionButton : layoutButton).current?.focus()
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [open])

  // Measure, then place: by the selected place's box, again when the book, the stage or the popover change.
  useLayoutEffect(() => {
    const bar = barRef.current
    const stageNode = bar?.parentElement
    if (bar === null || bar === undefined || stageNode === null || stageNode === undefined)
      return undefined
    const measure = (): void => {
      const stage = stageNode.getBoundingClientRect()
      const docked = stage.width < FS_DOCK_BELOW_PX
      const slot = [...stageNode.querySelectorAll('[data-photo]')].find(
        (node) =>
          node.getAttribute('data-photo') === photo.id &&
          node.getAttribute('data-page') === place.pageId,
      )
      const barBox = boxIn(bar, stage)
      let barAt: Point | null = null
      if (docked) barAt = { left: 0, top: stage.height - barBox.height }
      // The photograph's place is on another spread: the tools wait for it, out of sight.
      else if (slot !== undefined)
        barAt = placeToolbar(boxIn(slot, stage), barBox, {
          width: stage.width,
          height: stage.height,
        })
      const button = (open === 'caption' ? captionButton : layoutButton).current
      const pop = popRef.current
      let popAt: Point | null = null
      if (open !== null && pop !== null && button !== null && barAt !== null) {
        const placed: Box = { ...barBox, left: barAt.left, top: barAt.top }
        // The button's place on the bar once it stands where it will: its offset inside the bar, not on the page.
        const b = boxIn(button, bar.getBoundingClientRect())
        const inBar: Box = { ...b, left: b.left + placed.left, top: b.top + placed.top }
        popAt = docked
          ? { left: 10, top: Math.max(0, placed.top - boxIn(pop, stage).height - 8) }
          : placePopover(inBar, placed, { width: pop.offsetWidth, height: pop.offsetHeight }, stage)
      }
      setAt((now) =>
        now.bar?.left === barAt?.left &&
        now.bar?.top === barAt?.top &&
        now.pop?.left === popAt?.left &&
        now.pop?.top === popAt?.top
          ? now
          : { bar: barAt, pop: popAt },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(measure)
    observer.observe(stageNode)
    return () => observer.disconnect()
  }, [photo.id, place.pageId, place.slot, preview, open, mode, face])

  // Chosen with the keyboard, the photograph hands the focus to its tools, once they are placed and visible.
  const placed = at.bar !== null
  useEffect(() => {
    if (placed && claimFocus()) barRef.current?.focus()
  }, [placed, claimFocus])

  const toggle = (which: Exclude<Popover, null>) => () =>
    setOpen((now) => (now === which ? null : which))
  const hidden = at.bar === null ? { visibility: 'hidden' as const } : undefined
  const barStyle = at.bar === null ? hidden : { left: at.bar.left, top: at.bar.top }

  return (
    <>
      <div
        ref={barRef}
        className={styles['bar']}
        style={barStyle}
        role="group"
        aria-label={e.fsTools}
        tabIndex={-1}
        data-fs-toolbar
      >
        {mode === 'move' ? (
          <p className={styles['hint']} role="status">
            {draft.tray.total === 0 ? e.replaceBySwap : e.fsSwapping}
          </p>
        ) : null}
        <div className={styles['row']}>
          <FsTool
            icon={<CaptionIcon />}
            label={e.fsCaption}
            busy={busy}
            onClick={toggle('caption')}
            buttonRef={captionButton}
            expanded={open === 'caption'}
          />
          {canLayout ? (
            <FsTool
              icon={<LayoutIcon />}
              label={e.fsLayout}
              busy={busy}
              onClick={toggle('layout')}
              buttonRef={layoutButton}
              expanded={open === 'layout'}
            />
          ) : null}
          <span className={styles['sep']} aria-hidden="true" />
          <FsTool
            icon={<ReplaceIcon />}
            label={e.fsReplace}
            busy={busy}
            onClick={sheet.onReplace}
          />
          {mission ? null : (
            <FsTool icon={<SwapIcon />} label={e.fsSwap} busy={busy} onClick={sheet.onMove} />
          )}
          <FsTool icon={<CropIcon />} label={e.fsCrop} busy={busy} onClick={sheet.onCrop} />
          {alone && resizable(page.template, preview.look.heroPages) ? (
            <FsTool
              icon={big ? <ShrinkIcon /> : <EnlargeIcon />}
              label={big ? e.fsShrink : e.fsEnlarge}
              busy={busy}
              onClick={sheet.onResize}
            />
          ) : null}
          <FsTool
            icon={<CoverIcon />}
            label={isCover ? e.fsUncover : e.fsCover}
            busy={busy}
            onClick={sheet.onCover}
            pressed={isCover}
          />
          <span className={styles['sep']} aria-hidden="true" />
          <FsTool
            icon={<RemoveIcon />}
            label={mission ? e.fsRemoveMission : e.fsRemove}
            busy={busy}
            onClick={mission ? sheet.onRemoveMission : sheet.onRemove}
            danger
          />
          <FsTool icon={<CloseIcon />} label={e.fsClose} busy={false} onClick={sheet.onClose} />
        </div>
      </div>
      {open === null ? null : (
        <div
          ref={popRef}
          className={cx(styles['popover'], open === 'layout' && styles['narrow'])}
          style={
            at.pop === null ? { visibility: 'hidden' } : { left: at.pop.left, top: at.pop.top }
          }
          role="dialog"
          aria-label={open === 'caption' ? e.fsCaption : e.fsLayout}
        >
          {open === 'caption' ? (
            <BookCaptionField
              key={photo.id}
              guestCaption={photo.guestCaption ?? null}
              guestName={photo.author ?? photo.byline}
              edit={draft.edits.captions[photo.id]}
              fit={preview.fits?.captions[photo.id]}
              busy={busy}
              onChoose={sheet.onCaption}
              onType={sheet.onCaptionType}
              onCancel={sheet.onCaptionCancel}
              onFlush={sheet.onCaptionFlush}
            />
          ) : (
            <>
              {layouts.length < 2 ? null : (
                <BookLayoutTiles
                  layouts={layouts}
                  current={layoutShown(page.template, preview.look.heroPages)}
                  label={e.layoutHeading(place.number)}
                  busy={busy}
                  onPick={sheet.onLayout}
                />
              )}
              {mission ? null : (
                <button
                  type="button"
                  className={styles['link']}
                  disabled={busy}
                  onClick={sheet.onResetPage}
                >
                  {e.resetPage}
                </button>
              )}
            </>
          )}
        </div>
      )}
    </>
  )
}
