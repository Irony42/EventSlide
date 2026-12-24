import { expect, signInAsHost, test } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The photo book (spec 04, spec 26): a guest uploads, the host publishes, opens the book page (its own
 * page since the flip-book), sees the book drawn from the server's plan, asks for it in the style and with the printer version of their choice, the real worker renders
 * the real PDFs, the host downloads the three files, and loses them all when the photo leaves the
 * wall.
 *
 * It crosses a guest's phone and the host's laptop, runs the real worker and sharp over a real
 * upload, and the PDF is a real stream, which a component test cannot say.
 */

test('a host makes the photo book, downloads the PDF, and loses it when hiding a photo', async ({
  app,
  surfaces,
}) => {
  const { guest, host } = surfaces
  const event = await app.seedEvent({ slug: 'mariage', name: 'Camille & Sacha' })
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
  // Nothing was asked for: the PDF is a single 404, never a download.
  expect((await host.request.get(app.url(`/api/events/${event.slug}/book.pdf`))).status()).toBe(404)

  // The settings are folded groups: the title is in « Couverture ».
  await host.getByRole('button', { name: fr.bookPage.coverLegend, exact: true }).click()
  const title = host.getByLabel(fr.admin.bookTitle, { exact: true })
  // The cover says the event's name until the host writes another: the name the server gave back,
  // which is not always the one asked for (a worker's server keeps its events across tests, and
  // `seedEvent` numbers a name whose slug is taken: "Camille & Sacha 2").
  await expect(title).toHaveValue(event.name)
  // The preview is the book the server planned: the cover carries that title, the one photograph is
  // in it.
  const preview = host.getByRole('group', { name: fr.bookPage.previewLabel })
  await expect(preview.getByText(event.name, { exact: true })).toBeVisible()
  await expect(preview.locator('img').first()).toBeVisible()
  // The form opens on the style the wall's ambiance suggests; the host takes another, and the
  // printer version, which the box offers by default.
  await host.getByRole('button', { name: fr.admin.bookStyleLegend, exact: true }).click()
  await host.getByRole('radio', { name: fr.admin.bookStyleNames.magazine, exact: true }).check()
  await expect(
    host.getByText(
      fr.bookPage.groupStyleSummary(
        fr.admin.bookStyleNames.magazine,
        fr.admin.bookStyleHints.magazine,
      ),
    ),
  ).toBeVisible()
  // Turning the pages: the cover is alone, the next spread has two faces.
  await host.getByRole('button', { name: fr.bookPage.next }).click()
  await expect(preview.locator('[data-book-page]')).toHaveCount(2)
  await host.getByRole('button', { name: fr.bookPage.groupPrint, exact: true }).click()
  await host.getByLabel(fr.admin.bookPrintVersion).check()
  await host.getByRole('button', { name: fr.admin.bookCreate }).click()

  const download = host.getByRole('link', { name: fr.admin.bookDownload })
  await expect(download).toBeVisible({ timeout: 60_000 })
  const interior = host.getByRole('link', { name: fr.admin.bookDownloadPrintInterior })
  const cover = host.getByRole('link', { name: fr.admin.bookDownloadPrintCover })
  await expect(interior).toBeVisible()
  await expect(cover).toBeVisible()

  const pdf = await host.request.get(app.url(`/api/events/${event.slug}/book.pdf`))
  expect(pdf.status()).toBe(200)
  expect(pdf.headers()['content-type']).toBe('application/pdf')
  expect(pdf.headers()['content-disposition']).toBe(
    `attachment; filename="${event.slug}-livre.pdf"`,
  )
  expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')

  // The printer version: two more files, each a PDF, named from the slug.
  for (const [file, name] of [
    ['book-print.pdf', 'livre-imprimeur-interieur'],
    ['book-cover.pdf', 'livre-imprimeur-couverture'],
  ] as const) {
    const part = await host.request.get(app.url(`/api/events/${event.slug}/${file}`))
    expect(part.status(), file).toBe(200)
    expect(part.headers()['content-type']).toBe('application/pdf')
    expect(part.headers()['content-disposition']).toBe(
      `attachment; filename="${event.slug}-${name}.pdf"`,
    )
    expect((await part.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')
  }

  // Taking the photo off the wall retires the book: the file is gone, not merely hidden.
  await host.goto(app.url(`/admin/events/${event.slug}/moderation`))
  await host.getByRole('button', { name: fr.moderation.filterPublished }).click()
  await host
    .getByTestId('moderation-card')
    .first()
    .getByRole('button', { name: /Retirer de l.écran/i })
    .click()
  for (const file of ['book.pdf', 'book-print.pdf', 'book-cover.pdf']) {
    await expect
      .poll(async () =>
        (await host.request.get(app.url(`/api/events/${event.slug}/${file}`))).status(),
      )
      .toBe(404)
  }

  await host.goto(app.url(`/admin/events/${event.slug}/book`))
  await expect(host.getByText(fr.admin.bookStale)).toBeVisible()
  // Its choices are kept: the style and the printer version are what the host picked.
  await expect(
    host.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.magazine) }),
  ).toBeChecked()
  await expect(host.getByLabel(fr.admin.bookPrintVersion)).toBeChecked()
})

