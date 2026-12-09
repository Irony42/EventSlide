import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * **The upload settings reach `buildServer` under their own names.**
 *
 * `container.ts` copies `config.uploads.*` into the `HttpConfig` it hands to the server, one line
 * per field. `server.ts` builds two concurrency buckets from two pairs of them (the photographs'
 * and the voice messages', and the clips'), so a clip pair copied from the photo pair, or a line
 * deleted, leaves every behavioural test green: those hand `buildServer` a config of their own,
 * and `env.test.ts` stops at `loadConfig`. This reads the source, as the `*.guard.test.ts` files
 * beside it do: inside the `uploads: { ... }` object of `httpConfig`, each field is copied from
 * the field of the same name, and the clip pair is there.
 */

const SOURCE = readFileSync(join(__dirname, 'container.ts'), 'utf8')

/** The `[field, source field]` pairs of the `uploads` object of the `HttpConfig`, in `source`. */
export const uploadsCopies = (source: string): ReadonlyArray<readonly [string, string]> => {
  const start = source.indexOf('const httpConfig: HttpConfig = {')
  const block = source.slice(start, source.indexOf('clips: {', start))
  const uploads = block.slice(block.indexOf('uploads: {'))
  return [...uploads.matchAll(/^\s*(\w+): config\.uploads\.(\w+),$/gm)].map(
    (match) => [match[1] ?? '', match[2] ?? ''] as const,
  )
}

describe('the uploads of the HttpConfig built by container.ts', () => {
  it.each([
    'maxBytes',
    'maxFiles',
    'maxConcurrentRequests',
    'maxConcurrentRequestsPerEvent',
    'maxConcurrentClipRequests',
    'maxConcurrentClipRequestsPerEvent',
    'bodyTimeoutMs',
  ])('copies %s from the setting of the same name', (field) => {
    expect(uploadsCopies(SOURCE)).toContainEqual([field, field])
  })

  it('copies no field from another one, which would hand a bucket the other bucket’s size', () => {
    expect(uploadsCopies(SOURCE).filter(([field, from]) => field !== from)).toEqual([])
  })

  it('sees a clip pair copied from the photo pair, so the guard itself bites', () => {
    const swapped = SOURCE.replace(
      'maxConcurrentClipRequests: config.uploads.maxConcurrentClipRequests,',
      'maxConcurrentClipRequests: config.uploads.maxConcurrentRequests,',
    )

    expect(swapped).not.toBe(SOURCE)
    expect(uploadsCopies(swapped).filter(([field, from]) => field !== from)).toEqual([
      ['maxConcurrentClipRequests', 'maxConcurrentRequests'],
    ])
  })
})
