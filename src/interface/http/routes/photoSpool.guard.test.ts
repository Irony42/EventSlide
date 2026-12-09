import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Source guard: **the guests' uploads never sit in the heap** (finding S2).
 *
 * A route that buffers a guest's file with `multer.memoryStorage()` holds every file of the
 * request from the first byte to the answer, on a venue's Wi-Fi. The guest routes (photos, clips,
 * voice messages) stage on disk. The two host-only uploads in `eventRoutes.ts` (the venue
 * photograph and the logo: one file, one host, read whole to be processed anyway) are the
 * exception, named here so that a new one has to be argued rather than copied.
 */

const here = __dirname
const routeFiles = readdirSync(here).filter(
  (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
)
const read = (path: string): string => readFileSync(path, 'utf8')

describe('the guests’ uploads stage on disk', () => {
  it('has no route buffering a file in memory except the host’s two brand uploads', () => {
    const buffering = routeFiles.filter((name) => read(join(here, name)).includes('memoryStorage'))

    expect(buffering).toEqual(['eventRoutes.ts'])
  })

  it('has the photo route spool through the bounded spool, not a plain multer storage', () => {
    const source = read(join(here, 'guestRoutes.ts'))

    expect(source).toContain('createSpool(')
    expect(source).toContain('storage: spool.storage')
  })

  it('has buildServer hand the photo route the staging directory', () => {
    const server = read(join(here, '..', 'server.ts'))
    const call = server.slice(server.indexOf('guestRoutes({'), server.indexOf('clipRoutes({'))

    expect(call).toContain('uploadTempDir: config.clips.uploadTempDir')
  })
})
