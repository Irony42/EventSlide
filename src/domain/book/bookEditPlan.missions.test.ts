import { describe, expect, it } from 'vitest'
import { asMissionId, type PhotoId } from '../shared/ids'
import { createDraft, factsOf, idOf, type BookDraft, type BookFacts } from './bookDraft'
import {
  applyBookEdit,
  draftViolations,
  recomputePlanSummary,
  repairDraft,
  type BookEdit,
} from './bookEditPlan'
import type { BookInput } from './bookInput'
import { recompose } from './bookRecompose'
import { pageCountOf } from './bookTemplates'
import { COUNTS, makePhoto, OPTIONS } from './testing/bookFixtures'

const A = asMissionId('a')
const B = asMissionId('b')

const album = (): BookInput => {
  const photos = [
    ...Array.from({ length: 24 }, (_, i) => makePhoto({ minute: i })),
    ...Array.from({ length: 5 }, (_, i) =>
      makePhoto({ minute: 30 + i, missionId: A, reactions: i }),
    ),
    ...Array.from({ length: 4 }, (_, i) => makePhoto({ minute: 60 + i, missionId: B })),
  ]
  return {
    photos,
    messages: [],
    counts: { ...COUNTS, photos: photos.length },
    missions: [
      { id: A, createdAt: new Date(1) },
      { id: B, createdAt: new Date(2) },
    ],
  }
}

const setup = () => {
  const input = album()
  const draft = createDraft(input, { ...OPTIONS, style: 'magazine', missions: true }, new Date(0))
  return { input, draft, facts: factsOf(input) }
}
const must = (draft: BookDraft, edit: BookEdit, facts: BookFacts) => {
  const result = applyBookEdit(draft, edit, facts)
  if (!result.ok) throw new Error(`refused: ${result.error.code}`)
  expect(draftViolations(result.value.draft, facts)).toEqual([])
  return result.value
}
const refused = (draft: BookDraft, edit: BookEdit, facts: BookFacts): string => {
  const result = applyBookEdit(draft, edit, facts)
  if (result.ok) throw new Error(`expected a refusal of ${edit.op}`)
  return result.error.code
}
const pairs = (draft: BookDraft): string[] =>
  draft.plan.pages.flatMap((p) =>
    p.template === 'missionOpen' || p.template === 'missionSheet'
      ? [`${p.template}:${p.missionId}`]
      : [],
  )
const openOf = (draft: BookDraft, mission: typeof A) =>
  draft.plan.pages.find((p) => p.template === 'missionOpen' && p.missionId === mission)!
const sheetOf = (draft: BookDraft, mission: typeof A) =>
  draft.plan.pages.find((p) => p.template === 'missionSheet' && p.missionId === mission)!

