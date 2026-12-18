import { describe, expect, it } from 'vitest'
import { addressKey, GUEST_ADDRESS_MAX_CHARS, maskAddress, parseGuestAddress } from './guestAddress'

const parsed = (raw: unknown): string | null => {
  const result = parseGuestAddress(raw)
  return result.ok ? result.value : null
}

describe('parseGuestAddress', () => {
  it('lower-cases and trims an address', () => {
    expect(parsed('  Lea.Martin@Example.FR ')).toBe('lea.martin@example.fr')
  })

  it('accepts a punycode top-level domain and a subdomain', () => {
    expect(parsed('lea@mail.example.xn--p1ai')).toBe('lea@mail.example.xn--p1ai')
    expect(parsed('lea@example.co')).toBe('lea@example.co')
  })

  it('keeps an apostrophe in the local part, which is a real address', () => {
    expect(parsed("o'brien@example.org")).toBe("o'brien@example.org")
  })

  it.each([
    ['a@b.example,c@d.example', 'a list'],
    ['a@b.example c@d.example', 'two mailboxes'],
    ['Lea <lea@example.fr>', 'a display name'],
    ['"lea"@example.fr', 'a quote'],
    ['lea@example.fr\r\nBcc: x@y.z', 'a header injection'],
    ['lea@example.fr\n', 'a trailing line break'],
    ['lea@exam\u0000ple.fr', 'a NUL'],
    ['lea@exam\u0085ple.fr', 'a C1 control'],
    ['lea', 'no domain'],
    ['@example.fr', 'no local part'],
    ['lea@localhost', 'a host with no dot'],
    ['lea@intranet', 'a single label'],
    ['lea@[127.0.0.1]', 'an address literal'],
    ['lea@exam[ple.fr', 'a bracket'],
    ['lea@example.f', 'a one-letter top-level domain'],
    ['lea@example.123', 'a numeric top-level domain'],
    ['lea@.example.fr', 'an empty label'],
    ['lea@example..fr', 'two dots'],
    ['lea@example.fr.', 'a trailing dot'],
    ['', 'nothing'],
    ['   ', 'blanks'],
  ])('refuses %j: %s', (raw) => {
    const result = parseGuestAddress(raw)

    expect(result.ok).toBe(false)
    expect(!result.ok && result.error.code).toBe('rsvp.emailInvalid')
  })

  it.each([42, null, undefined, {}, ['a@b.fr']])('refuses %j, which is not text', (raw) => {
    expect(parsed(raw)).toBeNull()
  })

  it('accepts 254 characters and refuses 255', () => {
    const local = 'a'.repeat(GUEST_ADDRESS_MAX_CHARS - '@b.fr'.length)

    expect(parsed(`${local}@b.fr`)).toHaveLength(GUEST_ADDRESS_MAX_CHARS)
    expect(parsed(`${local}a@b.fr`)).toBeNull()
  })
})

describe('maskAddress', () => {
  it('shows the first character, three stars and the domain', () => {
    expect(maskAddress('lea.martin@example.fr')).toBe('l***@example.fr')
  })

  it('does not cut a character in half', () => {
    expect(maskAddress('😀x@example.fr')).toBe('😀***@example.fr')
  })

  it('reads the domain after the last @', () => {
    expect(maskAddress('a@b@example.fr')).toBe('a***@example.fr')
  })

  it('does not show a one-character local part: it would be the whole of it', () => {
    expect(maskAddress('a@example.fr')).toBe('*@example.fr')
    expect(maskAddress('😀@example.fr')).toBe('*@example.fr')
    expect(maskAddress('ab@example.fr')).toBe('a***@example.fr')
  })

  it('has no first character to show when the local part is empty', () => {
    expect(maskAddress('@example.fr')).toBe('***@example.fr')
  })
})

describe('addressKey', () => {
  const hash = (text: string): string => `h(${text})`

  it('digests the normalised address, so two spellings of one mailbox are one key', () => {
    expect(addressKey(' Lea@Example.FR ', hash)).toBe('h(lea@example.fr)')
  })

  it('does not depend on an event: no salt', () => {
    expect(addressKey('lea@example.fr', hash)).toBe(addressKey('lea@example.fr', hash))
  })
})
