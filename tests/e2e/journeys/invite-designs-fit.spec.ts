import type { Page } from '@playwright/test'
import { csrfHeaders, expect, test } from '../fixtures/app'
import { fittedCopy } from '../fixtures/paperCopy'
import { fitViolations } from '../fixtures/textFit'
import { fittedTexts } from '../fixtures/fittedTexts'
import { orangePhoto } from '../fixtures/invitationImage'
import { invitedHost, saveInvitation } from '../fixtures/invitation'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * No text of an invitation-only design is ever cut (spec 46 §4.2, §12), measured in a real browser
 * on the host's real invitations page: Cahier Seyès on paper (A6 and A5), as a square and as a
 * story, in the seven languages, over a loop of text vectors (the limits, a title of one long word,
 * hyphenated names, and letters Playwrite lacks: ß ñ ĳ ã, set in the fallback face, whose baseline
 * differs). French runs the three colours, the other languages one.
 *
 * A vector is read without a single violation. The one allowed exception is a vector made to have
 * no room (`noRoom`: a 40-letter title, a 30-letter place): the card then says so, to the host
 * (`degradedTooLong`); a text silently cut, on any other vector, is the failure. Chromium desktop only (the font metrics are the browser's).
 */

interface Vector {
  readonly title: string
  readonly venueName: string
  readonly address: string
  readonly message: string
  /** Made to have no room: the card may say so instead of fitting. */
  readonly noRoom?: true
  /** The same on the square image only: every other surface must hold it whole. */
  readonly noRoomOnSquare?: true
}

const VECTORS: readonly Vector[] = [
  {
    title: 'Léa fête ses 40 ans',
    venueName: 'La Guinguette du Port',
    address: '12 quai de la Loire\n44000 Nantes',
    message: 'Apéro à 19 h, venez comme vous êtes.',
  },
  {
    title: 'Fête de la musique du quartier des Tilleuls et du Parc ok',
    venueName: 'Salle des fêtes de Saint-Aubin-sur-Mer et ses environs ok',
    address: '12 rue de la Mairie, Saint-Aubin-sur-Mer\n44000 Nantes',
    message:
      'Un grand merci à tous ceux qui viennent de loin pour fêter ça avec nous, apportez un plat à partager et de la bonne humeur pour toute la soirée.',
    // Every field at its limit at once: the A6 has no room for it, and says so.
    noRoom: true,
  },
  {
    title: 'T'.repeat(40),
    venueName: 'V'.repeat(30),
    address: 'A'.repeat(40),
    message: 'M'.repeat(60),
    noRoom: true,
  },
  {
    title: 'Famille Okafor-Lefèvre et Jean-Michel Dupuis',
    venueName: 'Chez Marie-Claire',
    address: 'Saint-Aubin-sur-Mer',
    message: 'Les Jean-Michel et Marie-Claire vous attendent.',
  },
  { title: 'Camille & Sacha', venueName: '', address: '', message: '' },
  // A venue at its 80 characters, with compound names: it wraps and is never cut.
  {
    title: 'Mariage de Camille & Sacha',
    venueName: 'Domaine de la Grande Chartreuse Saint-Hugues, salle des Orangers, Vaulx-en-Velin',
    address: '8 impasse des Tilleuls, Saint-Germain-en-Laye',
    message: 'Venez avec un sourire.',
    noRoomOnSquare: true,
  },
  {
    title: 'Straße Ñandú Ĳsselmeer Ação',
    venueName: 'Café Ñoño à Ĳmuiden',
    address: 'Große Straße 5\n1976 Ĳmuiden',
    message: 'Ĳsselmeer, ñandú, ação, Fußball !',
  },
]

/**
 * The programme of a Carnet de bal comes from the replies' form (spec 46 §6.3): four moments, four
 * moments at their limit (40 letters, compound names), several days, and none (the fallback line).
 */
interface MomentSet {
  readonly name: string
  readonly moments: readonly { label: string; time?: string; day?: number }[]
}
const long = (text: string): string => text.slice(0, 40)
const MOMENT_SETS: readonly MomentSet[] = [
  {
    name: 'four',
    moments: [
      { label: 'Premiers verres', time: '20:00' },
      { label: 'Le dîner', time: '21:00' },
      { label: 'Le gâteau', time: '22:30' },
      { label: 'On danse', time: '23:00' },
    ],
  },
  {
    name: 'long',
    moments: [
      { label: long('Apéro chez Jean-Michel et Marie-Claire de Saint-Aubin'), time: '19:30' },
      { label: long('Buffet de la Saint-Aubin-sur-Mer partagé'), time: '21:00' },
      { label: long('Gâteau-surprise de Marie-Claire et Jean-Pierre'), time: '22:30' },
      { label: long('Bal des Tilleuls et du Parc, sans fin'), time: '23:45' },
    ],
  },
  {
    name: 'days',
    moments: [
      { label: 'Arrivée, pizzas', day: 0, time: '19:00' },
      { label: 'La grande fête', day: 1, time: '20:00' },
      { label: 'Brunch, retour', day: 2, time: '11:00' },
    ],
  },
  { name: 'none', moments: [] },
]

const COLOURS = ['#fff3a0', '#e8c200', '#14213d'] as const
const LANGUAGES = ['fr', 'de', 'en', 'es', 'it', 'nl', 'pt'] as const
const SURFACES = ['paper-card', 'paper-a5', 'square', 'story'] as const

const host = fr.guestInvite.host

/** Carnet de bal, Bocal and Cuvée read the replies' moments (the others never print a programme here). */
const withMoments = (design: string): boolean =>
  design === 'carnet' || design === 'bocal' || design === 'cuvee'

const DESIGNS = ['seyes', 'roneo', 'carnet', 'bocal', 'cuvee'] as const

/**
 * Whether the host is told that the card has no room. The notice follows the fit (two frames, the
 * faces, then one render per block given up), so it is waited for: on a loaded runner the cards can
 * be measured before it is there.
 */
const toldNoRoom = (page: Page): Promise<boolean> =>
  page
    .getByText(host.degradedTooLong)
    .first()
    .waitFor({ state: 'attached', timeout: 10_000 })
    .then(
      () => true,
      () => false,
    )

/**
 * A reader who asks for less motion gets the same cards: the texts are sized by measuring them right
 * after each change of size, so no style may still be on its way when they are read.
 */
test('with reduced motion, the cards are fitted as they are without it', async ({
  app,
  surfaces,
}) => {
  const { host: page } = surfaces
  const { event } = await invitedHost(page, app, 'fit-reduced-motion')
  const url = app.url(`/admin/events/${event.slug}/invitations?panel=partage`)
  await page.goto(url)
  for (const design of ['seyes', 'bocal', 'cuvee'] as const) {
    await page.evaluate(
      ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
      [event.slug, JSON.stringify({ design, showAddress: true, shot: 'square' })] as const,
    )
    // The sheet of the print tab, the one the panel opens on, then the image.
    for (const surface of ['paper', 'square'] as const) {
      const read = async (reducedMotion: 'no-preference' | 'reduce') => {
        await page.emulateMedia({ reducedMotion })
        await page.goto(url)
        await expect(page.getByRole('region', { name: host.sharePanelTitle })).toBeVisible()
        if (surface === 'square') await page.getByRole('tab', { name: host.tabImage }).click()
        await expect(page.locator(`[data-print-card="${design}"]`).first()).toBeVisible()
        return fittedTexts(page)
      }
      const usual = await read('no-preference')
      expect(await read('reduce'), `${design} ${surface}`).toEqual(usual)
      expect(await fitViolations(page), `${design} ${surface}`).toEqual([])
      await expect(page.getByText(host.degradedTooLong), design).toHaveCount(0)
    }
  }
})

/**
 * One test per (design, language, programme, colour, surface): the same matrix as one long loop,
 * split so that each test loads six pages (one per vector) instead of hundreds, stays far under the
 * timeout on a loaded runner and lets the shards balance. The colour and the surface are set once,
 * in the browser's storage; each vector is then saved and the page reloaded. Only the Carnet de bal, Bocal
 * and Cuvée have a programme (the moments of the replies' form); the other designs run one test per cell.
 */
for (const design of DESIGNS) {
  for (const language of LANGUAGES) {
    for (const set of withMoments(design)
      ? language === 'fr'
        ? MOMENT_SETS
        : MOMENT_SETS.slice(0, 1)
      : [null]) {
      for (const colour of language === 'fr' && (set === null || set.name === 'four')
        ? COLOURS
        : COLOURS.slice(1, 2)) {
        for (const surface of SURFACES) {
          test(`${[design + ',', language, set?.name, colour, surface].filter(Boolean).join(' ')}: no text is cut, whatever the words`, async ({
            app,
            surfaces,
          }) => {
            const { host: page } = surfaces
            // One slug per test: a shared one made seedEvent retry past every earlier test's event
            // (`fit-cuvee-2`, `-3` ...), one POST each, until the worker's server answered 429.
            const event = await app.seedEvent({
              slug: ['fit', design, language, set?.name, colour.slice(1), surface]
                .filter(Boolean)
                .join('-'),
              name: 'Léa fête ses 40 ans',
            })
            const headers = await csrfHeaders(page.request, app)
            const url = app.url(`/admin/events/${event.slug}/invitations?panel=partage`)
            const failures: string[] = []

            await page.goto(url)
            await page.evaluate(
              ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
              [
                event.slug,
                JSON.stringify({
                  design,
                  colour,
                  showAddress: true,
                  shot: surface === 'story' ? 'story' : 'square',
                  ...(surface === 'paper-a5' ? { format: 'a5' } : {}),
                  // Bocal and Cuvée print the programme when the host asks; Carnet always does.
                  ...(design === 'bocal' || design === 'cuvee' ? { programme: set !== null } : {}),
                }),
              ] as const,
            )

            for (const vector of VECTORS) {
              const saved = await saveInvitation(page.request, app, event.slug, {
                title: vector.title,
                startsAt: '2032-12-11T18:00:00Z',
                endsAt: '2032-12-12T01:00:00Z',
                timeZone: 'Europe/Paris',
                venueName: vector.venueName === '' ? null : vector.venueName,
                address: vector.address === '' ? null : vector.address,
                message: vector.message === '' ? null : vector.message,
                language,
              })
              expect(saved.status()).toBe(200)
              await page.request.post(app.url(`/api/events/${event.slug}/guest-invite/enable`), {
                headers,
                data: {},
              })
              if (set !== null) {
                const form = await page.request.put(
                  app.url(`/api/events/${event.slug}/rsvp-form`),
                  { headers, data: { enabled: true, form: { moments: set.moments, diet: false } } },
                )
                expect(form.status()).toBe(200)
              }

              await page.goto(url)
              await expect(page.getByRole('region', { name: host.sharePanelTitle })).toBeVisible()
              if (surface === 'square' || surface === 'story') {
                await page.getByRole('tab', { name: host.tabImage }).click()
              }
              await expect(page.locator(`[data-print-card="${design}"]`).first()).toBeVisible()
              await page.evaluate(() => document.fonts.ready)
              // The fit, then what the card gives up, each take a frame or two.
              await page.evaluate(
                () =>
                  new Promise((done) =>
                    setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 300),
                  ),
              )
              const violations = await fitViolations(page)
              if (violations.length === 0) continue
              // A vector made to have no room says so, to the host: that is the one allowed outcome.
              if (
                (vector.noRoom === true ||
                  (vector.noRoomOnSquare === true && surface === 'square')) &&
                (await toldNoRoom(page))
              )
                continue
              for (const violation of violations) {
                failures.push(
                  `"${vector.title.slice(0, 20)}": ${violation.rule} — ${violation.text} — ${violation.detail}`,
                )
              }
            }
            expect(failures).toEqual([])
          })
        }
      }
    }
  }
}

