import { aGuestOf, bytesOfFile, uploadPhoto } from '../fixtures/clients'
import { expect, signInAsHost, test, wallUrl } from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'
import { aPhoto } from '../fixtures/media'
import { sessionOn, succeeded, type Session } from '../fixtures/session'
import type { TestApp } from '../fixtures/startTestApp'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'
import { de } from '../../../web/src/lib/i18n/de'
import { fr } from '../../../web/src/lib/i18n/fr'
import { nl } from '../../../web/src/lib/i18n/nl'

/**
 * The host is not at the laptop.
 *
 * They are at a table, standing, holding a phone, and the photo they are about to judge
 * goes on a wall in front of two hundred people. This journey is the one thing no
 * cheaper ring can answer about that: whether a real thumb travelling across a real
 * phone viewport reaches a decision that a real server records and a second screen then
 * shows.
 *
 * The gesture arithmetic is unit-tested (`web/src/features/moderation/swipe/`), and the
 * view is component-tested against a fake transport. What is left here is the part that
 * only exists in a browser: pointer events from real input, a layout with real
 * dimensions — so touch targets can actually be measured — and SSE crossing two
 * contexts.
 */

/**
 * Run on every phone project, and only on those.
 *
 * `isMobile` rather than a list of project names, for two reasons. It is true for both
 * `chromium-mobile` (Pixel 7) and `webkit-mobile` (iPhone 14) — and `playwright.config.ts`
 * calls WebKit "the browser the largest share of guests actually use", which is also
 * where `touch-action`, pointer events and `pointercancel` diverge most, so it is the
 * last project this screen should be missing from. And a phone project added later
 * inherits the coverage instead of waiting for somebody to remember a list.
 *
 * At file scope, and taking nothing but that one option, so a skipped run costs a
 * modifier call. The same check inside a test body still builds the real server, its
 * SQLite file and three browser contexts before deciding not to use them.
 */
test.skip(({ isMobile }) => !isMobile, 'the phone console is asserted on the phone projects')

/**
 * The queue's one address: on a phone project it opens the phone's screen by itself, so this
 * journey also holds the detection (`web/src/lib/moderationView.ts`).
 */
const phoneConsole = (slug: string) => `/admin/events/${slug}/moderation`

/** 44 px is the floor, not the aspiration — docs/DESIGN-SYSTEM.md section 8. */
const TOUCH_MIN = 44

const hostOf = async (app: TestApp): Promise<Session> => {
  const host = await sessionOn(app.baseUrl)
  const login = await host.post('/api/auth/login', {
    email: app.owner.email,
    password: OWNER_SETTLED_PASSWORD,
  })
  if (!succeeded(login)) throw new Error(`host login failed with ${login.status}`)
  return host
}

test('a photo swiped to the right on a phone reaches the wall', async ({ app, page, surfaces }) => {
  const { guest, projector } = surfaces
  const event = await app.seedEvent({ slug: 'buffet', name: 'Camille & Sacha' })

  await projector.goto(wallUrl(app, event.slug))
  await expect(projector.getByTestId('wall-empty')).toBeVisible()

  // The host's own phone: a separate context from the laptop the fixture signs in, and
  // the project's device, so the viewport and the touch input are the real ones.
  await signInAsHost(page, app)
  await page.goto(app.url(phoneConsole(event.slug)))

  // The photo arrives while the host is standing there, over the stream, with nothing
  // pressed and nothing reloaded.
  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa', caption: 'Les confettis' })
  const card = page.getByTestId('mobile-moderation-card')
  await expect(card).toBeVisible()
  await expect(card.getByText('Les confettis')).toBeVisible()

  await card.scrollIntoViewIfNeeded()
  const box = await card.boundingBox()
  expect(box).not.toBeNull()
  const y = box!.y + box!.height / 2
  const from = box!.x + box!.width / 2

  await page.mouse.move(from, y)
  await page.mouse.down()

  // Barely started, and the card already says which way it is going. This is the
  // assertion that makes the gesture safe: a host who is not told cannot take it back,
  // and the next two lines prove there is still something to take back.
  await page.mouse.move(from + 40, y, { steps: 5 })
  await expect(card).toHaveAttribute('data-intent', 'publish')
  await expect(card).toHaveAttribute('data-committed', 'false')

  await page.mouse.move(box!.x + box!.width - 4, y, { steps: 10 })
  await expect(card).toHaveAttribute('data-committed', 'true')

  // Nothing is decided until the thumb comes off: the projector is still empty here.
  await expect(projector.getByTestId('wall-empty')).toBeVisible()

  await page.mouse.up()

  await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
  await expect(projector.getByTestId('wall-empty')).toBeHidden()
})

