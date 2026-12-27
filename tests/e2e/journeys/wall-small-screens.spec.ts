import { readFile } from 'node:fs/promises'
import type { Page } from '@playwright/test'
import { csrfHeaders, expect, signInAsHost, test, wallUrl } from '../fixtures/app'
import type { Surfaces } from '../fixtures/app'
import type { TestApp } from '../fixtures/startTestApp'
import { aPhoto } from '../fixtures/media'
import { changeUntil, openWallFrozen } from '../fixtures/wallClock'

/**
 * The wall on a small projector (1280x720, 1024x768): nothing a guest wrote and nothing that
 * invites one is cut off or drawn outside its box. Geometry, not pixels: jsdom measures nothing.
 */

const HD = { width: 1280, height: 720 }
const LONGEST_NAME = 'Maximilienne-Wolfeschlegelsteinhausen'
const NAMES = [
  'Jean-Baptiste Lefebvre',
  'Peggy Jacquy gpqj',
  'Charlotte Vandenberghe',
  'Alexandra & Maximilien',
  LONGEST_NAME,
]

/** A projector of 4:3, where a mosaic cell is narrow. */
const SQUARER = { width: 1280, height: 960 }
const XGA = { width: 1024, height: 768 }
const FULL_HD = { width: 1920, height: 1080 }
/** A laptop plugged into the room's screen: the shortest wall the guards hold. */
const SHORT = { width: 1366, height: 650 }
/** The longest sentence a notice can be, in any of the seven languages. */
const LONGEST_NOTICE =
  'Deze foto is ondertussen gewijzigd: hij wordt niet teruggezet op het scherm.'
/** The collage's and the mosaic's dashed frame runs this far inside the invitation's box. */
const FRAME = 12

/** A wide face, so that a machine with narrow fonts meets the lines that wrap on another. */
const WIDE_FONT = "* { font-family: Verdana, 'DejaVu Sans', sans-serif !important; }"

/** Whether two boxes of the page cross, the first visible element of each selector. */
const crosses = async (page: Page, a: string, b: string) => {
  const [one, two] = [
    await page.locator(a).first().boundingBox(),
    await page.locator(b).first().boundingBox(),
  ]
  if (one === null || two === null) throw new Error(`no box for ${a} or ${b}`)
  return (
    one.x < two.x + two.width &&
    two.x < one.x + one.width &&
    one.y < two.y + two.height &&
    two.y < one.y + one.height
  )
}

/** One guest through the API: joins, sends one photo, and the host publishes it. */
const publish = async (
  surfaces: Surfaces,
  app: TestApp,
  slug: string,
  code: string,
  n: number,
  name = NAMES[n],
) => {
  const { guest, host } = surfaces
  await guest.context().clearCookies()
  const send = async (path: string, data: object) =>
    guest.request.post(app.url(path), { headers: await csrfHeaders(guest.request, app), data })
  await send('/api/join', { joinCode: code, displayName: name, locale: 'fr' })
  await send(`/api/events/${slug}/privacy-notice/acknowledgement`, {})
  const uploaded = await guest.request.post(app.url(`/api/events/${slug}/photos`), {
    headers: await csrfHeaders(guest.request, app),
    multipart: {
      caption: 'Félicitations les amoureux, quelle fête !',
      photos: {
        name: 'p.jpg',
        mimeType: 'image/jpeg',
        buffer: await readFile(await aPhoto(`small-${slug}-${n}`, 400, 300)),
      },
    },
  })
  const { results } = (await uploaded.json()) as { results: { photoId: string }[] }
  const published = await host.request.patch(
    app.url(`/api/events/${slug}/photos/${results[0]?.photoId}/status`),
    { headers: await csrfHeaders(host.request, app), data: { decision: 'publish' } },
  )
  expect(published.ok()).toBe(true)
}

