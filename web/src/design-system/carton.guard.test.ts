import { describe, expect, it } from 'vitest'
import TOKENS from './tokens.css?raw'
import { ambianceBlock } from './testing/srgb'

/**
 * The carton's face follows the ambiance, and its sizes are held to the places that can read them
 * (spec 42, ADR 0024) — the source, read.
 *
 * Three rules, each one that a stylesheet cannot say for itself:
 *
 * - **The face is the ambiance's own and nothing else's.** Each named ambiance restates
 *   `--font-carton`, `--font-carton-weight` and `--font-carton-italic` literally, equal to its own
 *   display face and weight, so that the host's "Polices" setting (`[data-event-fonts]`, which moves
 *   `--font-display`) cannot move the carton. The root and Sur mesure keep Instrument Serif: the
 *   root's display face is the sans, and Sur mesure's blocks hold exactly four properties.
 * - **No Poiret One under `--text-lg`.** Its hairlines vanish in a small size, so a rule that sets
 *   the carton's face sets a size of `--text-lg` or more.
 * - **`cqi` needs a container.** A stylesheet that reads `--text-carton-*` declares
 *   `container-type: inline-size`, or says whose container it reads.
 *
 * Read as text rather than imported, for the reason `classNames.guard.test.ts` is.
 */

const valueIn = (css: string, property: string): string | undefined =>
  new RegExp(`(?:^|[;{\\s])${property}:\\s*([^;]+);`).exec(css)?.[1]?.trim()

const ROOT_BLOCK =
  /:root,\n\[data-event-ambiance='eventslide'\] \{[\s\S]*?\n\}/.exec(TOKENS)?.[0] ?? ''

const INSTRUMENT = "'Instrument Serif', ui-serif, Georgia, serif"
const PLAYFAIR = "'Playfair Display', ui-serif, Georgia, serif"
const FRAUNCES = "'Fraunces', ui-serif, Georgia, serif"

/** The italic each ambiance ships: Poiret One has none, Bricolage's heavy italic is synthesised. */
const ITALIC = {
  guinguette: INSTRUMENT,
  riviera: PLAYFAIR,
  champs: FRAUNCES,
  bivouac: INSTRUMENT,
  cabaret: PLAYFAIR,
  noces: INSTRUMENT,
} as const

const NAMED = Object.keys(ITALIC) as readonly (keyof typeof ITALIC)[]

