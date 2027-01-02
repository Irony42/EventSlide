import http from 'node:http'
import type { Request } from 'express'
import type { AddressInfo } from 'node:net'
import supertest from '../testing/request'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStreamHub, streamHandler, streamRoutes, type StreamHub } from './streamRoutes'
import {
  buildHarness,
  buildTestWorld,
  signInAs,
  type Harness,
  type TestWorld,
} from '../testing/middlewareHarness'
import { SseSink, asResponse } from '../testing/sseSink'
import { buildServerHarness } from '../testing/serverHarness'
import { Event } from '../../../domain/events/event'
import { AT, aClient, aUser, anEvent } from '../../../application/testing/builders'
import { asClientId, asEventId, asGuestId, asPhotoId, asUserId } from '../../../domain/shared/ids'
import { DomainError } from '../../../domain/shared/errors'
import { err } from '../../../domain/shared/result'
import type { DomainEvent, EventBus } from '../../../application/ports/eventBus'

const WEDDING = 'wedding-id'
const GALA = 'gala-id'
const HOST = 'host-id'

/**
 * SSE needs a real socket: supertest buffers a response and resolves when it ends, and
 * this response never ends. So the harness app is put behind an actual listener and the
 * frames are read off the wire as they arrive.
 */
interface Stream {
  readonly frames: string[]
  waitFor(predicate: (text: string) => boolean, label: string): Promise<void>
  readonly statusCode: number
  readonly headers: http.IncomingHttpHeaders
  close(): void
}

const openStream = (
  port: number,
  path: string,
  headers: Record<string, string> = {},
): Promise<Stream> =>
  new Promise((resolve, reject) => {
    const request = http.get({ port, path, headers }, (response) => {
      const frames: string[] = []
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => frames.push(chunk))
      response.on('error', reject)

      resolve({
        frames,
        statusCode: response.statusCode ?? 0,
        headers: response.headers,
        waitFor: (predicate, label) =>
          new Promise((settle, fail) => {
            const check = (): boolean => predicate(frames.join(''))
            if (check()) {
              settle()
              return
            }
            const timer = setTimeout(() => {
              response.off('data', onData)
              fail(new Error(`timed out waiting for ${label}; saw: ${JSON.stringify(frames)}`))
            }, 3_000)
            const onData = (): void => {
              if (!check()) return
              clearTimeout(timer)
              response.off('data', onData)
              settle()
            }
            response.on('data', onData)
          }),
        close: () => {
          request.destroy()
          response.destroy()
        },
      })
    })
    request.on('error', reject)
  })

/**
 * A signal of another kind than `photoPublished`, sent last and waited for: once it has come in,
 * a `photo.moderated` that was going to arrive would already have. It is the positive event after
 * the negative one, in place of a sleep that passes just as well when delivery is merely slow.
 */
const guestbookChanged = (eventId: string): DomainEvent => ({
  type: 'guestbook.changed',
  eventId: asEventId(eventId),
})

const hasGuestbookSignal = (text: string): boolean => text.includes('guestbook.changed')

const photoPublished = (eventId: string): DomainEvent => ({
  type: 'photo.moderated',
  eventId: asEventId(eventId),
  photoId: asPhotoId('photo-1'),
  status: 'published',
})

/**
 * A bus with no room left, which is what the two-hundred-and-first connection to an
 * event meets.
 *
 * A fake rather than two hundred real sockets: *when* the in-memory adapter refuses is
 * its own rule and has its own tests in `src/infrastructure/realtime/`. What only this
 * ring can answer is what the route does with a refusal — and the answer has to be
 * visible on the wire, because the defect it replaces was invisible there.
 */
const busAtCapacity = (): EventBus => ({
  publish: () => {},
  subscribe: () => err(DomainError.unexpected('service.notReady')),
  // The clip worker's channel. Uncapped, and beside the point of this double.
  subscribeAll: () => () => {},
})

/** Every `id:` a client was sent, in order. */
const idsIn = (stream: Stream): string[] =>
  [...stream.frames.join('').matchAll(/^id: (\d+)$/gm)].map(([, id]) => id ?? '')