test('a host chooses Album noir: the preview shows the corners and the cloth, the PDF is made', async ({
  app,
  surfaces,
}) => {
  const { guest, host } = surfaces
  const event = await app.seedEvent({ slug: 'album-noir', name: 'Camille & Sacha' })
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
  await host.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames.noir) }).check()
  await expect(host.getByText(fr.admin.bookNoirInkNote)).toBeVisible()
  const preview = host.getByRole('group', { name: fr.bookPage.previewLabel })
  // The cover: the photograph on four corners, tilted by a degree at most, over the cloth.
  await expect(preview.locator('[data-mount]')).toHaveCount(1)
  await expect(preview.locator('[data-mount] > i')).toHaveCount(4)
  const tilt = await preview
    .locator('[data-mount]')
    .evaluate((el) => parseFloat((el as HTMLElement).style.getPropertyValue('--rot')))
  expect(Math.abs(tilt)).toBeLessThanOrEqual(1)

  await host.getByRole('button', { name: fr.admin.bookCreate }).click()
  await expect(host.getByRole('link', { name: fr.admin.bookDownload })).toBeVisible({
    timeout: 60_000,
  })
  const pdf = await host.request.get(app.url(`/api/events/${event.slug}/book.pdf`))
  expect(pdf.status()).toBe(200)
  expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')
})

const WITNESS = {
  planche: { note: fr.admin.bookPlancheInkNote, drawn: 'i[class*="strip"]' },
  gazette: { note: fr.admin.bookGazetteInkNote, drawn: '[data-ornament="ear"]' },
  collection: { note: fr.admin.bookCollectionInkNote, drawn: '[data-sticker]' },
  riso: { note: fr.admin.bookRisoInkNote, drawn: '[data-ornament="disc"]' },
} as const

for (const style of ['planche', 'gazette', 'collection', 'riso'] as const) {
  test(`a host chooses ${style}: the preview draws its cover, no word is clipped, the PDF is made`, async ({
    app,
    surfaces,
  }) => {
    const { guest, host } = surfaces
    const event = await app.seedEvent({ slug: `album-${style}`, name: 'Camille & Sacha' })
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
    await host.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames[style]) }).check()
    await expect(host.getByText(WITNESS[style].note)).toBeVisible()
    const preview = host.getByRole('group', { name: fr.bookPage.previewLabel })
    await expect(preview.locator(WITNESS[style].drawn).first()).toBeVisible()

    // No text of the preview is clipped by its own box.
    const clipped = await preview.evaluate((root) =>
      [...root.querySelectorAll<HTMLElement>('p, span')]
        .filter((el) => el.children.length === 0 && el.textContent !== '')
        .filter(
          (el) => el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1,
        )
        .map((el) => el.textContent),
    )
    expect(clipped).toEqual([])

    await host.getByRole('button', { name: fr.admin.bookCreate }).click()
    await expect(host.getByRole('link', { name: fr.admin.bookDownload })).toBeVisible({
      timeout: 60_000,
    })
    const pdf = await host.request.get(app.url(`/api/events/${event.slug}/book.pdf`))
    expect(pdf.status()).toBe(200)
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-')
  })
}
