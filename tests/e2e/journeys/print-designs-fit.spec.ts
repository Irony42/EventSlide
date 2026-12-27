import { closeQuietly, expect, test } from '../fixtures/app'
import { fittedCopy } from '../fixtures/paperCopy'
import { fitViolations } from '../fixtures/textFit'
import { fr } from '../../../web/src/lib/i18n/fr'
import type { Page } from '@playwright/test'

/**
 * No text of the new print designs is ever cut (spec 46 §4.2, §12), measured in a real browser on
 * the host's real print page: Quine, Carreau, Conserve, Fanzine and Grille (and the variants of Carreau and Conserve), three event colours (very light, the yellow, very
 * dark), French, German and English, and a loop of text vectors (the limits of
 * `PRINT_TEXT_LIMITS`, the realistic examples of the mock-up, a title of one 60-letter word, a title
 * in accented capitals, hyphenated names).
 *
 * One navigation per design, colour and language, then the vectors are typed into the fields and
 * every printed card of the page is measured (`textFit.ts`): the cost is the loop, not a test per
 * case. Chromium desktop only (the font metrics are the browser's own).
 */

interface Vector {
  readonly title: string
  readonly tagline: string
  readonly note: string
  readonly date: string
  readonly table: string
}

const VECTORS: readonly Vector[] = [
  {
    title: 'Fête de l’asso Les Joyeux Pédaleurs',
    tagline: 'La case libre, c’est vous : envoyez vos photos',
    note: '',
    date: 'Samedi 14 juin, salle des fêtes de Vaux',
    table: 'Table 4',
  },
  {
    title: 'Soirée des 10 ans de l’atelier',
    tagline: 'Envoyez vos photos, elles passent sur l’écran.',
    note: '',
    date: 'Vendredi 20 juin, 19 h, l’atelier, 12 rue des Forges',
    table: 'Table 2',
  },
  {
    title: 'Les 18 ans de Maël',
    tagline: 'Entrée libre, photos obligatoires',
    note: 'Merci d’être venus',
    date: '12 rue de la Mairie, Saint-Aubin',
    table: 'Au salon',
  },
  // The limits, in words: title 60, tagline 70, note 140, date 50, table 18.
  {
    title: 'Fête de la musique du quartier des Tilleuls et du Parc ok',
    tagline: 'Envoyez vos plus belles photos de la soirée, on les passe en direct',
    note: 'Un grand merci à tous ceux qui sont venus de loin pour fêter ça avec nous, la soirée ne fait que commencer et il y en aura pour tout le monde.',
    date: 'Samedi 14 juin 2026, salle des fêtes, Saint-Aubin',
    table: 'Table des amis 12',
  },
  // A title of one word of 60 letters, without a space.
  { title: 'T'.repeat(60), tagline: 'Merci d’être là', note: '', date: '14 juin', table: '7' },
  // Accented capitals.
  {
    title: 'ÉLODIE ÉMILIE ÉTIENNE ÉCOLE ÉTÉ ÉLÉPHANT ÉGLISE ÉCHAPPÉ',
    tagline: 'ÉCOLE ÉTÉ ÉGLISE ÉCHAPPÉ ÉLÉPHANT ÉLODIE ÉMILIE',
    note: '',
    date: 'ÉTÉ 2026',
    table: 'ÉCOLE',
  },
  // Hyphenated names, which must not break at the hyphen.
  {
    title: 'Famille Okafor-Lefèvre et Jean-Michel Dupuis',
    tagline: 'Les Jean-Michel et Marie-Claire vous attendent',
    note: '',
    date: 'Saint-Aubin-sur-Mer',
    table: 'Saint-Aubin',
  },
  // Nothing optional.
  { title: 'Camille & Sacha', tagline: '', note: '', date: '', table: '' },
]

const COLOURS = ['#fff3a0', '#e8c200', '#14213d'] as const
const LANGUAGES = ['fr', 'de', 'en'] as const
/** Each look measured: a design, and the variants of Carreau and Conserve that move its boxes. */
const LOOKS = [
  { name: 'quine', design: 'quine' },
  { name: 'carreau', design: 'carreau' },
  { name: 'carreau-croix-thin', design: 'carreau', motif: 'croix', border: 'thin' },
  { name: 'conserve', design: 'conserve' },
  { name: 'conserve-lines', design: 'conserve', variant: 'lines' },
  { name: 'fanzine', design: 'fanzine' },
  { name: 'grille', design: 'grille' },
] as const
const DESIGNS = LOOKS

const text = fr.admin

const fill = async (page: Page, label: string, value: string): Promise<void> => {
  await page.getByLabel(label, { exact: true }).fill(value)
}

