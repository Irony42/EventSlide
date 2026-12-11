import { expect, test } from '../fixtures/app'

/**
 * The in-season ambiances offered under the templates of the create form.
 *
 * The calendar is the page's own fake clock, never the day the suite runs on: the row exists only
 * between certain dates, and a test on the real date would pass in December and fail in July.
 */

test('a host creating an event in December starts it in a festive ambiance, over the template', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.clock.install({ time: new Date(2026, 11, 11, 12) })
  await host.goto(app.url('/admin/events/new'))

  await host.getByLabel('Nom de l’évènement').fill('Réveillon des voisins')
  await host.getByRole('radio', { name: 'Soirée', exact: true }).check()
  const row = host.getByRole('group', { name: 'Une ambiance de saison\u00a0?' })
  await expect(row).toBeVisible()
  await row.getByRole('radio', { name: 'Minuit' }).check({ force: true })
  await expect(row.getByRole('radio', { name: 'Minuit' })).toBeChecked()
  await host.getByRole('button', { name: 'Créer l’évènement' }).click()

  await host.waitForURL(/\/admin\/events\/reveillon-des-voisins\/welcome$/)
  await host.goto(app.url('/admin/events/reveillon-des-voisins/appearance'))
  await expect(host.getByRole('radio', { name: 'Minuit' })).toBeChecked()
})

test('a host creating an event in July is not offered any seasonal ambiance', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.clock.install({ time: new Date(2026, 6, 14, 12) })
  await host.goto(app.url('/admin/events/new'))

  await expect(host.getByRole('group', { name: 'Une ambiance de saison\u00a0?' })).toHaveCount(0)
})

test('the start date typed decides the season: Halloween offered in July for a 31 October party', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.clock.install({ time: new Date(2026, 6, 14, 12) })
  await host.goto(app.url('/admin/events/new'))

  await host.getByLabel('Date de la soirée').fill('2026-10-31')
  const row = host.getByRole('group', { name: 'Une ambiance de saison\u00a0?' })
  await expect(row.getByRole('radio', { name: 'Sortilège' })).toBeAttached()
})