/**
 * A party given as a day only (spec 54): the date line loses its hour, so every design is measured
 * again without one, in German (the longest words), with an ordinary, a full and a long-named vector.
 */
for (const design of DESIGNS) {
  test(`${design}: with no hour, in German, no text is cut and no hour is printed`, async ({
    app,
    surfaces,
  }) => {
    test.setTimeout(180_000)
    const { host: page } = surfaces
    const event = await app.seedEvent({ slug: `no-hour-${design}`, name: 'Léa fête ses 40 ans' })
    const headers = await csrfHeaders(page.request, app)
    const url = app.url(`/admin/events/${event.slug}/invitations?panel=partage`)
    const failures: string[] = []
    for (const surface of SURFACES) {
      for (const vector of [VECTORS[0], VECTORS[1], VECTORS[3]] as Vector[]) {
        const saved = await saveInvitation(page.request, app, event.slug, {
          title: vector.title,
          startsAt: '2032-12-11T18:00:00Z',
          startTimeKnown: false,
          venueName: vector.venueName,
          address: vector.address,
          message: vector.message,
          language: 'de',
        })
        expect(saved.status()).toBe(200)
        await page.request.post(app.url(`/api/events/${event.slug}/guest-invite/enable`), {
          headers,
          data: {},
        })
        await page.goto(url)
        await page.evaluate(
          ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
          [
            event.slug,
            JSON.stringify({
              design,
              showAddress: true,
              shot: surface === 'story' ? 'story' : 'square',
              ...(surface === 'paper-a5' ? { format: 'a5' } : {}),
            }),
          ] as const,
        )
        await page.goto(url)
        if (surface === 'square' || surface === 'story') {
          await page.getByRole('tab', { name: host.tabImage }).click()
        }
        const card = page.locator(`[data-print-card="${design}"]`).first()
        await expect(card).toContainText('11')
        // In German, neither the hour of the instant sent nor the noon the server stores for a day
        // alone; the host’s own word names hours of its own, never these.
        await expect(card).not.toContainText(/19 Uhr|19:00|12 Uhr|12:00/)
        await page.evaluate(() => document.fonts.ready)
        await page.evaluate(
          () =>
            new Promise((done) =>
              setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 300),
            ),
        )
        const violations = await fitViolations(page)
        if (violations.length === 0) continue
        if (vector.noRoom === true && (await toldNoRoom(page))) continue
        for (const violation of violations) {
          failures.push(
            `${surface} "${vector.title.slice(0, 20)}": ${violation.rule} — ${violation.text} — ${violation.detail}`,
          )
        }
      }
    }
    expect(failures).toEqual([])
  })
}

