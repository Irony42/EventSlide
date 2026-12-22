import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { cx } from '../classNames'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { Button } from './Button'
import type { ReadableRef } from './Dialog'
import {
  narrowedWidth,
  placeBubble,
  unionOf,
  type Box,
  type Size,
  type TourPlacement,
  type TourSide,
} from './tourPlacement'
import styles from './GuidedTour.module.css'

export interface TourStep {
  readonly id: string
  /**
   * The `data-tour` values of what this step lights up, as one box around all of them. Empty for
   * a step about the page as a whole (the welcome), which dims everything and lights nothing.
   * A step none of whose elements has a visible box when the tour opens (not on the page, or
   * in a menu that is `display: none` at this width) is left out. An element can carry several
   * names, space-separated.
   */
  readonly targets: readonly string[]
  readonly title: string
  readonly body: string
  /** The side of the lit element the bubble prefers; it moves when there is no room there. */
  readonly side?: TourSide
  /**
   * The id of the step this one stands in for: kept only when that step was left out for lack of
   * a visible box. A page with two layouts offers one step for each and the tour shows one, never
   * both (the phone's evening stop is the fallback of the laptop's, whose tiles a live event's
   * card shows on a phone too).
   */
  readonly fallbackFor?: string
}

export interface GuidedTourProps {
  readonly open: boolean
  readonly steps: readonly TourStep[]
  /** The person went through to the last step and pressed "Terminer". */
  readonly onFinish: () => void
  /** The person left before the end: "Plus tard", "Passer" or Escape. */
  readonly onDismiss: () => void
  /** Where focus goes when the tour closes. Defaults to what had it when the tour opened. */
  readonly returnFocusRef?: ReadableRef
}

/**
 * At this viewport width and below the bubble is a sheet along an edge of the screen. It is the
 * width at which the event page's phone tab bar takes over from the side menu (`48rem`, in
 * `features/admin/eventLayout/EventNav.module.css`): a target in the tab bar always gets the
 * sheet logic. Keep the two in step.
 */
const SHEET_MAX = 768
const isNarrow = (): boolean => window.innerWidth <= SHEET_MAX
/** Room between the lit element and the edge of the light. */
const PAD = 8

const FOCUSABLE = 'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'

/** What one measure of a step found: where its region is, and where its bubble goes. */
interface Layout {
  readonly stepId: string
  readonly sheet: boolean
  /** On a phone: the edge of the screen the sheet sits on, away from the lit region. */
  readonly sheetAt: 'top' | 'bottom'
  /** On a phone: where the sheet's pointer sits along its edge, from the sheet's own start. */
  readonly sheetArrow: number | null
  readonly box: Box | null
  readonly placement: TourPlacement | null
  /** The bubble's width when it had to narrow to stand beside the region, else `null`: its own. */
  readonly width: number | null
}

const elementsOf = (step: TourStep): HTMLElement[] =>
  step.targets.flatMap((name) =>
    Array.from(document.querySelectorAll<HTMLElement>(`[data-tour~="${name}"]`)),
  )

/** The elements of a step that have a box: not the ones in a menu that is `display: none` here. */
const shownOf = (step: TourStep): HTMLElement[] =>
  elementsOf(step).filter((element) => {
    const rect = element.getBoundingClientRect()
    return rect.width > 0 || rect.height > 0
  })

const boxOf = (step: TourStep): Box | null =>
  unionOf(
    shownOf(step)
      .map((element) => element.getBoundingClientRect())
      .map((rect) => ({ top: rect.top, left: rect.left, width: rect.width, height: rect.height })),
  )

/** The steps worth showing at this width: those with a box, and a fallback only for one without. */
const keptIds = (offered: readonly TourStep[]): readonly string[] => {
  const own = new Set(
    offered
      .filter(
        (step) =>
          step.fallbackFor === undefined && (step.targets.length === 0 || boxOf(step) !== null),
      )
      .map((step) => step.id),
  )
  return offered
    .filter((step) =>
      step.fallbackFor === undefined
        ? own.has(step.id)
        : !own.has(step.fallbackFor) && boxOf(step) !== null,
    )
    .map((step) => step.id)
}

const padded = (box: Box): Box => ({
  top: box.top - PAD,
  left: box.left - PAD,
  width: box.width + 2 * PAD,
  height: box.height + 2 * PAD,
})

