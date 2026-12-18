import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Express, RequestHandler } from 'express'
import { guestRoutes } from '../routes/guestRoutes'
import { GUEST_COOKIE } from '../middleware/authz'
import { buildHarness, type Harness } from './middlewareHarness'
import { notWiredUseCases } from './serverHarness'
import type { HttpConfig, HttpDeps } from '../types'
import { aGuest, anEvent } from '../../../application/testing/builders'
import { CapturingLogger } from '../../../application/testing/capturingLogger'
import type { StagedUploadStore } from '../../../application/ports/stagedUploadStore'
import type {
  UploadOutcome,
  UploadPhotos,
  UploadPhotosInput,
} from '../../../application/usecases/photos/uploadPhotos'
import { DomainError } from '../../../domain/shared/errors'
import { asPhotoId } from '../../../domain/shared/ids'
import { err, ok } from '../../../domain/shared/result'

/**
 * The photo route over a real directory, the real store and the real multer, shared by
 * `guestPhotoSpool.test.ts` (what is staged, what each exit leaves) and
 * `guestPhotoSpool.hangup.test.ts` (what a client that leaves does, to the process and to the batch).
 * Only the use case is a stand-in, one that reads every file through its reader as the real one does.
 */

export const WEDDING = 'wedding-id'
export const GUEST = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const REHEARSAL_GUEST = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
export const BASE = '/api/events/mariage'
export const BOUNDARY = '----spooltest'

const roots: string[] = []
export const removeSpoolRoots = (): void => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
}

/** What the stand-in use case saw, and read, while the request was running. */
export interface Seen {
  /** The staging directory's files at the moment the use case was called. */
  stagedWhenCalled: string[]
  texts: string[]
  names: string[]
}

export type Behaviour = 'stores' | 'refuses' | 'fails' | 'throws'

export interface Options {
  readonly config?: Partial<HttpConfig>
  readonly maxUploadBytesPerRequest?: number
  readonly behaviour?: Behaviour
  /** Wraps the real store, to count or to break what the route asks of it. */
  readonly store?: (real: StagedUploadStore) => StagedUploadStore
  /** Runs before the router, to look at the request. */
  readonly tap?: RequestHandler
  /** Replaces the stand-in use case, e.g. with the real one over fakes. */
  readonly useCase?: (deps: HttpDeps) => UploadPhotos
  /** Seeds a second, rehearsal guest (spec 38) next to the ordinary one. */
  readonly withRehearsalGuest?: boolean
}

export interface Subject {
  readonly app: Express
  readonly harness: Harness
  readonly dir: string
  readonly token: string
  readonly seen: Seen[]
  /** Connections the server has seen close: the signal that it noticed a client leave. */
  readonly closes: { count: number }
  /** Everything the server logged, so a test can say what it did not log at error level. */
  readonly logger: CapturingLogger
  readonly rehearsalToken: string
}

export const build = (options: Options = {}): Subject => {
  const root = mkdtempSync(join(tmpdir(), 'eventslide-photospool-'))
  roots.push(root)
  const dir = join(root, '.uploads')
  const seen: Seen[] = []
  const behaviour = options.behaviour ?? 'stores'
  const closes = { count: 0 }
  const logger = new CapturingLogger()

  const uploadPhotos: UploadPhotos = async (input: UploadPhotosInput) => {
    const record: Seen = { stagedWhenCalled: listing(dir), texts: [], names: [] }
    seen.push(record)
    for (const file of input.files) {
      const bytes = file.read === undefined ? file.bytes : await file.read()
      record.texts.push(Buffer.from(bytes).toString('latin1'))
      record.names.push(file.declaredName)
    }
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
    logger,
    ...(options.config === undefined ? {} : { config: options.config }),
    routes: (app, deps) => {
      app.use('/api', (req, res, next) => {
        res.once('close', () => {
          closes.count += 1
        })
        if (options.tap === undefined) next()
        else options.tap(req, res, next)
      })
      const withStore: HttpDeps = {
        ...deps,
        stagedUploads: options.store?.(deps.stagedUploads) ?? deps.stagedUploads,
      }
      app.use(
        '/api',
        guestRoutes({
          deps: withStore,
          uploadTempDir: dir,
          ...(options.maxUploadBytesPerRequest === undefined
            ? {}
            : { maxUploadBytesPerRequest: options.maxUploadBytesPerRequest }),
          usecases: {
            ...notWiredUseCases(),
            uploadPhotos: options.useCase?.(withStore) ?? uploadPhotos,
            // The refusal counter (spec 44) reports to this; the spool tests do not read it.
            recordEngagement: async () => {},
          },
        }),
      )
    },
  })
  harness.events.seed(anEvent({ id: WEDDING, slug: 'mariage', joinCode: 'H7K2QM' }))
  harness.guests.seed(aGuest({ id: GUEST, eventId: WEDDING, displayName: 'Léa' }))
  if (options.withRehearsalGuest === true) {
    harness.guests.seed(
      aGuest({ id: REHEARSAL_GUEST, eventId: WEDDING, displayName: 'Test', isTest: true }),
    )
  }
  return {
    app: harness.app,
    harness,
    dir,
    token: harness.issueGuestToken(WEDDING, GUEST),
    seen,
    closes,
    logger,
    rehearsalToken: harness.issueGuestToken(WEDDING, REHEARSAL_GUEST),
  }
}

export const listing = (dir: string): string[] => {
  try {
    return readdirSync(dir)
  } catch {
    return []
  }
}

export const stagedBytes = (dir: string): number =>
  listing(dir).reduce((sum, name) => sum + statSync(join(dir, name)).size, 0)

export const cookie = (token: string): string => `${GUEST_COOKIE}=${token}`

export const partHeader = (name: string): string =>
  `--${BOUNDARY}\r\nContent-Disposition: form-data; name="photos"; filename="${name}"\r\nContent-Type: image/jpeg\r\n\r\n`

/** A real HTTP connection a test can feed by hand, a chunk at a time. */
export interface Wire {
  readonly write: (chunk: string | Buffer) => void
  readonly finish: () => void
  readonly hangUp: () => void
  readonly response: Promise<{ status: number; body: string }>
}

export const openWire = (server: http.Server, token: string): Wire => {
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

export const withServer = async (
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

export const bytesOf = (size: number, fill: number): Buffer => Buffer.alloc(size, fill)

export const UPLOADS = {
  maxBytes: 25_000_000,
  maxFiles: 20,
  maxConcurrentRequests: 1_000,
  maxConcurrentRequestsPerEvent: 1_000,
  maxConcurrentClipRequests: 1_000,
  maxConcurrentClipRequestsPerEvent: 1_000,
  maxQueuedPhotoRequests: 1_000,
  bodyTimeoutMs: 600_000,
} as const
