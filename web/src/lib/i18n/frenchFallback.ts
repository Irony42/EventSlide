import { fr } from './fr'
import type { UiText } from './translations'

/** One node of a copy table, seen by something that does not know its shape. */
type Table = Readonly<Record<string, unknown>>

/**
 * `object` and not `function`: a phrase is replaced whole, a section descended into. **A list is
 * replaced whole too** (the challenge ideas, spec 18): descending into one would turn it into a
 * record of its indexes.
 */
const isTable = (value: unknown): value is Table =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * French first, the translation laid over it, at every depth: a key somehow absent at
 * runtime renders the French sentence rather than `undefined`.
 *
 * **Recursive, and that is not a flourish** — six entries are nested records, and a
 * one-level spread would replace each whole. `translations.test.ts > lays French under a
 * translation all the way down` guards it.
 */
const layered = (base: Table, over: Table): Table => {
  const result: Record<string, unknown> = { ...base }
  for (const key of Object.keys(over)) {
    const beneath: unknown = base[key]
    const above: unknown = over[key]
    result[key] = isTable(beneath) && isTable(above) ? layered(beneath, above) : above
  }
  return result
}

/**
 * The one assertion in this file, safe because `layered` starts from a copy of `fr` and
 * only writes keys `over` already has — the compiler simply cannot follow an index
 * signature that far. Exported for one test: the property is only observable on a table
 * *missing* a nested key, which the compiler makes impossible for a real one.
 *
 * Its own module, not `translations.ts`, so that `localeTables.ts` can lay French under a
 * table it has just fetched without `translations.ts` (which re-exports `translationsFor`)
 * and `localeTables.ts` importing each other.
 */
export const withFrenchFallback = (table: UiText): UiText => layered(fr, table) as UiText
