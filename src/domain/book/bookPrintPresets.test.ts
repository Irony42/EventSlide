import { describe, expect, it } from 'vitest'
import { asPhotoId } from '../shared/ids'
import type { PlanPage } from './bookPlan'
import { planForPrint, PRINT_TRIM_MM, unsafePhotoSlots } from './bookPrint'
import {
  BOOK_PRINT_PRESETS,
  PRINT_BINDING_MM_MAX,
  PRINT_PRESETS,
  coverSheetMm,
  isPrintPreset,
  printPresetOf,
  spineMm,
} from './bookPrintPresets'
import { BOOK_STYLE_DEFS } from './bookStyles'
import { BOOK_TEMPLATES, pageCountOf, type TemplateId } from './bookTemplates'
import { BOOK_STYLES } from './bookOptionsV2'

const page = (template: TemplateId): PlanPage => ({ template, slots: [] })
const wideAt = (id: string): PlanPage => ({
  template: 'wide',
  slots: [{ photoId: asPhotoId(id) }],
  chapter: 0,
})
const ending = [page('thanks'), page('end')]

describe('the printer presets table (spec 48, A5)', () => {
  it('has the four presets, each keyed by its own id', () => {
    expect([...BOOK_PRINT_PRESETS]).toEqual(['standard', 'glued', 'layflat', 'noBleed'])
    for (const id of BOOK_PRINT_PRESETS) expect(PRINT_PRESETS[id].id).toBe(id)
  })

  it('keeps every binding margin within what the shared templates can honour, and a bleed of 0 or 3 mm', () => {
    for (const preset of Object.values(PRINT_PRESETS)) {
      expect(preset.bindingMm).toBeLessThanOrEqual(PRINT_BINDING_MM_MAX)
      expect([0, 3]).toContain(preset.bleedMm)
    }
  })

  it('has one layflat preset only, and a spine thickness exactly for the presets whose cover is one sheet', () => {
    expect(Object.values(PRINT_PRESETS).filter((p) => p.layflat)).toHaveLength(1)
    for (const preset of Object.values(PRINT_PRESETS)) {
      expect(preset.leafMm !== null).toBe(preset.cover === 'spread')
    }
  })

  it('makes `standard` what was always made: 3 mm of bleed, two cover pages, 15 mm, no double page', () => {
    expect(PRINT_PRESETS.standard).toMatchObject({
      bleedMm: 3,
      cover: 'pages',
      bindingMm: 15,
      layflat: false,
    })
  })

  it('reads an absent choice as standard', () => {
    expect(printPresetOf({})).toBe(PRINT_PRESETS.standard)
    expect(printPresetOf({ printPreset: 'layflat' })).toBe(PRINT_PRESETS.layflat)
  })

  it('knows its own ids', () => {
    expect(isPrintPreset('glued')).toBe(true)
    expect(isPrintPreset('rigid')).toBe(false)
    expect(isPrintPreset(3)).toBe(false)
  })
})

describe('spineMm', () => {
  it('is nothing for a cover in two pages', () => {
    expect(spineMm(64, PRINT_PRESETS.standard)).toBe(0)
    expect(spineMm(64, PRINT_PRESETS.noBleed)).toBe(0)
  })

  it('counts half the pages as leaves of the paper, rounded up to the half millimetre', () => {
    // 24 pages = 12 leaves × 0.15 = 1.8 mm → 2
    expect(spineMm(24, PRINT_PRESETS.glued)).toBe(2)
    // 64 pages = 32 leaves × 0.32 = 10.24 → 10.5
    expect(spineMm(64, PRINT_PRESETS.layflat)).toBe(10.5)
    // 200 pages layflat: 100 × 0.32 = 32 exactly, not 32.5
    expect(spineMm(200, PRINT_PRESETS.layflat)).toBe(32)
  })

  it('reads an odd count as the even one above, and never rounds an exact half down or up past itself', () => {
    expect(spineMm(25, PRINT_PRESETS.layflat)).toBe(spineMm(26, PRINT_PRESETS.layflat))
    // 40 pages glued: 20 × 0.15 = 3, which floating point writes 3.0000000000000004: still 3
    expect(spineMm(40, PRINT_PRESETS.glued)).toBe(3)
  })

  it('grows with the paper', () => {
    expect(spineMm(100, PRINT_PRESETS.layflat)).toBeGreaterThan(spineMm(100, PRINT_PRESETS.glued))
  })
})

