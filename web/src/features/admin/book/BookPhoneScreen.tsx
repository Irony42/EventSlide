import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CloseIcon } from '../../../design-system/components/CloseIcon'
import { Dialog } from '../../../design-system/components/Dialog'
import { IconButton } from '../../../design-system/components/IconButton'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useBackHold } from '../../../lib/useBackHold'
import { useKeyboardInset } from './useKeyboardInset'
import styles from './BookPhoneScreen.module.css'

export interface BookPhoneTab {
  readonly id: string
  readonly label: string
}

export interface BookPhoneSheet {
  /** A tab's id, or the name of another content (the photograph, the points to check). */
  readonly id: string
  /** The accessible name of the sheet. */
  readonly label: string
  /** The content closes the sheet with a button of its own (the photograph's). */
  readonly ownClose?: boolean
  readonly content: ReactNode
}

export interface BookPhoneScreenProps {
  readonly back: { readonly to: string; readonly label: string }
  readonly title: string
  /** Under the title: the counts, or whether the last change is saved. */
  readonly status?: ReactNode
  readonly actions?: ReactNode
  /** Above the book: the ready card, the notices. */
  readonly top?: ReactNode
  readonly book: ReactNode
  /** A line under the book, left out on a short screen. */
  readonly note?: ReactNode
  readonly tabs: readonly BookPhoneTab[]
  readonly onTab: (id: string) => void
  readonly sheet: BookPhoneSheet | null
  readonly onCloseSheet: () => void
  /** Something with no sheet of its own that the back gesture puts away too (it calls `onCloseSheet`). */
  readonly holdBack?: boolean
  /** The main gesture, under the tabs. */
  readonly primary: ReactNode
  /** Put out of sight while the full-screen editor covers it. */
  readonly hidden?: boolean
}

const isField = (node: Element | null): node is HTMLElement =>
  node instanceof HTMLTextAreaElement ||
  (node instanceof HTMLInputElement && node.type !== 'checkbox' && node.type !== 'radio')

/**
 * The book on a phone (spec 53, P17): one page at a time, the settings as tabs at the foot, and whatever is chosen
 * in a sheet that comes up over them while the page stays in sight above it. The workshop and the editor share it.
 * Presentation only. The sheet is the design system's `Dialog` (focus held, given back, Escape), and the browser's
 * back gesture closes it.
 */
