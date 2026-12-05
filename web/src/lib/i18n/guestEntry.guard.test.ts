import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The guest's first load carries French and no other language.
 *
 * Each table is ~60 kB gzipped; six were 371 kB of the 601 kB a guest downloaded before the
 * first paint (`localeTables.ts` has the numbers). The rule that keeps them out is a property of
 * the **static** import graph from `main.tsx`: a static import of a table, or of anything that
 * statically imports one (`testing/allTables.ts`, which `translations.ts` once re-exported for the
 * end-to-end fixtures and which pulled all seven back in), puts it in the entry's closure.
 * `import()` is how a table is meant to be reached, and is not followed here.
 *
 * This reads source rather than the build: it runs in `npm run test:run` with no build, and the
 * graph it walks is the one the bundler starts from.
 */

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const ENTRY = resolve(SRC, 'main.tsx')

/** `import 'x'`, `import a from 'x'`, `export … from 'x'`: static and not type-only. */
const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm

const resolveModule = (from: string, specifier: string): string | null => {
  const base = specifier.startsWith('@/')
    ? resolve(SRC, specifier.slice(2))
    : specifier.startsWith('.')
      ? resolve(dirname(from), specifier)
      : null
  if (base === null) return null
  for (const candidate of [
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, 'index.ts'),
    resolve(base, 'index.tsx'),
  ]) {
    if (existsSync(candidate)) return candidate
  }
  return null
}

/** Every module statically reachable from `from`, with the chain that reaches it. */
const staticClosure = (from: string): Map<string, readonly string[]> => {
  const reached = new Map<string, readonly string[]>([[from, [from]]])
  const queue = [from]
  while (queue.length > 0) {
    const file = queue.shift() as string
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(STATIC_IMPORT)) {
      const next = resolveModule(file, match[1] ?? '')
      if (next === null || reached.has(next)) continue
      reached.set(next, [...(reached.get(file) ?? []), next])
      queue.push(next)
    }
  }
  return reached
}

const TABLES = /[\\/]i18n[\\/](de|en|es|it|nl|pt)\.ts$/
const TEST_SUPPORT = /[\\/]i18n[\\/]testing[\\/]/

describe("the guest's first load", () => {
  const closure = staticClosure(ENTRY)

  it('reaches French and the machinery that fetches the other languages', () => {
    const files = [...closure.keys()]
    expect(files.some((file) => /[\\/]i18n[\\/]fr\.ts$/.test(file))).toBe(true)
    expect(files.some((file) => /[\\/]i18n[\\/]localeTables\.ts$/.test(file))).toBe(true)
  })

  it('does not statically import any language other than French', () => {
    const offenders = [...closure.entries()]
      .filter(([file]) => TABLES.test(file))
      .map(([, chain]) => chain.map((file) => file.slice(SRC.length + 1)).join(' -> '))

    expect(offenders).toEqual([])
  })

  it('does not statically import the test support that holds all seven', () => {
    const offenders = [...closure.entries()]
      .filter(([file]) => TEST_SUPPORT.test(file))
      .map(([, chain]) => chain.map((file) => file.slice(SRC.length + 1)).join(' -> '))

    expect(offenders).toEqual([])
  })
})