for (const design of ['seyes', 'roneo', 'carnet', 'bocal', 'cuvee'] as const) {
  test(`${design}: a household’s name goes on its card after « Pour : », hyphenated or not, and is not cut`, async ({
    app,
    surfaces,
  }) => {
    const { host: page } = surfaces
    const { event } = await invitedHost(page, app, `${design}-foyers`)
    const headers = await csrfHeaders(page.request, app)
    if (withMoments(design)) {
      const form = await page.request.put(app.url(`/api/events/${event.slug}/rsvp-form`), {
        headers,
        data: { enabled: true, form: { moments: MOMENT_SETS[0]?.moments, diet: false } },
      })
      expect(form.status()).toBe(200)
    }
    const names = ['Famille Okafor-Lefèvre', 'Les Durand', 'Jean-Michel Saint-Aubin']
    for (const name of names) {
      const created = await page.request.post(app.url(`/api/events/${event.slug}/households`), {
        headers,
        data: { name, places: 2 },
      })
      expect(created.status()).toBe(201)
    }
    await page.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
    await page.evaluate(
      ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
      [
        event.slug,
        JSON.stringify({
          design,
          showAddress: true,
          ...(design === 'bocal' || design === 'cuvee' ? { programme: true } : {}),
        }),
      ] as const,
    )
    await page.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
    await page.getByLabel(host.printPerHousehold).check()
    const sheet = page.locator('[data-household-sheet]').first()
    await expect(sheet).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    )
    const lines = (await sheet.locator('[data-household-name]').allTextContents()).map((line) =>
      line.replaceAll('\u00a0', ' '),
    )
    expect(lines).toHaveLength(names.length)
    for (const name of names) expect(lines).toContain(`Pour : ${name}`)
    expect(await fitViolations(page)).toEqual([])
  })
}

