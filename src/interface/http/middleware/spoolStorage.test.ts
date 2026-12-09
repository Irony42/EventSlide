import type { Request } from 'express'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import type { StagedUploadStore } from '../../../application/ports/stagedUploadStore'
import { buildHarness } from '../testing/middlewareHarness'
import { createSpool } from './spoolStorage'

/**
 * The spool engine against a scripted store: what only a failing disk can show. How it behaves
 * on a real request, with the real store, is `guestPhotoSpool.test.ts`.
 */

const request = {} as unknown as Request

const storeWhoseRemoveFails = (failure: unknown): StagedUploadStore => ({
  read: async () => new Uint8Array(),
  write: async (source) => {
    for await (const chunk of source) void chunk
    return { path: '/staging/a.part', bytes: 3 }
  },
  remove: async () => {
    throw failure
  },
})

const handle = (storage: ReturnType<typeof createSpool>['storage']): Promise<Express.Multer.File> =>
  new Promise((resolve, reject) => {
    const file = {
      fieldname: 'photos',
      originalname: 'a.jpg',
      stream: Readable.from([Buffer.from('abc')]),
    } as unknown as Express.Multer.File
    storage._handleFile(request, file, (error, info) =>
      error ? reject(error) : resolve({ ...file, ...info } as Express.Multer.File),
    )
  })

describe('createSpool', () => {
  it('reports a failed removal to multer as an Error, whatever was thrown', async () => {
    for (const failure of [new Error('EBUSY'), 'not even an error']) {
      const { storage } = createSpool({
        stagedUploads: storeWhoseRemoveFails(failure),
        directory: '/staging',
        maxBytesPerRequest: 100,
      })
      const file = await handle(storage)

      const outcome = await new Promise<unknown>((resolve) =>
        storage._removeFile(request, file, (error) => resolve(error)),
      )

      expect(outcome).toBeInstanceOf(Error)
    }
  })

  it('answers the file it staged with the store’s path and size', async () => {
    const { storage } = createSpool({
      stagedUploads: storeWhoseRemoveFails(new Error('unused')),
      directory: '/staging',
      maxBytesPerRequest: 100,
    })

    const file = await handle(storage)

    expect(file.path).toBe('/staging/a.part')
    expect(file.size).toBe(3)
  })
})

describe('createSpool with a store that has wired nothing yet', () => {
  it('never throws a sink destroyed in that gap at the process', async () => {
    let wired: () => void = () => undefined
    const gap = new Promise<void>((resolve) => (wired = resolve))
    const store: StagedUploadStore = {
      read: async () => new Uint8Array(),
      // Awaits before touching the stream, as a real store does while it makes its directory.
      write: async (source) => {
        await gap
        for await (const chunk of source) void chunk
        return { path: '/staging/a.part', bytes: 0 }
      },
      remove: async () => undefined,
    }
    const { storage } = createSpool({
      stagedUploads: store,
      directory: '/staging',
      maxBytesPerRequest: 10,
    })
    const uncaught: unknown[] = []
    const onUncaught = (error: unknown): number => uncaught.push(error)
    process.on('uncaughtException', onUncaught)
    try {
      const stream = new PassThrough()
      const file = {
        fieldname: 'photos',
        originalname: 'a.jpg',
        stream,
      } as unknown as Express.Multer.File
      storage._handleFile(request, file, () => undefined)

      stream.destroy()
      await new Promise((resolve) => setImmediate(resolve))

      expect(uncaught).toEqual([])
      wired()
    } finally {
      process.off('uncaughtException', onUncaught)
    }
  })
})

describe('createSpool with the real store', () => {
  it('answers a source that closes at once and never throws it at the process', async () => {
    const { deps } = buildHarness({ routes: () => undefined })
    const directory = mkdtempSync(join(tmpdir(), 'eventslide-spoolunit-'))
    const { storage } = createSpool({
      stagedUploads: deps.stagedUploads,
      directory,
      maxBytesPerRequest: 1_000,
    })
    const uncaught: unknown[] = []
    const onUncaught = (error: unknown): number => uncaught.push(error)
    process.on('uncaughtException', onUncaught)
    try {
      const stream = new PassThrough()
      const file = {
        fieldname: 'photos',
        originalname: 'a.jpg',
        stream,
      } as unknown as Express.Multer.File
      const outcome = new Promise<unknown>((resolve) =>
        storage._handleFile(request, file, (error) => resolve(error)),
      )

      // Closed before the store has done anything: its pipeline is not wired yet.
      stream.destroy()

      expect(await outcome).toBeInstanceOf(Error)
      await new Promise((resolve) => setImmediate(resolve))
      expect(uncaught).toEqual([])
      expect(readdirSync(directory)).toEqual([])
    } finally {
      process.off('uncaughtException', onUncaught)
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
