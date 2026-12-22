import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The unit tests of `.github/workflows/ci.yml` run in shards, and the required check judges them
 * together.
 *
 * Splitting a suite opens holes that stay green: a shard nobody waits for, a merge that reads three
 * blobs out of four, coverage gates that apply to no run at all. Each is a line of the workflow or of
 * `vitest.config.ts`, so each is held here.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')

/** The text of one job, whole-line comments dropped so prose cannot satisfy an assertion. */
function jobOf(name: string): string {
  const start = workflow.indexOf(`\n  ${name}:\n`)
  if (start < 0) throw new Error(`no job ${name}`)
  const rest = workflow.slice(start + 1)
  const next = rest.slice(1).search(/\n {2}[a-zA-Z][a-zA-Z0-9-]*:\n/)
  return (next < 0 ? rest : rest.slice(0, next + 1))
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('#'))
    .join('\n')
}

describe('the quality check of ci.yml', () => {
  const quality = jobOf('quality')
  const unit = jobOf('unit')

  it('keeps the name branch protection requires', () => {
    expect(quality).toMatch(/^ {4}name: Lint, typecheck, unit and integration tests$/m)
  })

  it('answers for the static checks and every shard, and fails rather than skips', () => {
    expect(quality).toMatch(/^ {4}needs: \[static, unit\]$/m)
    expect(quality).toMatch(/^ {4}if: always\(\)$/m)
    expect(quality).toContain('STATIC: ${{ needs.static.result }}')
    expect(quality).toContain('UNIT: ${{ needs.unit.result }}')
    expect(quality).toContain('if [ "$STATIC" != success ] || [ "$UNIT" != success ]; then')
  })

  it('merges as many blobs as there are shards, numbered 1..n', () => {
    const shards = /^ {8}shard: \[([\d, ]+)\]$/m.exec(unit)?.[1]?.split(',').map(Number) ?? []
    expect(shards.length).toBeGreaterThan(1)
    expect(shards).toEqual(shards.map((_, index) => index + 1))
    expect(unit).toContain('SHARDS: ${{ strategy.job-total }}')
    expect(unit).toContain('--shard="$SHARD/$SHARDS"')
    expect(quality).toContain(`SHARDS: '${shards.length}'`)
  })

  it('applies the coverage gates to the merged report, on a command without --shard', () => {
    expect(quality).toContain('npm run test:coverage -- --merge-reports=blob-report')
    expect(quality).not.toContain('--shard')
  })

  it('lets no job weaken the static checks or the tests', () => {
    for (const name of ['static', 'unit', 'quality']) {
      expect(jobOf(name), name).not.toMatch(/continue-on-error|passWithNoTests/)
    }
    for (const script of ['lint', 'format:check', 'typecheck', 'build']) {
      expect(jobOf('static'), script).toContain(`run: npm run ${script}\n`)
    }
  })

  it('starts the browsers with the run, not after the unit tests', () => {
    for (const name of ['static', 'unit', 'e2e-shard', 'visual']) {
      expect(jobOf(name), name).not.toMatch(/^ {4}needs:/m)
    }
  })
})

describe('the coverage gates of vitest.config.ts', () => {
  const argv = process.argv

  afterEach(() => {
    process.argv = argv
  })

  async function thresholdsWith(...args: string[]): Promise<unknown> {
    vi.resetModules()
    process.argv = ['node', 'vitest', 'run', '--coverage', ...args]
    const config = (await import('../vitest.config')).default as {
      readonly test?: { readonly coverage?: { readonly thresholds?: unknown } }
    }
    return config.test?.coverage?.thresholds
  }

  it('are on for a whole run and for the merge of the shards', async () => {
    const gates = {
      'src/domain/**': { statements: 100, branches: 100, functions: 100, lines: 100 },
    }
    expect(await thresholdsWith()).toMatchObject(gates)
    expect(await thresholdsWith('--merge-reports=blob-report')).toMatchObject(gates)
  })

  it('are off for one shard, which sees one part of the coverage', async () => {
    expect(await thresholdsWith('--shard=1/4')).toBeUndefined()
    expect(await thresholdsWith('--shard', '1/4')).toBeUndefined()
  })
})
