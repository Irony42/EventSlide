import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { csrfHeaders, expect, signInAsHost, test, wallUrl } from '../fixtures/app'
import type { Surfaces } from '../fixtures/app'
import type { TestApp } from '../fixtures/startTestApp'
import { aPhoto } from '../fixtures/media'
import { changeUntil, openWallFrozen } from '../fixtures/wallClock'

/**
 * The wall on a small projector (1280x720, 1024x768): nothing a guest wrote and nothing that
 * invites one is cut off or drawn outside its box. Geometry, not pixels: jsdom measures nothing.
 */

const HD = { width: 1280, height: 720 }
const LONGEST_NAME = 'Maximilienne-Wolfeschlegelsteinhausen'
const NAMES = [
  'Jean-Baptiste Lefebvre',
  'Peggy Jacquy gpqj',
  'Charlotte Vandenberghe',
  'Alexandra & Maximilien',
  LONGEST_NAME,
]

/** One guest through the API: joins, sends one photo, and the host publishes it. */
const publish = async (
  surfaces: Surfaces,
  app: TestApp,
  slug: string,
  code: string,
  n: number,
  name = NAMES[n],
) => {
  const { guest, host } = surfaces
  await guest.context().clearCookies()
  const send = async (path: string, data: object) =>
    guest.request.post(app.url(path), { headers: await csrfHeaders(guest.request, app), data })
  await send('/api/join', { joinCode: code, displayName: name, locale: 'fr' })
  await send(`/api/events/${slug}/privacy-notice/acknowledgement`, {})
  const uploaded = await guest.request.post(app.url(`/api/events/${slug}/photos`), {
    headers: await csrfHeaders(guest.request, app),
    multipart: {
      caption: 'Félicitations les amoureux, quelle fête !',
      photos: {
        name: 'p.jpg',
        mimeType: 'image/jpeg',
        buffer: await readFile(await aPhoto(`small-${slug}-${n}`, 400, 300)),
      },
    },
  })
  const { results } = (await uploaded.json()) as { results: { photoId: string }[] }
  const published = await host.request.patch(
    app.url(`/api/events/${slug}/photos/${results[0]?.photoId}/status`),
    { headers: await csrfHeaders(host.request, app), data: { decision: 'publish' } },
  )
  expect(published.ok()).toBe(true)
}

/** Descendants of every `root` that leave it or the screen, or that hide part of their own text. */
const spills = (page: Page, root: string, parts: string) =>
  page.evaluate(
    ([rootSelector, partSelector]) =>
      [...document.querySelectorAll(rootSelector ?? '')].flatMap((box) => {
        const outer = box.getBoundingClientRect()
        return [...box.querySelectorAll(partSelector ?? '')].flatMap((part) => {
          const inner = part.getBoundingClientRect()
          const text = (part.textContent ?? '').slice(0, 30)
          if (inner.width === 0 || part.closest('button, svg, .visually-hidden')) return []
          const out =
            inner.left < Math.max(0, outer.left) - 2 ||
            inner.right > Math.min(window.innerWidth, outer.right) + 2 ||
            inner.top < Math.max(0, outer.top) - 2 ||
            inner.bottom > Math.min(window.innerHeight, outer.bottom) + 2
          return out ? [`outside: ${text}`] : []
        })
      }),
    [root, parts],
  )

test('a small projector cuts no name, no mission, no invitation and no challenge', async ({
  app,
  surfaces,
}) => {
  const { host, projector } = surfaces
  const event = await app.seedEvent({ slug: 'petit-ecran', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  const hostSend = async (path: string, data: object) => {
    const answer = await host.request.post(app.url(path), {
      headers: await csrfHeaders(host.request, app),
      data,
    })
    expect(answer.ok()).toBe(true)
  }
  for (const n of NAMES.keys()) await publish(surfaces, app, event.slug, event.joinCode, n)

  await projector.setViewportSize(HD)
  const open = async (layout: string) => {
    await projector.goto(wallUrl(app, event.slug, { layout, intervalMs: 0 }))
    await expect(projector.locator(`[data-wall-layout="${layout}"]`)).toBeVisible()
    await projector.evaluate(() => document.fonts.ready.then(() => undefined))
  }

  // With no mission the invitation is one mosaic cell: the two rows stay equal and it fits in it.
  await open('mosaic')
  await expect(projector.getByTestId('wall-invite')).toBeVisible()
  expect(await spills(projector, '[data-testid="wall-invite"]', '*'), 'mosaic tile').toEqual([])
  const heights = await projector
    .locator('[data-wall-layout="mosaic"] [data-testid="wall-slide"]')
    .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().height))
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2)

  await hostSend(`/api/events/${event.slug}/missions`, {
    prompt: 'Une photo avec les mariés sur la piste de danse',
    scope: 'guest',
  })
  for (const layout of ['collage', 'mosaic', 'clothesline']) {
    await open(layout)
    await expect(projector.getByTestId('wall-invite')).toBeVisible()
    expect(await spills(projector, '[data-testid="wall-invite"]', '*'), layout).toEqual([])
    expect(await spills(projector, 'body', '[data-testid="wall-invite"]'), layout).toEqual([])
  }

  // A sender's name stays on their own print, with its descenders.
  for (const layout of ['clothesline', 'split', 'mosaic']) {
    await open(layout)
    await expect(projector.locator('figcaption').first()).toBeVisible()
    expect(await spills(projector, '[data-testid="wall-slide"]', 'figcaption p'), layout).toEqual(
      [],
    )
    // The clothesline clamps a long name on two lines, which is cut on purpose.
    if (layout === 'clothesline') continue
    const sliced = await projector
      .locator('figcaption p:last-of-type')
      .evaluateAll((lines) => lines.filter((line) => line.scrollHeight > line.clientHeight).length)
    expect(sliced, layout).toBe(0)
  }

  await hostSend(`/api/events/${event.slug}/challenge`, {
    prompt: 'Un selfie avec la personne la plus chic de la salle !',
    durationSeconds: 600,
  })
  for (const size of [HD, { width: 1024, height: 768 }]) {
    await projector.setViewportSize(size)
    await open('spotlight')
    const banner = projector.locator('[data-wall-challenge]')
    await expect(banner).toBeVisible()
    expect(await spills(projector, '[data-wall-challenge]', 'p'), `${size.width}`).toEqual([])
    const hidden = await banner.evaluate((node) => node.scrollHeight - node.clientHeight)
    expect(hidden, `${size.width}`).toBeLessThanOrEqual(1)
  }
})

