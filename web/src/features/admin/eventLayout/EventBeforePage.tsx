import { canManageEvent } from '../../../lib/eventLifecycle'
import { PreparePage } from '../preparation/PreparePage'
import { EventMomentPage } from './EventMomentPage'
import { useEventPage } from './useEventPage'

/**
 * « Préparer » (spec 41): for the owner of a draft or of an open event it is the list of what to do before the
 * evening; for anyone else, or once the event is over, it stays the moment's list of pages.
 */
export function EventBeforePage() {
  const { event } = useEventPage()
  const list = canManageEvent(event.role) && (event.status === 'draft' || event.status === 'live')
  return list ? <PreparePage /> : <EventMomentPage moment="before" />
}
