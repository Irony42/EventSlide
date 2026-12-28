import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStreamHub, streamRoutes, type StreamHub } from '../routes/streamRoutes'
import { COALESCE_MS } from './guestFeedStream'
import {
  buildHarness,
  buildTestWorld,
  type Harness,
  type TestWorld,
} from '../testing/middlewareHarness'
import { SseSink, asResponse } from '../testing/sseSink'
import { AT, aGuest, anEvent } from '../../../application/testing/builders'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { GUEST_COOKIE } from '../middleware/authz'
import { DomainError } from '../../../domain/shared/errors'
import type { DomainEvent } from '../../../application/ports/eventBus'

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
const HOUR = 3_600_000

const moderated = (eventId = WEDDING): DomainEvent => ({
  type: 'photo.moderated',
  eventId: asEventId(eventId),
  photoId: asPhotoId('photo-1'),
  status: 'published',
})
const uploaded = (): DomainEvent => ({
  type: 'photo.uploaded',
  eventId: asEventId(WEDDING),
  photoId: asPhotoId('photo-1'),
})
const settingsChanged = (): DomainEvent => ({
  type: 'event.settingsChanged',
  eventId: asEventId(WEDDING),
})
const heldAt = (at: Date) => ({ reveal: { enabled: true, at } })

const changes = (sink: SseSink): number => (sink.text.match(/event: change/g) ?? []).length

