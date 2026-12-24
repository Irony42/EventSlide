import type { Page } from '@playwright/test'
import { csrfHeaders, expect, test } from '../fixtures/app'
import { invitedHost } from '../fixtures/invitation'
import { startTestApp } from '../fixtures/startTestApp'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { parseMessage, startSmtpSink } from '../../../src/infrastructure/mail/testing/smtpSink'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The host cancels the party and the guests are told (spec 45, PR 7, G8 and G8b end to end).
 *
 * **Its own server with a mail relay** (`smtpSink`, `GUEST_MAILS=on`): a guest answers yes with an address, the host cancels
 * the party from the invitation's bar (the dialog says one guest will be told), **the guest's page says the party is
 * cancelled** and **the mail reaches the sink**, to that address only, with the page and "stop" links and nothing the host or
 * the guest typed; the host then reinstates it and the guest who was told gets the second mail.
 *
 * Only `chromium-desktop` runs this file.
 */

const guest = fr.rsvp.guest
const host = fr.guestInvite.host
const ADDRESS = 'lea.martin@example.test'

/** The mails are written after the answer: the count must reach `count` and stay there for longer than a send takes. */
const settledAt = async (sink: { readonly messages: readonly unknown[] }, count: number) => {
  await expect.poll(() => sink.messages.length).toBe(count)
  const quiet = 1_500
  let since = Date.now()
  while (Date.now() - since < quiet) {
    await new Promise((resolve) => setTimeout(resolve, 100))
    if (sink.messages.length !== count) {
      since = Date.now()
      expect(sink.messages.length).toBeLessThanOrEqual(count)
    }
  }
  expect(sink.messages).toHaveLength(count)
}

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'the desktop run')
})

test('the host cancels, the guest page says so and the mail reaches the sink; reinstating tells them it is back', async ({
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
    // ---- the host has an invitation with replies on ------------------------------------------------
    const admin: Page = await hostContext.newPage()
    await admin.goto(app.url('/login'))
    await admin.getByLabel(fr.auth.email).fill(app.owner.email)
    await admin.getByLabel(fr.auth.password, { exact: true }).fill(app.owner.password)
    await admin.getByRole('button', { name: fr.auth.submit }).click()
    await expect(admin).toHaveURL(/\/admin$/)
    const { event, url } = await invitedHost(admin, app, 'fete-annulee-mail')
    const headers = await csrfHeaders(admin.request, app)
    const form = await admin.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
      headers,
      data: { enabled: true, form: { diet: false } },
    })
    expect(form.status()).toBe(200)
    const invitePath = new URL(url).pathname

    // ---- a guest answers yes with an address: the receipt is the only mail so far -------------------
    const guestPage = await (await open()).newPage()
    await guestPage.goto(app.url(invitePath))
    await guestPage.getByRole('button', { name: guest.yes }).click()
    await guestPage.getByLabel(new RegExp(guest.nameLabel)).fill('Léa Martin')
    await guestPage.getByRole('checkbox', { name: guest.mailLabel }).check()
    await guestPage.getByLabel(guest.mailAddressLabel).fill(ADDRESS)
    await guestPage.getByRole('button', { name: guest.send }).last().click()
    await expect(guestPage.getByRole('heading', { name: guest.doneYes('Léa') })).toBeVisible()
    await settledAt(sink, 1)

    // ---- the host cancels: the dialog says one guest will be told ----------------------------------
    await admin.goto(app.url(`/admin/events/${event.slug}/invitations`))
    await admin.getByRole('button', { name: host.more, exact: true }).click()
    await admin.getByRole('button', { name: host.cancelParty, exact: true }).click()
    const dialog = admin.getByRole('dialog', { name: host.cancelTitle })
    await expect(dialog).toContainText(host.cancelMailOne)
    await dialog.getByRole('button', { name: host.cancelConfirm }).click()
    // Exact, and the status line only: the toast says another sentence (`cancelDone`), which must not satisfy it.
    const statusLine = admin.getByText(host.cancelledStatus, { exact: true })
    await expect(statusLine).toBeVisible()

    // ---- the guest's page says the party is cancelled; the mail is in the sink -----------------------
    await guestPage.reload()
    await expect(guestPage.getByText(fr.guestInvite.page.cancelled, { exact: true })).toBeVisible()
    await expect(guestPage.getByRole('link', { name: fr.guestInvite.page.join })).toHaveCount(0)
    await settledAt(sink, 2)
    const cancelled = sink.messages[1]
    expect(cancelled?.envelopeTo).toEqual([ADDRESS])
    const parsed = parseMessage(cancelled?.raw ?? '')
    expect(parsed.subject).toContain('est annulée')
    const body = parsed.text ?? ''
    expect(body).toMatch(/https:\/\/photos\.example\.org\/i\/[0-9A-HJKMNP-TV-Z]{16}(?!\/stop)/)
    expect(body).toMatch(/https:\/\/photos\.example\.org\/i\/[0-9A-HJKMNP-TV-Z]{16}\/stop#s=/)
    expect(body).not.toContain('Martin')
    expect(body).not.toContain('lea.martin')
    expect(cancelled?.raw ?? '').toContain('List-Unsubscribe')

    // ---- the host reinstates: the guest who was told hears it is back, the replies stay closed ------
    await admin.getByRole('button', { name: host.restoreParty, exact: true }).click()
    const restore = admin.getByRole('dialog', { name: host.restoreTitle })
    await expect(restore).toContainText(host.restoreMailOne)
    await restore.getByRole('button', { name: host.restoreConfirm }).click()
    await expect(statusLine).toHaveCount(0)
    await settledAt(sink, 3)
    expect(sink.messages[2]?.envelopeTo).toEqual([ADDRESS])
    expect(parseMessage(sink.messages[2]?.raw ?? '').subject).toContain('a bien lieu')
    await guestPage.reload()
    await expect(guestPage.getByText(fr.guestInvite.page.cancelled, { exact: true })).toHaveCount(0)
  } finally {
    await hostContext.close()
    await app.dispose()
    await sink.close()
  }
})
