import { describe, expect, it } from 'vitest'
import { asGuestId, type GuestbookEntryId, type PhotoId } from '../shared/ids'
import { idOf, type BookDraft, type BookFacts, type PhotoFact } from './bookDraft'
import { applyBookEdit, proofDigest, proofKey, type BookEdit } from './bookEditPlan'
import {
  BOOK_DPI_BLOCK,
  BOOK_DPI_WARN,
  dpiAt,
  proofBook,
  resolutionLevel,
  type BookFits,
} from './bookProof'
import { planForPrint, printSourceFor } from './bookPrint'
import { isContained, slotForStyle } from './bookSlots'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEMPLATES } from './bookTemplates'
import { findCase } from './testing/draftFixtures'

const calm: BookFits = { texts: {}, captions: {} }
const base = findCase(
  (c) => c.draft.plan.chapters.length >= 2 && c.facts.messages.size > 8,
  'classique',
  {
    selection: { kind: 'best', target: 60 },
  },
)
const { draft, facts } = base
const lone = draft.plan.pages.find((p) => p.template === 'single' && p.chapter === undefined)!
const loneId = lone.slots[0]!.photoId

/** The draft with the photograph `id` made `px` pixels square, and the printer's version asked for. */
const sized = (id: PhotoId, px: number, printVersion = true) => {
  const photos = new Map(facts.photos)
  photos.set(id, { ...facts.photos.get(id)!, width: px, height: px })
  return {
    facts: { ...facts, photos } as BookFacts,
    draft: { ...draft, options: { ...draft.options, printVersion } } as BookDraft,
  }
}

describe('resolutionLevel: the limits, exactly', () => {
  it('blocks under 150 dpi, warns from 150 to 199, is sharp from 200, on one page or less', () => {
    expect(BOOK_DPI_BLOCK).toBe(150)
    expect(BOOK_DPI_WARN).toBe(200)
    expect(resolutionLevel(149.999, 1)).toBe('block')
    expect(resolutionLevel(150, 1)).toBe('warn')
    expect(resolutionLevel(199.999, 1)).toBe('warn')
    expect(resolutionLevel(200, 1)).toBe('sharp')
  })

  it('is sharp from 150 dpi across two pages, which are looked at from farther away', () => {
    expect(resolutionLevel(149.999, 2)).toBe('block')
    expect(resolutionLevel(150, 2)).toBe('sharp')
  })

  it('measures the pixels of the display rendition (2560 at most) over the inches a photograph covers', () => {
    expect(dpiAt({ width: 1000, height: 1000 }, { w: 254, h: 254 }, true, 'display')).toBeCloseTo(
      100,
    )
    expect(dpiAt({ width: 5000, height: 5000 }, { w: 254, h: 254 }, true, 'display')).toBeCloseTo(
      256,
    )
    expect(dpiAt({ width: 1000, height: 500 }, { w: 254, h: 254 }, true, 'display')).toBeCloseTo(
      100,
    )
    expect(dpiAt({ width: 1000, height: 500 }, { w: 254, h: 254 }, false, 'display')).toBeCloseTo(
      50,
    )
  })

  it('does not cap the original: its own pixels count, so a 12 Mpx photograph on a 420 mm double page is sharp (spec 48, A1)', () => {
    const twelveMpx = { width: 4000, height: 3000 }
    const spread = { w: 420, h: 210 }
    expect(dpiAt(twelveMpx, spread, false, 'original')).toBeCloseTo(241.9, 0)
    expect(dpiAt(twelveMpx, spread, false, 'display')).toBeCloseTo(155, 0)
    expect(dpiAt({ width: 5000, height: 5000 }, { w: 254, h: 254 }, true, 'original')).toBeCloseTo(
      500,
    )
  })
})

