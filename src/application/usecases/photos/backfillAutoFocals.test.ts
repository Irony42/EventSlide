import { describe, expect, it } from 'vitest'
import { ContentHash } from '../../../domain/photos/contentHash'
import { asEventId, asPhotoId } from '../../../domain/shared/ids'
import { aPhoto } from '../../testing/builders'
import { createFakeInterestPointFinder } from '../../testing/fakeInterestPointFinder'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { InMemoryMediaStore } from '../../testing/inMemoryMediaStore'
import { makeBackfillAutoFocals } from './backfillAutoFocals'

const WEDDING = asEventId('wedding')
const GALA = asEventId('gala')
const hashOf = (digit: string): ContentHash => {
  const hash = ContentHash.create(digit.repeat(64))
  if (!hash.ok) throw new Error('fixture')
  return hash.value
}

const scene = async (options: { readonly busy?: () => boolean } = {}) => {
  const photos = new FakePhotoRepository()
  const media = new InMemoryMediaStore()
  const finder = createFakeInterestPointFinder({ x: 0.2, y: 0.3 })
  const add = async (id: string, eventId: typeof WEDDING, digit: string, stored = true) => {
    await photos.save(aPhoto({ id, eventId, contentHash: digit.repeat(64) }))
    if (stored) await media.put(eventId, hashOf(digit), 'thumb', new Uint8Array([Number(digit)]))
  }
  const run = makeBackfillAutoFocals({ photos, media, finder, isBusy: options.busy ?? (() => false) })
  const pointOf = async (eventId: typeof WEDDING, id: string) =>
    (await photos.findById(eventId, asPhotoId(id)))?.autoFocal
  return { photos, media, finder, add, run, pointOf }
}

describe('backfillAutoFocals (spec 53, P2)', () => {
  it('finds the point of every event’s photographs from their thumbnail, and asks once', async () => {
    const { add, run, pointOf, finder } = await scene()
    await add('a', WEDDING, '1')
    await add('b', GALA, '2')

    expect(await run()).toEqual({ found: 2, unreadable: 0, interrupted: false })
    expect(await pointOf(WEDDING, 'a')).toEqual({ x: 0.2, y: 0.3 })
    expect(await pointOf(GALA, 'b')).toEqual({ x: 0.2, y: 0.3 })
    expect(await run()).toEqual({ found: 0, unreadable: 0, interrupted: false })
    expect(finder.seen).toHaveLength(2)
  })

  it('passes over a photograph it cannot read and goes on with the next', async () => {
    const { add, run, pointOf } = await scene()
    await add('a', WEDDING, '1', false)
    await add('b', WEDDING, '2')

    expect(await run()).toEqual({ found: 1, unreadable: 1, interrupted: false })
    expect(await pointOf(WEDDING, 'a')).toBeNull()
    expect(await pointOf(WEDDING, 'b')).toEqual({ x: 0.2, y: 0.3 })
  })

  it('counts a photograph the finder cannot read, and one that breaks the store, and carries on', async () => {
    const { add, photos, media, pointOf } = await scene()
    await add('a', WEDDING, '1')
    await add('b', WEDDING, '2')
    await add('c', WEDDING, '3')
    const finder = createFakeInterestPointFinder((bytes) => (bytes[0] === 1 ? null : { x: 1, y: 0 }))
    const run = makeBackfillAutoFocals({
      photos,
      media: {
        read: (eventId, hash, variant) =>
          hash.value.startsWith('2')
            ? Promise.reject(new Error('disk'))
            : media.read(eventId, hash, variant),
      },
      finder,
      isBusy: () => false,
    })

    expect(await run()).toEqual({ found: 1, unreadable: 2, interrupted: false })
    expect(await pointOf(WEDDING, 'c')).toEqual({ x: 1, y: 0 })
  })

  it('stops as soon as guests’ photographs are being processed', async () => {
    let busy = false
    const { add, run, pointOf } = await scene({
      busy: () => {
        const was = busy
        busy = true
        return was
      },
    })
    await add('a', WEDDING, '1')
    await add('b', WEDDING, '2')

    expect(await run()).toEqual({ found: 1, unreadable: 0, interrupted: true })
    expect(await pointOf(WEDDING, 'b')).toBeNull()
  })
})