describe('the guest feed stream (channel)', () => {
  let hub: StreamHub
  let world: TestWorld

  beforeEach(() => {
    hub = createStreamHub()
    world = buildTestWorld()
    world.events.seed(anEvent({ id: WEDDING, slug: 'mariage' }))
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const open = (lastEventId?: string, eventId = WEDDING): SseSink => {
    const sink = new SseSink()
    const opened = hub.openGuestStream({
      deps: world.deps,
      logger: world.deps.logger,
      eventId: asEventId(eventId),
      lastEventId,
      res: asResponse(sink),
    })
    if (!opened.ok) throw new Error('refused')
    return sink
  }
  const settle = (ms = COALESCE_MS) => vi.advanceTimersByTimeAsync(ms)

  /** Sets the reveal hour of the evening (the entity does not judge it; the use case does). */
  const holdTheEvening = async (at: Date): Promise<void> => {
    const event = await world.events.findById(asEventId(WEDDING))
    if (event === null) throw new Error('fixture missing')
    const settings = event.settings.with(heldAt(at))
    if (!settings.ok) throw new Error('fixture rejected')
    const next = event.withSettings(settings.value)
    if (!next.ok) throw new Error('fixture rejected')
    await world.events.save(next.value)
  }

  it('the frame is feed.changed and carries nothing else', async () => {
    const sink = open()
    world.bus.publish(moderated())
    await settle()

    expect(sink.text).toMatch(/id: \d+\nevent: change\ndata: \{"type":"feed.changed"\}\n\n/)
    expect(sink.text).not.toContain('photo')
    expect(sink.text).not.toContain('moderated')
  })

  it('a bus burst of twelve photo.moderated within the window gives one frame', async () => {
    const sink = open()
    for (let i = 0; i < 12; i += 1) world.bus.publish(moderated())
    await settle()

    expect(changes(sink)).toBe(1)
  })

  it('a second window gives a second frame (the coalescing window resets)', async () => {
    const sink = open()
    world.bus.publish(moderated())
    await settle()
    world.bus.publish(moderated())
    await settle()

    expect(changes(sink)).toBe(2)
  })

  it('a fact that follows a flush waits a window of its own, not what is left of the previous one', async () => {
    const sink = open()
    world.bus.publish(moderated())
    await settle(100)
    world.bus.publish(moderated())
    await settle(COALESCE_MS - 100)
    expect(changes(sink)).toBe(1)

    world.bus.publish(moderated())
    await settle(COALESCE_MS - 1)
    expect(changes(sink)).toBe(1)
    await settle(1)
    expect(changes(sink)).toBe(2)
  })

  it('a settings fact alone goes out once the evening is open, under its own id', async () => {
    const sink = open()
    world.bus.publish(moderated())
    world.bus.publish(settingsChanged())
    await settle()
    world.bus.publish(settingsChanged())
    await settle()

    const ids = [...sink.text.matchAll(/^id: (\d+)$/gm)].map(([, id]) => Number(id))
    expect(ids).toEqual([2, 3])
  })

  it('holds the frame back for the whole window, not less', async () => {
    const sink = open()
    world.bus.publish(moderated())
    await settle(COALESCE_MS - 1)
    expect(changes(sink)).toBe(0)

    await settle(1)
    expect(changes(sink)).toBe(1)
  })

  it('photo.uploaded alone never reaches a guest', async () => {
    const sink = open()
    world.bus.publish(uploaded())
    world.bus.publish({
      type: 'reaction.added',
      eventId: asEventId(WEDDING),
      photoId: asPhotoId('p'),
      kind: 'love',
    })
    await settle(2_000)

    expect(changes(sink)).toBe(0)
  })

  it('reveal gate: before the hour photo facts reach no guest, not even a frame, and the replay ring stays empty', async () => {
    await holdTheEvening(new Date(AT.getTime() + HOUR))
    const sink = open()
    world.bus.publish(moderated())
    world.bus.publish({
      type: 'photo.deleted',
      eventId: asEventId(WEDDING),
      photoId: asPhotoId('p'),
    })
    await settle(2_000)
    expect(changes(sink)).toBe(0)

    const reconnecting = open('0')
    expect(changes(reconnecting)).toBe(0)
  })

  it('reveal gate: after the hour the frame goes out', async () => {
    await holdTheEvening(new Date(AT.getTime() + HOUR))
    const sink = open()
    world.clock.advance(HOUR)
    world.bus.publish(moderated())
    await settle()

    expect(changes(sink)).toBe(1)
  })

  it('a host moving the hour is honoured at the next flush: nothing is cached', async () => {
    await holdTheEvening(new Date(AT.getTime() + HOUR))
    const sink = open()
    world.bus.publish(moderated())
    await settle()
    expect(changes(sink)).toBe(0)

    await holdTheEvening(new Date(AT.getTime() - HOUR))
    world.bus.publish(moderated())
    await settle()
    expect(changes(sink)).toBe(1)

    await holdTheEvening(new Date(AT.getTime() + 2 * HOUR))
    world.bus.publish(moderated())
    await settle()
    expect(changes(sink)).toBe(1)
  })

  it('event.settingsChanged passes while gated', async () => {
    await holdTheEvening(new Date(AT.getTime() + HOUR))
    const sink = open()
    world.bus.publish(settingsChanged())
    await settle()

    expect(changes(sink)).toBe(1)
  })

  it('while gated a photo fact in the same window as a settings fact adds nothing to the frame id', async () => {
    await holdTheEvening(new Date(AT.getTime() + HOUR))
    const sink = open()
    world.bus.publish(settingsChanged())
    world.bus.publish(moderated())
    await settle()

    const ids = [...sink.text.matchAll(/^id: (\d+)$/gm)].map(([, id]) => Number(id))
    expect(ids).toEqual([1])
  })

  it('a gated flush with a failing read keeps nothing out and tries again', async () => {
    await holdTheEvening(new Date(AT.getTime() + HOUR))
    const sink = open()
    const read = vi.spyOn(world.events, 'findById').mockRejectedValueOnce(new Error('db busy'))
    world.bus.publish(moderated())
    await settle()
    expect(changes(sink)).toBe(0)

    read.mockRestore()
    await holdTheEvening(new Date(AT.getTime() - HOUR))
    await settle(1_000)
    expect(changes(sink)).toBe(1)
  })

  it('Last-Event-ID replays only allowed frames, once, under the newest id', async () => {
    const first = open()
    world.bus.publish(moderated())
    await settle()
    world.bus.publish(uploaded())
    world.bus.publish(moderated())
    await settle()
    expect(changes(first)).toBe(2)

    const back = open('0')
    expect(changes(back)).toBe(1)
    expect(back.text).toMatch(/^id: 3\n/)

    const upToDate = open('3')
    expect(changes(upToDate)).toBe(0)
  })

  it('N guest connections hold one bus subscription', () => {
    for (let i = 0; i < 25; i += 1) open()

    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(1)
  })

  it('every connection of the event gets the frame, no other event does', async () => {
    world.events.seed(anEvent({ id: GALA, slug: 'gala', joinCode: 'B4N9PT' }))
    const a = open()
    const b = open()
    const other = open(undefined, GALA)
    world.bus.publish(moderated())
    await settle()

    expect([changes(a), changes(b), changes(other)]).toEqual([1, 1, 0])
  })

  it('the channel and the bus subscription are released with the last connection', async () => {
    const a = open()
    const b = open()
    a.end()
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(1)
    b.end()
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)

    // a pending flush of a dead channel writes nothing and a new one starts clean
    const c = open()
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(1)
    expect(changes(c)).toBe(0)
  })

  it('refuses the connection past the per-event ceiling and writes nothing', () => {
    const small = createStreamHub({ guestStreamsPerEvent: 2 })
    const sinks = [new SseSink(), new SseSink(), new SseSink()]
    const results = sinks.map((sink) =>
      small.openGuestStream({
        deps: world.deps,
        logger: world.deps.logger,
        eventId: asEventId(WEDDING),
        lastEventId: undefined,
        res: asResponse(sink),
      }),
    )

    expect(results.map((r) => r.ok)).toEqual([true, true, false])
    expect(sinks[2]?.status).toBe(0)
    expect(sinks[2]?.frames).toEqual([])
  })

  it('joins nothing for a phone that hung up before the handler ran, and leaks no subscription', () => {
    const gone = new SseSink()
    gone.destroyed = true
    const opened = hub.openGuestStream({
      deps: world.deps,
      logger: world.deps.logger,
      eventId: asEventId(WEDDING),
      lastEventId: undefined,
      res: asResponse(gone),
    })

    expect(opened.ok).toBe(true)
    expect(gone.status).toBe(0)
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
  })

  it('does not write to a connection whose socket was destroyed but never closed', async () => {
    const live = open()
    const dying = open()
    dying.destroyed = true
    world.bus.publish(moderated())
    await settle()

    expect(changes(live)).toBe(1)
    expect(changes(dying)).toBe(0)
  })

  it('answers the first refusal of the bus without writing a header', () => {
    const refusing = buildTestWorld()
    refusing.events.seed(anEvent({ id: WEDDING }))
    vi.spyOn(refusing.bus, 'subscribe').mockReturnValue({
      ok: false,
      error: DomainError.unexpected('service.notReady'),
    })
    const sink = new SseSink()
    const opened = hub.openGuestStream({
      deps: refusing.deps,
      logger: refusing.deps.logger,
      eventId: asEventId(WEDDING),
      lastEventId: undefined,
      res: asResponse(sink),
    })

    expect(opened.ok).toBe(false)
    expect(sink.status).toBe(0)
  })

  it('the beat ends the stream of an archived event with retry 60000', async () => {
    const sink = open()
    await settle(15_000)
    expect(sink.text).toContain('event: ping')
    expect(sink.writableEnded).toBe(false)

    const event = await world.events.findById(asEventId(WEDDING))
    const archived = event?.archive(AT)
    if (archived === undefined || !archived.ok) throw new Error('fixture rejected')
    await world.events.save(archived.value)
    const before = sink.frames.length
    await settle(15_000)

    expect(sink.writableEnded).toBe(true)
    expect(sink.frames.slice(before).join('')).toBe('retry: 60000\n\n')
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
  })

  it('one beat, one check of the event, however many phones', async () => {
    for (let i = 0; i < 10; i += 1) open()
    const read = vi.spyOn(world.events, 'findById')
    await settle(15_000)

    expect(read).toHaveBeenCalledTimes(1)
  })

  it('a failing check at the beat leaves the room connected', async () => {
    const sink = open()
    vi.spyOn(world.events, 'findById').mockRejectedValueOnce(new Error('db busy'))
    await settle(15_000)

    expect(sink.writableEnded).toBe(false)
    expect(sink.text).toContain('event: ping')
  })

  it.each(['abc', '-3', ''])(
    'reads a Last-Event-ID that is not a cursor (%j) as no cursor at all',
    async (cursor) => {
      const first = open()
      world.bus.publish(moderated())
      await settle()
      expect(changes(first)).toBe(1)

      expect(changes(open(cursor))).toBe(1)
    },
  )

  it('keeps a ring of 64 frames and replays the newest one', async () => {
    open()
    for (let i = 0; i < 70; i += 1) {
      world.bus.publish(moderated())
      await settle()
    }

    const back = open('0')
    expect(changes(back)).toBe(1)
    expect(back.text).toMatch(/^id: 70\n/)
  })

  it('writes nothing for an event the operator took down, at the flush and at the beat', async () => {
    const sink = open()
    await world.events.setTakenDown(asEventId(WEDDING), AT)
    world.bus.publish(moderated())
    await settle()
    expect(changes(sink)).toBe(0)

    await settle(15_000)
    expect(sink.writableEnded).toBe(true)
    expect(sink.text).toContain('retry: 60000')
  })

  it('an event that is gone ends the stream at the beat', async () => {
    const sink = open()
    await world.events.delete(asEventId(WEDDING))
    await settle(15_000)

    expect(sink.writableEnded).toBe(true)
  })

  it('serves the stream of a draft while a rehearsal is open, and ends it when none is', async () => {
    const draft = anEvent({
      id: 'draft-id',
      slug: 'brouillon',
      status: 'draft',
      joinCode: 'Z9Z9Z8',
    })
    world.events.seed(draft)
    world.preparation.withEvents(asEventId('draft-id'))
    await world.preparation.startTestSession(
      asEventId('draft-id'),
      'digest',
      new Date(AT.getTime() + 20 * 60_000),
    )
    const sink = open(undefined, 'draft-id')
    await settle(15_000)
    expect(sink.writableEnded).toBe(false)

    world.clock.advance(30 * 60_000)
    await settle(15_000)
    expect(sink.writableEnded).toBe(true)
  })

  it('a read that fails with something that is not an Error is retried all the same', async () => {
    const sink = open()
    vi.spyOn(world.events, 'findById').mockRejectedValueOnce('db busy')
    world.bus.publish(moderated())
    await settle()
    await settle(1_000)

    expect(changes(sink)).toBe(1)
  })

  it('a failing check at the beat that is not an Error leaves the room connected', async () => {
    const sink = open()
    vi.spyOn(world.events, 'findById').mockRejectedValueOnce('db busy')
    await settle(15_000)

    expect(sink.writableEnded).toBe(false)
  })

  it('writes nothing when the last phone left while a flush was waiting', async () => {
    const gone = open()
    world.bus.publish(moderated())
    gone.end()
    await settle(2_000)

    const next = open()
    await settle(2_000)
    expect(changes(next)).toBe(0)
    expect(changes(gone)).toBe(0)
  })

  it('a connection that errors then closes is released once', () => {
    const a = open()
    const b = open()
    a.emit('error', 'boom')
    a.emit('error', new Error('boom'))
    a.end()

    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(1)
    b.end()
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
  })

  it('a flush that finds its channel gone does nothing', async () => {
    const sink = open()
    const event = await world.events.findById(asEventId(WEDDING))
    let answer: (value: typeof event) => void = () => undefined
    vi.spyOn(world.events, 'findById').mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    )
    world.bus.publish(moderated())
    // the flush starts, its read is in the air, and the last phone leaves before it answers
    await vi.advanceTimersByTimeAsync(COALESCE_MS)
    sink.end()
    answer(event)
    await settle(1_000)

    expect(changes(sink)).toBe(0)
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
  })

  it('a beat whose check was in the air when the last phone left writes nothing', async () => {
    const sink = open()
    const event = await world.events.findById(asEventId(WEDDING))
    let answer: (value: typeof event) => void = () => undefined
    vi.spyOn(world.events, 'findById').mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    )
    await vi.advanceTimersByTimeAsync(15_000)
    sink.end()
    answer(event)
    await settle(1)

    expect(sink.text).not.toContain('event: ping')
  })

  it('drain ends guest streams with a retry of two seconds', () => {
    const sink = open()
    hub.drain()

    expect(sink.writableEnded).toBe(true)
    expect(sink.text).toContain('retry: 2000')
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
  })

  it('writes the headers the proxies need, and flushes them', () => {
    const sink = open()

    expect(sink.status).toBe(200)
    expect(sink.sentHeaders['X-Accel-Buffering']).toBe('no')
    expect(sink.sentHeaders['Content-Type']).toContain('text/event-stream')
    expect(sink.headersFlushed).toBe(true)
  })
})

