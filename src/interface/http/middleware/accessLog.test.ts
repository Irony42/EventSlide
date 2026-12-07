import fs from 'node:fs'
import express from 'express'
import request from '../testing/request'
import { describe, expect, it, vi } from 'vitest'
import { accessLog, routePatternFor, type AccessLogOptions } from './accessLog'
import { errorHandler, requestContext } from './errorHandler'
import { sendError, sendErrorAt } from '../presenters/send'
import { DomainError } from '../../../domain/shared/errors'
import type { Logger } from '../../../application/ports/logger'

/** Nothing: `requestContext` needs a port to hand each request, and this test is not about it. */
const noopLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => noopLogger,
}

/**
 * Captures every complete line pino writes to fd 1 while `emit` runs.
 *
 * pino writes through `sonic-boom`, straight to the file descriptor, below
 * `process.stdout.write` — the same reason `pinoLogger.test.ts` captures here rather
 * than at a higher level.
 */
const linesWhile = async (emit: () => Promise<void>): Promise<string[]> => {
  const written: string[] = []
  const record = (...args: unknown[]): number => {
    const text = Buffer.isBuffer(args[1]) ? args[1].toString('utf8') : String(args[1])
    if (args[0] === 1) written.push(text)
    return Buffer.byteLength(text)
  }
  const asyncWrite = vi.spyOn(fs, 'write').mockImplementation(((...args: unknown[]) => {
    const size = record(...args)
    const callback = args[args.length - 1]
    if (typeof callback === 'function')
      (callback as (e: Error | null, n: number) => void)(null, size)
  }) as unknown as typeof fs.write)
  const syncWrite = vi
    .spyOn(fs, 'writeSync')
    .mockImplementation(((...args: unknown[]) => record(...args)) as unknown as typeof fs.writeSync)
  try {
    await emit()
    await new Promise((resolve) => setImmediate(resolve))
  } finally {
    asyncWrite.mockRestore()
    syncWrite.mockRestore()
  }
  return written.join('').split('\n').filter(Boolean)
}

const ENABLED: AccessLogOptions = {
  enabled: true,
  level: 'trace',
  pretty: false,
  service: 'eventslide',
  version: '2.0.0-test',
  instance: 'test-instance',
}

const anApp = (options: AccessLogOptions = ENABLED): express.Express => {
  const app = express()
  app.use(requestContext(noopLogger))
  app.use(accessLog(options))
  app.get('/api/events/:eventSlug/photos', (_req, res) => {
    res.status(200).json({ ok: true })
  })
  app.post('/api/auth/login', express.json(), (_req, res) => {
    res.setHeader('set-cookie', 'es_session=the-fresh-session-id; HttpOnly')
    res.status(200).json({ ok: true })
  })
  app.get('/api/boom', (_req, res) => {
    res.status(500).json({ error: { code: 'server.unexpected' } })
  })
  // A refusal the way a handler answers one, its detail carrying what a person typed.
  app.post('/api/events', (_req, res) => {
    sendError(res, DomainError.invalid('event.customSlugNotAllowed', { slug: 'our-secret-slug' }))
  })
  app.get('/api/book', (_req, res) => {
    sendErrorAt(res, 503, DomainError.unexpected('book.notReady'))
  })
  app.get('/api/thrown', () => {
    throw DomainError.forbidden('event.creationNotAllowed')
  })
  app.get('/api/bug', () => {
    throw new Error('a bug, with /srv/eventslide/data in its message')
  })
  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'route.notFound' } })
  })
  app.use(errorHandler())
  return app
}

const parsedLines = (lines: string[]): Record<string, unknown>[] =>
  lines.map((line) => JSON.parse(line) as Record<string, unknown>)

