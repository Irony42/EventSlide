import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BOOK_FACE_FILES } from '../src/infrastructure/media/book/bookFonts'
import { copyServerAssets, runCli, SERVER_ASSET_DIRECTORIES } from './copyServerAssets'

const SRC = join(__dirname, '..', 'src')

describe('copyServerAssets', () => {
  it('copies the book fonts and their licence next to the compiled server', async () => {
    const out = await mkdtemp(join(tmpdir(), 'es-assets-'))
    try {
      await copyServerAssets(SRC, out)

      const copied = await readdir(join(out, 'infrastructure/media/fonts'))
      expect(copied).toEqual(await readdir(join(SRC, 'infrastructure/media/fonts')))
      for (const licence of ['Noto', 'Cormorant', 'Fraunces', 'Caveat', 'Inter']) {
        expect(copied).toContain('OFL-' + licence + '.txt')
      }
      // every face a style names is shipped (a new style's files included: the list is the renderer's own)
      for (const files of Object.values(BOOK_FACE_FILES)) {
        for (const file of Object.values(files)) expect(copied, file).toContain(file)
      }
      // every face a style names is shipped, with its licence: the styles fall back to Noto, not to nothing
      for (const face of [
        'CormorantGaramond-SemiBold.ttf',
        'CormorantGaramond-Italic.ttf',
        'Fraunces-Black.ttf',
        'Caveat-Bold.ttf',
        'Caveat-Regular.ttf',
        'Inter-Regular.ttf',
        'Inter-SemiBold.ttf',
        'NotoSans-Regular.ttf',
        'NotoSerif-Bold.ttf',
      ]) {
        expect(copied).toContain(face)
      }
    } finally {
      await rm(out, { recursive: true, force: true })
    }
  })

  it('names every directory the server reads at run time', async () => {
    expect(SERVER_ASSET_DIRECTORIES).toEqual(['infrastructure/media/fonts'])
  })

  it('exits 0 and says what it copied', async () => {
    const lines: string[] = []

    const code = await runCli(
      async () => ['a', 'b'],
      (line) => lines.push(line),
      () => undefined,
    )

    expect(code).toBe(0)
    expect(lines).toEqual(['Copied a, b to dist/server/'])
  })

  it('exits 1 with the reason when the copy fails, whatever was thrown', async () => {
    const lines: string[] = []
    const failing = (cause: unknown) => async (): Promise<readonly string[]> => {
      throw cause
    }

    expect(
      await runCli(
        failing(new Error('no source')),
        () => undefined,
        (l) => lines.push(l),
      ),
    ).toBe(1)
    expect(
      await runCli(
        failing('plain'),
        () => undefined,
        (l) => lines.push(l),
      ),
    ).toBe(1)
    expect(lines).toEqual(['no source', 'plain'])
  })
})
