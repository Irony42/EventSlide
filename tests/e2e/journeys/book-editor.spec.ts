import { expect, signInAsHost, test } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The photo book editor (spec 47, track 4a): the host opens the draft, takes a photograph out of the
 * book, takes it back with the undo of the toast, writes an end note too long (validation blocked) then
 * shortens it, validates the book once they said they read it,
 * and the real worker renders it from that revision.
 *
 * It crosses the draft routes, the preview, the revision check and the worker, which a component
 * test with a fake transport cannot say.
 */

test('a host edits the draft of the book, undoes a removal, validates it and gets the rendered book', async ({
  app,
  surfaces,
  browserName,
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
  // The page-by-page editor is one of the gestures of the « … » menu.
  await host.getByRole('button', { name: fr.admin.bookMore }).click()
  await host.getByRole('button', { name: e.open }).click()
  await expect(host.getByText(e.arrivalNotice)).toBeVisible()

  // Walk the spreads to the photograph and open its sheet.
  const photo = host.getByRole('button', { name: /Léa/ }).first()
  const next = host.getByRole('button', { name: fr.bookPage.next })
  for (let turns = 0; turns < 6 && !(await photo.isVisible()); turns++) await next.click()
  // With the keyboard, the place is kept while a change is saved: the buttons are off meanwhile and a
  // real browser drops their focus. Undo with nothing left to undo hands it to redo, and back.
  const heading = host.getByRole('heading', { name: e.photoHeading, exact: true })
  const undo = host.getByRole('button', { name: e.undo }).first()
  const redo = host.getByRole('button', { name: e.redo }).first()
  await photo.focus()
  await host.keyboard.press('Enter')
  await expect(heading).toBeVisible()
  const noCaption = host.getByRole('button', { name: e.captionNone, exact: true })
  await noCaption.focus()
  await host.keyboard.press('Enter')
  await expect(undo).toBeEnabled()
  await expect(noCaption).toBeFocused()
  await undo.focus()
  await host.keyboard.press('Enter')
  await expect(redo).toBeFocused()
  await host.keyboard.press('Enter')
  await expect(undo).toBeFocused()
  await host.keyboard.press('Escape')
  await expect(heading).toBeHidden()

  await photo.click()
  await expect(heading).toBeVisible()

  // Remove it, then take it back with the toast's undo.
  await host.getByRole('button', { name: e.remove }).click()
  const toast = host.getByText(e.removed)
  await expect(toast).toBeVisible()
  // It was the only one: the book says so in place of its pages.
  await expect(host.getByText(e.noPhotoLeft)).toBeVisible()
  // The photograph is in the drawer of those left out, opened from its button under the book; Escape shuts it.
  await host.getByRole('button', { name: new RegExp(`^${e.trayTitle}`) }).click()
  await expect(host.getByRole('heading', { name: e.trayTitle })).toBeVisible()
  await expect(host.getByAltText(e.trayPhotoAlt)).toHaveCount(1)
  await host.keyboard.press('Escape')
  await expect(host.getByRole('heading', { name: e.trayTitle })).toBeHidden()
  await host.getByRole('button', { name: e.undo }).last().click()
  await expect(host.getByText(e.undone)).toBeVisible()

  // The full screen: the same spread, the photograph's tools float by it, one edit, then back.
  await host.getByRole('button', { name: e.fsEnter }).click()
  const full = host.locator('[data-book-fullscreen]')
  await expect(full).toBeVisible()
  await full.getByRole('button', { name: /Léa/ }).first().click()
  const tools = host.getByRole('group', { name: e.fsTools })
  await expect(tools).toBeVisible()
  await tools.getByRole('button', { name: e.fsCover }).click()
  await expect(host.getByText(e.coverSet)).toBeVisible()
  await host.keyboard.press('Escape')
  await expect(tools).toBeHidden()
  // Chromium lets the page hold Escape, so the first one closed the tools alone. Where the browser
  // keeps the key (Firefox), it left the full screen too, and the mode with it (BookFullscreen.tsx).
  // The page never heard that key, so the photograph is still chosen: a second one lets it go.
  if (browserName !== 'firefox') await full.getByRole('button', { name: e.fsExit }).click()
  await expect(full).toBeHidden()
  if (browserName === 'firefox') await host.keyboard.press('Escape')
  await expect(host.getByRole('heading', { name: e.photoHeading, exact: true })).toBeHidden()

  // A text of the host's own that is too long for its place: the book says so at once and cannot be
  // validated with it (a lone photograph has no box small enough to overflow a caption: the caption's
  // own block is in the proof's domain test and the component test).
  // (The Gazette's end-note box is the smallest: 300 characters do not fit it.)
  await host.getByRole('button', { name: fr.admin.bookStyleLegend }).click()
  await host.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.gazette) }).check()
  await host.getByRole('button', { name: e.settingsApply }).click()
  await host.getByRole('dialog').getByRole('button', { name: e.settingsConfirm }).click()
  await expect(host.getByRole('dialog')).toBeHidden()
  await host.getByRole('button', { name: fr.bookPage.groupTexts }).click()
  await host.locator('summary', { hasText: e.txThanks }).click()
  const endNote = host.getByRole('textbox', { name: e.txEndNote })
  await endNote.fill('W'.repeat(300))
  await expect(host.getByText(e.txFitOver)).toBeVisible({ timeout: 15_000 })
  // A red point closes the validation at its door: the top-bar button is off.
  await expect(host.getByRole('button', { name: e.validate })).toBeDisabled()
  // Shortened, it fits and the book can be validated again.
  await endNote.fill('Merci à tous')
  await expect(host.getByText(e.txFitOver)).toBeHidden({ timeout: 15_000 })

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
