import type { Page } from '@playwright/test'
import {
  csrfHeaders,
  expect,
  projectorContextOptions,
  signInAsHost,
  test,
  wallUrl,
} from '../fixtures/app'
import { joinAndUpload } from '../fixtures/guest'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * Spec 39: the photo that has just appeared comes off the screen in one touch, from the page
 * the host keeps open on a phone, on every wall at once and without anyone reloading.
 *
 * What only a browser and a real server can say: that the decision crosses the stream to two
 * projectors that never reload, and that "Retirer" is `hide` (the photo stays the host's) and
 * "Annuler" really puts it back.
 */

const PHONE = { width: 390, height: 844 }

const hiddenCount = async (
  host: Page,
  baseUrl: (path: string) => string,
  slug: string,
): Promise<number> => {
  const reply = await host.request.get(baseUrl(`/api/events/${slug}/moderation?status=hidden`))
  expect(reply.ok()).toBe(true)
  return ((await reply.json()) as { items: unknown[] }).items.length
}

test('a photo removed from the event page leaves both walls at once and comes back with Annuler', async ({
  app,
  surfaces,
  browser,
}) => {
  const { host, guest, projector } = surfaces
  const event = await app.seedEvent({ slug: 'anniversaire', name: 'Camille', template: 'party' })

  const second = await browser.newContext(projectorContextOptions(app))
  const otherWall = await second.newPage()
  try {
    await projector.goto(wallUrl(app, event.slug))
    await otherWall.goto(wallUrl(app, event.slug))
    await expect(projector.getByTestId('wall-empty')).toBeVisible()

    // The host's phone, on the event's home page, kept open for the evening.
    await host.setViewportSize(PHONE)
    await signInAsHost(host, app)
    await host.goto(app.url(`/admin/events/${event.slug}`))
    await expect(host.getByRole('region', { name: fr.removeFromScreen.title })).toBeVisible()
    await host.evaluate(() => {
      ;(window as unknown as { __kept: boolean }).__kept = true
    })

    // `party` publishes by itself: the photo reaches both walls, and the host's block, unasked.
    await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa' })
    for (const wall of [projector, otherWall]) {
      await expect(wall.getByTestId('wall-slide').first()).toBeVisible()
    }
    const remove = host.getByRole('button', {
      name: fr.removeFromScreen.removeAt('Léa', '').trim(),
    })
    await expect(remove).toBeVisible()
    expect((await remove.boundingBox())!.height).toBeGreaterThanOrEqual(48)

    await remove.click()

    for (const wall of [projector, otherWall]) {
      await expect(wall.getByTestId('wall-empty')).toBeVisible()
      await expect(wall.getByTestId('wall-slide')).toHaveCount(0)
    }
    await expect(host.getByRole('status')).toContainText(fr.removeFromScreen.removed('Léa'))
    // Hidden, not refused: the photo stays the host's.
    expect(await hiddenCount(host, (path) => app.url(path), event.slug)).toBe(1)
    expect(await host.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true)

    await host.getByRole('button', { name: fr.removeFromScreen.undo }).click()

    for (const wall of [projector, otherWall]) {
      await expect(wall.getByTestId('wall-slide').first()).toBeVisible()
    }
    expect(await hiddenCount(host, (path) => app.url(path), event.slug)).toBe(0)
  } finally {
    await second.close()
  }
})

test('before a disposable camera is revealed, the same gesture sets a photo aside', async ({
  app,
  surfaces,
}) => {
  const { host, guest } = surfaces
  const event = await app.seedEvent({ slug: 'jetable-retrait', name: 'Camille' })
  await signInAsHost(host, app)
  const saved = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
    headers: await csrfHeaders(host.request, app),
    data: {
      moderation: 'auto',
      reveal: { enabled: true, at: new Date(Date.now() + 3_600_000).toISOString() },
    },
  })
  expect(saved.ok()).toBe(true)

  await joinAndUpload(guest, app, event.joinCode, { displayName: 'Léa' })

  await host.setViewportSize(PHONE)
  await host.goto(app.url(`/admin/events/${event.slug}`))
  await expect(
    host.getByRole('region', { name: fr.removeFromScreen.titleBeforeReveal }),
  ).toBeVisible()
  await host.getByRole('button', { name: fr.removeFromScreen.removeAt('Léa', '').trim() }).click()
  await expect(host.getByRole('status')).toContainText(
    fr.removeFromScreen.removedBeforeReveal('Léa'),
  )

  const reply = await host.request.get(app.url(`/api/events/${event.slug}`))
  const body = (await reply.json()) as { reveal?: { readyCount: number | null } }
  expect(body.reveal?.readyCount).toBe(0)
})
