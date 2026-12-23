import { closeQuietly, csrfHeaders, expect, signInAsHost, test } from '../fixtures/app'
import { decodeQr } from '../fixtures/qrDecode'
import { MENU, MISSIONS, REPLIES, seedTableEvent } from '../fixtures/tableEvent'
import { fr } from '../../../web/src/lib/i18n/fr'
import { TRANSLATIONS } from '../../../web/src/lib/i18n/testing/allTables'
import type { Browser, Page } from '@playwright/test'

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

/** Every fitted text of the first face on the preview, with its size in `cqw` of the card. */
const fittedTexts = (page: Page): Promise<readonly string[]> =>
  page.evaluate(() => {
    const card = document.querySelector<HTMLElement>('[data-print="off"] [data-print-card]')
    if (card === null) return []
    return [...card.querySelectorAll<HTMLElement>('[data-fit]')].map((text) => {
      const cqw = (parseFloat(getComputedStyle(text).fontSize) / card.offsetWidth) * 100
      return `${text.textContent}: ${cqw.toFixed(1)}`
    })
  })

/** How many of them the fit had to shrink: with none, two equal lists would say nothing about it. */
const shrunkTexts = (page: Page): Promise<number> =>
  page
    .locator('[data-print="off"] [data-print-card] [data-fit]')
    .evaluateAll(
      (texts) => texts.filter((text) => (text as HTMLElement).style.fontSize !== '').length,
    )

/** A page of the host's, on a console in `locale`, with what this device kept from the last visit. */
const consoleIn = async (
  { browser, host }: { readonly browser: Browser; readonly host: Page },
  locale: 'de' | 'fr',
  url: string,
  kept: { readonly key: string; readonly value: object },
): Promise<Page> => {
  const context = await browser.newContext({
    locale,
    storageState: await host.context().storageState(),
  })
  await context.addInitScript(
    ([key, value]) => localStorage.setItem(key as string, value as string),
    [kept.key, JSON.stringify(kept.value)],
  )
  const page = await context.newPage()
  await page.goto(url)
  await expect(page.locator('html')).toHaveAttribute('lang', locale)
  return page
}

const DE = TRANSLATIONS.de.printKit

test('a German table card is drawn from a French console as from a German one', async ({
  app,
  browser,
  surfaces,
}) => {
  // On the French console the German words come after the page, so after the first fit, and their web
  // fonts after them. No table number here: its label changes with the language, which measures again
  // by itself and would hide the rule. Bistrot shrank its title for a wide fallback face; Marché let
  // its own spill out of its box.
  const { host } = surfaces
  await signInAsHost(host, app)
  const { slug } = await seedTableEvent(host, app, 'table-print-language')
  const words = {
    bistrot: DE.tableKit.bistrot.loyaltyTitle,
    marche: DE.tableKit.marche.listTitle,
  }
  for (const collection of ['bistrot', 'marche'] as const) {
    const drawnFrom = async (locale: 'de' | 'fr') => {
      const page = await consoleIn(
        { browser, host },
        locale,
        app.url(`/admin/events/${slug}/print/table`),
        {
          key: `eventslide.table.${slug}`,
          value: { v: 1, savedAt: Date.now(), object: 'defis', language: 'de', collection },
        },
      )
      await expect(page.locator('[data-print="off"]')).toContainText(words[collection])
      // The challenges come by their own request: until then the card shows an example.
      await expect(page.locator('[data-print="off"]')).toContainText(
        MISSIONS[MISSIONS.length - 1] as string,
      )
      await page.evaluate(() => document.fonts.ready)
      return page
    }
    const german = await drawnFrom('de')
    const reference = await fittedTexts(german)
    expect(reference.length, collection).toBeGreaterThan(3)
    expect(await shrunkTexts(german), collection).toBeGreaterThan(0)
    const french = await drawnFrom('fr')
    await expect.poll(() => fittedTexts(french), collection).toEqual(reference)
    await closeQuietly(german.context())
    await closeQuietly(french.context())
  }
})

/**
 * The cards page fits with the same hook, in a sheet of fixed size: no resize tells that the German
 * texts have come. Kept from the last visit, they come before their web fonts, which the fit has to
 * wait for; picked on the screen, the fonts are there and only the texts are new.
 */
for (const [how, saved] of [
  ['kept from the last visit', 'de'],
  ['picked on the screen', 'fr'],
] as const) {
  test(`a German card is drawn from a French console as from a German one, the language ${how}`, async ({
    app,
    browser,
    surfaces,
  }) => {
    const { host } = surfaces
    await signInAsHost(host, app)
    const { slug } = await seedTableEvent(host, app, 'card-print-language')
    const renamed = await host.request.patch(app.url(`/api/events/${slug}`), {
      headers: await csrfHeaders(host.request, app),
      data: { name: 'Anniversaire surprise de Marie-Charlotte et de Jean-Baptiste' },
    })
    expect(renamed.status()).toBe(200)
    const drawnFrom = async (locale: 'de' | 'fr', language: 'de' | 'fr') => {
      const page = await consoleIn(
        { browser, host },
        locale,
        app.url(`/admin/events/${slug}/print`),
        {
          key: `eventslide.print.${slug}`,
          value: { language, design: 'conserve' },
        },
      )
      await expect(page.locator('[data-print="off"] [data-print-card]')).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      return page
    }
    const german = await drawnFrom('de', 'de')
    await expect(german.locator('[data-print="off"]')).toContainText(DE.title)
    const reference = await fittedTexts(german)
    expect(await shrunkTexts(german)).toBeGreaterThan(0)

    const french = await drawnFrom('fr', saved)
    await french.getByRole('combobox', { name: fr.admin.printKitLanguage }).selectOption('de')

    await expect.poll(() => fittedTexts(french)).toEqual(reference)
    await closeQuietly(german.context())
    await closeQuietly(french.context())
  })
}