// Most printers cannot print within 3 to 4 mm of the trim: nothing of a Ronéo sheet comes closer than 3 mm.
for (const design of ['roneo', 'carnet', 'bocal', 'cuvee'] as const)
  for (const withPhoto of [false, true]) {
    for (const format of ['card', 'a5'] as const) {
      test(`${design}: on paper (${format}${withPhoto ? ', with a photo' : ''}) no text or ornament is within 3 mm of the trim`, async ({
        app,
        surfaces,
      }) => {
        const { host: page } = surfaces
        const { event } = await invitedHost(page, app, `${design}-marge-${format}-${withPhoto}`)
        await page.goto(app.url(`/admin/events/${event.slug}/invitations`))
        await page.evaluate(
          ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
          [
            event.slug,
            JSON.stringify({
              design,
              showAddress: true,
              ...(format === 'a5' ? { format: 'a5' } : {}),
            }),
          ] as const,
        )
        await page.goto(app.url(`/admin/events/${event.slug}/invitations`))
        if (withPhoto) {
          await page.getByTestId('print-photo-input').setInputFiles({
            name: 'photo.jpg',
            mimeType: 'image/jpeg',
            buffer: await orangePhoto(),
          })
        }
        const card = page.locator(`[data-print-card="${design}"]`).first()
        await expect(card).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await page.evaluate(
          () => new Promise((done) => setTimeout(() => requestAnimationFrame(done), 400)),
        )
        // Bocal's lid and Cuvée's panels are full-bleed grounds, as the cards of spec 28 are: only their texts keep the margin.
        const bleed = design === 'bocal' || design === 'cuvee'
        const tight = await card.evaluate((article, bleed) => {
          const frame = article.getBoundingClientRect()
          const mm = frame.width / 105
          const found: string[] = []
          for (const element of article.querySelectorAll<HTMLElement | SVGElement>(
            bleed
              ? '[data-text]'
              : '[data-text], [data-ornament], svg, [class*="cord"] path, [class*="cord"] circle',
          )) {
            // The cord's svg spans the card: its strokes are what is measured, not its box.
            if (
              element.tagName.toLowerCase() === 'svg' &&
              String(element.getAttribute('class')).includes('cord')
            )
              continue
            if (element.closest('[data-text]') !== element && element.hasAttribute('data-text'))
              continue
            const box = element.getBoundingClientRect()
            if (box.width === 0 || box.height === 0) continue
            // The stamp's double frame has an outline 0.75 mm outside its box.
            const named = String(element.getAttribute('class'))
            const grow = named.includes('stamp')
              ? 0.75 * mm
              : element.closest('[class*="cord"]')
                ? 0.4 * mm
                : 0
            const gaps = {
              top: box.top - grow - frame.top,
              left: box.left - grow - frame.left,
              bottom: frame.bottom - (box.bottom + grow),
              right: frame.right - (box.right + grow),
            }
            for (const [side, gap] of Object.entries(gaps)) {
              if (gap < 3 * mm)
                found.push(
                  `${element.tagName} ${String(element.getAttribute('class'))} ${side} ${(gap / mm).toFixed(1)} mm`,
                )
            }
          }
          return found
        }, bleed)
        expect(tight).toEqual([])
      })
    }
  }

