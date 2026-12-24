import type { Page } from '@playwright/test'
import { expect, signInAsHost, test } from '../fixtures/app'
import { bytesOfFile, uploadPhoto } from '../fixtures/clients'
import { aPhoto } from '../fixtures/media'
import { sessionOn, succeeded } from '../fixtures/session'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'
import { fr } from '../../../web/src/lib/i18n/fr'
import { BOOK_STYLES } from '../../../web/src/lib/bookStyle'

/**
 * The preview of the photo book never cuts a text, nor prints one over another (spec 53, P3): in the eight styles, with
 * long captions, a long first name and a mission's prompt, every line of every spread is inside its box, its page and its
 * Polaroid's frame, and clear of the other lines. Only a real layout measures text, so this is a journey.
 */

const NAME = 'Maximiliane-Charlotte de Hohenzollern-Si'
const LONG = 'Toute la famille réunie sur la piste, et personne ne voulait s’arrêter de danser !'
const PROMPT = 'Le selfie le plus improbable avec quelqu’un de votre table'

/** The texts of the open pages that are cut, run off their page or their frame, or lie over another text. */
const badTexts = (page: Page): Promise<string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-spread] [data-book-page]')].flatMap(
      (face) => {
        const sheet = face.getBoundingClientRect()
        const report = (el: Element) =>
          `${face.dataset['kind']}: ${el.textContent!.trim().slice(0, 40)}`
        // Past its Polaroid: measured in the frame's own, unrotated, coordinates.
        const outOfFrame = [
          ...face.querySelectorAll<HTMLElement>(
            '[class*="polaroidCaption"], [class*="polaroidMission"]',
          ),
        ]
          .filter(
            (el) =>
              el.offsetTop + el.scrollHeight > (el.offsetParent as HTMLElement).clientHeight + 2,
          )
          .map((el) => `out of its frame, ${report(el)}`)
        // The ink of each line, a fifth of its box shaved off top and bottom: line boxes may touch, letters may not.
        // Riso prints its large outline numbers and its second ink over the words on purpose.
        // A Polaroid is tilted: the upright boxes of two of its lines meet although the lines do not, so two lines of
        // one card are compared with the card set straight.
        const cards = [...face.querySelectorAll<HTMLElement>('[style*="--rot"]')]
        const inkOf = (node: Node) => {
          const range = document.createRange()
          range.selectNodeContents(node)
          return [...range.getClientRects()]
            .filter((r) => r.width >= 1)
            .map((r) => new DOMRect(r.x, r.y + r.height * 0.2, r.width, r.height * 0.6))
        }
        const lines: { el: Element; card: Element | undefined; rect: DOMRect; flat: DOMRect }[] = []
        const walker = document.createTreeWalker(face, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
          const el = node.parentElement!
          if (node.textContent!.trim() === '' || el.closest('[class*="rsOutline"]') !== null)
            continue
          const card = cards.find((c) => c.contains(el))
          const tilted = inkOf(node)
          if (card !== undefined) card.style.rotate = 'none'
          const straight = inkOf(node)
          card?.style.removeProperty('rotate')
          tilted.forEach((rect, i) => lines.push({ el, card, rect, flat: straight[i] ?? rect }))
        }
        const overlaps: string[] = []
        lines.forEach((a, i) => {
          for (const b of lines.slice(i + 1)) {
            if (a.el === b.el || a.el.textContent === b.el.textContent) continue
            const sameCard = a.card !== undefined && a.card === b.card
            const [p, q] = sameCard ? [a.flat, b.flat] : [a.rect, b.rect]
            const w = Math.min(p.right, q.right) - Math.max(p.left, q.left)
            const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)
            if (w > 1 && h > 1) overlaps.push(`${report(a.el)} OVER ${report(b.el)}`)
          }
        })
        const cut = [...face.querySelectorAll<HTMLElement>('p, span, li')]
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
              // A line past its floor wraps below its box, as in the PDF: what it must not do is reach another text.
              (boxed &&
                el.dataset['fitWrapped'] === undefined &&
                el.scrollHeight > el.clientHeight + slack) ||
              ink.left < sheet.left - 1 ||
              ink.right > sheet.right + 1 ||
              ink.bottom > sheet.bottom + 1
            )
          })
          .map(report)
        return [...cut, ...outOfFrame, ...overlaps]
      },
    ),
  )

test('the book preview cuts and overprints no text in any of its styles', async ({
  app,
  surfaces,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'a measure of layout, run once')
  test.setTimeout(300_000)
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'livre-textes', name: 'Camille & Sacha' })
  const owner = await sessionOn(app.baseUrl)
  await owner.post('/api/auth/login', { email: app.owner.email, password: OWNER_SETTLED_PASSWORD })
  const auto = await owner.patch(`/api/events/${event.slug}/settings`, { moderation: 'auto' })
  expect(succeeded(auto)).toBe(true)
  await app.createMission(event.slug, { prompt: PROMPT, scope: 'guest' })
  const missions = await owner.get(`/api/events/${event.slug}/missions`)
  const missionId = (missions.body['items'] as { id: string }[])[0]!.id
  const guest = await sessionOn(app.baseUrl)
  const joined = await guest.post('/api/join', { joinCode: event.joinCode, displayName: NAME })
  expect(succeeded(joined)).toBe(true)
  // Enough for a mission sheet and for pages of small prints, where the lines are narrowest.
  for (let i = 0; i < 24; i += 1) {
    const bytes = await bytesOfFile(await aPhoto(`textes-${i}`, i % 3 === 0 ? 900 : 1200, 900))
    const sent = await uploadPhoto(guest, event.slug, bytes, `p${i}.jpg`, {
      caption: LONG,
      ...(i % 3 !== 2 ? { missionId } : {}),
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
      await expect.poll(() => badTexts(host), { message: `${style}, spread ${i}` }).toEqual([])
      await host.keyboard.press('ArrowRight')
    }
  }
})
