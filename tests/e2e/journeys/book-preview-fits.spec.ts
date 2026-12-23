import type { Page } from '@playwright/test'
import { expect, signInAsHost, test } from '../fixtures/app'
import { aGuestOf, bytesOfFile, uploadPhoto } from '../fixtures/clients'
import { aPhoto } from '../fixtures/media'
import { sessionOn, succeeded } from '../fixtures/session'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'
import { fr } from '../../../web/src/lib/i18n/fr'
import { BOOK_STYLES } from '../../../web/src/lib/bookStyle'

/**
 * The preview of the photo book never cuts a text (spec 53, P3): in the eight styles, with the longest captions and a
 * mission's prompt, every line of every spread is inside its box and inside its page. Only a real layout measures text,
 * so this is a journey.
 */

const LONG = 'Toute la famille réunie sur la piste, et personne ne voulait s’arrêter de danser !'
const PROMPT = 'Le selfie le plus improbable avec quelqu’un de votre table'

/** The texts of the open pages that are cut, or run off their page. */
const cutTexts = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-spread] [data-book-page]')].flatMap(
      (face) => {
        const sheet = face.getBoundingClientRect()
        return [...face.querySelectorAll<HTMLElement>('p, span, li')]
          .filter((el) => el.childElementCount === 0 && el.textContent!.trim() !== '')
          .filter((el) => {
            const style = getComputedStyle(el)
            const slack = Math.max(1, parseFloat(style.fontSize) * 0.15)
            const boxed = style.display !== 'inline'
            const range = document.createRange()
            range.selectNodeContents(el)
            const ink = range.getBoundingClientRect()
            return (
              (boxed && el.scrollWidth > el.clientWidth + 1) ||
              (boxed && el.scrollHeight > el.clientHeight + slack) ||
              ink.left < sheet.left - 1 ||
              ink.right > sheet.right + 1 ||
              ink.bottom > sheet.bottom + 1
            )
          })
          .map((el) => `${face.dataset['kind']}: ${el.textContent!.trim().slice(0, 40)}`)
      },
    ),
  )

test('the book preview cuts no text in any of its styles', async ({ app, surfaces }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'a measure of layout, run once')
  test.setTimeout(180_000)
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'livre-textes', name: 'Camille & Sacha' })
  const owner = await sessionOn(app.baseUrl)
  await owner.post('/api/auth/login', { email: app.owner.email, password: OWNER_SETTLED_PASSWORD })
  const auto = await owner.patch(`/api/events/${event.slug}/settings`, { moderation: 'auto' })
  expect(succeeded(auto)).toBe(true)
  await app.createMission(event.slug, { prompt: PROMPT, scope: 'guest' })
  const missions = await owner.get(`/api/events/${event.slug}/missions`)
  const missionId = (missions.body['items'] as { id: string }[])[0]!.id
  const guest = await aGuestOf(app, event.joinCode)
  for (let i = 0; i < 8; i += 1) {
    const bytes = await bytesOfFile(await aPhoto(`textes-${i}`, i % 3 === 0 ? 900 : 1200, 900))
    const sent = await uploadPhoto(guest, event.slug, bytes, `p${i}.jpg`, {
      caption: LONG,
      ...(i % 2 === 0 ? { missionId } : {}),
    })
    expect(sent.status).toBe(201)
  }

  await signInAsHost(host, app)
  await host.setViewportSize({ width: 1440, height: 900 })
  await host.goto(app.url(`/admin/events/${event.slug}/book`))
  const stage = host.getByRole('group', { name: fr.bookPage.previewLabel }).first()
  await expect(stage.locator('[data-book-page]').first()).toBeVisible()

  for (const style of BOOK_STYLES) {
    await host.getByRole('radio', { name: new RegExp(fr.admin.bookStyleNames[style]) }).check()
    await expect(stage.locator(`[data-book-page][class*="${style}"]`).first()).toBeVisible()
    await host.evaluate(() => document.fonts.ready)
    await stage.focus()
    await host.keyboard.press('Home')
    const spreads = await host.locator('[data-part=strip] button').count()
    for (let i = 0; i < spreads; i += 1) {
      await expect(host.locator('[data-spread]')).toHaveAttribute('data-spread', String(i))
      // The fit runs after the render and again when a face arrives: ask until it has settled.
      await expect.poll(() => cutTexts(host), { message: `${style}, spread ${i}` }).toEqual([])
      await host.keyboard.press('ArrowRight')
    }
  }
})
