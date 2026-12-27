import { once } from 'node:events'
import http from 'node:http'
import net, { type AddressInfo } from 'node:net'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import express, { type Request, type RequestHandler, type Response } from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  hostExportLimiter,
  saveConcurrencyLimiter,
  streamConnectionLimiter,
  uploadBodyDeadline,
} from './rateLimit'
import {
  DOWNLOAD_STALL_MS,
  UPLOAD_MIN_BYTES_PER_WINDOW,
  UPLOAD_STALL_WINDOW_MS,
  watchDownload,
  watchUpload,
} from './transferPace'

/** Time is faked for the watch alone: sockets and the tests' own waits run for real. */
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
})

const servers: http.Server[] = []
const sockets: net.Socket[] = []

afterEach(() => {
  vi.useRealTimers()
  for (const socket of sockets.splice(0)) socket.destroy()
  for (const server of servers.splice(0)) {
    server.closeAllConnections()
    server.close()
  }
})

const STEP = DOWNLOAD_STALL_MS / 10

describe('the figures', () => {
  // A change here decides which slow phones are cut: read the reasons in transferPace.ts first.
  it('are five minutes for a reader, and 16 KiB a minute for a body', () => {
    expect([DOWNLOAD_STALL_MS, UPLOAD_STALL_WINDOW_MS, UPLOAD_MIN_BYTES_PER_WINDOW]).toEqual([
      300_000, 60_000, 16_384,
    ])
  })

  it('never let a watch keep the process alive at shutdown', () => {
    vi.useRealTimers()
    const started = vi.spyOn(globalThis, 'setInterval')

    const stop = watchDownload({ socket: {} } as unknown as Request, DOWNLOAD_STALL_MS)

    expect((started.mock.results[0]?.value as NodeJS.Timeout).hasRef()).toBe(false)
    stop()
    started.mockRestore()
  })
})

describe('watchDownload', () => {
  /** A connection whose two byte counts the test moves by hand. */
  const connection = () => {
    const socket = { bytesWritten: 0, writableLength: 0, destroy: vi.fn() }
    const stop = watchDownload({ socket } as unknown as Request, DOWNLOAD_STALL_MS)
    return { socket, stop }
  }

  it('closes the connection once bytes have waited a whole window without one leaving', () => {
    const { socket } = connection()
    socket.bytesWritten = 1_000
    socket.writableLength = 500

    vi.advanceTimersByTime(DOWNLOAD_STALL_MS)
    expect(socket.destroy).not.toHaveBeenCalled()

    vi.advanceTimersByTime(STEP)
    expect(socket.destroy).toHaveBeenCalledTimes(1)
  })

  it('keeps a reader that takes a little in every window', () => {
    const { socket } = connection()
    socket.bytesWritten = 1_000_000
    socket.writableLength = 500_000

    for (let window = 0; window < 5; window += 1) {
      vi.advanceTimersByTime(DOWNLOAD_STALL_MS - STEP)
      socket.writableLength -= 1
    }

    expect(socket.destroy).not.toHaveBeenCalled()
  })

  it('counts nothing against a reader while there is nothing for it to read', () => {
    const { socket } = connection()
    socket.bytesWritten = 1_000

    vi.advanceTimersByTime(10 * DOWNLOAD_STALL_MS)

    expect(socket.destroy).not.toHaveBeenCalled()
  })

  it('stops watching when told to', () => {
    const { socket, stop } = connection()
    socket.bytesWritten = 1_000
    socket.writableLength = 500

    stop()
    vi.advanceTimersByTime(10 * DOWNLOAD_STALL_MS)

    expect(socket.destroy).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('a download slot whose reader stops reading', () => {
  /** Far more than the two ends of a loopback connection buffer between them. */
  const endless = async function* () {
    const chunk = Buffer.alloc(64 * 1024)
    for (let i = 0; i < 4_096; i += 1) yield chunk
  }

  const serve = async (limiter: RequestHandler) => {
    const app = express()
    let opened = 0
    app.get(
      '/zip',
      (req, _res, next) => {
        req.context = {
          user: { userId: 'host' },
          guest: { guest: { id: 'guest' }, eventId: 'event' },
          logger: { info: () => undefined },
        } as unknown as typeof req.context
        next()
      },
      limiter,
      (_req, res) => {
        opened += 1
        void pipeline(Readable.from(endless()), res).catch(() => undefined)
      },
    )
    const server = http.createServer(app)
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    return { port: (server.address() as AddressInfo).port, opened: () => opened }
  }

  /** Asks, reads the status line, then takes nothing more. */
  const ask = async (port: number) => {
    const socket = net.connect(port, '127.0.0.1')
    sockets.push(socket)
    socket.on('error', () => undefined)
    socket.write('GET /zip HTTP/1.1\r\nHost: x\r\n\r\n')
    const [head] = (await once(socket, 'data')) as [Buffer]
    socket.pause()
    return head.toString('latin1').slice(0, 12)
  }

  it.each([
    ['a host export', () => hostExportLimiter({ perAccount: 1 })],
    ['a guest saving a photograph', () => saveConcurrencyLimiter({ perGuest: 1 })],
    [
      'any limiter given a figure',
      () => streamConnectionLimiter({ perClient: 1, stallMs: DOWNLOAD_STALL_MS }),
    ],
  ])(
    'gives its place back: %s',
    async (_name, limiter) => {
      const server = await serve(limiter())
      expect(await ask(server.port)).toBe('HTTP/1.1 200')
      expect(await ask(server.port)).toBe('HTTP/1.1 429')

      // Each look moves the watch one step on, until the buffers are full and stay so.
      await expect
        .poll(
          async () => {
            vi.advanceTimersByTime(STEP)
            return vi.getTimerCount()
          },
          { timeout: 20_000, interval: 50 },
        )
        .toBe(0)

      expect(await ask(server.port)).toBe('HTTP/1.1 200')
    },
    30_000,
  )
})

describe('a transfer that ends by itself', () => {
  it.each([
    ['a download', () => streamConnectionLimiter({ perClient: 1, stallMs: DOWNLOAD_STALL_MS })],
    ['an upload', () => uploadBodyDeadline(10 * 60_000)],
  ])('leaves no watch behind: %s', async (_name, middleware) => {
    const app = express()
    let closed: Promise<unknown> | undefined
    app.get('/done', middleware(), (_req, res) => {
      closed = once(res, 'close')
      expect(vi.getTimerCount()).toBe(1)
      res.end('ok')
    })
    const server = http.createServer(app)
    servers.push(server)
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    const answer = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/done`)

    expect(await answer.text()).toBe('ok')
    await closed
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('watchUpload', () => {
  const watched = (state: { complete: boolean; headersSent: boolean }) => {
    const onStall = vi.fn()
    watchUpload(
      { complete: state.complete, socket: { bytesRead: 0 } } as unknown as Request,
      { headersSent: state.headersSent } as unknown as Response,
      onStall,
    )
    vi.advanceTimersByTime(3 * UPLOAD_STALL_WINDOW_MS)
    return onStall
  }

  it('calls a body that brings nothing stalled, once', () => {
    expect(watched({ complete: false, headersSent: false })).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the whole body is in', { complete: true, headersSent: false }],
    ['an answer has gone', { complete: false, headersSent: true }],
  ])('owes nothing once %s', (_when, state) => {
    expect(watched(state)).not.toHaveBeenCalled()
  })
})
