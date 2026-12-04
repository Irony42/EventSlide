import { describe, expect, it } from 'vitest'
import type { EventId } from '../shared/ids'
import { chooseAsk, isAskChoice, type AskHistory } from './feedbackAsk'

const at = (day: number): Date => new Date(Date.UTC(2026, 10, day))
const c = (id: string, day: number) => ({ eventId: id as EventId, finishedAt: at(day) })
const NONE: AskHistory = { gaveFeedback: false, decision: null }

describe('chooseAsk', () => {
  it('asks about the most recent finished evening', () => {
    expect(chooseAsk([c('a', 1), c('b', 5), c('c', 3)], NONE)?.eventId).toBe('b')
  })

  it('asks about nothing without a finished evening', () => {
    expect(chooseAsk([], NONE)).toBeNull()
  })

  it('breaks a tie on the instant with the lower id, whatever the order read', () => {
    expect(chooseAsk([c('b', 4), c('a', 4)], NONE)?.eventId).toBe('a')
    expect(chooseAsk([c('a', 4), c('b', 4)], NONE)?.eventId).toBe('a')
  })

  it('never asks an account that gave a feedback', () => {
    expect(chooseAsk([c('a', 1)], { gaveFeedback: true, decision: null })).toBeNull()
  })

  it('never asks an account that answered "never"', () => {
    const decision = { choice: 'never' as const, eventId: 'a' as EventId, decidedAt: at(2) }
    expect(chooseAsk([c('z', 20)], { gaveFeedback: false, decision })).toBeNull()
  })

  it('after "later", asks only about an evening that finished after the decision', () => {
    const decision = { choice: 'later' as const, eventId: 'a' as EventId, decidedAt: at(10) }
    const history = { gaveFeedback: false, decision }
    expect(chooseAsk([c('a', 8), c('b', 10)], history)).toBeNull()
    expect(chooseAsk([c('a', 8), c('b', 11)], history)?.eventId).toBe('b')
  })

  it('after "later", never offers that evening again, even when a late photograph moves its end past the decision', () => {
    const decision = { choice: 'later' as const, eventId: 'a' as EventId, decidedAt: at(10) }
    expect(chooseAsk([c('a', 12)], { gaveFeedback: false, decision })).toBeNull()
  })
})

describe('isAskChoice', () => {
  it('knows the two choices', () => {
    expect(isAskChoice('later')).toBe(true)
    expect(isAskChoice('never')).toBe(true)
    expect(isAskChoice('now')).toBe(false)
    expect(isAskChoice(1)).toBe(false)
  })
})
