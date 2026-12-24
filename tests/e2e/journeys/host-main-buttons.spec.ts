import { expect, test } from '../fixtures/app'
import { fr } from '../../../web/src/lib/i18n/fr'
import type { Locator } from '@playwright/test'

/**
 * Where the preparation's main gestures sit on arrival (spec 55): only a real layout can say that a
 * button is in the window, above the phone's tab bar, without a scroll.
 */

/** The whole element in the window, and nothing fixed or stuck over its middle. */
const inSight = async (target: Locator) => {
  await expect(target).toBeInViewport({ ratio: 1 })
  expect(
    await target.evaluate((element) => {
      const box = element.getBoundingClientRect()
      const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)
      return element.contains(hit) || (hit?.contains(element) ?? false)
    }),
  ).toBe(true)
}

test('the kinds of evening show on arrival on the create form, the end of the link is folded (3.5)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.goto(app.url('/admin/events/new'))

  await inSight(host.getByRole('radio', { name: fr.admin.templateNone, exact: true }))
  await inSight(host.getByRole('button', { name: fr.admin.create }))
  const slug = host.getByLabel(fr.admin.slug, { exact: true })
  await expect(slug).toBeHidden()

  await host.getByText(fr.admin.moreOptions).click()
  await expect(slug).toBeVisible()
})

test('picking an evening to start from leaves the list where it was pressed (3.5)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const source = await app.seedEvent({ slug: 'bouton-source', name: 'Noces de Bois' })
  await host.goto(app.url('/admin/events/new'))
  await host.getByText(fr.admin.moreOptions).click()
  const list = host.getByLabel(fr.admin.duplicate.fromLabel)
  // Everything above it is in: the address field arrives with the box's policy.
  await expect(host.getByLabel(fr.admin.slug, { exact: true })).toBeVisible()
  await expect(list).toBeVisible()
  await host.waitForLoadState('networkidle')
  // Where it stands at the moment of the choice, read before the page answers it.
  await list.evaluate((element) => {
    element.addEventListener(
      'input',
      () => (element.dataset['pressedAt'] = String(element.getBoundingClientRect().top)),
      { capture: true, once: true },
    )
  })

  await list.selectOption(source.slug)

  await expect(host.getByRole('group', { name: fr.admin.template })).toHaveCount(0)
  const moved = await list.evaluate(
    (element) => element.getBoundingClientRect().top - Number(element.dataset['pressedAt']),
  )
  expect(Math.abs(moved)).toBeLessThan(2)
})

test('an unsaved custom ambiance holds Save in sight and asks before leaving (3.7)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'bouton-ambiance', name: 'Noces de Cuir' })
  await host.goto(app.url(`/admin/events/${event.slug}/settings/ambiance`))
  const light = host.getByRole('radio', { name: fr.admin.customGroundNames.light })
  const save = host.getByRole('button', { name: fr.app.save })
  await expect(light).toBeVisible()
  await expect(save).not.toBeInViewport()

  await light.check()
  await inSight(save)
  // Still there with the whole page read through.
  await host.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2))
  await inSight(save)

  const asked: string[] = []
  host.once('dialog', (dialog) => {
    asked.push(dialog.message())
    void dialog.dismiss()
  })
  await host.getByRole('button', { name: fr.app.cancel }).click()
  expect(asked).toEqual([fr.admin.customLeaveWarning])
  await expect(host).toHaveURL(new RegExp(`/settings/ambiance$`))

  await save.click()
  await expect(host).toHaveURL(new RegExp(`/admin/events/${event.slug}/appearance$`))
})

test('a refused address opens the fold on its field, and a stale link is said on arrival (3.5)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await app.seedEvent({ slug: 'noces-de-nacre', name: 'Noces de Nacre' })
  await host.goto(app.url('/admin/events/new?from=inconnue'))
  await inSight(host.getByText(fr.admin.duplicate.unknownSource))

  await host.goto(app.url('/admin/events/new'))
  await host.getByLabel(fr.admin.eventName).fill('Noces de Nacre')
  await host.getByRole('button', { name: fr.admin.create }).click()

  const address = host.getByLabel(fr.admin.slug, { exact: true })
  await expect(address).toBeFocused()
  await inSight(address)
  await inSight(host.getByText(fr.errors['event.slugUnavailable']))

  // One character is refused by the request schema, not by the address rule: said at the same place.
  await address.fill('a')
  await address.press('Enter')
  await inSight(host.getByText(fr.errors['slug.tooShort']))
  await expect(address).toBeFocused()
})

/**
 * Puts `target` at the very foot of the window, where the stuck bar is, then reaches it with Tab from
 * the control before it: a browser does not scroll to what it holds to be in the window already.
 */
