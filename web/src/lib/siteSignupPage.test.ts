import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseSiteSignupPage, SITE_SIGNUP_PAGE_MAX_LENGTH } from './siteSignupPage'

describe('site signup page on the web', () => {
  const server = readFileSync(
    resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../src/domain/signups/siteSignupPage.ts',
    ),
    'utf8',
  )

  it('has the same length limit and pattern as the server', () => {
    const limit = /SITE_SIGNUP_PAGE_MAX_LENGTH = (\d+)/.exec(server)?.[1]
    const pattern = /SITE_SIGNUP_PAGE_PATTERN = (\/.*\/)\n/.exec(server)?.[1]

    expect(Number(limit)).toBe(SITE_SIGNUP_PAGE_MAX_LENGTH)
    expect(pattern).toBe('/^[a-z0-9]+(?:-[a-z0-9]+)*$/')
  })

  it('keeps a well-formed key and drops anything else', () => {
    for (const key of ['accueil', 'guides-mur-photo-mariage', 'a'.repeat(80)]) {
      expect(parseSiteSignupPage(key), key).toBe(key)
    }
    for (const other of [
      'a'.repeat(81),
      'Accueil',
      'guides/mur',
      'guides--mur',
      '-a',
      'a-',
      'a&b=1',
      '',
      null,
    ]) {
      expect(parseSiteSignupPage(other), String(other)).toBeNull()
    }
  })
})
