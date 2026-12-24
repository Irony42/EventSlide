import { Fragment } from 'react'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import type { OutdatedReason } from './bookOutdated'
import styles from './BookOutdatedNote.module.css'

/** « Ce PDF n’est plus à jour » and why (spec 53, P4); nothing when it is. */
export function BookOutdatedNote({ reasons }: { readonly reasons: readonly OutdatedReason[] }) {
  const t = useTranslations()
  const why = reasons.map((reason) => {
    switch (reason.kind) {
      case 'style':
        return t.admin.bookOutdatedStyle(t.admin.bookStyleNames[reason.style])
      case 'settings':
        // The style already says that the host changed something.
        return reasons.some((other) => other.kind === 'style') ? null : t.admin.bookOutdatedSettings
      case 'pages':
        return t.admin.bookOutdatedPages
      case 'handPages':
        return t.admin.bookOutdatedHandPages
      case 'photos':
        return t.admin.bookOutdatedPhotos(reason.count)
      case 'messages':
        return t.admin.bookOutdatedMessages(reason.count)
    }
  })
  return (
    // Always there, so that what it comes to say is announced.
    <p className={styles['note']} role="status">
      {reasons.length === 0 ? null : (
        <>
          <strong>{t.admin.bookOutdated}</strong>
          {why.map((part, index) =>
            part === null ? null : <Fragment key={reasons[index]?.kind}> {part}</Fragment>,
          )}
        </>
      )}
    </p>
  )
}
