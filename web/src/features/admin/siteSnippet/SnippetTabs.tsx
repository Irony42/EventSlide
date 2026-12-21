import { useId, useState, type KeyboardEvent, type ReactNode } from 'react'
import styles from './SiteSnippet.module.css'

export interface SnippetTab {
  readonly id: string
  readonly label: string
  readonly panel: ReactNode
}

/**
 * Two (or more) tabs, one panel shown: the text and the HTML of a snippet. Arrow keys move between the
 * tabs; only the open one is in the tab order, as the ARIA pattern asks. The panels are the caller's.
 */
export function SnippetTabs({
  tabs,
  label,
}: {
  readonly tabs: readonly SnippetTab[]
  readonly label: string
}) {
  const ids = useId()
  const [current, setCurrent] = useState(tabs[0]?.id ?? '')
  const open = tabs.find((tab) => tab.id === current) ?? tabs[0]

  const move = (pressed: KeyboardEvent<HTMLButtonElement>) => {
    const index = tabs.findIndex((tab) => tab.id === current)
    const step = pressed.key === 'ArrowRight' ? 1 : pressed.key === 'ArrowLeft' ? -1 : 0
    if (step === 0) return
    pressed.preventDefault()
    const next = tabs[(index + step + tabs.length) % tabs.length]
    if (next === undefined) return
    setCurrent(next.id)
    document.getElementById(`${ids}-tab-${next.id}`)?.focus()
  }

  if (open === undefined) return null
  return (
    <div className={styles['tabs']}>
      <div className={styles['tablist']} role="tablist" aria-label={label}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            id={`${ids}-tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={tab.id === open.id}
            aria-controls={`${ids}-panel`}
            tabIndex={tab.id === open.id ? 0 : -1}
            className={styles['tab']}
            onClick={() => setCurrent(tab.id)}
            onKeyDown={move}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${ids}-panel`}
        aria-labelledby={`${ids}-tab-${open.id}`}
        className={styles['panel']}
      >
        {open.panel}
      </div>
    </div>
  )
}
