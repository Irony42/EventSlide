import { describe, expect, it } from 'vitest'
import { requestBookBody } from './requestSchemas'

describe('requestBookBody from a draft (spec 47)', () => {
  it('takes the revision and the host\u2019s yes, nothing else', () => {
    expect(
      requestBookBody.safeParse({ fromDraft: { revision: 3 }, acknowledged: true }).success,
    ).toBe(true)
    expect(
      requestBookBody.safeParse({ fromDraft: { revision: 3 }, acknowledged: true, title: 'x' })
        .success,
    ).toBe(false)
    expect(
      requestBookBody.safeParse({ fromDraft: { revision: 0 }, acknowledged: true }).success,
    ).toBe(false)
  })

  it('refuses a draft request that is not acknowledged', () => {
    expect(requestBookBody.safeParse({ fromDraft: { revision: 3 } }).success).toBe(false)
    expect(
      requestBookBody.safeParse({ fromDraft: { revision: 3 }, acknowledged: false }).success,
    ).toBe(false)
  })
})
