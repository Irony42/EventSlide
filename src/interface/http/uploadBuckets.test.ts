import { mkdtemp, rm } from 'node:fs/promises'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import request from './testing/request'
import { aGuest, anEvent } from '../../application/testing/builders'
import { DomainError } from '../../domain/shared/errors'
import { asClipJobId, asPhotoId } from '../../domain/shared/ids'
import { err, ok } from '../../domain/shared/result'
import { GUEST_COOKIE } from './middleware/authz'
import { CSRF_COOKIE, CSRF_HEADER } from './middleware/csrf'
import { buildServerHarness } from './testing/serverHarness'

/**
 * The upload buckets, through `buildServer()`.
 *
 * A phone clip takes minutes to arrive and used to hold a photograph's slot for all of it
 * (hosted instance, 08/12/2026: one slot per event, so one guest's clip answered `429 upload.busy` to
 * every photograph of the event). The clips now have a bucket of their own, built in `server.ts`
 * beside the one the photographs and the voice messages share. Which route is handed which
 * instance is wiring, and only this ring sees it: a router test builds its own limiter.
 *
 * A guest holds only part of their event's places, so the wedding's requests come from several
 * guests in turn: what is under test here is the buckets, not one guest's share of them.
 *
 * Every test holds requests *inside the use case*, so a slot is demonstrably taken, and waits on
 * a signal (the use case was reached, a probe was admitted), never on a fixed sleep.
 */

type Kind = 'photo' | 'clip' | 'voice'

interface Pairs {
  readonly photos: { readonly max: number; readonly perEvent: number }
  readonly clips: { readonly max: number; readonly perEvent: number }
}

interface Auth {
  readonly cookieHeader: string
  readonly csrfToken: string
}

const ROUTE: Record<Kind, string> = {
  photo: 'photos',
  clip: 'clips',
  voice: 'guestbook/voice',
}

const cookiesFor = async (server: http.Server, guestToken: string): Promise<Auth> => {
  const probe = await request(server).get('/api/nope')
  const csrfCookie = ([] as string[])
    .concat(probe.headers['set-cookie'] ?? [])
    .find((value) => value.startsWith(`${CSRF_COOKIE}=`))
  if (csrfCookie === undefined) throw new Error('the server issued no CSRF cookie')
  const csrfToken = csrfCookie.split(';')[0]?.slice(CSRF_COOKIE.length + 1)
  if (csrfToken === undefined) throw new Error('the CSRF cookie has no value')
  return {
    csrfToken: decodeURIComponent(csrfToken),
    cookieHeader: `${csrfCookie.split(';')[0]}; ${GUEST_COOKIE}=${guestToken}`,
  }
}

