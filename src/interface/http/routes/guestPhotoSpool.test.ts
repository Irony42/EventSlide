import type { Request } from 'express'
import request from '../testing/request'
import { afterAll, describe, expect, it } from 'vitest'
import { TEST_SESSION_MS } from '../../../domain/preparation/testSession'
import { asEventId } from '../../../domain/shared/ids'
import { atPlus } from '../../../application/testing/builders'
import { FakeChallengeRepository } from '../../../application/testing/fakeChallengeRepository'
import { FakeClientRepository } from '../../../application/testing/fakeClientRepository'
import { FakeContentHasher } from '../../../application/testing/fakeContentHasher'
import { FakeImageProcessor } from '../../../application/testing/fakeImageProcessor'
import { aPassThroughGate } from '../../../application/testing/fakePhotoProcessingGate'
import { FakeMissionRepository } from '../../../application/testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../../application/testing/fakePhotoRepository'
import { FakePreparationRepository } from '../../../application/testing/fakePreparationRepository'
import { FakeSecretTokens } from '../../../application/testing/fakeSecretTokens'
import { InMemoryMediaStore } from '../../../application/testing/inMemoryMediaStore'
import { SequentialIdGenerator } from '../../../application/testing/sequentialIdGenerator'
import { makeUploadPhotos } from '../../../application/usecases/photos/uploadPhotos'
import {
  BASE,
  WEDDING,
  UPLOADS,
  bytesOf,
  build,
  cookie,
  listing,
  openWire,
  partHeader,
  removeSpoolRoots,
  stagedBytes,
  withServer,
  type Subject,
} from '../testing/photoSpoolHarness'

/**
 * **The photo upload stages on disk, and no staged file outlives its request** (finding S2).
 *
 * Every exit of the request is listed below, and each asserts on the **directory**, not on a
 * spy: what is staged while the request runs, what is left once it is over. The directory is a
 * real one, the store the real adapter, the parser the real multer; only the use case is a
 * stand-in, and a stand-in that reads every file through its reader the way the real one does.
 *
 * Two kinds of "over" are told apart on purpose. An exit the server answers itself (success, a
 * refusal, a multer limit, a thrown handler) leaves the directory empty **by the time the client
 * has its answer**, so those assertions read the directory at once. An exit the client or the
 * clock causes (a hang-up, the body deadline) is noticed by the server later, so those wait for
 * the signal that the server noticed (`subject.closes`) before they look.
 */

afterAll(removeSpoolRoots)

