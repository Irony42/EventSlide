import type { BookEdits, BookPreviewDto, BookProofItemDto } from '../../../lib/api/dto'
import type { UiText } from '../../../lib/i18n/translations'
import { placeOf } from './bookEditorModel'

/** What a text of the draft is called, from the key the proof names it by. */
const textLabel = (e: UiText['bookEditor'], key: string): string => {
  const chapter = /^chapter:(\d+):(title|subtitle)$/.exec(key)
  if (chapter !== null) {
    const number = Number(chapter[1]) + 1
    return chapter[2] === 'title' ? e.texts.chapterTitle(number) : e.texts.chapterSubtitle(number)
  }
  const programme = /^programme:\d+:(label|place)$/.exec(key)
  if (programme !== null) {
    return programme[1] === 'label' ? e.texts.programmeLabel : e.texts.programmePlace
  }
  if (key.startsWith('textPageTitle:')) return e.texts.textPageTitle
  if (key.startsWith('textPage:')) return e.texts.textPage
  switch (key) {
    case 'title':
    case 'subtitle':
    case 'back':
    case 'thanksTitle':
    case 'endNote':
    case 'dedication':
    case 'dedicationSignature':
    case 'mission':
      return e.texts[key]
    default:
      return e.texts.other
  }
}

/** Whether the point is about a text of the draft, which the Textes tab can open: not a mission's, not the programme's. */
export const editableTextKey = (item: BookProofItemDto): string | undefined =>
  (item.kind === 'textOverflow' || item.kind === 'hostLettersDropped') &&
  item.textKey !== 'mission' &&
  item.textKey?.startsWith('programme:') !== true
    ? item.textKey
    : undefined

/** The sentence of a point: its title and what it says, from the ids and numbers the proof carries. */
export const pointText = (
  t: UiText,
  item: BookProofItemDto,
  preview: BookPreviewDto | null,
  /** The host's own caption choices: a point about the host's own caption names « votre légende », not a guest. */
  captions?: BookEdits['captions'],
): { readonly title: string; readonly body: string } => {
  const place =
    preview === null || item.photoIds?.[0] === undefined ? null : placeOf(preview, item.photoIds[0])
  const author = place?.photo.author ?? place?.photo.byline ?? ''
  const e = t.bookEditor
  const photoId = item.photoIds?.[0]
  const ownCaption = photoId !== undefined && captions?.[photoId]?.mode === 'own'
  switch (item.kind) {
    case 'dpiBlock':
      return {
        title: e.dpiBlockTitle,
        body: e.dpiBlockBody(
          author,
          place?.photo.width ?? 0,
          place?.photo.height ?? 0,
          item.dpi ?? 0,
        ),
      }
    case 'dpiWarn':
      return { title: e.dpiWarnTitle, body: e.dpiWarnBody(author, item.dpi ?? 0) }
    case 'textOverflow':
      return { title: e.overflowTitle, body: e.overflowBody(textLabel(e, item.textKey ?? '')) }
    case 'textPageEmpty':
      return { title: e.emptyPageTitle, body: e.emptyPageBody }
    case 'captionNoBox':
      return {
        title: e.captionNoBoxTitle,
        body: ownCaption ? e.captionNoBoxBodyOwn : e.captionNoBoxBody(author),
      }
    case 'captionTooLong':
      return {
        title: e.captionLongTitle,
        body: ownCaption ? e.captionLongBodyOwn : e.captionLongBody(author),
      }
    case 'emojiDropped':
      return { title: e.emojiDroppedTitle, body: e.emojiDroppedBody(item.count ?? 0) }
    case 'lettersDropped':
      return { title: e.lettersDroppedTitle, body: e.lettersDroppedBody(item.count ?? 0) }
    case 'hostLettersDropped':
      return {
        title: e.lettersDroppedTitle,
        body: e.hostLettersBody(textLabel(e, item.textKey ?? '')),
      }
    case 'guestbookOut':
      return { title: e.guestbookOutTitle, body: e.guestbookOutBody(item.count ?? 0) }
    case 'printTooLong':
      return { title: e.printTooLongTitle, body: e.printTooLongBody(item.count ?? 0) }
    case 'pageRefreshed':
      return { title: e.noticePageRefreshedTitle, body: e.noticePageRefreshedBody }
    case 'coverReset':
      return { title: e.noticeCoverResetTitle, body: e.noticeCoverResetBody }
    case 'photoRemoved':
      return { title: e.noticePhotoRemovedTitle, body: e.noticePhotoRemovedBody }
    default:
      return { title: e.otherTitle, body: '' }
  }
}
