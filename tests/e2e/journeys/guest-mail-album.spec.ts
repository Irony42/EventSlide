import type { Page } from '@playwright/test'
import { csrfHeaders, expect, test } from '../fixtures/app'
import { invitedHost } from '../fixtures/invitation'
import { startTestApp } from '../fixtures/startTestApp'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { parseMessage, startSmtpSink } from '../../../src/infrastructure/mail/testing/smtpSink'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The host makes the gallery link and ticks "send it by e-mail to the guests who asked" (spec 45, PR 8, G7 end to end).
 *
 * **Its own server with a mail relay** (`smtpSink`, `GUEST_MAILS=on`): a guest answers yes with an address, the host opens
 * the share panel (it says one guest will be e-mailed), makes the link with the box ticked, and **the mail reaches the sink**,
 * to that address only, carrying **the very address the panel shows** and the stop link, nothing the host or the guest typed.
 * The panel then says it was sent.
 *
 * Only `chromium-desktop` runs this file.
 */

const guest = fr.rsvp.guest
const ADDRESS = 'lea.martin@example.test'

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'the desktop run')
})

test('the link made with the box ticked reaches the guest who asked, and the panel says it was sent', async ({
  browser,
}, testInfo) => {
  const sink = await startSmtpSink()
  const app = await startTestApp({
    worker: testInfo.workerIndex,
    env: {
      SMTP_URL: `smtp://127.0.0.1:${sink.port}`,
      MAIL_FROM: 'no-reply@eventslide.test',
      PUBLIC_URL: 'https://photos.example.org',
      GUEST_MAILS: 'on',
    },
  }).catch(async (error: unknown) => {
    await sink.close()
    throw error
  })
  const open = () => browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })
  const hostContext = await open()

  try {
    const admin: Page = await hostContext.newPage()
    await admin.goto(app.url('/login'))
    await admin.getByLabel(fr.auth.email).fill(app.owner.email)
    await admin.getByLabel(fr.auth.password, { exact: true }).fill(app.owner.password)
    await admin.getByRole('button', { name: fr.auth.submit }).click()
    await expect(admin).toHaveURL(/\/admin$/)
    const { event, url } = await invitedHost(admin, app, 'fete-album-mail')
    const form = await admin.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
      headers: await csrfHeaders(admin.request, app),
      data: { enabled: true, form: { diet: false } },
    })
    expect(form.status()).toBe(200)

    // ---- a guest answers yes with an address: the receipt is the only mail so far -------------------
    const guestPage = await (await open()).newPage()
    await guestPage.goto(app.url(new URL(url).pathname))
    await guestPage.getByRole('button', { name: guest.yes }).click()
    await guestPage.getByLabel(new RegExp(guest.nameLabel)).fill('Léa Martin')
    await guestPage.getByRole('checkbox', { name: guest.mailLabel }).check()
    await guestPage.getByLabel(guest.mailAddressLabel).fill(ADDRESS)
    await guestPage.getByRole('button', { name: guest.send }).last().click()
    await expect(guestPage.getByRole('heading', { name: guest.doneYes('Léa') })).toBeVisible()
    await expect.poll(() => sink.messages.length).toBe(1)

    // ---- the host makes the link and ticks the box ---------------------------------------------------
    await admin.goto(app.url(`/admin/events/${event.slug}/share`))
    await admin.getByRole('checkbox', { name: fr.albumCard.mailTick(1) }).check()
    await admin.getByRole('button', { name: fr.admin.shareLinkCreate }).click()
    const shown = await admin.getByLabel(fr.admin.shareLinkUrl).inputValue()
    expect(shown).toMatch(/^https:\/\/photos\.example\.org\/g\/[A-Za-z0-9_-]{43}$/)

    // ---- the mail carries that address, to the guest only --------------------------------------------
    await expect.poll(() => sink.messages.length).toBe(2)
    const mail = sink.messages[1]
    expect(mail?.envelopeTo).toEqual([ADDRESS])
    const parsed = parseMessage(mail?.raw ?? '')
    expect(parsed.subject).toBe('Les photos de la soirée sont en ligne')
    const body = parsed.text ?? ''
    expect(body).toContain(shown)
    expect(body).toMatch(/https:\/\/photos\.example\.org\/i\/[0-9A-HJKMNP-TV-Z]{16}\/stop#s=/)
    expect(body).not.toContain('Martin')
    expect(body).not.toContain('lea.martin')
    expect(mail?.raw ?? '').toContain('List-Unsubscribe')

    // ---- the panel says it was sent, as the server counted it ------------------------------------------------------------------
    await expect(admin.getByTestId('album-mail-status')).toHaveText('Envoyé à 1 invité')

    // ---- a new link reaches the guest again, whatever the old one was ----------------------------------
    await admin.reload()
    // The link is open: the form for a new one is folded under its own name (spec 55).
    await admin.getByText(fr.admin.shareLinkNewFold).click()
    await admin.getByRole('checkbox', { name: fr.albumCard.mailTick(1) }).check()
    await admin.getByRole('button', { name: fr.admin.shareLinkReplace }).click()
    const second = await admin.getByLabel(fr.admin.shareLinkUrl).inputValue()
    await expect.poll(() => sink.messages.length).toBe(3)
    expect(parseMessage(sink.messages[2]?.raw ?? '').text ?? '').toContain(second)
    await expect(admin.getByTestId('album-mail-status')).toHaveText('Envoyé à 1 invité')
  } finally {
    await hostContext.close()
    await app.dispose()
    await sink.close()
  }
})
