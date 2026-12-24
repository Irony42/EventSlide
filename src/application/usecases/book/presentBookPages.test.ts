import { describe, expect, it } from 'vitest'
import { asGuestbookEntryId } from '../../../domain/shared/ids'
import { placeHostPages } from '../../../domain/book/bookEditPlan'
import { draftCase } from '../../../domain/book/testing/draftFixtures'
import {
  createDraft,
  emptyEdits,
  type BookDraft,
  type BookEdits,
} from '../../../domain/book/bookDraft'
import { COUNTS, makePhoto, OPTIONS } from '../../../domain/book/testing/bookFixtures'
import type { BookStyle } from '../../../domain/book/bookOptionsV2'
import type { BookPhoto } from '../../../domain/book/bookInput'
import { Caption } from '../../../domain/photos/caption'
import {
  asMissionId,
  type GuestbookEntryId,
  type GuestId,
  type MissionId,
  type PhotoId,
} from '../../../domain/shared/ids'
import { FakeBookTextMeasurer } from '../../testing/fakeBookTextMeasurer'
import { pickCoverPhoto } from '../../../domain/book/bookCover'
import { presentBookPages, type BookPresentFacts } from './presentBookPages'

const present = (
  draft: BookDraft,
  rows: readonly BookPhoto[],
  edits: BookEdits | null,
  names: ReadonlyMap<GuestId, string> = new Map(),
) => {
  const measurer = new FakeBookTextMeasurer()
  const facts: BookPresentFacts = {
    options: draft.options,
    rows,
    captions: new Map(rows.map((row) => [row.id, null])),
    messages: new Map<GuestbookEntryId, { text: string; guestId: null }>(),
    videos: 0,
    voices: 0,
    startsAt: new Date(0),
    accentHue: 30,
    bookSeed: 'event-1',
    autoFocals: new Map(),
    programme: new Map(),
  }
  const preview = presentBookPages(
    draft.plan,
    facts,
    { names, prompts: new Map(), edits },
    measurer,
  )
  return { preview, measurer, facts }
}

const album = () => {
  const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false })
  return { draft, rows: input.photos }
}

