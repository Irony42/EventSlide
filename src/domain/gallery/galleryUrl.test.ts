import { describe, expect, it } from 'vitest'
import { galleryUrl } from './galleryUrl'

describe('galleryUrl', () => {
  it('is a path on the public origin', () => {
    expect(galleryUrl('https://app.example.test', 'abc')).toBe('https://app.example.test/g/abc')
  })

  it('escapes what the token holds that a path would not', () => {
    expect(galleryUrl('https://a.test', 'a/b c')).toBe('https://a.test/g/a%2Fb%20c')
  })
})
