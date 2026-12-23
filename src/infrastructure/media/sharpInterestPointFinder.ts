import sharp from 'sharp'
import type { InterestPointFinder } from '../../application/ports/interestPointFinder'
import { autoFocalFrom } from '../../domain/photos/autoFocal'

/** The longer side of the crop asked for, and the short one of a picture that is nearly square. */
const SIDE = 256
const FLAT = 192

/**
 * `sharp`'s attention strategy on the thumbnail: `attentionX`/`attentionY` are pixels of the **resized image before the
 * crop**, so they are divided by that size.
 *
 * libvips only looks when there is something to cut, so the box asked for never has the picture's own shape: a square,
 * or a flat box for a picture that is nearly square itself.
 */
export const createSharpInterestPointFinder = (): InterestPointFinder => ({
  async find(bytes) {
    try {
      const { width, height, orientation } = await sharp(bytes, { failOn: 'error' }).metadata()
      if (width === undefined || height === undefined) return null
      const turned = (orientation ?? 1) >= 5
      const upright = { width: turned ? height : width, height: turned ? width : height }
      const nearlySquare = Math.abs(upright.width / upright.height - 1) < 0.1
      const box = { width: SIDE, height: nearlySquare ? FLAT : SIDE }
      const { info } = await sharp(bytes, { failOn: 'error' })
        .rotate()
        .resize(box.width, box.height, { fit: 'cover', position: sharp.strategy.attention })
        .raw()
        .toBuffer({ resolveWithObject: true })
      const scale = Math.max(box.width / upright.width, box.height / upright.height)
      return autoFocalFrom(
        { x: info.attentionX, y: info.attentionY },
        { width: Math.round(upright.width * scale), height: Math.round(upright.height * scale) },
      )
    } catch {
      return null
    }
  },
})
