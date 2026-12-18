import { csrfHeaders, expect, test } from '../fixtures/app'
import { tokenOf } from '../fixtures/clients'
import { SUITE_LOCALE } from '../fixtures/suiteLocale'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * A co-host is refused the owner-only calls by the server, whatever the console draws (ADR 0028).
 * The session is a real one, made by accepting a real co-host invitation, so the refusal is
 * the role read from storage on each request and not a fixture's shortcut.
 */

const CHOSEN_PASSWORD = 'phrase-que-seul-le-coorganisateur-connait'

test('a co-host is refused the owner-only API calls in a real browser session', async ({
  app,
  browser,
  surfaces,
}) => {
  const { host } = surfaces
  const event = await app.seedEvent({ slug: 'coorga-interdit', name: 'Interdit' })
  const cohost = `interdit-${app.baseUrl.split(':').at(-1) ?? '0'}-${test.info().repeatEachIndex}@eventslide.test`

  await host.goto(app.url(`/admin/events/${event.slug}/moderators`))
  await host.getByLabel(fr.admin.moderatorEmail).fill(cohost)
  await host.getByLabel(fr.admin.inviteRole).selectOption('cohost')
  await host.getByRole('button', { name: fr.admin.inviteSubmit }).click()
  await expect(host.getByText(fr.admin.inviteLinkCreated(cohost))).toBeVisible()
  const link = await host.getByLabel(fr.admin.inviteLinkUrl).inputValue()

  const context = await browser.newContext({ baseURL: app.baseUrl, locale: SUITE_LOCALE })
  try {
    const accepted = await context.request.post(
      app.url(`/api/invitations/${tokenOf(link)}/accept`),
      {
        headers: await csrfHeaders(context.request, app),
        data: { password: CHOSEN_PASSWORD, displayName: 'Co-organisatrice' },
      },
    )
    expect(accepted.status()).toBe(200)
    const headers = await csrfHeaders(context.request, app)
    const base = `/api/events/${event.slug}`

    const membersOf = async () =>
      (await (await host.request.get(app.url(`${base}/moderators`))).json()).items as {
        userId: string
        role: string
      }[]
    const before = await membersOf()
    const ownerId = before.find((member) => member.role === 'owner')?.userId
    const cohostId = before.find((member) => member.role === 'cohost')?.userId
    expect([typeof ownerId, typeof cohostId]).toEqual(['string', 'string'])

    const refusals = [
      await context.request.delete(app.url(base), { headers }),
      await context.request.post(app.url(`${base}/join-code`), { headers }),
      await context.request.post(app.url(`${base}/status`), {
        headers,
        data: { status: 'archived' },
      }),
      await context.request.patch(app.url(`${base}/settings`), {
        headers,
        data: { retentionDays: 7 },
      }),
      await context.request.post(app.url(`${base}/moderators`), {
        headers,
        data: { email: 'autre@eventslide.test', role: 'cohost' },
      }),
      await context.request.delete(app.url(`${base}/moderators/${ownerId}`), { headers }),
      await context.request.patch(app.url(`${base}/moderators/${cohostId}`), {
        headers,
        data: { role: 'moderator' },
      }),
    ]

    for (const refused of refusals) {
      expect(refused.status()).toBe(403)
      expect((await refused.json()).error.details.required).toBe('owner')
    }

    // What the role does hold still works.
    const settings = await context.request.patch(app.url(`${base}/settings`), {
      headers,
      data: { allowCaptions: false },
    })
    expect(settings.status()).toBe(200)

    // None of the refused calls changed anything: the owner reads the same members.
    expect(await membersOf()).toEqual(before)

    // The owner steps the co-host down, and the very next call of the same session is refused.
    const demoted = await host.request.patch(app.url(`${base}/moderators/${cohostId}`), {
      headers: await csrfHeaders(host.request, app),
      data: { role: 'moderator' },
    })
    expect(demoted.status()).toBe(200)
    const after = await context.request.patch(app.url(`${base}/settings`), {
      headers,
      data: { allowCaptions: true },
    })
    expect(after.status()).toBe(403)
  } finally {
    await context.close()
  }
})
