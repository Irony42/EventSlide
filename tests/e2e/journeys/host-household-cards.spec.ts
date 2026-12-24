import { csrfHeaders, expect, test } from '../fixtures/app'
import { invitedHost } from '../fixtures/invitation'
import { fittedCopy } from '../fixtures/paperCopy'
import { decodeQr } from '../fixtures/qrDecode'
import { backToCard, openShare } from '../fixtures/invitationPanels'
import { fr } from '../../../web/src/lib/i18n/fr'
import type { Locator, Page } from '@playwright/test'

/**
 * One printed card per household (spec 30, lot 3, PR 12), from the host's tab to what a phone reads.
 *
 * What no cheaper ring can answer: **does the QR of each card, read from what the paper shows, lead to
 * its household's own link (`<invitation>#f=<token>`), and do five households make two pages?** The
 * host lists five households, ticks « Une carte par foyer », and in print media the cards are laid out
 * four to a sheet, each with its household's name; a reader finds the personal link in the first card
 * of each page; the secret is written nowhere in clear on the sheet; unticking the option restores the
 * same card repeated. Chromium desktop only: print rendering is a Chromium behaviour.
 */

const text = fr.guestInvite.host

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'print rendering is a Chromium behaviour')
})

/** The size in PDF points of each page the browser would print, with the page's own @page rules. */
const pagesOf = async (page: Page): Promise<number> => {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1')
  return [...pdf.matchAll(/\/Type\s*\/Page\b(?!s)/g)].length
}

test('each household’s card carries its own link as a QR, four to a sheet, the secret only inside the code', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const { event, url } = await invitedHost(host, app, 'cartes-foyers')
  const headers = await csrfHeaders(host.request, app)
  const tokens: Record<string, string> = {}
  for (const name of ['Famille Martin', 'Les Durand', 'Hugo Roux', 'Léa Petit', 'Famille Lopez']) {
    const created = await host.request.post(app.url(`/api/events/${event.slug}/households`), {
      headers,
      data: { name, places: 3 },
    })
    expect(created.status()).toBe(201)
    tokens[name] = ((await created.json()) as { household: { token: string } }).household.token
  }

  await host.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
  // On screen the preview, on paper the copy: one of the two is visible at a time.
  const sheets = host.locator('[data-household-sheet]:visible')
  const common = host.locator('[data-format]:not([data-household-sheet]):visible')
  await expect(common.getByRole('img', { name: /QR/ })).toHaveCount(4)

  // --- Ticking the option lays one card per household: five cards, two sheets.
  await host.getByLabel(text.printPerHousehold).check()
  await expect(host.getByText(text.printPerHouseholdHint(5, 2))).toBeVisible()
  // On the screen only the first sheet is built (a list of 500 must not redraw 500 cards); the paper has them all.
  await expect(sheets).toHaveCount(1)
  await expect(sheets.first()).toBeVisible()
  await host.emulateMedia({ media: 'print' })
  await expect(sheets).toHaveCount(2)
  await expect(sheets.first().getByRole('img', { name: /QR/ })).toHaveCount(4)
  await expect(sheets.nth(1).getByRole('img', { name: /QR/ })).toHaveCount(1)
  expect(await pagesOf(host)).toBe(2)

  // --- A reader finds each household's own link in what the paper shows, and the name is on the card.
  await expect(sheets.first()).toContainText('Famille Martin')
  expect(await decodeQr(sheets.first().getByRole('img', { name: /QR/ }).first())).toBe(
    `${url}#f=${tokens['Famille Martin']}`,
  )
  await expect(sheets.nth(1)).toContainText('Famille Lopez')
  expect(await decodeQr(sheets.nth(1).getByRole('img', { name: /QR/ }).first())).toBe(
    `${url}#f=${tokens['Famille Lopez']}`,
  )

  // --- The secret is written nowhere in clear on the paper, nor is the fragment.
  for (const secret of Object.values(tokens)) {
    await expect(sheets.first()).not.toContainText(secret)
    await expect(sheets.nth(1)).not.toContainText(secret)
  }
  await expect(sheets.first()).not.toContainText('#f=')

  // --- Unticking restores the same card, four times, on one page.
  await host.emulateMedia({ media: 'screen' })
  await host.getByLabel(text.printPerHousehold).uncheck()
  await expect(sheets).toHaveCount(0)
  await expect(common.getByRole('img', { name: /QR/ })).toHaveCount(4)
  await host.emulateMedia({ media: 'print' })
  expect(await pagesOf(host)).toBe(1)
})

const fontOf = (card: Locator) =>
  card
    .locator('[data-fit]')
    .first()
    .evaluate((el) => parseFloat(getComputedStyle(el).fontSize))

