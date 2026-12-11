import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadConfig } from '../src/infrastructure/config/env'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (name: string): string => readFileSync(join(ROOT, name), 'utf8')
const flat = (text: string): string => text.replace(/\s+/g, ' ')

/** The 3.24 section of the upgrade page, to the next `## ` heading or the end. */
const upgrading324 = (): string => {
  const page = read('docs/UPGRADING.md')
  const start = page.indexOf('\n## Upgrading to 3.24\n')
  const next = page.indexOf('\n## ', start + 1)
  return page.slice(start, next === -1 ? undefined : next)
}

/**
 * **`MAX_CONCURRENT_PHOTO_PROCESSING` says the same thing everywhere it is named.** The number of
 * photographs processed at once is the one figure a photograph's memory is now computed from
 * (the gate times one decode, no longer the upload slots times one), so the default an operator reads
 * in `.env.example`, in the upgrade notes and in the security table has to be the one the code uses,
 * and the page an operator reads while sizing the container's memory has to name it.
 */
describe('MAX_CONCURRENT_PHOTO_PROCESSING in the documents', () => {
  const dev = { NODE_ENV: 'development' }
  const defaultValue = loadConfig(dev).uploads.maxConcurrentPhotoProcessing

  it('is 2 by default, and .env.example sets that value', () => {
    const match = /^MAX_CONCURRENT_PHOTO_PROCESSING=(\d+)$/m.exec(read('.env.example'))

    expect(defaultValue).toBe(2)
    expect(Number(match?.[1])).toBe(defaultValue)
  })

  it('is named in the unreleased 3.24 upgrade notes, with its range and its default', () => {
    const notes = flat(upgrading324())

    expect(notes).toContain('`MAX_CONCURRENT_PHOTO_PROCESSING`')
    expect(notes).toContain('whole number, 1 to 16')
    expect(notes).toContain('absent is 2')
  })

  it('is named in compose.yaml next to the memory budget, with the gate as the unit of a decode', () => {
    const compose = flat(read('compose.yaml'))

    expect(compose).toContain('MAX_CONCURRENT_PHOTO_PROCESSING')
    expect(compose).toContain('gate x one decode')
  })

  it('has a row in the settings table of SECURITY.md, with the default', () => {
    const row = read('docs/SECURITY.md')
      .split('\n')
      .find((line) => line.startsWith('| `MAX_CONCURRENT_PHOTO_PROCESSING`'))

    expect(row).toMatch(new RegExp(`\\| \`${defaultValue}\` +\\|`))
  })

  it('is not stated as slots times one decode anywhere an operator sizes memory', () => {
    for (const file of ['compose.yaml', '.env.example', 'docs/SECURITY.md']) {
      expect(flat(read(file)), file).not.toMatch(/4 photograph slots/)
    }
    expect(flat(upgrading324())).not.toContain('4 x 200 MB + 4 x 80 MB')
  })

  it('states the queue bound in requests, with the ceiling the defaults give: bound + slots + gate', () => {
    const { uploads } = loadConfig(dev)
    const ceiling =
      uploads.maxQueuedPhotoRequests +
      uploads.maxConcurrentRequests +
      uploads.maxConcurrentPhotoProcessing
    const security = flat(read('docs/SECURITY.md'))

    expect(security).toContain('The unit is a request, not a photograph')
    expect(security).toContain(
      `${uploads.maxQueuedPhotoRequests} + ${uploads.maxConcurrentRequests} + ${uploads.maxConcurrentPhotoProcessing} = ${ceiling}`,
    )
    expect(security).toContain(`${ceiling} requests of 20 files`)
    expect(flat(read('docs/API.md'))).toContain('The unit is a request, not a photograph')
    expect(flat(upgrading324())).toContain('The unit is a request')
  })
})