describe('the mission pages of a draft', () => {
  it('start as the plan made them, and break no rule', () => {
    const { draft, facts } = setup()
    expect(pairs(draft)).toEqual([
      'missionOpen:a',
      'missionSheet:a',
      'missionOpen:b',
      'missionSheet:b',
    ])
    expect(draftViolations(draft, facts)).toEqual([])
  })

  it('go together when the host takes the mission out, which is remembered, and come back with undo', () => {
    const { draft, facts } = setup()
    const done = must(draft, { op: 'deletePage', page: idOf(sheetOf(draft, A)) }, facts)
    expect(pairs(done.draft)).toEqual(['missionOpen:b', 'missionSheet:b'])
    expect(done.draft.edits.hiddenMissions).toEqual([A])
    const undone = must(done.draft, done.inverse, facts)
    expect(pairs(undone.draft)).toEqual(pairs(draft))
    expect(undone.draft.edits.hiddenMissions).toEqual([])
  })

  it('stay out of a new composition once the host took them out', () => {
    const { draft, facts, input } = setup()
    const done = must(draft, { op: 'deletePage', page: idOf(openOf(draft, A)) }, facts)
    const again = recompose(
      done.draft,
      { ...done.draft.options, selection: { kind: 'all' }, timeZone: 'UTC' },
      input,
    )
    expect(pairs(again.draft)).toEqual(['missionOpen:b', 'missionSheet:b'])
    expect(draftViolations(again.draft, factsOf(input))).toEqual([])
    expect(pageCountOf(again.draft.plan.pages) % 2).toBe(0)
  })

  it('can be put back, in the order the missions were made', () => {
    const { draft, facts } = setup()
    const out = must(draft, { op: 'deletePage', page: idOf(openOf(draft, A)) }, facts)
    const back = must(out.draft, { op: 'restoreMission', missionId: A }, facts)
    expect(pairs(back.draft)).toEqual(pairs(draft))
    expect(back.draft.edits.hiddenMissions).toEqual([])
    expect(refused(back.draft, { op: 'restoreMission', missionId: A }, facts)).toBe(
      'book.editInvalid',
    )
  })

  it('open on an even page and keep the book even, whichever pair goes', () => {
    const { draft, facts } = setup()
    for (const mission of [A, B]) {
      const out = must(draft, { op: 'deletePage', page: idOf(openOf(draft, mission)) }, facts)
      expect(pageCountOf(out.draft.plan.pages) % 2).toBe(0)
      for (const chapter of out.draft.plan.missionChapters ?? [])
        expect(chapter.firstPage % 2).toBe(0)
    }
  })

  it('swap an answer for another answer of the same mission only', () => {
    const { draft, facts } = setup()
    const sheet = sheetOf(draft, A)
    const stranger = [...facts.missions.get(B)!.answers][0]!
    expect(
      refused(draft, { op: 'replacePhoto', page: idOf(sheet), slot: 0, photoId: stranger }, facts),
    ).toBe('book.editInvalid')
    expect(
      refused(
        draft,
        { op: 'replacePhoto', page: idOf(sheet), slot: 0, photoId: sheet.slots[1]!.photoId },
        facts,
      ),
    ).toBe('book.editInvalid')
  })

  it('never show the photograph of the opening on the sheet by an exchange', () => {
    const { draft, facts } = setup()
    const head = openOf(draft, A).slots[0]!.photoId
    expect(
      refused(
        draft,
        { op: 'replacePhoto', page: idOf(sheetOf(draft, A)), slot: 0, photoId: head },
        facts,
      ),
    ).toBe('book.editInvalid')
  })

  it('swap the two photographs when the opening takes one of the sheet, and undo it', () => {
    const { draft, facts } = setup()
    const head = openOf(draft, A).slots[0]!.photoId
    const taken = sheetOf(draft, A).slots[1]!.photoId
    const done = must(
      draft,
      { op: 'replacePhoto', page: idOf(openOf(draft, A)), slot: 0, photoId: taken },
      facts,
    )
    expect(openOf(done.draft, A).slots[0]!.photoId).toBe(taken)
    expect(sheetOf(done.draft, A).slots[1]!.photoId).toBe(head)
    const undone = must(done.draft, done.inverse, facts)
    expect(undone.draft.plan.pages).toEqual(draft.plan.pages)
  })

  it('change the opening alone when the sheet already repeats it', () => {
    const { draft, facts } = setup()
    const head = openOf(draft, A).slots[0]!
    const old: BookDraft = {
      ...draft,
      plan: {
        ...draft.plan,
        pages: draft.plan.pages.map((p) =>
          p === sheetOf(draft, A) ? { ...p, slots: [head, ...p.slots] } : p,
        ),
      },
    }
    const taken = sheetOf(old, A).slots[2]!.photoId
    const done = must(
      old,
      { op: 'replacePhoto', page: idOf(openOf(old, A)), slot: 0, photoId: taken },
      facts,
    )
    expect(openOf(done.draft, A).slots[0]!.photoId).toBe(taken)
    expect(sheetOf(done.draft, A).slots).toEqual(sheetOf(old, A).slots)
  })

  it('leave a stored sheet that repeats its opening as it was', () => {
    const { draft, facts } = setup()
    const head = openOf(draft, A).slots[0]!
    const old: BookDraft = {
      ...draft,
      plan: {
        ...draft.plan,
        pages: draft.plan.pages.map((p) =>
          p === sheetOf(draft, A) ? { ...p, slots: [head, ...p.slots] } : p,
        ),
      },
    }
    expect(draftViolations(old, facts)).toEqual([])
    expect(repairDraft(old, facts).plan.pages).toEqual(old.plan.pages)
  })

  it('keep the pair of three answers or more when the sheet alone would hold two', () => {
    const { draft, facts } = setup()
    const head = openOf(draft, B).slots[0]!.photoId
    const [first] = sheetOf(draft, B).slots
    const out = must(draft, { op: 'removePhoto', photoId: first!.photoId }, facts)
    expect(openOf(out.draft, B).slots[0]!.photoId).toBe(head)
    const sheet = sheetOf(out.draft, B).slots.map((slot) => slot.photoId)
    expect(sheet).toHaveLength(3)
    expect(sheet).toContain(head)
    const stamps = sheet.map((id) => facts.photos.get(id)!.createdAt.getTime())
    expect(stamps).toEqual([...stamps].sort((a, b) => a - b))
    expect(out.draft.plan.missionChapters!.find((c) => c.missionId === B)!.answers).toBe(3)
  })

  it('take an answer the sheet left out in place of one it shows', () => {
    const photos = Array.from({ length: 15 }, (_, i) =>
      makePhoto({ minute: 10 + i, missionId: A, reactions: i < 2 ? 0 : 1 }),
    )
    const input: BookInput = {
      photos: [...Array.from({ length: 6 }, (_, i) => makePhoto({ minute: i })), ...photos],
      messages: [],
      counts: COUNTS,
      missions: [{ id: A, createdAt: new Date(1) }],
    }
    const draft = createDraft(input, { ...OPTIONS, missions: true }, new Date(0))
    const facts = factsOf(input)
    const sheet = sheetOf(draft, A)
    expect(sheet.slots).toHaveLength(12)
    const left = photos.map((p) => p.id).find((id) => !sheet.slots.some((s) => s.photoId === id))!
    const done = must(
      draft,
      { op: 'replacePhoto', page: idOf(sheet), slot: 3, photoId: left },
      facts,
    )
    expect(sheetOf(done.draft, A).slots[3]!.photoId).toBe(left)
    // One the host took out of the book is not offered again.
    const out = must(done.draft, { op: 'removePhoto', photoId: photos[5]!.id }, facts)
    expect(
      refused(
        out.draft,
        { op: 'replacePhoto', page: idOf(sheetOf(out.draft, A)), slot: 0, photoId: photos[5]!.id },
        facts,
      ),
    ).toBe('book.editInvalid')
  })

  it('lose a photograph the host took out, and the pair with it when fewer than three are left', () => {
    const { draft, facts } = setup()
    const [first, second] = sheetOf(draft, B).slots.map((slot) => slot.photoId) as [
      PhotoId,
      PhotoId,
    ]
    const one = must(draft, { op: 'removePhoto', photoId: first }, facts)
    expect(sheetOf(one.draft, B).slots).toHaveLength(3)
    const two = must(one.draft, { op: 'removePhoto', photoId: second }, facts)
    expect(pairs(two.draft)).toEqual(['missionOpen:a', 'missionSheet:a'])
    // Taking it out is not the host's choice to hide the mission: it comes back with the photographs.
    expect(two.draft.edits.hiddenMissions).toEqual([])
  })

  it('give the opening the sheet’s best answer when its own photograph leaves, and take it off the sheet', () => {
    const { draft, facts } = setup()
    const head = openOf(draft, A).slots[0]!.photoId
    const out = must(draft, { op: 'removePhoto', photoId: head }, facts)
    const next = openOf(out.draft, A).slots[0]!.photoId
    expect(next).not.toBe(head)
    expect(sheetOf(draft, A).slots.map((slot) => slot.photoId)).toContain(next)
    expect(sheetOf(out.draft, A).slots).toHaveLength(3)
    expect(sheetOf(out.draft, A).slots.map((slot) => slot.photoId)).not.toContain(next)
  })

  it('open on the oldest of answers loved alike, and keep it on a sheet that would hold two without it', () => {
    const { draft, facts } = setup()
    const head = openOf(draft, B).slots[0]!.photoId
    const left = sheetOf(draft, B).slots.map((slot) => slot.photoId)
    const out = must(draft, { op: 'removePhoto', photoId: head }, facts)
    expect(openOf(out.draft, B).slots[0]!.photoId).toBe(left[0])
    expect(sheetOf(out.draft, B).slots.map((slot) => slot.photoId)).toEqual(left)
  })

  it('keep one opening, the first, when a stored draft has two for a mission', () => {
    const { draft, facts } = setup()
    const first = openOf(draft, A)
    const second = { ...first, id: 'again', slots: [sheetOf(draft, A).slots[0]!] }
    const pages = draft.plan.pages.flatMap((p) => (p === first ? [p, second] : [p]))
    const repaired = repairDraft({ ...draft, plan: { ...draft.plan, pages } }, facts)
    const openings = repaired.plan.pages.filter(
      (p) => p.template === 'missionOpen' && p.missionId === A,
    )
    expect(openings.map((p) => p.slots)).toEqual([first.slots])
  })

  it('count the answers the sheet does not show, and none the host took out', () => {
    const { draft, facts } = setup()
    expect(draft.plan.missionChapters!.find((c) => c.missionId === A)!.answers).toBe(5)
    const [first] = sheetOf(draft, A).slots
    const out = must(draft, { op: 'removePhoto', photoId: first!.photoId }, facts)
    expect(out.draft.plan.missionChapters!.find((c) => c.missionId === A)!.answers).toBe(4)
  })

  it('disappear when the mission is no longer published (deleted, or unfiled), without a word of error', () => {
    const { draft, facts } = setup()
    const without: BookFacts = {
      ...facts,
      missions: new Map([...facts.missions].filter(([id]) => id !== A)),
    }
    const repaired = repairDraft(draft, without)
    expect(pairs(repaired)).toEqual(['missionOpen:b', 'missionSheet:b'])
    expect(draftViolations(repaired, without)).toEqual([])
  })

  it('forget the hidden mission that no longer exists', () => {
    const { draft, facts } = setup()
    const out = must(draft, { op: 'deletePage', page: idOf(openOf(draft, A)) }, facts)
    const without: BookFacts = {
      ...facts,
      missions: new Map([...facts.missions].filter(([id]) => id !== A)),
    }
    expect(repairDraft(out.draft, without).edits.hiddenMissions).toEqual([])
  })

  it('drop an answer that was erased with its guest, from the sheet, the opening and the count', () => {
    const { draft, facts } = setup()
    const erased = openOf(draft, A).slots[0]!.photoId
    const gone: BookFacts = {
      ...facts,
      photos: new Map([...facts.photos].filter(([id]) => id !== erased)),
    }
    const repaired = repairDraft(draft, gone)
    const ids = repaired.plan.pages.flatMap((p) => p.slots.map((slot) => slot.photoId))
    expect(ids).not.toContain(erased)
    expect(draftViolations(repaired, gone)).toEqual([])
  })

  it('refuse a page that names no mission, or a sheet that is not an answer', () => {
    const { draft, facts } = setup()
    const pages = draft.plan.pages.map((p) =>
      p.template === 'missionSheet' && p.missionId === A
        ? { ...p, slots: [...p.slots, { photoId: facts.missions.get(B)!.answers[0]! }] }
        : p,
    )
    expect(draftViolations({ ...draft, plan: { ...draft.plan, pages } }, facts)).toContain(
      'mission.answer',
    )
    const single = draft.plan.pages.filter(
      (p) => p.template !== 'missionSheet' || p.missionId !== B,
    )
    expect(draftViolations({ ...draft, plan: { ...draft.plan, pages: single } }, facts)).toContain(
      'mission.pair',
    )
  })

  it('stay on a change of style alone', () => {
    const { draft, input } = setup()
    const next = { ...draft.options, style: 'souvenir' as const }
    const out = recompose(draft, next, input)
    expect(out.report.planKept).toBe(true)
    expect(pairs(out.draft)).toEqual(pairs(draft))
  })

  it('go with the option: unticked, a new composition has none', () => {
    const { draft, input } = setup()
    const out = recompose(draft, { ...draft.options, missions: false }, input)
    expect(pairs(out.draft)).toEqual([])
    expect(pageCountOf(out.draft.plan.pages) % 2).toBe(0)
  })
})