describe('the carton’s face in tokens.css', () => {
  it('has a root block to read', () => {
    expect(ROOT_BLOCK).toContain('--font-display:')
  })

  it('is Instrument Serif at the root, whatever the root’s display face is', () => {
    // The root's display face is the sans: a carton that followed it would be a sans card.
    expect(valueIn(ROOT_BLOCK, '--font-carton')).toBe(INSTRUMENT)
    expect(valueIn(ROOT_BLOCK, '--font-carton-weight')).toBe('400')
    expect(valueIn(ROOT_BLOCK, '--font-carton-italic')).toBe(INSTRUMENT)
    expect(valueIn(ROOT_BLOCK, '--font-display')).not.toContain('Instrument')
  })

  it.each(NAMED)('is the %s ambiance’s own display face and weight, and its own italic', (name) => {
    const block = ambianceBlock(TOKENS, name)

    expect(valueIn(block, '--font-carton')).toBe(valueIn(block, '--font-display'))
    expect(valueIn(block, '--font-carton-weight')).toBe(valueIn(block, '--font-display-weight'))
    expect(valueIn(block, '--font-carton-italic')).toBe(ITALIC[name])
  })

  it('writes each ambiance’s face out, so that nothing the host picks can reach it', () => {
    // `var(--font-display)` would be resolved where `[data-event-fonts]` can move it.
    for (const name of NAMED) {
      const block = ambianceBlock(TOKENS, name)
      for (const property of ['--font-carton', '--font-carton-weight', '--font-carton-italic']) {
        expect(valueIn(block, property), `${property} of ${name}`).not.toMatch(
          /var\(--font-display/,
        )
      }
    }
  })

  it('is not moved by the host’s "Polices" setting', () => {
    const fonts = [...TOKENS.matchAll(/\[data-event-fonts=[^\]]*\][^{]*\{([^}]*)\}/g)]

    expect(fonts.length).toBeGreaterThan(0)
    for (const [, body = ''] of fonts) expect(body).not.toMatch(/--font-carton/)
  })

  it('stays Instrument Serif in Sur mesure: neither its blocks nor its faces blocks restate it', () => {
    const custom = [...TOKENS.matchAll(/\[data-event-ambiance='custom'\][^{]*\{([^}]*)\}/g)]
    const faces = [...TOKENS.matchAll(/\n\[data-ambiance-faces='[a-z]+'\][^{]*\{([^}]*)\}/g)]

    expect(custom.length).toBeGreaterThanOrEqual(2)
    expect(faces).toHaveLength(13)
    for (const [, body = ''] of [...custom, ...faces]) expect(body).not.toMatch(/--font-carton/)
  })

  it('gives the italic no weight of its own: it is always 400', () => {
    expect(TOKENS).not.toMatch(/--font-carton-italic-weight/)
  })

  it('declares the carton’s two sizes as fluid sizes that read a container, with a floor in rem', () => {
    for (const name of ['--text-carton-title', '--text-carton-date']) {
      // Without a container `cqi` falls back to the small viewport: the floor keeps it readable.
      expect(valueIn(ROOT_BLOCK, name), name).toMatch(/^clamp\(\d+(\.\d+)?rem, .*cqi/)
    }
  })
})

// --- the stylesheets that wear it ----------------------------------------------------------------

const SHEETS = import.meta.glob<string>('../**/*.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const withoutCssComments = (css: string): string => css.replace(/\/\*[\s\S]*?\*\//g, '')

const production = Object.entries(SHEETS)
  .map(
    ([path, css]) => [path.replace(/^\.\//, 'design-system/').replace(/^\.\.\//, ''), css] as const,
  )
  .filter(([path]) => path !== 'design-system/tokens.css')
  .map(([path, css]) => [path, withoutCssComments(css)] as const)

/** Sizes at or over `--text-lg`: the smallest Poiret One is read at. */
const CARTON_SIZES = [
  'var(--text-lg)',
  'var(--text-xl)',
  'var(--text-display)',
  'var(--text-carton-title)',
  'var(--text-carton-date)',
  // The join card's captions: scaled up by the host's choice, never down (carton audit, 03/12).
  'max(var(--text-xl), calc(var(--text-xl) * var(--wall-join-scale, 1)))',
  // The full-screen announcement's sentence: a clamp from 2.5rem up (front audit, carton place d).
  'var(--wall-announcement-size)',
]

/** The rules that set the carton's face, with the size they set beside it (`null`: none). */
const faceRules = (
  css: string,
): readonly { readonly selector: string; readonly size: string | null }[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, , body = '']) => /font-family:\s*var\(--font-carton\)/.test(body))
    .map(([, selector = '', body = '']) => ({
      selector: selector.trim(),
      size: /font-size:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? null,
    }))

/** Whose container a stylesheet reads, when it declares none: each with its reason. */
const READS_ANOTHERS_CONTAINER: ReadonlyMap<string, string> = new Map([
  [
    'app/guestRsvp/GuestRsvpBlock.module.css',
    'sits inside the invitation, whose `.page` is the container',
  ],
])

describe('the stylesheets that set the carton’s face', () => {
  it('has something to read, rather than an empty glob', () => {
    expect(production.length).toBeGreaterThan(100)
    expect(production.flatMap(([, css]) => faceRules(css)).length).toBeGreaterThan(3)
  })

  it('finds a rule that sets the face, and the size beside it', () => {
    expect(faceRules('.a { font-family: var(--font-carton); font-size: var(--text-sm); }')).toEqual(
      [{ selector: '.a', size: 'var(--text-sm)' }],
    )
    expect(faceRules('.a { font-family: var(--font-carton); }')).toEqual([
      { selector: '.a', size: null },
    ])
    expect(faceRules('@media (x) { .a { font-family: var(--font-carton); } }')).toHaveLength(1)
    expect(faceRules('.a { font-family: var(--font-carton-italic); }')).toEqual([])
    expect(faceRules('.a { font-size: var(--text-sm); }')).toEqual([])
  })

  it('sets the carton’s face at --text-lg or more, never smaller (Poiret One’s hairlines)', () => {
    const small = production.flatMap(([path, css]) =>
      faceRules(css)
        .filter(
          ({ size }) =>
            size === null ||
            // A multiple of --text-display (the wall's welcome name) is over --text-lg by construction.
            !(
              CARTON_SIZES.includes(size) || /^calc\(var\(--text-display\) \* [\d.]+\)$/.test(size)
            ),
        )
        .map(({ selector, size }) => `${path} ${selector} (${size ?? 'no size'})`),
    )

    expect(
      small,
      'rules that set --font-carton under --text-lg (or inherit a size that may be smaller): ' +
        'Poiret One has no body weight. Set a size from --text-lg up, or leave the line in the text face',
    ).toEqual([])
  })

  it('declares a container wherever it reads the carton’s sizes, or says whose it reads', () => {
    const reading = production.filter(([, css]) => /var\(--text-carton-/.test(css))
    const without = reading
      .filter(([, css]) => !/container-type:\s*inline-size/.test(css))
      .map(([path]) => path)
      .filter((path) => !READS_ANOTHERS_CONTAINER.has(path))

    expect(reading.length).toBeGreaterThan(2)
    expect(
      without,
      'declare `container-type: inline-size` on the surface, or list it with why',
    ).toEqual([])
  })

  it('does not excuse a stylesheet that no longer reads the sizes', () => {
    const reading = new Set(
      production.filter(([, css]) => /var\(--text-carton-/.test(css)).map(([path]) => path),
    )

    expect([...READS_ANOTHERS_CONTAINER.keys()].filter((path) => !reading.has(path))).toEqual([])
  })
})
