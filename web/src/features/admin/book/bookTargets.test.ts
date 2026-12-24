import { describe, expect, it } from 'vitest'
import type { BookPreviewDto, BookPreviewPageDto } from '../../../lib/api/dto'
import { aBookPreview, aPreviewPage, aPreviewPhoto } from '../../../testing/renderWithProviders'
import type { Sheet } from './bookSpreads'
import { targetsOf } from './bookTargets'

const slot = (x: number, y: number, w: number, h: number, contain = false) => ({
  x,
  y,
  w,
  h,
  contain,
  hero: false,
  caption: { room: 0, box: null, credit: null },
})
const box = (x: number, y: number, w: number, h: number) => ({ x, y, w, h })
const photo = (id: string, more: Parameters<typeof aPreviewPhoto>[1] = {}) =>
  aPreviewPhoto(id, { width: 1000, height: 1000, author: 'Léa', ...more })

const face = (page: BookPreviewPageDto, half: 'left' | 'right' | null = null): Sheet => ({
  kind: 'page',
  page,
  index: 0,
  half,
  number: 4,
})
const of = (
  page: BookPreviewPageDto,
  more: Partial<BookPreviewDto> = {},
  half: 'left' | 'right' | null = null,
) => targetsOf({ ...aBookPreview(), ...more }, face(page, half), false)

describe('targetsOf, the covers', () => {
  it('leads the front cover to the cover’s settings', () => {
    expect(targetsOf(aBookPreview(), { kind: 'cover' }, true).whole).toEqual({ kind: 'cover' })
  })

  it('leads the back to its own text only when the printer’s version carries one', () => {
    expect(targetsOf(aBookPreview(), { kind: 'back' }, true).whole).toEqual({
      kind: 'text',
      textKey: 'back',
    })
    expect(targetsOf(aBookPreview(), { kind: 'back' }, false).whole).toEqual({ kind: 'cover' })
  })

  it('offers nothing on the blank faces', () => {
    for (const kind of ['inside', 'blank'] as const) {
      expect(targetsOf(aBookPreview(), { kind }, true)).toEqual({
        whole: null,
        photos: [],
        texts: [],
      })
    }
  })
})

