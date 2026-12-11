import { aGuestOf, aName, bytesOfFile, uploadPhoto } from '../fixtures/clients'
import { expect, test, wallUrl } from '../fixtures/app'
import { aPhoto } from '../fixtures/media'
import { sessionOn, succeeded, type Session } from '../fixtures/session'
import type { TestApp } from '../fixtures/startTestApp'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'

/**
 * The festive wall: the midnight moment and the arrival burst of the four festive ambiances.
 *
 * Both are asserted through what the wall declares (`data-wall-moment`, `data-moment-step`,
 * `data-fx-bursts`), never through pixels: a particle's place is not a fact worth a baseline.
 * The moment is rehearsed with `?moment=essai`, the display address a host can try; the real
 * hour of it is the schedule's unit test, which can fix the instant.
 */

const MOMENT = '[data-wall-moment]'
const BURST = '[data-fx-layer="burst"]'

const hostOf = async (app: TestApp): Promise<Session> => {
  const host = await sessionOn(app.baseUrl)
  const login = await host.post('/api/auth/login', {
    email: app.owner.email,
    password: OWNER_SETTLED_PASSWORD,
  })
  if (!succeeded(login)) throw new Error(`host login failed with ${login.status}`)
  return host
}

/** An event in a festive ambiance, photographs published on arrival, with `count` photographs. */
const arrange = async (app: TestApp, ambiance: string, count: number) => {
  const slug = aName(ambiance).toLowerCase().replace(/\s+/g, '-')
  const event = await app.seedEvent({ slug, name: 'Camille & Sacha' })
  const host = await hostOf(app)
  const themed = await host.patch(`/api/events/${slug}/settings`, {
    moderation: 'auto',
    theme: { accentHue: 305, fonts: 'sans', frame: 'soft', ambiance },
  })
  expect(succeeded(themed), JSON.stringify(themed)).toBe(true)
  const guest = await aGuestOf(app, event.joinCode)
  const send = async (label: string): Promise<void> => {
    const sent = await uploadPhoto(
      guest,
      slug,
      await bytesOfFile(await aPhoto(`${label}-${slug}`, 1200, 900)),
    )
    expect(sent.status).toBe(201)
  }
  for (let index = 0; index < count; index += 1) await send(`fete-${index}`)
  return { slug, send }
}

test.describe('the festive wall', () => {
  test('a minuit wall rehearses the midnight moment: the countdown, then « Bonne année » and the new year', async ({
    app,
    surfaces,
  }, testInfo) => {
    // Thirty seconds of real time (the rehearsal has no speed-up): one project is enough, with room to spare.
    test.skip(testInfo.project.name !== 'chromium-desktop', 'a 30 s rehearsal, run once')
    test.setTimeout(120_000)
    const { slug } = await arrange(app, 'minuit', 2)
    const { projector } = surfaces

    await projector.goto(`${wallUrl(app, slug)}&moment=essai`)

    const moment = projector.locator(MOMENT)
    await expect(moment).toHaveAttribute('data-wall-moment', 'newYear', { timeout: 10_000 })
    await expect(moment).toHaveAttribute('data-moment-step', 'countdown')
    await expect(moment.locator('[data-moment-digit]')).toBeVisible()

    // Ten seconds of countdown, then the greeting, over the photographs that keep rotating.
    await expect(moment).toHaveAttribute('data-moment-step', 'greeting', { timeout: 25_000 })
    await expect(moment.locator('h2')).toHaveText('Bonne année')
    await expect(moment.locator('[data-moment-year]')).toHaveText(/^20\d\d$/)
    await expect(moment.getByRole('status')).toContainText('Minuit')

    // It leaves by itself, thirty seconds in all, and the wall is what it was.
    await expect(projector.locator(MOMENT)).toHaveCount(0, { timeout: 30_000 })
    await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
  })

  test('the same wall plays no moment without the rehearsal parameter, nor on an ambiance that has none', async ({
    app,
    surfaces,
  }) => {
    const plain = await arrange(app, 'minuit', 1)
    const { projector } = surfaces
    await projector.goto(wallUrl(app, plain.slug))
    await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
    await expect(projector.locator(MOMENT)).toHaveCount(0)

    const other = await arrange(app, 'champs', 1)
    await projector.goto(`${wallUrl(app, other.slug)}&moment=essai`)
    await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
    await expect(projector.locator(MOMENT)).toHaveCount(0)
  })

  test('a photograph reaching a minuit wall plays the arrival burst in front', async ({
    app,
    surfaces,
  }) => {
    const { slug, send } = await arrange(app, 'minuit', 1)
    const { projector } = surfaces

    // A long interval, so the slideshow is running (the effects are off on a frozen wall) but quiet.
    await projector.goto(wallUrl(app, slug, { intervalMs: 600_000, transitionMs: 0 }))
    await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
    // A loaded runner may have stepped the wall down its budget, which stops the particles: the rule
    // under test is not about that, so the check waits for a wall that is not coping.
    test.skip(
      (await projector.locator('[data-wall-budget]').count()) > 0,
      'the wall stepped down its frame budget on this machine',
    )
    await expect(projector.locator(BURST)).toHaveCount(1)
    await expect(projector.locator(BURST)).not.toHaveAttribute('data-fx-bursts', /.+/)

    await send('arrivee')

    await expect(projector.locator(BURST)).toHaveAttribute('data-fx-bursts', '1', {
      timeout: 15_000,
    })
  })
})
