import { describe, expect, it } from 'vitest'
// Vite's `?raw`, as tokens.contrast.test.ts does: the same files the bundle reads.
import TOKENS from './tokens.css?raw'
import BASE from './base.css?raw'
import PREVIEW from '../app/AmbiancePreview.module.css?raw'
import { ambianceBlock } from './testing/srgb'

/**
 * How the guest's ground photograph is framed on a phone (art review 12/12).
 *
 * `html::before` paints every ambiance's ground `cover`, so a screen narrower than the photograph's
 * own shape keeps a window of its width, and which window is `--ambiance-ground-position`. An upright
 * phone keeps about a third of a landscape ground, and the middle third cut Billet doux's envelope
 * at the screen's edge: half a beige slab with no seal. The rules are geometry, so they are checked
 * as geometry: the window each screen keeps, against where the envelope lies in the photograph.
 */

/** The ground photographs are 1600x1067 (`ambiances/*-ground-1600.webp`). */
const GROUND = { width: 1600, height: 1067 } as const

/** Where the envelope lies in `billetdoux-ground-1600.webp`, in its pixels (its corners, measured). */
const ENVELOPE = { left: 968, right: 1400 } as const

/** The declaration of `name` in a block of declarations. */
const declared = (block: string, name: string): string =>
  new RegExp(`${name}:\\s*([^;]*);`).exec(block)?.[1]?.trim() ?? ''

/** The horizontal anchor of a `background-position`, as a fraction (`center` is a half). */
const anchorX = (position: string): number => {
  const first = position.split(/\s+/)[0] ?? ''
  if (first === 'center') return 0.5
  if (first === 'left') return 0
  if (first === 'right') return 1
  const percent = /^(-?[\d.]+)%$/.exec(first)
  if (percent?.[1] === undefined) throw new Error(`not a horizontal anchor: ${position}`)
  return Number(percent[1]) / 100
}

/** The span of the photograph's width a `cover` ground shows on a screen, in its own pixels. */
const windowOf = (screen: { width: number; height: number }, anchor: number) => {
  const scale = Math.max(screen.width / GROUND.width, screen.height / GROUND.height)
  const shown = screen.width / scale
  const left = anchor * (GROUND.width - shown)
  return { left, right: left + shown }
}

const ROOT = /:root,\n\[data-event-ambiance='eventslide'\] \{([\s\S]*?)\n\}/.exec(TOKENS)?.[1] ?? ''

describe("the ground's window on a phone", () => {
  it('is the middle of the photograph unless an ambiance says otherwise, and the root draws no veil', () => {
    expect(declared(ROOT, '--ambiance-ground-position')).toBe('center')
    expect(declared(ROOT, '--ambiance-phone-veil')).toBe('none')
  })

  it('is where html::before anchors the ground, on every screen', () => {
    const rule = /html::before {([^}]*)}/.exec(BASE)?.[1] ?? ''
    expect(rule).toContain('var(--ambiance-ground) var(--ambiance-ground-position) / cover')
  })

  const billetdoux = anchorX(
    declared(ambianceBlock(TOKENS, 'billetdoux'), '--ambiance-ground-position'),
  )

  it.each([
    ['a small phone', 360, 640],
    ['a phone', 390, 844],
    ['a large phone', 430, 932],
    ['a tablet held upright', 768, 1024],
  ])("keeps Billet doux's envelope off %s (%dx%d)", (_what, width, height) => {
    const shown = windowOf({ width, height }, billetdoux)
    expect(shown.right).toBeLessThanOrEqual(ENVELOPE.left)
  })

  it.each([
    ['a tablet on its side', 1366, 1024],
    ['a laptop', 1440, 900],
  ])("shows Billet doux's whole envelope on %s (%dx%d)", (_what, width, height) => {
    const shown = windowOf({ width, height }, billetdoux)
    expect(shown.left).toBeLessThanOrEqual(ENVELOPE.left)
    expect(shown.right).toBeGreaterThanOrEqual(ENVELOPE.right)
  })
})

/**
 * Sortilège's middle third is all branches, and on a phone they ran dark across the name field and
 * its hint. A coat of the night is drawn over the band the text column holds, on a phone only.
 */
describe("Sortilège's veil on a phone", () => {
  const veil = declared(ambianceBlock(TOKENS, 'sortilege'), '--ambiance-phone-veil')

  /** The veil's stops, as [alpha, position in %]. */
  const stops = [...veil.matchAll(/\/\s*([\d.]+)\)\s+([\d.]+)%/g)].map(
    ([, alpha, at]) => [Number(alpha), Number(at)] as const,
  )

  it('is drawn under the grade and over the photograph, below 48rem only', () => {
    const phone = /@media \(max-width: 47\.99rem\) {\s*html::before {([^}]*)}/.exec(BASE)?.[1] ?? ''
    const layers = ['var(--ambiance-grade)', 'var(--ambiance-phone-veil)', 'var(--ambiance-ground)']
    const at = layers.map((layer) => phone.indexOf(layer))
    expect(at.every((index) => index >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    const everywhere = /html::before {([^}]*)}/.exec(BASE)?.[1] ?? ''
    expect(everywhere).not.toContain('--ambiance-phone-veil')
  })

  it('holds the band from a quarter to three quarters of the screen at four fifths of the night', () => {
    expect(stops.length).toBeGreaterThanOrEqual(4)
    const band = stops.filter(([, at]) => at >= 24 && at <= 76)
    expect(band.map(([, at]) => at)).toEqual([24, 76])
    for (const [alpha] of band) expect(alpha).toBeGreaterThanOrEqual(0.8)
  })

  it('leaves the lanterns above the band and the pumpkins below it as painted', () => {
    const [first, last] = [stops[0], stops.at(-1)]
    expect(first?.[0]).toBe(0)
    expect(first?.[1]).toBeGreaterThan(0)
    expect(last?.[0]).toBe(0)
    expect(last?.[1]).toBeLessThan(100)
  })
})

/**
 * The host's preview of the guest's page (`app/AmbiancePreview`) is a phone: it draws the ground as
 * `html::before` does below 48rem, or it shows the host a window and a veil the guests never see.
 */
describe("the host's phone preview", () => {
  /** The layers of a `background` shorthand, split on the commas outside parentheses. */
  const layersOf = (block: string): string[] => {
    const value = /background:\s*([^;]*);/.exec(block)?.[1] ?? ''
    const out: string[] = []
    let depth = 0
    let current = ''
    for (const char of value) {
      if (char === '(') depth += 1
      if (char === ')') depth -= 1
      if (char === ',' && depth === 0) {
        out.push(current.trim().replace(/\s+/g, ' '))
        current = ''
      } else current += char
    }
    out.push(current.trim().replace(/\s+/g, ' '))
    return out.filter((layer) => layer !== '')
  }

  it("paints the guest phone's layers, in their order, between the venue scrim and the base colour", () => {
    const phone = /@media \(max-width: 47\.99rem\) {\s*html::before {([^}]*)}/.exec(BASE)?.[1] ?? ''
    const preview = /\.phone {([^}]*)}/.exec(PREVIEW)?.[1] ?? ''
    const guest = layersOf(phone)
    expect(guest).toEqual([
      'var(--ambiance-grade)',
      'var(--ambiance-phone-veil)',
      'var(--ambiance-ground) var(--ambiance-ground-position) / cover no-repeat',
    ])
    expect(layersOf(preview)).toEqual([
      'var(--venue-scrim-layer, linear-gradient(transparent, transparent))',
      ...guest,
      'var(--surface-base)',
    ])
  })
})