test('a long title is fitted on the sheets after the first like on the first, and a 36-character name fits every design', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const { event } = await invitedHost(host, app, 'cartes-foyers-longues')
  const headers = await csrfHeaders(host.request, app)
  const name = 'Famille Montmorency-Castelnau-Vi'.padEnd(36, 'x')
  expect([...name]).toHaveLength(36)
  for (let i = 0; i < 5; i += 1) {
    const created = await host.request.post(app.url(`/api/events/${event.slug}/households`), {
      headers,
      data: { name: i === 0 ? name : `Foyer ${i}`, places: 2 },
    })
    expect(created.status()).toBe(201)
  }
  await host.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
  await host.getByLabel(text.printPerHousehold).check()
  await host.emulateMedia({ media: 'print' })
  const sheets = host.locator('[data-household-sheet]:visible')
  await expect(sheets).toHaveCount(2)

  // Page 1 and page 2 carry the same card text: fitted alike, nothing overflowing.
  const first = await fontOf(sheets.first().locator('[data-print-card]').first())
  const second = await fontOf(sheets.nth(1).locator('[data-print-card]').first())
  expect(first).toBeGreaterThan(0)
  expect(Math.abs(first - second)).toBeLessThan(first * 0.35)
  const sizesOf = (sheet: Locator) =>
    sheet
      .locator('[data-print-card]')
      .first()
      .locator('[data-fit]')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).fontSize))
  // Same texts, so the same fitted sizes: a sheet that was never fitted keeps the unfitted CSS size.
  expect(await sizesOf(sheets.nth(1))).toEqual(await sizesOf(sheets.first()))

  for (const design of [
    'Essentiel',
    'Ticket de caisse',
    'Souvenir',
    'Billet',
    'Carte d’embarquement',
    'Guirlande',
  ]) {
    await host.emulateMedia({ media: 'screen' })
    // The designs are on the card's screen; the cards of the households are what sharing prints.
    await backToCard(host)
    await host.getByRole('radio', { name: design }).check({ force: true })
    await openShare(host)
    await host.emulateMedia({ media: 'print' })
    const label = sheets.first().locator('[data-household-name]').first()
    await expect(label).toContainText('Famille Montmorency', { timeout: 5000 })
    const box = await label.evaluate((n) => ({
      inside:
        n.getBoundingClientRect().right <=
        (n.closest('[data-print-card]') as HTMLElement).getBoundingClientRect().right + 1,
    }))
    expect(box.inside, design).toBe(true)
  }
})

/** Every text the paper's copy could not fit, sheet by sheet, once the copy has settled. */
const cutOnPaper = async (page: Page): Promise<readonly (readonly string[])[]> => {
  await fittedCopy(page, 'paper')
  return page
    .locator('[data-print="sheet"] [data-household-sheet]')
    .evaluateAll((sheets) =>
      sheets.map((sheet) =>
        Array.from(sheet.querySelectorAll('[data-clipped="true"]'), (each) =>
          (each.textContent ?? '').slice(0, 40),
        ),
      ),
    )
}

test('on Cuvée, a household whose name takes two lines does not cost every card its programme', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const { event } = await invitedHost(host, app, 'cartes-foyers-nom-long')
  const headers = await csrfHeaders(host.request, app)
  const moments = ['Cérémonie', 'Vin d’honneur', 'Dîner', 'Bal'].map((label, i) => ({
    label,
    time: `${15 + 2 * i}:00`,
  }))
  const form = await host.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
    headers,
    data: { enabled: true, form: { moments, diet: false } },
  })
  expect(form.status()).toBe(200)
  const name = 'Christophe et Emmanuelle Lemoine-Roy'
  const created = await host.request.post(app.url(`/api/events/${event.slug}/households`), {
    headers,
    data: { name, places: 2, moments: null },
  })
  expect(created.status()).toBe(201)

  const share = app.url(`/admin/events/${event.slug}/invitations?panel=partage`)
  await host.goto(share)
  await host.evaluate(
    ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
    [event.slug, JSON.stringify({ design: 'cuvee', programme: true })] as const,
  )
  await host.goto(share)
  await host.getByLabel(text.printPerHousehold).check()
  await host.emulateMedia({ media: 'print' })

  expect(await cutOnPaper(host)).toEqual([[]])
  const card = host.locator('[data-print="sheet"] [data-print-card]').first()
  await expect(card.locator('[data-household-name]')).toContainText('Christophe et Emmanuelle')
  for (const { label } of moments) await expect(card).toContainText(label)
})