describe('the photo upload stages on disk', () => {
  it('writes every file under the temp directory while the use case runs, and hands over readers', async () => {
    const subject = build()

    const response = await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('first-bytes'), 'first.jpg')
      .attach('photos', Buffer.from('second-bytes'), 'second.jpg')
      .attach('photos', Buffer.from('third-bytes'), 'third.jpg')

    expect(response.status).toBe(201)
    const [call] = subject.seen
    // Three files were on the disk, not in the heap, when the use case started...
    expect(call?.stagedWhenCalled).toHaveLength(3)
    // ...and reading them back gave the bytes that were sent, in order.
    expect(call?.texts).toEqual(['first-bytes', 'second-bytes', 'third-bytes'])
    expect(call?.names).toEqual(['first.jpg', 'second.jpg', 'third.jpg'])
  })

  it('attaches no Buffer to req.files: each file is a path inside the temp directory, with a server-made name', async () => {
    const seenFiles: Express.Multer.File[] = []
    const subject = build({
      tap: (req: Request, res, next) => {
        res.on('finish', () => {
          if (Array.isArray(req.files)) seenFiles.push(...req.files)
        })
        next()
      },
    })

    await request(subject.app)
      .post(`${BASE}/photos`)
      .set('Cookie', cookie(subject.token))
      .attach('photos', Buffer.from('one'), '../../etc/passwd.jpg')
      .attach('photos', Buffer.from('two'), 'second.jpg')
      .expect(201)

    expect(seenFiles).toHaveLength(2)
    for (const file of seenFiles) {
      expect(file.buffer).toBeUndefined()
      expect(file.path.startsWith(subject.dir)).toBe(true)
      // Never derived from what the client called the file (CLAUDE.md §3, rule 4).
      expect(file.path).not.toContain('passwd')
      expect(file.path).not.toContain('second')
    }
    // busboy keeps the base name only, so a client path never reaches multer either.
    expect(seenFiles[0]?.originalname).toBe('passwd.jpg')
    expect(new Set(seenFiles.map((file) => file.path)).size).toBe(2)
  })

  describe('leaves the temp directory empty, by the time the client has its answer, after', () => {
    const photos = (subject: Subject, ...extra: Array<(r: request.Test) => request.Test>) => {
      let call = request(subject.app)
        .post(`${BASE}/photos`)
        .set('Cookie', cookie(subject.token))
        .attach('photos', bytesOf(40, 0x41), 'first.jpg')
        .attach('photos', bytesOf(40, 0x42), 'second.jpg')
      for (const step of extra) call = step(call)
      return call
    }

    it('a success', async () => {
      const subject = build()
      const response = await photos(subject)
      expect(response.status).toBe(201)
      expect(subject.seen[0]?.stagedWhenCalled).toHaveLength(2)
      expect(listing(subject.dir)).toEqual([])
    })

    it('a per-file refusal', async () => {
      const subject = build({ behaviour: 'refuses' })
      const response = await photos(subject)
      expect(response.status).toBe(201)
      expect(response.body.results.map((r: { status: string }) => r.status)).toEqual([
        'rejected',
        'rejected',
      ])
      expect(listing(subject.dir)).toEqual([])
    })

    it('a use case that fails', async () => {
      const subject = build({ behaviour: 'fails' })
      const response = await photos(subject)
      expect(response.status).toBe(409)
      expect(listing(subject.dir)).toEqual([])
    })

    it('a use case that throws', async () => {
      const subject = build({ behaviour: 'throws' })
      const response = await photos(subject)
      expect(response.status).toBe(500)
      expect(subject.seen[0]?.stagedWhenCalled).toHaveLength(2)
      expect(listing(subject.dir)).toEqual([])
    })

    it('a body the schema refuses after the files were staged', async () => {
      const subject = build()
      const response = await photos(subject, (r) => r.field('nickname', 'Léa'))
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
      expect(subject.seen).toHaveLength(0)
      expect(listing(subject.dir)).toEqual([])
    })

    it('a file over the per-file limit, behind a complete one', async () => {
      const subject = build({
        config: { uploads: { ...UPLOADS, maxBytes: 100 } },
      })
      const response = await request(subject.app)
        .post(`${BASE}/photos`)
        .set('Cookie', cookie(subject.token))
        .attach('photos', bytesOf(60, 0x41), 'ok.jpg')
        .attach('photos', bytesOf(500, 0x42), 'huge.jpg')
      expect(response.status).toBe(413)
      expect(response.body.error.code).toBe('upload.tooLarge')
      expect(listing(subject.dir)).toEqual([])
    })

    it('more files than the count limit', async () => {
      const subject = build({ config: { uploads: { ...UPLOADS, maxFiles: 2 } } })
      const response = await photos(subject, (r) =>
        r.attach('photos', bytesOf(40, 0x43), 'third.jpg'),
      )
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('upload.tooManyFiles')
      expect(listing(subject.dir)).toEqual([])
    })

    it('more text fields than the ceiling', async () => {
      const subject = build()
      const call = request(subject.app).post(`${BASE}/photos`).set('Cookie', cookie(subject.token))
      for (const name of ['a', 'b', 'c', 'd', 'e']) call.field(name, 'x')
      const response = await call.attach('photos', bytesOf(40, 0x41), 'first.jpg')
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('upload.rejected')
      expect(listing(subject.dir)).toEqual([])
    })

    it('a file under a field name that is not photos', async () => {
      const subject = build()
      const response = await request(subject.app)
        .post(`${BASE}/photos`)
        .set('Cookie', cookie(subject.token))
        .attach('photos', bytesOf(40, 0x41), 'first.jpg')
        .attach('image', bytesOf(40, 0x42), 'second.jpg')
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('upload.unexpectedField')
      expect(listing(subject.dir)).toEqual([])
    })

    it('the aggregate bound crossed in the middle of the second file', async () => {
      const subject = build({
        config: { uploads: { ...UPLOADS, maxBytes: 64 } },
        maxUploadBytesPerRequest: 100,
      })
      const response = await request(subject.app)
        .post(`${BASE}/photos`)
        .set('Cookie', cookie(subject.token))
        .attach('photos', bytesOf(64, 0x41), 'first.jpg')
        .attach('photos', bytesOf(64, 0x42), 'second.jpg')
      expect(response.status).toBe(413)
      expect(response.body.error.code).toBe('upload.tooLarge')
      expect(response.body.error.details).toEqual({ max: 100 })
      expect(subject.seen).toHaveLength(0)
      expect(listing(subject.dir)).toEqual([])
    })

    it('a disk that fills up while the second file is written', async () => {
      let writes = 0
      const subject = build({
        store: (real) => ({
          ...real,
          write: async (source, options) => {
            writes += 1
            if (writes < 2) return real.write(source, options)
            // What the real store does on a failure: the partial file is gone before it rejects.
            const written = await real.write(source, options)
            await real.remove(written.path)
            throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
          },
        }),
      })
      const response = await photos(subject)
      expect(response.status).toBe(500)
      expect(subject.seen).toHaveLength(0)
      expect(listing(subject.dir)).toEqual([])
    })
  })

  describe('stops reading at the byte that crosses the aggregate bound', () => {
    it('never lets the store accept more than the bound, and answers 413 upload.tooLarge', async () => {
      let accepted = 0
      const subject = build({
        config: { uploads: { ...UPLOADS, maxBytes: 300_000 } },
        maxUploadBytesPerRequest: 400_000,
        store: (real) => ({
          ...real,
          write: (source, options) =>
            real.write(source, {
              ...options,
              budget: (chunkBytes) => {
                const allowed = options.budget(chunkBytes)
                if (allowed) accepted += chunkBytes
                return allowed
              },
            }),
        }),
      })

      const response = await request(subject.app)
        .post(`${BASE}/photos`)
        .set('Cookie', cookie(subject.token))
        .attach('photos', bytesOf(300_000, 0x41), 'first.jpg')
        .attach('photos', bytesOf(300_000, 0x42), 'second.jpg')

      expect(response.status).toBe(413)
      expect(response.body.error.code).toBe('upload.tooLarge')
      // The whole first file, and part of the second: cut off at the chunk that crosses 400 000,
      // never beyond it, though 200 000 more bytes were on the wire.
      expect(accepted).toBeGreaterThanOrEqual(300_000)
      expect(accepted).toBeLessThanOrEqual(400_000)
      expect(listing(subject.dir)).toEqual([])
    })
  })

  describe('leaves the temp directory empty once the server has noticed that', () => {
    const emptyEventually = (dir: string) =>
      expect.poll(() => listing(dir), { timeout: 20_000, interval: 25 }).toEqual([])

    it('the client hung up in the middle of a file, behind a complete one', async () => {
      const subject = build()
      await withServer(subject.app, async (server) => {
        const wire = openWire(server, subject.token)
        wire.write(partHeader('first.jpg'))
        wire.write(bytesOf(2_000, 0x41))
        wire.write(`\r\n${partHeader('second.jpg')}`)
        wire.write(bytesOf(4_000, 0x42))
        // Both files are on the disk, the second one incomplete: the test is not vacuous.
        await expect.poll(() => stagedBytes(subject.dir), { timeout: 5_000 }).toBeGreaterThan(0)
        await expect.poll(() => listing(subject.dir).length, { timeout: 5_000 }).toBe(2)

        wire.hangUp()

        // The server noticed the client leave (its connection closed) before the directory is judged.
        await expect.poll(() => subject.closes.count, { timeout: 20_000 }).toBe(1)
        await emptyEventually(subject.dir)
        expect(subject.seen).toHaveLength(0)
        expect(subject.logger.messages('error')).toEqual([])
      })
    })

    it('the client left right after its last byte, while the disk was still finishing the file', async () => {
      let release: () => void = () => undefined
      const slowDisk = new Promise<void>((resolve) => (release = resolve))
      const subject = build({
        store: (real) => ({
          ...real,
          write: async (source, options) => {
            const written = await real.write(source, options)
            // The file is complete on the disk, but the route has not been told yet.
            await slowDisk
            return written
          },
        }),
      })
      await withServer(subject.app, async (server) => {
        const wire = openWire(server, subject.token)
        wire.write(partHeader('first.jpg'))
        wire.write(bytesOf(2_000, 0x41))
        wire.finish()
        await expect.poll(() => listing(subject.dir).length, { timeout: 5_000 }).toBe(1)

        wire.hangUp()
        // No sleep: the signal is the server having seen the connection close.
        await expect.poll(() => subject.closes.count, { timeout: 20_000 }).toBe(1)
        release()

        await emptyEventually(subject.dir)
        expect(subject.seen).toHaveLength(0)
        expect(subject.logger.messages('error')).toEqual([])
      })
    })

    it('the body deadline fired on a body that never finished arriving', async () => {
      const subject = build({ config: { uploads: { ...UPLOADS, bodyTimeoutMs: 200 } } })
      await withServer(subject.app, async (server) => {
        const wire = openWire(server, subject.token)
        wire.write(partHeader('first.jpg'))
        wire.write(bytesOf(2_000, 0x41))
        await expect.poll(() => stagedBytes(subject.dir), { timeout: 5_000 }).toBeGreaterThan(0)

        const answer = await wire.response

        expect(answer.status).toBe(408)
        expect(JSON.parse(answer.body).error.code).toBe('upload.timedOut')
        await expect.poll(() => subject.closes.count, { timeout: 20_000 }).toBe(1)
        await emptyEventually(subject.dir)
        expect(subject.seen).toHaveLength(0)
        expect(subject.logger.messages('error')).toEqual([])
      })
    })
  })

  describe('two requests at once', () => {
    it('do not share or delete each other’s files', async () => {
      const subject = build()
      await withServer(subject.app, async (server) => {
        // A is half-sent: its first file is complete and staged, its second is in flight.
        const a = openWire(server, subject.token)
        a.write(partHeader('a-one.jpg'))
        a.write(bytesOf(1_000, 0x41))
        a.write(`\r\n${partHeader('a-two.jpg')}`)
        a.write(bytesOf(1_000, 0x42))
        await expect.poll(() => listing(subject.dir).length, { timeout: 5_000 }).toBe(2)
        const staged = listing(subject.dir)

        // B arrives whole, is answered and cleans up.
        const b = await request(server)
          .post(`${BASE}/photos`)
          .set('Cookie', cookie(subject.token))
          .attach('photos', bytesOf(10, 0x43), 'b-one.jpg')
          .attach('photos', bytesOf(10, 0x44), 'b-two.jpg')
        expect(b.status).toBe(201)

        // B left A's files exactly where they were.
        expect(listing(subject.dir).sort()).toEqual([...staged].sort())

        // A finishes and gets its own bytes back.
        a.write(bytesOf(1_000, 0x42))
        a.finish()
        const answer = await a.response
        expect(answer.status).toBe(201)
        const aCall = subject.seen.find((call) => call.names[0] === 'a-one.jpg')
        expect(aCall?.texts.map((text) => [text.length, text[0]])).toEqual([
          [1_000, 'A'],
          [2_000, 'B'],
        ])
        expect(listing(subject.dir)).toEqual([])
      })
    })
  })

  describe('the rehearsal path (spec 38)', () => {
    it('stages the file, hands the real use case a reader, and the rehearsal photograph is stored', async () => {
      const photos = new FakePhotoRepository()
      const preparation = new FakePreparationRepository().withEvents(asEventId(WEDDING))
      const secretTokens = new FakeSecretTokens()
      await preparation.startTestSession(
        asEventId(WEDDING),
        secretTokens.digestOf('rehearsal-key'),
        atPlus(TEST_SESSION_MS),
      )
      const subject = build({
        withRehearsalGuest: true,
        useCase: (deps) =>
          makeUploadPhotos({
            events: deps.events,
            clients: new FakeClientRepository(),
            photos,
            missions: new FakeMissionRepository(photos),
            challenges: new FakeChallengeRepository(photos),
            media: new InMemoryMediaStore(),
            imageProcessor: new FakeImageProcessor(),
            photoGate: aPassThroughGate(),
            hasher: new FakeContentHasher(),
            bus: deps.bus,
            clock: deps.clock,
            ids: new SequentialIdGenerator(),
            logger: deps.logger,
            limits: { maxPixels: 50_000_000 },
            rehearsal: { preparation, secretTokens },
          }),
      })

      const response = await request(subject.app)
        .post(`${BASE}/photos`)
        .set('Cookie', cookie(subject.rehearsalToken))
        .set('x-test-token', 'rehearsal-key')
        .attach('photos', Buffer.from('rehearsal-bytes'), 'rehearsal.jpg')

      expect(response.status).toBe(201)

      const kept = await photos.list(asEventId(WEDDING), { tests: 'only' })
      expect(kept.items.map((photo) => photo.isTest)).toEqual([true])
      expect(listing(subject.dir)).toEqual([])
      expect(subject.logger.messages('error')).toEqual([])
    })
  })
})
