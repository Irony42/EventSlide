import { csrfHeaders, expect, signInAsHost, test } from '../fixtures/app'
import { fitViolations } from '../fixtures/textFit'
import { seedTableEvent } from '../fixtures/tableEvent'
import { fr } from '../../../web/src/lib/i18n/fr'
import { tableFloorCqw } from '../../../web/src/lib/print/tableDesigns'
import type { Page } from '@playwright/test'

/**
 * No text of the Jeux table designs is ever cut (spec 52 §6), measured in a real browser on the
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

/**
 * A pictogram of the board (goose, bridge, well) never touches a text of its square: its number sits
 * above it, its caption below, whatever the square and the cell's height.
 */
const drawingsOverlapping = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const found: string[] = []
    for (const drawing of document.querySelectorAll<HTMLElement>('[data-drawing]')) {
      const box = drawing.getBoundingClientRect()
      const cell = drawing.parentElement?.getBoundingClientRect()
      for (const text of drawing.parentElement?.querySelectorAll<HTMLElement>('[data-text]') ??
        []) {
        const rect = text.getBoundingClientRect()
        const apart = rect.bottom <= box.top + 0.5 || rect.top >= box.bottom - 0.5
        if (!apart) found.push(`"${(text.textContent ?? '').slice(0, 20)}" touches a pictogram`)
      }
      if (cell !== undefined && (box.top < cell.top - 0.5 || box.bottom > cell.bottom + 0.5)) {
        found.push('a pictogram leaves its square')
      }
    }
    return found
  })

const measureAll = async (page: Page): Promise<void> => {
  await page.emulateMedia({ media: 'screen' })
  await page.getByRole('tab', { name: fr.admin.tablePanelCollection }).click()
  await page
    .getByRole('button', {
      name: fr.admin.tableCollectionPreview(fr.admin.tableCollectionNames.jeux),
    })
    .click()
  for (const [object, label] of OBJECTS) {
    await choose(page, label)
    await page.evaluate(() => document.fonts.ready)
    const violations = await fitViolations(page, tableFloorCqw(object, 'board'))
    expect(violations, object).toEqual([])
    if (object === 'defis') expect(await drawingsOverlapping(page), 'pictograms').toEqual([])
  }
}

test('the realistic evening fits on every object', async ({ app, surfaces }) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-fit-jeux-realistic')
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
  await measureAll(host)
})

test('the limits fit on every object, or say so', async ({ app, surfaces }) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-fit-jeux-limits')
  const headers = await csrfHeaders(host.request, app)
  const long = (n: number, word: string) => `${word} `.repeat(n).trim().slice(0, n)
  await host.request.patch(app.url(`/api/events/${event.slug}`), {
    headers,
    data: { name: long(60, 'Anniversaire de Marie-Charlotte') },
  })
  // Twelve challenges, the last four of the full 60 characters.
  for (const prompt of [
    long(60, 'Un selfie de toute la table devant le gâteau'),
    long(60, 'Les mains en l’air pendant la photo de groupe'),
    long(60, 'Le plus beau sourire de la soirée, en gros plan'),
    long(60, 'Une photo avec la personne que vous ne connaissiez pas'),
  ]) {
    await host.request.post(app.url(`/api/events/${event.slug}/missions`), {
      headers,
      data: { prompt, scope: 'guest' },
    })
  }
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
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
  await measureAll(host)
})
