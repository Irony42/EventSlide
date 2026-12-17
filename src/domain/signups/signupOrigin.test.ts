import { describe, expect, it } from 'vitest'
import { SIGNUP_ORIGIN_BUCKETS, SIGNUP_ORIGINS, bucketOf, isSignupOrigin } from './signupOrigin'

describe('signup origin', () => {
  it('keeps only the three origins, anything else is none', () => {
    for (const origin of ['gallery', 'invitation', 'feed'])
      expect(isSignupOrigin(origin)).toBe(true)
    for (const hostile of [
      'direct',
      'Gallery',
      'gallery&x=1',
      ' gallery',
      'wall',
      '',
      'a'.repeat(500),
      'evt_01HZZZ',
      null,
      undefined,
      7,
      ['gallery'],
    ]) {
      expect(isSignupOrigin(hostile)).toBe(false)
    }
  })

  it('counts a request with no origin in the direct bucket', () => {
    expect(bucketOf(null)).toBe('direct')
    expect(bucketOf('feed')).toBe('feed')
  })

  it('lists the buckets as the origins plus direct, in a fixed order', () => {
    expect(SIGNUP_ORIGINS).toEqual(['gallery', 'invitation', 'feed'])
    expect(SIGNUP_ORIGIN_BUCKETS).toEqual(['gallery', 'invitation', 'feed', 'direct'])
  })
})
