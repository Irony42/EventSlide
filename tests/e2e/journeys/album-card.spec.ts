import type { Page } from '@playwright/test'
import { csrfHeaders, expect, test, type Surfaces } from '../fixtures/app'
import type { TestApp } from '../fixtures/startTestApp'
import { passPrivacyNotice } from '../fixtures/guest'
import { jpegWithLocation } from '../fixtures/media'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The day after: the card that sends the album to the guests, on the home page of a closed event.
 *
 * What the component tests cannot say is that the whole chain holds in a real browser, on a real server:
 * photographs a guest sent and the host published are counted as published, the closed event shows the card, one click makes
 * the link through the existing route, the address and the message appear once, and on the next load the link exists, so the
 * card is gone and the share panel says until when it opens. "Non merci" is the host's, per device, and survives a reload.
 */

/** A closed event with three published photographs: the evening a host sends an album for. */
const aFinishedEvening = async (app: TestApp, surfaces: Surfaces, slug: string) => {
  const { guest, host } = surfaces
  const event = await app.seedEvent({ slug, name: 'Camille & Sacha' })

  await guest.goto(app.url(`/join/${event.joinCode}`))
  await guest.getByRole('button', { name: /Rejoindre/i }).click()
  await guest.waitForURL(/\/e\/[^/]+\/upload/)
  await passPrivacyNotice(guest)
  await guest
    .getByTestId('photo-input')
    .setInputFiles([
      await jpegWithLocation('un'),
      await jpegWithLocation('deux'),
      await jpegWithLocation('trois'),
    ])
  await guest.getByRole('button', { name: /Envoyer/i }).click()
  for (const index of [0, 1, 2]) {
    await expect(guest.getByTestId(`upload-item-${index}`)).toHaveAttribute('data-state', 'done')
  }

  await host.goto(app.url(`/admin/events/${event.slug}/moderation`))
  await expect(host.getByTestId('moderation-card')).toHaveCount(3)
  for (const remaining of [2, 1, 0]) {
    await host
      .getByTestId('moderation-card')
      .first()
      .getByRole('button', { name: /Publier/i })
      .click()
    await expect(host.getByTestId('moderation-card')).toHaveCount(remaining)
  }

  const closed = await host.request.post(app.url(`/api/events/${event.slug}/status`), {
    headers: await csrfHeaders(host.request, app),
    data: { status: 'closed' },
  })
  expect(closed.status()).toBe(200)
  return event
}

const card = (page: Page) => page.getByRole('region', { name: fr.albumCard.title })

test('the day after, one click makes the link and hands over a message; on the next load the card is gone', async ({
  app,
  browserName,
  surfaces,
}) => {
  const { host } = surfaces
  const event = await aFinishedEvening(app, surfaces, 'album-lendemain')

  await host.goto(app.url(`/admin/events/${event.slug}`))
  await expect(card(host)).toBeVisible()

  await card(host).getByRole('button', { name: fr.albumCard.create }).click()
  await expect(card(host).getByLabel(fr.admin.shareLinkUrl)).toHaveValue(
    new RegExp(`^${app.baseUrl}/g/[A-Za-z0-9_-]{43}$`),
  )
  const message = card(host).getByLabel(fr.albumCard.messageLabel)
  await expect(message).toHaveValue(/Camille & Sacha/)
  await expect(message).toHaveValue(new RegExp(`${app.baseUrl}/g/`))

  // The host copies it: the button says so, and the card keeps the message on screen.
  // Clipboard permissions are Chromium's to grant: the other engines are covered by the component tests.
  if (browserName === 'chromium') {
    await host.context().grantPermissions(['clipboard-read', 'clipboard-write'])
    await card(host).getByRole('button', { name: fr.albumCard.copyMessage }).click()
    await expect(host.getByText(fr.albumCard.copied)).toBeVisible()
  } else {
    // Nothing was copied, so the address is still "unsaved" and leaving the page asks (beforeunload).
    // Playwright would dismiss that dialog, which cancels the reload: this journey leaves on purpose.
    host.once('dialog', (dialog) => void dialog.accept())
  }

  // Next load: the link exists, the card is gone, and the share panel says until when it opens.
  await host.reload()
  await expect(host.getByRole('heading', { name: 'Camille & Sacha' })).toBeVisible()
  await expect(card(host)).toHaveCount(0)
  await host.goto(app.url(`/admin/events/${event.slug}/share`))
  await expect(host.getByText(/Ouvert jusqu’au/)).toBeVisible()
})

test('Non merci keeps the card away across a reload, on that device', async ({ app, surfaces }) => {
  const { host } = surfaces
  const event = await aFinishedEvening(app, surfaces, 'album-non-merci')

  await host.goto(app.url(`/admin/events/${event.slug}`))
  await card(host).getByRole('button', { name: fr.albumCard.never }).click()
  await expect(card(host)).toHaveCount(0)

  await host.reload()
  await expect(host.getByRole('heading', { name: 'Camille & Sacha' })).toBeVisible()
  await expect(card(host)).toHaveCount(0)
})
