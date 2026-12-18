import { csrfHeaders, expect, test } from '../fixtures/app'
import { fitViolations } from '../fixtures/textFit'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * No text of an invitation-only design is ever cut (spec 46 §4.2, §12), measured in a real browser
 * on the host's real invitations page: Cahier Seyès on paper (A6 and A5), as a square and as a
 * story, in three colours and in French, German and English, over a loop of text vectors (the
 * limits, a title of one long word, hyphenated names, a household with and without a hyphen).
 *
 * A vector is either read without a single violation, or the card says it gave up something
 * (`role="status"`: the « tenue » line, the programme, the word) or that it has no room at all;
 * a text silently cut is the failure. Chromium desktop only (the font metrics are the browser's).
 */

// Playwright insists on a destructured first argument.
// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'text metrics are a Chromium behaviour')
})

interface Vector {
  readonly title: string
  readonly venueName: string
  readonly address: string
  readonly message: string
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
  },
  {
    title: 'T'.repeat(40),
    venueName: 'V'.repeat(30),
    address: 'A'.repeat(40),
    message: 'M'.repeat(60),
  },
  {
    title: 'Famille Okafor-Lefèvre et Jean-Michel Dupuis',
    venueName: 'Chez Marie-Claire',
    address: 'Saint-Aubin-sur-Mer',
    message: 'Les Jean-Michel et Marie-Claire vous attendent.',
  },
  { title: 'Camille & Sacha', venueName: '', address: '', message: '' },
]

const COLOURS = ['#fff3a0', '#e8c200', '#14213d'] as const
const LANGUAGES = ['fr', 'de', 'en'] as const
const SURFACES = ['paper-card', 'paper-a5', 'square', 'story'] as const

const host = fr.guestInvite.host

test('Cahier Seyès: no text is cut, whatever the colour, the language, the words and the surface', async ({
  app,
  surfaces,
}) => {
  test.setTimeout(300_000)
  const { host: page } = surfaces
  const event = await app.seedEvent({ slug: 'fit-seyes', name: 'Léa fête ses 40 ans' })
  const headers = await csrfHeaders(page.request, app)
  const failures: string[] = []

  for (const language of LANGUAGES) {
    for (const vector of VECTORS) {
      const saved = await page.request.put(app.url(`/api/events/${event.slug}/guest-invite`), {
        headers,
        data: {
          title: vector.title,
          startsAt: '2027-12-11T18:00:00Z',
          endsAt: '2027-12-12T01:00:00Z',
          timeZone: 'Europe/Paris',
          venueName: vector.venueName === '' ? null : vector.venueName,
          address: vector.address === '' ? null : vector.address,
          message: vector.message === '' ? null : vector.message,
          language,
        },
      })
      expect(saved.status()).toBe(200)
      await page.request.post(app.url(`/api/events/${event.slug}/guest-invite/enable`), {
        headers,
        data: {},
      })

      for (const colour of COLOURS) {
        for (const surface of SURFACES) {
          await page.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
          await page.evaluate(
            ([slug, prefs]) => window.localStorage.setItem(`eventslide.invite.${slug}`, prefs),
            [
              event.slug,
              JSON.stringify({
                design: 'seyes',
                colour,
                showAddress: true,
                shot: surface === 'story' ? 'story' : 'square',
                ...(surface === 'paper-a5' ? { format: 'a5' } : {}),
              }),
            ] as const,
          )
          await page.goto(app.url(`/admin/events/${event.slug}/invitations?panel=partage`))
          await expect(page.getByRole('region', { name: host.sharePanelTitle })).toBeVisible()
          if (surface === 'square' || surface === 'story') {
            await page.getByRole('tab', { name: host.tabImage }).click()
          }
          await expect(page.locator('[data-print-card="seyes"]').first()).toBeVisible()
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
          // A card that has no room says so, to the host: that is the one allowed outcome.
          const said = await page.getByText(host.degradedTooLong).count()
          if (said > 0) continue
          for (const violation of violations) {
            failures.push(
              `${language} ${colour} ${surface} "${vector.title.slice(0, 20)}": ${violation.rule} — ${violation.text} — ${violation.detail}`,
            )
          }
        }
      }
    }
  }
  expect(failures).toEqual([])
})