/**
 * The bubble's size at `width`, or at its own when `null`. Read by laying it out that way, since its
 * height follows its width; the inline width React wrote is put back, so React's next write is right.
 */
const sizeAt = (bubble: HTMLElement, width: number | null): Size => {
  const written = bubble.style.inlineSize
  bubble.style.inlineSize = width === null ? '' : `${width}px`
  const size = { width: bubble.offsetWidth, height: bubble.offsetHeight }
  bubble.style.inlineSize = written
  return size
}

const prefersReducedMotion = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A short guided tour of a page: the page dims, one region at a time is lit, and a bubble beside
 * it says what it is for (surface: the host's console; the first visit to an event's page).
 *
 * **Modal while it is open.** A layer over the whole page takes every click, the lit region
 * included, so nothing on the page can be pressed from under the tour and nothing leaves it by
 * accident; the bubble's own buttons are the only way on or out. Tab stays in the bubble, Escape
 * leaves, ← and → move. Focus goes back where it came from when the tour closes.
 *
 * **It follows the page rather than freezing it.** The lit region is measured again on every
 * scroll and resize, so the page can still be scrolled by wheel or finger and the light stays on
 * what it explains. Each step brings its region into view first.
 *
 * **The bubble always fits.** Beside the region on a laptop (`placeBubble` keeps it inside the
 * viewport whatever the region does, and it narrows when it has room on no side, to stand beside the
 * region or hide less of it), a sheet at phone widths along the edge away from the region (on top
 * when the region is in the lower half, so it never covers the tab bar), and its buttons wrap rather
 * than leave it.
 */
export function GuidedTour(props: GuidedTourProps) {
  if (!props.open) return null
  return createPortal(<TourLayer {...props} />, document.body)
}