describe('accessLog', () => {
  it('writes every key of a line once, and the route pattern and not the unmatched of the start (HTTP-M-01)', async () => {
    // `JSON.parse` keeps the last of a duplicated key, which is why parsing the line and comparing
    // `route` was green while the raw line carried `service`, `version`, `instance`, `requestId` and
    // `route` twice, the first `route` `(unmatched)`: a collector that keeps the first duplicate, or
    // refuses the document, read the wrong route for every request. Counted on the raw text.
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/events/mariage/photos').expect(200)
      await request(app).get('/api/nope').expect(404)
      await request(app).get('/api/boom').expect(500)
    })

    expect(lines).toHaveLength(3)
    for (const line of lines) {
      for (const key of ['service', 'version', 'instance', 'requestId', 'route', 'level']) {
        expect(line.match(new RegExp(`"${key}":`, 'g')), `${key} in ${line}`).toHaveLength(1)
      }
    }
    expect(lines[0]).toContain('"route":"/api/events/:eventSlug/photos"')
    expect(lines[1]).toContain('"route":"(unmatched)"')
    // The error object is built apart from the success one, and carries the route as well.
    expect(lines[2]).toContain('"route":"/api/boom"')
    // And is the whole of it: a spread that dropped the status, the duration or the error would leave
    // the route and the key counts as they are.
    expect(lines[2]).toContain('"statusCode":500')
    expect(lines[2]).toContain('"duration":')
  })

  it('carries the error code of a refusal, and none of its details', async () => {
    // Production keeps no `debug` line, so the access line is the only trace a 4xx leaves: nine
    // `POST /api/events 400` in a row could not say whether a custom address or a body was refused.
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).post('/api/events').expect(400)
    })

    // Counted on the raw text, as HTTP-M-01's test does: one of each, the new key included.
    for (const key of ['errorCode', 'route', 'requestId']) {
      expect(lines[0]?.match(new RegExp(`"${key}":`, 'g')), key).toHaveLength(1)
    }
    const [line] = parsedLines(lines)
    expect(line?.['level']).toBe('warn')
    expect(line?.['errorCode']).toBe('event.customSlugNotAllowed')
    expect(JSON.stringify(line)).not.toContain('our-secret-slug')
  })

  it('carries the code of a failure sent at a status the handler chose', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/book').expect(503)
    })

    const [line] = parsedLines(lines)
    expect(line?.['level']).toBe('error')
    expect(line?.['errorCode']).toBe('book.notReady')
  })

  it('carries the code of an error a handler threw, and the opaque one of a bug', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/thrown').expect(403)
      await request(app).get('/api/bug').expect(500)
    })

    const accessLines = parsedLines(lines).filter((line) => 'route' in line)
    expect(accessLines.map((line) => line['errorCode'])).toEqual([
      'event.creationNotAllowed',
      'server.unexpected',
    ])
    expect(JSON.stringify(accessLines)).not.toContain('/srv/eventslide')
  })

  it('writes no error code on a success, nor on a refusal that did not go through the presenter', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/events/mariage/photos').expect(200)
      await request(app).get('/api/nope').expect(404)
    })

    for (const line of lines) expect(line).not.toContain('"errorCode"')
  })

  it('logs the route pattern, never the real path', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/events/our-secret-wedding-2026/photos')
    })

    const [line] = parsedLines(lines)
    expect(line?.['route']).toBe('/api/events/:eventSlug/photos')
    expect(JSON.stringify(line)).not.toContain('our-secret-wedding-2026')
  })

  it('carries the status, the duration and the request id', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/events/mariage/photos')
    })

    const [line] = parsedLines(lines)
    const res = line?.['res'] as Record<string, unknown> | undefined
    expect(res?.['statusCode']).toBe(200)
    expect(typeof line?.['duration']).toBe('number')
    expect(line?.['requestId']).toMatch(/^[0-9a-f-]{36}$/)
  })

  it('carries service, version and instance on every line', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/events/mariage/photos')
    })

    const [line] = parsedLines(lines)
    expect(line).toMatchObject({
      service: 'eventslide',
      version: '2.0.0-test',
      instance: 'test-instance',
    })
  })

  it('logs an unmatched request without echoing the path it refused', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/gallery/a-shared-gallery-token-nobody-should-read')
    })

    const [line] = parsedLines(lines)
    expect(line?.['route']).toBe('(unmatched)')
    expect(JSON.stringify(line)).not.toContain('a-shared-gallery-token-nobody-should-read')
  })

  it('never logs a query string', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).get('/api/events/mariage/photos?token=canary-in-the-query-9f3e1a')
    })

    expect(JSON.stringify(parsedLines(lines))).not.toContain('canary-in-the-query-9f3e1a')
  })

  it('never logs a request header, such as a cookie or an authorization token', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app)
        .get('/api/events/mariage/photos')
        .set('Cookie', 'es_session=canary-request-cookie-9f3e1a')
        .set('Authorization', 'Bearer canary-bearer-token-9f3e1a')
    })

    const text = JSON.stringify(parsedLines(lines))
    expect(text).not.toContain('canary-request-cookie-9f3e1a')
    expect(text).not.toContain('canary-bearer-token-9f3e1a')
  })

  it('never logs a response header, such as the Set-Cookie carrying a fresh session id', async () => {
    const app = anApp()

    const lines = await linesWhile(async () => {
      await request(app).post('/api/auth/login').send({})
    })

    expect(JSON.stringify(parsedLines(lines))).not.toContain('the-fresh-session-id')
  })

  it('does nothing at all when disabled: no output, not even a redacted line', async () => {
    const app = anApp({ enabled: false })

    const lines = await linesWhile(async () => {
      await request(app).get('/api/events/mariage/photos')
    })

    expect(lines).toEqual([])
  })
})

describe('routePatternFor', () => {
  const aRequest = (
    overrides: Partial<{ baseUrl: string; route: unknown }>,
  ): Parameters<typeof routePatternFor>[0] =>
    ({ baseUrl: '', route: undefined, ...overrides }) as Parameters<typeof routePatternFor>[0]

  it('joins the mount and the matched path', () => {
    expect(
      routePatternFor(aRequest({ baseUrl: '/api', route: { path: '/events/:eventSlug' } })),
    ).toBe('/api/events/:eventSlug')
  })

  it('reports an array of paths joined, for a route declared with more than one', () => {
    expect(routePatternFor(aRequest({ baseUrl: '', route: { path: ['/g', '/g/*splat'] } }))).toBe(
      '/g|/g/*splat',
    )
  })

  it('reports (unmatched) rather than a path, when nothing matched', () => {
    expect(routePatternFor(aRequest({ baseUrl: '/api', route: undefined }))).toBe('(unmatched)')
  })

  it('reports the mount alone for a route matched at its router root', () => {
    expect(routePatternFor(aRequest({ baseUrl: '/api/health', route: { path: '/' } }))).toBe(
      '/api/health',
    )
  })
})
