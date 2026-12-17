import express from 'express'
import { describe, expect, it } from 'vitest'
import type { HttpMetrics } from '../../../application/ports/httpMetrics'
import request from '../testing/request'
import { isUnmeasured, recordHttpMetrics } from './httpMetrics'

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
    await request(appWith(metrics)).get('/nowhere')
    expect(recorded).toHaveLength(1)
    expect(recorded[0]?.status).toBe(404)
  })

  it('names the left-out routes by method and pattern', () => {
    expect(isUnmeasured('POST', '/api/events/:eventSlug/photos')).toBe(true)
    expect(isUnmeasured('GET', '/api/events/:eventSlug/photos')).toBe(false)
    expect(isUnmeasured('GET', '/api/events/:eventSlug/moderation/stream')).toBe(true)
  })
})