/** Descendants of every `root` that leave it or the screen, or that hide part of their own text. */
const spills = (page: Page, root: string, parts: string, inset = 0) =>
  page.evaluate(
    ([rootSelector, partSelector, frame]) =>
      [...document.querySelectorAll(rootSelector)].flatMap((box) => {
        const rect = box.getBoundingClientRect()
        const outer = {
          left: rect.left + frame,
          right: rect.right - frame,
          top: rect.top + frame,
          bottom: rect.bottom - frame,
        }
        return [...box.querySelectorAll(partSelector)].flatMap((part) => {
          const inner = part.getBoundingClientRect()
          const text = (part.textContent ?? '').slice(0, 30)
          if (inner.width === 0 || part.closest('button, svg, .visually-hidden')) return []
          const out =
            inner.left < Math.max(0, outer.left) - 2 ||
            inner.right > Math.min(window.innerWidth, outer.right) + 2 ||
            inner.top < Math.max(0, outer.top) - 2 ||
            inner.bottom > Math.min(window.innerHeight, outer.bottom) + 2
          return out ? [`outside: ${text}`] : []
        })
      }),
    [root, parts, inset] as const,
  )

/** The code's size on screen over its number of modules, quiet zone included. */
const pixelsPerModule = (page: Page) =>
  page
    .getByTestId('wall-invite')
    .getByRole('img')
    .evaluate((svg) => {
      const modules = (svg as unknown as SVGSVGElement).viewBox.baseVal.width
      return svg.getBoundingClientRect().width / modules
    })