// The browser prints with the sizes found on screen (nothing is fitted again once its dialog is open), so
// the sheet it takes must be at the size of the paper there already: at 40 or 71 % of it, a text could
// be fitted one step too big, and be cut once printed.
test('the paper copy of the cards is measured at the size of the paper, whatever the preview shows', async ({
  app,
  surfaces,
}) => {
  test.setTimeout(120_000)
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'fit-true-size', name: 'Les 50 ans de Jo' })
  await host.goto(app.url(`/admin/events/${event.slug}/print`))
  for (const format of ['card', 'a5', 'a4'] as const) {
    await host.evaluate(
      ([slug, prefs]) => window.localStorage.setItem(`eventslide.print.${slug}`, prefs),
      [event.slug, JSON.stringify({ design: 'conserve', format, language: 'de' })] as const,
    )
    await host.reload()
    for (const view of [text.printViewCard, text.printViewSheet]) {
      await host.getByRole('button', { name: view }).click()
      const preview = await fittedCopy(host, 'preview')
      const onScreen = await fittedCopy(host, 'paper')
      await host.emulateMedia({ media: 'print' })
      const printed = await fittedCopy(host, 'paper')
      await host.emulateMedia({ media: 'screen' })

      expect(printed.sizes.length, `${format}, ${view}`).toBeGreaterThan(0)
      expect(onScreen.card, `${format}, ${view}`).toBe(printed.card)
      expect(onScreen.sizes, `${format}, ${view}`).toEqual(printed.sizes)
      // The preview keeps the scale of the room it has.
      expect(preview.sheet, `${format}, ${view}`).toBeGreaterThan(0)
      expect(preview.sheet, `${format}, ${view}`).toBeLessThanOrEqual(preview.room + 1)
    }
  }
})

// A print face is asked for when the first card wears it: until it is there the card is in a stand-in, wider
// than the condensed faces, and cut. The paper would keep that moment, so the button waits for the faces.
test('the print button waits for the faces of the cards, so that no text is cut on the paper', async ({
  app,
  browser,
  surfaces,
}) => {
  const event = await app.seedEvent({ slug: 'fit-late-faces', name: 'Camille & Sacha' })
  // The service worker fetches the faces itself once it controls the page, out of the reach of `route`.
  const context = await browser.newContext({
    storageState: await surfaces.host.context().storageState(),
    serviceWorkers: 'block',
  })
  const host = await context.newPage()
  await host.addInitScript(
    ([slug, prefs]) => {
      window.localStorage.setItem(`eventslide.print.${slug}`, prefs)
      const printed: { fonts: string; texts: number; cut: string[] }[] = []
      Object.assign(window, { printed })
      window.print = () => {
        const texts = [
          ...document.querySelectorAll<HTMLElement>(
            '[data-print="sheet"] [data-print-card] [data-text]',
          ),
        ]
        printed.push({
          fonts: document.fonts.status,
          texts: texts.length,
          cut: texts
            .filter(
              (each) => each.dataset['clipped'] === 'true' || each.scrollWidth > each.clientWidth,
            )
            .map((each) => each.textContent ?? ''),
        })
      }
    },
    [event.slug, JSON.stringify({ design: 'conserve', language: 'de', panel: 'print' })] as const,
  )
  const printed = () =>
    host.evaluate(
      () =>
        (window as unknown as { printed: { fonts: string; texts: number; cut: string[] }[] })
          .printed,
    )
  let release = () => {}
  const held = new Promise<void>((done) => {
    release = done
  })
  await host.route('**/*.woff2', async (route) => {
    await held
    await route.continue()
  })
  await host.goto(app.url(`/admin/events/${event.slug}/print`))
  await expect(host.locator('[data-print-card="conserve"]').first()).toBeVisible()
  expect(await host.evaluate(() => document.fonts.status)).toBe('loading')

  const button = host.getByRole('button', { name: text.printKitPrint, exact: true })
  // The button reads the event again, then prints: once it can be pressed again, the print was asked for.
  const reread = host.waitForResponse((response) =>
    response.url().endsWith(`/api/events/${event.slug}`),
  )
  await button.click()
  await reread
  await expect(button).toBeEnabled()
  expect(await printed()).toEqual([])

  release()
  await expect.poll(printed).toHaveLength(1)
  const [paper] = await printed()
  expect(paper?.texts).toBeGreaterThan(0)
  expect(paper).toMatchObject({ fonts: 'loaded', cut: [] })
  await closeQuietly(context)
})