describe('presentBookPages', () => {
  it("carries the page ids of a draft and says every text is the book's own", () => {
    const { draft, rows } = album()
    const { preview } = present(draft, rows, emptyEdits())
    expect(preview.pages.map((page) => page.id)).toEqual(draft.plan.pages.map((page) => page.id))
    expect(preview.pages.every((page) => page.id !== null)).toBe(true)
    expect(preview.textOrigins).toEqual({})
  })

  it("shows the programme label, marks it, and lets the host's title and subtitle win over it", () => {
    const { draft, rows } = album()
    const first = draft.plan.chapters[0]!
    const plan = {
      ...draft.plan,
      chapters: draft.plan.chapters.map((c) =>
        c.index === 0 ? { ...c, programmeMomentId: 'aaaaaaaa' } : c,
      ),
    }
    const programme = new Map([['aaaaaaaa', { label: 'Le dîner', place: 'La grange' }]])
    const shown = (edits: BookEdits) =>
      presentBookPages(
        plan,
        { ...present(draft, rows, null).facts, programme },
        { names: new Map(), prompts: new Map(), edits },
        new FakeBookTextMeasurer(),
      )
    const withProgramme = shown(emptyEdits())
    expect(withProgramme.chapters[0]!.title).toBe('Le dîner')
    expect(withProgramme.chapters[0]!.subtitle).toContain('La grange')
    expect(withProgramme.textOrigins).toEqual({ 'chapter:0:title': 'programme' })
    expect(withProgramme.contents[0]!.label).toContain('Le dîner')

    const subtitleOnly = shown({ ...emptyEdits(), chapters: { 0: { subtitle: 'Vers 20 h' } } })
    expect(subtitleOnly.chapters[0]).toMatchObject({ title: 'Le dîner', subtitle: 'Vers 20 h' })
    expect(subtitleOnly.textOrigins).toEqual({
      'chapter:0:title': 'programme',
      'chapter:0:subtitle': 'host',
    })

    const titleToo = shown({ ...emptyEdits(), chapters: { 0: { title: 'Le début' } } })
    expect(titleToo.chapters[0]!.title).toBe('Le début')
    expect(titleToo.chapters[0]!.subtitle).toContain('La grange')
    expect(titleToo.textOrigins).toEqual({ 'chapter:0:title': 'host' })
    expect(first.programmeMomentId).toBeUndefined()
  })

  it('has no page id for a plan that was only composed', () => {
    const { draft, rows } = album()
    const plan = { ...draft.plan, pages: draft.plan.pages.map(({ id: _id, ...page }) => page) }
    const { preview } = present({ ...draft, plan }, rows, null)
    expect(preview.pages.every((page) => page.id === null)).toBe(true)
  })

  it('marks what the host wrote, shows his chapter titles, and measures them', () => {
    const { draft, rows } = album()
    const edits: BookEdits = {
      ...emptyEdits(),
      texts: { thanksTitle: 'Merci à tous', title: 'x'.repeat(80) },
      dedication: { text: 'Pour nous', signature: 'P.' },
      chapters: { 0: { title: 'Le début', subtitle: 'Vers 20 h' } },
      textPages: [{ id: 'tp1', chapter: 0, title: 'Mot', text: 'Bonsoir' }],
    }
    const { preview } = present(draft, rows, edits)
    expect(preview.textOrigins).toEqual({
      thanksTitle: 'host',
      title: 'host',
      dedication: 'host',
      'chapter:0:title': 'host',
      'chapter:0:subtitle': 'host',
      'textPage:tp1': 'host',
    })
    expect(preview.chapters[0]).toMatchObject({ title: 'Le début', subtitle: 'Vers 20 h' })
    expect(preview.chapters[1]?.title).not.toBe('Le début')
    expect(preview.fits.texts['thanksTitle']).toBe('ok')
    expect(preview.fits.texts['title']).not.toBe('ok')
  })

  it('applies the host captions (own text, hidden) and measures the ones it shows', () => {
    const { draft, rows } = album()
    const [shown, hidden, guest] = draft.plan.pages
      .flatMap((page) => page.slots.map((slot) => slot.photoId))
      .slice(0, 3) as [PhotoId, PhotoId, PhotoId]
    const edits: BookEdits = {
      ...emptyEdits(),
      captions: {
        [shown]: { mode: 'own', text: 'Notre légende' },
        [hidden]: { mode: 'hidden' },
      },
    }
    const { preview, facts } = present(draft, rows, edits)
    const captions = new Map(preview.pages.flatMap((p) => p.photos.map((q) => [q.id, q.caption])))
    expect(captions.get(shown)).toBe('Notre légende')
    expect(captions.get(hidden)).toBeNull()
    expect(captions.get(guest)).toBeNull()
    expect(preview.fits.captions[hidden]).toBeUndefined()
    expect(preview.fits.captions[shown]).toBe('ok')
    // a guest's caption is shown as written when captions are on, and not at all when they are off
    const written = { ...facts, captions: new Map([[guest, 'Santé !']]) }
    const on = presentBookPages(
      draft.plan,
      { ...written, options: { ...draft.options, showCaptions: true } },
      { names: new Map(), prompts: new Map(), edits: null },
      new FakeBookTextMeasurer(),
    )
    const off = presentBookPages(
      draft.plan,
      { ...written, options: { ...draft.options, showCaptions: false } },
      { names: new Map(), prompts: new Map(), edits: null },
      new FakeBookTextMeasurer(),
    )
    const captionOf = (p: typeof on) =>
      p.pages.flatMap((page) => page.photos).find((photo) => photo.id === guest)?.caption
    expect(captionOf(on)).toBe('Santé !')
    expect(captionOf(off)).toBeNull()
  })

  it('measures nothing for a host caption that is empty once made safe', () => {
    const { draft, rows } = album()
    const id = draft.plan.pages.flatMap((page) => page.slots)[0]!.photoId
    const edits = { ...emptyEdits(), captions: { [id]: { mode: 'own' as const, text: '   ' } } }
    const { preview } = present(draft, rows, edits)
    expect(preview.fits.captions[id]).toBeUndefined()
  })

  it('flags a guest caption that does not fit, and never rewrites it', () => {
    const { draft, rows } = album()
    const id = draft.plan.pages.flatMap((page) => page.slots)[0]!.photoId
    const long = 'très long '.repeat(Caption.maxLength).slice(0, Caption.maxLength).trim()
    const m = {
      bodyWidth: () => 0,
      authorAdvances: () => [],
      measure: () => ({ fit: 'overflow' as const, size: 7, height: 0, lineHeight: 0 }),
    }
    const preview = presentBookPages(
      draft.plan,
      {
        ...present(draft, rows, null).facts,
        options: { ...draft.options, showCaptions: true },
        captions: new Map([[id, long]]),
      },
      { names: new Map(), prompts: new Map(), edits: emptyEdits() },
      m,
    )
    const shown = preview.pages.flatMap((page) => page.photos).find((photo) => photo.id === id)
    expect(shown?.caption).toBe(long)
    expect(preview.fits.captions[id]).toBe('overflow')
  })

  describe('what the host wrote (spec 47, 2c fields)', () => {
    const withHostPages = (edits: BookEdits) => {
      const { draft, rows } = album()
      const plan = { ...draft.plan, pages: placeHostPages(draft.plan.pages, edits) }
      return { draft: { ...draft, plan }, rows }
    }

    it('carries the end note with its box, and the thanks heading, for a draft only', () => {
      const edits: BookEdits = {
        ...emptyEdits(),
        texts: { endNote: 'À l’année prochaine', thanksTitle: 'Merci à vous' },
      }
      const { draft, rows } = album()
      const { preview } = present(draft, rows, edits)
      expect(preview.endNote).toMatchObject({ text: 'À l’année prochaine' })
      expect(preview.endNote!.box.w).toBeGreaterThan(0)
      expect(preview.thanks.heading).toBe('Merci à vous')
      expect(present(draft, rows, emptyEdits()).preview.endNote).toBeNull()
      expect(present(draft, rows, null).preview.endNote).toBeNull()
    })

    it('shows the dedication and the text page on their own pages and nowhere else', () => {
      const edits: BookEdits = {
        ...emptyEdits(),
        dedication: { text: 'Pour nous', signature: 'P.' },
        textPages: [{ id: 'tp1', chapter: 0, title: 'Mot', text: 'Bonsoir' }],
      }
      const { draft, rows } = withHostPages(edits)
      const { preview } = present(draft, rows, edits)
      const dedications = preview.pages.filter((page) => page.dedication !== null)
      expect(dedications.map((page) => page.template)).toEqual(['dedication'])
      expect(dedications[0]!.dedication).toEqual({ text: 'Pour nous', signature: 'P.' })
      const texts = preview.pages.filter((page) => page.textPage !== null)
      expect(texts.map((page) => [page.template, page.id])).toEqual([['textPage', 'tp1']])
      expect(texts[0]!.textPage).toEqual({ title: 'Mot', text: 'Bonsoir' })
      expect(
        preview.pages
          .filter((page) => page.template === 'title')
          .every((p) => p.textPage === null && p.dedication === null),
      ).toBe(true)
    })

    it('has neither on an automatic book', () => {
      const { draft, rows } = album()
      const { preview } = present(draft, rows, null)
      expect(
        preview.pages.every((page) => page.dedication === null && page.textPage === null),
      ).toBe(true)
    })

    it('aims the photographs the host aimed', () => {
      const { draft, rows } = album()
      const first = rows[0]!.id
      const edits: BookEdits = { ...emptyEdits(), focal: { [first]: { x: 0.2, y: 0.8 } } }
      const { preview } = present(draft, rows, edits)
      const aimed = preview.pages.flatMap((p) => p.slots.map((s, i) => [p.photos[i]!.id, s.focal]))
      expect(aimed.find(([id]) => id === first)![1]).toEqual({ x: 0.2, y: 0.8 })
      expect(aimed.filter(([id]) => id !== first).every(([, focal]) => focal === null)).toBe(true)
    })

    it('prints the host title and subtitle on the cover and the host chapter titles in the contents', () => {
      const edits: BookEdits = {
        ...emptyEdits(),
        texts: { title: 'Notre soirée', subtitle: 'Juin' },
        chapters: { 0: { title: 'Le début' } },
      }
      const { draft, rows } = album()
      const { preview } = present(draft, rows, edits)
      expect(preview.cover).toMatchObject({ title: 'Notre soirée', subtitle: 'Juin' })
      expect(preview.contents[0]!.label).toContain('Le début')
    })
  })
})

