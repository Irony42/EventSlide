import { type BookOptionsV2, designOptionsOf } from '../../../domain/book/bookOptionsV2'
import { normalizeTimeZone } from '../../../domain/book/bookTime'
import { parseBookSubtitle, parseBookTitle } from '../../../domain/book/bookTitle'
import type { EventLanguage } from '../../../domain/events/eventLanguage'
import type { DomainError } from '../../../domain/shared/errors'
import { err, ok, type Result } from '../../../domain/shared/result'
import type { RequestAlbumBookV2 } from './requestAlbumBook'

/** The settings of a draft, as the v2 body of `POST /book` carries them. */
export type BookDraftSettings = Omit<RequestAlbumBookV2, 'eventId' | 'layout'>

/**
 * The options a draft keeps (spec 47): the title and subtitle cleaned like the dialog's, the language of the event's wall
 * when none was chosen, the printer version only when the box offers it, the zone Paris when unreadable.
 */
export const bookOptionsOfSettings = (
  settings: BookDraftSettings,
  wallLanguage: EventLanguage,
  printEnabled: boolean,
): Result<BookOptionsV2, DomainError> => {
  const title = parseBookTitle(settings.title)
  if (!title.ok) return err(title.error)
  const subtitle = parseBookSubtitle(settings.subtitle)
  if (!subtitle.ok) return err(subtitle.error)
  return ok({
    title: title.value,
    subtitle: subtitle.value,
    language: settings.language ?? wallLanguage,
    style: settings.style,
    selection: settings.selection,
    showAuthors: settings.showAuthors,
    showCaptions: settings.showCaptions,
    includeGuestbook: settings.includeGuestbook,
    printVersion: settings.printVersion && printEnabled,
    timeZone: normalizeTimeZone(settings.timeZone),
    ...designOptionsOf(settings),
  })
}