test('a swipe dragged back before the thumb lifts decides nothing', async ({
  app,
  page,
  surfaces,
}) => {
  // The way out of a gesture started by mistake. Without it, a swipe is a control that
  // publishes on a misread — which is the reason a dense grid and a keyboard were the
  // safer choice in the first place, and the reason this surface needs the escape hatch
  // to actually work on a real touch stack rather than only in a unit test.
  const { guest, projector } = surfaces
  const event = await app.seedEvent({ slug: 'apero' })

  await projector.goto(wallUrl(app, event.slug))
  await signInAsHost(page, app)
  await page.goto(app.url(phoneConsole(event.slug)))
  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Tom' })

  const card = page.getByTestId('mobile-moderation-card')
  await expect(card).toBeVisible()
  await card.scrollIntoViewIfNeeded()
  const box = await card.boundingBox()
  expect(box).not.toBeNull()
  const y = box!.y + box!.height / 2
  const from = box!.x + box!.width / 2

  await page.mouse.move(from, y)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width - 4, y, { steps: 10 })
  await expect(card).toHaveAttribute('data-committed', 'true')

  // Back where it started, and the card says the decision is off.
  await page.mouse.move(from + 4, y, { steps: 10 })
  await expect(card).toHaveAttribute('data-committed', 'false')

  await page.mouse.up()

  // The photo is still the one in hand, and the wall never heard about any of it.
  await expect(card).toBeVisible()
  await expect(projector.getByTestId('wall-empty')).toBeVisible()
  await expect(projector.getByTestId('wall-slide')).toHaveCount(0)
})

test('reduced motion takes the travel away, not the decision', async ({ app, page, surfaces }) => {
  /**
   * `prefers-reduced-motion` is a health requirement, not a preference: a card easing
   * across a phone held at reading distance is the kind of motion that triggers
   * vestibular symptoms. What it must not take with it is the gesture — a card that
   * stopped following the thumb would be a screen a host cannot use at all, which is
   * how "respecting" the preference turns into excluding the people who set it.
   *
   * The collapsed duration below is `base.css` doing its job for every element, not
   * this card's own media query — so what this test protects is the outcome for the
   * card (no `!important` transition, no animation smuggled in on it) together with the
   * half that is genuinely local: the swipe still decides.
   */
  const { guest, projector } = surfaces
  const event = await app.seedEvent({ slug: 'sans-mouvement' })

  await projector.goto(wallUrl(app, event.slug))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await signInAsHost(page, app)
  await page.goto(app.url(phoneConsole(event.slug)))
  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa' })

  const card = page.getByTestId('mobile-moderation-card')
  await expect(card).toBeVisible()

  // Under no preference this is `--duration-base`, 240 ms.
  const milliseconds = await card.evaluate(
    (node) => Number.parseFloat(getComputedStyle(node).transitionDuration) * 1_000,
  )
  expect(milliseconds).toBeLessThan(1)

  await card.scrollIntoViewIfNeeded()
  const box = await card.boundingBox()
  expect(box).not.toBeNull()
  const y = box!.y + box!.height / 2

  await page.mouse.move(box!.x + box!.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(box!.x + box!.width - 4, y, { steps: 10 })
  await expect(card).toHaveAttribute('data-committed', 'true')
  await page.mouse.up()

  await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
})

test('every decision is reachable without a gesture', async ({ app, page, surfaces }) => {
  // A swipe-only console is unusable with a screen reader and unusable one-handed by
  // somebody with limited mobility. The buttons are not a fallback, they are the
  // accessible path — and whether a thumb can actually hit them is a question about a
  // real layout, which is what puts this assertion in this ring rather than in jsdom,
  // where every element measures zero.
  const { guest, projector } = surfaces
  const event = await app.seedEvent({ slug: 'kermesse-mobile' })

  await projector.goto(wallUrl(app, event.slug))
  await signInAsHost(page, app)
  await page.goto(app.url(phoneConsole(event.slug)))
  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa' })
  await expect(page.getByTestId('mobile-moderation-card')).toBeVisible()

  // Matched on the verb alone, by prefix: a decision button is named after the photo's
  // author, and this route does send one — `toModerationQueueItemDto` carries
  // `row.authorName`, and it is the *album* read at `moderationRoutes.ts:171` that
  // passes `authorName: null`, because it resolves no guest. Anchoring on the verb
  // keeps a test about touch targets from failing the day the fixture's guest is
  // renamed.
  const publish = page.getByRole('button', { name: /^Publier/ })
  const refuse = page.getByRole('button', { name: /^Refuser/ })

  for (const decision of [refuse, publish]) {
    await expect(decision).toBeVisible()
    const box = await decision.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.height).toBeGreaterThanOrEqual(TOUCH_MIN)
  }

  await refuse.click()

  // A refusal, taken with no gesture at all, and the wall stays exactly as it was.
  // The heading, not the text: the same sentence is also in the live region that tells
  // a host who is not looking at the phone that the queue has run out.
  await expect(page.getByRole('heading', { name: fr.moderation.empty })).toBeVisible()
  await expect(projector.getByTestId('wall-empty')).toBeVisible()
  await expect(projector.getByTestId('wall-slide')).toHaveCount(0)
})