describe('presentBookPages, the curve and the hour in the foot (spec 49, PR 5)', () => {
  const asked = (
    over: { timeline?: boolean; hourFooter?: boolean },
    style: 'classique' | 'gazette' = 'classique',
  ) => {
    const { draft, input } = draftCase(3, style, { includeGuestbook: false, ...over })
    const { preview } = present(draft, input.photos, emptyEdits())
    return { preview, draft, input }
  }

  it('shows none of the two when the host asked for none', () => {
    const { preview } = asked({})
    expect(preview.curve).toBeNull()
    expect(preview.hourFooter).toBe(false)
    expect(preview.pages.every((page) => page.hourFoot === null)).toBe(true)
  })

  it('carries the curve of the plan with the layout of the style and the colours it is drawn in', () => {
    const { preview, draft, input } = asked({ timeline: true })
    const histogram = draft.plan.histogram!
    expect(histogram.reduce((a, b) => a + b, 0)).toBe(input.photos.length)
    expect(preview.curve).not.toBeNull()
    expect(preview.curve!.bars.reduce((a, b) => a + b, 0)).toBe(input.photos.length)
    expect(preview.curve!.shapes.length).toBeGreaterThan(
      histogram.filter((count) => count > 0).length,
    )
    expect(preview.curve!.palette.ink).toBe(preview.colours.ink)
    expect(preview.pages.some((page) => page.template === 'timeline')).toBe(true)
  })

  it('draws the curve of each style its own way', () => {
    const classique = asked({ timeline: true }).preview.curve!
    const gazette = asked({ timeline: true }, 'gazette').preview.curve!
    expect(classique.shapes.some((s) => s.k === 'poly')).toBe(false)
    expect(gazette.shapes.some((s) => s.k === 'poly')).toBe(true)
  })

  it('gives the hour of the first photograph to arrive on a page of photographs, and only there', () => {
    const { preview } = asked({ hourFooter: true })
    expect(preview.hourFooter).toBe(true)
    const withFoot = preview.pages.filter((page) => page.hourFoot !== null)
    expect(withFoot.length).toBeGreaterThan(0)
    for (const page of withFoot) {
      const earliest = [...page.photos].sort((a, b) => a.photoNumber - b.photoNumber)[0]!
      expect(page.hourFoot!.text).toBe(earliest.time)
    }
    for (const page of preview.pages) {
      if (
        ['chapter', 'favourites', 'timeline', 'messages', 'title', 'blank', 'thanks'].includes(
          page.template,
        )
      ) {
        expect(page.hourFoot, page.template).toBeNull()
      }
    }
  })
})

describe('presentBookPages, the cover and the opener the host chose (spec 49, PR 2)', () => {
  const withOptions = (over: Record<string, unknown>) => {
    const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false, ...over })
    return present(draft, input.photos, emptyEdits()).preview
  }

  it('describes the style as it always was when nothing is chosen', () => {
    const preview = withOptions({})
    expect(preview.look.cover).toBe('plain')
    expect(preview.look.chapterOpener).toBe('centered')
    expect(preview.gazette).toBeNull()
    expect(preview.riso).toBeNull()
  })

  it('describes the cover and the opener that were chosen, on a style that does not draw them', () => {
    const preview = withOptions({ cover: 'cahier', opener: 'hour' })
    expect(preview.look.cover).toBe('cahier')
    expect(preview.look.chapterOpener).toBe('hour')
    expect(preview.style).toBe('classique')
    expect(preview.texts.cahier.yearValue).toMatch(/^\d{4}$/)
    expect(preview.chapters.every((c) => /^\d\d$/.test(c.hour))).toBe(true)
  })

  it('brings the words of La Gazette and the inks of Riso when their cover or opener is chosen elsewhere', () => {
    const masthead = withOptions({ cover: 'masthead', opener: 'bandeau' })
    expect(masthead.gazette).not.toBeNull()
    expect(masthead.chapters.some((c) => c.brief.length > 0)).toBe(true)
    expect(withOptions({ opener: 'flat' }).riso).not.toBeNull()
    expect(withOptions({ opener: 'hour' }).gazette).toBeNull()
  })
})

describe('presentBookPages, the year of the notebook cover (spec 49, PR 2)', () => {
  it('falls back to the date of the party, then to the first photograph, when the book has no chapter', () => {
    const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false })
    const plan = { ...draft.plan, chapters: [] }
    const base = present(draft, input.photos, emptyEdits()).facts
    const yearWith = (startsAt: Date | null) =>
      presentBookPages(
        plan,
        { ...base, startsAt },
        { names: new Map(), prompts: new Map(), edits: null },
        new FakeBookTextMeasurer(),
      ).texts.cahier.yearValue

    expect(yearWith(new Date(Date.UTC(2031, 5, 1, 12)))).toBe('2031')
    expect(yearWith(null)).toBe(String(input.photos[0]!.createdAt.getUTCFullYear()))
  })
})