test('a small projector cuts no name, no mission, no invitation and no challenge', async ({
  app,
  surfaces,
}) => {
  // Some thirty walls opened, one after the other.
  test.slow()
  const { host, projector } = surfaces
  const event = await app.seedEvent({ slug: 'petit-ecran', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  const hostSend = async (path: string, data: object) => {
    const answer = await host.request.post(app.url(path), {
      headers: await csrfHeaders(host.request, app),
      data,
    })
    expect(answer.ok()).toBe(true)
  }
  for (const n of NAMES.keys()) await publish(surfaces, app, event.slug, event.joinCode, n)

  await projector.setViewportSize(HD)
  const open = async (layout: string) => {
    await projector.goto(wallUrl(app, event.slug, { layout, intervalMs: 0 }))
    await expect(projector.locator(`[data-wall-layout="${layout}"]`)).toBeVisible()
    await projector.evaluate(() => document.fonts.ready.then(() => undefined))
  }

  // With no mission the invitation is one mosaic cell: the two rows stay equal and it fits in it.
  await open('mosaic')
  await expect(projector.getByTestId('wall-invite')).toBeVisible()
  expect(await spills(projector, '[data-testid="wall-invite"]', '*'), 'mosaic tile').toEqual([])
  const heights = await projector
    .locator('[data-wall-layout="mosaic"] [data-testid="wall-slide"]')
    .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().height))
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(2)
  // A longer address than this box's, as a hosted one is.
  const longAddress = () =>
    projector
      .getByTestId('wall-invite')
      .locator('p', { hasText: '127.0.0.1' })
      .evaluate((line) => (line.textContent = 'sur app.eventslide.fr'))
  await projector.setViewportSize(SQUARER)
  await open('mosaic')
  await longAddress()
  expect(await spills(projector, '[data-testid="wall-invite"]', '*'), '4:3 tile').toEqual([])
  // The tile stands up there, the address under the code rather than in what the code leaves beside it.
  const squarerTile = projector.getByTestId('wall-invite')
  const code = await squarerTile.getByRole('img').boundingBox()
  const under = await squarerTile.locator('p', { hasText: 'app.eventslide.fr' }).boundingBox()
  expect(under?.y ?? 0).toBeGreaterThanOrEqual((code?.y ?? 0) + (code?.height ?? 0))
  await projector.setViewportSize(HD)

  const scaleQr = async (qrScale: number) => {
    const answer = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data: { wall: { qrScale } },
    })
    expect(answer.ok()).toBe(true)
  }
  const invitationFits = async (
    label: string,
    sizes = [HD, XGA],
    wide = false,
    layouts = ['mosaic', 'collage'],
  ) => {
    for (const size of sizes) {
      await projector.setViewportSize(size)
      for (const layout of layouts) {
        await open(layout)
        await expect(projector.getByTestId('wall-invite')).toBeVisible()
        if (wide) await projector.addStyleTag({ content: WIDE_FONT })
        const at = `${label} ${layout} ${size.width}`
        expect(await spills(projector, '[data-testid="wall-invite"]', '*', FRAME), at).toEqual([])
      }
    }
  }
  // At the host's largest QR, a cell without a mission: the code grows as far as the cell allows.
  await scaleQr(1.5)
  await invitationFits('large QR, no mission')
  await scaleQr(1)
  await projector.setViewportSize(HD)

  await hostSend(`/api/events/${event.slug}/missions`, {
    prompt: 'Une photo avec les mariés sur la piste de danse',
    scope: 'guest',
  })
  for (const layout of ['collage', 'mosaic', 'clothesline']) {
    await open(layout)
    await expect(projector.getByTestId('wall-invite')).toBeVisible()
    expect(await spills(projector, '[data-testid="wall-invite"]', '*'), layout).toEqual([])
    expect(await spills(projector, 'body', '[data-testid="wall-invite"]'), layout).toEqual([])
  }

  // A sender's name stays on their own print, with its descenders.
  for (const layout of ['clothesline', 'split', 'mosaic']) {
    await open(layout)
    await expect(projector.locator('figcaption').first()).toBeVisible()
    expect(await spills(projector, '[data-testid="wall-slide"]', 'figcaption p'), layout).toEqual(
      [],
    )
    // The clothesline clamps a long name on two lines, which is cut on purpose.
    if (layout === 'clothesline') continue
    const sliced = await projector
      .locator('figcaption p:last-of-type')
      .evaluateAll((lines) => lines.filter((line) => line.scrollHeight > line.clientHeight).length)
    expect(sliced, layout).toBe(0)
  }

  await scaleQr(1.5)
  await invitationFits('large QR')
  await scaleQr(1)

  // The longest prompts a host is likely to write, several of them.
  for (const prompt of [
    'Une photo de toute votre tablée en train de trinquer ce soir',
    'Votre plus beau selfie de table',
  ])
    await hostSend(`/api/events/${event.slug}/missions`, { prompt, scope: 'guest' })
  await hostSend(`/api/events/${event.slug}/challenge`, {
    prompt: 'Un selfie avec la personne la plus chic de la salle !',
    durationSeconds: 600,
  })
  await invitationFits('challenge and mission', [HD, XGA, SHORT])
  // Under a challenge and a mission the words give way, not the code: a phone still reads it from a
  // table. The floors are just under what the cell leaves (3.6 and 3.2 pixels a module).
  const codeReadable = async (label: string) => {
    for (const [size, floor] of [
      [HD, 3.4],
      [SHORT, 3],
    ] as const) {
      await projector.setViewportSize(size)
      for (const layout of ['mosaic', 'collage']) {
        await open(layout)
        await expect(projector.getByTestId('wall-invite')).toBeVisible()
        const at = `${label} ${layout} ${size.height}`
        expect(await pixelsPerModule(projector), at).toBeGreaterThan(floor)
      }
    }
  }
  await codeReadable('usual QR')
  // The same wall in German, whose words are longer, at both ends of the host's scale.
  const patch = async (data: object) => {
    const answer = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data,
    })
    expect(answer.ok()).toBe(true)
  }
  const removeMissions = async () => {
    const listed = await host.request.get(app.url(`/api/events/${event.slug}/missions`))
    const { items } = (await listed.json()) as { items: { id: string }[] }
    for (const { id } of items) {
      const gone = await host.request.delete(app.url(`/api/events/${event.slug}/missions/${id}`), {
        headers: await csrfHeaders(host.request, app),
      })
      expect(gone.ok()).toBe(true)
    }
  }
  await removeMissions()
  for (const prompt of [
    'Ein Gruppenfoto mit der ganzen Tischgesellschaft beim Essen',
    'Ein Foto mit dem Brautpaar auf der Tanzfläche heute',
  ])
    await hostSend(`/api/events/${event.slug}/missions`, { prompt, scope: 'guest' })
  await patch({ wallLanguage: 'de' })
  await invitationFits('German', [HD, XGA, SHORT], true)
  await scaleQr(1.5)
  await invitationFits('German, large QR', [HD, XGA, SHORT, SQUARER], true)
  // On a 1080p wall the mosaic's column, shorter under the banner, grows the code alone.
  await invitationFits('German, large QR', [FULL_HD], true, ['mosaic'])
  // A larger code asked for is never a smaller one drawn.
  await codeReadable('large QR')
  await patch({ wallLanguage: 'fr' })
  await scaleQr(1)

  // A paused wall says so top right: the banner leaves it its words, whatever their length, and
  // stays in the middle of the screen.
  const noticeKeptClear = async (width: number) => {
    const banner = projector.locator('[data-wall-challenge]')
    await projector.keyboard.press('Space')
    await expect(projector.getByText('Mur en pause')).toBeVisible()
    const notice = projector.locator('p[data-wall-keep-clear]').first()
    await notice.evaluate((p, words) => {
      if (p.lastChild !== null) p.lastChild.textContent = words
    }, LONGEST_NOTICE)
    expect(await spills(projector, '[data-wall-challenge]', 'p'), 'paused').toEqual([])
    const [a, b] = [await banner.boundingBox(), await notice.boundingBox()]
    expect((a?.x ?? 0) + (a?.width ?? 0), `notice ${width}`).toBeLessThanOrEqual(b?.x ?? 0)
    expect(Math.abs((a?.x ?? 0) + (a?.width ?? 0) / 2 - width / 2), 'centred').toBeLessThan(2)
  }
  for (const size of [HD, XGA]) {
    await projector.setViewportSize(size)
    await open('spotlight')
    const banner = projector.locator('[data-wall-challenge]')
    await expect(banner).toBeVisible()
    expect(await spills(projector, '[data-wall-challenge]', 'p'), `${size.width}`).toEqual([])
    const hidden = await banner.evaluate((node) => node.scrollHeight - node.clientHeight)
    expect(hidden, `${size.width}`).toBeLessThanOrEqual(1)
    const mission = '[data-testid="wall-mission-fold"], [data-wall-keep-clear]:has(ul, ol)'
    if ((await projector.locator(mission).count()) > 0)
      expect(await crosses(projector, '[data-wall-challenge]', mission), 'mission').toBe(false)
    await noticeKeptClear(size.width)
  }

  // With no mission nothing stands at the start: a notice alone keeps the banner off its words,
  // and the mosaic's tile, shorter under the banner, keeps a code to scan beside its words.
  await removeMissions()
  await invitationFits('challenge, no mission')
  await projector.setViewportSize(HD)
  await open('mosaic')
  const tile = projector.getByTestId('wall-invite')
  const qr = await tile.getByRole('img').boundingBox()
  const address = await tile.locator('p', { hasText: '127.0.0.1' }).boundingBox()
  expect(qr?.width ?? 0).toBeGreaterThanOrEqual(125)
  expect((qr?.x ?? 0) + (qr?.width ?? 0)).toBeLessThanOrEqual(address?.x ?? 0)
  await open('spotlight')
  await noticeKeptClear(HD.width)
  await projector.setViewportSize(FULL_HD)
  await open('spotlight')
  await noticeKeptClear(FULL_HD.width)

  // On a 4:3 screen under the banner the tile keeps no sentence: the banner says it already.
  await projector.setViewportSize(SQUARER)
  await open('mosaic')
  await expect(projector.getByTestId('wall-invite').getByRole('heading')).toBeHidden()

  // On a 1080p wall at the host's largest QR, the invitation's row grows and keeps its words.
  await scaleQr(1.5)
  await invitationFits('1080p, large QR', [FULL_HD])
  // The CI's faces are wider than Windows's: the same wall, in a wide one.
  await invitationFits('1080p, large QR, wide', [FULL_HD], true)
})

