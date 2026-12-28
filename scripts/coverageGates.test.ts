import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The gates that `docs/TESTING.md` §10 and the testing skill announce are the ones `vitest.config.ts`
 * enforces: the gates were raised on 07/11/2026 and both tables kept the old ones until 28/12.
 * Read as text: the configuration leaves its gates out when it is loaded inside a shard.
 */
const root = resolve(import.meta.dirname, '..')
const config = readFileSync(resolve(root, 'vitest.config.ts'), 'utf8')

const enforced = new Map(
  [
    ...config.matchAll(
      /'([^']+)': \{ statements: (\d+), branches: (\d+), functions: (\d+), lines: (\d+) \}/g,
    ),
  ].map(([, scope, ...gates]) => [scope, gates.map(Number)]),
)
const announcedIn = (file: string) =>
  new Map(
    [
      ...readFileSync(resolve(root, file), 'utf8').matchAll(
        /^\| `([^`]+)`\s*\| (\d+)%\s*\| (\d+)%\s*\| (\d+)%\s*\| (\d+)%\s*\|$/gm,
      ),
    ].map(([, scope, ...gates]) => [scope, gates.map(Number)]),
  )

describe('the coverage gates', () => {
  it.each(['docs/TESTING.md', '.claude/skills/eventslide-testing/SKILL.md'])(
    'are the same in %s as in vitest.config.ts',
    (file) => {
      expect(enforced.size).toBe(5)
      expect(announcedIn(file)).toEqual(enforced)
    },
  )
})