interface Stream {
  readonly frames: string[]
  readonly statusCode: number
  readonly headers: http.IncomingHttpHeaders
  close(): void
}

const openOnWire = (
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<Stream> =>
  new Promise((resolve, reject) => {
    const request = http.get({ port, path, headers }, (response) => {
      const frames: string[] = []
      response.setEncoding('utf8')
      const settle = (): void =>
        resolve({
          frames,
          statusCode: response.statusCode ?? 0,
          headers: response.headers,
          close: () => {
            request.destroy()
            response.destroy()
          },
        })
      response.on('data', (chunk: string) => {
        frames.push(chunk)
        // A served stream stays open: it is ready once its first comment frame has arrived.
        if (response.statusCode === 200 && frames.join('').includes(': connected')) settle()
      })
      response.on('error', () => undefined)
      // A refused request carries a JSON body and ends.
      response.on('end', settle)
    })
    request.on('error', reject)
  })

describe('the guest feed stream (route)', () => {
  let hub: StreamHub
  let subject: Harness
  let server: http.Server
  let port: number
  const streams: Stream[] = []

  beforeEach(async () => {
    hub = createStreamHub()
    subject = buildHarness({
      routes: (app, deps) => {
        app.use('/api', streamRoutes(deps, hub))
      },
    })
    subject.events.seed(
      anEvent({ id: WEDDING, slug: 'mariage', joinCode: 'H7K2QM' }),
      anEvent({ id: GALA, slug: 'gala', joinCode: 'B4N9PT' }),
    )
    subject.guests.seed(
      aGuest({ id: 'lea', eventId: WEDDING }),
      aGuest({ id: 'max', eventId: WEDDING }),
      aGuest({ id: 'revoked', eventId: WEDDING, revokedAt: AT }),
      aGuest({ id: 'gala-guest', eventId: GALA }),
    )
    server = http.createServer(subject.app)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })
  afterEach(async () => {
    for (const stream of streams.splice(0)) stream.close()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  const cookieOf = (eventId: string, guest: string): Record<string, string> => ({
    Cookie: `${GUEST_COOKIE}=${subject.issueGuestToken(eventId, guest)}`,
  })
  const open = async (
    slug: string,
    headers: Record<string, string> = {},
    address = '203.0.113.7',
  ): Promise<Stream> => {
    const stream = await openOnWire(port, `/api/events/${slug}/feed/stream`, {
      'X-Forwarded-For': address,
      ...headers,
    })
    streams.push(stream)
    return stream
  }

  it('a guest stream needs a guest cookie', async () => {
    expect((await open('mariage')).statusCode).toBe(401)
    expect((await open('mariage', cookieOf(WEDDING, 'lea'))).statusCode).toBe(200)
  })

  it('refuses a revoked guest with 403', async () => {
    const refused = await open('mariage', cookieOf(WEDDING, 'revoked'))

    expect(refused.statusCode).toBe(403)
  })

  it('a stream of another event’s guest is refused (tenant isolation)', async () => {
    const crossed = await open('mariage', cookieOf(GALA, 'gala-guest'))

    expect(crossed.statusCode).toBe(404)
    expect(crossed.frames.join('')).not.toContain(': connected')
  })

  it('refuses an archived event like an unknown one', async () => {
    const event = await subject.events.findById(asEventId(WEDDING))
    const archived = event?.archive(AT)
    if (archived === undefined || !archived.ok) throw new Error('fixture rejected')
    await subject.events.save(archived.value)

    expect((await open('mariage', cookieOf(WEDDING, 'lea'))).statusCode).toBe(404)
  })

  it('answers with the stream headers and an immediate comment frame', async () => {
    const stream = await open('mariage', cookieOf(WEDDING, 'lea'))

    expect(stream.headers['content-type']).toContain('text/event-stream')
    expect(stream.headers['x-accel-buffering']).toBe('no')
    expect(stream.frames.join('')).toContain(': connected')
  })

  it('per-guest cap: the third connection of one guest is 429 with Retry-After 30', async () => {
    const cookie = cookieOf(WEDDING, 'lea')
    await open('mariage', cookie)
    await open('mariage', cookie)

    const third = await open('mariage', cookie)

    expect(third.statusCode).toBe(429)
    expect(third.headers['retry-after']).toBe('30')
  })

  it('the projector’s stream is not refused when thirty guests share one address', async () => {
    const guests = Array.from({ length: 30 }, (_, i) => `g${i}`)
    subject.guests.seed(...guests.map((id) => aGuest({ id, eventId: WEDDING })))
    for (const id of guests) {
      expect((await open('mariage', cookieOf(WEDDING, id))).statusCode).toBe(200)
    }
    // the wall of the same address, whose per-address cap is its own
    const wall = await openOnWire(port, '/api/events/mariage/stream', {
      'X-Forwarded-For': '203.0.113.7',
    })
    streams.push(wall)

    expect(wall.statusCode).toBe(200)
  })

  it('one bus subscription serves every guest of the event on the wire', async () => {
    await open('mariage', cookieOf(WEDDING, 'lea'))
    await open('mariage', cookieOf(WEDDING, 'max'))

    expect(subject.bus.subscriberCount(asEventId(WEDDING))).toBe(1)
  })

  it('writes the frame to a real socket', async () => {
    const stream = await open('mariage', cookieOf(WEDDING, 'lea'))
    subject.bus.publish(moderated())

    await vi.waitFor(() => expect(stream.frames.join('')).toContain('"type":"feed.changed"'), {
      timeout: 5_000,
    })
  })
})
