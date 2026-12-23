import { describe, expect, it } from 'vitest'
import { album, drawOne, renderInputOf } from '../testing/renderFixtures'
import { drawPhoto } from './photos'

describe('a mission photograph on a grid of Magazine', () => {
  const drawn = async (caption: string | null) => {
    const input = await renderInputOf({ photos: album(8), options: { style: 'magazine' } })
    const page = input.plan.pages.find((p) => p.slots.length > 0)!
    return drawOne(
      input,
      'grid',
      (ctx) =>
        drawPhoto(ctx, page.slots[0]!.photoId, 'grid4', 0, {
          caption,
          author: null,
          mission: 'Un toast avec votre table',
          hearts: 0,
        }),
      { page },
    )
  }

  it('writes the mission on the foot of the photograph, where the next row cannot cover it', async () => {
    const { trace, ornaments } = await drawn(null)
    const line = trace.find((t) => t.text === 'Un toast avec votre table')!
    const photo = ornaments.find((o) => o.kind === 'print')!

    expect(ornaments.map((o) => o.kind)).toContain('bar')
    expect(line.y).toBeGreaterThanOrEqual(photo.y)
    expect(line.y + line.h).toBeLessThanOrEqual(photo.y + photo.h)
  })

  it('leaves the bar to the caption when the photograph has one', async () => {
    const { trace } = await drawn('Santé !')

    expect(trace.map((t) => t.text)).toEqual(['Santé !'])
  })
})
