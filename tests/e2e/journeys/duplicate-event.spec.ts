import { aGuestOf, aName, aPlainAccount, bytesOfFile, uploadPhoto } from '../fixtures/clients'
import { expect, test } from '../fixtures/app'
import { aPhoto } from '../fixtures/media'
import { sessionOn, succeeded, type Session } from '../fixtures/session'
import type { TestApp } from '../fixtures/startTestApp'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'

/**
 * Starting the next evening from one of the host's own: the dashboard's « Dupliquer », the form
 * that says what is carried and what is not, and the draft that comes out of it.
 *
 * What only this ring can see: that the link on a real dashboard opens the form with the source
 * chosen, that the copy is a new event (new address, new join code, a draft) wearing the source's
 * look and missions, that the photographs a guest left did not travel, and that another account is
 * told 404 on the same address, the answer an unknown event gets.
 */

const hostOf = async (app: TestApp): Promise<Session> => {
  const host = await sessionOn(app.baseUrl)
  const login = await host.post('/api/auth/login', {
    email: app.owner.email,
    password: OWNER_SETTLED_PASSWORD,
  })
  if (!succeeded(login)) throw new Error(`host login failed with ${login.status}`)
  return host
}

test('a host starts a new evening from a finished one and gets its look, not its photographs @smoke', async ({
  app,
  surfaces,
}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium-desktop', 'the host journey, run once')

  const { host: page } = surfaces
  const source = await app.seedEvent({
    slug: aName('noces-source').toLowerCase().replace(/\s+/g, '-'),
    name: aName('Noces de départ'),
  })
  const api = await hostOf(app)

  // A look, a mission and a photograph: two of them must travel, the third must not.
  const styled = await api.patch(`/api/events/${source.slug}/settings`, {
    moderation: 'auto',
    theme: { accentHue: 305, fonts: 'sans', frame: 'soft', ambiance: 'minuit' },
  })
  expect(succeeded(styled), JSON.stringify(styled)).toBe(true)
  await app.createMission(source.slug, { prompt: 'un selfie avec les mariés', scope: 'guest' })
  const guest = await aGuestOf(app, source.joinCode)
  const sent = await uploadPhoto(
    guest,
    source.slug,
    await bytesOfFile(await aPhoto(`copie-${source.slug}`, 1200, 900)),
  )
  expect(sent.status).toBe(201)

  // The dashboard card of the source offers the link, and the link names the source.
  await page.goto(app.url('/admin'))
  const card = page.getByRole('region', { name: source.name })
  await card.getByRole('link', { name: 'Dupliquer' }).click()
  await expect(page).toHaveURL(new RegExp(`/admin/events/new\\?from=${source.slug}$`))

  // The form says what comes along, and starts the name from the source's.
  await expect(page.getByLabel('Repartir d’une de vos soirées')).toHaveValue(source.slug)
  await expect(page.getByText(/Ce qui est repris/)).toBeVisible()
  await expect(page.getByLabel('Nom de l’évènement')).toHaveValue(`${source.name} (copie)`)
  const copyName = aName('Noces de la suite')
  await page.getByLabel('Nom de l’évènement').fill(copyName)
  await page.getByRole('button', { name: 'Créer à partir de cette soirée' }).click()

  // Like any new event: the screen that asks for the logo comes first.
  await page.waitForURL(/\/admin\/events\/[^/]+\/welcome$/)
  const copySlug = /\/admin\/events\/([^/]+)\/welcome$/.exec(page.url())?.[1] ?? ''
  expect(copySlug).not.toBe(source.slug)

  // The copy: a draft with its own join code, the source's look, and its mission.
  const copy = await api.get(`/api/events/${copySlug}`)
  expect(copy.status).toBe(200)
  expect(copy.body['name']).toBe(copyName)
  expect(copy.body['status']).toBe('draft')
  expect(copy.body['joinCode']).not.toBe(source.joinCode)
  expect(copy.body['photoCount']).toBe(0)
  expect((copy.body['settings'] as { theme: { ambiance: string } }).theme.ambiance).toBe('minuit')

  const missions = await api.get(`/api/events/${copySlug}/missions`)
  expect((missions.body['items'] as { prompt: string }[]).map((item) => item.prompt)).toEqual([
    'un selfie avec les mariés',
  ])

  // The source is as it was: the photograph is still there, the copy took none of it.
  const original = await api.get(`/api/events/${source.slug}`)
  expect(original.body['photoCount']).toBe(1)
  expect(original.body['joinCode']).toBe(source.joinCode)

  // Someone else's account cannot start from it, and is told what an unknown event is told.
  const stranger = (await aPlainAccount(app)).api
  const refused = await stranger.post(`/api/events/${source.slug}/duplicate`, { name: aName() })
  const unknown = await stranger.post('/api/events/aucune-soiree-ici/duplicate', { name: aName() })
  expect(refused.status).toBe(404)
  expect(refused.body).toEqual(unknown.body)
})