// Five prints on a 4:3 line left a few letters of each name: three hang there, five on a wide wall.
test('a 4:3 wall hangs fewer prints on the line, and writes each name in full', async ({
  app,
  surfaces,
}) => {
  // A dozen walls opened, one after the other.
  test.slow()
  const { host, projector } = surfaces
  const event = await app.seedEvent({ slug: 'petit-fil', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  for (const n of [0, 1, 2, 3]) await publish(surfaces, app, event.slug, event.joinCode, n)
  const settings = async (wall: object) => {
    const answer = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data: { wall },
    })
    expect(answer.ok()).toBe(true)
  }

  const prints = projector.locator('[data-wall-layout="clothesline"] [data-testid="wall-slide"]')
  // The sender's name: the print's last line while the time is not shown.
  const names = prints.locator('figcaption p:last-of-type')
  const open = async (size: { width: number; height: number }, count: number, wide: boolean) => {
    await projector.setViewportSize(size)
    await projector.goto(wallUrl(app, event.slug, { layout: 'clothesline', intervalMs: 0 }))
    await expect(prints, `${size.width}x${size.height}`).toHaveCount(count)
    if (wide) await projector.addStyleTag({ content: WIDE_FONT })
    await projector.evaluate(() => document.fonts.ready.then(() => undefined))
  }
  const cut = () =>
    names.evaluateAll((lines) =>
      lines.filter((line) => line.scrollHeight > line.clientHeight).map((line) => line.textContent),
    )

  await open(HD, 4, false)
  // At the usual code and at the host's largest, in the machine's face and in a wide one.
  for (const qrScale of [1, 1.5]) {
    await settings({ qrScale })
    for (const size of [XGA, SQUARER]) {
      for (const wide of [false, true]) {
        await open(size, 3, wide)
        const at = `${size.width} QR ${qrScale}${wide ? ' wide' : ''}`
        expect(await cut(), at).toEqual([])
        // In full, and not by being written too small: 18 px at 1024 wide.
        const smallest = await names.evaluateAll((lines) =>
          Math.min(...lines.map((line) => parseFloat(getComputedStyle(line).fontSize))),
        )
        expect(smallest, at).toBeGreaterThan(size.width * 0.0175)
        expect(await spills(projector, 'body', '[data-testid="wall-invite"]'), at).toEqual([])
      }
    }
  }

  // Leant as far as they go, towards each other, no print comes over its neighbour.
  await settings({ qrScale: 1 })
  await open(XGA, 3, false)
  for (const first of [-1, 1]) {
    const overlaps = await prints.evaluateAll((figures, side) => {
      const boxes = figures.map((figure, at) => {
        const sway = parseFloat(getComputedStyle(figure).getPropertyValue('--sway-angle'))
        // Half of the four degrees a print leans at most, and its swing.
        const degrees = (at % 2 === 0 ? side : -side) * (2 + sway)
        ;(figure as HTMLElement).style.animation = 'none'
        ;(figure as HTMLElement).style.transform = `rotate(${degrees}deg)`
        return figure.getBoundingClientRect()
      })
      return boxes.slice(1).filter((box, at) => box.left < (boxes[at]?.right ?? 0)).length
    }, first)
    expect(overlaps, `leant ${first}`).toBe(0)
  }

  // With the invitation away and a challenge up, the prints stop above the projector's margin.
  await settings({ qrVisible: false, showTime: true })
  const challenge = await host.request.post(app.url(`/api/events/${event.slug}/challenge`), {
    headers: await csrfHeaders(host.request, app),
    data: { prompt: 'Un selfie avec la personne la plus chic de la salle !', durationSeconds: 600 },
  })
  expect(challenge.ok()).toBe(true)
  for (const size of [XGA, SQUARER]) {
    await open(size, 3, true)
    await expect(projector.locator('[data-wall-challenge]')).toBeVisible()
    const lowest = await prints
      .locator('figcaption p')
      .evaluateAll((lines) => Math.max(...lines.map((line) => line.getBoundingClientRect().bottom)))
    // The wall's safe inset is 4 % of its width.
    expect(lowest, `${size.width}`).toBeLessThanOrEqual(size.height - size.width * 0.04)
  }
})

