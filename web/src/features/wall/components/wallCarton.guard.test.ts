import { describe, expect, it } from 'vitest'

/**
 * The wall's two cartons (spec 42, 2.5) are the one place the wall keeps a frame, painted on the
 * `--wall-card-*` tokens. The sweep in `tokens.contrast.test.ts` holds `--wall-card-ink` and
 * `--wall-card-ink-2` at 7:1 on `--wall-card-bg` in every ambiance, and that is the whole contrast
 * argument for the eyebrow too: on a card painted in the accent, the accent itself would be
 * invisible, so every text colour inside a carton has to be one of those two inks.
 */
const SOURCES = import.meta.glob<string>('./*.module.css', {
  query: '?raw',
  import: 'default',
  eager: true,
})

const SHEETS = Object.keys(SOURCES).filter((path) =>
  /Wall(EmptyState|Message|RevealWait)\.module\.css$/.test(path),
)

const read = (name: string): string => (SOURCES[name] ?? '').replace(/\/\*[\s\S]*?\*\//g, '')

it('reads the three stylesheets', () => {
  expect(SHEETS).toHaveLength(3)
})

describe.each(SHEETS)('%s, on the wall', (name) => {
  const css = read(name)

  it('colours text only with the card’s two inks', () => {
    const colours = [...css.matchAll(/(?<![-\w])color:\s*([^;]+);/g)].map((m) => m[1]?.trim() ?? '')

    expect(colours.length).toBeGreaterThan(0)
    for (const colour of colours) expect(colour).toMatch(/--wall-card-ink(-2)?\b/)
  })

  it('sizes text by the wall’s tokens, never under --text-xl and never in raw container units', () => {
    const sizes = [...css.matchAll(/font-size:\s*([^;]+);/g)].map((m) => m[1]?.trim() ?? '')

    for (const size of sizes) expect(size).toMatch(/^var\(--text-(xl|display)\)$/)
    expect(css).not.toMatch(/\dcqi/)
  })
})

describe('the cartons’ frames', () => {
  const rule = (sheet: string, selector: string): string => {
    const css = read(SHEETS.find((path) => path.endsWith(sheet)) ?? '')
    return css.slice(css.indexOf(selector)).split('}')[0] ?? ''
  }

  it.each(['WallEmptyState.module.css', 'WallMessage.module.css'])(
    'makes %s a container, because the note’s quote mark is sized in container units',
    (sheet) => {
      expect(rule(sheet, '.carton {')).toMatch(/container-type:\s*inline-size/)
    },
  )

  it.each(['WallEmptyState.module.css', 'WallMessage.module.css'])(
    'overrides the primitives’ accent in %s with the paper’s ink',
    (sheet) => {
      expect(rule(sheet, '.carton .eyebrow')).toMatch(/--wall-card-ink/)
      expect(rule(sheet, '.carton .note {')).toMatch(/--wall-card-ink(-2)?/)
      expect(rule(sheet, '.carton .note::before')).toMatch(/--wall-card-ink-2/)
    },
  )
})
