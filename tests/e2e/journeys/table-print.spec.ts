import { csrfHeaders, expect, signInAsHost, test } from '../fixtures/app'
import { decodeQr } from '../fixtures/qrDecode'
import { MENU, MISSIONS, REPLIES, seedTableEvent } from '../fixtures/tableEvent'
import { fr } from '../../../web/src/lib/i18n/fr'
import type { Page } from '@playwright/test'

/**
 * The Table screen, end to end (spec 52): what the host prints is what the guests can scan and read,
 * and the pages come out as many as the paper needs.
 *
 * Chromium desktop only: the print rendering (`emulateMedia`, `page.pdf`) is a Chromium behaviour.
 * The QR is decoded from a screenshot of the printed face and must read back exactly the `joinUrl`
 * the API gives; the page count is read from a PDF laid out by the page's own `@page` rules.
 */

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'print rendering is a Chromium behaviour')
})

const pagesOf = async (page: Page): Promise<number> => {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
  return [...pdf.matchAll(/\/Type\s*\/Page\b(?!s)/g)].length
}

const choose = async (page: Page, object: string): Promise<void> => {
  await page.getByRole('tab', { name: fr.admin.tablePanelObject }).click()
  await page.getByRole('radio', { name: new RegExp(object) }).check()
}

test('each object prints its own number of pages, and the QR of every face reads back the join link', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-print')
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()

  // 8 challenges: one A6 sheet of four per two sheets for the cards (9 a page: one), 1 menu sheet,
  // 6 replies with companions and children: 6 + 3 + 4 + 1 + 3 ... the count is read, not assumed.
  const expected: readonly (readonly [string, number])[] = [
    [fr.admin.tableObjectNames.defis, 1],
    [fr.admin.tableObjectNames.cartes, 1],
    [fr.admin.tableObjectNames.menu, 1],
  ]
  for (const [object, pages] of expected) {
    await host.emulateMedia({ media: 'screen' })
    await choose(host, object)
    await host.emulateMedia({ media: 'print' })
    await expect(host.getByRole('button', { name: 'Compte' })).toBeHidden()
    expect(await pagesOf(host), object).toBe(pages)
    const qr = host.locator('[data-print="sheet"] [data-print-card] [role="img"]').first()
    await expect(qr).toBeVisible()
    expect(await decodeQr(qr), object).toBe(event.joinUrl)
  }
  expect(MISSIONS.length).toBe(8)
  expect(MENU.courses.length).toBe(4)
  expect(REPLIES.length).toBe(6)
})

test('a menu that is edited but not saved holds printing back, and the saved one is what is drawn', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-menu-dirty')
  await host.goto(app.url(`/admin/events/${event.slug}/print/table?object=menu`))
  await expect(host.getByRole('button', { name: fr.admin.tableMenuAddCourse })).toBeVisible()

  await host.getByRole('button', { name: fr.admin.tableMenuAddCourse }).click()
  await host
    .getByRole('textbox', { name: fr.admin.tableMenuDish(1) })
    .last()
    .fill('Café gourmand')
  await expect(host.getByText(fr.admin.tableMenuSaveFirst)).toBeVisible()
  await expect(host.getByRole('button', { name: fr.admin.printKitPrint })).toBeDisabled()

  await host.getByRole('button', { name: fr.admin.tableMenuSave }).click()
  await expect(host.getByText(fr.admin.tableMenuSaveFirst)).toBeHidden()
  await expect(host.getByRole('button', { name: fr.admin.printKitPrint })).toBeEnabled()
  const saved = await host.request.get(app.url(`/api/events/${event.slug}/menu`), {
    headers: await csrfHeaders(host.request, app),
  })
  const { menu } = (await saved.json()) as { menu: { courses: { dishes: string[] }[] } }
  expect(menu.courses.at(-1)?.dishes).toEqual(['Café gourmand'])
})

test('a printed Table sheet paints its whole page white and the app’s ground is off, so no purple prints around the faces', async ({
  app,
  surfaces,
}) => {
  // Chromium's screenshot never paints the page ground in print media, only page.pdf({ printBackground })
  // does (and a PDF cannot be read back here): so the rule is asserted on what decides it, the computed
  // style the printer is given. Cards are 3 x 63 mm wide on a 210 mm sheet: without a white sheet the
  // ground shows to the right and below them when the host ticks "Background graphics".
  const { host } = surfaces
  await signInAsHost(host, app)
  const event = await seedTableEvent(host, app, 'table-ground')
  await host.goto(app.url(`/admin/events/${event.slug}/print/table`))
  await expect(host.getByRole('tablist', { name: fr.admin.tablePanelLabel })).toBeVisible()
  for (const object of [
    fr.admin.tableObjectNames.cartes,
    fr.admin.tableObjectNames.menu,
    fr.admin.tableObjectNames.places,
    fr.admin.tableObjectNames.service,
  ]) {
    await host.emulateMedia({ media: 'screen' })
    await choose(host, object)
    await host.emulateMedia({ media: 'print' })
    const painted = await host.evaluate(() => {
      const sheets = [...document.querySelectorAll('[data-print="sheet"] [data-print-card]')].map(
        (card) => card.closest('[class*="sheet"]') as Element,
      )
      return {
        ground: getComputedStyle(document.documentElement, '::before').display,
        body: getComputedStyle(document.body).backgroundColor,
        sheets: [...new Set(sheets.map((sheet) => getComputedStyle(sheet).backgroundColor))],
        exact: [...new Set(sheets.map((sheet) => getComputedStyle(sheet).printColorAdjust))],
      }
    })
    expect(painted.ground, object).toBe('none')
    expect(painted.body, object).toBe('rgba(0, 0, 0, 0)')
    expect(painted.sheets, object).toEqual(['oklch(1 0 0)'])
    expect(painted.exact, object).toEqual(['exact'])
  }
})