describe('the mission pages (spec 49)', () => {
  const missionAlbum = () => {
    const A = asMissionId('a')
    const photos = [
      ...Array.from({ length: 8 }, (_, i) => makePhoto({ minute: i })),
      ...Array.from({ length: 14 }, (_, i) => makePhoto({ minute: 30 + i, missionId: A })),
    ]
    const input = {
      photos,
      messages: [],
      counts: COUNTS,
      missions: [{ id: A, createdAt: new Date(1) }],
    }
    const draft = createDraft(input, { ...OPTIONS, missions: true }, new Date(0))
    return { draft, rows: photos, A }
  }
  const show = (prompts: Map<MissionId, string>, hidden: MissionId[] = []) => {
    const { draft, rows, A } = missionAlbum()
    const edits = { ...emptyEdits(), hiddenMissions: hidden }
    const { facts } = present(draft, rows, null)
    const preview = presentBookPages(
      draft.plan,
      facts,
      { names: new Map(), prompts, edits },
      new FakeBookTextMeasurer(),
    )
    return { preview, A }
  }

  it('gives the opening’s box the shape of its photograph, portrait or landscape (spec 53, P13)', () => {
    for (const [width, height] of [
      [1200, 1600],
      [1600, 1200],
    ] as const) {
      const { draft, rows } = missionAlbum()
      const shaped = rows.map((row) => ({ ...row, width, height }))
      const { facts } = present(draft, shaped, null)
      const preview = presentBookPages(
        draft.plan,
        facts,
        { names: new Map(), prompts: new Map(), edits: emptyEdits() },
        new FakeBookTextMeasurer(),
      )
      const box = preview.pages.find((p) => p.template === 'missionOpen')!.slots[0]!
      expect(box.w / box.h).toBeCloseTo(width / height, 6)
    }
  })

  it('gives the opening one photograph, the sheet one cell per answer, and no caption line on either', () => {
    const { preview, A } = show(new Map([[asMissionId('a'), 'Un selfie']]))
    const open = preview.pages.find((p) => p.template === 'missionOpen')!
    const sheet = preview.pages.find((p) => p.template === 'missionSheet')!
    expect(open.photos).toHaveLength(1)
    expect(sheet.photos).toHaveLength(12)
    expect(sheet.photos.every((p) => p.caption === null && p.mission === null)).toBe(true)
    expect(open.mission).toMatchObject({ prompt: 'Un selfie', others: null })
    expect(sheet.mission!.others).not.toBeNull()
    expect(sheet.mission!.answers).toBe(open.mission!.answers)
    expect(A).toBe('a')
  })

  it('says the mission has no prompt when it can no longer be read, and prints no mission note on other pages', () => {
    const { preview } = show(new Map())
    expect(preview.pages.find((p) => p.template === 'missionOpen')!.mission!.prompt).toBeNull()
    expect(preview.pages.find((p) => p.template === 'title')!.mission).toBeNull()
  })

  it('lists the missions the host took out with their prompts, and skips one it cannot read', () => {
    const a = asMissionId('a')
    const gone = asMissionId('gone')
    const { preview } = show(new Map([[a, 'Un selfie']]), [a, gone])
    expect(preview.hiddenMissions).toEqual([{ id: 'a', prompt: 'Un selfie' }])
  })
})

describe('presentBookPages: the endpapers (spec 49)', () => {
  const withKind = (kind: 'colour' | 'pattern' | 'mosaic') => {
    const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false, endpapers: kind })
    return { draft, rows: input.photos }
  }

  it('says none when the book asked for none, and gives no page an endpaper', () => {
    const { draft, rows } = album()
    const { preview } = present(draft, rows, emptyEdits())
    expect(preview.endpapers).toBeNull()
    expect(preview.pages.every((page) => page.endpaper === null)).toBe(true)
  })

  it('numbers the four faces 0 to 3 and gives a mosaic cells that point at its tiles', () => {
    const { draft, rows } = withKind('mosaic')
    const { preview } = present(draft, rows, emptyEdits())
    const faces = preview.pages.flatMap((page) => (page.endpaper === null ? [] : [page.endpaper]))
    expect(faces.map((face) => face.leaf)).toEqual([0, 1, 2, 3])
    const tiles = preview.endpapers!.tiles
    expect(tiles).toHaveLength(rows.length)
    for (const face of faces) {
      expect(face.cells).toHaveLength(441)
      expect(face.cells.every((cell) => cell >= 0 && cell < tiles.length)).toBe(true)
    }
  })

  it('has no cells for a colour or a pattern', () => {
    for (const kind of ['colour', 'pattern'] as const) {
      const { draft, rows } = withKind(kind)
      const { preview } = present(draft, rows, emptyEdits())
      expect(preview.endpapers!.tiles).toEqual([])
      expect(preview.pages.find((page) => page.endpaper !== null)!.endpaper!.cells).toEqual([])
    }
  })

  it('leaves out of the mosaic a photograph the host took out of the book', () => {
    const { draft, rows } = withKind('mosaic')
    const taken = rows[0]!.id
    const { preview } = present(draft, rows, { ...emptyEdits(), removedPhotos: [taken] })
    expect(preview.endpapers!.tiles).not.toContain(taken)
    expect(preview.endpapers!.tiles).toHaveLength(rows.length - 1)
  })
})