test('a household of the second sheet has no text cut on paper: the host is told what every card gave up, or whose name is too long', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const { event } = await invitedHost(host, app, 'cartes-foyers-programme')
  const headers = await csrfHeaders(host.request, app)
  const form = await host.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
    headers,
    data: {
      enabled: true,
      form: {
        moments: [
          { label: 'Apéro chez Jean-Michel et Marie-Claire', time: '19:30' },
          { label: 'Buffet de Saint-Aubin-sur-Mer partagé', time: '21:00' },
          { label: 'Gâteau-surprise de Marie-Claire et Jean', time: '22:30' },
          { label: 'Bal', time: '23:45' },
        ],
        diet: false,
      },
    },
  })
  expect(form.status()).toBe(200)
  const { rsvpForm } = (await form.json()) as {
    rsvpForm: { form: { moments: { id: string; label: string }[] } }
  }
  const ball = rsvpForm.form.moments.find((moment) => moment.label === 'Bal')?.id
  const invite = async (name: string, moments: readonly (string | undefined)[] | null) => {
    const created = await host.request.post(app.url(`/api/events/${event.slug}/households`), {
      headers,
      data: { name, places: 2, moments },
    })
    expect(created.status()).toBe(201)
  }
  // The first sheet is for the ball, which fits; the household of the second comes to everything.
  for (const name of ['Famille Martin', 'Les Durand', 'Hugo Roux', 'Léa Petit']) {
    await invite(name, [ball])
  }
  await invite('Famille Lopez', null)

  const share = app.url(`/admin/events/${event.slug}/invitations?panel=partage`)
  const wear = async (design: string) => {
    await host.goto(share)
    await host.evaluate(
      ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
      [event.slug, JSON.stringify({ design, programme: true })] as const,
    )
    await host.goto(share)
    await host.getByLabel(text.printPerHousehold).check()
  }

  for (const design of ['bocal', 'cuvee', 'roneo']) {
    await wear(design)
    // Another word: the cards are measured again, now that there is one for each household.
    await host.getByLabel(text.shortLabel).fill('Venez nombreux.')
    await expect(host.getByText(text.degradedProgramme)).toBeVisible()
    await host.emulateMedia({ media: 'print' })
    expect(await cutOnPaper(host), design).toEqual([[], []])
    await host.emulateMedia({ media: 'screen' })
  }

  const long = 'FAMILLE MONTMORENCY-CASTELNAU-VIEUX'
  await invite(long, [ball])
  await wear('cuvee')
  await expect(host.getByText(text.degradedHousehold(long))).toBeVisible()
})

/** The page scrolls smoothly: a scroll asked for while another one runs ends anywhere. */
const scrollEnded = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    let still = 0
    for (let last = window.scrollY; still < 5; last = window.scrollY) {
      await new Promise((done) => requestAnimationFrame(done))
      still = window.scrollY === last ? still + 1 : 0
    }
  })

test('what the cards gave up is said over the print button, wherever the host is in the options, on a laptop and on a phone', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const { event } = await invitedHost(host, app, 'cartes-message-en-bas')
  const headers = await csrfHeaders(host.request, app)
  const moments = [
    { label: 'Apéro chez Jean-Michel et Marie-Claire', time: '19:30' },
    { label: 'Buffet de Saint-Aubin-sur-Mer partagé', time: '21:00' },
    { label: 'Gâteau-surprise de Marie-Claire et Jean', time: '22:30' },
    { label: 'Bal', time: '23:45' },
  ]
  const form = await host.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
    headers,
    data: { enabled: true, form: { moments, diet: false } },
  })
  expect(form.status()).toBe(200)
  const long = 'FAMILLE MONTMORENCY-CASTELNAU-VIEUX'
  const created = await host.request.post(app.url(`/api/events/${event.slug}/households`), {
    headers,
    data: { name: long, places: 2, moments: null },
  })
  expect(created.status()).toBe(201)
  const share = app.url(`/admin/events/${event.slug}/invitations?panel=partage`)
  await host.goto(share)
  await host.evaluate(
    ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
    [event.slug, JSON.stringify({ design: 'cuvee', programme: true })] as const,
  )

  for (const size of [
    { width: 1280, height: 720 },
    { width: 360, height: 640 },
  ]) {
    await host.setViewportSize(size)
    await host.goto(share)
    const perHousehold = host.getByLabel(text.printPerHousehold)
    await perHousehold.check()
    const told = host.getByText(text.degradedHousehold(long))
    await expect(told).toBeVisible()
    await expect(host.getByText(text.degradedProgramme)).toBeVisible()
    // Two sentences, and more may come: past its part of the screen the message scrolls in its box.
    const footer = await host.locator('[data-panel-footer]').boundingBox()
    expect((footer?.height ?? size.height) / size.height).toBeLessThan(0.36)
    // Every control the keyboard goes through stays clear of the footer that holds the message.
    await host.locator('body').press('Tab')
    await perHousehold.focus()
    for (const control of [perHousehold, host.getByLabel(text.shortLabel)]) {
      await expect(control).toBeFocused()
      // Read whole, without scrolling the message: it is the sentence the host has to act on.
      await expect(told).toBeInViewport({ ratio: 1 })
      await expect(host.getByRole('button', { name: text.printButton })).toBeInViewport()
      await expect
        .poll(
          () =>
            control.evaluate((n) => {
              const footer = document.querySelector('[data-panel-footer]') as HTMLElement
              return footer.getBoundingClientRect().top - n.getBoundingClientRect().bottom
            }),
          {
            message: `${size.width} px, ${await control.evaluate((n) => n.tagName)}: clear of the footer`,
          },
        )
        // To the pixel: a field scrolled to the edge of the footer lands on a fraction of one.
        .toBeGreaterThan(-1)
      // The next field starts at the very bottom of the screen, its first line behind the footer.
      await scrollEnded(host)
      await host.getByLabel(text.shortLabel).evaluate((n) =>
        window.scrollBy({
          top: n.getBoundingClientRect().top - (window.innerHeight - 45),
          behavior: 'instant',
        }),
      )
      await scrollEnded(host)
      await host.keyboard.press('Tab')
    }
  }
})
