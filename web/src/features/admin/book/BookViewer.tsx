import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type TouchEvent,
} from 'react'
import { Button } from '../../../design-system/components/Button'
import { cx } from '../../../design-system/classNames'
import type { BookPreviewDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { BookPageView } from './BookPageView'
import type { PageOpen } from './BookPageOpen'
import type { PageEdit, ProofLevel } from './BookPageEdit'
import { SINGLE_BELOW_PX, STRIP_WINDOW, spreadLabel, stripLabel } from './bookLabels'
import {
  findSpread,
  sheetsOf,
  singlesOf,
  spreadOfFace,
  spreadsOf,
  type Sheet,
  type Spread,
} from './bookSpreads'
import { stripGroups } from './bookStripGroups'
import { textKeysOfSheet } from './bookEditorModel'
import styles from './BookViewer.module.css'

/** Least horizontal travel of a finger that turns the page. */
export const SWIPE_PX = 50

/** The worst point of the proof on the faces of a spread. */
const markOf = (
  marks: ReadonlyMap<string, ProofLevel> | undefined,
  spread: { readonly left: Sheet | null; readonly right: Sheet | null },
): ProofLevel | undefined => {
  if (marks === undefined) return undefined
  let worst: ProofLevel | undefined
  for (const sheet of [spread.left, spread.right]) {
    const id = sheet?.kind === 'page' ? sheet.page.id : undefined
    const level = id === undefined || id === null ? undefined : marks.get(id)
    if (level === 'block') return 'block'
    if (level === 'check') worst = 'check'
  }
  return worst
}

const overflows = (sheet: Sheet, keys: ReadonlySet<string> | undefined): boolean =>
  keys !== undefined && textKeysOfSheet(sheet).some((key) => keys.has(key))

export interface BookViewerFocus {
  /** Changes when the host did something that deserves a look (a different value jumps again). */
  readonly nonce: number
  readonly wanted: (sheet: Sheet) => boolean
}

export interface BookViewerProps {
  readonly preview: BookPreviewDto
  /** The face the viewer is open on (an index in the faces), shared by every viewer of the page. */
  readonly face: number
  readonly onFace: (face: number) => void
  /** Where to jump when a setting changed something: the cover for a title, the guest book... */
  readonly focus?: BookViewerFocus | undefined
  /**
   * Whether the plan shown is the one for the settings as they are now. A jump waits for it: the
   * guest-book pages are not there yet in the plan made before the box was ticked.
   */
  readonly settled?: boolean
  /** Draws the strip of miniatures under the book. */
  readonly strip?: boolean
  /** The miniatures gathered by chapter, each group under its name (the settings page). */
  readonly grouped?: boolean
  /** Forces one face at a time, whatever the width (the phone's pinned preview). */
  readonly single?: boolean
  /** The host's draft: touchable places over the open pages. */
  readonly edit?: PageEdit | undefined
  /** The workshop: what a photograph or a text of the open pages opens. */
  readonly open?: PageOpen | undefined
  /** The worst point of the proof on each page of the draft, by page id: a dot on the miniature. */
  readonly pageMarks?: ReadonlyMap<string, ProofLevel> | undefined
  /** The texts the measurer says do not fit (the proof's red `textKey`s): the face that draws one is framed in red. */
  readonly overflowKeys?: ReadonlySet<string> | undefined
  /**
   * The editor's way: a thin bar under the book (the arrows, then `trailing` on the same line) and a one-row
   * strip without labels, so the book keeps the height.
   */
  readonly compact?: boolean
  /** A phone's way (spec 53, P17): previous, « Page 19 sur 76 » (which opens the list of pages), next. */
  readonly pager?: boolean
  /** What shares the thin bar with the arrows (compact only): the state of the draft, its hint, its tools. */
  readonly trailing?: ReactNode
  /** On a phone the book and its strip step aside and only the bar stays (the tabs that have no use of the book). */
  readonly foldOnPhone?: boolean
  /**
   * The full-screen editor's way: the book takes the whole stage, the arrows sit on its sides, there is no bar under it,
   * and the strip is a film laid over its foot, out only while `stripOpen`.
   */
  readonly immersive?: boolean
  readonly stripOpen?: boolean
  /** Drawn over the book, in the stage's own box (the full-screen toolbar). */
  readonly overlay?: ReactNode
  /** Told the label of the spread the book shows, each time it changes (« Pages 2 et 3 »). */
  readonly onSpreadLabel?: (label: string) => void
}

/** Under the back cover, never over it: the PDF on screen ends before it (`drawBackCover` is the printer version's). */
function BackNote() {
  const t = useTranslations()
  return <p className={styles['backNote']}>{t.bookPage.backCoverPrintOnly}</p>
}

/** The full screen lays a photograph's tools over the book: the keys and the finger in a field move its cursor, not the page. */
const inField = (target: EventTarget): boolean =>
  target instanceof Element && target.closest('input, textarea, select') !== null

/**
 * The book lying open, with the controls to turn it: previous and next, the arrow keys, and a strip of
 * miniatures. The faces come from the server's plan (`sheetsOf`); two at a time on a wide stage, one on
 * a narrow one. Reading it needs no pointer: the stage is focusable and the arrows turn the pages.
 */
export function BookViewer({
  preview,
  face,
  onFace,
  focus,
  settled = true,
  strip = true,
  grouped = false,
  single,
  edit,
  open,
  pageMarks,
  overflowKeys,
  compact = false,
  pager = false,
  trailing,
  foldOnPhone = false,
  immersive = false,
  stripOpen = false,
  overlay,
  onSpreadLabel,
}: BookViewerProps) {
  const t = useTranslations()
  const root = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(false)

  // One face at a time under 560 px of viewer. `ResizeObserver` is absent from some test and
  // embedded environments: the viewer then stays on two faces.
  useEffect(() => {
    const node = root.current
    if (node === null || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setNarrow(entry.contentRect.width < SINGLE_BELOW_PX)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const sheets = useMemo(() => sheetsOf(preview), [preview])
  const alone = single === true || narrow
  const spreads = useMemo(() => (alone ? singlesOf(sheets) : spreadsOf(sheets)), [alone, sheets])
  // One numbering: the page numbers of the book itself (the title page is 1), the ones its contents and the
  // label say. The covers and their insides have no number, so they carry no count.
  const planPages = useMemo(
    () => preview.pages.reduce((sum, page) => sum + page.span, 0),
    [preview],
  )
  const index = spreadOfFace(spreads, Math.min(face, sheets.length - 1))
  const spread = spreads[index]!
  const label = spreadLabel(t, spread)
  useEffect(() => {
    onSpreadLabel?.(label)
  }, [label, onSpreadLabel])
  const numbered = [spread.left, spread.right].find((sheet) => sheet?.kind === 'page')
  const pageName = (item: Spread): string => {
    const only = item.left ?? item.right
    return only?.kind === 'page' && (item.left === null || item.right === null)
      ? t.bookPage.pageOf(only.number, planPages)
      : spreadLabel(t, item)
  }

  // A setting that changed something jumps to it, once per change.
  const jumped = useRef(focus?.nonce ?? 0)
  useEffect(() => {
    if (focus === undefined || focus.nonce === jumped.current || !settled) return
    jumped.current = focus.nonce
    const target = findSpread(spreads, focus.wanted)
    if (target !== null) onFace(spreads[target]!.at)
  }, [focus, settled, spreads, onFace])

  // The miniature of the open spread stays in view.
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const thumb = current.current
    const strip = thumb?.closest<HTMLElement>('[data-part="strip"]')
    if (!thumb || !strip) return
    // The strip alone is scrolled: `scrollIntoView` would move the whole page down to a strip under the fold,
    // past what is written at the top of the editor.
    const from = thumb.getBoundingClientRect()
    const within = strip.getBoundingClientRect()
    strip.scrollTo?.({
      left: strip.scrollLeft + from.left - within.left - (within.width - from.width) / 2,
    })
  }, [index])

  const go = (to: number): void => {
    const clamped = Math.max(0, Math.min(spreads.length - 1, to))
    onFace(spreads[clamped]!.at)
  }

  // A swipe along the page turns it; a mostly vertical one is the page scrolling and is left alone.
  const touch = useRef<{ x: number; y: number } | null>(null)
  const onTouchEnd = (event: TouchEvent): void => {
    const from = touch.current
    touch.current = null
    const end = event.changedTouches[0]
    if (from === null || end === undefined) return
    const dx = end.clientX - from.x
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > 2 * Math.abs(end.clientY - from.y))
      go(index + (dx < 0 ? 1 : -1))
  }

  const onKeyDown = (event: KeyboardEvent): void => {
    if (inField(event.target)) return
    if (event.key === 'ArrowLeft') go(index - 1)
    else if (event.key === 'ArrowRight') go(index + 1)
    else if (event.key === 'Home') go(0)
    else if (event.key === 'End') go(spreads.length - 1)
    else return
    event.preventDefault()
  }

  const thumbOf = (item: Spread, position: number) => {
    const near = Math.abs(position - index) <= STRIP_WINDOW
    const mark = markOf(pageMarks, item)
    return (
      <button
        key={item.at}
        ref={position === index ? current : undefined}
        type="button"
        className={cx(styles['thumb'], item.left !== null && item.right !== null && styles['pair'])}
        aria-current={position === index ? 'true' : undefined}
        aria-label={t.bookPage.stripItem(spreadLabel(t, item))}
        onClick={() => go(position)}
      >
        {near ? (
          <>
            {item.left === null ? (
              <span />
            ) : (
              <BookPageView preview={preview} sheet={item.left} quality="thumb" />
            )}
            {alone ? null : item.right === null ? (
              <span />
            ) : (
              <BookPageView preview={preview} sheet={item.right} quality="thumb" />
            )}
          </>
        ) : (
          <span className={styles['chip']}>{position + 1}</span>
        )}
        {compact || pageMarks === undefined || stripLabel(t, item) === '' ? null : (
          <span className={styles['label']} aria-hidden="true">
            {stripLabel(t, item)}
          </span>
        )}
        {mark === undefined ? null : (
          <i className={cx(styles['mark'], styles[mark])} aria-hidden="true" />
        )}
      </button>
    )
  }

  return (
    <div
      className={cx(
        styles['viewer'],
        pager && styles['pager'],
        compact && styles['compact'],
        immersive && styles['immersive'],
      )}
      ref={root}
      data-fold={foldOnPhone ? 'phone' : undefined}
    >
      <div
        className={styles['stage']}
        tabIndex={0}
        role="group"
        aria-roledescription="carousel"
        aria-label={t.bookPage.previewLabel}
        onKeyDown={onKeyDown}
        onTouchStart={(event) => {
          const start = event.touches[0]
          touch.current =
            event.touches.length === 1 && start !== undefined && !inField(event.target)
              ? { x: start.clientX, y: start.clientY }
              : null
        }}
        onTouchEnd={onTouchEnd}
      >
        <div className={cx(styles['spread'], alone && styles['alone'])} data-spread={index}>
          <div className={styles['face']}>
            {spread.left === null ? null : (
              <BookPageView
                preview={preview}
                sheet={spread.left}
                quality="display"
                edit={edit}
                open={open}
                overflow={overflows(spread.left, overflowKeys)}
              />
            )}
          </div>
          {alone ? null : (
            <div className={styles['face']}>
              {spread.right === null ? null : (
                <BookPageView
                  preview={preview}
                  sheet={spread.right}
                  quality="display"
                  edit={edit}
                  open={open}
                  overflow={overflows(spread.right, overflowKeys)}
                />
              )}
            </div>
          )}
        </div>
        {immersive ? (
          <>
            <Button
              variant="secondary"
              className={cx(styles['side'], styles['sidePrev'])}
              onClick={() => go(index - 1)}
              disabled={index === 0}
              aria-label={t.bookPage.prev}
            >
              ‹
            </Button>
            <Button
              variant="secondary"
              className={cx(styles['side'], styles['sideNext'])}
              onClick={() => go(index + 1)}
              disabled={index === spreads.length - 1}
              aria-label={t.bookPage.next}
            >
              ›
            </Button>
            {/* A phone's header has no room for the page: it is said under the book, between the arrows. */}
            <span className={styles['phonePosition']} role="status">
              <span>{label}</span>
              {numbered?.kind === 'page' && alone ? (
                <span className={styles['count']}>{`${numbered.number} / ${planPages}`}</span>
              ) : null}
            </span>
            {overlay}
          </>
        ) : null}
      </div>

      {[spread.left, spread.right].some((sheet) => sheet?.kind === 'back') ? <BackNote /> : null}

      {immersive ? null : (
        <div className={styles['controls']}>
          <div className={styles['nav']}>
            <Button
              variant="secondary"
              onClick={() => go(index - 1)}
              disabled={index === 0}
              aria-label={t.bookPage.prev}
            >
              ‹
            </Button>
            {pager ? (
              // The phone's own list of pages: the chosen one is read on the pill over it.
              <span className={styles['pill']}>
                <span role="status" aria-live="polite">
                  {pageName(spread)}
                </span>
                <span aria-hidden="true" className={styles['chevron']} />
                <select
                  aria-label={t.bookPage.pageList}
                  value={index}
                  onChange={(event) => go(Number(event.target.value))}
                >
                  {stripGroups(spreads, preview, t).map((group) => (
                    <optgroup key={group.from} label={group.name}>
                      {spreads.slice(group.from, group.to).map((item, offset) => (
                        <option key={item.at} value={group.from + offset}>
                          {pageName(item)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </span>
            ) : (
              <span className={styles['position']} role="status" aria-live="polite">
                <span>{label}</span>
                {alone && numbered?.kind !== 'page' ? null : (
                  <span className={styles['count']}>
                    {numbered?.kind === 'page' && alone
                      ? `${numbered.number} / ${planPages}`
                      : t.bookPage.spreadPosition(index + 1, spreads.length)}
                  </span>
                )}
              </span>
            )}
            <Button
              variant="secondary"
              onClick={() => go(index + 1)}
              disabled={index === spreads.length - 1}
              aria-label={t.bookPage.next}
            >
              ›
            </Button>
          </div>
          {compact && trailing !== undefined ? (
            <div className={styles['trailing']}>{trailing}</div>
          ) : null}
        </div>
      )}

      {strip ? (
        <div
          className={cx(styles['strip'], immersive && styles['film'], grouped && styles['grouped'])}
          data-open={immersive ? String(stripOpen) : undefined}
          data-part="strip"
          role="group"
          aria-label={t.bookPage.stripLabel}
        >
          {grouped
            ? stripGroups(spreads, preview, t).map((group) => (
                <div
                  key={group.from}
                  className={styles['group']}
                  role="group"
                  aria-label={group.name}
                >
                  <span className={styles['groupName']} aria-hidden="true">
                    {group.name}
                  </span>
                  <div className={styles['groupThumbs']}>
                    {spreads
                      .slice(group.from, group.to)
                      .map((item, offset) => thumbOf(item, group.from + offset))}
                  </div>
                </div>
              ))
            : spreads.map(thumbOf)}
        </div>
      ) : null}
    </div>
  )
}
