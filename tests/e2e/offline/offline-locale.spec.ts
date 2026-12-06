import { expect, test } from '../fixtures/app'
import { passPrivacyNotice } from '../fixtures/guest'
import { aPhoto } from '../fixtures/media'
import { it as italian } from '../../../web/src/lib/i18n/it'

/**
 * A guest whose phone speaks Italian keeps Italian when the venue's Wi-Fi dies.
 *
 * The language tables are lazy chunks (#674), so the shell the service worker keeps is not
 * enough on its own: the table the page actually loaded has to be in the cache too, or an
 * offline reload boots into a French fallback. Nothing cheaper sees this: the cache, the
 * worker's fetch handler and a real offline reload only meet in a real browser.
 *
 * The network is cut with `context.setOffline`, as in `offline-upload.spec.ts`; no route is stubbed.
 */

test('an Italian guest reloads offline in Italian and the outbox still works @offline', async ({
  app,
  browser,
}) => {
  const event = await app.seedEvent({ slug: 'festa', name: 'Camille & Sacha' })
  // A manual context: `test.use({ locale })` reaches the `page` fixture, not the surfaces.
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    baseURL: app.baseUrl,
    locale: 'it-IT',
  })
  try {
    const guest = await context.newPage()

    // --- Online: the join page and the upload screen, in the language the phone asked for.
    await guest.goto(`/join/${event.joinCode}`)
    await expect(
      guest.getByRole('heading', { level: 1, name: italian.join.welcome(event.name) }),
    ).toBeVisible()
    await expect(guest.locator('html')).toHaveAttribute('lang', 'it')
    const nameField = guest.getByLabel(italian.join.nameLabel)
    await nameField.fill('Léa')
    await expect(nameField).toHaveValue('Léa')
    await guest.getByRole('button', { name: italian.join.submit, exact: true }).click()
    await guest.waitForURL(/\/e\/[^/]+\/upload/)
    await passPrivacyNotice(guest)

    // The worker installs and precaches asynchronously; it is in control once it says so.
    await guest.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
      timeout: 20_000,
    })

    // --- Offline, and a real reload: nothing but the cache can answer now.
    await context.setOffline(true)
    await guest.reload()

    await expect(guest.getByRole('heading', { level: 1, name: event.name })).toBeVisible({
      timeout: 20_000,
    })
    await expect(guest.locator('html')).toHaveAttribute('lang', 'it')
    await expect(guest.getByRole('button', { name: italian.upload.addPhotosOrClips })).toBeVisible()
    await expect(guest.getByText(italian.upload.intro)).toBeVisible()

    // --- The outbox takes a photo, and says so in Italian.
    await guest.getByTestId('photo-input').setInputFiles(await aPhoto('neve', 1200, 900))
    await guest.getByRole('button', { name: italian.upload.sendCount(1) }).click()
    await expect(guest.getByTestId('upload-item-0')).toHaveAttribute('data-state', 'queued')
    await expect(guest.getByTestId('offline-waiting')).toHaveText(italian.upload.offlineTitle(1))

    // --- And it goes, once the network is back.
    await context.setOffline(false)
    await expect(guest.getByTestId('upload-item-0')).toHaveAttribute('data-state', 'done', {
      timeout: 20_000,
    })
  } finally {
    await context.close()
  }
})