describe('proofBook: the resolution at its place, for the printer only', () => {
  it('blocks a photograph under 150 dpi where it sits, warns under 200, and counts the sharp ones', () => {
    // A `single` holds a photograph in 159.6 x 147 mm: a square one is limited by its height.
    const low = sized(loneId, 867)
    const proofLow = proofBook(low.draft, low.facts, calm)
    expect(proofLow.block.map((i) => i.key)).toContain(proofKey('dpiBlock', [loneId]))
    expect(proofLow.block.find((i) => i.photoIds?.[0] === loneId)).toMatchObject({
      kind: 'dpiBlock',
      pageId: idOf(lone),
    })
    const warn = sized(loneId, 869)
    const proofWarn = proofBook(warn.draft, warn.facts, calm)
    expect(proofWarn.block.some((i) => i.photoIds?.[0] === loneId)).toBe(false)
    expect(proofWarn.check.map((i) => i.key)).toContain(proofKey('dpiWarn', [loneId]))
    const fine = sized(loneId, 1158)
    const proofFine = proofBook(fine.draft, fine.facts, calm)
    expect(proofFine.check.some((i) => i.photoIds?.[0] === loneId)).toBe(false)
    expect(proofFine.block.some((i) => i.photoIds?.[0] === loneId)).toBe(false)
    expect(proofFine.ok.find((i) => i.kind === 'sharp')!.count).toBeGreaterThan(0)
  })

  it('says nothing of a phone’s photograph across two pages, about 155 dpi there', () => {
    const photos = new Map(facts.photos).set(loneId, {
      ...facts.photos.get(loneId)!,
      width: 2560,
      height: 1920,
    })
    const pages = draft.plan.pages.map((p) =>
      p === lone ? { ...p, template: 'bleedSpread' as const } : p,
    )
    const proof = proofBook(
      {
        ...draft,
        plan: { ...draft.plan, pages },
        options: { ...draft.options, printVersion: true },
      },
      { ...facts, photos },
      calm,
    )
    expect([...proof.block, ...proof.check].filter((i) => i.photoIds?.[0] === loneId)).toEqual([])
  })

  it('says nothing of the resolution when no printer’s version is asked for', () => {
    const low = sized(loneId, 100, false)
    const proof = proofBook(low.draft, low.facts, calm)
    expect(proof.block.some((i) => i.kind === 'dpiBlock')).toBe(false)
    expect(proof.check.some((i) => i.kind === 'dpiWarn')).toBe(false)
    expect(proof.ok.find((i) => i.kind === 'sharp')!.count).toBeGreaterThan(0)
  })

  it('judges a photograph that fills its slot on the cropped area, a contained one on the whole', () => {
    const full = draft.plan.pages.find((p) => p.template === 'full' && p.chapter === undefined)
    if (full === undefined) return
    const id = full.slots[0]!.photoId
    const tall = sized(id, 900)
    const proof = proofBook(tall.draft, tall.facts, calm)
    expect([...proof.block, ...proof.check].some((i) => i.photoIds?.[0] === id)).toBe(true)
  })

  it('judges a whole page’s photograph shown whole on the box it is shown in (spec 53, P12)', () => {
    // A wide one (2.5:1) would lose too much by filling the page: 82 % of it across, so about 172 mm, not 210.
    const id = loneId
    const photos = new Map(facts.photos).set(id, {
      ...facts.photos.get(id)!,
      width: 1100,
      height: 440,
    })
    const pages = draft.plan.pages.map((p) =>
      p === lone ? { ...p, template: 'bleedPage' as const } : p,
    )
    const proof = proofBook(
      {
        ...draft,
        plan: { ...draft.plan, pages },
        options: { ...draft.options, printVersion: true },
      },
      { ...facts, photos },
      calm,
    )
    expect(proof.check.map((i) => i.key)).toContain(proofKey('dpiWarn', [id]))
    expect(proof.block.some((i) => i.photoIds?.[0] === id)).toBe(false)
  })

  it('counts the original’s pixels in a big box, not the display rendition’s 2 560 (spec 48, A1)', () => {
    // Magazine's grown grid cells are the big cropping boxes; Classique's sit between the shared lines (spec 53, P12).
    const { draft, facts } = findCase(
      (c) => c.draft.plan.pages.some((p) => p.template === 'heroTwo'),
      'magazine',
      { selection: { kind: 'best', target: 60 } },
    )
    const style = BOOK_STYLE_DEFS[draft.options.style]
    const printed = planForPrint(draft.plan.pages, draft.options.style, new Map([...facts.photos]))
    if (printed.kind !== 'ready') throw new Error('no printer plan')
    const big = printed.pages
      .filter((p) => p.template !== 'favourites' && p.template !== 'contactSheet')
      .flatMap((page) =>
        page.slots.map((slot, i) => ({ page, slot, place: slotForStyle(style, page.template, i) })),
      )
      .find(
        ({ page, place }) =>
          printSourceFor({
            w: place.w * 2.1 * BOOK_TEMPLATES[page.template].span,
            h: place.h * 2.1,
          }) === 'original' && !isContained(style, page.template, place),
      )
    expect(big).toBeDefined()
    const id = big!.slot.photoId
    // 12 000 x 1 500 fills a box of 210 mm by its height: 1 500 px over 8.3 in is 181 dpi (warn); the display rendition's 320 px would be 39 (block).
    const photos = new Map(facts.photos)
    photos.set(id, { ...facts.photos.get(id)!, width: 12000, height: 1500 })
    const printing = { ...draft, options: { ...draft.options, printVersion: true } } as BookDraft

    const proof = proofBook(printing, { ...facts, photos } as BookFacts, calm)

    expect(proof.block.some((i) => i.photoIds?.[0] === id)).toBe(false)
  })

  it('judges a double page on the printer’s plan, where it is no longer double', () => {
    const c = findCase((x) => x.draft.plan.pages.some((p) => p.template === 'wide'), 'magazine', {
      selection: { kind: 'best', target: 60 },
    })
    const wide = c.draft.plan.pages.find((p) => p.template === 'wide')!
    const id = wide.slots[0]!.photoId
    const photos = new Map(c.facts.photos)
    photos.set(id, { ...c.facts.photos.get(id)!, width: 1000, height: 600 })
    const printing = { ...c.draft, options: { ...c.draft.options, printVersion: true } }
    const proof = proofBook(printing, { ...c.facts, photos }, calm)
    const item = [...proof.block, ...proof.check].find((i) => i.photoIds?.[0] === id)
    expect(item?.pageId).toBe(idOf(wide))
  })

  it('judges a zoomed crop on the part of the photograph it prints', () => {
    const c = findCase(
      (x) => x.draft.plan.pages.some((p) => p.template === 'full' && p.chapter === undefined),
      'magazine',
      {
        selection: { kind: 'best', target: 60 },
      },
    )
    const wide = c.draft.plan.pages.find((p) => p.template === 'full' && p.chapter === undefined)!
    const id = wide.slots[0]!.photoId
    const photos = new Map(c.facts.photos)
    photos.set(id, { ...c.facts.photos.get(id)!, width: 2560, height: 2560 })
    const printing = { ...c.draft, options: { ...c.draft.options, printVersion: true } }
    const flagged = (draft: BookDraft) =>
      [
        ...proofBook(draft, { ...c.facts, photos }, calm).block,
        ...proofBook(draft, { ...c.facts, photos }, calm).check,
      ].some((i) => i.photoIds?.[0] === id)
    expect(flagged(printing)).toBe(false)
    const zoomed = (zoom: number) =>
      ({
        ...printing,
        edits: { ...printing.edits, focal: { [id]: { x: 0.5, y: 0.5, zoom } } },
      }) as BookDraft
    expect(flagged(zoomed(1))).toBe(false)
    expect(flagged(zoomed(3))).toBe(true)
  })

  it('judges a cropped photograph held whole on the region it prints, as it does a covered one', () => {
    // A lone photograph of Classique is contained: uncropped it counts as the whole photograph in the box; cropped, the framed
    // region fills the box like a cover and 1/zoom of the pixels cover it.
    const { facts: big, draft: printing } = sized(loneId, 2400)
    // A panorama: whole in the box it has pixels to spare, but the region framed for a box of its shape has only its height.
    const photos = new Map(facts.photos)
    photos.set(loneId, { ...facts.photos.get(loneId)!, width: 6000, height: 1000 })
    const pano = { ...facts, photos } as BookFacts
    const flagged = (d: BookDraft) =>
      [...proofBook(d, big, calm).block, ...proofBook(d, big, calm).check].some(
        (i) => i.photoIds?.[0] === loneId,
      )
    const cropped = (zoom: number | undefined) =>
      ({
        ...printing,
        edits: {
          ...printing.edits,
          focal: { [loneId]: { x: 0.5, y: 0.5, ...(zoom === undefined ? {} : { zoom }) } },
        },
      }) as BookDraft
    expect(flagged(printing)).toBe(false)
    expect(flagged(cropped(undefined))).toBe(false)
    expect(flagged(cropped(3))).toBe(true)
    const panoFlagged = (d: BookDraft) =>
      [...proofBook(d, pano, calm).block, ...proofBook(d, pano, calm).check].some(
        (i) => i.photoIds?.[0] === loneId,
      )
    expect(panoFlagged(printing)).toBe(false)
    expect(panoFlagged(cropped(undefined))).toBe(true)
  })

  it('warns that the printer’s version will not be made past 200 pages', () => {
    const c = findCase((x) => x.draft.plan.pages.length > 200)
    const printing = { ...c.draft, options: { ...c.draft.options, printVersion: true } }
    const proof = proofBook(printing, c.facts, calm)
    expect(proof.check.find((i) => i.kind === 'printTooLong')!.count).toBeGreaterThan(200)
  })
})

