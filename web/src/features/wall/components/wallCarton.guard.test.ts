import { describe, expect, it } from 'vitest'

/**
 * The wall's two cartons (spec 42, 2.5) are the one place the wall keeps a frame: the ambiance's base
 * surface with a thin inner frame, the name and the words in the ink, the accent kept for the details.
 * `tokens.contrast.test.ts` holds `--text-primary`, `--text-secondary` and `--accent` at 7:1 on
 * `--surface-base` in every ambiance, so the rule here is that a carton uses exactly that surface and
 * those three colours: the accent only where the details are (the signature, the reveal's hour), never
 * on the words, and never a paper painted in the accent, where the accent itself would vanish. The
 * eyebrow, the ornament, the medallion and the quote mark take their accent from the primitives.
 */
const SOURCES = import.meta.glob<string>('./*.module.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const SHEETS = Object.keys(SOURCES).filter((path) =>
  /Wall(EmptyState|EndScreen|Message|RevealWait)\.module\.css$/.test(path),
)

const read = (name: string): string => (SOURCES[name] ?? '').replace(/\/\*[\s\S]*?\*\//g, '')

/** Where the accent may colour text: the carton's signature, the reveal's hour. */
const ACCENT_DETAILS = ['.author', '.at']

interface Rule {
  readonly selector: string
  readonly body: string
}

const rulesOf = (css: string): Rule[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: (m[1] ?? '').trim(),
    body: m[2] ?? '',
  }))

const sheet = (name: string): string => {
  const path = SHEETS.find((candidate) => candidate.endsWith(name))
  return read(path ?? '')
}

it('keeps the end screen on the base surface too, so its ink is held at 7:1 over a photographed ground', () => {
  const rule = rulesOf(sheet('WallEndScreen.module.css')).find(
    ({ selector }) => selector === '.carton',
  )
  expect(rule?.body).toMatch(/background:\s*var\(--surface-base\)/)
})

it('reads the four stylesheets', () => {
  expect(SHEETS).toHaveLength(4)
})

describe.each(SHEETS)('%s, on the wall', (name) => {
  const css = read(name)

  it('colours text only with the ink, and with the accent only on the listed details', () => {
    const colours = rulesOf(css).flatMap(({ selector, body }) =>
      [...body.matchAll(/(?<![-\w])color:\s*([^;]+)/g)].map((m) => ({
        selector,
        value: (m[1] ?? '').trim(),
      })),
    )

    expect(colours.length).toBeGreaterThan(0)
    for (const { selector, value } of colours) {
      expect(value, selector).toMatch(/^var\(--(text-primary|text-secondary|accent)\)$/)
      if (value === 'var(--accent)') expect(ACCENT_DETAILS, selector).toContain(selector)
    }
  })

  it('sizes text by the wall’s tokens, never under --text-xl and never in raw container units', () => {
    const sizes = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]?.trim() ?? '')

    // The welcome name is the one line set above --text-display, as a multiple of it.
    for (const size of sizes) {
      expect(size).toMatch(/^(var\(--text-(xl|display)\)|calc\(var\(--text-display\) \* [\d.]+\))$/)
    }
    expect(css).not.toMatch(/\dcqi/)
  })
})

describe.each(['WallEmptyState.module.css', 'WallMessage.module.css'])(
  'the carton of %s',
  (name) => {
    const rule = (): string =>
      rulesOf(sheet(name)).find(({ selector }) => selector === '.carton')?.body ?? ''

    it('is the ambiance’s base surface, never a paper painted in the accent', () => {
      expect(rule()).toMatch(/background:\s*var\(--surface-base\)/)
      expect(sheet(name)).not.toMatch(/--wall-card-/)
    })

    it('is a container, because the note’s quote mark is sized in container units', () => {
      expect(rule()).toMatch(/container-type:\s*inline-size/)
    })
  },
)
