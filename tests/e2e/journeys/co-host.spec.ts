import { expect, test } from '../fixtures/app'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The owner hands the evening to a second person (ADR 0028): invited **as a co-organiser**, by a link,
 * accepted on their own machine. They then run the event with the owner (the settings, the people) and
 * the console does not offer them the five doors that stay the owner's.
 *
 * Two browser contexts, because it is two people. The e2e box has no mail relay, so the invitation is
 * a link the owner copies.
 */

const CHOSEN_PASSWORD = 'phrase-que-seul-le-coorganisateur-connait'

test('the owner invites a co-organiser who then runs the evening', async ({
  app,
  browser,
  surfaces,
}) => {
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'coorga', name: 'Camille & Sacha' })
  const cohost = `coorga-${app.baseUrl.split(':').at(-1) ?? '0'}-${test.info().repeatEachIndex}@eventslide.test`

  // ---- the owner invites, and chooses the role --------------------------------------

  await host.goto(app.url(`/admin/events/${event.slug}/moderators`))
  await host.getByLabel(fr.admin.moderatorEmail).fill(cohost)
  await host.getByLabel(fr.admin.inviteRole).selectOption('cohost')
  await host.getByRole('button', { name: fr.admin.inviteSubmit }).click()
  await expect(host.getByText(fr.admin.inviteLinkCreated(cohost))).toBeVisible()
  const link = await host.getByLabel(fr.admin.inviteLinkUrl).inputValue()

  // ---- the co-organiser opens it on their own machine --------------------------------

  const theirContext = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    baseURL: app.baseUrl,
    locale: SUITE_LOCALE,
  })
  const theirPage = await theirContext.newPage()
  try {
    await theirPage.goto(link)
    await expect(
      theirPage.getByText(fr.auth.invitationToCohost('Camille & Sacha'), { exact: false }),
    ).toBeVisible()
    await theirPage.getByLabel(fr.auth.invitationName).fill('La co-organisatrice')
    await theirPage.getByLabel(fr.auth.password, { exact: true }).fill(CHOSEN_PASSWORD)
    await theirPage
      .getByLabel(fr.auth.invitationConfirmPassword, { exact: true })
      .fill(CHOSEN_PASSWORD)
    await theirPage.getByRole('button', { name: fr.auth.invitationSubmit }).click()

    // A co-host lands on the event's page, as an owner does, not on the moderation queue.
    await expect(theirPage).toHaveURL(new RegExp(`/admin/events/${event.slug}$`))

    // They have the people: the panel, with the owner's row and their own.
    await theirPage.goto(app.url(`/admin/events/${event.slug}/moderators`))
    await expect(
      theirPage.getByRole('heading', { name: fr.admin.moderatorsPanelTitle }),
    ).toBeVisible()
    // But not the choice of role for an invitation: a co-organiser invites moderators.
    await expect(theirPage.getByLabel(fr.admin.inviteRole)).toHaveCount(0)

    // And the settings, where the retention is read and not changed.
    await theirPage.goto(app.url(`/admin/events/${event.slug}/settings`))
    await expect(theirPage.getByLabel(fr.admin.allowCaptions)).toBeEnabled()
    await expect(theirPage.getByLabel(fr.admin.retention)).toBeDisabled()
  } finally {
    await theirContext.close()
  }

  // ---- and the owner sees them as co-organiser, and can take the role back -----------

  await host.reload()
  const row = host.getByRole('listitem').filter({ hasText: cohost })
  await expect(row).toContainText(fr.admin.roleCohost)
  await row.getByRole('button', { name: fr.admin.makeModerator }).click()
  await host.getByRole('dialog').getByRole('button', { name: fr.admin.makeModerator }).click()
  await expect(host.getByText(fr.admin.memberRoleChanged)).toBeVisible()
  await expect(host.getByRole('listitem').filter({ hasText: cohost })).toContainText(
    fr.admin.roleModerator,
  )
})
