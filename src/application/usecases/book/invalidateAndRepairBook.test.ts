import { describe, expect, it } from 'vitest'
import { asEventId, asGuestbookEntryId, asPhotoId } from '../../../domain/shared/ids'
import type { BookDraftRepairer } from '../../ports/bookDraftRepairer'
import { CapturingLogger } from '../../testing/capturingLogger'
import { makeInvalidateAndRepairBook } from './invalidateAndRepairBook'

const EVENT = asEventId('event-1')
const removed = { photoIds: [asPhotoId('p1')], messageIds: [asGuestbookEntryId('m1')] }

const scene = (repair: BookDraftRepairer['repair'] = async () => undefined) => {
  const order: string[] = []
  const logger = new CapturingLogger()
  const hook = makeInvalidateAndRepairBook({
    invalidate: async (_event, reason, ids) => {
      order.push(`invalidate:${reason}:${JSON.stringify(ids ?? null)}`)
    },
    repairer: {
      repair: async (event, ids) => {
        order.push(`repair:${event}:${JSON.stringify(ids ?? null)}`)
        await repair(event, ids)
      },
    },
    logger,
  })
  return { hook, order, logger }
}

describe('the composed book hook', () => {
  it('retires the book, then repairs the draft with the same ids', async () => {
    const { hook, order } = scene()

    await hook(EVENT, 'photoRemoved', removed)

    expect(order).toEqual([
      `invalidate:photoRemoved:${JSON.stringify(removed)}`,
      `repair:event-1:${JSON.stringify(removed)}`,
    ])
  })

  it('repairs without ids for a message path that has none', async () => {
    const { hook, order } = scene()

    await hook(EVENT, 'messageRemoved')

    expect(order).toEqual(['invalidate:messageRemoved:null', 'repair:event-1:null'])
  })

  it('does not repair for a caption edit, which removes nothing', async () => {
    const { hook, order } = scene()

    await hook(EVENT, 'captionChanged')

    expect(order).toEqual(['invalidate:captionChanged:null'])
  })

  it('swallows a repair failure and logs it without any text', async () => {
    const { hook, logger } = scene(async () => {
      throw new Error('Léa wrote: secret words')
    })

    await expect(hook(EVENT, 'photoRemoved', removed)).resolves.toBeUndefined()

    const logged = JSON.stringify(logger.lines)
    expect(logged).toContain('could not repair')
    expect(logged).not.toContain('secret')
    expect(logged).not.toContain('Léa')
  })

  it('still repairs when the retirement throws, and never throws itself', async () => {
    const order: string[] = []
    const hook = makeInvalidateAndRepairBook({
      invalidate: async () => {
        throw new Error('disk')
      },
      repairer: { repair: async () => void order.push('repair') },
      logger: new CapturingLogger(),
    })

    await expect(hook(EVENT, 'photoRemoved', removed)).resolves.toBeUndefined()
    expect(order).toEqual(['repair'])
  })

  it('swallows a repair failure that is not an Error', async () => {
    const { hook } = scene(async () => {
      throw 'plain'
    })

    await expect(hook(EVENT, 'messageRemoved')).resolves.toBeUndefined()
  })
})
