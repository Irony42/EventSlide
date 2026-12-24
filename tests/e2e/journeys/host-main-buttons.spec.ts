import { expect, test } from '../fixtures/app'
import { fr } from '../../../web/src/lib/i18n/fr'
import type { Locator, Page } from '@playwright/test'

/**
 * Where the preparation's main gestures sit on arrival (spec 55): only a real layout can say that a
 * button is in the window, above the phone's tab bar, without a scroll.
 */

/** The whole element in the window, and nothing fixed or stuck over its middle. */
const inSight = async (page: Page, target: Locator) => {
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

  await inSight(host, host.getByRole('radio', { name: fr.admin.templateNone, exact: true }))
  await inSight(host, host.getByRole('button', { name: fr.admin.create }))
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
  await inSight(host, save)
  // Still there with the whole page read through.
  await host.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2))
  await inSight(host, save)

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
