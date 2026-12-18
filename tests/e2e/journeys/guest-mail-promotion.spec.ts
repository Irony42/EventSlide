import type { Page } from '@playwright/test'
import { csrfHeaders, expect, test } from '../fixtures/app'
import { invitedHost } from '../fixtures/invitation'
import { startTestApp } from '../fixtures/startTestApp'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { parseMessage, startSmtpSink } from '../../../src/infrastructure/mail/testing/smtpSink'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * A guest on the waiting list is promoted by the host and told by e-mail (spec 45, PR 5, G3 end to end).
 *
 * **Its own server with a mail relay** (`smtpSink`, `GUEST_MAILS=on`): the party is full, a second guest answers yes with
 * an address and lands on the waiting list, the host raises the places and confirms that guest with the button that says a
 * mail will go, and **the mail reaches the sink**, to that address only, with the page and the "stop" links and
 * nothing the guest typed.
 *
 * Only `chromium-desktop` runs this file.
 */

const guest = fr.rsvp.guest
const list = fr.rsvp.list
const ADDRESS = 'hugo.durand@example.test'

type Sink = { readonly messages: readonly unknown[] }

/**
 * The receipt is written after the answer, in a completion nobody awaits: the count is polled until it reaches `count`.
 * The promotion mail needs no waiting at all: the host's request awaits its first attempt (the page says so), so once the
 * button has answered the mail is in the sink.
 */
const arrived = async (sink: Sink, count: number) => {
  await expect.poll(() => sink.messages.length).toBe(count)
}

/** A mail that must NOT come can only be shown by waiting: a short stable window, and only for the negative check. */
const staysAt = async (sink: Sink, count: number) => {
  await new Promise((resolve) => setTimeout(resolve, 500))
  expect(sink.messages).toHaveLength(count)
}

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'the desktop run')
})

test('the host confirms a waiting guest and the mail reaches the sink', async ({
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
    // ---- the host has an invitation, one place, and the first guest holds it -----------------------
    const host: Page = await hostContext.newPage()
    await host.goto(app.url('/login'))
    await host.getByLabel(fr.auth.email).fill(app.owner.email)
    await host.getByLabel(fr.auth.password, { exact: true }).fill(app.owner.password)
    await host.getByRole('button', { name: fr.auth.submit }).click()
    await expect(host).toHaveURL(/\/admin$/)
    const { event, url } = await invitedHost(host, app, 'fete-attente-mail')
    const headers = await csrfHeaders(host.request, app)
    const form = (capacity: number) =>
      host.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
        headers,
        data: { enabled: true, form: { capacity, diet: false } },
      })
    expect((await form(1)).status()).toBe(200)
    const invitePath = new URL(url).pathname

    const answer = async (
      name: string,
      withAddress: string | null,
      full: boolean,
    ): Promise<Page> => {
      const page = await (await open()).newPage()
      await page.goto(app.url(invitePath))
      if (full) await expect(page.getByText(guest.fullTitle)).toBeVisible()
      await page.getByRole('button', { name: full ? guest.waitlistJoin : guest.yes }).click()
      await page.getByLabel(new RegExp(guest.nameLabel)).fill(name)
      if (withAddress !== null) {
        await page.getByRole('checkbox', { name: guest.mailLabel }).check()
        await page.getByLabel(guest.mailAddressLabel).fill(withAddress)
      }
      await page
        .getByRole('button', { name: full ? guest.waitlistJoin : guest.send })
        .last()
        .click()
      return page
    }
    const first = await answer('Léa Martin', null, false)
    await expect(first.getByRole('heading', { name: guest.doneYes('Léa') })).toBeVisible()
    await first.close()

    // ---- a second guest finds it full, joins the waiting list with an address: that is the receipt only ----
    const waiting = await answer('Hugo Durand', ADDRESS, true)
    await expect(waiting.getByRole('heading', { name: guest.doneWaitlist })).toBeVisible()
    await arrived(sink, 1)
    expect(sink.messages[0]?.envelopeTo).toEqual([ADDRESS])
    expect(parseMessage(sink.messages[0]?.raw ?? '').subject).not.toContain('place')

    // ---- the host makes room, opens the waiting guest: the button says a mail will go ------------------
    expect((await form(2)).status()).toBe(200)
    await host.goto(app.url(`/admin/events/${event.slug}/rsvps`))
    await host.getByRole('button', { name: 'Hugo Durand' }).click()
    const detail = host.getByRole('dialog', { name: 'Hugo Durand' })
    await detail.getByRole('button', { name: list.promoteMail }).click()
    await expect(detail.getByRole('button', { name: list.promoteMail })).toHaveCount(0)
    // The mail was waited for: the host is told nothing went wrong.
    await expect(detail.getByText(list.promoteMailHeld)).toHaveCount(0)
    await expect(detail.getByText(list.promoteMailUnsent)).toHaveCount(0)

    // ---- the mail is in the sink: one, to that address, the page, the stop link, nothing they typed ----
    await arrived(sink, 2)
    const message = sink.messages[1]
    expect(message?.envelopeTo).toEqual([ADDRESS])
    const parsed = parseMessage(message?.raw ?? '')
    expect(parsed.subject).toContain('Une place s’est libérée')
    const body = parsed.text ?? ''
    expect(body).toMatch(/https:\/\/photos\.example\.org\/i\/[0-9A-HJKMNP-TV-Z]{16}(?!\/stop)/)
    expect(body).toMatch(/https:\/\/photos\.example\.org\/i\/[0-9A-HJKMNP-TV-Z]{16}\/stop#s=/)
    expect(body).not.toContain('Hugo')
    expect(message?.raw ?? '').toContain('List-Unsubscribe')

    // ---- a second look changes nothing: no second mail ---------------------------------------------
    await host.reload()
    await staysAt(sink, 2)
  } finally {
    await hostContext.close()
    await app.dispose()
    await sink.close()
  }
})
