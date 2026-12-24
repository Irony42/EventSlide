import { csrfHeaders, expect, test } from '../fixtures/app'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * One date per evening, its hour optional (spec 54).
 *
 * What no cheaper ring can answer: **does a day typed once, with no hour, reach a guest's phone and
 * the projector without an hour anywhere, and does a correction made in the settings reach both?**
 * The negative is the point: the date is stored at noon, and noon must never be read by anybody.
 */

const text = fr.eveningDate

test('a day with no hour shows no hour on the invitation, and its correction reaches the page and the wall', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, projector } = surfaces

  // --- Created with a day only.
  await host.goto(app.url('/admin/events/new'))
  await host.getByLabel(fr.admin.eventName).fill('Les noces de porcelaine')
  await host.getByLabel(fr.admin.startsAtLabel).fill('2027-12-11')
  await host.getByRole('button', { name: fr.admin.create }).click()
  await host.waitForURL(/\/admin\/events\/les-noces-de-porcelaine\/welcome$/)

  const headers = await csrfHeaders(host.request, app)
  const api = '/api/events/les-noces-de-porcelaine'
  const opened = await host.request.post(app.url(`${api}/status`), {
    headers,
    data: { status: 'live' },
  })
  expect(opened.status()).toBe(200)
  const enabled = await host.request.post(app.url(`${api}/guest-invite/enable`), {
    headers,
    data: {},
  })
  expect(enabled.status()).toBe(200)
  const { guestInvite } = (await enabled.json()) as { guestInvite: { url: string } }

  const context = await browser.newContext({ locale: 'fr-FR' })
  const guest = await context.newPage()
  try {
    // --- The guest reads the day, and no hour.
    await guest.goto(guestInvite.url)
    const invitation = guest.getByRole('article')
    await expect(invitation.getByText('samedi 11 décembre 2027')).toBeVisible()
    await expect(invitation).not.toContainText(/\d\s?h\b|\d:\d\d/)

    // --- The host corrects the date in the settings: nothing is sent until the button.
    await host.goto(app.url('/admin/events/les-noces-de-porcelaine/settings#schedule'))
    await host.getByLabel(text.dayLabel).fill('2027-12-18')
    await host.getByRole('button', { name: text.save }).click()
    await expect(host.getByText(text.saved)).toBeVisible()

    // --- Both screens follow.
    await guest.reload()
    await expect(invitation.getByText('samedi 18 décembre 2027')).toBeVisible()
    await expect(invitation).not.toContainText(/\d\s?h\b|\d:\d\d/)

    await projector.goto(app.url('/e/les-noces-de-porcelaine/display'))
    await expect(projector.getByTestId('wall-empty-date')).toHaveText('18 décembre 2027')
  } finally {
    await context.close()
  }
})
