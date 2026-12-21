import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bcrypt from 'bcrypt'
import sharp from 'sharp'
import request from '../interface/http/testing/request'
import { afterEach, describe, expect, it } from 'vitest'
import { loadConfig } from '../infrastructure/config/env'
import { asUserId } from '../domain/shared/ids'
import { CSRF_COOKIE, CSRF_HEADER } from '../interface/http/middleware/csrf'
import { createContainer, type Container } from './container'

/**
 * **"Repartir d'une de vos soirées" through the real composition root**: real SQLite, a real media
 * directory, real sessions. What ring 2 proves with fakes, proved again where the three things it
 * cannot fake live: the foreign keys and cascades of the schema, the paths of the media store, and
 * the tenant check on the route.
 *
 * The questions: what is carried and what is not, whether the copy's files are the copy's own
 * (a path under the **new** event, none shared with the source), whether another host can reach any
 * of it, and whether a failure half-way leaves no row and no directory behind.
 */

const OWNER = 'hote@example.org'
const OTHER = 'autre@example.org'
const PASSWORD = 'un-mot-de-passe-solide'
const SLUG = 'noel-2026'

let workDir: string | null = null
let container: Container | null = null

afterEach(async () => {
  await container?.dispose()
  container = null
  if (workDir !== null) await rm(workDir, { recursive: true, force: true })
  workDir = null
})

const csrfOf = (headers: Record<string, unknown>): string | undefined => {
  const raw = headers['set-cookie']
  const cookies = Array.isArray(raw) ? raw.map(String) : typeof raw === 'string' ? [raw] : []
  const found = cookies.find((cookie) => cookie.startsWith(`${CSRF_COOKIE}=`))
  return found === undefined
    ? undefined
    : decodeURIComponent(found.slice(CSRF_COOKIE.length + 1).split(';')[0] ?? '')
}

/** A browser: one cookie jar, the CSRF token it was last handed. */
const signIn = async (booted: Container, email: string) => {
  const agent = request.agent(booted.app)
  let csrf = csrfOf((await agent.get('/api/auth/me')).headers) ?? ''
  const login = await agent
    .post('/api/auth/login')
    .set(CSRF_HEADER, csrf)
    .send({ email, password: PASSWORD })
  expect(login.status, JSON.stringify(login.body)).toBe(200)
  csrf = csrfOf(login.headers) ?? csrf
  const note = (response: request.Response): request.Response => {
    csrf = csrfOf(response.headers) ?? csrf
    return response
  }
  return {
    get: async (path: string) => note(await agent.get(path)),
    post: async (path: string, body: object = {}) =>
      note(await agent.post(path).set(CSRF_HEADER, csrf).send(body)),
    put: async (path: string, body: object = {}) =>
      note(await agent.put(path).set(CSRF_HEADER, csrf).send(body)),
    patch: async (path: string, body: object = {}) =>
      note(await agent.patch(path).set(CSRF_HEADER, csrf).send(body)),
    putFile: async (path: string, field: string, bytes: Buffer) =>
      note(await agent.put(path).set(CSRF_HEADER, csrf).attach(field, bytes, 'logo.png')),
  }
}

const scene = async () => {
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-duplicate-'))
  const booted = await createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(workDir, 'media'),
      FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
    }),
  )
  container = booted
  booted.db
    .prepare(
      `INSERT INTO users (id, email, password_hash, created_at, site_role)
       VALUES ('user-other', ?, ?, ?, 'none')`,
    )
    .run(OTHER, await bcrypt.hash(PASSWORD, 10), new Date().toISOString())
  booted.db.prepare('UPDATE users SET must_change_password = 0').run()
  const ownerRow = booted.db
    .prepare<[string], { readonly id: string }>('SELECT id FROM users WHERE email = ?')
    .get(OWNER)
  const ownerId = ownerRow?.id ?? ''

  const created = await booted.usecases.createEvent({
    ownerId: asUserId(ownerId),
    name: 'Noël 2026',
    slug: SLUG,
  })
  if (!created.ok) throw new Error(`fixture rejected: ${created.error.code}`)

  const owner = await signIn(booted, OWNER)
  const other = await signIn(booted, OTHER)
  return { booted, owner, other, sourceId: created.value.id, ownerId }
}

type Scene = Awaited<ReturnType<typeof scene>>