const LONG_BLOCK = 'Merci pour cette journée absolument magique. '.repeat(11).slice(0, 494)
const LETTER = [
  'Chers Camille et Sacha,',
  '',
  'Merci pour cette journée absolument magique, pour la cérémonie sous les arbres, le dîner et la danse jusqu’au matin.',
  '',
  'Nous vous souhaitons une très belle vie à deux, pleine de voyages et de rires.',
  '',
  'Avec toute notre affection,',
  'Jeanne et Paul',
].join('\n')

/** A few short lines: far under the length of a long block, as tall as one. */
const SHORT_LINES = [
  'Chers amis,',
  '',
  'Quelle fête !',
  'Quelle joie !',
  'Merci pour tout.',
  '',
  'Bises,',
  'Jeanne',
  'et Paul',
].join('\n')

/** The tallest a message gets: nine lines, up to the limit's length. */
const FULL_LETTER = [
  'Chers Camille et Sacha,',
  '',
  'Merci pour cette journée absolument magique, pour la cérémonie sous les arbres, le dîner, les discours, les chansons et la danse jusqu’au matin avec toute la famille réunie.',
  '',
  'Nous vous souhaitons une très belle vie à deux, pleine de voyages, de rires, de dimanches paresseux et de grandes tablées comme celle-ci, où personne ne veut partir.',
  '',
  'Avec toute notre affection et mille baisers,',
  'Jeanne, Paul,',
  'et les enfants',
].join('\n')

