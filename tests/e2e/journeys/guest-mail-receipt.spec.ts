import { request as playwrightRequest, type Page } from '@playwright/test'
import { csrfHeaders, expect, test } from '../fixtures/app'
import { invitedHost } from '../fixtures/invitation'
import { startTestApp } from '../fixtures/startTestApp'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { parseMessage, startSmtpSink } from '../../../src/infrastructure/mail/testing/smtpSink'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * A guest gives an address with a reply, receives the link, and stops the mails (spec 45, PR 2).
 *
 * **Its own server with a mail relay** (`smtpSink`, `GUEST_MAILS=on`, an https `PUBLIC_URL` so a mail carries the
 * one-click header): what only real infrastructure can break, end to end. The mail leaves after the answer, its link
 * opens the reply in **another browser** that holds nothing, the host's page shows an envelope and a count but never
 * the address, and the stop link (a page that asks first, then a request with no cookie and no CSRF token) removes the
 * envelope.
 *
 * Only `chromium-desktop` runs this file.
 */

const text = fr.rsvp.guest
const host = fr.rsvp.list
const stop = fr.guestMailStop
const PUBLIC = 'https://photos.example.org'
const ADDRESS = 'lea.martin@example.test'

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'the desktop run')
})

/** A link of the mail, with the public address swapped for the test server's own. */
const linkIn = (body: string, pattern: RegExp, baseUrl: string): string => {
  const found = pattern.exec(body)?.[0]
  if (found === undefined) throw new Error(`no link matching ${pattern} in the mail`)
  return found.replace(PUBLIC, baseUrl.replace(/\/$/, ''))
}

