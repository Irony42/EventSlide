import { expect, test } from '../fixtures/app'
import { passPrivacyNotice } from '../fixtures/guest'
import { aPhoto } from '../fixtures/media'
import { SUPPORTED_LOCALES } from '../../../web/src/lib/i18n/locale'
import { TRANSLATIONS } from '../../../web/src/lib/i18n/testing/allTables'

/**
 * The queued photo's status stays inside its pill, in every language, on a narrow phone.
 *
 * "Will go as soon as the network is back" and "Wird gesendet, sobald das Netz wieder da ist" are
 * longer than the room beside the thumbnail on a 360 px phone. The badge is capped to its box
 * (8b5c0d23) and kept on one line by design, so the words ran past its border; the queue lets it
 * wrap instead, as `MyPhotos` does. Only a real layout measures text, so this lives here, next to
 * the offline journeys that reach the `queued` state the honest way: a cut network.
 */

for (const locale of SUPPORTED_LOCALES) {
  test(`the "waiting for the network" status fits its pill in ${locale} @offline`, async ({
    app,
    browser,
  }) => {
    const t = TRANSLATIONS[locale]
    const event = await app.seedEvent({ slug: `pastille-${locale}`, name: 'Camille & Sacha' })
    const context = await browser.newContext({
      viewport: { width: 360, height: 780 },
      baseURL: app.baseUrl,
      locale,
    })
    try {
      const guest = await context.newPage()
      await guest.goto(`/join/${event.joinCode}`)
      await guest.getByLabel(t.join.nameLabel).fill('Léa')
      await guest.getByRole('button', { name: t.join.submit, exact: true }).click()
      await guest.waitForURL(/\/e\/[^/]+\/upload/)
      await passPrivacyNotice(guest)

      await context.setOffline(true)
      await guest.getByTestId('photo-input').setInputFiles(await aPhoto('neige', 1200, 900))
      await guest.getByRole('button', { name: t.upload.sendCount(1) }).click()
      const row = guest.getByTestId('upload-item-0')
      await expect(row).toHaveAttribute('data-state', 'queued')

      const status = row.getByText(t.upload.itemQueued, { exact: true })
      await expect(status).toBeVisible()
      const cross = row.getByRole('button', { name: t.upload.removeItem(1) })
      const fit = await status.evaluate(
        (pill, button) => {
          // Where the words are drawn, which is what ran under the cross: not the pill's box.
          const words = document.createRange()
          words.selectNodeContents(pill)
          const ink = words.getBoundingClientRect()
          const x = (button as HTMLElement).getBoundingClientRect()
          const apart =
            ink.right <= x.left || x.right <= ink.left || ink.bottom <= x.top || x.bottom <= ink.top
          return { overflow: pill.scrollWidth - pill.clientWidth, apart }
        },
        await cross.elementHandle(),
      )
      // The words stay inside the pill's border, and clear of the cross beside it.
      expect(fit.overflow).toBeLessThanOrEqual(0)
      expect(fit.apart).toBe(true)
    } finally {
      await context.close()
    }
  })
}
