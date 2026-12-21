import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Icon, type IconName } from '../../../design-system/components/Icon'
import { cx } from '../../../design-system/classNames'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { UiText } from '../../../lib/i18n/translations'
import styles from '../print/PrintRail.module.css'
import {
  TABLE_PANELS,
  TABLE_PANEL_ID,
  tablePanelAfterKey,
  tableTabId,
  type TablePanel,
} from './tablePanels'

const ICONS: Readonly<Record<TablePanel, IconName>> = {
  object: 'utensils',
  collection: 'layout',
  content: 'text',
  colour: 'palette',
  print: 'printer',
}

const LABELS: Readonly<Record<TablePanel, (text: UiText) => string>> = {
  object: (text) => text.admin.tablePanelObject,
  collection: (text) => text.admin.tablePanelCollection,
  content: (text) => text.admin.tablePanelContent,
  colour: (text) => text.admin.tablePanelColour,
  print: (text) => text.admin.tablePanelPrint,
}

/**
 * The Table screen's five entries, drawn like the cards workshop's rail (same stylesheet): a
 * column on a laptop, a row on a tablet, the bottom bar of a phone. One tab stays in the tab order
 * and the arrows, Home and End move between the others.
 */
export function TableRail({
  active,
  onChange,
}: {
  readonly active: TablePanel
  readonly onChange: (panel: TablePanel) => void
}) {
  const t = useTranslations()
  const tabs = useRef(new Map<TablePanel, HTMLButtonElement>())
  const list = useRef<HTMLDivElement>(null)
  const [vertical, setVertical] = useState(false)
  useEffect(() => {
    const measure = () => {
      if (list.current !== null) {
        setVertical(getComputedStyle(list.current).flexDirection === 'column')
      }
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = tablePanelAfterKey(active, event.key)
    if (next === null) return
    event.preventDefault()
    onChange(next)
    tabs.current.get(next)?.focus()
  }

  return (
    <div
      ref={list}
      role="tablist"
      aria-label={t.admin.tablePanelLabel}
      aria-orientation={vertical ? 'vertical' : 'horizontal'}
      className={styles['rail']}
      onKeyDown={onKeyDown}
    >
      {TABLE_PANELS.map((panel) => (
        <button
          key={panel}
          ref={(element) => {
            if (element === null) tabs.current.delete(panel)
            else tabs.current.set(panel, element)
          }}
          type="button"
          role="tab"
          id={tableTabId(panel)}
          aria-selected={panel === active}
          aria-controls={TABLE_PANEL_ID}
          tabIndex={panel === active ? 0 : -1}
          className={cx(styles['tab'], panel === active && styles['current'])}
          onClick={() => onChange(panel)}
        >
          <Icon name={ICONS[panel]} />
          <span className={styles['label']}>{LABELS[panel](t)}</span>
        </button>
      ))}
    </div>
  )
}
