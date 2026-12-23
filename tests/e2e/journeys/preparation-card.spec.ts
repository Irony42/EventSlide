import { expect, test } from '../fixtures/app'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The short card of a new draft (spec 41, PR 2): the next step is the date, its button leads to the page where
 * it is done, the whole list is one link away, and the card is never empty. Only a real browser and server prove
 * the path from the create form to a card that reads what the server says.
 */
test('a new draft shows its next step and the other lines, leads to the step’s page, and offers the whole list', async ({
  app,
  surfaces,
}) => {
  const { host } = surfaces
  await host.goto(app.url('/admin/events/new'))
  await host.getByLabel('Nom de l’évènement').fill('Noces de Saphir')
  await host.getByRole('button', { name: 'Créer l’évènement' }).click()
  await host.getByRole('button', { name: 'Plus tard' }).click()
  await host.waitForURL(/\/admin\/events\/noces-de-saphir$/)

  const card = host.locator('[data-tour="now"]')
  await expect(card.getByRole('heading', { name: 'Préparer la soirée' })).toBeVisible()
  await expect(card.getByText('Prochaine étape')).toBeVisible()
  await expect(card.getByText('0 sur 6')).toBeVisible()
  // The next step's own title, beside its eyebrow (the line also appears among the rows).
  await expect(
    card
      .getByText('Prochaine étape')
      .locator('..')
      .getByText(fr.preparation.lines.schedule, { exact: true }),
  ).toBeVisible()
  await expect(card.getByRole('link', { name: 'Invitations' })).toBeVisible()
  await expect(card.getByRole('link', { name: 'Voir toute la préparation' })).toHaveAttribute(
    'href',
    '/admin/events/noces-de-saphir/before',
  )

  await card.getByRole('link', { name: 'Continuer' }).click()
  await host.waitForURL(/\/admin\/events\/noces-de-saphir\/settings#schedule$/)
})
