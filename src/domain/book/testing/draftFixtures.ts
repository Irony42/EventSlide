import type { GuestbookEntryId, PhotoId } from '../../shared/ids'
import { createDraft, factsOf, type BookDraft, type BookFacts } from '../bookDraft'
import type { BookInput } from '../bookInput'
import type { BookStyle } from '../bookOptionsV2'
import { COUNTS, OPTIONS, generateAlbum } from './bookFixtures'

export interface DraftCase {
  readonly input: BookInput
  readonly draft: BookDraft
  readonly facts: BookFacts
}

/** A random album drawn in `style`, as a fresh draft. */
export const draftCase = (
  seed: number,
  style: BookStyle = 'classique',
  over: Partial<typeof OPTIONS> = {},
): DraftCase => {
  const { photos, messages } = generateAlbum(seed)
  const input: BookInput = { photos, messages, counts: { ...COUNTS, messages: messages.length } }
  const draft = createDraft(
    input,
    { ...OPTIONS, style, includeGuestbook: true, ...over },
    new Date(0),
  )
  return { input, draft, facts: factsOf(input) }
}

/** `facts` without the given photographs, as after a guest took them back. */
export const withoutPhotos = (facts: BookFacts, ids: readonly PhotoId[]): BookFacts => ({
  ...facts,
  photos: new Map([...facts.photos].filter(([id]) => !ids.includes(id))),
})

/** `facts` without the given messages. */
export const withoutMessages = (facts: BookFacts, ids: readonly GuestbookEntryId[]): BookFacts => ({
  ...facts,
  messages: new Map([...facts.messages].filter(([id]) => !ids.includes(id))),
})

/** The first random album (seed 1 up) whose draft satisfies `test`. */
export const findCase = (
  test: (c: DraftCase) => boolean,
  style: BookStyle = 'classique',
  over: Partial<typeof OPTIONS> = {},
): DraftCase => {
  for (let seed = 1; seed < 400; seed += 1) {
    const c = draftCase(seed, style, over)
    if (test(c)) return c
  }
  throw new Error('no album matches')
}