describe('the upload buckets of buildServer', () => {
  let staging: string
  let server: http.Server | undefined

  beforeEach(async () => {
    staging = await mkdtemp(`${tmpdir()}/eventslide-buckets-`)
  })

  afterEach(async () => {
    if (server !== undefined) {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server?.close(() => resolve()))
      server = undefined
    }
    await rm(staging, { recursive: true, force: true })
  })

  /**
   * A server whose three upload use cases hold every request until the test lets it go (or answer
   * at once, with `hold: false`). `reached[kind]` is the signal that a request got past its
   * bucket, its body deadline, the disk guard and multer, and is inside the use case.
   */
  const start = async (
    pairs: Pairs,
    options: {
      readonly hold?: boolean
      readonly bodyTimeoutMs?: number
      readonly maxClipBytes?: number
      readonly outcome?: 'refuse' | 'accept'
    } = {},
  ) => {
    const { hold = true, bodyTimeoutMs = 600_000, maxClipBytes = 80_000_000 } = options
    const outcome = options.outcome ?? 'refuse'
    const releases: Record<Kind, Array<() => void>> = { photo: [], clip: [], voice: [] }
    const reached: Record<Kind, number> = { photo: 0, clip: 0, voice: 0 }
    const gate = <T>(kind: Kind, value: T): Promise<T> => {
      reached[kind] += 1
      if (!hold) return Promise.resolve(value)
      return new Promise((resolve) => {
        releases[kind].push(() => resolve(value))
      })
    }
    const refusal = (): ReturnType<typeof err<DomainError>> =>
      err(DomainError.invalid('test.cleanup'))
    const harness = buildServerHarness({
      config: {
        uploads: {
          maxBytes: 25_000_000,
          maxFiles: 20,
          maxQueuedPhotoRequests: 1_000,
          maxConcurrentRequests: pairs.photos.max,
          maxConcurrentRequestsPerEvent: pairs.photos.perEvent,
          maxConcurrentClipRequests: pairs.clips.max,
          maxConcurrentClipRequestsPerEvent: pairs.clips.perEvent,
          bodyTimeoutMs,
        },
        clips: {
          maxBytes: maxClipBytes,
          maxSeconds: 15,
          supported: true,
          uploadTempDir: staging,
        },
        voice: { maxBytes: 4_000_000, uploadTempDir: staging },
      },
      usecases: {
        recordEngagement: async () => {},
        uploadPhotos: () =>
          gate(
            'photo',
            outcome === 'accept' ? ok({ outcomes: [], published: [] }) : refusal(),
          ) as never,
        uploadClip: () =>
          gate(
            'clip',
            outcome === 'accept'
              ? ok({
                  clipJobId: asClipJobId('job-1'),
                  status: 'queued' as const,
                  photoId: asPhotoId('photo-1'),
                  failureCode: null,
                  duplicate: false,
                })
              : refusal(),
          ) as never,
        stageGuestbookVoice: () => gate('voice', refusal()) as never,
      },
    })
    harness.events.seed(anEvent({ id: 'event-1', slug: 'mariage' }))
    harness.events.seed(anEvent({ id: 'event-2', slug: 'fete', joinCode: 'K9X4TP' }))
    harness.guests.seed(aGuest({ id: 'guest-1', eventId: 'event-1' }))
    harness.guests.seed(aGuest({ id: 'guest-2', eventId: 'event-2' }))
    harness.guests.seed(aGuest({ id: 'guest-3', eventId: 'event-1' }))
    const listener = http.createServer(harness.app)
    server = listener
    await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve))
    const a = await cookiesFor(listener, harness.issueGuestToken('event-1', 'guest-1'))
    const b = await cookiesFor(listener, harness.issueGuestToken('event-2', 'guest-2'))
    const a2 = await cookiesFor(listener, harness.issueGuestToken('event-1', 'guest-3'))
    let sentToTheWedding = 0

    /** Fired with `.end()`: a bare supertest call never reaches the server unless something ends it. */
    const send = (kind: Kind, slug: 'mariage' | 'fete' = 'mariage'): Promise<request.Response> =>
      new Promise((resolve, reject) => {
        const wedding = slug === 'mariage' && sentToTheWedding++ % 2 === 1 ? a2 : a
        const auth = slug === 'mariage' ? wedding : b
        const call = request(listener)
          .post(`/api/events/${slug}/${ROUTE[kind]}`)
          .set('Cookie', auth.cookieHeader)
          .set(CSRF_HEADER, auth.csrfToken)
        const attached =
          kind === 'photo'
            ? call.attach('photos', Buffer.from('one'), 'one.jpg')
            : kind === 'clip'
              ? call.attach('clip', Buffer.from('clip-bytes'), 'clip.mp4')
              : call.attach('voice', Buffer.from('voice-bytes'), 'voice.m4a')
        attached.end((error, response) => (error ? reject(error) : resolve(response)))
      })

    /** Lets every held request of a kind finish, whatever slot it holds. */
    const releaseAll = (kind: Kind): void => {
      for (const release of releases[kind].splice(0)) release()
    }
    return { harness, listener, a, b, send, reached, releases, releaseAll }
  }

  const BUSY = 'upload.busy'

  describe('one kind never takes the other kind’s slot', () => {
    it('admits a clip while the photo bucket is full, and still refuses the next photograph', async () => {
      const subject = await start({
        photos: { max: 2, perEvent: 2 },
        clips: { max: 2, perEvent: 2 },
      })
      const photos = [subject.send('photo'), subject.send('photo')]
      await expect.poll(() => subject.reached.photo).toBe(2)
      // The photo bucket is full: proven, not assumed.
      const refusedPhoto = await subject.send('photo')
      expect(refusedPhoto.status).toBe(429)
      expect(refusedPhoto.body.error.code).toBe(BUSY)

      const clip = subject.send('clip')
      await expect.poll(() => subject.reached.clip).toBe(1)

      subject.releaseAll('photo')
      subject.releaseAll('clip')
      await Promise.all([...photos, clip])
    })

    it('admits a photograph while the clip bucket is full, and still refuses the next clip', async () => {
      const subject = await start({
        photos: { max: 2, perEvent: 2 },
        clips: { max: 2, perEvent: 2 },
      })
      const clips = [subject.send('clip'), subject.send('clip')]
      await expect.poll(() => subject.reached.clip).toBe(2)
      const refusedClip = await subject.send('clip')
      expect(refusedClip.status).toBe(429)
      expect(refusedClip.body.error.code).toBe(BUSY)

      const photo = subject.send('photo')
      await expect.poll(() => subject.reached.photo).toBe(1)

      subject.releaseAll('photo')
      subject.releaseAll('clip')
      await Promise.all([...clips, photo])
    })

    it('does not let one guest’s clip answer 429 to the photographs of the same event, the 08/12 incident', async () => {
      // One slot per event on both buckets, as on the hosted instance.
      const subject = await start({
        photos: { max: 4, perEvent: 1 },
        clips: { max: 4, perEvent: 1 },
      })
      const clip = subject.send('clip')
      await expect.poll(() => subject.reached.clip).toBe(1)

      const photo = subject.send('photo')
      await expect.poll(() => subject.reached.photo).toBe(1)

      subject.releaseAll('photo')
      subject.releaseAll('clip')
      expect((await Promise.all([clip, photo])).map((response) => response.status)).not.toContain(
        429,
      )
    })
  })

  describe('the clip bucket', () => {
    it('refuses the (max + 1)th concurrent clip with the same 429 upload.busy a photograph gets', async () => {
      const subject = await start({
        photos: { max: 2, perEvent: 2 },
        clips: { max: 2, perEvent: 2 },
      })
      const heldPhotos = [subject.send('photo'), subject.send('photo')]
      const heldClips = [subject.send('clip'), subject.send('clip')]
      await expect.poll(() => subject.reached.photo + subject.reached.clip).toBe(4)

      const photo = await subject.send('photo')
      const clip = await subject.send('clip')

      expect(clip.status).toBe(429)
      expect(clip.body).toEqual(photo.body)
      expect(clip.body.error.code).toBe(BUSY)
      expect(clip.headers['retry-after']).toBe('2')
      expect(photo.headers['retry-after']).toBe('2')

      subject.releaseAll('photo')
      subject.releaseAll('clip')
      await Promise.all([...heldPhotos, ...heldClips])
    })

    it('holds the per-event ceiling inside the bucket and leaves max minus perEvent slots to another event', async () => {
      const subject = await start({
        photos: { max: 4, perEvent: 3 },
        clips: { max: 3, perEvent: 2 },
      })
      const ofA = [subject.send('clip'), subject.send('clip')]
      await expect.poll(() => subject.reached.clip).toBe(2)

      const thirdOfA = await subject.send('clip')
      expect(thirdOfA.status).toBe(429)
      expect(thirdOfA.body.error.code).toBe(BUSY)

      // The slot event A cannot have is there for event B...
      const ofB = subject.send('clip', 'fete')
      await expect.poll(() => subject.reached.clip).toBe(3)
      // ...and then the bucket as a whole is full, for anybody.
      const secondOfB = await subject.send('clip', 'fete')
      expect(secondOfB.status).toBe(429)

      subject.releaseAll('clip')
      await Promise.all([...ofA, ofB])
    })

    it('is sized by the clip pair and not by the photo pair', async () => {
      // A photo bucket of 1 and a clip bucket of 3: three clips are admitted together.
      const subject = await start({
        photos: { max: 1, perEvent: 1 },
        clips: { max: 3, perEvent: 3 },
      })
      const clips = [subject.send('clip'), subject.send('clip'), subject.send('clip')]
      await expect.poll(() => subject.reached.clip).toBe(3)
      subject.releaseAll('clip')
      await Promise.all(clips)
    })
  })

  describe('the voice messages keep the photographs’ bucket', () => {
    it('a held voice upload takes a photograph’s slot', async () => {
      const subject = await start({
        photos: { max: 1, perEvent: 1 },
        clips: { max: 4, perEvent: 4 },
      })
      const voice = subject.send('voice')
      await expect.poll(() => subject.reached.voice).toBe(1)

      const photo = await subject.send('photo')

      expect(photo.status).toBe(429)
      expect(photo.body.error.code).toBe(BUSY)
      subject.releaseAll('voice')
      await voice
    })

    it('a held photograph takes the slot of a voice upload', async () => {
      const subject = await start({
        photos: { max: 1, perEvent: 1 },
        clips: { max: 4, perEvent: 4 },
      })
      const photo = subject.send('photo')
      await expect.poll(() => subject.reached.photo).toBe(1)

      const voice = await subject.send('voice')

      expect(voice.status).toBe(429)
      expect(voice.body.error.code).toBe(BUSY)
      subject.releaseAll('photo')
      await photo
    })

    it('a held voice upload does not take a clip’s slot, nor a held clip the voice’s', async () => {
      const subject = await start({
        photos: { max: 1, perEvent: 1 },
        clips: { max: 1, perEvent: 1 },
      })
      const voice = subject.send('voice')
      await expect.poll(() => subject.reached.voice).toBe(1)
      const clip = subject.send('clip')
      await expect.poll(() => subject.reached.clip).toBe(1)
      subject.releaseAll('voice')
      subject.releaseAll('clip')
      await Promise.all([voice, clip])

      const heldClip = subject.send('clip')
      await expect.poll(() => subject.reached.clip).toBe(2)
      const secondVoice = subject.send('voice')
      await expect.poll(() => subject.reached.voice).toBe(2)
      subject.releaseAll('voice')
      subject.releaseAll('clip')
      await Promise.all([heldClip, secondVoice])
    })
  })

  /**
   * The slot is given back on every way out, for each bucket's own route. After each exit the
   * single slot must be free: a probe of the same kind is admitted (it reaches the use case and
   * is not answered 429). The probes answer at once, so nothing else is left holding a slot.
   */
  describe.each(['photo', 'clip'] as const)('a %s slot is released on every exit', (kind) => {
    const oneSlot: Pairs = { photos: { max: 1, perEvent: 1 }, clips: { max: 1, perEvent: 1 } }

    /** Polls for the slot to come back: the server learns of some exits (a hang-up) a moment late. */
    const expectSlotFree = async (subject: Awaited<ReturnType<typeof start>>): Promise<void> => {
      await expect
        .poll(async () => (await subject.send(kind)).status, { timeout: 20_000 })
        .not.toBe(429)
    }

    it('on success', async () => {
      const subject = await start(oneSlot, { hold: false, outcome: 'accept' })

      const first = await subject.send(kind)

      expect(first.status).toBeLessThan(300)
      await expectSlotFree(subject)
    })

    it('when the use case refuses', async () => {
      const subject = await start(oneSlot, { hold: false, outcome: 'refuse' })

      const first = await subject.send(kind)

      expect(first.status).toBe(400)
      expect(first.body.error.code).toBe('test.cleanup')
      await expectSlotFree(subject)
    })

    it('when multer refuses the file for its size', async () => {
      const subject = await start(oneSlot, { hold: false, maxClipBytes: 4 })
      // Over the clip limit (4 bytes); the photo route's limit is the 25 MB of `uploads.maxBytes`.
      const oversize = Buffer.alloc(kind === 'clip' ? 64 : 26_000_000, 1)
      const response = await new Promise<request.Response>((resolve, reject) => {
        request(server as http.Server)
          .post(`/api/events/mariage/${ROUTE[kind]}`)
          .set('Cookie', subject.a.cookieHeader)
          .set(CSRF_HEADER, subject.a.csrfToken)
          .attach(kind === 'clip' ? 'clip' : 'photos', oversize, 'big.bin')
          .end((error, answer) => (error ? reject(error) : resolve(answer)))
      })

      expect(response.status).toBe(413)
      expect(response.body.error.code).toBe('upload.tooLarge')
      await expectSlotFree(subject)
    })

    /** A multipart body that promises 5000 bytes and sends a few: the request holds its slot while it waits. */
    const stalledBody = (subject: Awaited<ReturnType<typeof start>>) => {
      const port = (server?.address() as { port: number }).port
      let outgoing!: http.ClientRequest
      const answer = new Promise<{ status: number; body: string } | 'hung-up'>((resolve) => {
        outgoing = http.request(
          {
            host: '127.0.0.1',
            port,
            path: `/api/events/mariage/${ROUTE[kind]}`,
            method: 'POST',
            agent: false,
            headers: {
              cookie: subject.a.cookieHeader,
              [CSRF_HEADER]: subject.a.csrfToken,
              'content-type': 'multipart/form-data; boundary=xx',
              'content-length': '5000',
            },
          },
          (incoming) => {
            let body = ''
            incoming.setEncoding('utf8')
            incoming.on('data', (chunk: string) => {
              body += chunk
            })
            incoming.on('end', () => resolve({ status: incoming.statusCode ?? 0, body }))
          },
        )
        outgoing.on('error', () => resolve('hung-up'))
        outgoing.write(
          `--xx\r\nContent-Disposition: form-data; name="${kind === 'clip' ? 'clip' : 'photos'}"; filename="a.bin"\r\n`,
        )
      })
      return { outgoing, answer }
    }

    it('when the client hangs up in the middle of the body', async () => {
      const subject = await start(oneSlot, { hold: false })
      const stalled = stalledBody(subject)
      // The signal that the slot is taken: a second request is refused. (The stalled one has
      // not reached the use case and never will.)
      await expect
        .poll(async () => (await subject.send(kind)).status, { timeout: 20_000 })
        .toBe(429)

      stalled.outgoing.destroy()

      expect(await stalled.answer).toBe('hung-up')
      await expectSlotFree(subject)
    })

    it('when the body deadline ends the request with 408', async () => {
      const subject = await start(oneSlot, { hold: false, bodyTimeoutMs: 150 })
      const stalled = stalledBody(subject)

      const answer = await stalled.answer

      expect(answer).not.toBe('hung-up')
      if (answer === 'hung-up') return
      expect(answer.status).toBe(408)
      expect(JSON.parse(answer.body).error.code).toBe('upload.timedOut')
      await expectSlotFree(subject)
    })
  })
})
