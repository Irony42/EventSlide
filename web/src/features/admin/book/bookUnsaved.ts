import type { BookDraftDto, BookEdit } from '../../../lib/api/dto'

/**
 * The draft as the fields show it: the texts typed and not saved are still the host's, so a field opened again (a sheet
 * closed, a screen turned) holds them. What is drawn and what is asked of the server stay the draft's own.
 */
export const withUnsaved = (draft: BookDraftDto, unsaved: readonly BookEdit[]): BookDraftDto =>
  unsaved.reduce((shown, edit) => ({ ...shown, edits: applied(shown.edits, edit) }), draft)

const applied = (edits: BookDraftDto['edits'], edit: BookEdit): BookDraftDto['edits'] => {
  switch (edit.op) {
    case 'setCaption': {
      const { [edit.photoId]: _own, ...others } = edits.captions
      return {
        ...edits,
        captions: edit.caption === null ? others : { ...others, [edit.photoId]: edit.caption },
      }
    }
    case 'setText': {
      const { [edit.key]: _own, ...others } = edits.texts
      return {
        ...edits,
        texts: edit.text === null ? others : { ...others, [edit.key]: edit.text },
      }
    }
    case 'setChapterText': {
      const { [edit.field]: _own, ...others } = edits.chapters[edit.chapter] ?? {}
      return {
        ...edits,
        chapters: {
          ...edits.chapters,
          [edit.chapter]: edit.text === null ? others : { ...others, [edit.field]: edit.text },
        },
      }
    }
    case 'setDedication':
      return { ...edits, dedication: edit.value }
    case 'setTextPage':
      return {
        ...edits,
        textPages: edits.textPages.map((page) =>
          page.id === edit.id ? { ...page, title: edit.title, text: edit.text } : page,
        ),
      }
    default:
      return edits
  }
}
