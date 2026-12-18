import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseSignupOrigin, SIGNUP_ORIGINS, signupLinkFor } from './signupOrigin'

describe('signup origins on the web', () => {
  it('names the same three origins as the server, in the same order', () => {
    const source = readFileSync(
      resolve(
        dirname(fileURLToPath(import.meta.url)),
        '../../../src/domain/signups/signupOrigin.ts',
      ),
      'utf8',
    )
    const declared = /export const SIGNUP_ORIGINS = \[([^\]]*)\] as const/.exec(source)?.[1]
    if (declared === undefined) throw new Error('SIGNUP_ORIGINS not found in the server source')
    const server = [...declared.matchAll(/'(\w+)'/g)].map((match) => match[1])

    expect([...SIGNUP_ORIGINS]).toEqual(server)
  })

  it('keeps one of the three and drops anything else', () => {
    for (const origin of SIGNUP_ORIGINS) expect(parseSignupOrigin(origin)).toBe(origin)
    for (const other of ['direct', 'Gallery', 'gallery&x=1', ' feed', '', null, 'evt-1']) {
      expect(parseSignupOrigin(other), String(other)).toBeNull()
    }
  })

  it('builds the link from the constant alone', () => {
    expect(SIGNUP_ORIGINS.map(signupLinkFor)).toEqual([
      '/signup?from=gallery',
      '/signup?from=invitation',
      '/signup?from=feed',
    ])
  })
})