for (const [slug, text, wide] of [
  ['petit-livre', LONG_BLOCK, false],
  ['petite-lettre', LETTER, false],
  ['petites-lignes', SHORT_LINES, false],
  ['grande-lettre', FULL_LETTER, true],
] as const)
  test(`a guestbook message keeps its heading and signature on a small projector (${slug})`, async ({
    app,
    surfaces,
  }) => {
    const { host, projector, guest } = surfaces
    const event = await app.seedEvent({ slug, name: 'Camille & Sacha' })
    await signInAsHost(host, app)
    for (const n of [0, 1, 2]) await publish(surfaces, app, event.slug, event.joinCode, n)

    await guest.context().clearCookies()
    const written = await guest.request.post(app.url('/api/join'), {
      headers: await csrfHeaders(guest.request, app),
      data: { joinCode: event.joinCode, displayName: 'Grand-mère Jacqueline' },
    })
    expect(written.ok()).toBe(true)
    const message = await guest.request.post(app.url(`/api/events/${event.slug}/guestbook`), {
      headers: await csrfHeaders(guest.request, app),
      data: { text },
    })
    const { id } = (await message.json()) as { id: string }
    const shown = await host.request.patch(
      app.url(`/api/events/${event.slug}/guestbook/${id}/status`),
      { headers: await csrfHeaders(host.request, app), data: { decision: 'publish' } },
    )
    expect(shown.ok()).toBe(true)
    await projector.setViewportSize(HD)
    await openWallFrozen(projector, wallUrl(app, event.slug, { decor: 'off' }))
    const card = projector.locator('[data-wall-message]')
    if (wide) await projector.addStyleTag({ content: WIDE_FONT })
    await changeUntil(projector, 'the guestbook card', () => card.isVisible(), 10)
    expect(await spills(projector, 'body', '[data-wall-message] :is(p, figcaption)')).toEqual([])
  })