describe('the mission pages of a damaged or odd draft', () => {
  const withPages = (
    draft: BookDraft,
    change: (pages: BookDraft['plan']['pages']) => BookDraft['plan']['pages'],
  ): BookDraft => ({
    ...draft,
    plan: { ...draft.plan, pages: change(draft.plan.pages) },
  })

  it('names what is wrong with a page that has no mission, no answers, a repeated photograph, two heads, or a second opening', () => {
    const { draft, facts } = setup()
    const open = openOf(draft, A)
    const photo = open.slots[0]!
    const broken = withPages(draft, (pages) =>
      pages.map((p) => {
        if (p === open) return { ...p, slots: [photo, photo], missionId: undefined }
        return p
      }),
    )
    const found = draftViolations(broken, facts)
    expect(found).toEqual(
      expect.arrayContaining(['mission.unknown', 'mission.twice', 'mission.head']),
    )
    const twice = withPages(draft, (pages) => {
      const at = pages.indexOf(openOf(draft, A))
      return [...pages.slice(0, at + 2), ...pages.slice(at, at + 2), ...pages.slice(at + 2)]
    })
    expect(draftViolations(twice, facts)).toContain('mission.once')
  })

  it('refuses an opening on an odd page, and a sheet with too few answers', () => {
    const { draft, facts } = setup()
    const odd = withPages(draft, (pages) => {
      const at = pages.indexOf(openOf(draft, A))
      return [
        ...pages.slice(0, at),
        { id: 'pad', template: 'blank' as const, slots: [] },
        ...pages.slice(at),
      ]
    })
    expect(draftViolations(odd, facts)).toContain('parity.mission')
    const thin = withPages(draft, (pages) =>
      pages.map((p) => (p === sheetOf(draft, A) ? { ...p, slots: p.slots.slice(0, 2) } : p)),
    )
    expect(draftViolations(thin, facts)).toContain('mission.sheet')
  })

  it('drops a mission page that names no mission when the draft is repaired', () => {
    const { draft, facts } = setup()
    const nameless = withPages(draft, (pages) =>
      pages.map((p) => (p === openOf(draft, A) ? { ...p, missionId: undefined } : p)),
    )
    const repaired = repairDraft(nameless, facts)
    expect(draftViolations(repaired, facts)).toEqual([])
    expect(pairs(repaired)).toEqual(['missionOpen:b', 'missionSheet:b'])
  })

  it('counts a mission the facts no longer know as the photographs its opening holds', () => {
    const { draft, facts } = setup()
    const without: BookFacts = { ...facts, missions: new Map() }
    const plan = recomputePlanSummary(draft.plan, without, false)
    expect(plan.missionChapters!.map((c) => c.answers)).toEqual([1, 1])
  })

  it('refuses to swap into a place the sheet does not have', () => {
    const { draft, facts } = setup()
    const sheet = sheetOf(draft, A)
    const free = [...facts.missions.get(A)!.answers][0]!
    expect(
      refused(draft, { op: 'replacePhoto', page: idOf(sheet), slot: 99, photoId: free }, facts),
    ).toBe('book.editInvalid')
  })

  it('puts the last mission back at the end of the chapter, and does not restore one with too few answers or a seventh', () => {
    const { draft, facts } = setup()
    const out = must(draft, { op: 'deletePage', page: idOf(openOf(draft, B)) }, facts)
    const back = must(out.draft, { op: 'restoreMission', missionId: B }, facts)
    expect(pairs(back.draft)).toEqual(pairs(draft))
    const thin: BookFacts = {
      ...facts,
      missions: new Map([
        ...facts.missions,
        [B, { ...facts.missions.get(B)!, answers: facts.missions.get(B)!.answers.slice(0, 2) }],
      ]),
    }
    expect(refused(out.draft, { op: 'restoreMission', missionId: B }, thin)).toBe(
      'book.editInvalid',
    )
  })
})