describe("presentBookPages, La Gazette's opening page (spec 53, P14)", () => {
  const openingOf = (edits: BookEdits, names: boolean, measurer = new FakeBookTextMeasurer()) => {
    const { draft, input } = draftCase(30, 'gazette', {
      includeGuestbook: false,
      showCaptions: true,
    })
    const first = draft.plan.pages.find((page) => page.template === 'chapter')
    const { facts } = present(draft, input.photos, null)
    const preview = presentBookPages(
      draft.plan,
      { ...facts, captions: new Map(input.photos.map((row) => [row.id, `Légende ${row.id}`])) },
      {
        names: names ? new Map(input.photos.map((row) => [row.guestId!, 'Léa'])) : new Map(),
        prompts: new Map(),
        edits,
      },
      measurer,
    )
    return { first, page: preview.pages.find((page) => page.lead !== null)!, preview }
  }

  it('lays the page out from the photograph and frames the print in its slot', () => {
    const { page } = openingOf(emptyEdits(), true)
    const photo = page.lead!.photo!

    expect(page.slots[0]).toMatchObject({ contain: false })
    expect(page.slots[0]!.w).toBeCloseTo((photo.w / 210) * 100)
    expect(page.lead!.words.length).toBeGreaterThan(0)
    expect(page.lead!.words.every((w) => w.author === 'Léa')).toBe(true)
  })

  it('does not print under the photograph opposite a caption its columns quote', () => {
    const { page, preview } = openingOf(emptyEdits(), true)
    const facing = preview.pages[preview.pages.indexOf(page) + 1]!
    const column = new Set(
      page.lead!.words.map((word) => word.text.split(String.fromCharCode(0xa0)).join(' ')),
    )
    const quoted = facing.photos.filter((photo) => column.has('Légende ' + photo.id))

    expect(quoted.length).toBeGreaterThan(0)
    expect(quoted.map((photo) => photo.caption)).toEqual(quoted.map(() => null))
    expect(quoted.every((photo) => photo.author === 'Léa')).toBe(true)
    // A photograph the columns do not quote keeps its caption.
    const others = facing.photos.filter((photo) => !quoted.includes(photo))
    expect(others.map((photo) => photo.caption)).toEqual(
      others.map((photo) => 'Légende ' + photo.id),
    )
  })

  it('leaves out a word the measurer finds taller than its column', () => {
    const measurer = new FakeBookTextMeasurer()
    measurer.measure = () => ({ fit: 'ok', size: 10, height: 10_000, lineHeight: 12 })

    expect(openingOf(emptyEdits(), true, measurer).page.lead!.words).toEqual([])
  })

  it('carries no name when names are off, and no caption the host hid', () => {
    const shown = openingOf(emptyEdits(), false).page.lead!.words
    expect(shown.length).toBeGreaterThan(0)
    expect(shown.every((w) => w.author === null)).toBe(true)

    const { draft, input } = draftCase(30, 'gazette', {
      includeGuestbook: false,
      showCaptions: true,
    })
    void draft
    const hidden = Object.fromEntries(
      input.photos.map((row) => [row.id, { mode: 'hidden' as const }]),
    )
    const { page } = openingOf({ ...emptyEdits(), captions: hidden }, true)
    expect(page.lead!.words).toEqual([])
    expect(page.lead!.columns).toBeNull()
  })

  it('carries the messages of the guest book, and opens without a photograph on a page that holds none', () => {
    const { draft, input } = draftCase(30, 'gazette', { includeGuestbook: false })
    const { facts } = present(draft, input.photos, null)
    const letters = {
      template: 'messages' as const,
      slots: [],
      messageIds: draft.plan.chapters.map((c) => asGuestbookEntryId(`known-${c.index}`)),
    }
    const plan = {
      ...draft.plan,
      pages: [
        ...draft.plan.pages.map((page) =>
          page.template === 'chapter' ? { ...page, slots: [] } : page,
        ),
        letters,
      ],
    }
    const messages = new Map(
      draft.plan.chapters.map((c) => [
        asGuestbookEntryId(`known-${c.index}`),
        { text: `Mot ${c.index}`, guestId: null },
      ]),
    )
    const measurer = new FakeBookTextMeasurer()
    const preview = presentBookPages(
      {
        ...plan,
        pages: plan.pages.filter((page) => page.template !== 'messages' || page === letters),
      },
      { ...facts, messages },
      { names: new Map(), prompts: new Map(), edits: emptyEdits() },
      measurer,
    )
    const opening = preview.pages.find((page) => page.lead !== null)!

    expect(opening.lead!.photo).toBeNull()
    expect(opening.lead!.words.map((w) => w.text)).toContain('Mot 0')
  })
})

describe('presentBookPages, the plain guest book (spec 53, P7)', () => {
  const guestbook = (style: 'classique' | 'gazette', choice?: 'cards') => {
    const { draft, input } = draftCase(3, style, { includeGuestbook: false })
    const ids = ['m1', 'm2'] as GuestbookEntryId[]
    const plan = {
      ...draft.plan,
      pages: [
        ...draft.plan.pages.filter((p) => p.messageIds === undefined),
        { id: 'q', template: 'quote' as const, slots: [], messageIds: [ids[0]!] },
        { id: 'm', template: 'messages' as const, slots: [], messageIds: ids },
      ],
    }
    const options = choice === undefined ? draft.options : { ...draft.options, guestbook: choice }
    const { facts } = present(draft, input.photos, null)
    const messages = new Map(ids.map((id) => [id, { text: 'Santé !', guestId: null }]))
    return presentBookPages(
      plan,
      { ...facts, options, messages },
      { names: new Map(), prompts: new Map(), edits: null },
      new FakeBookTextMeasurer(),
    ).pages.slice(-2)
  }

  it('lays out the messages and the quote of a plain book', () => {
    const [quote, messages] = guestbook('classique')

    expect(quote!.guestbookPlain?.items).toHaveLength(1)
    expect(messages!.guestbookPlain?.items).toHaveLength(2)
    expect(messages!.guestbookPlain?.heading).not.toBeNull()
  })

  it('starts two facing pages of messages at the same height (spec 53)', () => {
    const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false })
    const ids = Array.from({ length: 8 }, (_, i) => 'f' + i) as GuestbookEntryId[]
    const letters = (id: string, messageIds: GuestbookEntryId[]) => ({
      id,
      template: 'messages' as const,
      slots: [],
      messageIds,
    })
    const plan = {
      ...draft.plan,
      pages: [
        ...draft.plan.pages.filter((p) => p.messageIds === undefined),
        letters('a', ids.slice(0, 2)),
        letters('b', ids.slice(2, 6)),
        letters('c', ids.slice(6)),
      ],
    }
    const { facts } = present(draft, input.photos, null)
    const messages = new Map(
      ids.map((id, i) => [
        id,
        { text: 'Une phrase pour les mariés. '.repeat(i < 6 && i > 1 ? 8 : 1), guestId: null },
      ]),
    )
    const preview = presentBookPages(
      plan,
      { ...facts, messages },
      { names: new Map(), prompts: new Map(), edits: null },
      new FakeBookTextMeasurer(),
    )
    const pages = preview.pages.slice(-3)
    const tops = pages.map((page) => page.guestbookPlain!.items[0]!.text.box.y)
    const left = pages[0]!.folio !== null && Number(pages[0]!.folio.number) % 2 === 0 ? 0 : 1

    expect(tops[left + 1]).toBeCloseTo(tops[left]!, 6)
  })

  it('leaves a quote page where it is, whatever page of messages it faces (spec 53)', () => {
    const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false })
    const ids = ['q0', 'q1', 'q2'] as GuestbookEntryId[]
    const page = (id: string, template: 'messages' | 'quote', messageIds: GuestbookEntryId[]) => ({
      id,
      template,
      slots: [],
      messageIds,
    })
    const { facts } = present(draft, input.photos, null)
    const messages = new Map(ids.map((id) => [id, { text: 'Vive les mariés.', guestId: null }]))
    // Whichever side the first of the two falls on, the quote page faces a page of messages in one of the two books.
    const quotes = [0, 1].map((blank) => {
      const plan = {
        ...draft.plan,
        pages: [
          ...draft.plan.pages.filter((p) => p.messageIds === undefined),
          ...Array.from({ length: blank }, () => ({ template: 'blank' as const, slots: [] })),
          page('a', 'messages', [ids[0]!]),
          page('b', 'quote', [ids[1]!]),
          page('c', 'messages', [ids[2]!]),
        ],
      }
      const preview = presentBookPages(
        plan,
        { ...facts, messages },
        { names: new Map(), prompts: new Map(), edits: null },
        new FakeBookTextMeasurer(),
      )
      return preview.pages.at(-2)!.guestbookPlain!
    })
    expect(quotes[1]).toEqual(quotes[0])
  })

  it('leaves La Gazette and the chosen objects as they were', () => {
    for (const pages of [guestbook('gazette'), guestbook('classique', 'cards')]) {
      expect(pages.map((page) => page.guestbookPlain)).toEqual([undefined, undefined])
    }
  })
})

