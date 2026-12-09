import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Express, Request, RequestHandler } from 'express'
import request from '../testing/request'
import { afterAll, describe, expect, it } from 'vitest'
import { guestRoutes } from './guestRoutes'
import { GUEST_COOKIE } from '../middleware/authz'
import { buildHarness, type Harness } from '../testing/middlewareHarness'
import { notWiredUseCases } from '../testing/serverHarness'
import type { HttpConfig, HttpDeps } from '../types'
import { aGuest, anEvent } from '../../../application/testing/builders'
import type { StagedUploadStore } from '../../../application/ports/stagedUploadStore'
import type {
  UploadOutcome,
  UploadPhotos,
  UploadPhotosInput,
} from '../../../application/usecases/photos/uploadPhotos'
import { fsStagedUploadStore } from '../../../infrastructure/system/fsStagedUploadStore'
import { DomainError } from '../../../domain/shared/errors'
import { asPhotoId } from '../../../domain/shared/ids'
import { err, ok } from '../../../domain/shared/result'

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
 * clock causes (a hang-up, the body deadline) is noticed by the server later, so those poll.
 */

const WEDDING = 'wedding-id'
const GUEST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const BASE = '/api/events/mariage'
const BOUNDARY = '----spooltest'

const roots: string[] = []
afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true })
})

/** What the stand-in use case saw, and read, while the request was running. */
interface Seen {
  /** The staging directory's files at the moment the use case was called. */
  stagedWhenCalled: string[]
  texts: string[]
  names: string[]
}

type Behaviour = 'stores' | 'refuses' | 'fails' | 'throws'

interface Options {
  readonly config?: Partial<HttpConfig>
  readonly maxUploadBytesPerRequest?: number
  readonly behaviour?: Behaviour
  /** Wraps the real store, to count or to break what the route asks of it. */
  readonly store?: (real: StagedUploadStore) => StagedUploadStore
  /** Runs before the router, to look at the request. */
  readonly tap?: RequestHandler
}

interface Subject {
  readonly app: Express
  readonly harness: Harness
  readonly dir: string
  readonly token: string
  readonly seen: Seen[]
  /** Lets a held use case finish. */
  readonly gate: { open: () => void; closed: boolean }
}

const build = (options: Options = {}): Subject => {
  const root = mkdtempSync(join(tmpdir(), 'eventslide-photospool-'))
  roots.push(root)
  const dir = join(root, '.uploads')
  const seen: Seen[] = []
  const behaviour = options.behaviour ?? 'stores'
  const gate = { open: () => undefined, closed: false }

  const uploadPhotos: UploadPhotos = async (input: UploadPhotosInput) => {
    const record: Seen = { stagedWhenCalled: listing(dir), texts: [], names: [] }
    seen.push(record)
    for (const file of input.files) {
      const bytes = file.read === undefined ? file.bytes : await file.read()
      record.texts.push(Buffer.from(bytes).toString('latin1'))
      record.names.push(file.declaredName)
    }
    if (gate.closed) await new Promise<void>((resolve) => (gate.open = resolve))
    if (behaviour === 'throws') throw new Error('the use case exploded')
    if (behaviour === 'fails') return err(DomainError.conflict('event.notAcceptingUploads'))
    const outcomes: UploadOutcome[] = input.files.map((file, index) =>
      behaviour === 'refuses'
        ? {
            index,
            declaredName: file.declaredName,
            kind: 'refused',
            error: DomainError.invalid('image.unsupportedFormat'),
          }
        : {
            index,
            declaredName: file.declaredName,
            kind: 'stored',
            photoId: asPhotoId(`11111111-1111-4111-8111-11111111111${index % 10}`),
          },
    )
    return ok({ outcomes, published: [] })
  }

  const harness = buildHarness({
    ...(options.config === undefined ? {} : { config: options.config }),
    routes: (app, deps) => {
      if (options.tap !== undefined) app.use('/api', options.tap)
      const withStore: HttpDeps = {
        ...deps,
        stagedUploads: options.store?.(fsStagedUploadStore) ?? fsStagedUploadStore,
      }
      app.use(
        '/api',
        guestRoutes({
          deps: withStore,
          uploadTempDir: dir,
          ...(options.maxUploadBytesPerRequest === undefined
            ? {}
            : { maxUploadBytesPerRequest: options.maxUploadBytesPerRequest }),
          usecases: { ...notWiredUseCases(), uploadPhotos },
        }),
      )
    },
  })
  harness.events.seed(anEvent({ id: WEDDING, slug: 'mariage', joinCode: 'H7K2QM' }))
  harness.guests.seed(aGuest({ id: GUEST, eventId: WEDDING, displayName: 'Léa' }))
  return {
    app: harness.app,
    harness,
    dir,
    token: harness.issueGuestToken(WEDDING, GUEST),
    seen,
    gate,
  }
}

const listing = (dir: string): string[] => {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

const stagedBytes = (dir: string): number =>
  listing(dir).reduce((sum, name) => sum + statSync(join(dir, name)).size, 0)

const cookie = (token: string): string => `${GUEST_COOKIE}=${token}`

const partHeader = (name: string): string =>
  `--${BOUNDARY}\r\nContent-Disposition: form-data; name="photos"; filename="${name}"\r\nContent-Type: image/jpeg\r\n\r\n`

/** A real HTTP connection a test can feed by hand, a chunk at a time. */
interface Wire {
  readonly write: (chunk: string | Buffer) => void
  readonly finish: () => void
  readonly hangUp: () => void
  readonly response: Promise<{ status: number; body: string }>
}

const openWire = (server: http.Server, token: string): Wire => {
  const { port } = server.address() as AddressInfo
  let respond: (value: { status: number; body: string }) => void = () => undefined
  const response = new Promise<{ status: number; body: string }>((resolve) => (respond = resolve))
  const req = http.request(
    {
      host: '127.0.0.1',
      port,
      method: 'POST',
      path: `${BASE}/photos`,
      headers: {
        'content-type': `multipart/form-data; boundary=${BOUNDARY}`,
        'transfer-encoding': 'chunked',
        cookie: cookie(token),
      },
    },
    (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () =>
        respond({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString() }),
      )
    },
  )
  // A hang-up or a refused connection is an outcome these tests look at on the disk, not an error.
  req.on('error', () => undefined)
  return {
    write: (chunk) => void req.write(chunk),
    finish: () => req.end(`\r\n--${BOUNDARY}--\r\n`),
    hangUp: () => req.destroy(),
    response,
  }
}

const withServer = async (
  app: Express,
  body: (server: http.Server) => Promise<void>,
): Promise<void> => {
  const server = http.createServer(app)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    await body(server)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

const bytesOf = (size: number, fill: number): Buffer => Buffer.alloc(size, fill)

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
      expect.poll(() => listing(dir), { timeout: 5_000, interval: 25 }).toEqual([])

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

        await emptyEventually(subject.dir)
        expect(subject.seen).toHaveLength(0)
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
        await new Promise((resolve) => setTimeout(resolve, 150))
        release()

        await emptyEventually(subject.dir)
        expect(subject.seen).toHaveLength(0)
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
        await emptyEventually(subject.dir)
        expect(subject.seen).toHaveLength(0)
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
})

const UPLOADS = {
  maxBytes: 25_000_000,
  maxFiles: 20,
  maxConcurrentRequests: 1_000,
  maxConcurrentRequestsPerEvent: 1_000,
  bodyTimeoutMs: 600_000,
} as const
