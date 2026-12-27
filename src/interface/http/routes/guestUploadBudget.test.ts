import { afterAll, describe, expect, it } from 'vitest'
import type { StagedUploadStore } from '../../../application/ports/stagedUploadStore'
import request from '../testing/request'
import { BASE, build, cookie, removeSpoolRoots, UPLOADS } from '../testing/photoSpoolHarness'

/**
 * The ceiling on everything one photo request may stage (docs/SECURITY.md §4), at its default:
 * the other spool suites inject a small one. The budget the route hands the store is asked
 * directly, so no test has to send 150 MB.
 */

afterAll(removeSpoolRoots)

const askTheBudget = async (maxBytes: number): Promise<boolean[]> => {
  const answers: boolean[] = []
  const subject = build({
    config: { uploads: { ...UPLOADS, maxBytes } },
    store: (real): StagedUploadStore => ({
      read: (path) => real.read(path),
      remove: (path) => real.remove(path),
      write: async (source, options) => {
        const staged = await real.write(source, options)
        const ceiling = Math.max(150_000_000, maxBytes)
        answers.push(options.budget(ceiling - staged.bytes), options.budget(1))
        return staged
      },
    }),
  })
  await request(subject.app)
    .post(`${BASE}/photos`)
    .set('Cookie', cookie(subject.token))
    .attach('photos', Buffer.from('some-bytes'), 'one.jpg')
  return answers
}

describe('the bytes one photo request may stage', () => {
  it('stops at 150 MB across the request, by default', async () => {
    expect(await askTheBudget(25_000_000)).toEqual([true, false])
  })

  it('never goes below the one file the operator allows', async () => {
    expect(await askTheBudget(200_000_000)).toEqual([true, false])
  })
})