// The preview of the share panel shows a whole sheet much smaller than paper. It is laid out at the size
// of the paper and shrunk whole, so that its texts are fitted as those of the copy the paper takes.
test('the paper copy of the invitations is measured at the size of the paper, in both formats', async ({
  app,
  surfaces,
}) => {
  const { host: page } = surfaces
  const { event } = await invitedHost(page, app, 'fit-invite-true-size')
  // Through the panel's own door: the card alone is on the page first, then the sheet takes its place.
  await page.goto(app.url(`/admin/events/${event.slug}/invitations`))
  await page.getByRole('button', { name: host.sharePanelTitle }).click()
  for (const format of [host.printFormatCard, host.printFormatA5]) {
    await page.getByRole('radio', { name: format }).check()
    const preview = await fittedCopy(page, 'preview')
    const onScreen = await fittedCopy(page, 'paper')
    await page.emulateMedia({ media: 'print' })
    const printed = await fittedCopy(page, 'paper')
    await page.emulateMedia({ media: 'screen' })

    expect(printed.sizes.length, format).toBeGreaterThan(0)
    expect(onScreen.card, format).toBe(printed.card)
    expect(onScreen.sizes, format).toEqual(printed.sizes)
    expect(preview.card, format).toBe(printed.card)
    expect(preview.sizes, format).toEqual(printed.sizes)

    // What the host sees of it stays in the room of the preview.
    const room = page.getByRole('region', { name: host.previewLabel })
    const shown = await room.locator('[data-format]').first().boundingBox()
    const around = await room.boundingBox()
    const box = await room.locator(':scope > div').boundingBox()
    expect(shown?.width, format).toBeCloseTo(box?.width ?? 0, 0)
    expect(shown?.width, format).toBeLessThanOrEqual((around?.width ?? 0) + 1)
    expect(shown?.height, format).toBeLessThanOrEqual((around?.height ?? 0) + 1)
  }
})