describe('the opener and the cover', () => {
  it('takes for the opener only an answer the sheet shows', () => {
    const photos = Array.from({ length: 14 }, (_, i) =>
      makePhoto({ minute: 10 + i, missionId: A, reactions: i < 2 ? 0 : 1 }),
    )
    const input: BookInput = {
      photos: [...Array.from({ length: 6 }, (_, i) => makePhoto({ minute: i })), ...photos],
      messages: [],
      counts: COUNTS,
      missions: [{ id: A, createdAt: new Date(1) }],
    }
    const draft = createDraft(input, { ...OPTIONS, missions: true }, new Date(0))
    const facts = factsOf(input)
    const onSheet = new Set(sheetOf(draft, A).slots.map((s) => s.photoId))
    const left = photos.map((p) => p.id).find((id) => !onSheet.has(id))!
    expect(
      refused(
        draft,
        { op: 'replacePhoto', page: idOf(openOf(draft, A)), slot: 0, photoId: left },
        facts,
      ),
    ).toBe('book.editInvalid')
    const shown = sheetOf(draft, A).slots[5]!.photoId
    const done = must(
      draft,
      { op: 'replacePhoto', page: idOf(openOf(draft, A)), slot: 0, photoId: shown },
      facts,
    )
    expect(openOf(done.draft, A).slots[0]!.photoId).toBe(shown)
  })
})

