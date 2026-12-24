import { expect, signInAsHost, test } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { fr } from '../../../web/src/lib/i18n/fr'

/** 44 px. A box read through a sheet that slides up is a float: 43.99997 on a CI runner for a button of 44. */
const TOUCH_TARGET = 43.99

/**
 * The photo book editor on a phone (spec 47, PR 5 and its UAT fixes): the host opens the draft on a 390 px screen, touches a
 * photograph, opens the sheet that comes up from the bottom, writes a caption of their own and validates.
 *
 * What a component test cannot say: the layout (spec 53, P17). One page and no sideways scroll, four tabs and the
 * main button at the foot, a sheet that comes up with the page still in sight above it, Escape and the back gesture.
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
    await expect(phone.getByText(e.arrivalNotice)).toBeVisible()

    const noSideScroll = (): Promise<boolean> =>
      phone.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    expect(await noSideScroll()).toBe(true)

    // The main action is docked at the foot of the screen, under the four tabs, all at least 44 px high.
    const validate = phone.getByRole('button', { name: e.validate })
    const dock = await validate.boundingBox()
    expect(dock?.height ?? 0).toBeGreaterThanOrEqual(TOUCH_TARGET)
    expect((dock?.y ?? 0) + (dock?.height ?? 0)).toBeGreaterThan(780)
    const tabs = phone.getByRole('navigation', { name: e.settingsHeading })
    const names = [
      fr.admin.bookStyleLegend,
      fr.bookPage.coverLegend,
      fr.admin.bookOptionsLegend,
      fr.bookPage.groupTexts,
    ]
    for (const name of names) {
      const box = await tabs.getByRole('button', { name, exact: true }).boundingBox()
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(TOUCH_TARGET)
    }

    // The book opens on its first page (not on the blank inside of the cover), one page at a time.
    await expect(phone.getByText(/^Page 1 sur \d+$/).first()).toBeAttached()

    // A tab brings its settings up in a sheet; the back gesture puts it down and stays on the book.
    await tabs.getByRole('button', { name: fr.bookPage.coverLegend }).click()
    const settings = phone.getByRole('dialog', { name: fr.bookPage.coverLegend })
    await expect(settings).toBeVisible()
    await phone.goBack()
    await expect(settings).toBeHidden()
    await expect(validate).toBeVisible()

    // Text enlarged to 200 %: no screen of the editor runs off the side (the phone is 390 px wide).
    await phone.addStyleTag({ content: 'html { font-size: 200% !important; }' })
    await expect.poll(noSideScroll).toBe(true)
    await tabs.getByRole('button', { name: fr.bookPage.groupTexts }).click()
    const sheets = phone.getByRole('dialog')
    for (const name of names) {
      const sheet = phone.getByRole('dialog', { name, exact: true })
      if (!(await sheet.isVisible())) {
        const inside = sheets.getByRole('button', { name, exact: true })
        // A short screen keeps the tabs out of the sheet: close it and take the next one.
        if (await inside.isVisible()) await inside.click()
        else {
          await phone.keyboard.press('Escape')
          await tabs.getByRole('button', { name, exact: true }).click()
        }
      }
      await expect(sheet).toBeAttached()
      expect(await noSideScroll(), name).toBe(true)
    }
    await phone.keyboard.press('Escape')
    await phone.getByRole('button', { name: fr.admin.bookMore }).click()
    await phone.getByRole('button', { name: e.proofTitle }).click()
    expect(await noSideScroll()).toBe(true)
    await phone.keyboard.press('Escape')
    await phone.addStyleTag({ content: 'html { font-size: 100% !important; }' })

    // Turn the pages with the arrows to the photograph, touch it: the sheet comes up and the dock leaves.
    const photo = phone.getByRole('button', { name: /Léa/ }).first()
    const next = phone.getByRole('button', { name: fr.bookPage.next })
    for (let turns = 0; turns < 6 && !(await photo.isVisible()); turns++) await next.click()
    await photo.tap()
    const sheet = phone.getByRole('heading', { name: e.photoHeading, exact: true })
    await expect(sheet).toBeAttached()
    // The sheet comes up from the foot, over the tabs, and the page stays in sight above it.
    const panel = await phone.getByRole('dialog').boundingBox()
    expect(panel?.y ?? 0).toBeGreaterThan(844 * 0.3)
    expect((panel?.y ?? 0) + (panel?.height ?? 0)).toBeGreaterThan(840)
    const page = await phone.getByRole('group', { name: fr.bookPage.previewLabel }).boundingBox()
    expect((page?.y ?? 0) + (page?.height ?? 0)).toBeLessThanOrEqual((panel?.y ?? 0) + 1)

    // The sheet has a close button of 44 px; it closes by it, by touching the photograph again and by Escape.
    const close = phone.getByRole('button', { name: e.closeSheet })
    expect((await close.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(TOUCH_TARGET)
    await close.tap()
    await expect(sheet).toBeHidden()
    await expect(validate).toBeVisible()
    await photo.tap()
    await expect(sheet).toBeAttached()
    await phone.keyboard.press('Escape')
    await expect(sheet).toBeHidden()
    await photo.tap()
    await expect(sheet).toBeAttached()

    // « La mienne »: the caption is typed in the sheet.
    await phone.getByRole('button', { name: e.captionOwn }).tap()
    const caption = phone.getByRole('textbox', { name: e.captionYours })
    await caption.fill('Table 7, celle des cousins')
    await expect(phone.getByText(e.captionFitOk).first()).toBeVisible({ timeout: 15_000 })
    expect(await noSideScroll()).toBe(true)

    // The sheet is closed by its button; the dock is back and the book is validated.
    await close.tap()
    await validate.tap()
    const dialog = phone.getByRole('dialog')
    const confirm = dialog.getByRole('button', { name: e.validateConfirm })
    await expect(confirm).toBeDisabled()
    await dialog.getByRole('checkbox', { name: e.readBox }).check()
    await confirm.tap()
    // The finished book is one line (spec 53): its button opens the files.
    await phone.getByRole('button', { name: fr.admin.bookFilesOpen }).tap({ timeout: 60_000 })
    await expect(
      phone.getByRole('dialog').getByRole('link', { name: fr.admin.bookDownload }),
    ).toBeVisible()
    expect(await noSideScroll()).toBe(true)
  } finally {
    await context.close()
  }
})
