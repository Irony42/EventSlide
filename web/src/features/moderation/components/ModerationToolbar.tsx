import { cx } from '../../../design-system/classNames'
import { Badge } from '../../../design-system/components/Badge'
import { Button } from '../../../design-system/components/Button'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { ModerationDecision } from '../../../lib/api/dto'
import type { StatusFilter } from '../hooks/useModerationQueue'
import styles from './ModerationToolbar.module.css'

/**
 * The console's header: what is shown, how much is waiting, and, once something is
 * selected, what to do with it. It is two lines, so that the first row of photos keeps its
 * "Publier" and "Refuser" on a laptop screen (spec 55, 3.2).
 *
 * It stays visible while the grid scrolls under it, because the pending count is the
 * number a host glances at between courses, and because the bulk actions have to be
 * reachable without scrolling back to the top of a hundred-photo queue.
 */

interface FilterOption {
  readonly value: StatusFilter
  readonly label: string
  /** What the filter holds, where the words alone do not say (MOD-13). */
  readonly hint?: string
}

export interface ModerationToolbarProps {
  readonly pendingCount: number
  /** Whether the stream is delivering. A host must know when it has gone quiet. */
  readonly connected: boolean
  readonly filter: StatusFilter
  readonly selectedCount: number
  readonly busy: boolean
  readonly onFilterChange: (filter: StatusFilter) => void
  readonly onSelectAll: () => void
  readonly onClearSelection: () => void
  readonly onBulk: (decision: ModerationDecision) => void
}

export function ModerationToolbar({
  pendingCount,
  connected,
  filter,
  selectedCount,
  busy,
  onFilterChange,
  onSelectAll,
  onClearSelection,
  onBulk,
}: ModerationToolbarProps) {
  const t = useTranslations()
  const hasSelection = selectedCount > 0

  /**
   * Pending first: it is the tab a host actually works in.
   *
   * Built here rather than at module load, because the labels are read in whichever
   * language the moderator chose and a module-level table would freeze the first one.
   */
  const FILTERS: readonly FilterOption[] = [
    { value: 'pending', label: t.moderation.filterPending },
    { value: 'all', label: t.moderation.filterAll },
    { value: 'published', label: t.moderation.filterPublished },
    {
      value: 'rejected',
      label: t.moderation.filterRejected,
      hint: t.moderation.filterRejectedHint,
    },
    { value: 'hidden', label: t.moderation.filterHidden, hint: t.moderation.filterHiddenHint },
  ]

  return (
    <div className={styles['toolbar']}>
      <div className={styles['row']}>
        {/*
          Buttons with `aria-pressed` rather than a tab list: these filter a list that
          stays in place, and announcing them as tabs would promise a panel switch that
          does not happen.
        */}
        <div className={styles['filters']} role="group" aria-label={t.moderation.filterLabel}>
          {FILTERS.map((option) => (
            <Button
              key={option.value}
              size="sm"
              variant={option.value === filter ? 'primary' : 'ghost'}
              aria-pressed={option.value === filter}
              {...(option.hint === undefined ? {} : { title: option.hint })}
              onClick={() => onFilterChange(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>

        <div className={styles['aside']}>
          {/*
            One live region per concern. The count changes on its own as guests upload,
            and a host who is not looking at the screen still needs to be told.
          */}
          <div aria-live="polite" className={styles['status']}>
            <Badge tone={pendingCount > 0 ? 'warning' : 'neutral'}>
              {t.moderation.pending(pendingCount)}
            </Badge>
          </div>

          <div aria-live="polite" className={styles['status']}>
            <Badge tone={connected ? 'success' : 'warning'}>
              {connected ? t.moderation.live : t.moderation.liveLost}
            </Badge>
          </div>

          <Button size="sm" variant="ghost" onClick={onSelectAll}>
            {t.moderation.selectAll}
          </Button>
        </div>
      </div>

      {/*
        One line, two tenants: the shortcuts, and the actions of a selection in their place. The one
        not shown keeps its box, so the line is as tall as the taller of the two and ticking a photo
        never moves the grid, even where the actions take more lines than the shortcuts.
      */}
      <div className={styles['slot']}>
        <p className={cx(styles['shortcuts'], hasSelection && styles['covered'])}>
          <span className={styles['shortcutsLabel']}>{t.moderation.shortcuts}</span>{' '}
          {t.moderation.shortcutsLine}
        </p>
        <div className={styles['bulk']}>
          {/* The count alone is announced, never the buttons. Empty until something is ticked, with
              its room drawn by the style sheet. */}
          <span
            aria-live="polite"
            data-testid="selection-announce"
            data-reserve={t.moderation.selected(1)}
            className={styles['selection']}
          >
            {hasSelection ? t.moderation.selected(selectedCount) : ''}
          </span>
          {/* Drawn with nothing ticked, out of sight and out of reach, to hold its room. */}
          <div
            className={cx(styles['actions'], !hasSelection && styles['covered'])}
            inert={!hasSelection}
            aria-hidden={hasSelection ? undefined : true}
          >
            <Button size="sm" variant="ghost" onClick={onClearSelection}>
              {t.moderation.clearSelection}
            </Button>
            <Button size="sm" variant="primary" loading={busy} onClick={() => onBulk('publish')}>
              {t.moderation.bulkPublish(selectedCount)}
            </Button>
            <Button size="sm" variant="danger" loading={busy} onClick={() => onBulk('reject')}>
              {t.moderation.bulkReject(selectedCount)}
            </Button>
            <Button size="sm" variant="secondary" loading={busy} onClick={() => onBulk('hide')}>
              {t.moderation.bulkHide(selectedCount)}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