describe('streamRoutes', () => {
  let hub: StreamHub
  let subject: Harness
  let server: http.Server
  let port: number
  const streams: Stream[] = []

  beforeEach(async () => {
    hub = createStreamHub()
    subject = buildHarness({
      routes: (app, deps) => {
        app.post('/sign-in', signInAs({ userId: HOST, email: 'host@example.com' }))
        app.use('/api', streamRoutes(deps, hub))
      },
    })
    subject.events.seed(
      anEvent({ id: WEDDING, slug: 'mariage', status: 'live', joinCode: 'H7K2QM' }),
      anEvent({ id: GALA, slug: 'gala', status: 'live', joinCode: 'B4N9PT' }),
    )
    subject.memberships.seed({
      eventId: asEventId(WEDDING),
      userId: asUserId(HOST),
      role: 'owner',
      grantedAt: AT,
    })

    server = http.createServer(subject.app)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    port = (server.address() as AddressInfo).port
  })

  afterEach(async () => {
    for (const stream of streams.splice(0)) stream.close()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  const open = async (path: string, headers?: Record<string, string>): Promise<Stream> => {
    const stream = await openStream(port, path, headers)
    streams.push(stream)
    return stream
  }

  it('sets the headers that stop a proxy buffering the stream', async () => {
    // Without these the wall looks frozen while photos are in fact arriving, because
    // nginx buffers a proxied response by default.
    const stream = await open('/api/events/mariage/stream')

    expect(stream.statusCode).toBe(200)
    expect(stream.headers['content-type']).toContain('text/event-stream')
    expect(stream.headers['cache-control']).toContain('no-transform')
    expect(stream.headers['x-accel-buffering']).toBe('no')
  })

  it('sends a comment frame immediately, before any photo exists', async () => {
    const stream = await open('/api/events/mariage/stream')

    await stream.waitFor((text) => text.includes(': connected'), 'the initial comment frame')
  })

  it('delivers a signal when something changes in that event', async () => {
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')

    subject.deps.bus.publish(photoPublished(WEDDING))

    await stream.waitFor((text) => text.includes('event: change'), 'a change signal')
    expect(stream.frames.join('')).toContain('"type":"photo.moderated"')
  })

  it('tells the public channel that a photo was moderated, and nothing about which one', async () => {
    // The ground for an exemption written down elsewhere, so it is asserted here rather
    // than asserted nowhere.
    //
    // `siteOperatorScope.test.ts` lets `GET /events/:eventSlug/stream` out of its sweep
    // on the reasoning that the box's operator reaching it learns only what anybody
    // holding the slug learns. That is true of the *channel* — `streamRoutes` mounts one
    // `streamHandler` behind both routes and `openStream` subscribes with no filter, so
    // this public channel really does carry the moderator channel's frames, moderation
    // decisions included — and it is the payload that keeps it harmless: a type, and not
    // one identifier. Widening `writeSignal` to carry the photo id would turn a signal
    // that something changed into a live feed of which of the couple's photographs were
    // refused and when, readable by any guest who scanned the QR code. That change would
    // be one line and would look like a client convenience, so it fails here.
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')

    subject.deps.bus.publish(photoPublished(WEDDING))
    await stream.waitFor((text) => text.includes('event: change'), 'a change signal')

    const data = [...stream.frames.join('').matchAll(/^data: (.*)$/gm)].map(([, line]) => line)
    expect(data).toContain('{"type":"photo.moderated"}')
    expect(stream.frames.join('')).not.toContain('photo-1')
  })

  it('never relays the highlight reel to a browser: the guests share this channel (spec 08)', async () => {
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')

    subject.deps.bus.publish({ type: 'reel.queued', eventId: asEventId(WEDDING) })
    subject.deps.bus.publish({
      type: 'reel.failed',
      eventId: asEventId(WEDDING),
      code: 'reel.renderFailed',
    })
    subject.deps.bus.publish(photoPublished(WEDDING))
    await stream.waitFor((text) => text.includes('event: change'), 'a change signal')

    const frames = stream.frames.join('')
    expect(frames).not.toContain('reel')
    expect(frames).toContain('"type":"photo.moderated"')
  })

  it('carries an id on every frame, so a reconnect can resume', async () => {
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')

    subject.deps.bus.publish(photoPublished(WEDDING))

    await stream.waitFor((text) => text.includes('id: 1'), 'the first frame id')
  })

  it('never delivers another event’s activity', async () => {
    // 1.0 had one global emitter and every listener filtered by party name inside its
    // own callback, so this isolation was a comparison someone had to remember.
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')

    subject.deps.bus.publish(photoPublished(GALA))
    // A signal for this event, sent after the foreign one: see `guestbookChanged`.
    subject.deps.bus.publish(guestbookChanged(WEDDING))
    await stream.waitFor(hasGuestbookSignal, 'the event’s own signal')

    expect(stream.frames.join('')).not.toContain('photo.moderated')
  })

  it('gives two clients of one event the same id for one change', async () => {
    // The id was minted inside each subscriber's callback, so one photo became id 1 for
    // the projector and id 1 for the console — two private id spaces wearing the same
    // numbers, and a sixty-four entry replay ring consumed once per connected screen.
    // With six screens the real replay window was ten signals.
    const projector = await open('/api/events/mariage/stream')
    await projector.waitFor((text) => text.includes(': connected'), 'the projector')
    const moderator = await open('/api/events/mariage/stream')
    await moderator.waitFor((text) => text.includes(': connected'), 'the console')

    subject.deps.bus.publish(photoPublished(WEDDING))
    subject.deps.bus.publish(photoPublished(WEDDING))

    await projector.waitFor((text) => text.includes('id: 2'), 'the projector’s second signal')
    await moderator.waitFor((text) => text.includes('id: 2'), 'the console’s second signal')
    // Two changes, two ids, the same two for both — not one each.
    expect(idsIn(projector)).toEqual(['1', '2'])
    expect(idsIn(moderator)).toEqual(['1', '2'])
  })

  it('records one replay entry per change, not one per connected client', async () => {
    // The other half of the same defect, and the expensive half: the entry was appended
    // from inside each subscriber's callback, so the sixty-four entry ring was consumed
    // once per screen. A projector, two consoles and three phones turned a replay window
    // of sixty-four signals into one of about ten, and a client that reconnected
    // replayed the same change as many times as there were clients watching.
    const projector = await open('/api/events/mariage/stream')
    await projector.waitFor((text) => text.includes(': connected'), 'the projector')
    const moderator = await open('/api/events/mariage/stream')
    await moderator.waitFor((text) => text.includes(': connected'), 'the console')

    subject.deps.bus.publish(photoPublished(WEDDING))
    await moderator.waitFor((text) => text.includes('id: 1'), 'the signal')

    const arriving = await open('/api/events/mariage/stream')
    await arriving.waitFor((text) => text.includes('event: change'), 'the replay')

    expect(idsIn(arriving)).toEqual(['1'])
  })

  it('replays what a reconnecting client missed', async () => {
    // A projector that drops for thirty seconds must not miss the photos published
    // while it was away. The console stays connected throughout, which is what holds
    // the event's replay buffer open — an event nobody is watching keeps none, as the
    // next test says.
    const moderator = await open('/api/events/mariage/stream')
    await moderator.waitFor((text) => text.includes(': connected'), 'the console')
    const first = await open('/api/events/mariage/stream')
    await first.waitFor((text) => text.includes(': connected'), 'connection')
    subject.deps.bus.publish(photoPublished(WEDDING))
    await first.waitFor((text) => text.includes('id: 1'), 'the first signal')
    first.close()

    subject.deps.bus.publish(photoPublished(WEDDING))
    subject.deps.bus.publish(photoPublished(WEDDING))
    await moderator.waitFor((text) => text.includes('id: 3'), 'the signals it was away for')

    const reconnected = await open('/api/events/mariage/stream', { 'last-event-id': '1' })

    await reconnected.waitFor((text) => text.includes('id: 3'), 'the replayed signals')
    const text = reconnected.frames.join('')
    expect(text).toContain('id: 2')
    // Already seen, so it must not be replayed.
    expect(text).not.toContain('id: 1\n')
  })

  describe('the photo book signal (host console only)', () => {
    const consoleCookie = (): Promise<string> =>
      new Promise<string>((resolve, reject) => {
        const request = http.request({ port, path: '/sign-in', method: 'POST' }, (response) => {
          const cookie = response.headers['set-cookie']?.[0]?.split(';')[0]
          if (cookie === undefined) reject(new Error('no session cookie'))
          else resolve(cookie)
          response.resume()
        })
        request.on('error', reject)
        request.end()
      })

    it('never reaches a listener of the public wall channel, live', async () => {
      const wall = await open('/api/events/mariage/stream')
      await wall.waitFor((text) => text.includes(': connected'), 'connection')

      subject.deps.bus.publish({ type: 'book.changed', eventId: asEventId(WEDDING) })
      subject.deps.bus.publish(photoPublished(WEDDING))
      await wall.waitFor((text) => text.includes('photo.moderated'), 'the signal after it')

      expect(wall.frames.join('')).not.toContain('book.changed')
    })

    it('is not replayed to a public listener that reconnects with Last-Event-ID', async () => {
      const cookie = await consoleCookie()
      const host = await open('/api/events/mariage/moderation/stream', { cookie })
      await host.waitFor((text) => text.includes(': connected'), 'the console')

      subject.deps.bus.publish({ type: 'book.changed', eventId: asEventId(WEDDING) })
      subject.deps.bus.publish(photoPublished(WEDDING))
      await host.waitFor((text) => text.includes('id: 2'), 'both signals on the console')

      const wall = await open('/api/events/mariage/stream', { 'last-event-id': '0' })
      await wall.waitFor((text) => text.includes('photo.moderated'), 'the replay')

      expect(wall.frames.join('')).not.toContain('book.changed')
    })

    it('reaches the moderation channel', async () => {
      const cookie = await consoleCookie()
      const host = await open('/api/events/mariage/moderation/stream', { cookie })
      await host.waitFor((text) => text.includes(': connected'), 'the console')

      subject.deps.bus.publish({ type: 'book.changed', eventId: asEventId(WEDDING) })

      await host.waitFor((text) => text.includes('"type":"book.changed"'), 'the book signal')
    })

    // Spec 22: the verified archive's signal is the book's: a room must not learn the host is exporting.
    it('keeps export.changed off the public wall channel and delivers it to the console', async () => {
      const wall = await open('/api/events/mariage/stream')
      await wall.waitFor((text) => text.includes(': connected'), 'connection')
      const cookie = await consoleCookie()
      const host = await open('/api/events/mariage/moderation/stream', { cookie })
      await host.waitFor((text) => text.includes(': connected'), 'the console')

      subject.deps.bus.publish({ type: 'export.changed', eventId: asEventId(WEDDING) })
      subject.deps.bus.publish(photoPublished(WEDDING))
      await wall.waitFor((text) => text.includes('photo.moderated'), 'the signal after it')
      await host.waitFor((text) => text.includes('"type":"export.changed"'), 'the archive signal')

      expect(wall.frames.join('')).not.toContain('export.changed')
    })

    // L2: anyone holding the join code can arrive without a cookie as often as they like, and each arrival
    // used to make every wall re-read its playlist. The host's stats are on the console's channel.
    it('keeps guest.joined off the public wall channel and delivers it to the console', async () => {
      const wall = await open('/api/events/mariage/stream')
      await wall.waitFor((text) => text.includes(': connected'), 'connection')
      const cookie = await consoleCookie()
      const host = await open('/api/events/mariage/moderation/stream', { cookie })
      await host.waitFor((text) => text.includes(': connected'), 'the console')

      subject.deps.bus.publish({
        type: 'guest.joined',
        eventId: asEventId(WEDDING),
        guestId: asGuestId('guest-1'),
      })
      subject.deps.bus.publish(photoPublished(WEDDING))
      await wall.waitFor((text) => text.includes('photo.moderated'), 'the signal after it')
      await host.waitFor((text) => text.includes('"type":"guest.joined"'), 'the arrival')

      expect(wall.frames.join('')).not.toContain('guest.joined')
    })

    // Spec 25: a voice message reaches no screen. The wall re-reads its playlist on **every** public
    // signal, so a voice that arrived, became ready or failed would make every room read for a sound it
    // never plays: the server takes the two facts off the public channel, the wall does not "ignore"
    // them. Each case below sends a photo signal last and waits for it, so "nothing arrived" is
    // read after the point where it would have.
    describe('the voice messages of the guestbook (spec 25)', () => {
      const voiceFacts: readonly (readonly [string, DomainEvent])[] = [
        [
          'a voice that arrives (voice.queued)',
          { type: 'voice.queued', eventId: asEventId(WEDDING) },
        ],
        [
          'a voice that becomes ready or fails (guestbook.voice)',
          { type: 'guestbook.voice', eventId: asEventId(WEDDING) },
        ],
      ]

      it.each(voiceFacts)(
        'never reaches a listener of the public wall channel, live: %s',
        async (_name, fact) => {
          const wall = await open('/api/events/mariage/stream')
          await wall.waitFor((text) => text.includes(': connected'), 'connection')

          subject.deps.bus.publish(fact)
          subject.deps.bus.publish(photoPublished(WEDDING))
          await wall.waitFor((text) => text.includes('photo.moderated'), 'the signal after it')

          expect(wall.frames.join('')).not.toContain(fact.type)
        },
      )

      it.each(voiceFacts)(
        'is not replayed to a public listener that reconnects: %s',
        async (_name, fact) => {
          const cookie = await consoleCookie()
          const host = await open('/api/events/mariage/moderation/stream', { cookie })
          await host.waitFor((text) => text.includes(': connected'), 'the console')

          subject.deps.bus.publish(fact)
          subject.deps.bus.publish(photoPublished(WEDDING))
          await host.waitFor((text) => text.includes('id: 2'), 'both signals on the console')

          const wall = await open('/api/events/mariage/stream', { 'last-event-id': '0' })
          await wall.waitFor((text) => text.includes('photo.moderated'), 'the replay')

          expect(wall.frames.join('')).not.toContain(fact.type)
        },
      )

      it.each(voiceFacts)(
        'reaches the moderation channel, which is what the console re-reads on: %s',
        async (_name, fact) => {
          const cookie = await consoleCookie()
          const host = await open('/api/events/mariage/moderation/stream', { cookie })
          await host.waitFor((text) => text.includes(': connected'), 'the console')

          subject.deps.bus.publish(fact)

          await host.waitFor((text) => text.includes(`"type":"${fact.type}"`), 'the voice signal')
        },
      )
    })

    // Spec 15: the console's guestbook tab lives on this signal. It is not private (the wall
    // reads it too), so it reaches both channels.
    it('delivers guestbook.changed to the moderation channel and to the wall', async () => {
      const cookie = await consoleCookie()
      const host = await open('/api/events/mariage/moderation/stream', { cookie })
      const wall = await open('/api/events/mariage/stream')
      await host.waitFor((text) => text.includes(': connected'), 'the console')
      await wall.waitFor((text) => text.includes(': connected'), 'the wall')

      subject.deps.bus.publish({ type: 'guestbook.changed', eventId: asEventId(WEDDING) })

      await host.waitFor((text) => text.includes('guestbook.changed'), 'the console frame')
      await wall.waitFor((text) => text.includes('guestbook.changed'), 'the wall frame')
    })
  })

  it('keeps no replay buffer for an event whose last client has left', async () => {
    // The buffer belongs to the event's live channel and goes when the last connection
    // does. It used to be a module-level map held for the lifetime of the process, so a
    // purged event left its buffer behind for good — state with no owner, outliving the
    // thing it described. Losing the replay costs nothing: a client refetches the wall
    // on every connect, which is what makes replay an optimisation rather than the
    // mechanism by which the wall stays correct.
    const only = await open('/api/events/mariage/stream')
    await only.waitFor((text) => text.includes(': connected'), 'connection')
    subject.deps.bus.publish(photoPublished(WEDDING))
    await only.waitFor((text) => text.includes('id: 1'), 'the first signal')

    only.close()
    await expect
      .poll(() => subject.bus.subscriberCount(asEventId(WEDDING)), { timeout: 3_000 })
      .toBe(0)

    // Asking to resume from the start is what would surface a buffer that had been kept.
    const later = await open('/api/events/mariage/stream', { 'last-event-id': '0' })
    await later.waitFor((text) => text.includes(': connected'), 'the new connection')
    // A replay, had one been kept, is written when the client connects: the signal published
    // now arrives after it, so it must be the only one the client ever sees.
    subject.deps.bus.publish(guestbookChanged(WEDDING))
    await later.waitFor(hasGuestbookSignal, 'a fresh signal')

    expect(later.frames.join('')).not.toContain('photo.moderated')
  })

  it.each([
    ['a non-numeric value', 'banana'],
    ['a negative value', '-5'],
    ['an empty value', ''],
  ])('treats %s in Last-Event-ID as "from the start"', async (_label, lastEventId) => {
    // A first connection is needed for the signal to be recorded at all: the log is
    // appended on delivery, so an event with no connected client buffers nothing. See
    // the note on REPLAY_BUFFER — the client refetches on connect, so that costs
    // nothing.
    const first = await open('/api/events/mariage/stream')
    await first.waitFor((text) => text.includes(': connected'), 'connection')
    subject.deps.bus.publish(photoPublished(WEDDING))
    await first.waitFor((text) => text.includes('id: 1'), 'the first signal')

    const stream = await open('/api/events/mariage/stream', { 'last-event-id': lastEventId })

    // A garbage header must replay everything rather than being trusted as a cursor.
    await stream.waitFor((text) => text.includes('id: 1'), 'a replay from the start')
  })

  it('does not buffer signals for an event nobody is watching', async () => {
    // Documented behaviour rather than an accident: the alternative is holding a
    // buffer for every event the process has ever seen.
    subject.deps.bus.publish(photoPublished(WEDDING))

    const stream = await open('/api/events/mariage/stream', { 'last-event-id': '0' })
    await stream.waitFor((text) => text.includes(': connected'), 'connection')
    // The signal published before anybody watched would be replayed at connection, ahead of this one.
    subject.deps.bus.publish(guestbookChanged(WEDDING))
    await stream.waitFor(hasGuestbookSignal, 'a fresh signal')

    expect(stream.frames.join('')).not.toContain('photo.moderated')
  })

  it('unsubscribes from the bus when the client disconnects', async () => {
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')
    expect(subject.bus.subscriberCount(asEventId(WEDDING))).toBe(1)

    stream.close()

    // An eight-hour run with a projector that reconnects every few minutes would
    // otherwise accumulate a listener per connection.
    await expect
      .poll(() => subject.bus.subscriberCount(asEventId(WEDDING)), { timeout: 3_000 })
      .toBe(0)
  })

  it('refuses the public channel for an archived event', async () => {
    subject.events.seed(anEvent({ slug: 'secret', status: 'archived', joinCode: 'Z9Z9Z9' }))

    const stream = await open('/api/events/secret/stream')

    expect(stream.statusCode).toBe(404)
  })

  it('serves the public channel of a draft while a rehearsal is open (spec 38)', async () => {
    subject.events.seed(
      anEvent({ id: 'draft-id', slug: 'brouillon', status: 'draft', joinCode: 'Z9Z9Z8' }),
    )
    subject.preparation.withEvents(asEventId('draft-id'))
    await subject.preparation.startTestSession(
      asEventId('draft-id'),
      'digest',
      new Date(AT.getTime() + 20 * 60_000),
    )

    const stream = await open('/api/events/brouillon/stream')

    expect(stream.statusCode).toBe(200)
  })

  it('answers a draft with no rehearsal open as an unknown event: its slug cannot be told apart', async () => {
    subject.events.seed(anEvent({ slug: 'brouillon', status: 'draft', joinCode: 'Z9Z9Z8' }))

    const stream = await open('/api/events/brouillon/stream')

    expect(stream.statusCode).toBe(404)
  })

  it('refuses the public channel for a draft whose client is suspended', async () => {
    subject.events.seed(
      Event.restore({
        ...anEvent({ slug: 'brouillon', status: 'draft', joinCode: 'Z9Z9Z8' }).toProps(),
        clientSuspendedAt: new Date(0),
      }),
    )

    const stream = await open('/api/events/brouillon/stream')

    expect(stream.statusCode).toBe(404)
  })

  it('refuses the moderation channel without a session', async () => {
    const stream = await open('/api/events/mariage/moderation/stream')

    expect(stream.statusCode).toBe(401)
  })

  it('refuses a connection the bus has no room for, with 503 and no stream', async () => {
    // The merge blocker this replaces. Past the per-event cap the bus returned a no-op
    // unsubscribe, the route could not tell that from a live subscription, and the
    // client was answered 200, the event-stream headers, `: connected` and a heartbeat
    // every fifteen seconds — and never one `change` frame, for the rest of the
    // evening. The wall stopped updating while displaying "connected", and the channel
    // needs no authentication, so two hundred `EventSource`s from one laptop were
    // enough to do it to someone else's wedding.
    const full = buildHarness({
      routes: (app, deps) => {
        app.use('/api', streamRoutes({ ...deps, bus: busAtCapacity() }, hub))
      },
    })
    full.events.seed(anEvent({ slug: 'mariage', status: 'live', joinCode: 'H7K2QM' }))
    const fullServer = http.createServer(full.app)
    await new Promise<void>((resolve) => fullServer.listen(0, '127.0.0.1', resolve))
    const fullPort = (fullServer.address() as AddressInfo).port

    try {
      const refused = await openStream(fullPort, '/api/events/mariage/stream')
      await refused.waitFor((text) => text.includes('service.notReady'), 'the refusal')

      expect(refused.statusCode).toBe(503)
      // Refused as a request, never begun as a stream: a client that has been handed
      // `text/event-stream` has been told the connection is good.
      expect(refused.headers['content-type']).toContain('application/json')
      expect(refused.headers['content-type']).not.toContain('text/event-stream')
      expect(refused.headers['retry-after']).toBe('30')
      expect(refused.frames.join('')).not.toContain(': connected')
    } finally {
      await new Promise<void>((resolve) => fullServer.close(() => resolve()))
    }
  })

  it('honours a configured per-client stream cap, refusing a second connection from the same client', async () => {
    // Proves the wiring, not the limiter: `streamConnectionLimiter` itself is covered in
    // rateLimit.test.ts. What only a test through the real route can show is that
    // `deps.config.realtime.maxStreamsPerClient` is the number that actually reaches it,
    // rather than the constant it used to be.
    const tight = buildHarness({
      config: { realtime: { maxStreamsPerClient: 1, maxStreamsTotal: 500 } },
      routes: (app, deps) => {
        app.use('/api', streamRoutes(deps, hub))
      },
    })
    tight.events.seed(anEvent({ slug: 'mariage', status: 'live', joinCode: 'H7K2QM' }))
    const tightServer = http.createServer(tight.app)
    await new Promise<void>((resolve) => tightServer.listen(0, '127.0.0.1', resolve))
    const tightPort = (tightServer.address() as AddressInfo).port

    try {
      const first = await openStream(tightPort, '/api/events/mariage/stream')
      await first.waitFor((text) => text.includes(': connected'), 'the first connection')

      const second = await openStream(tightPort, '/api/events/mariage/stream')
      await second.waitFor((text) => text.includes('rate.limited'), 'the refusal')

      expect(second.statusCode).toBe(429)
      first.close()
      second.close()
    } finally {
      await new Promise<void>((resolve) => tightServer.close(() => resolve()))
    }
  })

  it('serves the moderation channel to a moderator of that event', async () => {
    // The session cookie has to be carried by hand here, since this is a raw socket
    // rather than a supertest agent.
    const signIn = await new Promise<string>((resolve, reject) => {
      const request = http.request({ port, path: '/sign-in', method: 'POST' }, (response) => {
        const cookie = response.headers['set-cookie']?.[0]?.split(';')[0]
        if (cookie === undefined) reject(new Error('no session cookie'))
        else resolve(cookie)
        response.resume()
      })
      request.on('error', reject)
      request.end()
    })

    const stream = await open('/api/events/mariage/moderation/stream', { cookie: signIn })

    expect(stream.statusCode).toBe(200)
    await stream.waitFor((text) => text.includes(': connected'), 'connection')
  })

  it('drains an open connection at shutdown: a retry directive, then the connection ends', async () => {
    // docs/ARCHITECTURE.md "Graceful shutdown": without this, `server.close()`'s
    // callback never fires, because an SSE response is by design never finished on its
    // own (CLAUDE.md §9 trap 3) — a projector holding an eight-hour stream would keep a
    // "graceful" shutdown hanging forever.
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')
    expect(subject.bus.subscriberCount(asEventId(WEDDING))).toBe(1)

    hub.drain()

    await stream.waitFor((text) => text.includes('retry: 2000'), 'the drain retry directive')
    // The real socket: `res.end()` finishes the response, which is what frees the bus
    // subscription and the channel — the same teardown an ordinary disconnect runs.
    await expect
      .poll(() => subject.bus.subscriberCount(asEventId(WEDDING)), { timeout: 3_000 })
      .toBe(0)
  })

  it('never dispatches the drain as a client-visible event', async () => {
    // A bare `retry:` field carries no `data:`, so it must never reach `onmessage` — a
    // client reconnecting silently is the point, not a visible "something changed".
    const stream = await open('/api/events/mariage/stream')
    await stream.waitFor((text) => text.includes(': connected'), 'connection')

    hub.drain()

    await stream.waitFor((text) => text.includes('retry: 2000'), 'the drain retry directive')
    expect(stream.frames.join('')).not.toContain('event: change')
  })
})

/**
 * The stream itself, driven without a socket.
 *
 * `openStream` is exported for this: a heartbeat fires on a fifteen-second interval, and
 * the guards that refuse to write to a response whose socket has already gone exist for
 * a race no socket test can schedule. Here the interval is driven by fake timers and
 * "the socket is gone" is a property the test sets, so both are decided rather than
 * waited for.
 */
describe('openStream', () => {
  let hub: StreamHub
  let world: TestWorld

  beforeEach(() => {
    hub = createStreamHub()
    world = buildTestWorld()
    // The beat asks whether the event is still served (G2-14), so there has to be one.
    world.events.seed(anEvent({ id: WEDDING }))
    // Nothing in this block awaits a real timer, so the heartbeat can simply be driven.
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const open = (lastEventId?: string): SseSink => {
    const sink = new SseSink()
    hub.openStream({
      deps: world.deps,
      logger: world.deps.logger,
      eventId: asEventId(WEDDING),
      lastEventId,
      res: asResponse(sink),
    })
    return sink
  }

  it('flushes the headers rather than leaving them to ride out with the first frame', () => {
    // A client reports the connection open on the headers, and the first photo may be
    // minutes away. Today the `: connected` comment frame would push them out anyway, so
    // this is the assertion that keeps the two independent: remove the comment frame and
    // the projector would otherwise sit on a pending request until someone uploads.
    const sink = open()

    expect(sink.headersFlushed).toBe(true)
  })

  it('emits a comment frame on the heartbeat interval, so a proxy sees traffic', async () => {
    // Proxies and mobile networks close an idle connection after 30–60 seconds. 1.0
    // sent nothing between events, so a quiet spell ended the stream and the wall
    // stopped updating for the rest of the night with nothing on screen to say so.
    const sink = open()

    await vi.advanceTimersByTimeAsync(15_000)

    expect(sink.text).toContain(': keep-alive')
  })

  it('is the public wall unless it is told otherwise, so a caller that says nothing never leaks the book signal', () => {
    const sink = open()

    world.deps.bus.publish({ type: 'book.changed', eventId: asEventId(WEDDING) })
    world.deps.bus.publish({ type: 'mission.changed', eventId: asEventId(WEDDING) })

    expect(sink.text).toContain('mission.changed')
    expect(sink.text).not.toContain('book.changed')
  })

  it('is the public wall unless it is told otherwise, so a caller that says nothing never leaks the archive signal', () => {
    const sink = open()

    world.deps.bus.publish({ type: 'export.changed', eventId: asEventId(WEDDING) })
    world.deps.bus.publish({ type: 'mission.changed', eventId: asEventId(WEDDING) })

    expect(sink.text).toContain('mission.changed')
    expect(sink.text).not.toContain('export.changed')
  })

  it('carries announcement.changed on the public wall channel, and nothing but its type', () => {
    const sink = open()

    world.deps.bus.publish({ type: 'announcement.changed', eventId: asEventId(WEDDING) })

    expect(sink.text).toContain('announcement.changed')
    // A signal with no data: a surprise announcement is not readable on the wall's stream.
    expect(sink.text).not.toContain(WEDDING)
  })

  it('names the heartbeat too, so a client can tell quiet from dead', async () => {
    // A comment reaches no client handler, which is what makes it safe for a proxy and
    // useless as a sign of life. The named half is what the client's watchdog listens
    // for; it carries no `id:`, so it never moves a reconnecting client's cursor.
    const sink = open()

    await vi.advanceTimersByTimeAsync(15_000)

    expect(sink.text).toContain('event: ping')
    expect(sink.text).not.toContain('id:')
  })

  describe('counts the open walls of each event (spec 40, 2.8)', () => {
    const openOn = (eventId: string, audience?: 'public' | 'moderation'): SseSink => {
      const sink = new SseSink()
      hub.openStream({
        deps: world.deps,
        logger: world.deps.logger,
        eventId: asEventId(eventId),
        lastEventId: undefined,
        res: asResponse(sink),
        ...(audience === undefined ? {} : { audience }),
      })
      return sink
    }

    it('counts a wall stream, and leaves the count when its connection ends', () => {
      const first = openOn(WEDDING)
      const second = openOn(WEDDING)
      expect(hub.count(asEventId(WEDDING))).toBe(2)

      first.end()
      expect(hub.count(asEventId(WEDDING))).toBe(1)
      second.end()
      expect(hub.count(asEventId(WEDDING))).toBe(0)
    })

    it('reads, for the operator, every open stream and the wall screens among them, by event', () => {
      expect(hub.inUse()).toEqual({ open: 0, wallScreens: 0, walls: [] })
      const wall = openOn(WEDDING)
      const secondWall = openOn(WEDDING)
      openOn(GALA)
      const console = openOn(WEDDING, 'moderation')

      expect(hub.inUse()).toEqual({
        open: 4,
        wallScreens: 3,
        walls: [
          { eventId: WEDDING, screens: 2 },
          { eventId: GALA, screens: 1 },
        ],
      })
      console.end()
      wall.end()
      secondWall.end()
      expect(hub.inUse()).toEqual({
        open: 1,
        wallScreens: 1,
        walls: [{ eventId: GALA, screens: 1 }],
      })
    })

    it('does not count a moderation console, which is not a screen', () => {
      const wall = openOn(WEDDING)
      openOn(WEDDING, 'moderation')

      expect(hub.count(asEventId(WEDDING))).toBe(1)
      wall.end()
      expect(hub.count(asEventId(WEDDING))).toBe(0)
    })

    it('keeps counting a wall when a moderation console closes', () => {
      openOn(WEDDING)
      const console = openOn(WEDDING, 'moderation')

      console.end()

      expect(hub.count(asEventId(WEDDING))).toBe(1)
    })

    it('leaves the count when a drain ends the wall', () => {
      openOn(WEDDING)
      hub.drain()
      expect(hub.count(asEventId(WEDDING))).toBe(0)
    })

    it('leaves the count when the heartbeat ends a wall that is no longer served', async () => {
      openOn(WEDDING)
      await world.events.setTakenDown(asEventId(WEDDING), AT)
      await vi.advanceTimersByTimeAsync(15_000)
      expect(hub.count(asEventId(WEDDING))).toBe(0)
    })

    it('counts two events apart', () => {
      openOn(WEDDING)
      openOn(GALA)
      openOn(GALA)

      expect(hub.count(asEventId(WEDDING))).toBe(1)
      expect(hub.count(asEventId(GALA))).toBe(2)
    })

    it('counts a connection once however many times it is torn down', () => {
      const sink = openOn(WEDDING)
      sink.end()
      sink.emit('close')
      expect(hub.count(asEventId(WEDDING))).toBe(0)
    })
  })

  describe('tells its owner once that a screen held it open (spec 38, line 4 of the checklist)', () => {
    const openHeld = (onHeld: () => void): SseSink => {
      const sink = new SseSink()
      hub.openStream({
        deps: world.deps,
        logger: world.deps.logger,
        eventId: asEventId(WEDDING),
        lastEventId: undefined,
        res: asResponse(sink),
        onHeld,
      })
      return sink
    }

    it('says nothing before the first beat: a click that closes at once is no screen', async () => {
      const held = vi.fn()
      openHeld(held)

      await vi.advanceTimersByTimeAsync(14_999)

      expect(held).not.toHaveBeenCalled()
    })

    it('says it at the first beat, and only once however many beats pass', async () => {
      const held = vi.fn()
      openHeld(held)

      await vi.advanceTimersByTimeAsync(15_000 * 4)

      expect(held).toHaveBeenCalledTimes(1)
    })

    it('says nothing for a stream that is closed at its first beat because the event is no longer served', async () => {
      const held = vi.fn()
      openHeld(held)
      const event = await world.events.findById(asEventId(WEDDING))
      const archived = event?.archive(AT)
      if (archived === undefined || !archived.ok) throw new Error('fixture rejected')
      await world.events.save(archived.value)

      await vi.advanceTimersByTimeAsync(15_000)

      expect(held).not.toHaveBeenCalled()
    })
  })

  describe('what the handler records of a held stream (spec 38)', () => {
    const MODERATOR = asUserId('moderator-id')

    const throughHandler = async (channel: 'wall' | 'moderation', record: () => Promise<void>) => {
      // A member who still holds a place, so the console's stream is not closed at its first beat
      // for want of one: what is asserted is that it is not a screen, not that it ended.
      world.users.seed(aUser({ id: 'moderator-id', email: 'moderateur@example.test' }))
      world.memberships.seed({
        eventId: asEventId(WEDDING),
        userId: MODERATOR,
        role: 'moderator',
        grantedAt: AT,
      })
      const event = await world.events.findById(asEventId(WEDDING))
      const request = {
        context: { event, user: { userId: MODERATOR }, logger: world.deps.logger },
        get: () => undefined,
      } as unknown as Request
      streamHandler(
        world.deps,
        hub,
        channel,
        record,
      )(request, asResponse(new SseSink()), () => undefined)
    }

    it('records the wall seen for the event of the public wall once it has held a beat', async () => {
      const recorded: string[] = []
      await throughHandler('wall', async () => {
        recorded.push(WEDDING)
      })

      await vi.advanceTimersByTimeAsync(15_000)

      expect(recorded).toEqual([WEDDING])
    })

    it('records nothing for the moderation console, which is not a screen', async () => {
      const record = vi.fn(async () => undefined)
      await throughHandler('moderation', record)

      await vi.advanceTimersByTimeAsync(15_000 * 2)

      expect(record).not.toHaveBeenCalled()
    })

    it('keeps the stream open when recording fails', async () => {
      const sink = new SseSink()
      const event = await world.events.findById(asEventId(WEDDING))
      const request = {
        context: { event, logger: world.deps.logger },
        get: () => undefined,
      } as unknown as Request
      streamHandler(world.deps, hub, 'wall', async () => {
        throw new Error('the database is busy')
      })(request, asResponse(sink), () => undefined)

      await vi.advanceTimersByTimeAsync(15_000 * 2)

      expect(sink.writableEnded).toBe(false)
    })
  })

  describe('the preparation wall of a draft (spec 38)', () => {
    const draft = (over: object = {}): void => {
      world.events.seed(
        Event.restore({ ...anEvent({ id: WEDDING, status: 'draft' }).toProps(), ...over }),
      )
      // A draft's wall is served only while a rehearsal is open.
      world.preparation.withEvents(asEventId(WEDDING))
      void world.preparation.startTestSession(
        asEventId(WEDDING),
        'digest',
        new Date(AT.getTime() + 20 * 60_000),
      )
    }

    it('holds a draft’s stream open, however many beats pass', async () => {
      draft()
      const sink = open()

      await vi.advanceTimersByTimeAsync(15_000 * 4)

      expect(sink.writableEnded).toBe(false)
    })

    it('ends it at the first beat after the draft is archived', async () => {
      draft()
      const sink = open()
      await vi.advanceTimersByTimeAsync(15_000)
      const event = await world.events.findById(asEventId(WEDDING))
      const archived = event?.archive(AT)
      if (archived === undefined || !archived.ok) throw new Error('fixture rejected')
      await world.events.save(archived.value)

      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(true)
    })

    it('ends it at the first beat after the operator takes the draft down, or its client is suspended', async () => {
      draft()
      const sink = open()
      await vi.advanceTimersByTimeAsync(15_000)
      await world.events.setTakenDown(asEventId(WEDDING), AT)

      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(true)
    })

    it('ends it at the first beat after the rehearsal ends: the wall is no longer served', async () => {
      draft()
      const sink = open()
      await vi.advanceTimersByTimeAsync(15_000)
      await world.preparation.clearTestSession(asEventId(WEDDING))

      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(true)
    })

    it('keeps the stream open when the doors open: a live wall is served too', async () => {
      draft()
      const sink = open()
      await vi.advanceTimersByTimeAsync(15_000)
      const event = await world.events.findById(asEventId(WEDDING))
      const live = event?.transitionTo('live', AT, null)
      if (live === undefined || !live.ok) throw new Error('fixture rejected')
      await world.events.save(live.value)

      await vi.advanceTimersByTimeAsync(15_000 * 2)

      expect(sink.writableEnded).toBe(false)
    })
  })

  describe('is authorised again at every beat (G2-14, plan item A-22)', () => {
    const CLIENT = 'client-frozen'

    const seedAClient = async (): Promise<void> => {
      // An event is never moved to another client by saving it, so the one the block seeded
      // without a client is removed before the one that has one is written.
      await world.events.delete(asEventId(WEDDING))
      world.clients.seed(aClient({ id: CLIENT }))
      world.events.seed(anEvent({ id: WEDDING, clientId: CLIENT }))
    }

    const suspendTheClient = async (): Promise<void> => {
      const frozen = (await world.clients.findById(asClientId(CLIENT)))?.suspend(AT)
      if (frozen === undefined) throw new Error('fixture rejected')
      await world.clients.save(frozen)
    }

    /** An event of a client the test can suspend and resume, open on a stream. */
    const openForAClient = async (): Promise<SseSink> => {
      await seedAClient()
      return open()
    }

    it('closes at the first beat after its client is suspended, telling the client to wait a long time', async () => {
      const sink = await openForAClient()
      await vi.advanceTimersByTimeAsync(15_000)
      expect(sink.text).toContain(': keep-alive')
      expect(sink.writableEnded).toBe(false)

      await suspendTheClient()
      const before = sink.frames.length
      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(true)
      expect(sink.frames.slice(before).join('')).toBe('retry: 60000\n\n')
      expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
    })

    it('closes the wall and the moderation feed alike at the first beat after the operator takes the event down (launch review S5)', async () => {
      const wall = await openForAClient()
      const moderation = new SseSink()
      hub.openStream({
        deps: world.deps,
        logger: world.deps.logger,
        eventId: asEventId(WEDDING),
        lastEventId: undefined,
        res: asResponse(moderation),
        suspension: 'serves',
      })
      await vi.advanceTimersByTimeAsync(15_000)
      expect([wall.writableEnded, moderation.writableEnded]).toEqual([false, false])

      await world.events.setTakenDown(asEventId(WEDDING), AT)
      await vi.advanceTimersByTimeAsync(15_000)

      expect([wall.writableEnded, moderation.writableEnded]).toEqual([true, true])
    })

    it('holds the connection open for a client that is not suspended, however many beats pass', async () => {
      const sink = await openForAClient()

      await vi.advanceTimersByTimeAsync(15_000 * 4)

      expect(sink.writableEnded).toBe(false)
      expect(sink.text.match(/: keep-alive/g)).toHaveLength(4)
    })

    const moveTheEventTo = async (status: 'closed' | 'archived'): Promise<void> => {
      const event = await world.events.findById(asEventId(WEDDING))
      const moved = status === 'closed' ? event?.close(AT) : event?.archive(AT)
      if (moved === undefined || !moved.ok) throw new Error('fixture rejected')
      await world.events.save(moved.value)
    }

    it('closes at the first beat after the host archives the event, which a new stream would be refused (HTTP-M-08)', async () => {
      // `resolvePublicEvent` refuses an event that no longer serves its wall, and the beat asks the
      // same question: a wall opened while the event was live stayed open after the archive, and kept
      // its slot of the per-client cap, with four more keep-alive frames to show for it.
      const sink = open()
      await vi.advanceTimersByTimeAsync(15_000)
      expect(sink.writableEnded).toBe(false)

      await moveTheEventTo('archived')
      const before = sink.frames.length
      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(true)
      expect(sink.frames.slice(before).join('')).toBe('retry: 60000\n\n')
      expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
    })

    it('keeps the wall open when the host only closes the event, which still serves its wall', async () => {
      const sink = open()

      await moveTheEventTo('closed')
      await vi.advanceTimersByTimeAsync(15_000 * 3)

      expect(sink.writableEnded).toBe(false)
      expect(sink.text.match(/: keep-alive/g)).toHaveLength(3)
    })

    it('closes at the first beat after the event is gone, as a purge would leave it', async () => {
      const sink = open()
      await world.events.delete(asEventId(WEDDING))

      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(true)
      expect(sink.text).not.toContain(': keep-alive')
    })

    it('keeps the stream as it was when the check itself fails, so a database blip does not blank every projector', async () => {
      const sink = new SseSink()
      const failing = Object.assign(Object.create(world.events) as typeof world.events, {
        findById: async () => {
          throw new Error('database is locked')
        },
      })
      hub.openStream({
        deps: { ...world.deps, events: failing },
        logger: world.deps.logger,
        eventId: asEventId(WEDDING),
        lastEventId: undefined,
        res: asResponse(sink),
      })

      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(false)
      expect(sink.text).toContain(': keep-alive')
    })

    it('writes nothing when the connection closes while the check is still being answered', async () => {
      const sink = new SseSink()
      let answer: () => void = () => undefined
      const slow = Object.assign(Object.create(world.events) as typeof world.events, {
        findById: () =>
          new Promise<Awaited<ReturnType<typeof world.events.findById>>>((resolve) => {
            answer = () => resolve(null)
          }),
      })
      hub.openStream({
        deps: { ...world.deps, events: slow },
        logger: world.deps.logger,
        eventId: asEventId(WEDDING),
        lastEventId: undefined,
        res: asResponse(sink),
      })
      await vi.advanceTimersByTimeAsync(15_000)
      sink.emit('close')
      const before = sink.frames.length

      answer()
      await vi.advanceTimersByTimeAsync(0)

      expect(sink.frames.length).toBe(before)
    })

    describe('a moderation feed answers to the account behind it (G2-14 part 3)', () => {
      const MODERATOR = asUserId('moderator-id')

      const openForModerator = (): SseSink => {
        world.users.seed(aUser({ id: 'moderator-id', email: 'moderateur@example.test' }))
        world.memberships.seed({
          eventId: asEventId(WEDDING),
          userId: MODERATOR,
          role: 'moderator',
          grantedAt: AT,
        })
        const sink = new SseSink()
        hub.openStream({
          deps: world.deps,
          logger: world.deps.logger,
          eventId: asEventId(WEDDING),
          lastEventId: undefined,
          res: asResponse(sink),
          suspension: 'serves',
          member: MODERATOR,
        })
        return sink
      }

      it('is what the handler gives a moderation channel, and the wall channel is given none', async () => {
        openForModerator()
        const event = await world.events.findById(asEventId(WEDDING))
        const request = {
          context: { event, user: { userId: MODERATOR }, logger: world.deps.logger },
          get: () => undefined,
        } as unknown as Request
        const through = (channel: 'wall' | 'moderation'): SseSink => {
          const sink = new SseSink()
          streamHandler(world.deps, hub, channel)(request, asResponse(sink), () => undefined)
          return sink
        }
        const moderation = through('moderation')
        const wall = through('wall')
        const stored = await world.users.findById(MODERATOR)
        if (stored === null) throw new Error('fixture rejected')
        await world.users.save(stored.disable(AT))

        await vi.advanceTimersByTimeAsync(15_000)

        expect(moderation.writableEnded).toBe(true)
        expect(wall.writableEnded).toBe(false)
      })

      it('stays open for an account that still holds its place, however many beats pass', async () => {
        const sink = openForModerator()

        await vi.advanceTimersByTimeAsync(15_000 * 3)

        expect(sink.writableEnded).toBe(false)
        expect(sink.text.match(/: keep-alive/g)).toHaveLength(3)
      })

      it('ends at the first beat after the account is switched off, telling the console to wait', async () => {
        const sink = openForModerator()
        await vi.advanceTimersByTimeAsync(15_000)
        const stored = await world.users.findById(MODERATOR)
        if (stored === null) throw new Error('fixture rejected')
        await world.users.save(stored.disable(AT))
        const before = sink.frames.length

        await vi.advanceTimersByTimeAsync(15_000)

        expect(sink.writableEnded).toBe(true)
        expect(sink.frames.slice(before).join('')).toBe('retry: 60000\n\n')
      })

      it('ends at the first beat after the account loses its place in the event, which is what an deletion of an account leaves behind', async () => {
        const sink = openForModerator()

        await world.memberships.revoke(asEventId(WEDDING), MODERATOR)
        await vi.advanceTimersByTimeAsync(15_000)

        expect(sink.writableEnded).toBe(true)
      })
    })

    it('keeps a moderation stream open for a suspended client, whose members keep their reads, and ends it when the event is gone', async () => {
      await seedAClient()
      await suspendTheClient()
      const sink = new SseSink()
      hub.openStream({
        deps: world.deps,
        logger: world.deps.logger,
        eventId: asEventId(WEDDING),
        lastEventId: undefined,
        res: asResponse(sink),
        suspension: 'serves',
      })

      await vi.advanceTimersByTimeAsync(15_000 * 3)

      expect(sink.writableEnded).toBe(false)
      expect(sink.text.match(/: keep-alive/g)).toHaveLength(3)

      await world.events.delete(asEventId(WEDDING))
      await vi.advanceTimersByTimeAsync(15_000)

      expect(sink.writableEnded).toBe(true)
    })
  })

  it('writes nothing at all when the bus has no room for the connection', () => {
    // The whole point of subscribing before writing: the status is still ours to choose.
    // A refusal discovered after `writeHead(200)` cannot be answered, only abandoned —
    // and an abandoned stream is what the projector reports as "connected".
    const sink = new SseSink()

    const result = hub.openStream({
      deps: { ...world.deps, bus: busAtCapacity() },
      logger: world.deps.logger,
      eventId: asEventId(WEDDING),
      lastEventId: undefined,
      res: asResponse(sink),
    })

    expect(result.ok).toBe(false)
    expect(sink.status).toBe(0)
    expect(sink.headersFlushed).toBe(false)
    expect(sink.frames).toEqual([])
    // Nothing left running either: a refused connection that armed a heartbeat would
    // hold an interval for a response nobody is reading.
    expect(vi.getTimerCount()).toBe(0)
  })

  it('writes no heartbeat to a response whose socket has already gone', () => {
    const sink = open()
    sink.endWriting()

    vi.advanceTimersByTime(15_000)

    expect(sink.text).not.toContain(': keep-alive')
  })

  it('writes no signal to a response whose socket has already gone', () => {
    // The bus delivers synchronously, so a connection that died between the publish and
    // the write is reachable — and writing to it would throw inside `publish`, which the
    // port promises never throws so that a slow projector cannot fail a guest's upload.
    const sink = open()
    sink.endWriting()

    world.deps.bus.publish(photoPublished(WEDDING))

    expect(sink.text).not.toContain('event: change')
    expect(world.bus.listenerErrors).toEqual([])
  })

  it('does not hold the process open for its heartbeat, so a graceful shutdown can finish (HTTP-L-14)', () => {
    const setInterval = vi.spyOn(globalThis, 'setInterval')

    open()

    const beat = setInterval.mock.calls.findIndex(([, delay]) => delay === 15_000)
    const heartbeat = setInterval.mock.results[beat]?.value as { hasRef(): boolean } | undefined
    setInterval.mockRestore()
    expect(beat).toBeGreaterThanOrEqual(0)
    expect(heartbeat?.hasRef()).toBe(false)
  })

  it('stops the heartbeat once the client has disconnected', () => {
    // An eight-hour run with a projector that reconnects every few minutes would
    // otherwise accumulate one interval per connection.
    const sink = open()

    sink.emit('close')

    expect(vi.getTimerCount()).toBe(0)
  })

  it('keeps another client of the same event when one connection errors then closes', () => {
    // A handler plausibly tears down on both `error` and `close`. Doing both must not
    // take a concurrently connected projector's subscription with it.
    const failing = open()
    const healthy = open()

    failing.emit('error', new Error('ECONNRESET'))
    failing.emit('close')

    world.deps.bus.publish(photoPublished(WEDDING))
    expect(healthy.text).toContain('event: change')
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(1)
  })

  it('unsubscribes after an error value that is not an Error', () => {
    // Node emits whatever the socket layer hands it. A handler that assumed `.message`
    // would throw from inside an error listener, which takes the process down.
    const sink = open()

    sink.emit('error', 'the socket layer said something else')

    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
  })

  it('drains at shutdown: writes retry: 2000, ends the response, and runs its cleanup', () => {
    const sink = open()
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    hub.drain()

    expect(sink.text).toContain('retry: 2000')
    expect(sink.writableEnded).toBe(true)
    // `res.end()` emits `close` on the sink exactly as a real response would, which is
    // what must run the ordinary `cleanup()` — the heartbeat cleared, the subscription
    // released — rather than a drain being a second, separate teardown path.
    expect(vi.getTimerCount()).toBe(0)
    expect(world.bus.subscriberCount(asEventId(WEDDING))).toBe(0)
  })

  it('writes nothing to a connection whose socket has already gone before the drain', () => {
    const sink = open()
    const framesBeforeDrain = sink.frames.length
    sink.endWriting()

    hub.drain()

    // Nothing new: a drain must not write a retry frame to a socket that is already gone.
    expect(sink.frames).toHaveLength(framesBeforeDrain)
  })

  it('replays at most the most recent signals, so an idle event bounds its memory', () => {
    // The buffer closes the gap during a reconnect; it is not a durable log. The client
    // refetches the wall on every connect, so dropping the oldest signal costs nothing
    // while an unbounded buffer would grow for eight hours.
    const watching = open()
    for (let i = 0; i < 65; i += 1) world.deps.bus.publish(photoPublished(WEDDING))
    expect(watching.text).toContain('id: 65\n')

    const reconnected = open()

    expect(reconnected.text).not.toContain('id: 1\n')
    expect(reconnected.text).toContain('id: 2\n')
  })
})

describe('streamHandler', () => {
  it('fails closed when no middleware resolved the event', async () => {
    // Unreachable behind `resolvePublicEvent` or `requireCapability`, and that is why it is
    // asserted: a route that ever loses its authorization decision is a wiring bug and
    // answers the one opaque 500 every scope helper answers (`middleware/scope.ts`), not a
    // 404 with no body and not a `TypeError` on a projector at 22:00.
    const subject = buildHarness({
      routes: (app, deps) => {
        app.get('/events/:eventSlug/unguarded-stream', streamHandler(deps, createStreamHub()))
      },
    })

    const response = await supertest(subject.app).get('/events/mariage/unguarded-stream')

    expect(response.status).toBe(500)
    expect(response.body.error.code).toBe('server.unexpected')
    expect(subject.bus.subscriberCount()).toBe(0)
  })
})

/**
 * Two servers in one process (ARCH-01). The replay log and the list of open connections used to
 * be module state, so every `buildServer()` of a test run (and anything else that builds two)
 * shared them: a signal delivered on one box was replayed to a client of the other, and draining
 * one ended the other's streams.
 */
describe('two servers in one process', () => {
  const servers: http.Server[] = []
  const streams: Stream[] = []

  afterEach(async () => {
    for (const stream of streams.splice(0)) stream.close()
    for (const listening of servers.splice(0)) {
      await new Promise<void>((resolve) => listening.close(() => resolve()))
    }
  })

  const listen = async (app: http.RequestListener): Promise<number> => {
    const listening = http.createServer(app)
    servers.push(listening)
    await new Promise<void>((resolve) => listening.listen(0, '127.0.0.1', resolve))
    return (listening.address() as AddressInfo).port
  }

  const aBox = async (hub?: StreamHub) => {
    const harness = buildServerHarness(hub === undefined ? {} : { streamHub: hub })
    harness.events.seed(anEvent({ id: WEDDING, slug: 'mariage', status: 'live' }))
    return { harness, port: await listen(harness.app) }
  }

  const connect = async (port: number): Promise<Stream> => {
    const stream = await openStream(port, '/api/events/mariage/stream')
    streams.push(stream)
    await stream.waitFor((text) => text.includes(': connected'), 'connection')
    return stream
  }

  it('does not replay one box’s signals to a client of the other', async () => {
    const first = await aBox()
    const second = await aBox()
    const watching = await connect(first.port)
    first.harness.deps.bus.publish(photoPublished(WEDDING))
    await watching.waitFor((text) => text.includes('event: change'), 'the first box’s signal')

    // A client of the other box that has seen nothing asks for everything it missed.
    const other = await connect(second.port)
    second.harness.deps.bus.publish(guestbookChanged(WEDDING))
    await other.waitFor(hasGuestbookSignal, 'the second box’s own signal')

    expect(other.frames.join('')).not.toContain('photo.moderated')
    expect(idsIn(other)).toEqual(['1'])
  })

  it('drains only its own connections', async () => {
    const hubs = [createStreamHub(), createStreamHub()] as const
    const first = await aBox(hubs[0])
    const second = await aBox(hubs[1])
    const draining = await connect(first.port)
    const staying = await connect(second.port)

    hubs[0].drain()

    await draining.waitFor((text) => text.includes('retry: 2000'), 'the drain on the first box')
    await expect
      .poll(() => first.harness.bus.subscriberCount(asEventId(WEDDING)), { timeout: 3_000 })
      .toBe(0)
    // The other box's projector was never told anything.
    expect(staying.frames.join('')).not.toContain('retry:')
    expect(second.harness.bus.subscriberCount(asEventId(WEDDING))).toBe(1)
  })
})