describe('presentBookPages, the photograph of a message alone on its page (spec 53, P7)', () => {
  const alone = (options: { showAuthors?: boolean; named?: boolean } = {}) => {
    const { draft, input } = draftCase(3, 'classique', { includeGuestbook: false })
    const rows = input.photos
    const owner = rows.find((row) => row.guestId !== null)!.guestId!
    const id = 'm1' as GuestbookEntryId
    const plan = {
      ...draft.plan,
      pages: [
        ...draft.plan.pages,
        { id: 'm', template: 'messages' as const, slots: [], messageIds: [id] },
      ],
    }
    const { facts } = present(draft, rows, null)
    const page = presentBookPages(
      plan,
      {
        ...facts,
        options: { ...draft.options, showAuthors: options.showAuthors ?? true },
        messages: new Map([[id, { text: 'Santé !', guestId: owner }]]),
      },
      {
        names: new Map(options.named === false ? [] : [[owner, 'Mamie Jo']]),
        prompts: new Map(),
        edits: null,
      },
      new FakeBookTextMeasurer(),
    ).pages.at(-1)!
    return { page, rows, owner }
  }

  it('shows a photograph of the same guest and names it', () => {
    const { page, rows, owner } = alone()

    expect(rows.find((row) => row.id === page.messagePhoto!.id)!.guestId).toBe(owner)
    expect(page.guestbookPlain!.photo!.captionText).toContain('Une photo de Mamie Jo, ')
  })

  it('shows none when the names are hidden or the guest has none', () => {
    for (const { page } of [alone({ showAuthors: false }), alone({ named: false })]) {
      expect(page.messagePhoto).toBeUndefined()
      expect(page.guestbookPlain!.photo).toBeNull()
    }
  })
})

describe('presentBookPages, the number at the foot of a page (spec 53, P6)', () => {
  it('gives each numbered page the number the contents page would print, with the hour on its line', () => {
    const { draft, input } = draftCase(3, 'classique', {
      includeGuestbook: false,
      hourFooter: true,
    })
    const { preview } = present(draft, input.photos, emptyEdits())
    let number = 1
    let both = 0
    for (const page of preview.pages) {
      if (page.folio !== null) {
        expect(page.folio.number).toBe(String(number))
        if (page.hourFoot !== null) {
          expect(page.hourFoot.box.y).toBe(page.folio.box.y)
          // The name's box leaves the hour its end of the line.
          const [name, hour] = [page.folio.box, page.hourFoot.box]
          expect(Math.min(name.x + name.w, hour.x + hour.w)).toBeLessThanOrEqual(
            Math.max(name.x, hour.x),
          )
          both += 1
        }
      }
      number += page.span
    }
    expect(both).toBeGreaterThan(0)
    expect(preview.pages.filter((page) => page.folio !== null).length).toBeGreaterThan(0)
    expect(preview.pages.find((page) => page.template === 'title')!.folio).toBeNull()
  })
})

describe('presentBookPages, what the preview shares with the PDF (spec 53, P3)', () => {
  const presented = (style: 'souvenir' | 'classique' | 'gazette') => {
    const { draft, input } = draftCase(3, style, { includeGuestbook: false })
    const chapters = draft.plan.chapters.map((c) =>
      c.index === 0 ? { ...c, programmeMomentId: 'aaaaaaaa' } : c,
    )
    const { facts } = present(draft, input.photos, null)
    return presentBookPages(
      { ...draft.plan, chapters },
      { ...facts, programme: new Map([['aaaaaaaa', { label: 'Le dîner', place: 'La grange' }]]) },
      { names: new Map(), prompts: new Map(), edits: null },
      new FakeBookTextMeasurer(),
    )
  }

  it('gives the Souvenir pages the tone of the kraft paper the PDF tiles, and no other style', () => {
    expect(presented('souvenir').colours.paper).toBe('#c0a77f')
    expect(presented('classique').colours.paper).not.toBe('#c0a77f')
  })

  it('says which pages write first names only: the favourites page', () => {
    const pages = presented('classique').pages
    expect(pages.filter((p) => p.namesOnly === true).map((p) => p.template)).toEqual(
      pages.filter((p) => p.template === 'favourites').map((p) => p.template),
    )
    expect(pages.some((p) => p.namesOnly === true)).toBe(true)
  })

  it('leaves the place out of the line under a section of the Gazette front page', () => {
    const chapter = presented('gazette').chapters[0]!
    expect(chapter.subtitle).toContain('La grange')
    expect(chapter.gridSubtitle).not.toContain('La grange')
    expect(chapter.gridSubtitle).not.toBe('')
  })
})

