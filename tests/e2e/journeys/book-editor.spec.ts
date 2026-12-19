import { expect, signInAsHost, test } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The photo book editor (spec 47, track 4a): the host opens the draft, takes a photograph out of the
 * book, takes it back with the undo of the toast, validates the book once they said they read it,
 * and the real worker renders it from that revision.
 *
 * It crosses the draft routes, the preview, the revision check and the worker, which a component
 * test with a fake transport cannot say.
 */

test('a host edits the draft of the book, undoes a removal, validates it and gets the rendered book', async ({
  app,
  surfaces,
}) => {
  const { guest, host } = surfaces
  const e = fr.bookEditor
  const event = await app.seedEvent({ slug: 'livre-editeur', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa' })
  await host.goto(app.url(`/admin/events/${event.slug}/moderation`))
  await host
    .getByTestId('moderation-card')
    .first()
    .getByRole('button', { name: /Publier/i })
    .click()
  await host.getByRole('button', { name: fr.moderation.filterPublished }).click()
  await expect(host.getByTestId('moderation-card')).toHaveCount(1)

  await host.goto(app.url(`/admin/events/${event.slug}/book`))
  await host.getByRole('button', { name: e.open }).click()
  await expect(host.getByRole('heading', { name: e.proofTitle })).toBeVisible()

  // Walk the spreads to the photograph and open its sheet.
  const photo = host.getByRole('button', { name: /Léa/ }).first()
  const next = host.getByRole('button', { name: fr.bookPage.next })
  for (let turns = 0; turns < 6 && !(await photo.isVisible()); turns++) await next.click()
  await photo.click()
  await expect(host.getByRole('heading', { name: e.photoHeading, exact: true })).toBeVisible()

  // Remove it, then take it back with the toast's undo.
  await host.getByRole('button', { name: e.remove }).click()
  const toast = host.getByText(e.removed)
  await expect(toast).toBeVisible()
  await expect(host.getByText(e.trayTitle)).toBeVisible()
  await host.getByRole('button', { name: e.undo }).last().click()
  await expect(host.getByText(e.undone)).toBeVisible()

  // Validate: the button waits for the box.
  await host.getByRole('button', { name: e.validate }).click()
  const dialog = host.getByRole('dialog')
  const confirm = dialog.getByRole('button', { name: e.validateConfirm })
  await expect(confirm).toBeDisabled()
  await dialog.getByRole('checkbox', { name: e.readBox }).check()
  await confirm.click()

  const download = host.getByRole('link', { name: fr.admin.bookDownload })
  await expect(download).toBeVisible({ timeout: 60_000 })
  expect((await host.request.get(app.url(`/api/events/${event.slug}/book.pdf`))).status()).toBe(200)
  await expect(host.getByRole('button', { name: e.editAgain })).toBeVisible()
})