describe('a seventh mission', () => {
  it('has no pair to put back when six stand, and is not left hidden', () => {
    const ids = Array.from({ length: 7 }, (_, i) => asMissionId(`m${i}`))
    const photos = [
      ...Array.from({ length: 6 }, (_, i) => makePhoto({ minute: i })),
      ...ids.flatMap((id, k) =>
        Array.from({ length: 3 }, (_, i) => makePhoto({ minute: 100 + k * 10 + i, missionId: id })),
      ),
    ]
    const input: BookInput = {
      photos,
      messages: [],
      counts: { ...COUNTS, photos: photos.length },
      missions: ids.map((id, k) => ({ id, createdAt: new Date(k + 1) })),
    }
    const made = createDraft(input, { ...OPTIONS, missions: true }, new Date(0))
    const facts = factsOf(input)
    expect(made.plan.missionChapters).toHaveLength(6)
    const seventh = ids[6]!
    const draft = { ...made, edits: { ...made.edits, hiddenMissions: [seventh] } }
    expect(refused(draft, { op: 'restoreMission', missionId: seventh }, facts)).toBe(
      'book.editInvalid',
    )
  })
})

describe('endpapers and missions in one book', () => {
  it('keeps both rules: two leaves at each end, each mission opener on an even page, the total even, no violation', () => {
    const input = album()
    const draft = createDraft(
      input,
      { ...OPTIONS, style: 'magazine', missions: true, endpapers: 'colour' },
      new Date(0),
    )
    const facts = factsOf(input)
    const list = draft.plan.pages.map((p) => p.template)
    expect(list.slice(0, 2)).toEqual(['endpaper', 'endpaper'])
    expect(list.slice(-2)).toEqual(['endpaper', 'endpaper'])
    expect(list.filter((t) => t === 'endpaper')).toHaveLength(4)
    expect(pairs(draft)).toHaveLength(4)
    for (const chapter of draft.plan.missionChapters ?? []) expect(chapter.firstPage % 2).toBe(0)
    expect(pageCountOf(draft.plan.pages) % 2).toBe(0)
    expect(draftViolations(draft, facts)).toEqual([])
    // Taking a mission out and putting it back keeps all of it.
    const out = must(draft, { op: 'deletePage', page: idOf(openOf(draft, A)) }, facts)
    expect(out.draft.plan.pages.filter((p) => p.template === 'endpaper')).toHaveLength(4)
    const back = must(out.draft, { op: 'restoreMission', missionId: A }, facts)
    expect(pairs(back.draft)).toEqual(pairs(draft))
    expect(pageCountOf(back.draft.plan.pages) % 2).toBe(0)
  })
})

