import { HostBreadcrumb, type HostBreadcrumbProps } from '../../../app/HostBreadcrumb'
import { HostEventsLink } from '../../../app/HostEventsLink'
import { LoadFailure } from '../../../design-system/components/Async'
import { messageForCode } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'

/**
 * What a console becomes once the server answers `404 event.notFound` for its event: the access
 * was withdrawn during the evening, or the event is gone. The server answers both alike, and so
 * does this. Nothing is left to retry, only the way back to the reader's own events.
 */
export function EventOutOfReach({
  slug,
  page,
}: {
  readonly slug: string
  readonly page: HostBreadcrumbProps['page']
}) {
  const t = useTranslations()
  return (
    <>
      <HostBreadcrumb slug={slug} page={page} eventName={null} />
      <LoadFailure
        as="h1"
        message={messageForCode('event.notFound', t)}
        secondaryAction={<HostEventsLink />}
      />
    </>
  )
}
