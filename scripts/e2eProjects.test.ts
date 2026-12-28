import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import config, { NO_PHONE_IN_IT } from '../playwright.config'

/**
 * `chromium-mobile` leaves out the specs of `NO_PHONE_IN_IT` (`playwright.config.ts`). What it leaves
 * out has to be run by the two other large projects, and a name that no longer matches a file would
 * leave nothing out without a word. Whether a spec belongs on the list is a reader's decision; the one
 * mistake a machine can see is a page with no width of its own, which is the project's phone: a context
 * opened with no viewport, or Playwright's `page` fixture.
 */
const ROOT = resolve(import.meta.dirname, '..')

const ignoredBy = (name: string): string[] => {
  const project = config.projects?.find((each) => each.name === name)
  if (project === undefined) throw new Error(`no project ${name}`)
  return [project.testIgnore ?? []].flat().map(String)
}

describe('the specs chromium-mobile leaves to the other projects', () => {
  it('has something to check, rather than an empty list', () => {
    expect(NO_PHONE_IN_IT.length).toBeGreaterThan(20)
    expect(ignoredBy('chromium-mobile')).toEqual(expect.arrayContaining(NO_PHONE_IN_IT))
  })

  it.each(NO_PHONE_IN_IT)('%s names one spec that is there', (glob) => {
    expect(glob).toMatch(/^\*\*\/journeys\/[a-z-]+\.spec\.ts$/)
    expect(existsSync(join(ROOT, glob.replace('**', 'tests/e2e')))).toBe(true)
  })

  it.each(['chromium-desktop', 'webkit-mobile'])('runs every one of them on %s', (project) => {
    expect(ignoredBy(project).filter((glob) => NO_PHONE_IN_IT.includes(glob))).toEqual([])
  })

  it.each(NO_PHONE_IN_IT)('%s opens no page that takes its width from the project', (glob) => {
    const source = readFileSync(join(ROOT, glob.replace('**', 'tests/e2e')), 'utf8')
    const opened = [...source.matchAll(/\.newContext\(([^;]*?)\)\n/g)].map(
      (match) => match[1] ?? '',
    )
    expect(opened.filter((options) => !/viewport|projectorContextOptions/.test(options))).toEqual(
      [],
    )
    // `{ page }` is the fixture; `{ host: page }` is a surface under another name.
    expect(source).not.toMatch(/test\([^=]*?async \(\{[^}]*?[{,\s]page\s*[,}]/)
  })
})