describe('proofBook: texts, captions, guest book, repairs', () => {
  const must = (d: BookDraft, edit: BookEdit) => {
    const result = applyBookEdit(d, edit, facts)
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    return result.value.draft
  }

  it('blocks a text of the host that does not fit at the floor, never one of the book’s own', () => {
    let d = must(draft, { op: 'setText', key: 'title', text: 'Un très long titre' })
    d = must(d, { op: 'setDedication', value: { text: 'Merci', signature: '' } })
    d = must(d, { op: 'setChapterText', chapter: 0, field: 'subtitle', text: 'Sous-titre' })
    const proof = proofBook(d, facts, {
      texts: {
        title: 'overflow',
        dedication: 'overflow',
        'chapter:0:subtitle': 'overflow',
        subtitle: 'overflow',
        back: 'smaller',
      },
      captions: {},
    })
    expect(proof.block.map((i) => i.textKey).sort()).toEqual([
      'chapter:0:subtitle',
      'dedication',
      'title',
    ])
    expect(proof.ok.some((i) => i.kind === 'textsFit')).toBe(false)
    expect(proofBook(d, facts, { texts: { title: 'smaller' }, captions: {} }).block).toEqual([])
    expect(proofBook(d, facts, calm).ok.find((i) => i.kind === 'textsFit')!.count).toBe(3)
  })

  it('never blocks a chapter text the book prints nowhere: the host is not offered it', () => {
    const d = must(draft, {
      op: 'setChapterText',
      chapter: 0,
      field: 'subtitle',
      text: 'Sous-titre',
    })
    const unopened: BookDraft = {
      ...d,
      plan: { ...d.plan, pages: d.plan.pages.filter((page) => page.template !== 'chapter') },
    }
    const fits: BookFits = { texts: { 'chapter:0:subtitle': 'overflow' }, captions: {} }
    expect(proofBook(unopened, facts, fits).block.filter((i) => i.kind === 'textOverflow')).toEqual(
      [],
    )
  })

  it('reads the cover the host chose to know which chapter texts are printed', () => {
    // One chapter, no opening page: only « Une de journal » prints its subtitle.
    const unopened = (style: 'gazette' | 'classique', cover: 'plain' | 'masthead'): BookDraft => {
      const d = must(draft, {
        op: 'setChapterText',
        chapter: 0,
        field: 'subtitle',
        text: 'Sous-titre',
      })
      return {
        ...d,
        options: { ...d.options, style, cover },
        plan: { ...d.plan, pages: d.plan.pages.filter((page) => page.template !== 'chapter') },
      }
    }
    const fits: BookFits = { texts: { 'chapter:0:subtitle': 'overflow' }, captions: {} }
    const blocked = (of: BookDraft) =>
      proofBook(of, facts, fits).block.some((i) => i.textKey === 'chapter:0:subtitle')

    expect(blocked(unopened('gazette', 'plain'))).toBe(false)
    expect(blocked(unopened('classique', 'masthead'))).toBe(true)
  })

  it('blocks an empty page of text and one whose text does not fit', () => {
    const withPage: BookDraft = {
      ...draft,
      edits: {
        ...draft.edits,
        textPages: [
          { id: 'tp1', chapter: null, title: 'Mots', text: ' ' },
          { id: 'tp2', chapter: null, title: 'Mots', text: 'x' },
        ],
      },
    }
    const proof = proofBook(withPage, facts, {
      texts: { 'textPage:tp2': 'overflow' },
      captions: {},
    })
    expect(proof.block.map((i) => i.kind).sort()).toEqual(['textOverflow', 'textPageEmpty'])
  })

  it('blocks a dedication signature or a page title that does not fit its line', () => {
    const withBoth: BookDraft = {
      ...draft,
      edits: {
        ...draft.edits,
        dedication: { text: 'Pour vous', signature: 'x' },
        textPages: [{ id: 'tp1', chapter: null, title: 'Mots', text: 'x' }],
      },
    }
    const proof = proofBook(withBoth, facts, {
      texts: { dedicationSignature: 'overflow', 'textPageTitle:tp1': 'overflow' },
      captions: {},
    })
    expect(proof.block.map((i) => i.textKey).sort()).toEqual([
      'dedicationSignature',
      'textPageTitle:tp1',
    ])
    const calmer = proofBook(withBoth, facts, { texts: {}, captions: {} })
    expect(calmer.block).toEqual([])
  })

  it('does not block on the title line of a page of text that has no title, nor on a signature never written', () => {
    const untitled: BookDraft = {
      ...draft,
      edits: {
        ...draft.edits,
        dedication: { text: 'Pour vous', signature: '' },
        textPages: [{ id: 'tp1', chapter: null, title: '', text: 'x' }],
      },
    }
    const proof = proofBook(untitled, facts, {
      texts: { dedicationSignature: 'overflow', 'textPageTitle:tp1': 'overflow' },
      captions: {},
    })
    expect(proof.block).toEqual([])
  })

  it('warns of a caption with no box at its place, or too long for it, never of one that is hidden', () => {
    const multi = findCase(
      (c) =>
        c.draft.plan.pages.some((p) => p.template === 'grid4') &&
        [...c.facts.photos.values()].some((f) => f.hasCaption),
      'gazette',
    )
    const grid = multi.draft.plan.pages.find(
      (p) =>
        p.template === 'grid4' &&
        p.slots.some((s) => multi.facts.photos.get(s.photoId)!.hasCaption),
    )
    if (grid !== undefined) {
      const id = grid.slots.find((s) => multi.facts.photos.get(s.photoId)!.hasCaption)!.photoId
      const proof = proofBook(multi.draft, multi.facts, calm)
      expect(proof.check.map((i) => i.key)).toContain(proofKey('captionNoBox', [id]))
      const hidden = applyBookEdit(
        multi.draft,
        { op: 'setCaption', photoId: id, caption: { mode: 'hidden' } },
        multi.facts,
      )
      if (hidden.ok)
        expect(
          proofBook(hidden.value.draft, multi.facts, calm).check.map((i) => i.key),
        ).not.toContain(proofKey('captionNoBox', [id]))
    }
    const captioned = lone.slots[0]!.photoId
    const photos = new Map(facts.photos)
    photos.set(captioned, { ...facts.photos.get(captioned)!, hasCaption: true })
    const guest = { ...facts, photos }
    const tooLong = proofBook(draft, guest, { texts: {}, captions: { [captioned]: 'overflow' } })
    expect(tooLong.check.map((i) => i.key)).toContain(proofKey('captionTooLong', [captioned]))
    const own = must(draft, {
      op: 'setCaption',
      photoId: captioned,
      caption: { mode: 'own', text: 'La mienne' },
    })
    const ownProof = proofBook(own, guest, { texts: {}, captions: { [captioned]: 'overflow' } })
    // The host's own caption is a text they wrote: too long, it blocks the validation instead of being a yellow point.
    expect(ownProof.block.map((i) => i.key)).toContain(proofKey('captionTooLong', [captioned]))
    expect(ownProof.check.some((i) => i.kind === 'captionTooLong')).toBe(false)
    const hiddenCaption = must(draft, {
      op: 'setCaption',
      photoId: captioned,
      caption: { mode: 'hidden' },
    })
    const hiddenProof = proofBook(hiddenCaption, guest, {
      texts: {},
      captions: { [captioned]: 'overflow' },
    })
    expect(hiddenProof.block.some((i) => i.kind === 'captionTooLong')).toBe(false)
    expect(hiddenProof.check.some((i) => i.kind === 'captionTooLong')).toBe(false)
    const none = proofBook(draft, facts, { texts: {}, captions: { [captioned]: 'overflow' } })
    expect(none.check.some((i) => i.kind === 'captionTooLong')).toBe(false)
  })

  it('counts the words left out of the book, unticked or past the ceiling', () => {
    const id = draft.plan.pages.find((p) => p.template === 'messages')!.messageIds![0]!
    const off = must(draft, { op: 'setGuestbook', messageId: id, included: false })
    const proof = proofBook(off, facts, calm)
    const item = proof.check.find((i) => i.kind === 'guestbookOut')!
    expect(item.count).toBe(1)
    expect(item.key).toBe(proofKey('guestbookOut', ['1', proofDigest([id])]))
    const no = proofBook(
      { ...off, options: { ...off.options, includeGuestbook: false } },
      facts,
      calm,
    )
    expect(no.check.some((i) => i.kind === 'guestbookOut')).toBe(false)
  })

  it('shows what the book repaired itself, and a point left as it is comes back when its key changes', () => {
    const noticed: BookDraft = {
      ...draft,
      notices: [
        { key: 'refreshed:p9', kind: 'pageRefreshed', pageId: 'p9' },
        { key: 'cover:reset', kind: 'coverReset' },
      ],
    }
    const proof = proofBook(noticed, facts, calm)
    expect(proof.check.map((i) => i.key)).toEqual(['refreshed:p9', 'cover:reset'])
    const left = proofBook({ ...noticed, acks: ['cover:reset'] }, facts, calm)
    expect(left.check.map((i) => i.key)).toEqual(['refreshed:p9'])
    expect(left.acked.map((i) => i.key)).toEqual(['cover:reset'])
    const warn = sized(loneId, 869)
    const first = proofBook(warn.draft, warn.facts, calm).check.find((i) => i.kind === 'dpiWarn')!
    const acked = proofBook({ ...warn.draft, acks: [first.key] }, warn.facts, calm)
    expect(acked.check.some((i) => i.key === first.key)).toBe(false)
    const worse = sized(loneId, 867)
    expect(
      proofBook({ ...worse.draft, acks: [first.key] }, worse.facts, calm).block.some(
        (i) => i.photoIds?.[0] === loneId,
      ),
    ).toBe(true)
  })

  it('says how many photographs arrived since the draft, with no level', () => {
    const early: BookDraft = { ...draft, composedAt: new Date(0) }
    const none = proofBook({ ...draft, composedAt: new Date(8.64e15) }, facts, calm)
    expect(none.info).toEqual([])
    const free = [...facts.photos].filter(
      ([id]) => !draft.plan.pages.some((p) => p.slots.some((s) => s.photoId === id)),
    )
    const photos = new Map(facts.photos)
    const later = new Date(8.64e15 - 1)
    photos.set('late' as PhotoId, {
      ...(facts.photos.values().next().value as PhotoFact),
      createdAt: later,
    })
    const proof = proofBook({ ...early, composedAt: new Date(1) }, { ...facts, photos }, calm)
    expect(proof.info).toEqual([
      {
        key: 'newPhotos',
        kind: 'newPhotos',
        count: 1 + free.filter(([, f]) => f.createdAt.getTime() > 1).length,
      },
    ])
    const removedLate = proofBook(
      {
        ...early,
        composedAt: new Date(1),
        edits: { ...early.edits, removedPhotos: ['late' as PhotoId] },
      },
      { ...facts, photos },
      calm,
    )
    expect(removedLate.info[0]?.count ?? 0).toBe(
      free.filter(([, f]) => f.createdAt.getTime() > 1).length,
    )
    expect(proofBook({ ...draft, composedAt: null }, facts, calm).info).toEqual([])
  })

  it('counts the good checks: sharp photographs, texts that fit, a cover, the parity', () => {
    const covered = must(draft, { op: 'setCover', photoId: loneId })
    const proof = proofBook(covered, facts, calm)
    expect(proof.ok.map((i) => i.kind)).toEqual(['sharp', 'textsFit', 'parity', 'cover'])
    expect(proofBook(draft, facts, calm).ok.some((i) => i.kind === 'cover')).toBe(false)
    expect(proof.block).toEqual([])
    expect(draft.plan.pages.length % 2).toBe(0)
    void ({} as GuestbookEntryId)
  })

  it('counts no sharp photograph when none is, and no parity when the book has an odd number of pages', () => {
    const photos = new Map(
      [...facts.photos].map(([id, fact]) => [id, { ...fact, width: 100, height: 100 }]),
    )
    const blurry = { ...draft, options: { ...draft.options, printVersion: true } }
    const proof = proofBook(blurry, { ...facts, photos }, calm)
    expect(proof.ok.some((i) => i.kind === 'sharp')).toBe(false)
    expect(proof.block.length).toBeGreaterThan(0)
    const odd = { ...draft, plan: { ...draft.plan, pages: draft.plan.pages.slice(0, -1) } }
    expect(proofBook(odd, facts, calm).ok.some((i) => i.kind === 'parity')).toBe(false)
  })
})

