import type { Page } from '@playwright/test'
import { csrfHeaders, expect, test } from '../fixtures/app'
import { invitedHost } from '../fixtures/invitation'
import { startTestApp } from '../fixtures/startTestApp'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { parseMessage, startSmtpSink } from '../../../src/infrastructure/mail/testing/smtpSink'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * A guest who lost their link asks for it again, and the mail brings it back (spec 45, PR 3, G2).
 *
 * **Its own server with a mail relay** (`smtpSink`, `GUEST_MAILS=on`): the request is answered before the mail leaves,
 * the mail's `#k=` link opens in **a browser that holds nothing** and gives that browser a reply it can edit, the
 * link works once, and the token the first phone still holds has stopped working.
 *
 * Only `chromium-desktop` runs this file.
 */

const text = fr.rsvp.guest
const PUBLIC = 'https://photos.example.org'
const ADDRESS = 'lea.martin@example.test'

/** The invitation's token is 16 Crockford characters (no I, L, O, U); a recovery token is 43 URL-safe ones. */
const RECOVERY_LINK =
  /https:\/\/photos\.example\.org\/i\/[0-9A-HJKMNP-TV-Z]{16}#k=[A-Za-z0-9_-]{43}/

/**
 * The mails are written after the answer, so "the sink holds N" is only true once the server has nothing left to send:
 * the count must reach `count` **and stay there** for a window longer than a send takes.
 */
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

test('a guest who lost the link asks for it, opens the mail elsewhere, and the old link stops', async ({
  browser,
}, testInfo) => {
  const sink = await startSmtpSink()
  const app = await startTestApp({
    worker: testInfo.workerIndex,
    env: {
      SMTP_URL: `smtp://127.0.0.1:${sink.port}`,
      MAIL_FROM: 'no-reply@eventslide.test',
      PUBLIC_URL: PUBLIC,
      GUEST_MAILS: 'on',
    },
  }).catch(async (error: unknown) => {
    await sink.close()
    throw error
  })
  const open = () => browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })
  const hostContext = await open()
  const phoneContext = await open()
  const lostContext = await open()
  const laptopContext = await open()
  const lateContext = await open()

  try {
    // ---- the host has an invitation with replies asked ---------------------------------------
    const hostPage: Page = await hostContext.newPage()
    await hostPage.goto(app.url('/login'))
    await hostPage.getByLabel(fr.auth.email).fill(app.owner.email)
    await hostPage.getByLabel(fr.auth.password, { exact: true }).fill(app.owner.password)
    await hostPage.getByRole('button', { name: fr.auth.submit }).click()
    await expect(hostPage).toHaveURL(/\/admin$/)
    const { event, url } = await invitedHost(hostPage, app, 'fete-retrouver')
    const asked = await hostPage.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
      headers: await csrfHeaders(hostPage.request, app),
      data: { enabled: true },
    })
    expect(asked.status()).toBe(200)
    const invitePath = new URL(url).pathname

    // ---- a guest answers with an address on a phone, which keeps the reply's token ------------
    const phone = await phoneContext.newPage()
    await phone.goto(app.url(invitePath))
    await phone.getByRole('button', { name: text.yes }).click()
    await phone.getByLabel(new RegExp(text.nameLabel)).fill('Léa Martin')
    await phone.getByRole('checkbox', { name: text.mailLabel }).check()
    await phone.getByLabel(text.mailAddressLabel).fill(ADDRESS)
    await phone.getByRole('button', { name: text.send }).click()
    await expect(phone.getByRole('heading', { name: text.doneYes('Léa') })).toBeVisible()
    await expect.poll(() => sink.messages.length).toBe(1)

    // ---- another device holds nothing: it asks for the link, and is told the same thing for any address ----
    const lost = await lostContext.newPage()
    await lost.goto(app.url(invitePath))
    await lost.getByRole('button', { name: text.recoverAsk }).click()
    await lost.getByLabel(text.recoverLabel).fill(ADDRESS)
    await lost.getByRole('button', { name: text.recoverSend, exact: true }).click()
    await expect(lost.getByText(text.recoverDone)).toBeVisible()
    await settledAt(sink, 2)
    // An address the event does not know gets the very same page, and no mail. The page is reloaded first: the status
    // of the first ask must not stand in for the second one's.
    await lost.reload()
    await expect(lost.getByText(text.recoverDone)).toHaveCount(0)
    await lost.getByRole('button', { name: text.recoverAsk }).click()
    await lost.getByLabel(text.recoverLabel).fill('nobody@example.test')
    await lost.getByRole('button', { name: text.recoverSend, exact: true }).click()
    await expect(lost.getByText(text.recoverDone)).toBeVisible()

    // ---- the mail arrived: one, to that address, with a link that works an hour; the unknown address got none ----
    await settledAt(sink, 2)
    const message = sink.messages[1]
    expect(message?.envelopeTo).toEqual([ADDRESS])
    const body = parseMessage(message?.raw ?? '').text ?? ''
    const found = RECOVERY_LINK.exec(body)?.[0]
    if (found === undefined) throw new Error('no recovery link in the mail')
    const link = found.replace(PUBLIC, app.baseUrl.replace(/\/$/, ''))

    // ---- asking changed nothing for the phone: its own token still opens its reply ------------
    await phone.reload()
    await expect(phone.getByRole('heading', { name: text.doneYes('Léa') })).toBeVisible()

    // ---- the link opens the reply in a browser that holds nothing: editable, fragment gone ----
    const laptop = await laptopContext.newPage()
    await laptop.goto(link)
    await expect(laptop.getByRole('heading', { name: text.doneYes('Léa') })).toBeVisible()
    expect(laptop.url()).not.toContain('k=')
    await laptop.getByRole('button', { name: text.edit }).click()
    await laptop.getByLabel(new RegExp(text.nameLabel)).fill('Léa Martin-Durand')
    await laptop.getByRole('button', { name: text.save }).click()
    await expect(laptop.getByRole('heading', { name: text.doneYes('Léa') })).toBeVisible()

    // ---- the link works once ---------------------------------------------------------------
    const late = await lateContext.newPage()
    await late.goto(link)
    await expect(late.getByText(text.recoverExpired)).toBeVisible()
    await expect(late.getByRole('heading', { name: text.doneYes('Léa') })).toHaveCount(0)

    // ---- and the token the phone holds has stopped: the reply is the laptop's now ------------
    await phone.reload()
    await expect(phone.getByText(text.forgotten)).toBeVisible()
    await expect(phone.getByRole('heading', { name: text.doneYes('Léa') })).toHaveCount(0)
    // Nothing else was sent: the receipt and the one recovery mail.
    await settledAt(sink, 2)
  } finally {
    await hostContext.close()
    await phoneContext.close()
    await lostContext.close()
    await laptopContext.close()
    await lateContext.close()
    await app.dispose()
    await sink.close()
  }
})
