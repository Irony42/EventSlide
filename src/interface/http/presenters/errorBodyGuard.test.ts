import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * No failure is written with `res.status(n).json(errorBody(error))`: it goes through `sendError`
 * or `sendErrorAt` (`./send.ts`), which record the refusal's code for the access log. A failure
 * written by hand reaches the client unchanged and leaves the log with nothing but its status,
 * which is how nine `POST /api/events 400` in production could not say what was refused
 * (06/12/2026). `errorBody` stays exported for the tests that build an expected body.
 */

const SRC = path.resolve(__dirname, '../../..')
const SEND = path.join(SRC, 'interface/http/presenters/send.ts')

const sourcesUnder = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name)
    if (entry.isDirectory()) return sourcesUnder(full)
    return /\.ts$/.test(entry.name) && !/\.test\.ts$/.test(entry.name) ? [full] : []
  })

/** A call of `errorBody`, the one way to write a failure's body without its presenter. */
const callsErrorBody = (text: string): boolean => /\berrorBody\s*\(/.test(text)

describe('how a failure is written', () => {
  const files = sourcesUnder(SRC)
  const offenders = files
    .filter((file) => file !== SEND)
    .filter((file) => callsErrorBody(readFileSync(file, 'utf8')))
    .map((file) => path.relative(SRC, file).split(path.sep).join('/'))

  it('is through sendError or sendErrorAt, which give the access log its code', () => {
    expect(offenders).toEqual([])
  })

  it('reads the production sources, the presenter itself included', () => {
    expect(files).toContain(SEND)
    expect(callsErrorBody(readFileSync(SEND, 'utf8'))).toBe(true)
    expect(callsErrorBody('res.status(503).json(errorBody(e))')).toBe(true)
    expect(callsErrorBody('import { errorBody } from')).toBe(false)
  })
})
