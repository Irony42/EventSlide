import { expect, test } from '../fixtures/app'
import { passPrivacyNotice } from '../fixtures/guest'
import { aPhoto } from '../fixtures/media'
import { saved } from '../fixtures/settingsPage'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { fr } from '../../../web/src/lib/i18n/fr'
import type { Page } from '@playwright/test'

/**
 * Spec 55, the guest's side (PR 3C): one send button while a word is written, the album link said
 * where a door stays shut, and the shared album on a laptop and under a finger.
 */

const join = async (page: Page, joinCode: string): Promise<void> => {
  await page.goto(`/join/${joinCode}`)
  await page.getByRole('button', { name: fr.join.submit }).click()
  await page.waitForURL(/\/e\/[^/]+\/upload/)
}

test('the photo pane folds to one line while a guestbook message is written, and that line brings it back', async ({
  app,
  surfaces,
}) => {
  const { guest } = surfaces
  const event = await app.seedEvent({
    slug: 'livre-ecrit',
    name: 'Camille & Sacha',
    template: 'wedding',
  })
  await join(guest, event.joinCode)
  await passPrivacyNotice(guest)
  await guest.getByTestId('photo-input').setInputFiles([await aPhoto('confettis')])
  const pane = guest.getByTestId('upload-composer')
  const sendPhoto = pane.getByRole('button', { name: fr.upload.sendCount(1) })
  await expect(sendPhoto).toBeVisible()

  await guest.getByRole('button', { name: fr.guestbook.open }).click()

  await expect(guest.getByRole('button', { name: fr.guestbook.send })).toBeVisible()
  await expect(sendPhoto).toBeHidden()
  const line = pane.getByRole('button', { name: fr.upload.writingPhotos(1) })
  await expect(line).toBeVisible()
  // One line, not the room the pane took.
  expect((await pane.boundingBox())?.height).toBeLessThan(100)

  await line.click()
  await expect(sendPhoto).toBeVisible()
  await expect(guest.getByRole('button', { name: fr.guestbook.send })).toHaveCount(0)
})

test('a code that opens nothing and a page reached without a session say where the album is', async ({
  surfaces,
}) => {
  const { guest } = surfaces
  await guest.goto('/join/ZZZZZZ')
  await guest.getByRole('button', { name: fr.join.submit }).click()
  await expect(guest.getByText(fr.join.albumHint)).toBeVisible()

  for (const screen of ['upload', 'photos']) {
    await guest.goto(`/e/nulle-part/${screen}`)
    await expect(guest.getByText(fr.join.albumHint)).toBeVisible()
  }
})

test('a short shared album is centred on a laptop, and a finger turns its photographs', async ({
  app,
  surfaces,
  browser,
}) => {
  const { guest, host } = surfaces
  const event = await app.seedEvent({ slug: 'album-court', name: 'Petit album' })
  await host.goto(`/admin/events/${event.slug}/settings`)
  await host.getByRole('radio', { name: fr.admin.moderationAuto }).click()
  await saved(host, () =>
    host.getByRole('dialog').getByRole('button', { name: fr.admin.moderationAuto }).click(),
  )
  await join(guest, event.joinCode)
  await passPrivacyNotice(guest)
  await guest
    .getByTestId('photo-input')
    .setInputFiles([await aPhoto('premiere'), await aPhoto('seconde')])
  await guest.getByRole('button', { name: fr.upload.sendCount(2) }).click()
  await expect(guest.getByTestId('upload-item-1')).toHaveAttribute('data-state', 'done')

  await host.goto(app.url(`/admin/events/${event.slug}/share`))
  const panel = host
    .locator('section')
    .filter({ has: host.getByRole('heading', { name: 'Partager l’album' }) })
  await panel.getByRole('button', { name: 'Créer le lien' }).click()
  const address = panel.getByLabel('Adresse du lien')
  await expect(address).toHaveValue(/\/g\//)

  const relativeContext = await browser.newContext({
    locale: SUITE_LOCALE,
    viewport: { width: 1366, height: 768 },
    hasTouch: true,
  })
  const relative = await relativeContext.newPage()
  try {
    await relative.goto(await address.inputValue())
    const tiles = relative.getByRole('button', { name: /Agrandir la photo/ })
    await expect(tiles).toHaveCount(2)
    const [left, right] = [await tiles.first().boundingBox(), await tiles.last().boundingBox()]
    if (left === null || right === null) throw new Error('no tiles')
    // The two of them sit in the middle of the screen, not against its left edge.
    expect(Math.abs((left.x + right.x + right.width) / 2 - 1366 / 2)).toBeLessThanOrEqual(10)

    await tiles.first().click()
    await expect(relative.getByRole('dialog', { name: fr.gallery.viewerTitle(1, 2) })).toBeVisible()
    // Plain events carrying the points: WebKit offers no `Touch` constructor to a page.
    await relative
      .getByRole('dialog')
      .locator('figure img')
      .evaluate((image) => {
        const fire = (type: string, key: 'touches' | 'changedTouches', x: number) => {
          const event = new Event(type, { bubbles: true })
          Object.defineProperty(event, 'touches', {
            value: key === 'touches' ? [{ clientX: x, clientY: 300 }] : [],
          })
          Object.defineProperty(event, 'changedTouches', { value: [{ clientX: x, clientY: 300 }] })
          image.dispatchEvent(event)
        }
        fire('touchstart', 'touches', 400)
        fire('touchend', 'changedTouches', 200)
      })
    await expect(relative.getByRole('dialog', { name: fr.gallery.viewerTitle(2, 2) })).toBeVisible()
  } finally {
    await relativeContext.close()
  }
})