export function BookPhoneScreen(props: BookPhoneScreenProps) {
  const { sheet, onCloseSheet, tabs } = props
  const t = useTranslations()
  const screen = useRef<HTMLDivElement>(null)
  const open = sheet !== null && props.hidden !== true
  useKeyboardInset(open)
  useBackHold(open || (props.holdBack === true && props.hidden !== true), onCloseSheet)

  // What the screen covers (the site's header and footer) leaves the keyboard and the screen reader with it.
  useEffect(() => {
    const covered: HTMLElement[] = []
    for (
      let node = screen.current as HTMLElement | null;
      node !== null;
      node = node.parentElement
    ) {
      for (const sibling of node.parentElement?.children ?? []) {
        if (sibling === node || !sibling.matches('a, header, footer, nav')) continue
        if (!(sibling instanceof HTMLElement) || sibling.inert === true) continue
        sibling.inert = true
        covered.push(sibling)
      }
    }
    return () => {
      for (const node of covered) node.inert = false
    }
  }, [])

  // The page makes room for the sheet: its size is told to the stylesheet, which shrinks the book above it.
  const observed = useRef<ResizeObserver | null>(null)
  const measure = useCallback((node: HTMLDivElement | null): void => {
    observed.current?.disconnect()
    observed.current = null
    const root = screen.current
    if (node === null || root === null) {
      root?.style.removeProperty('--sheet-h')
      root?.style.removeProperty('--sheet-w')
      return
    }
    const set = (): void => {
      const box = node.closest('dialog')?.getBoundingClientRect() ?? node.getBoundingClientRect()
      root.style.setProperty('--sheet-h', `${Math.round(box.height)}px`)
      root.style.setProperty('--sheet-w', `${Math.round(box.width)}px`)
    }
    set()
    if (typeof ResizeObserver === 'undefined') return
    observed.current = new ResizeObserver(set)
    observed.current.observe(node)
  }, [])

  // The keyboard comes up after the field took the focus: the field is brought back above it.
  useEffect(() => {
    const viewport = window.visualViewport
    if (!open || viewport === null || viewport === undefined) return undefined
    const show = (): void => {
      const field = document.activeElement
      if (isField(field) && screen.current?.contains(field) === true)
        field.scrollIntoView?.({ block: 'nearest' })
    }
    viewport.addEventListener('resize', show)
    return () => viewport.removeEventListener('resize', show)
  }, [open])

  // Another content in an open sheet: the focus stays in it, not on the control that went with the last one.
  const content = useRef<HTMLDivElement | null>(null)
  const shown = open ? sheet.id : null
  const last = useRef<string | null>(null)
  useEffect(() => {
    const before = last.current
    last.current = shown
    if (shown === null) {
      // The dialog gave the focus back to what opened it: after a change of tab that is another tab.
      const tab = Array.from(
        screen.current?.querySelectorAll<HTMLElement>('button[data-tab]') ?? [],
      ).find((button) => button.dataset['tab'] === before)
      const at = document.activeElement
      if (at === document.body || at?.hasAttribute('data-tab') === true) tab?.focus()
      return
    }
    // The style in use is shown, wherever it stands in the row (once the dialog is laid out).
    content.current
      ?.querySelector('[data-style-cards] input:checked')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
    if (document.activeElement !== document.body) return
    content.current?.querySelector<HTMLElement>('button:not([disabled])')?.focus()
  }, [shown])
  const hold = useCallback(
    (node: HTMLDivElement | null): void => {
      content.current = node
      measure(node)
    },
    [measure],
  )

  const dock = (
    <div className={styles['dock']}>
      {tabs.length === 0 ? null : (
        <nav className={styles['tabs']} aria-label={t.bookEditor.settingsHeading}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={styles['tab']}
              data-tab={tab.id}
              aria-haspopup="dialog"
              aria-expanded={sheet?.id === tab.id}
              // A second touch on the open tab puts the sheet down.
              onClick={() => (sheet?.id === tab.id ? onCloseSheet() : props.onTab(tab.id))}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      )}
      <div className={styles['primary']}>{props.primary}</div>
    </div>
  )
  const tabbed = sheet !== null && tabs.some((tab) => tab.id === sheet.id)

  return (
    <div
      ref={screen}
      className={cx(styles['screen'], open && styles['sheeted'])}
      data-book-phone
      hidden={props.hidden}
    >
      <header className={styles['head']}>
        <Link to={props.back.to} className={styles['back']} aria-label={props.back.label}>
          <span aria-hidden="true">‹</span>
        </Link>
        <div className={styles['headline']}>
          <h1 className={styles['title']} tabIndex={-1} data-book-title>
            {props.title}
          </h1>
          {props.status}
        </div>
        {props.actions === undefined ? null : (
          <div className={styles['actions']}>{props.actions}</div>
        )}
      </header>
      <div className={styles['body']}>
        {props.top === undefined ? null : <div className={styles['top']}>{props.top}</div>}
        <div className={styles['book']}>{props.book}</div>
        {props.note === undefined ? null : <div className={styles['note']}>{props.note}</div>}
      </div>
      {dock}
      <Dialog
        open={open}
        title={sheet?.label ?? ''}
        onClose={onCloseSheet}
        hideHeader
        className={styles['sheet']}
      >
        {sheet === null ? null : (
          <div ref={hold} className={styles['content']}>
            {sheet.ownClose === true ? (
              <span className={styles['grip']} aria-hidden="true" />
            ) : (
              <div className={styles['sheetTop']}>
                <span className={styles['grip']} aria-hidden="true" />
                <IconButton
                  className={styles['close']}
                  variant="ghost"
                  icon={<CloseIcon />}
                  aria-label={t.ui.dialogClose}
                  onClick={onCloseSheet}
                />
              </div>
            )}
            <div className={styles['scroll']}>{sheet.content}</div>
            {tabbed ? dock : null}
          </div>
        )}
      </Dialog>
    </div>
  )
}