describe('the emoji the book cannot print (spec 53, P9)', () => {
  const id = draft.plan.pages.find((p) => p.template === 'grid4')?.slots[0]!.photoId ?? loneId
  const message = draft.plan.pages.find((p) => p.template === 'messages')!.messageIds![0]!
  const withEmoji = (): BookFacts => {
    const photos = new Map(facts.photos)
    photos.set(id, { ...facts.photos.get(id)!, hasCaption: true, captionLosesEmoji: true })
    const messages = new Map(facts.messages)
    messages.set(message, { ...facts.messages.get(message)!, losesEmoji: true })
    return { ...facts, photos, messages }
  }
  const must = (d: BookDraft, edit: BookEdit) => {
    const result = applyBookEdit(d, edit, facts)
    if (!result.ok) throw new Error(JSON.stringify(result.error))
    return result.value.draft
  }
  const point = (of: BookDraft, among: BookFacts) =>
    proofBook(of, among, calm).check.find((i) => i.kind === 'emojiDropped')

  it('is a point to look at that the host may leave, never one that blocks', () => {
    const proof = proofBook(draft, withEmoji(), calm)
    const item = point(draft, withEmoji())!

    expect(item.count).toBe(2)
    expect(item.photoIds).toEqual([id])
    expect(item.key).toBe(proofKey('emojiDropped', ['2', proofDigest([id, message].sort())]))
    expect(proof.block.some((i) => i.kind === 'emojiDropped')).toBe(false)
    expect(point({ ...draft, acks: [item.key] }, withEmoji())).toBeUndefined()
  })

  it('follows what is printed: the host’s own caption, a hidden one, captions switched off', () => {
    const own = must(draft, {
      op: 'setCaption',
      photoId: id,
      caption: { mode: 'own', text: 'Santé 🥂' },
    })
    const plain = must(draft, {
      op: 'setCaption',
      photoId: id,
      caption: { mode: 'own', text: 'Santé' },
    })
    const hidden = must(draft, { op: 'setCaption', photoId: id, caption: { mode: 'hidden' } })
    const off = { ...draft, options: { ...draft.options, showCaptions: false } }

    expect(point(own, facts)!.count).toBe(1)
    expect(point(plain, withEmoji())!.count).toBe(1)
    expect(point(hidden, withEmoji())!.count).toBe(1)
    expect(point(off, withEmoji())!.count).toBe(1)
    expect(point(draft, facts)).toBeUndefined()
  })
})

