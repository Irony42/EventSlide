import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import styles from './BookSettingGroup.module.css'

export interface BookSettingGroupProps {
  readonly title: string
  /** One line: what is chosen, readable while the group is folded. */
  readonly summary: string
  readonly open: boolean
  readonly onToggle: () => void
  readonly children: ReactNode
  /** The level of the title under the page's own headings. */
  readonly headingLevel?: 2 | 3 | undefined
  /** The content alone, open: a phone's sheet, where the tab is the title. */
  readonly bare?: boolean | undefined
  /** Another group is the one a phone's sheet shows. */
  readonly absent?: boolean | undefined
}

/**
 * One group of the book's settings, folded to its title and summary (spec 53, P15). No layout of its own around it,
 * so it stands in a column (the page and the editor) as well as in a sheet. Folded content stays mounted, hidden.
 */
export function BookSettingGroup({
  title,
  summary,
  open,
  onToggle,
  children,
  headingLevel = 2,
  bare = false,
  absent = false,
}: BookSettingGroupProps) {
  const id = useId()
  const Heading = headingLevel === 3 ? 'h3' : 'h2'
  const toggle = useRef<HTMLButtonElement>(null)
  const asked = useRef(false)
  // The group open above folds as this one opens: without this, the header just touched leaves the screen.
  useLayoutEffect(() => {
    if (open && asked.current) toggle.current?.scrollIntoView?.({ block: 'nearest' })
    asked.current = false
  }, [open])
  if (absent) return null
  if (bare) return <div className={styles['body']}>{children}</div>
  return (
    <section className={styles['group']}>
      <Heading className={styles['heading']}>
        <button
          ref={toggle}
          type="button"
          className={styles['toggle']}
          aria-expanded={open}
          aria-controls={`${id}-body`}
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-summary`}
          onClick={() => {
            asked.current = true
            onToggle()
          }}
        >
          <span className={styles['text']}>
            <span id={`${id}-title`} className={styles['title']}>
              {title}
            </span>
            <span id={`${id}-summary`} className={styles['summary']}>
              {summary}
            </span>
          </span>
          <span className={styles['chevron']} aria-hidden="true" />
        </button>
      </Heading>
      <div id={`${id}-body`} className={styles['body']} hidden={!open}>
        {children}
      </div>
    </section>
  )
}
