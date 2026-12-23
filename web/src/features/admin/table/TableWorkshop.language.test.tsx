import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PrintKitPage } from '../PrintKitPage'
import { fr } from '../../../lib/i18n/fr'
import { evictLocale, localeLoaders } from '../../../lib/i18n/localeTables'
import { TRANSLATIONS, registerAllTables } from '../../../lib/i18n/testing/allTables'
import {
  aMission,
  anEventDto,
  anRsvp,
  anRsvpStats,
  aRsvpSettings,
  fakeApi,
  renderWithProviders,
} from '../../../testing/renderWithProviders'
import { deferred } from '../../../testing/deferred'
import { flushPromises } from '../../../testing/flushPromises'
import { writeTablePreferences, type TablePreferences } from './tablePreferences'
import type { UiText } from '../../../lib/i18n/translations'

/**
 * A host whose console is French prints the tables in German (spec 52): every word the screen writes
 * itself (the table's label, the example person, the example challenge) is in the print language, on
 * the preview and on the paper, whenever the German table reaches the browser.
 */
const SLUG = 'camille-et-sacha'
const de = TRANSLATIONS.de.printKit
const GERMAN_LOADER = localeLoaders.de

/**
 * One guest has said yes unless a test says otherwise: with nobody, the example person is redrawn in the
 * new language, and carries along the words this file is about.
 */
const open = async (
  preferences: TablePreferences,
  {
    prompts = ['Un selfie'],
    guests = ['Zoé'],
  }: { readonly prompts?: readonly string[]; readonly guests?: readonly string[] } = {},
) => {
  writeTablePreferences(SLUG, preferences)
  renderWithProviders(<PrintKitPage />, {
    api: fakeApi({
      getEvent: vi.fn(async () => anEventDto({ slug: SLUG, name: 'Fête', status: 'live' })),
      listMissions: vi.fn(async () => ({
        items: prompts.map((prompt, at) => aMission({ id: `m${at}`, prompt })),
      })),
      rsvps: vi.fn(async () => ({
        rsvpForm: aRsvpSettings({ enabled: true, state: 'open' }),
        rsvps: guests.map((name) => anRsvp({ id: name, name, answer: 'yes' })),
        stats: anRsvpStats(),
        unseen: 0,
        rsvpDigest: false,
      })),
    }),
    route: `/admin/events/${SLUG}/print/table`,
    path: '/admin/events/:slug/print/*',
  })
  await flushPromises()
}

const textOf = (copy: 'off' | 'sheet'): string =>
  document.querySelector(`[data-print="${copy}"]`)?.textContent ?? ''

/** What the browser's print dialog lays out: the page builds the paper's own content on this event. */
const paperText = (): string => {
  act(() => void window.dispatchEvent(new Event('beforeprint')))
  return textOf('sheet')
}

afterEach(() => vi.restoreAllMocks())

describe('the print language, on a console in another language', () => {
  describe('saved from the last visit, its table still on its way when the page opens', () => {
    let german = deferred<UiText>()

    beforeEach(() => {
      german = deferred<UiText>()
      evictLocale('de')
      localeLoaders.de = () => german.promise
    })

    afterEach(() => {
      localeLoaders.de = GERMAN_LOADER
      evictLocale('de')
      registerAllTables()
    })

    const arrive = () =>
      act(async () => {
        german.resolve(TRANSLATIONS.de)
        await german.promise
      })

    it('labels a numbered table in it on the preview', async () => {
      await open({ language: 'de', object: 'defis', table: '4' })
      await arrive()

      expect(textOf('off')).toContain(de.table('4'))
      expect(textOf('off')).not.toContain(fr.printKit.table('4'))
    })

    it('labels a numbered table in it on the paper', async () => {
      await open({ language: 'de', object: 'defis', table: '4' })
      await arrive()

      expect(paperText()).toContain(de.table('4'))
      expect(paperText()).not.toContain(fr.printKit.table('4'))
    })

    it('names the example place card in it', async () => {
      await open({ language: 'de', object: 'places' }, { guests: [] })
      await arrive()

      expect(textOf('off')).toContain(de.tableKit.examplePerson.first)
      expect(textOf('off')).not.toContain(fr.printKit.tableKit.examplePerson.first)
    })

    it('writes the example challenge in it', async () => {
      await open({ language: 'de', object: 'defis' }, { prompts: [] })
      await arrive()

      expect(textOf('off')).toContain(de.tableKit.exampleMission)
      expect(textOf('off')).not.toContain(fr.printKit.tableKit.exampleMission)
    })
  })

  it('changes the label on the paper too when the host picks it on the screen', async () => {
    await open({ language: 'fr', object: 'defis', table: '4' })
    expect(textOf('off')).toContain(fr.printKit.table('4'))

    await userEvent
      .setup()
      .selectOptions(screen.getByRole('combobox', { name: fr.admin.printKitLanguage }), 'de')

    expect(textOf('off')).toContain(de.table('4'))
    expect(paperText()).toContain(de.table('4'))
    expect(paperText()).not.toContain(fr.printKit.table('4'))
  })
})
