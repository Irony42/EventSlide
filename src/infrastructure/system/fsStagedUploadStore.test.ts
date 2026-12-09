import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PassThrough, Readable } from 'node:stream'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { StagedUploadBudgetExceeded } from '../../application/ports/stagedUploadStore'
import { fsStagedUploadStore } from './fsStagedUploadStore'

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'eventslide-staged-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('fsStagedUploadStore', () => {
  it('reads the file as a view over exactly its bytes', async () => {
    const path = join(dir, 'a.bin')
    await writeFile(path, Buffer.from([1, 2, 3, 4, 5]))

    const bytes = await fsStagedUploadStore.read(path)

    expect(Array.from(bytes)).toEqual([1, 2, 3, 4, 5])
    expect(bytes.byteLength).toBe(5)
  })

  it('rejects when the file does not exist', async () => {
    await expect(fsStagedUploadStore.read(join(dir, 'missing.bin'))).rejects.toThrow()
  })

  it('removes the file', async () => {
    const path = join(dir, 'b.bin')
    await writeFile(path, 'x')

    await fsStagedUploadStore.remove(path)

    expect(await readdir(dir)).toEqual([])
  })

  it('treats a file that is already gone as removed', async () => {
    await expect(fsStagedUploadStore.remove(join(dir, 'gone.bin'))).resolves.toBeUndefined()
  })

  it('rejects when the path cannot be removed for another reason', async () => {
    // A non-empty directory is not removed by a non-recursive `rm`, and `force` only
    // forgives a missing path.
    await writeFile(join(dir, 'inner'), 'x')

    await expect(fsStagedUploadStore.remove(dir)).rejects.toThrow()
  })

  describe('write', () => {
    const allow = (): boolean => true
    const chunks = (...parts: string[]): Readable =>
      Readable.from(parts.map((part) => Buffer.from(part)))

    it('streams the source into a new file and says where and how long', async () => {
      const written = await fsStagedUploadStore.write(chunks('hello ', 'world'), {
        directory: dir,
        budget: allow,
      })

      expect(written.bytes).toBe(11)
      expect(written.path.startsWith(dir)).toBe(true)
      expect((await readFile(written.path)).toString()).toBe('hello world')
    })

    it('survives a source destroyed with an error while the directory is still being made', async () => {
      const uncaught: unknown[] = []
      const onUncaught = (error: unknown): number => uncaught.push(error)
      process.on('uncaughtException', onUncaught)
      try {
        const source = new PassThrough()
        const written = fsStagedUploadStore.write(source, {
          directory: join(dir, 'late', '.uploads'),
          budget: allow,
        })

        // Before the store has awaited anything: no pipeline is wired yet, so the source's own
        // listener is the only thing standing between this error and the process.
        expect(source.listenerCount('error')).toBeGreaterThan(0)
        source.destroy(new Error('the client left'))

        await expect(written).rejects.toThrow('the client left')
        await new Promise((resolve) => setImmediate(resolve))
        expect(uncaught).toEqual([])
      } finally {
        process.off('uncaughtException', onUncaught)
      }
    })

    it('creates the directory when it is absent', async () => {
      const directory = join(dir, 'nested', '.uploads')

      const written = await fsStagedUploadStore.write(chunks('x'), { directory, budget: allow })

      expect(await readdir(directory)).toEqual([written.path.slice(directory.length + 1)])
    })

    it('names every file at random, so two writes never meet', async () => {
      const options = { directory: dir, budget: allow }

      const [a, b] = await Promise.all([
        fsStagedUploadStore.write(chunks('same'), options),
        fsStagedUploadStore.write(chunks('same'), options),
      ])

      expect(a.path).not.toBe(b.path)
      expect(await readdir(dir)).toHaveLength(2)
    })

    it('asks the budget for every chunk and refuses the one that crosses it, writing nothing past it', async () => {
      const asked: number[] = []
      let remaining = 8

      const outcome = fsStagedUploadStore.write(chunks('aaaa', 'bbbb', 'cccc', 'dddd'), {
        directory: dir,
        budget: (chunkBytes) => {
          asked.push(chunkBytes)
          if (chunkBytes > remaining) return false
          remaining -= chunkBytes
          return true
        },
      })

      await expect(outcome).rejects.toBeInstanceOf(StagedUploadBudgetExceeded)
      // Asked about the third chunk, refused, and never asked about a fourth.
      expect(asked).toEqual([4, 4, 4])
      // The partial file is gone before the promise settled.
      expect(await readdir(dir)).toEqual([])
    })

    it('removes the partial file when the source fails half way', async () => {
      const source = new PassThrough()
      const outcome = fsStagedUploadStore.write(source, { directory: dir, budget: allow })
      source.write('some bytes')
      await expect.poll(async () => (await readdir(dir)).length).toBe(1)

      source.destroy(new Error('socket hang up'))

      await expect(outcome).rejects.toThrow('socket hang up')
      expect(await readdir(dir)).toEqual([])
    })

    it('removes the partial file when the source is closed without ending', async () => {
      const source = new PassThrough()
      const outcome = fsStagedUploadStore.write(source, { directory: dir, budget: allow })
      source.write('some bytes')
      await expect.poll(async () => (await readdir(dir)).length).toBe(1)

      source.destroy()

      await expect(outcome).rejects.toThrow()
      expect(await readdir(dir)).toEqual([])
    })

    it('rejects, and leaves no file, when the directory cannot be created', async () => {
      await writeFile(join(dir, 'a-file'), 'x')

      await expect(
        fsStagedUploadStore.write(chunks('x'), {
          directory: join(dir, 'a-file', 'under'),
          budget: allow,
        }),
      ).rejects.toThrow()

      expect(await readdir(dir)).toEqual(['a-file'])
    })
  })
})
