import { Card } from '../../design-system/components/Card'
import { Notice } from '../../design-system/components/Notice'
import { useToast } from '../../design-system/components/useToast'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { AnnouncementControls } from '../../app/AnnouncementControls'

export interface AnnouncementsPanelProps {
  readonly slug: string
  readonly live: boolean
  /** An archived event: the list is read, and every control is off. */
  readonly readOnly: boolean
  /** The event's scheduled opening, when it has one: it decides which night a time like "00:30" means. */
  readonly opensAt: string | null
}

/** The event page's panel: the controls in a card, refusals as toasts. Any moderator's (spec 21). */
export function AnnouncementsPanel({ slug, live, opensAt, readOnly }: AnnouncementsPanelProps) {
  const t = useTranslations()
  const toast = useToast()

  return (
    <Card as="h2" title={t.announcement.title}>
      {readOnly ? (
        <Notice tone="neutral" role="status" variant="boxed">
          {t.errors['event.immutable']}
        </Notice>
      ) : null}
      <AnnouncementControls
        slug={slug}
        readOnly={readOnly}
        live={live}
        opensAt={opensAt}
        pinnedActions
        onFailure={(message) => {
          if (message !== null) toast.show(message, { tone: 'danger' })
        }}
      />
    </Card>
  )
}
