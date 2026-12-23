import { expect, signInAsHost, test } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The photo book editor on a phone (spec 47, PR 5 and its UAT fixes): the host opens the draft on a 390 px screen, touches a
 * photograph, opens the sheet that comes up from the bottom, writes a caption of their own and validates.
 *
 * What a component test cannot say: the layout. One column and no sideways scroll, the tabs in one row that
 * slides, the sheet pinned to the foot of the screen with the page still in view above it, and the two
 * actions docked at the foot when no sheet is open.
 */

test('a host writes the caption of a photograph on a phone and validates the book', async ({
  app,
  surfaces,
  browser,
}, testInfo) => {
  test.skip(!testInfo.project.name.endsWith('-mobile'), 'the phone run')
  const { guest, host } = surfaces
  const e = fr.bookEditor
  const event = await app.seedEvent({ slug: 'livre-telephone', name: 'Camille & Sacha' })
  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa' })
  await signInAsHost(host, app)
  await host.goto(app.url(`/admin/events/${event.slug}/moderation`))
  await host
    .getByTestId('moderation-card')
    .first()
    .getByRole('button', { name: /Publier/i })
    .click()
  await host.getByRole('button', { name: fr.moderation.filterPublished }).click()
  await expect(host.getByTestId('moderation-card')).toHaveCount(1)

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    baseURL: app.baseUrl,
    locale: SUITE_LOCALE,
  })
  try {
    const phone = await context.newPage()
    await signInAsHost(phone, app)
    await phone.goto(app.url(`/admin/events/${event.slug}/book`))
    // The page-by-page editor is one of the gestures of the « … » menu.
    await phone.getByRole('button', { name: fr.admin.bookMore }).click()
    await phone.getByRole('button', { name: e.open }).click()
    await expect(phone.getByRole('heading', { name: e.proofTitle })).toBeVisible()

    const noSideScroll = (): Promise<boolean> =>
      phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(await noSideScroll()).toBe(true)

    // The tabs are one row, not two: they slide.
    const tabs = phone.getByRole('tablist', { name: e.tabsLabel })
    const [first, last] = await Promise.all([
      phone.getByRole('tab', { name: e.tabSettings }).boundingBox(),
      phone.getByRole('tab', { name: e.tabTexts }).boundingBox(),
    ])
    expect(Math.abs((first?.y ?? 0) - (last?.y ?? 99))).toBeLessThan(2)
    await expect(tabs).toBeVisible()

    // The two actions are docked at the foot of the screen, at least 44 px high.
    const validate = phone.getByRole('button', { name: e.validate })
    const dock = await validate.boundingBox()
    expect(dock?.height ?? 0).toBeGreaterThanOrEqual(44)
    expect((dock?.y ?? 0) + (dock?.height ?? 0)).toBeGreaterThan(780)

    // The book opens on its first page (not on the blank inside of the cover), with one numbering.
    await expect(phone.getByText(/^1 \/ \d+$/)).toBeVisible()

    // The tabs come before the docked actions for the keyboard and a screen reader.
    const tabBeforeDock = await phone.evaluate(
      ({ tabName, dockName }) => {
        const tab = [...document.querySelectorAll('[role=tab]')].find((n) =>
          n.textContent?.includes(tabName),
        )
        const dockButton = [...document.querySelectorAll('button')].find(
          (n) => n.textContent?.trim() === dockName,
        )
        return tab !== undefined && dockButton !== undefined
          ? Boolean(tab.compareDocumentPosition(dockButton) & Node.DOCUMENT_POSITION_FOLLOWING)
          : false
      },
      { tabName: e.tabSettings, dockName: e.validate },
    )
    expect(tabBeforeDock).toBe(true)

    // Text enlarged to 200 %: no screen of the editor runs off the side (the phone is 390 px wide).
    await phone.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    for (const tab of [e.tabSettings, e.tabProof, e.tabEdit, e.tabTexts]) {
      await phone.getByRole('tab', { name: tab }).click()
      await expect
        .poll(() => phone.evaluate(() => document.documentElement.scrollWidth), {
          message: `the ${tab} tab at 200 %`,
        })
        .toBeLessThanOrEqual(390)
    }
    await phone.addStyleTag({ content: 'html { font-size: 100% !important; }' })

    // Turn the pages with the arrows to the photograph, touch it: the sheet comes up and the dock leaves.
    await phone.getByRole('tab', { name: e.tabEdit }).click()
    const photo = phone.getByRole('button', { name: /Léa/ }).first()
    const next = phone.getByRole('button', { name: fr.bookPage.next })
    for (let turns = 0; turns < 6 && !(await photo.isVisible()); turns++) await next.click()
    await photo.tap()
    const sheet = phone.getByRole('heading', { name: e.photoHeading, exact: true })
    await expect(sheet).toBeVisible()
    await expect(validate).toBeHidden()
    const heading = await sheet.boundingBox()
    expect(heading?.y ?? 0).toBeGreaterThan(844 * 0.4)

    // The sheet has a close button of 44 px; it closes by it, by touching the photograph again and by Escape.
    const close = phone.getByRole('button', { name: e.closeSheet })
    expect((await close.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44)
    await close.tap()
    await expect(sheet).toBeHidden()
    await expect(validate).toBeVisible()
    await photo.tap()
    await expect(sheet).toBeVisible()
    await photo.tap()
    await expect(sheet).toBeHidden()
    await photo.tap()
    await expect(sheet).toBeVisible()
    await phone.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await photo.tap()
    await expect(sheet).toBeVisible()

    // « La mienne »: the caption is typed in the sheet.
    await phone.getByRole('button', { name: e.captionOwn }).tap()
    const caption = phone.getByRole('textbox', { name: e.captionYours })
    await caption.fill('Table 7, celle des cousins')
    await expect(phone.getByText(e.captionFitOk).first()).toBeVisible({ timeout: 15_000 })
    expect(await noSideScroll()).toBe(true)

    // The sheet is closed by choosing another tab; the dock is back and the book is validated.
    await phone.getByRole('tab', { name: e.tabProof }).tap()
    await validate.tap()
    const dialog = phone.getByRole('dialog')
    const confirm = dialog.getByRole('button', { name: e.validateConfirm })
    await expect(confirm).toBeDisabled()
    await dialog.getByRole('checkbox', { name: e.readBox }).check()
    await confirm.tap()
    await expect(phone.getByRole('link', { name: fr.admin.bookDownload })).toBeVisible({
      timeout: 60_000,
    })
    expect(await noSideScroll()).toBe(true)
  } finally {
    await context.close()
  }
})