// The ink of the hour and of the plane beside it is taller than their line: read as a text that overflows, it
// shrank the hour to 0.7 % of the card's width, one millimetre on an A5.
test('the start hour of a boarding pass keeps its size on paper, in both formats', async ({
  app,
  surfaces,
}) => {
  const { host: page } = surfaces
  const { event } = await invitedHost(page, app, 'fit-invite-hour')
  await page.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
  for (const format of ['card', 'a5'] as const) {
    await page.evaluate(
      ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
      [event.slug, JSON.stringify({ design: 'embarquement', format })] as const,
    )
    await page.reload()
    await expect(page.locator('[data-print-card="embarquement"]').first()).toBeVisible()
    await page.emulateMedia({ media: 'print' })
    await fittedCopy(page, 'paper')
    const share = await page
      .locator('[data-print-card="embarquement"]:visible')
      .first()
      .getByText('19 h', { exact: true })
      .evaluate((element) => {
        const card = element.closest<HTMLElement>('[data-print-card]')
        return parseFloat(getComputedStyle(element).fontSize) / (card?.offsetWidth ?? Infinity)
      })
    await page.emulateMedia({ media: 'screen' })
    // Drawn at 8.4 % of the card's width; a long hour may take less, « 19 h » has all its room.
    expect(share, format).toBeGreaterThan(0.08)
  }
})

/**
 * A short text is not shrunk to the fit floor (spec 46 P10 review). The strict-fit audit passes a line
 * that is shrunk and whole, so a title box too small for « chez Inès et Malo » went unseen: on the
 * square and the story the host's names were the smallest text of the card. The title keeps at least
 * 4 cqw (the floor is 2.35), with or without a photo medallion, and so does a long hyphenated place.
 */