test('a tall photo does not stretch the card past the phone holding it', async ({
  app,
  page,
  surfaces,
}) => {
  /**
   * The regression this exists for: the photo element carries `width` and `height`
   * attributes, which are presentational hints for the CSS `width` and `height`
   * properties. `inline-size: 100%` overrode the first; the second stayed at the
   * photo's own pixel height, which made `aspect-ratio` inert, because it applies only
   * when one axis is auto. The card then took the upload's height — a portrait phone
   * shot made it roughly twice the height of the phone's viewport, with the photo
   * letterboxed in the middle of an empty box, the caption and author below the fold,
   * and a host scrolling a screen designed for one thumb.
   *
   * Nothing cheaper could have caught it. jsdom applies no presentational hints and
   * lays out no CSS module — it reports `height: auto` and a zero-sized box, which is
   * the *fixed* answer, so a component test would have been green throughout. The
   * visual suite renders the wall, on the desktop project. The measurement has to
   * happen on a phone viewport in a real engine, which is this ring.
   */
  const { guest } = surfaces
  const event = await app.seedEvent({ slug: 'portrait' })

  await signInAsHost(page, app)
  await page.goto(app.url(phoneConsole(event.slug)))

  // Portrait, because a phone held upright is what a guest actually sends, and it is
  // the orientation that made the old bug worst.
  await joinAndUpload(guest, app, event.joinCode, {
    displayName: 'Léa',
    caption: 'Le discours',
    file: await aPhoto('portrait', 1200, 1600),
  })

  const card = page.getByTestId('mobile-moderation-card')
  await expect(card).toBeVisible()

  const viewport = page.viewportSize()
  expect(viewport).not.toBeNull()

  const cardBox = await card.boundingBox()
  expect(cardBox).not.toBeNull()
  expect(cardBox!.height).toBeLessThanOrEqual(viewport!.height)

  // The photo keeps the declared 4:3 box whatever the upload's own shape — letterboxed
  // inside it, never sized by it. This is the assertion that actually catches the
  // regression: the height bound above is loose enough to pass a card twice the size
  // it should be, while this one fails for a removed `block-size`, a removed ratio and
  // a changed ratio alike. Stated as an absolute tolerance rather than `toBeCloseTo`,
  // whose `numDigits` argument reads like a pixel count and is not one.
  const photo = card.locator('img')
  const photoBox = await photo.boundingBox()
  expect(photoBox).not.toBeNull()
  expect(Math.abs(photoBox!.height - (photoBox!.width * 3) / 4)).toBeLessThan(1)

  // And the two things a decision is taken on are on the screen, not under it —
  // whole, which is what `ratio: 1` asks and the default `ratio: 0` does not: one
  // visible pixel row of a caption is not a caption a host can read.
  await expect(card.getByText('Le discours')).toBeInViewport({ ratio: 1 })
  await expect(card.getByText(/Léa/)).toBeInViewport({ ratio: 1 })
})

test('the remote’s link is never drawn over the tabs on a small phone', async ({ app, page }) => {
  // Spec 55, 3.3: these three languages have one long word for it, wider than what the tabs leave.
  const event = await app.seedEvent({ slug: 'petit' })
  const host = await hostOf(app)
  const patched = await host.patch(`/api/events/${event.slug}/settings`, { allowGuestbook: true })
  expect(succeeded(patched)).toBe(true)
  // Both tabs carry their count, which is what leaves the link so little room.
  const guest = await aGuestOf(app, event.joinCode)
  const bytes = await bytesOfFile(await aPhoto('petit', 1200, 900))
  expect((await uploadPhoto(guest, event.slug, bytes)).status).toBe(201)
  const written = await guest.post(`/api/events/${event.slug}/guestbook`, { text: 'Bravo' })
  expect(succeeded(written)).toBe(true)
  await page.setViewportSize({ width: 360, height: 640 })
  await signInAsHost(page, app)

  for (const [locale, table] of Object.entries({ fr, de, nl })) {
    await page.evaluate((chosen) => localStorage.setItem('eventslide.locale', chosen), locale)
    await page.goto(app.url(phoneConsole(event.slug)))
    const link = page.getByRole('link', { name: table.wallRemote.title })
    await expect(link).toBeVisible()
    await expect(page.getByRole('tab', { name: /1/u })).toHaveCount(2)
    const meeting = await link.evaluate((element) => {
      // The words themselves: the box of a link can stop where its overflowing text does not.
      const words = document.createRange()
      words.selectNodeContents(element)
      const text = words.getBoundingClientRect()
      return [...document.querySelectorAll('[role="tab"]')].filter((tab) => {
        const box = tab.getBoundingClientRect()
        return (
          text.left < box.right &&
          text.right > box.left &&
          text.top < box.bottom &&
          text.bottom > box.top
        )
      }).length
    })
    expect(meeting, locale).toBe(0)
    // Nor pushed off the screen to make room: it is the line that wraps.
    // A phone widens its page to hold what sticks out, so the page's width is read too.
    const [right, wide] = await link.evaluate((element) => [
      element.getBoundingClientRect().right,
      Math.max(document.documentElement.scrollWidth, window.innerWidth),
    ])
    expect(right, locale).toBeLessThanOrEqual(360 - 8)
    expect(wide, locale).toBe(360)
  }
})
