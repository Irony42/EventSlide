import { describe, expect, it } from 'vitest'
import { FEEDBACK_OCCASIONS, isFeedbackOccasion } from './feedbackOccasion'

describe('isFeedbackOccasion', () => {
  it.each(FEEDBACK_OCCASIONS)('accepts %s', (occasion) => {
    expect(isFeedbackOccasion(occasion)).toBe(true)
  })
  it('refuses anything else', () => {
    expect(isFeedbackOccasion('funeral')).toBe(false)
    expect(isFeedbackOccasion(null)).toBe(false)
  })
})
