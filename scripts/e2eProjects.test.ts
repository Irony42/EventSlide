import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import config from '../playwright.config'

/**
 * `chromium-mobile` leaves out the specs that hold no phone (`NO_PHONE_IN_IT` in
 * `playwright.config.ts`). What it leaves out has to be run by somebody else, and a name that no
 * longer matches a file would leave nothing out without a word.
 */
const ROOT = resolve(import.meta.dirname, '..')

const ignoredBy = (name: string): string[] => {
  const project = config.projects?.find((each) => each.name === name)
  if (project === undefined) throw new Error(`no project ${name}`)
  return [project.testIgnore ?? []].flat().map(String)
}

const onlyMobile = ignoredBy('chromium-mobile').filter(
  (glob) => !ignoredBy('chromium-desktop').includes(glob),
)

describe('the specs chromium-mobile leaves to the other projects', () => {
  it('has something to check, rather than an empty list', () => {
    expect(onlyMobile.length).toBeGreaterThan(20)
  })

  it.each(onlyMobile)('%s names one spec that is there', (glob) => {
    expect(glob).toMatch(/^\*\*\/journeys\/[a-z-]+\.spec\.ts$/)
    expect(existsSync(join(ROOT, glob.replace('**', 'tests/e2e')))).toBe(true)
  })

  it.each(['chromium-desktop', 'webkit-mobile'])('runs every one of them on %s', (project) => {
    expect(ignoredBy(project).filter((glob) => onlyMobile.includes(glob))).toEqual([])
  })

  it('never leaves out a spec whose name says a guest or a phone', () => {
    expect(onlyMobile.filter((glob) => /\/(guest|phone|voice|video)-|-phone\./.test(glob))).toEqual(
      [],
    )
  })
})
