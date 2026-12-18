import { describe, expect, it } from 'vitest'
import { album, drawAll, renderInputOf } from '../testing/renderFixtures'
import { stickerTilt } from './collection'

/** Collection (spec 46, B3): real numbers, holes, the series opener and the tally. */

const SETUP = async (emptyCases: boolean) =>
  renderInputOf({
    photos: album(100),
    options: { style: 'collection', selection: { kind: 'best', target: 60 }, emptyCases },
    author: 'Léa',
  })

describe('Collection', () => {
  it('prints the real number of every sticker, with a hole where the selection kept nothing', async () => {
    const input = await SETUP(false)
    const pages = await drawAll(input, { strict: true })
    const printed = new Set(pages.flatMap((p) => p.trace.map((t) => t.text)).filter((t) => /^\d{3}$/.test(t)))
    const kept = input.plan.pages.flatMap((p) => p.slots.map((s) => String(input.numbers.photoNumbers[s.photoId]).padStart(3, '0')))
    for (const number of new Set(kept)) expect(printed.has(number), number).toBe(true)
    // 100 photographs, 60 kept: some numbers are never printed.
    expect(Math.max(...Object.values(input.numbers.photoNumbers))).toBe(100)
    expect(printed.size).toBeLessThan(100)
  })

  it('draws an empty case with its number and "non retenue" only for the photographs the selection left out', async () => {
    const input = await SETUP(true)
    const pages = await drawAll(input, { strict: true })
    const empties = input.plan.pages.flatMap((p) => p.empties ?? [])
    expect(empties.length).toBeGreaterThan(0)
    const cases = pages.flatMap((p) => p.ornaments.filter((o) => o.kind === 'empty'))
    expect(cases).toHaveLength(empties.length)
    const words = pages.flatMap((p) => p.trace.filter((t) => t.text === 'non retenue'))
    expect(words).toHaveLength(empties.length)

    const off = await drawAll(await SETUP(false), { strict: true })
    expect(off.flatMap((p) => p.ornaments).some((o) => o.kind === 'empty')).toBe(false)
  })

  it('closes on the tally of what is stuck, "n / n" without holes and "n / total" with them', async () => {
    const without = await drawAll(await SETUP(false), { strict: true })
    const kept = (await SETUP(false)).plan.selectedCount
    expect(without.find((p) => p.name.endsWith(':thanks'))!.trace.some((t) => t.text === `${kept} / ${kept}`)).toBe(true)
    const holed = await SETUP(true)
    const shown = kept + holed.plan.pages.reduce((n, p) => n + (p.empties?.length ?? 0), 0)
    expect(shown).toBeGreaterThan(kept)
    const withHoles = await drawAll(holed, { strict: true })
    expect(withHoles.find((p) => p.name.endsWith(':thanks'))!.trace.some((t) => t.text === `${kept} / ${shown}`)).toBe(true)
  })

  it('prints the tally beside the bar, never over it, so the partly filled bar leaves it readable', async () => {
    const pages = await drawAll(await SETUP(true), { strict: true })
    const page = pages.find((p) => p.name.endsWith(':thanks'))!
    const track = page.ornaments.find((o) => o.kind === 'track')!
    const tally = page.trace.find((t) => /^\d+ \/ \d+$/.test(t.text))!
    expect(tally.x).toBeGreaterThanOrEqual(track.x + track.w)
  })

  it('puts the first name and the hour of the cover photograph on the cover sticker', async () => {
    const input = await SETUP(false)
    const pages = await drawAll(input, { strict: true })
    const cover = pages[0]!
    expect(cover.trace.some((t) => t.text.includes('Léa') && /\d{2}:\d{2}/.test(t.text))).toBe(true)
  })

  it('tells the truth on the tally: what is stuck out of what the book shows, empty cases included', async () => {
    const input = await renderInputOf({
      photos: album(400),
      options: { style: 'collection', selection: { kind: 'best', target: 60 }, emptyCases: true },
      author: 'Léa',
    })
    const shown = input.plan.selectedCount + input.plan.pages.reduce((n, p) => n + (p.empties?.length ?? 0), 0)
    const pages = await drawAll(input, { strict: true })
    expect(pages.find((p) => p.name.endsWith(':thanks'))!.trace.some((t) => t.text === `${input.plan.selectedCount} / ${shown}`)).toBe(true)
    // A page of empty cases alone is drawn like any other.
    expect(input.plan.pages.some((p) => p.template === 'sticker6' && p.slots.length === 0)).toBe(true)
  })

  it('opens a series with its number and name, and tilts a sticker by less than 1.2 degrees', async () => {
    const input = await SETUP(false)
    expect(input.plan.chapters.length).toBeGreaterThanOrEqual(2)
    const pages = await drawAll(input, { strict: true })
    const series = pages.find((p) => p.name.endsWith(':chapter'))!
    expect(series.trace.some((t) => t.text.startsWith('Série 1'))).toBe(true)
    for (const id of ['p00001', 'p00002', 'x', 'une photo']) expect(Math.abs(stickerTilt(id))).toBeLessThanOrEqual(1.2)
  })
})
