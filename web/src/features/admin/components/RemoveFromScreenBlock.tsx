import { useState } from 'react'
import { Button } from '../../../design-system/components/Button'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { OnScreenRemover } from '../../../app/OnScreenRemover'
import { RemovalNotice } from '../../../app/RemovalNotice'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { messageForError } from '../../../lib/i18n/translations'
import type { RemoverFacts } from '../../../lib/removerFacts'
import {
  REMOVER_COUNT,
  useRemoveFromScreen,
  type RemoveFromScreen,
} from '../hooks/useRemoveFromScreen'
import styles from './RemoveFromScreenBlock.module.css'

export interface RemoveFromScreenBlockProps {
  readonly slug: string
  /** From `removerFacts`: whether it is open, and whether the screen is showing yet. */
  readonly facts: Pick<RemoverFacts, 'open' | 'kind'>
}

/**
 * "Retirer de l'écran" on the event page (spec 39; surface: the host and the moderator, phone in
 * hand, a room looking at the screen): the last photos shown, one button each, an "Annuler" that
 * waits ten seconds. In manual publication it is one folded line, because somebody approved
 * those photos already; it reads nothing until it is opened.
 *
 * It owns its own reading, so the page that places it (`EventHomePage`) stays one line longer.
 */
export function RemoveFromScreenBlock({ slug, facts }: RemoveFromScreenBlockProps) {
  const t = useTranslations()
  // Derived, not copied once: a host who switches to automatic publication with the page open
  // gets the block open, with no toggle to look for.
  const [opened, setOpened] = useState(false)
  const expanded = facts.open || opened
  const before = facts.kind === 'beforeReveal'
  const removal = useRemoveFromScreen(slug, expanded, before)
  const title = before ? t.removeFromScreen.titleBeforeReveal : t.removeFromScreen.title

  return (
    <div className={styles['block']}>
      {facts.open ? null : (
        <Button
          variant="ghost"
          className={styles['toggle']}
          aria-expanded={expanded}
          onClick={() => setOpened((current) => !current)}
        >
          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span> {title}
        </Button>
      )}
      {!expanded ? null : removal.error !== null && removal.photos === null ? (
        <LoadFailure message={messageForError(removal.error, t)} onRetry={removal.retry} />
      ) : removal.photos === null ? (
        <Pending label={t.app.loading} />
      ) : (
        <OnScreenRemover
          title={title}
          hint={before ? t.removeFromScreen.hintBeforeReveal : t.removeFromScreen.hint}
          emptyText={before ? t.removeFromScreen.emptyBeforeReveal : t.removeFromScreen.empty}
          photos={removal.photos.slice(0, REMOVER_COUNT)}
          onRemove={removal.remove}
          onReject={removal.reject}
          onToggleHighlight={removal.toggleHighlight}
        />
      )}
      <RemovalNotices removal={removal} />
    </div>
  )
}

/**
 * The ten-second "Annuler" of each removal, at the bottom of the screen: the same on the event page
 * and on the screen's remote (specs 39 and 55).
 */
export function RemovalNotices({ removal }: { readonly removal: RemoveFromScreen }) {
  const t = useTranslations()
  return (
    // A live region has to exist before its content does, or the first notice is swallowed.
    <div className={styles['notices']} role="status" aria-live="polite">
      {removal.notices.map((entry) => (
        <RemovalNotice
          key={entry.key}
          message={
            entry.beforeReveal
              ? t.removeFromScreen.removedBeforeReveal(entry.author)
              : t.removeFromScreen.removed(entry.author)
          }
          actionLabel={t.removeFromScreen.undo}
          onAction={() => removal.undo(entry.key)}
          onExpire={() => removal.dismiss(entry.key)}
        />
      ))}
    </div>
  )
}