test('the sound button and the reveal screen stay clear on a small projector', async ({
  app,
  surfaces,
}) => {
  const { host, projector } = surfaces
  const event = await app.seedEvent({ slug: 'petit-jetable', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  const settings = async (data: object) => {
    const answer = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data,
    })
    expect(answer.ok()).toBe(true)
  }
  await settings({ wall: { soundEnabled: true, showTime: true } })
  // Both guests carry the longest name a guest may have, so every photograph on screen does.
  for (const n of [0, 1]) await publish(surfaces, app, event.slug, event.joinCode, n, LONGEST_NAME)
  await projector.setViewportSize(HD)

  // It stays inside its own photograph, in a split pane and on a print.
  for (const layout of ['split', 'clothesline']) {
    await projector.goto(wallUrl(app, event.slug, { layout, intervalMs: 0 }))
    await expect(projector.locator('figcaption', { hasText: LONGEST_NAME }).first()).toBeVisible()
    await projector.evaluate(() => document.fonts.ready.then(() => undefined))
    expect(await spills(projector, '[data-testid="wall-slide"]', 'figcaption p'), layout).toEqual(
      [],
    )
  }

  // The last wall is the clothesline: on a print the name takes a second line, sized to the screen.
  const mat = await projector
    .locator('figcaption p', { hasText: LONGEST_NAME })
    .first()
    .evaluate((name) => {
      const style = getComputedStyle(name)
      const size = parseFloat(style.fontSize)
      return { size, lines: name.clientHeight / parseFloat(style.lineHeight) }
    })
  expect(mat.lines).toBeGreaterThan(1.5)
  expect(mat.size).toBeLessThanOrEqual(HD.height * 0.027)

  // On a 1080p wall a print keeps its one line: the string of prints stays where it was.
  await projector.setViewportSize(FULL_HD)
  const lines = await projector
    .locator('figcaption p', { hasText: LONGEST_NAME })
    .first()
    .evaluate((name) => name.clientHeight / parseFloat(getComputedStyle(name).lineHeight))
  expect(lines).toBeLessThan(1.5)
  await projector.setViewportSize(HD)

  // While the sound button is up, no caption is under it.
  for (const layout of ['spotlight', 'mosaic']) {
    await projector.goto(wallUrl(app, event.slug, { layout, intervalMs: 0 }))
    await expect(projector.locator('figcaption').first()).toBeVisible()
    await projector.mouse.move(300, 300)
    const button = projector.getByRole('button', { name: 'Activer le son sur cet écran' })
    await expect(button).toBeVisible()
    const covered = await button.evaluate((node) => {
      const a = node.getBoundingClientRect()
      return [...document.querySelectorAll('figcaption')].filter((caption) => {
        const b = caption.getBoundingClientRect()
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
      }).length
    })
    expect(covered, layout).toBe(0)
  }

  // With a mission the mosaic's bottom-start cell is the third photograph, and it moves aside too.
  const mission = await host.request.post(app.url(`/api/events/${event.slug}/missions`), {
    headers: await csrfHeaders(host.request, app),
    data: { prompt: 'Une photo sur la piste de danse', scope: 'guest' },
  })
  expect(mission.ok()).toBe(true)
  for (const n of [2, 3]) await publish(surfaces, app, event.slug, event.joinCode, n, LONGEST_NAME)
  await projector.goto(wallUrl(app, event.slug, { layout: 'mosaic', intervalMs: 0 }))
  await expect(projector.locator('figcaption')).toHaveCount(4)
  await projector.mouse.move(300, 300)
  const sound = projector.getByRole('button', { name: 'Activer le son sur cet écran' })
  await expect(sound).toBeVisible()
  const soundBox = await sound.boundingBox()
  for (const caption of await projector.locator('figcaption').all()) {
    const box = await caption.boundingBox()
    if (soundBox === null || box === null) throw new Error('no box')
    expect(
      soundBox.x < box.x + box.width &&
        box.x < soundBox.x + soundBox.width &&
        soundBox.y < box.y + box.height &&
        box.y < soundBox.y + soundBox.height,
    ).toBe(false)
  }
})

// Disposable camera, waiting: the whole column is inside the projector's safe area, with a reveal by
// hand or at an hour, before and after the first photograph, and in a wider face than this box's.
test('the reveal waiting screen stays inside a small projector', async ({ app, surfaces }) => {
  const { host, projector } = surfaces
  const event = await app.seedEvent({ slug: 'petite-attente', name: 'Camille & Sacha' })
  await signInAsHost(host, app)
  const reveal = async (at: string | null) => {
    const answer = await host.request.patch(app.url(`/api/events/${event.slug}/settings`), {
      headers: await csrfHeaders(host.request, app),
      data: { reveal: { enabled: true, at } },
    })
    expect(answer.ok()).toBe(true)
  }
  const fits = async (label: string) => {
    for (const size of [HD, XGA])
      for (const wide of [false, true]) {
        await projector.setViewportSize(size)
        await projector.goto(wallUrl(app, event.slug))
        const side = projector.getByTestId('wall-join').locator('..')
        await expect(side).toBeVisible()
        if (wide) await projector.addStyleTag({ content: WIDE_FONT })
        await side
          .locator('p', { hasText: '127.0.0.1' })
          .evaluate((line) => (line.textContent = 'ou tapez le code sur photos.mariage-camille.fr'))
        await projector.evaluate(() => document.fonts.ready.then(() => undefined))
        const box = await side.boundingBox()
        const safe = size.width * 0.04
        const where = `${label} ${size.width}${wide ? ' wide' : ''}`
        expect(box?.y ?? 0, where).toBeGreaterThanOrEqual(safe - 1)
        expect((box?.y ?? 0) + (box?.height ?? 0), where).toBeLessThanOrEqual(
          size.height - safe + 1,
        )
      }
  }
  const nextWeek = new Date(Date.now() + 7 * 24 * 3_600_000).toISOString()
  await reveal(nextWeek)
  await fits('dated, no photo')
  await publish(surfaces, app, event.slug, event.joinCode, 0)
  await fits('dated')
  await reveal(null)
  await fits('by hand')
})
