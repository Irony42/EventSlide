import express, { type RequestHandler } from 'express'
import { describe, expect, it } from 'vitest'
import request from '../testing/request'
import { createPhotoQueueGuard, PHOTO_QUEUE_BUSY_RETRY_AFTER_SECONDS } from './photoQueueGuard'
import { UPLOAD_BUSY_RETRY_AFTER_SECONDS, uploadConcurrencyLimiter } from './rateLimit'

/**
 * The refusal of a photograph upload while too many requests wait at the processing gate: the
 * decision alone. The real server, the real gate and the wiring are in
 * `src/main/photoQueueBound.container.test.ts`.
 */

const ok: RequestHandler = (_req, res) => {
  res.status(204).end()
}

const appWith = (...handlers: RequestHandler[]) => {
  const app = express()
  app.post('/upload', ...handlers, ok)
  return app
}

describe('createPhotoQueueGuard', () => {
  it('lets a request through while the queue is below its bound', async () => {
    const app = appWith(createPhotoQueueGuard({ depth: () => 7, max: 8 }))

    expect((await request(app).post('/upload')).status).toBe(204)
  })

  it('refuses at the bound itself, not one past it', async () => {
    const app = appWith(createPhotoQueueGuard({ depth: () => 8, max: 8 }))

    const refused = await request(app).post('/upload')

    expect(refused.status).toBe(429)
    expect(refused.body.error.code).toBe('upload.busy')
  })

  it('refuses above the bound', async () => {
    const app = appWith(createPhotoQueueGuard({ depth: () => 30, max: 8 }))

    expect((await request(app).post('/upload')).status).toBe(429)
  })

  it('reads the depth on each request, not when it is built', async () => {
    let waiting = 0
    const app = appWith(createPhotoQueueGuard({ depth: () => waiting, max: 2 }))

    const statuses: number[] = []
    for (const depth of [0, 2, 1, 5, 0]) {
      waiting = depth
      statuses.push((await request(app).post('/upload')).status)
    }

    expect(statuses).toEqual([204, 429, 204, 429, 204])
  })

  it('answers exactly like the slot limiter, apart from Retry-After, which tells the truth about this queue', async () => {
    {
      const refusedForSlot = await request(
        appWith(
          (req, _res, next) => {
            req.context = { event: { id: 'e1' } } as unknown as typeof req.context
            next()
          },
          uploadConcurrencyLimiter({ max: 0, perEvent: 0 }),
        ),
      ).post('/upload')
      const refusedForQueue = await request(
        appWith(createPhotoQueueGuard({ depth: () => 1, max: 1 })),
      ).post('/upload')

      expect(refusedForQueue.status).toBe(refusedForSlot.status)
      // The body names the wait too (the web app reads it from there): the same body but for that figure.
      const withWait = (seconds: number) => ({
        error: {
          ...refusedForSlot.body.error,
          details: { ...refusedForSlot.body.error.details, retryAfterSeconds: seconds },
        },
      })
      expect(refusedForSlot.body).toEqual(withWait(UPLOAD_BUSY_RETRY_AFTER_SECONDS))
      expect(refusedForQueue.body).toEqual(withWait(PHOTO_QUEUE_BUSY_RETRY_AFTER_SECONDS))
      const headers = (response: request.Response) => {
        const {
          'retry-after': _r,
          'content-length': _l,
          date: _d,
          etag: _e,
          ...rest
        } = response.headers
        return rest
      }
      expect(headers(refusedForQueue)).toEqual(headers(refusedForSlot))
      expect(refusedForSlot.headers['retry-after']).toBe(String(UPLOAD_BUSY_RETRY_AFTER_SECONDS))
      expect(refusedForQueue.headers['retry-after']).toBe(
        String(PHOTO_QUEUE_BUSY_RETRY_AFTER_SECONDS),
      )
      expect(PHOTO_QUEUE_BUSY_RETRY_AFTER_SECONDS).toBeGreaterThan(UPLOAD_BUSY_RETRY_AFTER_SECONDS)
    }
  })
})