describe('coverSheetMm', () => {
  it('is two covers, the spine and the bleed on a sheet for a spread', () => {
    const sheet = coverSheetMm(64, PRINT_PRESETS.glued, PRINT_TRIM_MM)
    expect(sheet.spine).toBe(5)
    expect(sheet.width).toBe(2 * 210 + 5 + 2 * 3)
    expect(sheet.height).toBe(216)
  })

  it('is one page of the cut size, with no bleed, for noBleed', () => {
    expect(coverSheetMm(64, PRINT_PRESETS.noBleed, PRINT_TRIM_MM)).toEqual({
      width: 210,
      height: 210,
      spine: 0,
    })
  })
})

describe('planForPrint with a preset', () => {
  const SIZES = new Map([['sq', { width: 1000, height: 1000 }]])
  const pages = [page('title'), page('stats'), wideAt('sq'), ...ending]
  const WIDE_STYLES = BOOK_STYLES.filter((style) => BOOK_STYLE_DEFS[style].wide)

  it('has a style that draws a double page, or the layflat tests are vacuous', () => {
    expect(WIDE_STYLES.length).toBeGreaterThan(0)
  })

  it.each(WIDE_STYLES)(
    'keeps the double page of %s in a layflat book, with the same page count',
    (style) => {
      const kept = planForPrint(pages, style, SIZES, PRINT_PRESETS.layflat)
      const split = planForPrint(pages, style, SIZES, PRINT_PRESETS.glued)
      if (kept.kind !== 'ready' || split.kind !== 'ready')
        throw new Error('expected a printer version')
      expect(kept.pages.filter((p) => p.template === 'wide')).toHaveLength(1)
      expect(split.pages.some((p) => p.template === 'wide')).toBe(false)
      expect(pageCountOf(kept.pages)).toBe(pageCountOf(split.pages))
    },
  )

  it('splits the double page of a style that draws none, even when layflat', () => {
    const style = BOOK_STYLES.find((s) => !BOOK_STYLE_DEFS[s].wide)
    if (style === undefined) return
    const plan = planForPrint(pages, style, SIZES, PRINT_PRESETS.layflat)
    if (plan.kind !== 'ready') throw new Error('expected a printer version')
    expect(plan.pages.some((p) => p.template === 'wide')).toBe(false)
  })

  it('splits the double page for every other preset (the default included)', () => {
    for (const preset of [PRINT_PRESETS.standard, PRINT_PRESETS.glued, PRINT_PRESETS.noBleed]) {
      const plan = planForPrint(pages, 'magazine', SIZES, preset)
      if (plan.kind !== 'ready') throw new Error('expected a printer version')
      expect(plan.pages.some((p) => p.template === 'wide')).toBe(false)
    }
    const byDefault = planForPrint(pages, 'magazine', SIZES)
    expect(byDefault).toEqual(planForPrint(pages, 'magazine', SIZES, PRINT_PRESETS.standard))
  })
})

describe('unsafePhotoSlots with a binding margin', () => {
  const templates = Object.keys(BOOK_TEMPLATES) as TemplateId[]

  it('reads the margin it is given, and 15 mm when it is given none', () => {
    for (const template of templates) {
      expect(unsafePhotoSlots(template)).toEqual(unsafePhotoSlots(template, 15))
      expect(unsafePhotoSlots(template, 0)).toEqual([])
    }
  })

  it('flags more slots under a wider margin', () => {
    const more = templates.filter(
      (t) => unsafePhotoSlots(t, 40).length > unsafePhotoSlots(t, 15).length,
    )
    expect(more.length).toBeGreaterThan(0)
    for (const template of templates) {
      expect(unsafePhotoSlots(template, 15).length).toBeLessThanOrEqual(
        unsafePhotoSlots(template, 40).length,
      )
    }
  })
})