test('a guest asks for the mails with a reply, opens the link of the first one elsewhere, then stops them', async ({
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
  const hostContext = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })
  const phoneContext = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })
  const laptopContext = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })

  try {
    // ---- the host has an invitation with replies asked ---------------------------------------
    const hostPage: Page = await hostContext.newPage()
    await hostPage.goto(app.url('/login'))
    await hostPage.getByLabel(fr.auth.email).fill(app.owner.email)
    await hostPage.getByLabel(fr.auth.password, { exact: true }).fill(app.owner.password)
    await hostPage.getByRole('button', { name: fr.auth.submit }).click()
    await expect(hostPage).toHaveURL(/\/admin$/)
    const { event, url } = await invitedHost(hostPage, app, 'fete-recus')
    const headers = await csrfHeaders(hostPage.request, app)
    const asked = await hostPage.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
      headers,
      data: { enabled: true },
    })
    expect(asked.status()).toBe(200)
    const invitePath = new URL(url).pathname

    // ---- the guest answers with an address: the page says where the mail goes, masked ----------
    const phone = await phoneContext.newPage()
    await phone.goto(app.url(invitePath))
    await phone.getByRole('button', { name: text.yes }).click()
    await phone.getByLabel(new RegExp(text.nameLabel)).fill('Léa Martin')
    await phone.getByRole('checkbox', { name: text.mailLabel }).check()
    await phone.getByLabel(text.mailAddressLabel).fill(ADDRESS)
    await phone.getByRole('button', { name: text.send }).click()
    await expect(phone.getByRole('heading', { name: text.doneYes('Léa') })).toBeVisible()
    await expect(phone.getByText(text.mailSent('l***@example.test'))).toBeVisible()
    await expect(phone.getByText(ADDRESS)).toHaveCount(0)

    // ---- the first mail arrives, to that address and no other ---------------------------------
    await expect.poll(() => sink.messages.length).toBe(1)
    const message = sink.messages[0]
    expect(message?.envelopeTo).toEqual([ADDRESS])
    const parsed = parseMessage(message?.raw ?? '')
    const body = parsed.text ?? ''
    const replyLink = linkIn(
      body,
      /https:\/\/photos\.example\.org\/i\/[A-Za-z0-9]+#r=[\w-]+/,
      app.baseUrl,
    )
    const stopLink = linkIn(
      body,
      /https:\/\/photos\.example\.org\/i\/[A-Za-z0-9]+\/stop#s=[\w-]+/,
      app.baseUrl,
    )
    expect(parsed.listUnsubscribe).toMatch(
      /^<https:\/\/photos\.example\.org\/api\/i\/mail-stop\/[\w-]+>$/,
    )
    expect(parsed.listUnsubscribePost).toBe('List-Unsubscribe=One-Click')

    // ---- the link opens the reply in a browser that holds nothing -----------------------------
    const laptop = await laptopContext.newPage()
    await laptop.goto(replyLink)
    await expect(laptop.getByRole('heading', { name: text.doneYes('Léa') })).toBeVisible()
    await expect(laptop.getByText(text.mailHeld('l***@example.test'))).toBeVisible()
    expect(laptop.url()).not.toContain('r=')

    // ---- the host sees an envelope and a count, never the address ------------------------------
    await hostPage.goto(app.url(`/admin/events/${event.slug}/rsvps`))
    await expect(hostPage.getByRole('img', { name: host.mailIcon })).toBeVisible()
    await expect(hostPage.getByText(host.mailCountOne)).toBeVisible()
    const listed = await (
      await hostPage.request.get(app.url(`/api/events/${event.slug}/rsvps`))
    ).text()
    expect(listed).not.toContain(ADDRESS)
    expect(listed).toContain('"hasMail":true')

    // ---- the stop link asks first: opening it erases nothing ----------------------------------
    await laptop.goto(stopLink)
    await expect(laptop.getByRole('heading', { name: stop.title })).toBeVisible()
    expect(laptop.url()).not.toContain('s=')
    expect(sink.messages).toHaveLength(1)
    await hostPage.reload()
    await expect(hostPage.getByRole('img', { name: host.mailIcon })).toBeVisible()

    // ---- the mail client's one click (RFC 8058): a form post from a machine that holds no cookie ----
    const oneClick = /<(https:\/\/photos\.example\.org\/api\/i\/mail-stop\/[\w-]+)>/.exec(
      parsed.listUnsubscribe ?? '',
    )?.[1]
    if (oneClick === undefined) throw new Error('no one-click URL in the mail')
    const mailClient = await playwrightRequest.newContext()
    try {
      const target = oneClick.replace(PUBLIC, app.baseUrl.replace(/\/$/, ''))
      const first = await mailClient.post(target, { form: { 'List-Unsubscribe': 'One-Click' } })
      expect(first.status()).toBe(204)
      expect(await mailClient.storageState()).toEqual({ cookies: [], origins: [] })
      // A second identical submit is the same 204, and no mail goes out for a stop.
      const second = await mailClient.post(target, { form: { 'List-Unsubscribe': 'One-Click' } })
      expect(second.status()).toBe(204)
    } finally {
      await mailClient.dispose()
    }
    expect(sink.messages).toHaveLength(1)

    await hostPage.reload()
    await expect(hostPage.getByRole('table')).toBeVisible()
    await expect(hostPage.getByRole('img', { name: host.mailIcon })).toHaveCount(0)
    await expect(hostPage.getByText(host.mailCountNone)).toBeVisible()
    // The page's button, pressed after the one click, still says it is done (the route answers 204 for every token).
    await laptop.goto(stopLink)
    await laptop.getByRole('button', { name: stop.button }).click()
    await expect(laptop.getByText(stop.done)).toBeVisible()
    expect(sink.messages).toHaveLength(1)
    await laptop.goto(replyLink)
    await expect(laptop.getByRole('heading', { name: text.doneYes('Léa') })).toBeVisible()
    await expect(laptop.getByText(text.mailHeld('l***@example.test'))).toHaveCount(0)
  } finally {
    await hostContext.close()
    await phoneContext.close()
    await laptopContext.close()
    await app.dispose()
    await sink.close()
  }
})
