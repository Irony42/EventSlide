import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import { afterAll, describe, expect, it } from 'vitest'
import {
  BASE,
  BOUNDARY,
  UPLOADS,
  WEDDING,
  build,
  bytesOf,
  cookie,
  listing,
  openWire,
  partHeader,
  removeSpoolRoots,
  withServer,
} from '../testing/photoSpoolHarness'
import { testHttpConfig } from '../testing/middlewareHarness'
import type { HttpDeps } from '../types'
import { FakeChallengeRepository } from '../../../application/testing/fakeChallengeRepository'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { FakeContentHasher } from '../../../application/testing/fakeContentHasher'
import { FakeImageProcessor } from '../../../application/testing/fakeImageProcessor'
import { aPassThroughGate } from '../../../application/testing/fakePhotoProcessingGate'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import { makeUploadPhotos } from '../../../application/usecases/photos/uploadPhotos'
import { asEventId } from '../../../domain/shared/ids'

/**
 * **A client that leaves must never hurt the process, and must not take its batch with it.**
 *
 * - The process: a stream destroyed with an error nobody listens for is an `uncaughtException`,
 *   and `src/main/shutdown.ts` exits on those (every live wall cut, every upload in flight lost).
 *   The storm below hangs up on a real server hundreds of times, at the moments that used to
 *   expose it, and asserts that nothing reached `process`.
 * - The batch: once the body is complete the files belong to the handler, whatever the client
 *   does next (a phone locking, a Wi-Fi flip). On `origin/main` the bytes were in memory and the
 *   batch was ingested regardless; the spool must give the same.
 *
 * Waits are on signals (the server's connections, its response `close`, a gate in the store),
 * never on a fixed sleep: polling remains only where the server learns of a hang-up
 * asynchronously, and the positive condition is asserted before the directory is judged.
 */

afterAll(removeSpoolRoots)

const portOf = (server: http.Server): number => (server.address() as AddressInfo).port

/** Sends the head of an upload and `bytes` of its first file, then drops the connection. */
const leaveEarly = (server: http.Server, token: string, fileBytes: number): Promise<void> =>
  new Promise((resolve) => {
    const socket = net.connect(portOf(server), '127.0.0.1', () => {
      const body = Buffer.concat([Buffer.from(partHeader('x.jpg')), bytesOf(fileBytes, 0x41)])
      socket.write(
        `POST ${BASE}/photos HTTP/1.1\r\nHost: test\r\nCookie: ${cookie(token)}\r\n` +
          `Content-Type: multipart/form-data; boundary=${BOUNDARY}\r\n` +
          `Content-Length: 50000000\r\nConnection: close\r\n\r\n`,
      )
      socket.write(body, () => {
        socket.destroy()
        resolve()
      })
    })
    socket.on('error', () => resolve())
  })

const openConnections = (server: http.Server): Promise<number> =>
  new Promise((resolve) => server.getConnections((_error, count) => resolve(count)))

describe('a client that leaves early', () => {
  it('never reaches the process, however many leave at once and wherever in the body', async () => {
    let logged: string[] | undefined
    const uncaught: unknown[] = []
    const unhandled: unknown[] = []
    const onUncaught = (error: unknown): number => uncaught.push(error)
    const onUnhandled = (reason: unknown): number => unhandled.push(reason)
    process.on('uncaughtException', onUncaught)
    process.on('unhandledRejection', onUnhandled)
    try {
      const subject = build({
        config: {
          rateLimits: {
            ...testHttpConfig().rateLimits,
            uploadPerMinute: 1_000_000,
            uploadPerIpPerMinute: 1_000_000,
          },
          uploads: { ...UPLOADS },
        },
      })
      await withServer(subject.app, async (server) => {
        const leavers = [
          // The part header and one byte: the file has only just started.
          ...Array.from({ length: 150 }, () => leaveEarly(server, subject.token, 1)),
          // Some 100 kB in: the file is half written.
          ...Array.from({ length: 150 }, () => leaveEarly(server, subject.token, 100_000)),
        ]
        await Promise.all(leavers)

        // The server has seen every one of them go, and has cleaned up after each.
        await expect.poll(() => openConnections(server), { timeout: 60_000 }).toBe(0)
        await expect.poll(() => listing(subject.dir), { timeout: 60_000 }).toEqual([])

        // It still serves an ordinary upload.
        const wire = openWire(server, subject.token)
        wire.write(partHeader('ok.jpg'))
        wire.write(bytesOf(500, 0x42))
        wire.finish()
        expect((await wire.response).status).toBe(201)
        expect(listing(subject.dir)).toEqual([])
      })
      logged = subject.logger.messages('error')
      // Let anything still in flight surface before looking.
      await new Promise((resolve) => setImmediate(resolve))
    } finally {
      process.off('uncaughtException', onUncaught)
      process.off('unhandledRejection', onUnhandled)
    }

    expect(uncaught).toEqual([])
    expect(unhandled).toEqual([])
    expect(logged).toEqual([])
  }, 120_000)
})

/** The real use case over fakes, so what is stored can be compared with a client that stayed. */
const realUseCase = (deps: HttpDeps, photos: FakePhotoRepository, media: InMemoryMediaStore) =>
  makeUploadPhotos({
    events: deps.events,
    clients: new FakeClientRepository(),
    photos,
    missions: new FakeMissionRepository(photos),
    challenges: new FakeChallengeRepository(photos),
    media,
    imageProcessor: new FakeImageProcessor(),
    photoGate: aPassThroughGate(),
    hasher: new FakeContentHasher(),
    bus: deps.bus,
    clock: deps.clock,
    ids: new SequentialIdGenerator(),
    logger: deps.logger,
    limits: { maxPixels: 50_000_000 },
  })

