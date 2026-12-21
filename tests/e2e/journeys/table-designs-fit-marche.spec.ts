import { csrfHeaders, expect, signInAsHost, test } from '../fixtures/app'
import { fitViolations } from '../fixtures/textFit'
import { seedTableEvent } from '../fixtures/tableEvent'
import { fr } from '../../../web/src/lib/i18n/fr'
import { tableFloorCqw } from '../../../web/src/lib/print/tableDesigns'
import type { Page } from '@playwright/test'

/**
 * No text of the Marché table designs is ever cut (spec 52 §6), measured in a real browser on the
 * host's real Table screen, on each object, in print media: a realistic evening, then the limits
 * (a title of 60 letters, challenges of 60, long dishes, a long double name). The floor is the
 * object's own, in millimetres on paper (`TABLE_FLOOR_MM`), a different cqw on each face.
 */

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'text metrics are a Chromium behaviour')
})

const OBJECTS = [
  ['defis', fr.admin.tableObjectNames.defis],
  ['cartes', fr.admin.tableObjectNames.cartes],
  ['menu', fr.admin.tableObjectNames.menu],
  ['places', fr.admin.tableObjectNames.places],
] as const

const choose = async (page: Page, object: string): Promise<void> => {
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('tab', { name: fr.admin.tablePanelObject }).click()
  await page.getByRole('radio', { name: new RegExp(object) }).check()
  await page.emulateMedia({ media: 'print' })
}

/** The rail's « Collection » entry, then the Marché button: the choice is kept for the screen's other entries. */
const chooseMarche = async (page: Page): Promise<void> => {
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('tab', { name: fr.admin.tablePanelCollection }).click()
  const button = page.getByRole('button', {
    name: fr.admin.tableCollectionPreview(fr.admin.tableCollectionNames.marche),
  })
  await button.click()
  await expect(button).toHaveAttribute('aria-pressed', 'true')
}

const measureAll = async (page: Page): Promise<void> => {
  await chooseMarche(page)
  for (const [object, label] of OBJECTS) {
    await choose(page, label)
    await page.evaluate(() => document.fonts.ready)
    const violations = await fitViolations(page, tableFloorCqw(object, 'a6'))
    expect(violations, object).toEqual([])
  }
}

test('the realistic evening fits on every object', async ({ app, surfaces }) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-fit-realistic')
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
  await measureAll(host)
})

test('the limits fit on every object, or say so', async ({ app, surfaces }) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-fit-limits')
  const headers = await csrfHeaders(host.request, app)
  const long = (n: number, word: string) => `${word} `.repeat(n).trim().slice(0, n)
  await host.request.patch(app.url(`/api/events/${event.slug}`), {
    headers,
    data: { name: long(60, 'Anniversaire de Marie-Charlotte') },
  })
  await host.request.put(app.url(`/api/events/${event.slug}/menu`), {
    headers,
    data: {
      courses: [
        {
          label: long(30, 'Mise en bouche'),
          dishes: [long(80, 'Velouté de potimarron aux éclats de châtaigne')],
        },
        { label: long(30, 'Plat'), dishes: [long(80, 'Suprême de volaille jaune'), 'Risotto'] },
      ],
      showOnInvite: true,
    },
  })
  // Twelve challenges of sixty letters, and names the hand-lettered faces cannot all draw.
  for (const n of [1, 2, 3, 4]) {
    const made = await host.request.post(app.url(`/api/events/${event.slug}/missions`), {
      headers,
      data: { prompt: long(60, `Un défi de soixante lettres, numéro ${n}`), scope: 'guest' },
    })
    expect(made.status()).toBe(201)
  }
  for (const name of [
    'Anne-Sophie de la Rochefoucauld-Montmorency-Delacroix-Villeneuve',
    'Łukasz Żółć-Wiśniewski',
    'Анастасия Ковальчук',
  ]) {
    const added = await host.request.post(app.url(`/api/events/${event.slug}/rsvps`), {
      headers,
      data: {
        name: name.slice(0, 60),
        answer: 'yes',
        adults: 1,
        kids: 0,
        companions: [],
        meals: ['Végétarien'],
      },
    })
    expect(added.status()).toBe(201)
  }
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
  await measureAll(host)
})