describe('presentBookPages: the point of a crop (spec 53, P2)', () => {
  const RAW = { x: 0.9, y: 0.9 }
  const TEMPERED = { x: 0.7, y: 0.5 }

  const shown = (style: BookStyle, edits: BookEdits | null = null) => {
    const { draft, input } = draftCase(3, style, { includeGuestbook: false, endpapers: 'mosaic' })
    const autoFocals = new Map(input.photos.map((row) => [row.id, RAW]))
    const { facts } = present(draft, input.photos, null)
    return presentBookPages(
      draft.plan,
      { ...facts, autoFocals },
      { names: new Map(), prompts: new Map(), edits },
      new FakeBookTextMeasurer(),
    )
  }
  const slots = (preview: ReturnType<typeof shown>) => preview.pages.flatMap((page) => page.slots)

  it('sends the automatic point apart from the host’s, tempered, to every slot that crops', () => {
    const magazine = slots(shown('magazine'))
    expect(magazine.length).toBeGreaterThan(0)
    for (const slot of magazine) {
      expect(slot.focal).toBeNull()
      expect(slot.autoFocal).toEqual(slot.contain ? null : TEMPERED)
    }
    expect(magazine.some((slot) => !slot.contain)).toBe(true)
  })

  it('sends it to the front-page print of La Gazette, which is cropped though its mount holds the others whole', () => {
    const opening = shown('gazette').pages.filter((page) => page.lead?.photo != null)

    expect(opening.length).toBeGreaterThan(0)
    for (const page of opening) expect(page.slots[0]!.autoFocal).toEqual(TEMPERED)
  })

  it('sends none to a mounted print, which is held whole', () => {
    const souvenir = shown('souvenir')
    expect(
      souvenir.pages
        .filter((page) => page.template !== 'wide' && page.template !== 'contactSheet')
        .flatMap((page) => page.slots)
        .every((slot) => slot.autoFocal === null),
    ).toBe(true)
  })

  it('sends the cover both points, and each mosaic photograph the one it is cropped on', () => {
    const plain = shown('classique')
    const cover = plain.cover.photo.id
    const hosted = shown('classique', { ...emptyEdits(), focal: { [cover]: { x: 0.1, y: 0.2 } } })

    expect(plain.cover.focal).toBeNull()
    expect(plain.cover.autoFocal).toEqual(TEMPERED)
    expect(hosted.cover.focal).toEqual({ x: 0.1, y: 0.2 })
    const tiles = hosted.endpapers!.tiles
    expect(tiles.length).toBeGreaterThan(0)
    expect(hosted.endpapers!.tileCrops).toHaveLength(tiles.length)
    for (const [index, id] of tiles.entries()) {
      expect(hosted.endpapers!.tileCrops[index]!.focal).toEqual(
        id === cover ? { x: 0.1, y: 0.2 } : TEMPERED,
      )
      expect(hosted.endpapers!.tileCrops[index]!.width).toBeGreaterThan(0)
    }
  })

  it('leaves every point out for photographs that have none', () => {
    const { draft, input } = draftCase(3, 'magazine', { includeGuestbook: false })
    const { preview } = present(draft, input.photos, null)

    expect(slots(preview).every((slot) => slot.autoFocal === null)).toBe(true)
    expect(preview.cover.autoFocal).toBeNull()
  })
})

