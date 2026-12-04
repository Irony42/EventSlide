import { describe, expect, it } from 'vitest'
import {
  FINISHED_MIN_PHOTOS,
  OFFER_WINDOW_MS,
  QUIET_MS,
  finishedAt,
  offerableFinish,
  type FinishFacts,
} from './finishedEvent'

const NOW = new Date('2026-12-04T12:00:00.000Z')
const hoursAgo = (h: number): Date => new Date(NOW.getTime() - h * 3_600_000)

const live = (over: Partial<FinishFacts> = {}): FinishFacts => ({
  status: 'live',
  openedAt: hoursAgo(100),
  closedAt: null,
  guestPhotoCount: FINISHED_MIN_PHOTOS,
  lastPhotoAt: hoursAgo(40),
  ...over,
})

describe('finishedAt', () => {
  it('is the last photograph plus 36 hours for a live evening that went quiet', () => {
    expect(finishedAt(live(), NOW)).toEqual(new Date(hoursAgo(40).getTime() + QUIET_MS))
  })

  it('is not finished while the last photograph is under 36 hours old', () => {
    expect(finishedAt(live({ lastPhotoAt: hoursAgo(35) }), NOW)).toBeNull()
  })

  it('is finished exactly 36 hours after the last photograph', () => {
    expect(finishedAt(live({ lastPhotoAt: hoursAgo(36) }), NOW)).toEqual(NOW)
  })

  it('is not finished with fewer than 10 photographs, even when closed', () => {
    const facts = live({ guestPhotoCount: 9, status: 'closed', closedAt: hoursAgo(2) })
    expect(finishedAt(facts, NOW)).toBeNull()
  })

  it('is not finished when it was never opened', () => {
    expect(finishedAt(live({ openedAt: null }), NOW)).toBeNull()
  })

  it('is the closing instant for a closed evening, however recent its photographs', () => {
    const facts = live({ status: 'closed', closedAt: hoursAgo(2), lastPhotoAt: hoursAgo(3) })
    expect(finishedAt(facts, NOW)).toEqual(hoursAgo(2))
  })

  it('is the closing instant for an archived evening', () => {
    const facts = live({ status: 'archived', closedAt: hoursAgo(5) })
    expect(finishedAt(facts, NOW)).toEqual(hoursAgo(5))
  })

  it('falls back to the quiet instant for a closed evening that has no closing date', () => {
    expect(finishedAt(live({ status: 'closed', closedAt: null }), NOW)).toEqual(
      new Date(hoursAgo(40).getTime() + QUIET_MS),
    )
  })

  it('is not finished when no instant can be found for it', () => {
    expect(finishedAt(live({ lastPhotoAt: null }), NOW)).toBeNull()
  })

  it('ignores a draft that kept a stale closing date: it counts from its photographs', () => {
    const facts = live({ status: 'live', closedAt: hoursAgo(1), lastPhotoAt: hoursAgo(37) })
    expect(finishedAt(facts, NOW)).toEqual(hoursAgo(1))
  })
})

describe('offerableFinish', () => {
  it('offers an evening finished 60 days ago exactly', () => {
    const end = new Date(NOW.getTime() - OFFER_WINDOW_MS)
    const facts = live({ status: 'closed', closedAt: end })
    expect(offerableFinish(facts, NOW)).toEqual(end)
  })

  it('does not offer an evening finished more than 60 days ago', () => {
    const facts = live({
      status: 'closed',
      closedAt: new Date(NOW.getTime() - OFFER_WINDOW_MS - 1),
    })
    expect(offerableFinish(facts, NOW)).toBeNull()
  })

  it('does not offer an evening that is not finished', () => {
    expect(offerableFinish(live({ lastPhotoAt: hoursAgo(1) }), NOW)).toBeNull()
  })
})
