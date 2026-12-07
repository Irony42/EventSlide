import { describe, expect, it } from 'vitest'
import { SUPPORTED_LOCALES } from './locale'
import { TRANSLATIONS } from './testing/allTables'

/**
 * One name per thing in the host's console (revue UX 07/12, H24): the menu, the checklist, the
 * page titles and the tiles say the same words for the same page, and two features that look alike
 * are named so the difference reads (missions are a list of photo ideas; the challenge is timed).
 */
describe.each(SUPPORTED_LOCALES)('the console’s names in %s', (locale) => {
  const t = TRANSLATIONS[locale]

  it('calls the rehearsal the same thing in the menu, the checklist, the page and the link', () => {
    expect(t.eventMenu.sections.rehearsal).toBe(t.preparation.testLink)
    expect(t.preparation.lines.rehearsal).toBe(t.preparation.testLink)
    expect(t.preparation.test.title).toBe(t.preparation.testLink)
  })

  it('calls the print kit the same thing in the menu, the checklist, the title and the link', () => {
    expect(t.eventMenu.sections.print).toBe(t.admin.printKitTitle)
    expect(t.preparation.lines.print).toBe(t.admin.printKitTitle)
    expect(t.titles.print).toBe(t.admin.printKitTitle)
  })

  it('names the two album pages by what they do: download it, share it', () => {
    // Not the tile’s own name: on the album page the menu entry must not be a second link of that name.
    expect(t.eventMenu.sections.album).not.toBe(t.admin.download)
    expect(t.titles.eventAlbum).toBe(t.eventMenu.sections.album)
    expect(t.eventMenu.sections.share).toBe(t.admin.afterShare)
    expect(t.admin.shareLink).toBe(t.admin.afterShare)
    expect(t.titles.eventShare).toBe(t.admin.afterShare)
    expect(t.eventMenu.sections.album).not.toBe(t.eventMenu.sections.share)
  })

  it('tells the missions from the timed challenge, in the menu and on their pages', () => {
    expect(t.eventMenu.sections.missions).not.toBe(t.eventMenu.sections.challenge)
    expect(t.eventMenu.sections.missions).toBe(t.admin.missionsTitle)
    expect(t.titles.eventMissions).toBe(t.admin.missionsTitle)
    expect(t.eventMenu.sections.challenge).toBe(t.challenge.hostTitle)
    expect(t.titles.eventChallenge).toBe(t.challenge.hostTitle)
  })
})
