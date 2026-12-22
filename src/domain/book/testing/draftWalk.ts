import type { PhotoId } from '../../shared/ids'
import { idOf, type BookDraft, type BookFacts } from '../bookDraft'
import type { BookEdit } from '../bookEditPlan'

/** One gesture a host could make on `draft`, drawn at random. It may name nothing the book has: the operation is refused then. */
export const randomEdit = (draft: BookDraft, facts: BookFacts, random: () => number): BookEdit => {
  const pick = <T>(list: readonly T[]): T | undefined => list[Math.floor(random() * list.length)]
  const pages = draft.plan.pages
  const page = idOf(pick(pages)!)
  const used = [...new Set(pages.flatMap((p) => p.slots.map((slot) => slot.photoId)))]
  const free = [...facts.photos.keys()].filter((id) => !used.includes(id))
  const none = 'none' as PhotoId
  const photoId = pick([...facts.photos.keys()])!
  const lead = pick(pages.filter((p) => p.chapter !== undefined && p.slots.length > 0))
  const chapter = pick(draft.plan.chapters)?.index ?? 0
  const step = String(Math.floor(random() * 1000))
  const messageId = pick([...facts.messages.keys()])
  const template = pick(['full', 'single', 'twoStack', 'twoSide', 'grid4', 'heroTwo'] as const)!
  return pick<BookEdit>([
    { op: 'removePhoto', photoId: pick(used) ?? none },
    { op: 'removePhoto', photoId: lead?.slots[0]!.photoId ?? none },
    { op: 'restorePhoto', photoId: pick(draft.edits.removedPhotos) ?? none },
    { op: 'deletePage', page },
    { op: 'resetPage', page },
    { op: 'addPhotoPage', after: page, photoIds: free.slice(0, 1 + Math.floor(random() * 6)) },
    { op: 'replacePhoto', page, slot: 0, photoId: pick(free) ?? none },
    { op: 'swapSlots', a: { page, slot: 0 }, b: { page: idOf(pick(pages)!), slot: 0 } },
    { op: 'setTemplate', page, template },
    { op: 'setCover', photoId },
    { op: 'setFocal', photoId, focal: { x: 0.1, y: 0.1 } },
    { op: 'setCaption', photoId, caption: { mode: 'hidden' } },
    { op: 'setText', key: 'title', text: step },
    { op: 'setChapterText', chapter, field: 'title', text: step },
    { op: 'addTextPage', chapter: random() < 0.5 ? null : chapter },
    { op: 'setTextPage', id: pick(draft.edits.textPages)?.id ?? 'none', title: step, text: '' },
    { op: 'setDedication', value: { text: step, signature: '' } },
    { op: 'setDedication', value: null },
    { op: 'ackProof', key: pick(['a', 'b'])!, acked: random() < 0.6 },
    ...(messageId === undefined
      ? []
      : [
          { op: 'setGuestbook', messageId, included: random() < 0.5 } as const,
          { op: 'setQuote', messageId } as const,
        ]),
  ])!
}
