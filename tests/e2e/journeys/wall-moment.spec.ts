import { csrfHeaders, expect, test, wallUrl } from '../fixtures/app'
import { aGuestOf, bytesOfFile, uploadPhoto } from '../fixtures/clients'
import { aPhoto } from '../fixtures/media'
import { sessionOn, succeeded } from '../fixtures/session'
import { OWNER_SETTLED_PASSWORD } from '../fixtures/startTestApp'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * The wall's moments: the host switches « Moment spécial » off and the remote has no button for it; on again,
 * he launches « Vive les mariés » from his phone and the wall plays it.
 *
 * Asserted through what the wall declares (`data-wall-moment`) and what it writes, never through pixels. The
 * moment is timed on the server's clock, so the spec waits for the stream rather than for a timer, and it
 * does not sit through the moment's 18 seconds either: the host cuts it short from his phone
 * (`DELETE …/wall-remote/moment`), and the wall is what it was. That it leaves by itself at its end is
 * `useScriptMoment`'s, one ring down.
 */

const SLUG = 'noces-moment'
const PHONE = { width: 390, height: 844 }
const remote = fr.wallRemote
const setting = fr.admin.appearance.moment
const LAUNCH = remote.moment.launch(fr.wall.moments.names.maries)

test('the host turns the moment off (no button), then on, and « Vive les mariés » plays on the wall', async ({
  app,
  surfaces,
}) => {
  const { host: phone, projector } = surfaces
  const event = await app.seedEvent({ slug: SLUG, name: 'Camille & Sacha' })
  const api = await sessionOn(app.baseUrl)
  const login = await api.post('/api/auth/login', {
    email: app.owner.email,
    password: OWNER_SETTLED_PASSWORD,
  })
  expect(succeeded(login)).toBe(true)
  const themed = await api.patch(`/api/events/${SLUG}/settings`, {
    moderation: 'auto',
    theme: { accentHue: 305, fonts: 'sans', frame: 'soft', ambiance: 'noces' },
  })
  expect(succeeded(themed), JSON.stringify(themed)).toBe(true)
  const guest = await aGuestOf(app, event.joinCode)
  const sent = await uploadPhoto(guest, SLUG, await bytesOfFile(await aPhoto('moment', 1200, 900)))
  expect(sent.status).toBe(201)

  // The host's surface is already signed in (`surfaces`): the sign-in form is other journeys' subject.
  await phone.setViewportSize(PHONE)

  // --- The setting sits under the ambiances, says what happens, and switching it off removes the button.
  await phone.goto(app.url(`/admin/events/${SLUG}/appearance`))
  const moment = phone.getByRole('checkbox', { name: setting.title })
  await expect(moment).toBeChecked()
  await expect(phone.getByText(setting.sentences.maries(18))).toBeVisible()
  await moment.uncheck()
  await expect(moment).not.toBeChecked()
  await expect
    .poll(async () => {
      const read = await api.get(`/api/events/${SLUG}`)
      return (read.body as { settings?: { wall?: { momentEnabled?: boolean } } }).settings?.wall
        ?.momentEnabled
    })
    .toBe(false)

  await phone.goto(app.url(`/admin/events/${SLUG}/remote`))
  await expect(phone.getByRole('heading', { level: 1, name: remote.title })).toBeVisible()
  await expect(phone.getByRole('button', { name: remote.hideQr })).toBeVisible()
  await expect(phone.getByRole('button', { name: LAUNCH })).toHaveCount(0)

  // --- On again: the button is there, and the wall plays the moment the phone launched.
  await phone.goto(app.url(`/admin/events/${SLUG}/appearance`))
  await phone.getByRole('checkbox', { name: setting.title }).check()
  await expect
    .poll(async () => {
      const read = await api.get(`/api/events/${SLUG}`)
      return (read.body as { settings?: { wall?: { momentEnabled?: boolean } } }).settings?.wall
        ?.momentEnabled
    })
    .toBe(true)

  await projector.goto(wallUrl(app, SLUG))
  await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
  await expect(projector.locator('[data-wall-moment]')).toHaveCount(0)

  await phone.goto(app.url(`/admin/events/${SLUG}/remote`))
  const launch = phone.getByRole('button', { name: LAUNCH })
  await expect(launch).toBeEnabled()
  await launch.click()

  await expect(projector.locator('[data-wall-moment="maries"]')).toBeVisible({ timeout: 10_000 })
  await expect(projector.locator('[data-wall-moment="maries"] h2')).toContainText(
    fr.wall.moments.title.maries,
    { timeout: 10_000 },
  )
  // The phone shows it playing and will not launch it twice.
  await expect(phone.getByRole('button', { name: LAUNCH })).toBeDisabled()
  await expect(phone.getByText(/Déjà en cours/u)).toBeVisible()

  // The host cuts it short from his phone, and the wall is what it was.
  const cut = await phone.request.delete(app.url(`/api/events/${SLUG}/wall-remote/moment`), {
    headers: await csrfHeaders(phone.request, app),
  })
  expect(cut.ok(), await cut.text()).toBe(true)
  await expect(projector.locator('[data-wall-moment]')).toHaveCount(0)
  await expect(projector.getByTestId('wall-slide').first()).toBeVisible()
})