describe('presentBookPages: the two last pages (spec 53, P8)', () => {
  const sized = (width: number, height: number, over: Partial<BookPresentFacts> = {}) => {
    const { draft, rows } = album()
    const big = rows.map((row) => ({ ...row, width, height }))
    return presentBookPages(
      draft.plan,
      { ...present(draft, big, null).facts, ...over },
      { names: new Map(), prompts: new Map(), edits: emptyEdits() },
      new FakeBookTextMeasurer(),
    )
  }

  it('shows the last photograph of the evening on the last page, with its line and the mention', () => {
    const { rows } = album()
    const preview = sized(3000, 2000)

    const latest = [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    expect(latest.map((row) => row.id)).toContain(preview.closing!.photo.id)
    expect(preview.closing!.box).toEqual({ x: 0, y: 0, w: 100, h: 100 })
    expect(preview.closing!.rows.map((row) => row.text)).toContain('Album créé avec EventSlide')
    expect(preview.closing!.rows[0]!.text).toMatch(/^La dernière photo, à /)
  })

  it("crops the last page on the host's own point, as the PDF does", () => {
    const id = sized(3000, 2000).closing!.photo.id
    const { draft, rows } = album()
    const big = rows.map((row) => ({ ...row, width: 3000, height: 2000 }))
    const edits: BookEdits = { ...emptyEdits(), focal: { [id]: { x: 0.2, y: 0.8 } } }

    expect(present(draft, big, edits).preview.closing!.focal).toEqual({ x: 0.2, y: 0.8 })
  })

  it('crops the last page on the automatic point, tempered, when the host gave none', () => {
    const { draft, rows } = album()
    const big = rows.map((row) => ({ ...row, width: 3000, height: 2000 }))
    const autoFocals = new Map(big.map((row) => [row.id, { x: 0.9, y: 0.9 }]))
    const { closing } = presentBookPages(
      draft.plan,
      { ...present(draft, big, null).facts, autoFocals },
      { names: new Map(), prompts: new Map(), edits: emptyEdits() },
      new FakeBookTextMeasurer(),
    )

    expect(closing!.focal).toBeNull()
    expect(closing!.autoFocal).toEqual({ x: 0.7, y: 0.5 })
  })

  it('has no such page when no photograph is big enough', () => {
    expect(sized(640, 480).closing).toBeNull()
  })

  it('lays the names of the thanks page on lines, sorted, with no count and the unnamed last', () => {
    const { draft, rows } = album()
    const people = ['g1', 'g2', 'g3'] as unknown as GuestId[]
    const plan = {
      ...draft.plan,
      photographers: people.map((guestId, i) => ({ guestId, photoCount: 9 - i })),
    }
    const preview = presentBookPages(
      plan,
      present(draft, rows, null).facts,
      {
        names: new Map([
          [people[0]!, 'Zoé'],
          [people[1]!, 'Émile'],
        ]),
        prompts: new Map(),
        edits: emptyEdits(),
      },
      new FakeBookTextMeasurer(),
    )

    expect(preview.thanks.names).toEqual(['Émile', 'Zoé', 'un invité sans prénom'])
    expect(preview.thanks.lines.map((line) => line.text).join(' ')).toBe(
      'Émile, Zoé et un invité sans prénom',
    )
  })
})

describe('presentBookPages, the covers (spec 53, P11)', () => {
  it('sends the geometry, the twelve photographs of the roll and the back photograph to the preview', () => {
    const { draft, input } = draftCase(40, 'planche', { includeGuestbook: false })
    const { preview } = present(draft, input.photos, null)

    expect(preview.cover.front?.kind).toBe('planche')
    expect(preview.cover.roll).toHaveLength(12)
    expect(preview.cover.roll.map((photo) => photo.id)).toContain(preview.cover.photo.id)
    expect(preview.cover.back?.photo.id).not.toBe(preview.cover.photo.id)
  })

  it('sends none of it for a cover the host picked', () => {
    const { draft, input } = draftCase(40, 'planche', { includeGuestbook: false, cover: 'plain' })
    const { preview } = present(draft, input.photos, null)

    expect(preview.cover).toMatchObject({ front: null, roll: [], back: null })
  })
})

describe('presentBookPages, the points the covers crop on (spec 53, P2 and P11)', () => {
  const shown = (edits: BookEdits | null = null) => {
    const { draft, input } = draftCase(40, 'planche', { includeGuestbook: false })
    const autoFocals = new Map(input.photos.map((row) => [row.id, { x: 0.9, y: 0.9 }]))
    const { facts } = present(draft, input.photos, null)
    return presentBookPages(
      draft.plan,
      { ...facts, autoFocals },
      { names: new Map(), prompts: new Map(), edits },
      new FakeBookTextMeasurer(),
    ).cover
  }

  it('sends the tempered automatic point with the roll and the back photograph', () => {
    const cover = shown()

    for (const photo of [...cover.roll, cover.back!.photo]) {
      expect(photo.focal).toBeNull()
      expect(photo.autoFocal).toEqual({ x: 0.7, y: 0.5 })
    }
  })

  it('sends the host’s own point for them', () => {
    const { roll, back } = shown()
    const focal = { [roll[0]!.id]: { x: 0.1, y: 0.2 }, [back!.photo.id]: { x: 0.3, y: 0.4 } }
    const hosted = shown({ ...emptyEdits(), focal })

    expect(hosted.roll[0]!.focal).toEqual({ x: 0.1, y: 0.2 })
    expect(hosted.back!.photo.focal).toEqual({ x: 0.3, y: 0.4 })
  })
})

describe('presentBookPages: the day', () => {
  it('leaves the cover’s photograph to the cover on La Magazine’s full page, as the PDF does', () => {
    const { draft, input } = draftCase(60, 'magazine', { includeGuestbook: false })
    // Square and large enough, every one.
    const rows = input.photos.map((photo) => ({ ...photo, width: 3000, height: 3000 }))
    const cover = pickCoverPhoto(draft.plan)!
    // The cover's is also the most loved of the evening.
    const plan = { ...draft.plan, hearts: { [cover]: 9 } }
    expect(pickCoverPhoto(plan)).toBe(cover)
    const { preview } = present({ ...draft, plan }, rows, emptyEdits())
    expect(plan.pages.some((page) => page.slots.some((slot) => slot.photoId === cover))).toBe(true)
    const page = preview.pages.find((p) => p.template === 'stats')!
    expect(page.day!.photo!.id).not.toBe(cover)
  })
})

describe('presentBookPages, the words under the photographs of a grid (spec 53, P9)', () => {
  const shown = (style: BookStyle, caption: string) => {
    const { draft, input } = draftCase(3, style, { includeGuestbook: false })
    const captions = draft.plan.pages.flatMap((page) =>
      page.slots.map((slot) => [slot.photoId, { mode: 'own' as const, text: caption }] as const),
    )
    return present(draft, input.photos, {
      ...emptyEdits(),
      captions: Object.fromEntries(captions),
    }).preview
  }

  it('sends the places of the photograph, the caption and the hour on a page of several', () => {
    const page = shown('classique', 'La table 4').pages.find(
      (p) => p.slots[0]?.under !== undefined,
    )!
    const [slot] = page.slots
    expect(slot!.under!.caption!.text).toBe('La table 4')
    expect(slot!.under!.credit!.text).toBe(
      page.photos[0]!.time.replaceAll(' ', String.fromCharCode(0xa0)),
    )
    expect(slot!.under!.photo.h).toBeLessThan(slot!.h)
  })

  it('sends the widths of a name to the Polaroid prints only, to lay it in the margin', () => {
    const named = (style: BookStyle) => {
      const { draft, input } = draftCase(3, style, { includeGuestbook: false })
      const names = new Map(input.photos.map((photo) => [photo.guestId!, 'Karim']))
      return present(draft, input.photos, emptyEdits(), names)
        .preview.pages.flatMap((page) => page.photos)
        .filter((photo) => photo.author !== null)
    }

    const prints = named('souvenir')
    expect(prints.length).toBeGreaterThan(0)
    for (const photo of prints)
      expect(photo.nameAdvances).toHaveLength(Array.from(photo.author!).length)
    expect(named('classique').every((photo) => photo.nameAdvances === undefined)).toBe(true)
  })

  it('sends none for a style that writes its words another way', () => {
    const preview = shown('planche', 'La table 4')
    expect(preview.pages.flatMap((p) => p.slots).every((s) => s.under === undefined)).toBe(true)
  })

  it('gives a long caption of Album noir the height the pen takes, and a short one its box', () => {
    // The whole pages of P12 write their words on the photograph, in boxes of their own.
    const heights = (caption: string) =>
      shown('noir', caption)
        .pages.filter((p) => p.template !== 'favourites' && !p.template.startsWith('bleed'))
        .flatMap((p) => p.slots.flatMap((s) => (s.caption.box === null ? [] : [s.caption.box.h])))
    const short = heights('Santé !')
    const long = heights('Une très longue légende bavarde. '.repeat(20))
    expect(Math.max(...long)).toBeGreaterThan(Math.max(...short))
    expect(short.every((h) => h === 25 || h === 37.5)).toBe(true)
  })
})