const tabTo = async (target: Locator, before: Locator, bar: Locator) => {
  await before.evaluate((element: HTMLElement) => element.focus({ preventScroll: true }))
  await target.evaluate((element) =>
    window.scrollBy({
      top: element.getBoundingClientRect().bottom - window.innerHeight + 4,
      behavior: 'instant',
    }),
  )
  // The set-up bites: it does sit under the bar before the key.
  expect((await target.boundingBox())?.y).toBeGreaterThan((await bar.boundingBox())?.y ?? Infinity)
  await target.page().keyboard.press('Tab')
  await expect(target).toBeFocused()
}

/** Whether `target` ends above `bar`, once the page has stopped scrolling to it. */
const expectClear = async (target: Locator, bar: Locator) => {
  await expect
    .poll(async () => {
      const [box, stuck] = await Promise.all([target.boundingBox(), bar.boundingBox()])
      return (box?.y ?? 0) + (box?.height ?? 0) - (stuck?.y ?? 0)
    })
    .toBeLessThanOrEqual(1)
}

test('what the keyboard reaches on the create form is not under the stuck button (3.5)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.goto(app.url('/admin/events/new'))
  await expect(host.getByLabel(fr.admin.slug, { exact: true })).toBeAttached()
  await host.waitForLoadState('networkidle')
  const summary = host.locator('summary', { hasText: fr.admin.moreOptions })
  const bar = host.getByRole('button', { name: fr.admin.create }).locator('xpath=..')
  // The control before the fold: the last radio of the form.
  await tabTo(summary, host.locator('form input[type=radio]:checked').last(), bar)

  await expectClear(summary, bar)
})

test('what the keyboard reaches on an unsaved ambiance is not under the stuck bar (3.7)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'bouton-clavier', name: 'Noces de Soie' })
  await host.goto(app.url(`/admin/events/${event.slug}/settings/ambiance`))
  const light = host.getByRole('radio', { name: fr.admin.customGroundNames.light })
  await light.check()
  await host.waitForLoadState('networkidle')
  const face = host.locator('input[name=customFaces]:checked')
  const bar = host.locator('[data-dirty]')

  // Tab from the last accent chip lands on the face picked.
  await tabTo(face, host.locator('button[aria-pressed]').last(), bar)

  await expectClear(face, bar)
})

// A refusal makes the bar several times taller: the room left for the keyboard follows it.
test('what the keyboard reaches under a refused save is not under the bar (3.7)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'bouton-refus', name: 'Noces de Jade' })
  await host.goto(app.url(`/admin/events/${event.slug}/settings/ambiance`))
  await host.getByRole('radio', { name: fr.admin.customGroundNames.light }).check()
  await host.waitForLoadState('networkidle')
  // A save that cannot reach the server: the sentence joins the buttons in the bar.
  await host.context().setOffline(true)
  await host.getByRole('button', { name: fr.app.save }).click()
  await expect(host.getByRole('alert')).toBeVisible()
  const face = host.locator('input[name=customFaces]:checked')
  const bar = host.locator('[data-dirty]')

  await tabTo(face, host.locator('button[aria-pressed]').last(), bar)

  await expectClear(face, bar)
})

test('a change taken back leaves the page where the host is reading (3.7)', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'bouton-retour', name: 'Noces de Lait' })
  await host.goto(app.url(`/admin/events/${event.slug}/settings/ambiance`))
  const hue = host.getByRole('slider', { name: fr.admin.customAccentHue })
  await expect(hue).toBeVisible()
  await host.waitForLoadState('networkidle')
  await hue.focus()
  await host.keyboard.press('ArrowRight')
  await expect(host.locator('[data-dirty]')).toBeVisible()

  await host.evaluate(() => window.scrollBy({ top: 250, behavior: 'instant' }))
  const read = await host.evaluate(() => window.scrollY)
  await host.keyboard.press('ArrowLeft')

  await expect(host.locator('[data-dirty]')).toHaveCount(0)
  // The spare history entry comes off; what the browser restores, it scrolls to smoothly: read once still.
  await expect
    .poll(() => host.evaluate(() => JSON.stringify(window.history.state)))
    .not.toContain('eventslideLeaveGuard')
  await host.evaluate(
    () =>
      new Promise<void>((done) => {
        let last = window.scrollY
        let still = 0
        const look = () => {
          still = window.scrollY === last ? still + 1 : 0
          last = window.scrollY
          if (still === 30) done()
          else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }),
  )
  expect(await host.evaluate(() => window.scrollY)).toBe(read)
})