test('a long guestbook message keeps its heading and signature on a small projector', async ({
  app,
  surfaces,
}) => {
  const { host, projector, guest } = surfaces
  const event = await app.seedEvent({ slug: 'petit-livre', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  for (const n of [0, 1, 2]) await publish(surfaces, app, event.slug, event.joinCode, n)

  await guest.context().clearCookies()
  const written = await guest.request.post(app.url('/api/join'), {
    headers: await csrfHeaders(guest.request, app),
    data: { joinCode: event.joinCode, displayName: 'Grand-mère Jacqueline' },
  })
  expect(written.ok()).toBe(true)
  const message = await guest.request.post(app.url(`/api/events/${event.slug}/guestbook`), {
    headers: await csrfHeaders(guest.request, app),
    data: { text: 'Merci pour cette journée absolument magique. '.repeat(11).slice(0, 494) },
  })
  const { id } = (await message.json()) as { id: string }
  const shown = await host.request.patch(
    app.url(`/api/events/${event.slug}/guestbook/${id}/status`),
    { headers: await csrfHeaders(host.request, app), data: { decision: 'publish' } },
  )
  expect(shown.ok()).toBe(true)
  await projector.setViewportSize(HD)
  await openWallFrozen(projector, wallUrl(app, event.slug, { decor: 'off' }))
  const card = projector.locator('[data-wall-message]')
  await changeUntil(projector, 'the guestbook card', () => card.isVisible(), 10)
  expect(await spills(projector, 'body', '[data-wall-message] :is(p, figcaption)')).toEqual([])
})

test('the sound button and the reveal screen stay clear on a small projector', async ({
  app,
  surfaces,
}) => {
  const { host, projector } = surfaces
  const event = await app.seedEvent({ slug: 'petit-jetable', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  const settings = async (data: object) => {
    const answer = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data,
    })
    expect(answer.ok()).toBe(true)
  }
  await settings({ wall: { soundEnabled: true, showTime: true } })
  // Both guests carry the longest name a guest may have, so every photograph on screen does.
  for (const n of [0, 1]) await publish(surfaces, app, event.slug, event.joinCode, n, LONGEST_NAME)
  await projector.setViewportSize(HD)

  // It stays inside its own photograph, in a split pane and on a print.
  for (const layout of ['split', 'clothesline']) {
    await projector.goto(wallUrl(app, event.slug, { layout, intervalMs: 0 }))
    await expect(projector.locator('figcaption', { hasText: LONGEST_NAME }).first()).toBeVisible()
    await projector.evaluate(() => document.fonts.ready.then(() => undefined))
    expect(await spills(projector, '[data-testid="wall-slide"]', 'figcaption p'), layout).toEqual(
      [],
    )
  }

  // The last wall is the clothesline: on a print the name takes a second line, sized to the screen.
  const mat = await projector
    .locator('figcaption p', { hasText: LONGEST_NAME })
    .first()
    .evaluate((name) => {
      const style = getComputedStyle(name)
      const size = parseFloat(style.fontSize)
      return { size, lines: name.clientHeight / parseFloat(style.lineHeight) }
    })
  expect(mat.lines).toBeGreaterThan(1.5)
  expect(mat.size).toBeLessThanOrEqual(HD.height * 0.027)

  // While the sound button is up, no caption is under it.
  for (const layout of ['spotlight', 'mosaic']) {
    await projector.goto(wallUrl(app, event.slug, { layout, intervalMs: 0 }))
    await expect(projector.locator('figcaption').first()).toBeVisible()
    await projector.mouse.move(300, 300)
    const button = projector.getByRole('button', { name: 'Activer le son sur cet écran' })
    await expect(button).toBeVisible()
    const covered = await button.evaluate((node) => {
      const a = node.getBoundingClientRect()
      return [...document.querySelectorAll('figcaption')].filter((caption) => {
        const b = caption.getBoundingClientRect()
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      }).length
    })
    expect(covered, layout).toBe(0)
  }

  // Disposable camera, waiting: the whole column is inside the projector's safe area.
  await settings({ reveal: { enabled: true, at: null } })
  await projector.goto(wallUrl(app, event.slug))
  const side = projector.getByTestId('wall-join').locator('..')
  await expect(side).toBeVisible()
  await projector.evaluate(() => document.fonts.ready.then(() => undefined))
  const box = await side.boundingBox()
  const safe = HD.width * 0.04
  expect(box?.y ?? 0).toBeGreaterThanOrEqual(safe - 1)
  expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(HD.height - safe + 1)
})
