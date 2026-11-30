import { csrfHeaders, expect, test } from '../fixtures/app'
import { invitedHost } from '../fixtures/invitation'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The practical side of an invitation (spec 33), through a real server and a real browser.
 *
 * What no cheaper ring can answer: **is the address really kept off the wire** until the guest has
 * answered, and does the page then fetch it with the reply's own key? The host writes a programme,
 * a practical block with a link and keeps the address for those who come; a stranger's browser
 * opens the link, reads the programme and the block, and finds the address in no response the page
 * received; answering "Je viens" brings it.
 *
 * Only `chromium-desktop` runs this file.
 */

const page = fr.guestInvite.page
const guest = fr.rsvp.guest
const plain = (sentence: string): string => sentence.replaceAll(String.fromCodePoint(0x00a0), ' ')

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'the desktop run')
})

test('a guest reads the programme and the practical blocks, and sees the address only after answering yes', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host } = surfaces
  const { event, url } = await invitedHost(host, app, 'fete-pratique')
  const headers = await csrfHeaders(host.request, app)
  const saved = await host.request.put(app.url(`/api/events/${event.slug}/guest-invite`), {
    headers,
    data: {
      addressAfterReply: true,
      practicalInfo: [
        { kind: 'dress', text: 'Chic, pas de blanc' },
        { kind: 'gifts', text: 'Une cagnotte en ligne', url: 'https://www.leetchi.com/c/lea' },
      ],
    },
  })
  expect(saved.status()).toBe(200)
  const asked = await host.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
    headers,
    data: {
      enabled: true,
      form: {
        moments: [
          { label: 'Cérémonie', time: '15:00', place: 'Mairie de Nantes' },
          { label: 'Brunch', day: 1, time: '11:00' },
        ],
      },
    },
  })
  expect(asked.status()).toBe(200)

  const context = await browser.newContext({ locale: 'fr-FR' })
  const phone = await context.newPage()
  const bodies: string[] = []
  phone.on('response', (response) => {
    if (response.url().includes('/api/i/')) {
      void response.text().then(
        (body) => bodies.push(body),
        () => undefined,
      )
    }
  })
  try {
    await phone.goto(url)
    await expect(phone.getByRole('heading', { name: guest.title })).toBeVisible()

    // The programme, over two days, and the practical blocks with the link's site in clear.
    await expect(phone.getByText(page.programme, { exact: true })).toBeVisible()
    await expect(phone.getByText('15 h · Cérémonie')).toBeVisible()
    await expect(phone.getByText('Mairie de Nantes')).toBeVisible()
    await expect(phone.getByText('dimanche 12 décembre')).toBeVisible()
    await expect(phone.getByText('Chic, pas de blanc')).toBeVisible()
    await expect(phone.getByRole('link', { name: page.openLink })).toHaveAttribute(
      'href',
      'https://www.leetchi.com/c/lea',
    )
    await expect(phone.getByText('www.leetchi.com')).toBeVisible()

    // The address is in no answer the page received, and the page says where it will appear.
    await expect(phone.getByText(plain(page.addressAfterReply(true)))).toBeVisible()
    await expect(phone.getByText(/12 quai de la Loire/)).toHaveCount(0)
    expect(bodies.join('\n')).not.toContain('quai de la Loire')

    // Answering "Je viens" brings it.
    await phone.getByRole('button', { name: guest.yes }).click()
    await phone.getByLabel(new RegExp(guest.nameLabel)).fill('Léa Martin')
    await phone.getByRole('checkbox', { name: 'Cérémonie' }).check()
    await phone.getByRole('button', { name: guest.send }).click()
    await expect(phone.getByText(/12 quai de la Loire/)).toBeVisible()
    await expect(phone.getByText(plain(page.addressAfterReply(true)))).toHaveCount(0)
  } finally {
    await context.close()
  }
})