/** The source, customised on every surface the copy takes something from. */
const customise = async (s: Scene) => {
  expect(
    (
      await s.owner.patch(`/api/events/${SLUG}/settings`, {
        moderation: 'auto',
        welcomeMessage: 'Bienvenue chez nous',
        theme: { accentHue: 305, fonts: 'sans', frame: 'soft', ambiance: 'guinguette' },
      })
    ).status,
  ).toBe(200)
  const logo = await sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 1, g: 2, b: 3 } },
  })
    .png()
    .toBuffer()
  const put = await s.owner.putFile(`/api/events/${SLUG}/logo`, 'file', logo)
  expect(put.status, JSON.stringify(put.body)).toBe(200)
  const mission = await s.owner.post(`/api/events/${SLUG}/missions`, {
    prompt: 'Un selfie avec le père Noël',
    scope: 'guest',
  })
  expect(mission.status, JSON.stringify(mission.body)).toBe(201)
  const invite = await s.owner.put(`/api/events/${SLUG}/guest-invite`, {
    title: 'Noël chez nous',
    venueName: 'La grange',
    address: '1 chemin des Vignes',
    message: 'Venez nombreux',
    practicalInfo: [{ kind: 'dress', title: null, text: 'Tenue de fête', url: null }],
  })
  expect(invite.status, JSON.stringify(invite.body)).toBe(200)
  const form = await s.owner.put(`/api/events/${SLUG}/rsvp-form`, { form: { diet: false } })
  expect(form.status, JSON.stringify(form.body)).toBe(200)
  // A share link, a guest: things a copy must never inherit.
  const link = await s.booted.usecases.createShareLink({
    eventId: s.sourceId,
    actorId: asUserId(s.ownerId),
  })
  if (!link.ok) throw new Error(`fixture rejected: ${link.error.code}`)
}

const countOf = (s: Scene, table: string, eventId: string): number =>
  s.booted.db
    .prepare<[string], { readonly n: number }>(
      `SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`,
    )
    .get(eventId)?.n ?? -1