for (const design of ['bocal', 'cuvee'] as const)
  for (const withPhoto of [false, true]) {
    test(`${design}: a short title and a long hyphenated place stay well above the fit floor (${withPhoto ? 'photo' : 'no photo'})`, async ({
      app,
      surfaces,
    }) => {
      test.setTimeout(120_000)
      const { host: page } = surfaces
      const event = await app.seedEvent({ slug: `floor-${design}-${withPhoto}`, name: 'Chez Inès' })
      const headers = await csrfHeaders(page.request, app)
      const saved = await saveInvitation(page.request, app, event.slug, {
        title: design === 'bocal' ? 'Crémaillère chez Inès et Malo' : 'Cuvée des 40 ans de Léa',
        startsAt: '2032-04-17T17:00:00Z',
        endsAt: null,
        timeZone: 'Europe/Paris',
        venueName: 'Maison de Saint-Jean-de-Luz',
        address: '8 impasse des Tilleuls, Saint-Germain-en-Laye',
        message: 'Venez avec un sourire.',
        language: 'fr',
      })
      // A refused body would leave a card with nothing on it, which fits whatever the design does.
      expect(saved.status()).toBe(200)
      await page.request.post(app.url(`/api/events/${event.slug}/guest-invite/enable`), {
        headers,
        data: {},
      })
      for (const surface of ['paper', 'square', 'story'] as const) {
        await page.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
        await page.evaluate(
          ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
          [
            event.slug,
            JSON.stringify({
              design,
              colour: '#c9323a',
              showAddress: true,
              shot: surface === 'story' ? 'story' : 'square',
            }),
          ] as const,
        )
        await page.goto(app.url(`/admin/events/${event.slug}/invitations`))
        if (withPhoto) {
          await page.getByTestId('print-photo-input').setInputFiles({
            name: 'photo.jpg',
            mimeType: 'image/jpeg',
            buffer: await orangePhoto(),
          })
        }
        await page.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
        await expect(page.getByRole('region', { name: host.sharePanelTitle })).toBeVisible()
        if (surface !== 'paper') await page.getByRole('tab', { name: host.tabImage }).click()
        await expect(page.locator(`[data-print-card="${design}"]`).first()).toBeVisible()
        await page.evaluate(() => document.fonts.ready)
        await page.evaluate(
          () =>
            new Promise((done) =>
              setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 400),
            ),
        )
        const sizes = await page.evaluate(() => {
          const card = document.querySelector<HTMLElement>('[data-print-card]')
          if (card === null) return null
          const probe = document.createElement('div')
          probe.style.cssText = 'position:absolute;visibility:hidden;inline-size:100cqw'
          card.firstElementChild?.appendChild(probe)
          const cqw = probe.getBoundingClientRect().width / 100
          probe.remove()
          const size = (selector: string): number | null => {
            const element = card.querySelector<HTMLElement>(selector)
            return element === null ? null : parseFloat(getComputedStyle(element).fontSize) / cqw
          }
          return {
            title: size('[data-text][class*="title"]'),
            items: size('[data-text][class*="items"]'),
          }
        })
        expect(sizes?.title, `${surface} title`).toBeGreaterThan(4)
        if (design === 'bocal' && surface !== 'paper')
          expect(sizes?.items, `${surface} places`).toBeGreaterThan(2.9)
        expect(await fitViolations(page), surface).toEqual([])
      }
    })
  }

// Cahier Seyès gives a venue at its 80 characters a second ruled line, taken from the date's: nothing
// is cut, and the host's word stays above the code.
test('seyes: a long venue is whole, and the word stays clear of the code', async ({
  app,
  surfaces,
}) => {
  const { host: page } = surfaces
  const event = await app.seedEvent({ slug: 'fit-long-venue', name: 'Camille & Sacha' })
  const headers = await csrfHeaders(page.request, app)
  const url = app.url(`/admin/events/${event.slug}/invitations?panel=partage`)
  const message = 'Venez avec un sourire.'
  const saved = await saveInvitation(page.request, app, event.slug, {
    title: 'Mariage de Camille & Sacha',
    startsAt: '2032-04-17T17:00:00Z',
    timeZone: 'Europe/Paris',
    venueName: 'Domaine de la Grande Chartreuse Saint-Hugues, salle des Orangers, Vaulx-en-Velin',
    address: '8 impasse des Tilleuls, Saint-Germain-en-Laye',
    message,
    language: 'fr',
  })
  expect(saved.status()).toBe(200)
  await page.request.post(app.url(`/api/events/${event.slug}/guest-invite/enable`), {
    headers,
    data: {},
  })
  await page.goto(url)
  await page.evaluate(
    (slug) =>
      window.localStorage.setItem(
        `eventslide.invite.${slug}`,
        JSON.stringify({ design: 'seyes', showAddress: true }),
      ),
    event.slug,
  )
  await page.goto(url)
  const card = page.locator('[data-print-card="seyes"]').first()
  await expect(card).toContainText('Vaulx-en-Velin')
  await fittedCopy(page, 'preview')

  expect(await fitViolations(page)).toEqual([])
  const overlap = await card.evaluate((face) => {
    const word = [...face.querySelectorAll('[data-text]')].find((each) =>
      (each.textContent ?? '').includes('Venez'),
    )
    const code = face.querySelector('svg[role="img"]')
    if (!word || !code) return 'not drawn'
    const under = word.getBoundingClientRect()
    const qr = code.getBoundingClientRect()
    return under.bottom > qr.top && under.right > qr.left ? under.bottom - qr.top : ''
  })
  expect(overlap).toBe('')
})
