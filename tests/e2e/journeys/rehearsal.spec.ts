import { existsSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import AxeBuilder from '@axe-core/playwright'
import Database from 'better-sqlite3'
import { csrfHeaders, expect, test } from '../fixtures/app'
import type { TestApp } from '../fixtures/startTestApp'
import { aPhoto } from '../fixtures/media'
import { fr } from '../../../web/src/lib/i18n/fr'

/**
 * "Tester mon événement" (spec 38, ADR 0022), end to end: the host's laptop, the projector and a phone,
 * through the real server, the real moderation and the real wall.
 *
 * One journey on one draft event: the host starts the test, the wall opens in preparation mode, the
 * phone arrives by the rehearsal's link and sends one photograph, the host validates it, the wall shows
 * it, the host confirms. **Then the database is read**: no photograph, no rehearsal guest, no session
 * key and no file is left, the album is empty and the counters read zero. What no other ring sees is
 * that the whole chain is wired, and that nothing of the rehearsal survives it.
 */

interface Counts {
  readonly photos: number
  readonly guests: number
  readonly session: unknown
  readonly files: number
}

const countsOf = (app: TestApp, slug: string): Counts => {
  const db = new Database(app.databasePath, { readonly: true })
  try {
    const event = db.prepare('SELECT id FROM events WHERE slug = ?').get(slug) as
      { readonly id: string } | undefined
    if (event === undefined) throw new Error(`no event ${slug}`)
    const count = (table: string): number =>
      (
        db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE event_id = ?`).get(event.id) as {
          n: number
        }
      ).n
    const session = db
      .prepare(
        'SELECT test_token_hash, test_expires_at, test_photo_id FROM event_preparation WHERE event_id = ?',
      )
      .get(event.id)
    return {
      photos: count('photos'),
      guests: count('guests'),
      session,
      files: filesUnder(join(dirname(app.databasePath), 'media', event.id)),
    }
  } finally {
    db.close()
  }
}

/** The ids of the rehearsal's own rows while they stand: its photograph and its guest. */
const rehearsalIds = (app: TestApp, slug: string): readonly string[] => {
  const db = new Database(app.databasePath, { readonly: true })
  try {
    const event = db.prepare('SELECT id FROM events WHERE slug = ?').get(slug) as { id: string }
    const photos = db
      .prepare('SELECT id FROM photos WHERE event_id = ? AND is_test = 1')
      .all(event.id) as { id: string }[]
    const guests = db
      .prepare('SELECT id FROM guests WHERE event_id = ? AND is_test = 1')
      .all(event.id) as { id: string }[]
    return [...photos, ...guests].map((row) => row.id)
  } finally {
    db.close()
  }
}

/**
 * Every place in the database that still names one of these ids: any column of any table, read as text.
 * Reactions, notice acknowledgements, push subscriptions, audit rows, a pointer in the preparation row: a
 * rehearsal that left a trace anywhere shows here, whatever the table is called.
 */
const tracesOf = (app: TestApp, ids: readonly string[]): readonly string[] => {
  const db = new Database(app.databasePath, { readonly: true })
  try {
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .all() as { name: string }[]
    const found: string[] = []
    for (const { name } of tables) {
      const columns = db.prepare(`PRAGMA table_info("${name}")`).all() as { name: string }[]
      for (const column of columns) {
        for (const id of ids) {
          const n = (
            db
              .prepare(
                `SELECT COUNT(*) AS n FROM "${name}" WHERE CAST("${column.name}" AS TEXT) LIKE ?`,
              )
              .get(`%${id}%`) as { n: number }
          ).n
          if (n > 0) found.push(`${name}.${column.name} names ${id} (${n})`)
        }
      }
    }
    return found
  } finally {
    db.close()
  }
}

const filesUnder = (directory: string): number =>
  !existsSync(directory)
    ? 0
    : readdirSync(directory).reduce((total, name) => {
        const path = join(directory, name)
        return total + (statSync(path).isDirectory() ? filesUnder(path) : 1)
      }, 0)

test.describe('the rehearsal @smoke', () => {
  test.skip(
    ({ browserName, isMobile }) => browserName !== 'chromium' || isMobile,
    'a laptop journey',
  )

  test('a host rehearses a draft end to end, and nothing of it is left behind', async ({
    app,
    surfaces,
  }) => {
    test.setTimeout(120_000)
    const { guest, host, projector } = surfaces

    // --- A draft, as a host makes one.
    const created = await host.request.post(app.url('/api/events'), {
      headers: await csrfHeaders(host.request, app),
      data: { name: 'Répétition générale' },
    })
    expect(created.ok(), `the draft is created: ${created.status()}`).toBe(true)
    const { slug } = (await created.json()) as { slug: string }

    // --- The guide: nothing runs until the host starts it, and the draft's wall does not exist before.
    await host.goto(app.url(`/admin/events/${slug}/test`))
    await expect(
      host.getByRole('heading', { name: fr.preparation.test.title, level: 1 }),
    ).toBeVisible()
    await projector.goto(app.url(`/e/${slug}/display`))
    await expect(projector.getByTestId('wall-preparation-banner')).toHaveCount(0)

    await host.getByRole('button', { name: fr.preparation.test.start }).click()
    const link = await host.getByTestId('test-link').innerText()
    expect(link).toContain(`/join/`)
    expect(link).toContain('?test=')
    await expect(host.getByRole('img', { name: fr.preparation.test.qrLabel })).toBeVisible()

    // --- The wall, in preparation mode: the welcome wall with its code, and no thanks (spec 54, 1.1).
    await projector.goto(app.url(`/e/${slug}/display`))
    await expect(projector.getByTestId('wall-preparation-banner')).toBeVisible()
    await expect(projector.getByTestId('wall-join')).toBeVisible()
    await expect(projector.getByText(fr.wall.emptyClosed)).toHaveCount(0)
    // A screen is one that stays open: the server says so after its first heartbeat (15 s).
    await expect(host.locator('li[data-step="1"]')).toHaveAttribute('data-done', 'true', {
      timeout: 45_000,
    })

    // --- The phone: the rehearsal's link, the lean page, one photograph.
    await guest.goto(link.replace(/^https?:\/\/[^/]+/u, app.baseUrl))
    // The key is taken out of the address once the page has read it.
    await expect(guest).toHaveURL(new RegExp(`/e/${slug}/test$`, 'u'))
    await expect(guest.getByTestId('guest-test-banner')).toBeVisible()
    await guest
      .getByLabel(fr.preparation.guest.pick)
      .setInputFiles(await aPhoto('rehearsal', 1200, 900))
    await expect(guest.getByRole('status')).toBeVisible()

    // --- The host decides, as a moderator would, and the queue marks the photograph.
    await host.getByRole('button', { name: fr.preparation.test.validate }).click()
    await expect(host.getByText(fr.preparation.test.publishedPhoto)).toBeVisible()

    // --- The wall shows it, and the host confirms.
    await expect(projector.getByTestId('wall-slide')).toBeVisible({ timeout: 30_000 })
    await expect(host.getByRole('button', { name: fr.preparation.test.yes })).toBeVisible({
      timeout: 30_000,
    })
    // Before the host confirms, the rehearsal is really there: a zero afterwards would mean nothing otherwise.
    const during = countsOf(app, slug)
    expect(during.photos).toBe(1)
    expect(during.guests).toBe(1)
    expect(during.files).toBeGreaterThan(0)
    expect(during.session).toMatchObject({ test_token_hash: expect.any(String) })
    const ids = rehearsalIds(app, slug)
    expect(ids).toHaveLength(2)
    expect(tracesOf(app, ids).length).toBeGreaterThan(0)

    await host.getByRole('button', { name: fr.preparation.test.yes }).click()
    await expect(host.getByRole('status').filter({ hasText: /effacée/u })).toBeVisible()

    // --- And nothing is left: no photograph, no rehearsal guest, no key, no file; the counters read zero.
    const left = countsOf(app, slug)
    expect(left.photos).toBe(0)
    expect(left.guests).toBe(0)
    expect(left.files).toBe(0)
    expect(left.session).toMatchObject({
      test_token_hash: null,
      test_expires_at: null,
      test_photo_id: null,
    })
    // No table, whatever it is called, still names the photograph or the guest of the rehearsal.
    expect(tracesOf(app, ids)).toEqual([])
    const event = await host.request.get(app.url(`/api/events/${slug}`))
    expect(await event.json()).toMatchObject({ photoCount: 0, guestCount: 0, pendingCount: 0 })

    // The checklist remembers the fact, which survives the erasure.
    const preparation = await host.request.get(app.url(`/api/events/${slug}/preparation`))
    const body = (await preparation.json()) as {
      items: { key: string; state: string }[]
      test: { state: string }
    }
    expect(body.items.find((item) => item.key === 'rehearsal')?.state).toBe('done')
    expect(body.test.state).toBe('none')

    // The rehearsal's key is spent: on a draft the link answers as an unknown code (no oracle).
    const reopened = await guest.request.post(app.url('/api/join'), {
      headers: await csrfHeaders(guest.request, app),
      data: { joinCode: link.match(/\/join\/([^?]+)/u)?.[1], testToken: link.split('?test=')[1] },
    })
    expect(reopened.status()).toBe(404)
  })

  test('the guide holds at a phone’s width and has no serious accessibility violation, started or not', async ({
    app,
    surfaces,
  }) => {
    const { host, guest } = surfaces
    const created = await host.request.post(app.url('/api/events'), {
      headers: await csrfHeaders(host.request, app),
      data: { name: 'Répétition sur téléphone' },
    })
    const { slug } = (await created.json()) as { slug: string }
    await host.setViewportSize({ width: 360, height: 740 })

    const seriousOrWorse = async (page: typeof host) =>
      (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations.filter(
        (violation) => violation.impact === 'serious' || violation.impact === 'critical',
      )
    const fitsTheWidth = async (page: typeof host) =>
      page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

    await host.goto(app.url(`/admin/events/${slug}/test`))
    await expect(host.getByRole('button', { name: fr.preparation.test.start })).toBeVisible()
    expect(await fitsTheWidth(host)).toBe(true)
    expect(await seriousOrWorse(host)).toEqual([])

    await host.getByRole('button', { name: fr.preparation.test.start }).click()
    await expect(host.getByRole('button', { name: fr.preparation.test.wallCopy })).toBeVisible()
    // On a phone the QR code is skipped: the guest link is one press away.
    await expect(host.getByRole('link', { name: fr.preparation.test.openOnPhone })).toBeVisible()
    expect(await fitsTheWidth(host)).toBe(true)
    expect(await seriousOrWorse(host)).toEqual([])

    // The phone's own page, at the width of a phone.
    const link = await host
      .getByRole('link', { name: fr.preparation.test.openOnPhone })
      .getAttribute('href')
    await guest.setViewportSize({ width: 360, height: 740 })
    await guest.goto(`${app.baseUrl}${new URL(link ?? '').pathname}${new URL(link ?? '').search}`)
    await expect(guest.getByTestId('guest-test-banner')).toBeVisible()
    expect(await fitsTheWidth(guest)).toBe(true)
    expect(await seriousOrWorse(guest)).toEqual([])
  })
})
