import { expect, signInAsHost, test } from '../fixtures/app'
import { BOOK_STYLES } from '../../../web/src/lib/bookStyle'
import { SUPPORTED_LOCALES } from '../../../web/src/lib/i18n/locale'
import { TRANSLATIONS } from '../../../web/src/lib/i18n/testing/allTables'

/**
 * The photo book's style cards keep their words inside them, in every language, on a phone and
 * on a laptop.
 *
 * The cards fill the settings column as an auto-fit grid (since spec 46), and German writes a style's
 * hint in one long word ("elfenbeinfarbenes", "handgeschriebene") that ran past the card's border.
 * Only a real layout measures text, so this is a journey: the host's book page, in each language,
 * at both widths.
 */

const WIDTHS = [
  { width: 360, height: 780 },
  { width: 1280, height: 800 },
] as const

for (const locale of SUPPORTED_LOCALES) {
  test(`every word of the book style cards stays inside its card in ${locale}`, async ({
    app,
    surfaces,
  }) => {
    const t = TRANSLATIONS[locale]
    const { host } = surfaces
    const event = await app.seedEvent({ slug: `livre-styles-${locale}`, name: 'Camille & Sacha' })
    await signInAsHost(host, app)
    // The reader's language, as the picker stores it: set on the app's origin, where the sign-in left the page.
    await host.evaluate((chosen) => localStorage.setItem('eventslide.locale', chosen), locale)
    for (const size of WIDTHS) {
      await host.setViewportSize(size)
      await host.goto(app.url(`/admin/events/${event.slug}/book`))
      const cards = host.locator('label:has(input[type=radio][name$="-style"])')
      await expect(cards).toHaveCount(BOOK_STYLES.length)
      // As many cards to a row as the column holds, none narrower than 7 rem (112 px): a viewport rule gave 70 px cards.
      const widths = await cards.evaluateAll((all) =>
        all.map((card) => card.getBoundingClientRect().width),
      )
      expect
        .soft(Math.min(...widths), `${locale} at ${size.width} px: card width`)
        .toBeGreaterThanOrEqual(110)
      for (const style of BOOK_STYLES) {
        const radio = host.getByRole('radio', { name: new RegExp(t.admin.bookStyleNames[style]) })
        const card = host.locator('label', { has: radio })
        for (const words of [t.admin.bookStyleNames[style], t.admin.bookStyleHints[style]]) {
          const line = card.getByText(words, { exact: true })
          await expect(line).toBeVisible()
          const fit = await line.evaluate((span) => {
            // Where the words are drawn, against the card's border: not the span's own box,
            // which the card holds to its width while the word runs on past it.
            const range = document.createRange()
            range.selectNodeContents(span)
            const ink = range.getBoundingClientRect()
            const box = (span.closest('label') as HTMLElement).getBoundingClientRect()
            return {
              overflow: span.scrollWidth - span.clientWidth,
              tall: span.scrollHeight - span.clientHeight,
              inside: ink.left >= box.left && ink.right <= box.right,
            }
          })
          const where = `${locale} at ${size.width} px: « ${words} »`
          expect.soft(fit.overflow, where).toBeLessThanOrEqual(0)
          expect.soft(fit.tall, where).toBeLessThanOrEqual(0)
          expect.soft(fit.inside, where).toBe(true)
          if (words === t.admin.bookStyleNames[style]) {
            // A name is never broken in the middle of a word: it stays on as many lines as it has words.
            const lines = await line.evaluate((span) => {
              const range = document.createRange()
              range.selectNodeContents(span)
              return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size
            })
            expect.soft(lines, where + ' lines').toBeLessThanOrEqual(words.split(/\s+/).length)
          }
        }
      }
    }
  })
}