function TourLayer({ steps: offered, onFinish, onDismiss, returnFocusRef }: GuidedTourProps) {
  const t = useTranslations()
  const titleId = useId()
  const bodyId = useId()
  const bubbleRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)

  const layerRef = useRef<HTMLDivElement>(null)

  // Decided when the tour opens, and again when the window is resized (a phone turned on its
  // side swaps the tab bar for the side menu, and the steps with it): a step about something this page does not show (a
  // moderator has no lifecycle buttons) is not a step. On the next frame and not during render: a
  // tour that opens with the page is rendered in the same commit as the regions it lights, and
  // they are not in the document until that commit lands. Only the ids are kept, so the words of
  // each step stay the page's current ones (a language switched while the tour is open).
  const [kept, setKept] = useState<readonly string[] | null>(null)
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setKept(keptIds(offered))
    })
    return () => cancelAnimationFrame(frame)
    // Once per opening, on purpose: a page that re-renders does not reshuffle the tour under the reader.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const steps = kept === null ? null : offered.filter((step) => kept.includes(step.id))
  const [opener] = useState(() => document.activeElement)
  const [index, setIndex] = useState(0)
  const [layout, setLayout] = useState<Layout | null>(null)

  const step = steps?.[index]
  const stepId = step?.id

  // A resize that crosses the breakpoint changes which layout is on screen: the kept steps are
  // decided again, and the reader stays on the step they were on when it survives, else moves to
  // the next one that does.
  const offeredRef = useRef(offered)
  const keptRef = useRef(kept)
  const currentIdRef = useRef(stepId)
  useEffect(() => {
    offeredRef.current = offered
    keptRef.current = kept
    currentIdRef.current = stepId
  })
  useEffect(() => {
    let frame = 0
    const onResize = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const before = keptRef.current
        const all = offeredRef.current
        if (before === null) return
        const after = keptIds(all)
        if (after.length === before.length && after.every((id, at) => id === before[at])) return
        const here = currentIdRef.current
        const position = all.findIndex((one) => one.id === here)
        const shown = all.filter((one) => after.includes(one.id))
        // The stop for the other layout of the same subject is the same step, seen from here.
        const twin =
          all.find((one) => one.id === here)?.fallbackFor ??
          all.find((one) => one.fallbackFor === here)?.id
        const same = shown.findIndex((one) => one.id === here || one.id === twin)
        const following = shown.findIndex((one) => all.indexOf(one) > position)
        setKept(after)
        setIndex(same >= 0 ? same : following >= 0 ? following : Math.max(0, shown.length - 1))
      })
    }
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', onResize)
    }
  }, [])
  const last = steps !== null && index === steps.length - 1
  const intro = step !== undefined && step.targets.length === 0 && index === 0
  const numbered = (steps ?? []).filter((candidate) => candidate.targets.length > 0)
  const position = step === undefined ? 0 : numbered.findIndex((one) => one.id === step.id) + 1
  // A step is shown once it has been measured: until then its bubble is laid out but hidden, so
  // it never shows for a frame where the last step left it.
  const pending = step === undefined || layout?.stepId !== step.id

  // The step as the page describes it now, for the measure that runs on scroll and resize: the
  // page hands a new list on every render, and the effects below must not restart for that.
  const stepRef = useRef(step)
  useEffect(() => {
    stepRef.current = step
  })

  const measure = useCallback(() => {
    const current = stepRef.current
    if (current === undefined) return
    const viewport = { width: window.innerWidth, height: window.innerHeight }
    const narrow = viewport.width <= SHEET_MAX
    const target = boxOf(current)
    const bubble = bubbleRef.current
    const lit = target === null ? null : padded(target)
    // The sheet goes to the side of the lit region with the more room left: on top for the
    // phone's tab bar, at the bottom when the room is the same.
    const above = lit === null ? 0 : lit.top
    const below = lit === null ? viewport.height : viewport.height - (lit.top + lit.height)
    const sheetAt = above > below ? 'top' : 'bottom'
    const sheetLeft = bubble === null ? 0 : bubble.getBoundingClientRect().left
    const sheetWidth = bubble === null ? 0 : bubble.offsetWidth
    const beside = lit === null || bubble === null || narrow ? null : { lit, bubble }
    const width =
      beside === null ? null : narrowedWidth(beside.lit, sizeAt(beside.bubble, null), viewport)
    setLayout({
      stepId: current.id,
      sheet: narrow,
      sheetAt,
      sheetArrow:
        !narrow || lit === null || bubble === null
          ? null
          : Math.max(
              18,
              Math.min(lit.left + lit.width / 2 - sheetLeft - 6, Math.max(18, sheetWidth - 36)),
            ),
      box: lit,
      placement:
        beside === null
          ? null
          : placeBubble(beside.lit, sizeAt(beside.bubble, width), viewport, current.side),
      width,
    })
  }, [])

  // Each step brings what it lights into view, is measured on the next frame, and again on every
  // scroll and resize after that, so the light follows the page.
  useEffect(() => {
    const current = stepRef.current
    if (current === undefined) return
    const first = shownOf(current)[0]
    if (first !== undefined && typeof first.scrollIntoView === 'function') {
      first.scrollIntoView({
        block: isNarrow() ? 'start' : 'center',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      })
    }
    let frame = requestAnimationFrame(measure)
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
    }
  }, [stepId, measure])

  // A resize across the breakpoint is measured while the bubble is still laid out the old way (a
  // sheet as wide as the screen): once it has changed shape it is measured again.
  const laidOutAsSheet = layout?.sheet
  useEffect(() => {
    if (laidOutAsSheet === undefined) return
    const frame = requestAnimationFrame(measure)
    return () => cancelAnimationFrame(frame)
  }, [laidOutAsSheet, measure])

  // The step's main button takes focus once the step is shown: a hidden button cannot.
  useEffect(() => {
    if (!pending) primaryRef.current?.focus({ preventScroll: true })
  }, [pending, stepId])

  // The page under the tour is inert while it is open: no click, no focus, and nothing a screen
  // reader can wander into. Everything else in the body is, not only the app: a toast or another
  // portal is as much "under" the tour. Each element is given back as it was.
  useEffect(() => {
    const layer = layerRef.current
    const others = Array.from(document.body.children).filter(
      (element): element is HTMLElement =>
        element instanceof HTMLElement && element !== layer && !element.hasAttribute('inert'),
    )
    for (const element of others) element.setAttribute('inert', '')
    return () => {
      for (const element of others) element.removeAttribute('inert')
    }
  }, [])

  const next = useCallback(() => {
    if (last) onFinish()
    else setIndex((current) => current + 1)
  }, [last, onFinish])
  const previous = useCallback(() => setIndex((current) => Math.max(0, current - 1)), [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Not the browser's own shortcuts (Alt+← is "back"), and nothing before the first step.
      if (event.altKey || event.ctrlKey || event.metaKey || stepId === undefined) return
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onDismiss()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        // A stray key does not end the tour: finishing is the button's.
        if (!last) next()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        previous()
      } else if (event.key === 'Tab') {
        const focusable = Array.from(
          bubbleRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [],
        )
        const first = focusable[0]
        const final = focusable[focusable.length - 1]
        if (first === undefined || final === undefined) return
        const inside = bubbleRef.current?.contains(document.activeElement) ?? false
        if (event.shiftKey && (document.activeElement === first || !inside)) {
          event.preventDefault()
          final.focus()
        } else if (!event.shiftKey && (document.activeElement === final || !inside)) {
          event.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [next, previous, onDismiss, last, stepId])

  // Focus goes back on close: to the page's "Visite guidée" button when there is one, so the
  // person learns where the tour lives, else to what had it before.
  useEffect(
    () => () => {
      const back = returnFocusRef?.current ?? opener
      if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true })
    },
    [returnFocusRef, opener],
  )

  if (step === undefined) return <div ref={layerRef} className={styles['layer']} />

  const sheet = layout?.sheet ?? isNarrow()
  // While a step is measured the light stays where the last one was; the first step has none yet.
  const box = layout?.box ?? null
  const placement = pending ? null : (layout?.placement ?? null)
  const width = layout?.width ?? null
  const sheetAt = layout?.sheetAt ?? 'bottom'
  const sheetArrow = pending ? null : (layout?.sheetArrow ?? null)

  const bubbleStyle =
    placement !== null
      ? ({
          top: `${placement.top}px`,
          left: `${placement.left}px`,
          ...(width === null ? {} : { inlineSize: `${width}px` }),
          '--tour-arrow': `${placement.arrow}px`,
        } as CSSProperties)
      : sheet && sheetArrow !== null
        ? ({ '--tour-arrow': `${sheetArrow}px` } as CSSProperties)
        : undefined

  return (
    <div ref={layerRef} className={styles['layer']} data-testid="guided-tour">
      {box === null ? (
        <div className={styles['dim']} aria-hidden="true" data-testid="guided-tour-dim" />
      ) : (
        <div
          className={styles['light']}
          aria-hidden="true"
          data-testid="guided-tour-light"
          style={{
            top: `${box.top}px`,
            left: `${box.left}px`,
            width: `${box.width}px`,
            height: `${box.height}px`,
          }}
        />
      )}
      <div
        ref={bubbleRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className={cx(
          styles['bubble'],
          sheet ? styles['sheet'] : undefined,
          !sheet && placement === null ? styles['centred'] : undefined,
        )}
        data-side={
          sheet
            ? sheetArrow === null
              ? 'none'
              : sheetAt === 'top'
                ? 'top'
                : 'bottom'
            : (placement?.side ?? 'none')
        }
        data-sheet={sheet ? sheetAt : undefined}
        data-pending={pending ? '' : undefined}
        style={bubbleStyle}
      >
        {intro ? null : (
          <div className={styles['head']}>
            <p className={styles['count']}>{t.ui.tourStep(position, numbered.length)}</p>
            <ol className={styles['dots']} aria-hidden="true">
              {numbered.map((candidate) => (
                <li key={candidate.id} data-on={candidate === step ? '' : undefined} />
              ))}
            </ol>
          </div>
        )}
        <h2 id={titleId} className={styles['title']}>
          {step.title}
        </h2>
        <p id={bodyId} className={styles['body']}>
          {step.body}
        </p>
        <div className={styles['actions']}>
          {last ? null : (
            <Button variant="ghost" size="sm" onClick={onDismiss}>
              {intro ? t.ui.tourLater : t.ui.tourSkip}
            </Button>
          )}
          <span className={styles['spacer']} />
          {index === 0 ? null : (
            <Button variant="secondary" size="sm" onClick={previous}>
              {t.ui.tourPrevious}
            </Button>
          )}
          <Button ref={primaryRef} variant="primary" size="sm" onClick={next}>
            {intro ? t.ui.tourStart : last ? t.ui.tourFinish : t.ui.tourNext}
          </Button>
        </div>
      </div>
    </div>
  )
}