describe('a client that leaves after its last byte', () => {
  /**
   * Two files, a complete body, and a gate in front of the first read: the use case is "still
   * decoding" for as long as the test says. `leaves` decides whether the client hangs up there.
   */
  const batch = async (leaves: boolean) => {
    const photos = new FakePhotoRepository()
    const media = new InMemoryMediaStore()
    let entered: () => void = () => undefined
    const reading = new Promise<void>((resolve) => (entered = resolve))
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    const subject = build({
      useCase: (deps) => realUseCase(deps, photos, media),
      store: (real) => ({
        ...real,
        read: async (path) => {
          entered()
          await gate
          return real.read(path)
        },
      }),
    })
    await withServer(subject.app, async (server) => {
      const wire = openWire(server, subject.token)
      wire.write(partHeader('a.jpg'))
      wire.write('sunset')
      wire.write(`\r\n${partHeader('b.jpg')}`)
      wire.write('harbour')
      wire.finish()
      await reading

      if (leaves) {
        wire.hangUp()
        // The server saw the connection close; the files must still be there for the use case.
        await expect.poll(() => subject.closes.count, { timeout: 20_000 }).toBe(1)
        expect(listing(subject.dir)).toHaveLength(2)
      }
      release()
      if (!leaves) expect((await wire.response).status).toBe(201)

      await expect
        .poll(async () => (await photos.list(asEventId(WEDDING))).items.length, {
          timeout: 20_000,
        })
        .toBe(2)
      await expect.poll(() => listing(subject.dir), { timeout: 20_000 }).toEqual([])
    })
    const stored = (await photos.list(asEventId(WEDDING))).items
    return {
      errors: subject.logger.messages('error'),
      hashes: stored.map((photo) => photo.contentHash.value).sort(),
      variants: stored
        .map((photo) => [
          photo.contentHash.value,
          media.variantsOf(photo.eventId, photo.contentHash),
        ])
        .sort(),
    }
  }

  it('still has its whole batch ingested, exactly as when it stays', async () => {
    const stayed = await batch(false)
    const left = await batch(true)

    expect(left.hashes).toHaveLength(2)
    expect(left.hashes).toEqual(stayed.hashes)
    expect(left.variants).toEqual(stayed.variants)
    expect(left.errors).toEqual([])
    expect(stayed.errors).toEqual([])
  })

  it('leaves nothing on the disk when the use case then fails', async () => {
    let entered: () => void = () => undefined
    const reading = new Promise<void>((resolve) => (entered = resolve))
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => (release = resolve))
    const subject = build({
      behaviour: 'throws',
      store: (real) => ({
        ...real,
        read: async (path) => {
          entered()
          await gate
          return real.read(path)
        },
      }),
    })
    await withServer(subject.app, async (server) => {
      const wire = openWire(server, subject.token)
      wire.write(partHeader('a.jpg'))
      wire.write('sunset')
      wire.finish()
      await reading
      wire.hangUp()
      await expect.poll(() => subject.closes.count, { timeout: 20_000 }).toBe(1)
      expect(listing(subject.dir)).toHaveLength(1)

      release()

      await expect.poll(() => subject.seen.length, { timeout: 20_000 }).toBe(1)
      await expect.poll(() => listing(subject.dir), { timeout: 20_000 }).toEqual([])
    })
  })
})

describe('a request that crosses the aggregate bound with a lot still to arrive', () => {
  it('is answered 413 and leaves its keep-alive connection usable', async () => {
    const subject = build({
      config: { uploads: { ...UPLOADS, maxBytes: 3_000_000 } },
      maxUploadBytesPerRequest: 3_000_000,
    })
    const agent = new http.Agent({ keepAlive: true, maxSockets: 1 })
    await withServer(subject.app, async (server) => {
      const post = (files: Buffer[]): Promise<number> =>
        new Promise((resolve, reject) => {
          const body = Buffer.concat([
            ...files.flatMap((file, index) => [
              Buffer.from(`${index === 0 ? '' : '\r\n'}${partHeader(`f${index}.jpg`)}`),
              file,
            ]),
            Buffer.from(`\r\n--${BOUNDARY}--\r\n`),
          ])
          const req = http.request(
            {
              host: '127.0.0.1',
              port: portOf(server),
              method: 'POST',
              path: `${BASE}/photos`,
              agent,
              headers: {
                'content-type': `multipart/form-data; boundary=${BOUNDARY}`,
                'content-length': body.length,
                cookie: cookie(subject.token),
              },
            },
            (res) => {
              res.resume()
              res.on('end', () => resolve(res.statusCode ?? 0))
            },
          )
          req.on('error', reject)
          req.end(body)
        })

      // 2 MB, 2 MB (crossing at 3 MB), then 3 MB more that the server has to drain, not stage.
      const first = await post([
        bytesOf(2_000_000, 0x41),
        bytesOf(2_000_000, 0x42),
        bytesOf(3_000_000, 0x43),
      ])
      const second = await post([bytesOf(100, 0x44)])

      expect(first).toBe(413)
      expect(second).toBe(201)
      expect(listing(subject.dir)).toEqual([])
    })
    agent.destroy()
  }, 60_000)
})