for (const look of DESIGNS) {
  const design = look.design
  test(`${look.name}: no text is cut, whatever the colour, the language and the words`, async ({
    app,
    surfaces,
  }) => {
    test.setTimeout(240_000)
    const { host } = surfaces
    const event = await app.seedEvent({ slug: `fit-${look.name}`, name: 'Camille & Sacha' })
    const address = app.url(`/admin/events/${event.slug}/print`)
    const failures: string[] = []

    for (const colour of COLOURS) {
      for (const language of LANGUAGES) {
        await host.goto(address)
        await host.evaluate(
          ([slug, prefs]) => window.localStorage.setItem(`eventslide.print.${slug}`, prefs),
          [
            event.slug,
            JSON.stringify({ ...look, colour, language, panel: 'texts', steps: true }),
          ] as const,
        )
        await host.reload()
        await expect(host.getByLabel(text.printKitTitleField, { exact: true })).toBeVisible()
        // A card in another language than the console's is drawn once that language has arrived.
        await expect(host.locator(`[data-print-card="${design}"]`).first()).toBeVisible()

        for (const vector of VECTORS) {
          await fill(host, text.printKitTitleField, vector.title)
          await fill(host, text.printKitTagline, vector.tagline)
          await fill(host, text.printKitNote, vector.note)
          await fill(host, text.printKitDate, vector.date)
          await fill(host, text.printKitTable, vector.table)
          const cards = await host.locator(`[data-print-card="${design}"]`).count()
          expect(cards).toBeGreaterThan(0)
          for (const violation of await fitViolations(host)) {
            failures.push(
              `${look.name} ${colour} ${language} "${vector.title.slice(0, 20)}": ${violation.rule} — ${violation.text} — ${violation.detail}`,
            )
          }
        }
      }
    }
    expect(failures).toEqual([])
  })
}

// A self-hosted instance with a long address: the typed fallback (code and address) is the one text a
// phone without a QR reader relies on, so it wraps on two lines and is never cut, with the table at its limit.
const LONG_HOST = 'evenements.association-des-amis-du-vieux-moulin.fr'

for (const look of DESIGNS) {
  const design = look.design
  test(`${look.name}: the typed fallback of a long address is never cut`, async ({
    app,
    surfaces,
  }) => {
    test.setTimeout(120_000)
    const { host } = surfaces
    const event = await app.seedEvent({ slug: `fit-long-${look.name}`, name: 'Camille & Sacha' })
    const failures: string[] = []
    await host.route(`**/api/events/${event.slug}`, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback()
      const response = await route.fetch()
      const body = (await response.json()) as { joinUrl: string }
      const joinUrl = new URL(body.joinUrl)
      joinUrl.host = LONG_HOST
      joinUrl.protocol = 'https:'
      return route.fulfill({ response, json: { ...body, joinUrl: joinUrl.toString() } })
    })
    for (const language of LANGUAGES) {
      await host.goto(app.url(`/admin/events/${event.slug}/print`))
      await host.evaluate(
        ([slug, prefs]) => window.localStorage.setItem(`eventslide.print.${slug}`, prefs),
        [
          event.slug,
          JSON.stringify({ ...look, colour: '#e8c200', language, panel: 'texts', steps: true }),
        ] as const,
      )
      await host.reload()
      await expect(host.getByLabel(text.printKitTitleField, { exact: true })).toBeVisible()
      await fill(host, text.printKitTable, 'Table des amis 12')
      await expect(host.locator(`[data-print-card="${design}"]`).first()).toContainText(LONG_HOST)
      for (const violation of await fitViolations(host)) {
        failures.push(
          `${look.name} ${language}: ${violation.rule} — ${violation.text} — ${violation.detail}`,
        )
      }
    }
    expect(failures).toEqual([])
  })
}

// The fixed words of Conserve ("Millésime", the three medals, the list of ingredients, the net
// weight) are text too: German lengthens them, and every language of the app must keep them whole.
const SEVEN = ['fr', 'en', 'de', 'es', 'it', 'nl', 'pt'] as const

test('conserve: its fixed words are never cut, in the seven languages, with a table number or without', async ({
  app,
  surfaces,
}) => {
  test.setTimeout(180_000)
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'fit-conserve-words', name: 'Camille & Sacha' })
  const failures: string[] = []
  for (const variant of ['full', 'lines'] as const) {
    for (const language of SEVEN) {
      await host.goto(app.url(`/admin/events/${event.slug}/print`))
      await host.evaluate(
        ([slug, prefs]) => window.localStorage.setItem(`eventslide.print.${slug}`, prefs),
        [
          event.slug,
          JSON.stringify({
            design: 'conserve',
            variant,
            colour: '#e8c200',
            language,
            panel: 'texts',
            steps: true,
          }),
        ] as const,
      )
      await host.reload()
      await expect(host.getByLabel(text.printKitTitleField, { exact: true })).toBeVisible()
      for (const table of ['Table 12', 'Au salon']) {
        await fill(host, text.printKitTitleField, 'Les 50 ans de Jo')
        await fill(host, text.printKitNote, 'farine, beurre, 50 bougies, amis de longue date')
        await fill(host, text.printKitDate, 'Samedi 7 juin 2026, chez Jo')
        await fill(host, text.printKitTable, table)
        for (const violation of await fitViolations(host)) {
          failures.push(
            `${variant} ${language} "${table}": ${violation.rule} — ${violation.text} — ${violation.detail}`,
          )
        }
      }
    }
  }
  expect(failures).toEqual([])
})