describe('targetsOf, the pages', () => {
  it('leads the title page to the book’s title', () => {
    expect(of(aPreviewPage('title')).whole).toEqual({ kind: 'text', textKey: 'title' })
  })

  it('leads the thanks page to its heading', () => {
    expect(of(aPreviewPage('thanks')).whole).toEqual({ kind: 'text', textKey: 'thanksTitle' })
  })

  it.each(['favourites', 'contactSheet', 'timeline', 'endpaper'])(
    'offers nothing on a %s page',
    (template) => {
      const page = aPreviewPage(template, [photo('a')], [], [slot(0, 0, 50, 50)])
      expect(of(page)).toEqual({ whole: null, photos: [], texts: [] })
    },
  )

  it.each(['stats', 'messages', 'quote'])('offers nothing on a %s page of words', (template) => {
    expect(of(aPreviewPage(template))).toEqual({ whole: null, photos: [], texts: [] })
  })

  it('takes in the words under a photograph of several: they are edited where they are drawn', () => {
    const under = {
      photo: box(10, 10, 30, 30),
      caption: { text: 'Le gâteau', box: box(10, 41, 34, 5), size: 9 },
      credit: { text: 'Léa', box: box(10, 46, 20, 3), size: 8 },
    }
    const page = aPreviewPage('twoStack', [photo('a')], [], [{ ...slot(10, 10, 40, 40), under }])
    expect(of(page).photos).toEqual([{ id: 'a', name: 'Léa', slot: 0, box: box(10, 10, 34, 39) }])
  })

  it('takes in the words under a photograph alone on its page', () => {
    const page = aPreviewPage(
      'single',
      [photo('a', { caption: 'Le gâteau' })],
      [],
      [slot(10, 10, 80, 60)],
    )
    expect(of(page).photos[0]!.box).toEqual(box(10, 10, 80, 67))
  })

  it('covers a whole page to the edge', () => {
    const hero = { contain: false, caption: box(5, 90, 90, 4), author: box(5, 95, 90, 3) }
    const page = aPreviewPage('bleedPage', [photo('a')], [], [slot(0, 0, 100, 100)], { hero })
    expect(of(page).photos[0]!.box).toEqual(box(0, 0, 100, 100))
  })

  it('covers both faces of a double page', () => {
    const hero = { contain: false, caption: box(5, 90, 40, 4), author: box(5, 95, 40, 3) }
    const page = aPreviewPage('bleedSpread', [photo('a')], [], [slot(0, 0, 100, 100)], {
      hero,
      span: 2,
    })
    for (const half of ['left', 'right'] as const) {
      expect(of(page, {}, half).photos[0]!.box).toEqual(box(0, 0, 100, 100))
    }
  })

  it('leaves the blank face of a double page shown whole with nothing to choose', () => {
    const hero = { contain: true, caption: box(50, 90, 50, 4), author: box(50, 95, 50, 3) }
    const page = aPreviewPage('bleedSpread', [photo('a')], [], [slot(50, 0, 50, 100, true)], {
      hero,
      span: 2,
    })
    expect(of(page, {}, 'left').photos).toEqual([])
    expect(of(page, {}, 'right').photos).toHaveLength(1)
  })

  it('gives a double page’s title its own place over the photograph', () => {
    const page = aPreviewPage('wide', [photo('a')], [box(6, 60, 60, 25)], [slot(0, 0, 100, 100)], {
      span: 2,
      chapter: 1,
    })
    expect(of(page, {}, 'left').texts).toEqual([
      { textKey: 'chapter:1:title', box: box(6, 60, 60, 25) },
    ])
    expect(of(page, {}, 'right').texts).toEqual([])
  })

  const thumb = (id: string) => ({
    id,
    url: `/thumb/${id}`,
    width: 1000,
    height: 1000,
    focal: null,
    autoFocal: null,
  })
  const name = (text: string, at: ReturnType<typeof box>, chapter?: number) => ({
    text,
    box: at,
    role: 'title' as const,
    size: 18,
    floor: 9,
    align: 'left' as const,
    valign: 'top' as const,
    ink: 'ink' as const,
    ...(chapter === undefined ? {} : { chapter }),
  })

  it('opens each thumbnail and each chapter’s name of the timeline', () => {
    const day = {
      texts: [
        name('Le jour', box(9, 9, 82, 12)),
        name('Cérémonie', box(9, 64, 20, 10), 0),
        name('page 4', box(9, 75, 20, 4), 0),
        name('Soirée', box(40, 64, 20, 10), 1),
      ],
      rules: [],
      tiles: [{ box: box(9, 50, 4, 5), photo: thumb('a') }],
      photo: null,
    }
    const page = aPreviewPage('contents', [], [], [], { day })
    const elsewhere = aPreviewPage('single', [photo('a')], [], [slot(0, 0, 50, 50)])
    const targets = of(page, { pages: [page, elsewhere] })
    expect(targets.photos).toEqual([{ id: 'a', name: 'Léa', slot: null, box: box(9, 50, 4, 5) }])
    expect(targets.texts).toEqual([
      { textKey: 'chapter:0:title', box: box(9, 64, 20, 15) },
      { textKey: 'chapter:1:title', box: box(40, 64, 20, 10) },
    ])
    expect(targets.whole).toBeNull()
  })

  it('opens the photograph over La Magazine’s second page', () => {
    const day = { texts: [], rules: [], tiles: [], photo: thumb('a') }
    const page = aPreviewPage('stats', [], [], [], { day })
    const elsewhere = aPreviewPage('single', [photo('a')], [], [slot(0, 0, 50, 50)])
    expect(of(page, { pages: [page, elsewhere] }).photos[0]!.box).toEqual(box(0, 0, 100, 100))
  })

  it('opens the guest’s photograph of the guest book, with its line', () => {
    const line = { box: box(20, 80, 60, 4), size: 9, lineHeight: 11 }
    const page = aPreviewPage('messages', [], [], [], {
      messagePhoto: photo('g'),
      guestbookPlain: {
        heading: null,
        mark: null,
        items: [],
        align: 'center',
        photo: { image: box(30, 50, 40, 28), print: null, caption: line, captionText: 'Léa' },
      },
    })
    expect(of(page).photos).toEqual([
      { id: 'g', name: 'Léa', slot: null, box: box(20, 50, 60, 34) },
    ])
  })

  const closing = (contain: boolean): NonNullable<BookPreviewDto['closing']> => ({
    photo: photo('z', { width: 2000, height: 1000 }),
    contain,
    focal: null,
    autoFocal: null,
    box: box(0, 0, 100, 100),
    foot: { kind: 'shade', top: 70 },
    rows: [
      {
        text: 'À bientôt',
        box: box(10, 80, 80, 5),
        role: 'body',
        size: 11,
        floor: 8,
        align: 'center',
      },
    ],
  })
  const note = { text: 'À bientôt', box: box(10, 80, 80, 5) }

  it('opens the last photograph, and the host’s line over it', () => {
    const targets = of(aPreviewPage('end'), { closing: closing(false), endNote: note })
    expect(targets.photos).toEqual([{ id: 'z', name: 'Léa', slot: null, box: box(0, 0, 100, 100) }])
    expect(targets.texts).toEqual([{ textKey: 'endNote', box: box(10, 80, 80, 5) }])
    expect(targets.whole).toEqual({ kind: 'text', textKey: 'endNote' })
  })

  it('keeps to the last photograph’s own shape when it is shown whole', () => {
    const targets = of(aPreviewPage('end'), { closing: closing(true), endNote: null })
    expect(targets.photos[0]!.box).toEqual(box(0, 25, 100, 50))
    expect(targets.texts).toEqual([])
  })
})

describe('targetsOf, a mounted print', () => {
  it('takes its whole slot: the mount puts it above the words written there', () => {
    const look = { ...aBookPreview().look, mount: 'corners' as const }
    const page = aPreviewPage('single', [photo('a')], [], [slot(10, 10, 80, 60, true)])
    expect(of(page, { look }).photos[0]!.box).toEqual(box(10, 10, 80, 60))
  })
})
