import type { Request } from 'express'
import { Readable } from 'node:stream'
import { describe, expect, it } from 'vitest'
import type { StagedUploadStore } from '../../../application/ports/stagedUploadStore'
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
