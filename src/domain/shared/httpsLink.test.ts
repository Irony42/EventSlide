import { describe, expect, it } from 'vitest'
import { hostOfHttpsLink, httpsLinkOf } from './httpsLink'

describe('httpsLinkOf', () => {
  it('keeps an https address with a path, a query and a fragment, trimmed', () => {
    expect(httpsLinkOf('  https://www.leetchi.com/c/mariage-lea?x=1#top ', 300)).toBe(
      'https://www.leetchi.com/c/mariage-lea?x=1#top',
    )
    expect(httpsLinkOf('https://hotel.example.fr:8443/booking', 300)).toBe(
      'https://hotel.example.fr:8443/booking',
    )
  })

  it.each([
    ['http://www.leetchi.com/c/x', 'not https'],
    ['javascript:alert(1)', 'a script'],
    ['https://user:pass@www.leetchi.com/', 'credentials'],
    ['https://user@www.leetchi.com/', 'a user name'],
    ['https://192.168.1.10/', 'an IP address'],
    ['https://localhost/', 'a host with no dot'],
    ['https://www.leetchi.com/a b', 'a space in the path'],
    ['www.leetchi.com', 'no scheme'],
    ['', 'nothing'],
  ])('refuses %s (%s)', (raw) => {
    expect(httpsLinkOf(raw, 300)).toBeNull()
  })

  it('refuses a control or format character in the path: a right-to-left override, a NUL', () => {
    const rlo = String.fromCharCode(0x202e)
    const nul = String.fromCharCode(0)
    expect(httpsLinkOf(`https://www.leetchi.com/c/${rlo}gpj.exe`, 300)).toBeNull()
    expect(httpsLinkOf(`https://www.leetchi.com/c/a${nul}b`, 300)).toBeNull()
  })

  it('accepts a punycode host, which the page then shows as it is', () => {
    expect(httpsLinkOf('https://xn--pple-43d.com/', 300)).toBe('https://xn--pple-43d.com/')
    expect(hostOfHttpsLink('https://xn--pple-43d.com/')).toBe('xn--pple-43d.com')
  })

  it('refuses an address one character past the limit, counted in characters', () => {
    const exactly = `https://a.fr/${'é'.repeat(20 - 'https://a.fr/'.length)}`
    expect(httpsLinkOf(exactly, 20)).toBe(exactly)
    expect(httpsLinkOf(`${exactly}é`, 20)).toBeNull()
  })
})

describe('hostOfHttpsLink', () => {
  it('is the host name in lower case, without port or path', () => {
    expect(hostOfHttpsLink('https://WWW.Leetchi.com:443/c/x?y#z')).toBe('www.leetchi.com')
  })

  it('reads nothing past 2000 characters', () => {
    expect(hostOfHttpsLink(`https://a.fr/${'a'.repeat(2_000)}`)).toBeNull()
  })

  it('is null for what the rule refuses', () => {
    expect(hostOfHttpsLink('http://www.leetchi.com/')).toBeNull()
    expect(hostOfHttpsLink('https://user@www.leetchi.com/')).toBeNull()
  })
})
