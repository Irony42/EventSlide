import express from 'express'
import { describe, expect, it } from 'vitest'
import type { HttpMetrics } from '../../../application/ports/httpMetrics'
import request from '../testing/request'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mountedRoutes } from '../testing/routeTable'
import { buildServerHarness } from '../testing/serverHarness'
import { isUnmeasured, recordHttpMetrics, UNMEASURED_ROUTES } from './httpMetrics'

const recorder = () => {
  const recorded: Array<{ status: number; durationMs: number }> = []
  const metrics: HttpMetrics = {
    record: (status, durationMs) => recorded.push({ status, durationMs }),
    summary: () => {
      throw new Error('not read here')
    },
  }
  return { metrics, recorded }
}

const appWith = (metrics: HttpMetrics) => {
  const app = express()
  app.use(recordHttpMetrics(metrics))
  const api = express.Router()
  api.get('/events/:eventSlug/stream', (_req, res) => void res.status(200).end())
  api.get('/events/:eventSlug/photos', (_req, res) => void res.status(200).end())
  api.post('/events/:eventSlug/photos', (_req, res) => void res.status(201).end())
  api.post('/events/:eventSlug/clips', (_req, res) => void res.status(202).end())
  api.post('/events/:eventSlug/guestbook/voice', (_req, res) => void res.status(202).end())
  api.get('/boom', (_req, res) => void res.status(503).end())
  app.use('/api', api)
  return app
}

describe('recordHttpMetrics', () => {
  it('records the status and the duration of an ordinary request', async () => {
    const { metrics, recorded } = recorder()
    await request(appWith(metrics)).get('/api/boom')
    expect(recorded).toHaveLength(1)
    expect(recorded[0]?.status).toBe(503)
    expect(recorded[0]?.durationMs).toBeGreaterThanOrEqual(0)
  })

  it('leaves out an event stream and the three upload routes', async () => {
    const { metrics, recorded } = recorder()
    const app = appWith(metrics)
    await request(app).get('/api/events/mariage/stream').buffer(false)
    await request(app).post('/api/events/mariage/photos')
    await request(app).post('/api/events/mariage/clips')
    await request(app).post('/api/events/mariage/guestbook/voice')
    expect(recorded).toEqual([])
  })

  it('counts the same path read with GET, which is not an upload', async () => {
    const { metrics, recorded } = recorder()
    await request(appWith(metrics)).get('/api/events/mariage/photos')
    expect(recorded).toHaveLength(1)
  })

  it('does not count a request that matched no route twice or crash', async () => {
    const { metrics, recorded } = recorder()
    await request(appWith(metrics)).get('/api/nowhere')
    expect(recorded).toHaveLength(1)
    expect(recorded[0]?.status).toBe(404)
  })

  it('names the left-out routes by method and pattern', () => {
    expect(isUnmeasured('POST', '/api/events/:eventSlug/photos')).toBe(true)
    expect(isUnmeasured('GET', '/api/events/:eventSlug/photos')).toBe(false)
    expect(isUnmeasured('GET', '/api/events/:eventSlug/moderation/stream')).toBe(true)
  })
})

describe('what the monitor leaves out, held to the real server', () => {
  const metricsOf = () => {
    const { metrics, recorded } = recorder()
    return { metrics, recorded }
  }

  it('names only routes the real route table mounts, so a rename cannot leave a stale exclusion', () => {
    const { app } = buildServerHarness({ httpMetrics: metricsOf().metrics })
    const mounted = new Set(
      mountedRoutes(app).map((route) => `${route.method.toUpperCase()} ${route.path}`),
    )
    const missing = [...UNMEASURED_ROUTES].filter((name) => !mounted.has(name))
    expect(missing).toEqual([])
  })

  it('leaves out every mounted route that serves a file, an archive, a book, a video or a voice message', () => {
    const { app } = buildServerHarness({ httpMetrics: metricsOf().metrics })
    const heavy = mountedRoutes(app)
      .filter((route) => route.method.toUpperCase() === 'GET')
      .filter((route) => /\.(zip|mp4|pdf)$|\/:variant$|\/voice$/.test(route.path))
      .filter((route) => !isUnmeasured(route.method.toUpperCase(), route.path))
      .map((route) => `${route.method.toUpperCase()} ${route.path}`)
    expect(heavy).toEqual([])
  })

  it('leaves out every upload route the real table mounts', () => {
    const { app } = buildServerHarness({ httpMetrics: metricsOf().metrics })
    const uploads = mountedRoutes(app)
      .filter(
        (route) =>
          route.method.toUpperCase() === 'POST' &&
          /\/(photos|clips|guestbook\/voice)$/.test(route.path),
      )
      .filter((route) => !isUnmeasured(route.method.toUpperCase(), route.path))
      .map((route) => `${route.method.toUpperCase()} ${route.path}`)
    expect(uploads).toEqual([])
  })

  it('does not feed the probes or a static file of the client, but does feed an API answer', async () => {
    const clientDir = mkdtempSync(join(tmpdir(), 'es-client-'))
    mkdirSync(join(clientDir, 'assets'))
    writeFileSync(join(clientDir, 'index.html'), '<html></html>')
    writeFileSync(join(clientDir, 'assets', 'app.js'), 'x')
    const { metrics, recorded } = metricsOf()
    const { app } = buildServerHarness({ httpMetrics: metrics, clientDir })

    await request(app).get('/api/health')
    await request(app).head('/api/health')
    await request(app).get('/api/ready')
    await request(app).get('/assets/app.js')
    expect(recorded).toEqual([])

    await request(app).get('/api/about')
    expect(recorded).toHaveLength(1)
    await request(app).get('/api/nowhere-at-all')
    expect(recorded).toHaveLength(2)
  })
})