test('fanzine: a photograph becomes vector dots, and the card still has no cut text', async ({
  app,
  surfaces,
}) => {
  test.setTimeout(120_000)
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'fit-fanzine-photo', name: 'Camille & Sacha' })
  await host.goto(app.url(`/admin/events/${event.slug}/print`))
  await host.evaluate(
    ([slug, prefs]) => {
      window.localStorage.setItem(`eventslide.print.${slug}`, prefs)
      // A picture the page draws itself (a gradient and a disc), kept as the host's photograph is.
      const canvas = document.createElement('canvas')
      canvas.width = 240
      canvas.height = 160
      const context = canvas.getContext('2d')
      if (context === null) throw new Error('no canvas')
      const gradient = context.createLinearGradient(0, 0, 240, 160)
      gradient.addColorStop(0, '#fff')
      gradient.addColorStop(1, '#222')
      context.fillStyle = gradient
      context.fillRect(0, 0, 240, 160)
      context.fillStyle = '#111'
      context.beginPath()
      context.arc(120, 80, 40, 0, 7)
      context.fill()
      window.localStorage.setItem(`eventslide.printPhoto.${slug}`, canvas.toDataURL('image/jpeg'))
    },
    [
      event.slug,
      JSON.stringify({ design: 'fanzine', colour: '#e8c200', panel: 'texts', steps: true }),
    ] as const,
  )
  await host.reload()
  await expect(host.getByLabel(text.printKitTitleField, { exact: true })).toBeVisible()
  const dots = host.locator('[data-print-card="fanzine"] svg path[class*="fDots"]').first()
  await expect(dots).toHaveAttribute('d', /^M/)
  // No raster stands in for the dots: the frame holds an SVG and no image.
  expect(await host.locator('[data-print-card="fanzine"] [data-print-photo] img').count()).toBe(0)
  expect(await fitViolations(host)).toEqual([])
})

// With no photograph the comic card draws the initials in the panel that also holds the speech bubble:
// a title on several lines squeezes the panel, and the bubble must still leave them whole.
test('the comic card’s speech bubble never covers the initials', async ({ app, surfaces }) => {
  test.setTimeout(120_000)
  const { host } = surfaces
  const cases = [
    { name: 'Mariage de Camille & Sacha', language: 'fr', initials: 'C & S' },
    {
      name: 'Hochzeit von Friederike-Charlotte und Maximilian Schwarzenberger',
      language: 'de',
      initials: 'F & M',
    },
    { name: 'Mariage d’Émilie et Éric', language: 'pt', initials: 'É & É' },
  ] as const
  for (const [at, { name, language, initials }] of cases.entries()) {
    const event = await app.seedEvent({ slug: `fit-comic-${at}`, name })
    await host.goto(app.url(`/admin/events/${event.slug}/print`))
    for (const format of ['card', 'a5', 'a4'] as const) {
      await host.evaluate(
        ([slug, prefs]) => window.localStorage.setItem(`eventslide.print.${slug}`, prefs),
        [event.slug, JSON.stringify({ design: 'bd', format, language })] as const,
      )
      await host.reload()
      const card = host.locator('[data-print-card="bd"]').first()
      await expect(card).toBeVisible()
      await expect(card.getByText(initials, { exact: true })).toBeVisible()
      await fittedCopy(host, 'preview')
      const covered = await card.evaluate((face, monogram) => {
        const mono = [...face.querySelectorAll('div')].find((each) => each.textContent === monogram)
        const bubble = face.querySelector('p')?.parentElement
        const panel = mono?.parentElement
        if (!mono || !bubble || !panel) return 'not drawn'
        const range = document.createRange()
        range.selectNodeContents(mono)
        const word = range.getBoundingClientRect()
        const under = bubble.getBoundingClientRect()
        const box = panel.getBoundingClientRect()
        // The tail hangs under the bubble, outside its box.
        const tail = -parseFloat(getComputedStyle(bubble, '::before').bottom)
        const reach = under.bottom + tail
        if (word.top < reach - 1) return `bubble over initials by ${reach - word.top}`
        return word.bottom > box.bottom + 1 ? 'initials out of the panel' : ''
      }, initials)
      expect(covered, `${language}, ${format}`).toBe('')
    }
  }
})