describe('the letters the book cannot print', () => {
  const id = draft.plan.pages.find((p) => p.template === 'grid4')?.slots[0]!.photoId ?? loneId
  const message = draft.plan.pages.find((p) => p.template === 'messages')!.messageIds![0]!
  const guest = facts.photos.get(id)!.guestId!
  const losing = (): BookFacts => {
    const photos = new Map(facts.photos)
    photos.set(id, { ...facts.photos.get(id)!, hasCaption: true, captionLosesLetters: true })
    const messages = new Map(facts.messages)
    messages.set(message, { ...facts.messages.get(message)!, losesLetters: true })
    return { ...facts, photos, messages, guestsLosingLetters: new Set([guest]) }
  }
  const point = (of: BookDraft, among: BookFacts) =>
    proofBook(of, among, calm).check.find((i) => i.kind === 'lettersDropped')

  it('is one point to look at for the names, captions and messages that lose some', () => {
    const item = point(draft, losing())!

    expect(item.count).toBe(3)
    expect(item.photoIds).toContain(id)
    expect(item.pageId).toBeDefined()
    expect(proofBook(draft, losing(), calm).block.some((i) => i.kind === 'lettersDropped')).toBe(
      false,
    )
    expect(point({ ...draft, acks: [item.key] }, losing())).toBeUndefined()
    expect(point(draft, facts)).toBeUndefined()
  })

  it('counts a guest who only signs a message of the guest book', () => {
    const writer = asGuestId('writer')
    const messages = new Map(facts.messages)
    messages.set(message, { ...facts.messages.get(message)!, guestId: writer })

    const item = point(draft, { ...facts, messages, guestsLosingLetters: new Set([writer]) })!

    expect(item.count).toBe(1)
    expect(item.pageId).toBeDefined()
  })

  it('counts no name when the book prints none', () => {
    const quiet: BookDraft = { ...draft, options: { ...draft.options, showAuthors: false } }
    expect(point(quiet, losing())!.count).toBe(2)
  })

  it('counts the host’s own caption by its words, and no caption the book leaves out', () => {
    const own = (text: string): BookDraft => ({
      ...draft,
      edits: { ...draft.edits, captions: { [id]: { mode: 'own', text } } },
    })
    const only: BookFacts = { ...facts, photos: losing().photos }
    expect(point(own('Le gâteau'), only)).toBeUndefined()
    expect(point(own('王秀英'), facts)!.count).toBe(1)
    expect(
      point({ ...draft, options: { ...draft.options, showCaptions: false } }, only),
    ).toBeUndefined()
  })

  it('says nothing of a guest whose words and photographs are not in the book', () => {
    const elsewhere: BookFacts = { ...facts, guestsLosingLetters: new Set([asGuestId('nobody')]) }
    expect(point(draft, elsewhere)).toBeUndefined()
  })
})