describe('missions, the curve of the evening and the endpapers together (spec 49)', () => {
  const input = album()
  const draft = createDraft(
    input,
    { ...OPTIONS, style: 'magazine', missions: true, timeline: true, endpapers: 'colour' },
    new Date(0),
  )
  const facts = factsOf(input)
  const names = draft.plan.pages.map((p) => p.template)

  it('keeps every rule, an even total, and the endpapers outermost', () => {
    expect(draftViolations(draft, facts)).toEqual([])
    expect(pageCountOf(draft.plan.pages) % 2).toBe(0)
    expect(names.slice(0, 2)).toEqual(['endpaper', 'endpaper'])
    expect(names.slice(-2)).toEqual(['endpaper', 'endpaper'])
  })

  it('has the missions after the chapters and the curve after the guest book, before the end', () => {
    const open = names.indexOf('missionOpen')
    const curve = names.indexOf('timeline')
    expect(open).toBeGreaterThan(-1)
    expect(curve).toBeGreaterThan(-1)
    expect(curve).toBeGreaterThan(open)
    expect(curve).toBeLessThan(names.indexOf('end'))
  })

  it('still holds when the host takes a photograph out', () => {
    const photo = draft.plan.pages.find(
      (p) => p.slots.length >= 2 && p.chapter === undefined && p.missionId === undefined,
    )!.slots[0]!.photoId
    const out = must(draft, { op: 'removePhoto', photoId: photo }, facts)
    expect(pageCountOf(out.draft.plan.pages) % 2).toBe(0)
    expect(out.draft.plan.pages.some((p) => p.template === 'timeline')).toBe(true)
  })
})
