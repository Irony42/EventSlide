import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * The end-to-end matrices of `.github/workflows/ci.yml` agree with each other and with
 * `playwright.config.ts`.
 *
 * `e2e-shard` runs the shards; `e2e` is the required check that answers for them and carries the
 * shard counts it expects to hear from (`expects: <project>=<shards> ...`, usually one project a check). If the two drift, or a project is added to the Playwright
 * config and to neither matrix, a project is ungated without anything turning red. This reads the
 * workflow as text (one flow-style `- { key: value, ... }` line per entry:
 * the repository carries no YAML parser, and the shape is the one the file documents).
 */

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const workflow = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8')
const config = readFileSync(join(root, 'playwright.config.ts'), 'utf8')

/** The matrix entries between the line starting `  <job>:` and the next job, as raw fields. */
function entriesOf(source: string, job: string): Record<string, string>[] {
  const start = source.indexOf(`\n  ${job}:\n`)
  if (start < 0) throw new Error(`no job ${job}`)
  const rest = source.slice(start + 1)
  const next = rest.slice(1).search(/\n {2}[a-z][a-z0-9-]*:\n/)
  const body = next < 0 ? rest : rest.slice(0, next + 1)
  return [...body.matchAll(/^\s*- \{ (.*) \}\s*$/gm)].map(
    (match) =>
      Object.fromEntries(
        (match[1] ?? '').split(',').map((pair) => pair.split(':').map((part) => part.trim())),
      ) as Record<string, string>,
  )
}

/** What `e2e-shard` runs: project -> number of shards, after checking they are numbered 1..n. */
function shardCounts(source: string): Map<string, number> {
  const counts = new Map<string, number>()
  const seen = new Map<string, number[]>()
  for (const entry of entriesOf(source, 'e2e-shard')) {
    const project = entry['project'] ?? ''
    seen.set(project, [...(seen.get(project) ?? []), Number(entry['shard'])])
    counts.set(project, Number(entry['shards']))
  }
  for (const [project, shards] of seen) {
    const expected = Array.from({ length: counts.get(project) ?? 0 }, (_, i) => i + 1)
    expect(shards.sort(), `${project}: shards numbered 1..n, each once`).toEqual(expected)
  }
  return counts
}

/** What the required checks wait for: [check, project, shards], one per project of each check. */
const gated = (source: string): [string, string, number][] =>
  entriesOf(source, 'e2e').flatMap((entry) =>
    (entry['expects'] ?? '').split(' ').map((expected): [string, string, number] => {
      const [project = '', shards] = expected.split('=')
      return [entry['check'] ?? '', project, Number(shards)]
    }),
  )

const gateCounts = (source: string): [string, number][] =>
  gated(source).map(([, project, shards]) => [project, shards])

describe('ci.yml end-to-end matrices', () => {
  it('lists the same projects with the same shard counts in the shard job and the gate job', () => {
    // An array and not a map: a project two checks waited for would be listed twice.
    expect(gateCounts(workflow).sort()).toEqual([...shardCounts(workflow)].sort())
  })

  it('keeps the design-fit specs behind a check that branch protection requires', () => {
    // `End-to-end (chromium-designs-fit)` is not a required check, so a check of that name would
    // leave the specs running and gating nothing.
    const checks = gated(workflow).map(([check]) => check)
    expect(checks).not.toContain('chromium-designs-fit')
    expect(gated(workflow)).toContainEqual([
      'chromium-desktop',
      'chromium-designs-fit',
      shardCounts(workflow).get('chromium-designs-fit'),
    ])
  })

  it('runs every project declared in playwright.config.ts', () => {
    const declared = [...config.matchAll(/^\s{6}name: '([a-z-]+)',/gm)].map((match) => match[1])
    expect(declared.length).toBeGreaterThan(0)
    expect([...shardCounts(workflow).keys()].sort()).toEqual([...declared].sort())
  })

  it('notices a gate that expects fewer shards than the job runs', () => {
    const drifted = workflow.replace('expects: webkit-mobile=5 }', 'expects: webkit-mobile=4 }')
    expect(drifted).not.toBe(workflow)
    expect(gateCounts(drifted).sort()).not.toEqual([...shardCounts(drifted)].sort())
  })
})
