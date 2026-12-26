import type { RequestHandler } from 'express'
import type { EventId } from '../../../domain/shared/ids'
import { refusalMetricOfCode, type UploadRefusalMetric } from '../../../domain/stats/statsMetric'
import { ERROR_CODE_LOCAL } from '../presenters/send'
import { isOwnShareRefusal } from './rateLimit'

/**
 * Counts the uploads the box turned away with an HTTP answer (spec 44, section 5.2): `upload.busy` (a slot, the
 * photograph queue) and a full clip queue as busy, `upload.tooLarge` (multer's limit, the request's total) as too
 * large. Mounted on the guest's upload routes right after `requireGuest`, so the event is known.
 *
 * It reads the code the answer **was sent with** (`res.locals`, the one the access log reads), once the response
 * is finished, so every way of refusing counts the same and none can be missed by a new limiter. A refused
 * rehearsal upload is not a guest's and is left out, and so is a guest refused for their own share of the places:
 * the box had room. The quota is not here: it is decided per file, inside the
 * use cases, and is counted there. `record` must not throw and is never awaited: a statistic never delays or
 * changes an answer.
 */
export const countUploadRefusals =
  (record: (eventId: EventId, metric: UploadRefusalMetric) => void): RequestHandler =>
  (req, res, next) => {
    res.once('finish', () => {
      const code: unknown = res.locals[ERROR_CODE_LOCAL]
      if (typeof code !== 'string') return
      const metric = refusalMetricOfCode(code)
      const event = req.context.event
      if (metric === null || event === undefined) return
      if (req.context.guest?.guest.isTest === true) return
      if (isOwnShareRefusal(res)) return
      record(event.id, metric)
    })
    next()
  }
