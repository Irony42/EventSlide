import { describe, expect, it } from 'vitest'
import {
  ADDRESS_CHANGES_PER_REPLY_PER_DAY,
  CHANGE_MAIL_DELAY_MS,
  CHANGE_MAIL_MIN_GAP_MS,
  CHANGE_MAILS_PER_EVENT,
  FREED_NOTICES_PER_EVENT,
  GUEST_MAIL_BATCH_SIZE,
  GUEST_MAILS_PER_EVENT_PER_DAY,
  RECEIPTS_PER_ADDRESS_PER_DAY,
  RECOVER_LINKS_MAX,
  RECOVER_TOKEN_TTL_MS,
  RECOVERS_PER_ADDRESS_PER_DAY,
  SAFE_LINE_MAX_CHARS,
  throttleScopeOfAddress,
  throttleScopeOfEvent,
} from './guestMailLimits'

describe('the ceilings of spec 45, section 4', () => {
  it('are the numbers the spec states', () => {
    expect(RECEIPTS_PER_ADDRESS_PER_DAY).toBe(5)
    expect(RECOVERS_PER_ADDRESS_PER_DAY).toBe(3)
    expect(GUEST_MAILS_PER_EVENT_PER_DAY).toBe(200)
    expect(ADDRESS_CHANGES_PER_REPLY_PER_DAY).toBe(3)
    expect(RECOVER_TOKEN_TTL_MS).toBe(3_600_000)
    expect(GUEST_MAIL_BATCH_SIZE).toBe(10)
    expect(CHANGE_MAIL_DELAY_MS).toBe(2 * 3_600_000)
    expect(CHANGE_MAIL_MIN_GAP_MS).toBe(24 * 3_600_000)
    expect(CHANGE_MAILS_PER_EVENT).toBe(3)
    expect(FREED_NOTICES_PER_EVENT).toBe(3)
    expect(RECOVER_LINKS_MAX).toBe(5)
    expect(SAFE_LINE_MAX_CHARS).toBe(80)
  })

  it('name the throttle scopes: an address by its key, an event by its id', () => {
    expect(throttleScopeOfAddress('abc')).toBe('addr:abc')
    expect(throttleScopeOfEvent('event-1')).toBe('event:event-1')
  })
})
