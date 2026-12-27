import { describe, expect, it } from 'vitest'
import type { BookProofItemDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import { aBookPreview } from '../../../testing/renderWithProviders'
import { pointText } from './bookProofText'

const e = fr.bookEditor
const item = (
  kind: BookProofItemDto['kind'],
  over: Partial<BookProofItemDto> = {},
): BookProofItemDto => ({ key: kind, kind, ...over })
const read = (it: BookProofItemDto, own = false) =>
  pointText(
    fr,
    it,
    aBookPreview({ pages: [] }),
    own ? { p1: { mode: 'own', text: 'x' } } : undefined,
  )

describe('the sentence of a point of the proof', () => {
  it.each([
    ['chapter:0:title', e.texts.chapterTitle(1)],
    ['chapter:2:subtitle', e.texts.chapterSubtitle(3)],
    ['dedication', e.texts.dedication],
    ['back', e.texts.back],
    ['textPage:t1', e.texts.textPage],
    ['unknown', e.texts.other],
    [undefined, e.texts.other],
  ])('names the text that does not fit: %s', (textKey, label) => {
    const over = textKey === undefined ? {} : { textKey }
    expect(read(item('textOverflow', over)).body).toBe(e.overflowBody(label))
  })

  it.each(['captionNoBox', 'captionTooLong'] as const)(
    'speaks of the host’s own caption as theirs, of a guest’s as the guest’s: %s',
    (kind) => {
      const theirs = read(item(kind, { photoIds: ['p1'] }), true).body
      const guests = read(item(kind, { photoIds: ['p1'] })).body

      expect(theirs).toBe(kind === 'captionNoBox' ? e.captionNoBoxBodyOwn : e.captionLongBodyOwn)
      expect(guests).not.toBe(theirs)
    },
  )

  it('says how many names or texts lose characters in print', () => {
    expect(read(item('lettersDropped', { count: 2 }))).toEqual({
      title: e.lettersDroppedTitle,
      body: e.lettersDroppedBody(2),
    })
  })

  it('says nothing it does not know: a figure it was not given is a zero, a kind it does not know has no body', () => {
    for (const kind of ['emojiDropped', 'guestbookOut', 'printTooLong'] as const) {
      expect(read(item(kind)).body).toBe(read(item(kind, { count: 0 })).body)
    }
    expect(read(item('dpiWarn')).body).toBe(e.dpiWarnBody('', 0))
    expect(read(item('dpiBlock')).body).toBe(e.dpiBlockBody('', 0, 0, 0))
    expect(pointText(fr, item('dpiWarn', { photoIds: ['p1'] }), null).body).toBe(
      e.dpiWarnBody('', 0),
    )
    expect(read(item('unheardOf' as BookProofItemDto['kind']))).toEqual({
      title: e.otherTitle,
      body: '',
    })
  })
})
