import { csrfHeaders, expect, signInAsHost, test } from '../fixtures/app'
import { fitViolations } from '../fixtures/textFit'
import { fittedTexts } from '../fixtures/fittedTexts'
import { seedTableEvent } from '../fixtures/tableEvent'
import { fr } from '../../../web/src/lib/i18n/fr'
import { tableFloorCqw } from '../../../web/src/lib/print/tableDesigns'
import type { Page } from '@playwright/test'

/**
 * No text of the Essentiel table designs is ever cut (spec 52 §6), measured in a real browser on the
 * host's real Table screen, on each object, in print media: a realistic evening, then the limits
 * (a title of 80 letters (the longest name), challenges of 60, long dishes, a long double name). The floor is the
 * object's own, in millimetres on paper (`TABLE_FLOOR_MM`), a different cqw on each face.
 */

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

const measureAll = async (page: Page): Promise<void> => {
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

test('with reduced motion, the table objects are fitted as they are without it', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-fit-reduced-motion')
  const url = app.url(`/admin/events/${event.slug}/print/table`)
  await host.goto(url)
  for (const [object, label] of [OBJECTS[0], OBJECTS[2]]) {
    const read = async (reducedMotion: 'no-preference' | 'reduce') => {
      await host.emulateMedia({ media: 'screen', reducedMotion })
      await host.goto(url)
      await choose(host, label)
      return fittedTexts(host)
    }
    const usual = await read('no-preference')
    expect(await read('reduce'), object).toEqual(usual)
  }
})

test('the paper copy is measured at the size of the paper', async ({ app, surfaces }) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-fit-true-size')
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
  // A landscape sheet laid out smaller on screen was fitted there, then wrapped one line more on paper.
  const faceWidth = (sheet: string) =>
    host.evaluate(
      (name) =>
        document.querySelector<HTMLElement>(
          `[data-print="sheet"] [data-sheet="${name}"] [data-print-card]`,
        )?.offsetWidth,
      sheet,
    )
  for (const [object, label] of OBJECTS) {
    await choose(host, label)
    const printed = await faceWidth(object)
    await host.emulateMedia({ media: 'screen' })
    expect(printed, object).toBeGreaterThan(0)
    expect(await faceWidth(object), object).toBe(printed)
  }
})

test('the limits fit on every object, or say so', async ({ app, surfaces }) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-fit-limits')
  const headers = await csrfHeaders(host.request, app)
  const long = (n: number, word: string) => `${word} `.repeat(n).trim().slice(0, n)
  await host.request.patch(app.url(`/api/events/${event.slug}`), {
    headers,
    data: { name: long(80, 'Anniversaire de Marie-Charlotte') },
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
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
  await measureAll(host)
})
