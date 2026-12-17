import { EventEmitter } from 'node:events'
import type { Request, Response } from 'express'
import { describe, expect, it } from 'vitest'
import type { EventId } from '../../../domain/shared/ids'
import { ERROR_CODE_LOCAL } from '../presenters/send'
import { countUploadRefusals } from './uploadRefusalCounter'

const EVENT = 'event-1' as EventId

const run = (options: {
  code?: unknown
  event?: boolean
  rehearsal?: boolean
  finish?: boolean
}) => {
  const counted: { eventId: EventId; metric: string }[] = []
  const res = Object.assign(new EventEmitter(), {
    locals: options.code === undefined ? {} : { [ERROR_CODE_LOCAL]: options.code },
  })
  const req = {
    context: {
      ...(options.event === false ? {} : { event: { id: EVENT } }),
      guest: { guest: { isTest: options.rehearsal === true } },
    },
  }
  let nexted = false
  countUploadRefusals((eventId, metric) => counted.push({ eventId, metric }))(
    req as unknown as Request,
    res as unknown as Response,
    () => {
      nexted = true
    },
  )
  const before = [...counted]
  if (options.finish !== false) res.emit('finish')
  return { counted, before, nexted }
}

describe('countUploadRefusals', () => {
  it('counts a busy answer once the response is finished, not before, and lets the request go on', () => {
    const { counted, before, nexted } = run({ code: 'upload.busy' })

    expect(nexted).toBe(true)
    expect(before).toEqual([])
    expect(counted).toEqual([{ eventId: EVENT, metric: 'uploadBusy' }])
  })

  it('counts a full clip queue as busy and an oversized request as too large', () => {
    expect(run({ code: 'clip.queueFull' }).counted[0]?.metric).toBe('uploadBusy')
    expect(run({ code: 'upload.tooLarge' }).counted[0]?.metric).toBe('uploadTooLarge')
  })

  it('counts nothing for another code, no code, or a code that is not text', () => {
    expect(run({ code: 'auth.forbidden' }).counted).toEqual([])
    expect(run({}).counted).toEqual([])
    expect(run({ code: 42 }).counted).toEqual([])
  })

  it('counts nothing without an event, and nothing for the rehearsal’s guest', () => {
    expect(run({ code: 'upload.busy', event: false }).counted).toEqual([])
    expect(run({ code: 'upload.busy', rehearsal: true }).counted).toEqual([])
  })
})
