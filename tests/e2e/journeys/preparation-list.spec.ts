import { expect, test } from '../fixtures/app'

/**
 * The whole preparation list (spec 41, PR 3): the card leads to a line's page, the bar there carries the way
 * back and the host's word, the list then shows what was chosen and the menu counts it. Only a real browser and
 * a real server prove the loop from the click to the count that comes back from the server, on a laptop and a phone.
 */
test('a draft’s list: a word given on a line’s page comes back as a tick, a sentence and a count', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.goto(app.url('/admin/events/new'))
  await host.getByLabel('Nom de l’évènement').fill('Noces de Perle')
  await host.getByRole('button', { name: 'Créer l’évènement' }).click()
  await host.getByRole('button', { name: 'Plus tard' }).click()
  await host.waitForURL(/\/admin\/events\/noces-de-perle$/)

  // The card leads to the line's page, where the bar names the line and the way back.
  await host.locator('[data-tour="now"]').getByRole('link', { name: 'Continuer' }).click()
  await host.waitForURL(/\/admin\/events\/noces-de-perle\/settings#schedule$/)
  // The date is the page's last section: the host lands on it, open, rather than at the top.
  const scheduleToggle = host.getByRole('button', { name: 'Horaires et conservation' })
  await expect(scheduleToggle).toHaveAttribute('aria-expanded', 'true')
  await expect(scheduleToggle).toBeInViewport()
  await expect(scheduleToggle).toBeFocused()
  const bar = host.getByTestId('prepare-bar')
  await expect(bar).toContainText('0 sur 6')

  // The invitation's page: « Pas d’invitation » is a word the host may give, here and nowhere else on the way.
  await host.goto(app.url('/admin/events/noces-de-perle/invitations'))
  const invitationsBar = host.getByTestId('prepare-bar')
  await invitationsBar.getByRole('button', { name: 'Pas d’invitation' }).click()
  await expect(invitationsBar).toContainText('1 sur 6')

  // Back to the list: the line is ticked, says what was chosen, and can be taken back.
  await invitationsBar.getByRole('link', { name: /Préparer/ }).click()
  await host.waitForURL(/\/admin\/events\/noces-de-perle\/before$/)
  const line = host.locator('[data-key="invitations"]')
  await expect(line).toHaveAttribute('data-state', 'done')
  await expect(line).toContainText('Pas d’invitation pour cette soirée')
  await expect(line.getByRole('button', { name: 'Annuler ce choix' })).toBeVisible()
  await expect(host.getByRole('heading', { level: 1, name: 'Préparer la soirée' })).toBeVisible()

  // The count is the server's, shown beside « Préparer » in the menu, which the tab bar repeats on a phone.
  await expect(host.locator('nav[aria-label="Menu de la soirée"]')).toContainText('1 sur 6')

  // Taking the word back puts the line to do again.
  await line.getByRole('button', { name: 'Annuler ce choix' }).click()
  await expect(host.locator('[data-key="invitations"]')).toHaveAttribute('data-state', 'todo')
})

test('no page of the list leaves the owner with an empty card or an empty list', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.goto(app.url('/admin/events/new'))
  await host.getByLabel('Nom de l’évènement').fill('Fête de Lou')
  await host.getByRole('button', { name: 'Créer l’évènement' }).click()
  await host.getByRole('button', { name: 'Plus tard' }).click()
  await host.waitForURL(/\/admin\/events\/fete-de-lou$/)

  await host.goto(app.url('/admin/events/fete-de-lou/before'))
  for (const group of ['L’essentiel', 'Inviter', 'Le jour J']) {
    await expect(host.getByRole('heading', { level: 2, name: group })).toBeVisible()
  }
  await expect(host.locator('[data-key]').first()).toBeVisible()
})