describe('duplicating an event through the real container', () => {
  it('carries the configuration and none of what guests or the host’s links hold', async () => {
    const s = await scene()
    await customise(s)

    const response = await s.owner.post(`/api/events/${SLUG}/duplicate`, {
      name: 'Noël 2027',
      slug: 'noel-2027',
    })

    expect(response.status, JSON.stringify(response.body)).toBe(201)
    const copy = response.body as { id: string; slug: string; status: string; joinCode: string }
    expect([copy.slug, copy.status]).toEqual(['noel-2027', 'draft'])
    const read = (await s.owner.get(`/api/events/noel-2027`)).body
    expect(read.settings).toMatchObject({
      moderation: 'auto',
      theme: { ambiance: 'guinguette' },
    })
    expect(read.settings.brand.welcomeMessage).toBe('Bienvenue chez nous')
    expect(countOf(s, 'event_missions', copy.id)).toBe(1)
    expect(countOf(s, 'guest_invites', copy.id)).toBe(1)
    expect(countOf(s, 'share_links', copy.id)).toBe(0)
    expect(countOf(s, 'photos', copy.id)).toBe(0)
    expect(countOf(s, 'guests', copy.id)).toBe(0)
    expect(countOf(s, 'share_links', s.sourceId)).toBe(1)
  })

  it('writes the copy’s files under the copy’s own directory and leaves the source’s alone', async () => {
    const s = await scene()
    await customise(s)

    const response = await s.owner.post(`/api/events/${SLUG}/duplicate`, { name: 'Noël 2027' })

    expect(response.status, JSON.stringify(response.body)).toBe(201)
    const media = join(workDir ?? '', 'media')
    const sourceFiles = await readdir(join(media, s.sourceId), { recursive: true })
    const copyFiles = await readdir(join(media, String(response.body.id)), { recursive: true })
    expect(sourceFiles.length).toBeGreaterThan(0)
    expect(copyFiles.sort()).toEqual(sourceFiles.sort())
    const logoUrl = (await s.owner.get(`/api/events/${String(response.body.slug)}`)).body.settings
      .brand.logoUrl as string
    expect((await s.owner.get(logoUrl)).status).toBe(200)
  })

  it('copies the invitation’s practical info switched off, with no title, address or message', async () => {
    const s = await scene()
    await customise(s)

    const response = await s.owner.post(`/api/events/${SLUG}/duplicate`, { name: 'Noël 2027' })
    const slug = String(response.body.slug)
    const invite = (await s.owner.get(`/api/events/${slug}/guest-invite`)).body.guestInvite

    expect(invite).toMatchObject({
      configured: true,
      enabled: false,
      title: null,
      venueName: null,
      address: null,
      message: null,
    })
    expect(invite.practicalInfo).toHaveLength(1)
    const source = (await s.owner.get(`/api/events/${SLUG}/guest-invite`)).body.guestInvite
    expect(invite.url).not.toBe(source.url)
  })

  it('copies the menu, shown or not as it was, and a failure after it leaves no menu row behind', async () => {
    const s = await scene()
    const menu = {
      courses: [{ label: 'Plat', dishes: ['Bœuf bourguignon', 'Risotto aux cèpes'] }],
      showOnInvite: false,
    }
    expect((await s.owner.put(`/api/events/${SLUG}/menu`, menu)).status).toBe(200)

    const response = await s.owner.post(`/api/events/${SLUG}/duplicate`, {
      name: 'Noël 2027',
      slug: 'noel-2027',
    })

    expect(response.status, JSON.stringify(response.body)).toBe(201)
    expect((await s.owner.get('/api/events/noel-2027/menu')).body).toEqual({ menu })
    expect(countOf(s, 'event_menus', String(response.body.id))).toBe(1)
    expect(countOf(s, 'event_menus', s.sourceId)).toBe(1)

    // The invitation is written after the menu: when that fails, the cascade takes the menu with the event.
    expect(
      (
        await s.owner.put(`/api/events/${SLUG}/guest-invite`, {
          practicalInfo: [{ kind: 'dress', title: null, text: 'Tenue de fête', url: null }],
        })
      ).status,
    ).toBe(200)
    s.booted.db.exec(
      `CREATE TRIGGER refuse_invite_copy BEFORE INSERT ON guest_invites
       WHEN (SELECT slug FROM events WHERE id = NEW.event_id) = 'noel-2028'
       BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
    )
    const failed = await s.owner.post(`/api/events/${SLUG}/duplicate`, {
      name: 'Noël 2028',
      slug: 'noel-2028',
    })
    expect([failed.status, failed.body.error?.code]).toEqual([500, 'event.duplicateFailed'])
    const orphans = s.booted.db
      .prepare<[], { readonly n: number }>(
        'SELECT COUNT(*) AS n FROM event_menus WHERE event_id NOT IN (SELECT id FROM events)',
      )
      .get()
    expect(orphans?.n).toBe(0)
    expect(
      s.booted.db.prepare<[], { readonly n: number }>('SELECT COUNT(*) AS n FROM event_menus').get()
        ?.n,
    ).toBe(2)
  })

  it('answers another account 404 and creates nothing, as for an event that does not exist', async () => {
    const s = await scene()
    await customise(s)

    const foreign = await s.other.post(`/api/events/${SLUG}/duplicate`, { name: 'Volée' })
    const unknown = await s.other.post(`/api/events/un-soir-qui-nexiste-pas/duplicate`, {
      name: 'Volée',
    })

    expect(foreign.status).toBe(404)
    expect(foreign.body).toEqual(unknown.body)
    const owned = s.booted.db
      .prepare<[], { readonly n: number }>('SELECT COUNT(*) AS n FROM events')
      .get()
    expect(owned?.n).toBe(1)
  })

  it('leaves no row and no directory when copying the missions fails', async () => {
    const s = await scene()
    await customise(s)
    // A host's list can hold twelve prompts; a table that refuses a thirteenth stands in for any
    // write that fails once the event exists.
    s.booted.db.exec(
      `CREATE TRIGGER refuse_mission_copy BEFORE INSERT ON event_missions
       WHEN (SELECT slug FROM events WHERE id = NEW.event_id) = 'noel-2027'
       BEGIN SELECT RAISE(ABORT, 'disk full'); END`,
    )

    const response = await s.owner.post(`/api/events/${SLUG}/duplicate`, {
      name: 'Noël 2027',
      slug: 'noel-2027',
    })

    expect([response.status, response.body.error.code]).toEqual([500, 'event.duplicateFailed'])
    const rows = s.booted.db
      .prepare<[], { readonly n: number }>(
        "SELECT COUNT(*) AS n FROM events WHERE slug = 'noel-2027'",
      )
      .get()
    expect(rows?.n).toBe(0)
    const left = (await readdir(join(workDir ?? '', 'media'))).filter(
      (name) => !name.startsWith('.'),
    )
    expect(left).toEqual([s.sourceId])
  })
})
