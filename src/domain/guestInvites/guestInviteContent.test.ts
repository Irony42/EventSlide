import { describe, expect, it } from 'vitest'
import type { Result } from '../shared/result'
import type { DomainError } from '../shared/errors'
import {
  applyContentPatch,
  contentEquals,
  restoreContent,
  type GuestInviteContent,
  type GuestInviteContentPatch,
} from './guestInviteContent'

const BLANK: GuestInviteContent = {
  title: null,
  startsAt: null,
  startTimeKnown: false,
  endsAt: null,
  timeZone: null,
  venueName: null,
  address: null,
  message: null,
  language: 'fr',
  practicalInfo: [],
  addressAfterReply: false,
}

const START = '2026-12-13T18:00:00Z'
const WITH_DATE: GuestInviteContent = {
  ...BLANK,
  startsAt: new Date(START),
  startTimeKnown: true,
  timeZone: 'Europe/Paris',
}

const code = (result: Result<unknown, DomainError>): string | null =>
  result.ok ? null : result.error.code

const patched = (patch: GuestInviteContentPatch, from: GuestInviteContent = BLANK) =>
  applyContentPatch(from, patch)

describe('guest invitation content', () => {
  describe('title', () => {
    it('keeps eighty characters and refuses eighty-one', () => {
      expect(code(patched({ title: 'x'.repeat(80) }))).toBeNull()
      expect(code(patched({ title: 'x'.repeat(81) }))).toBe('guestInvite.titleTooLong')
    })

    it('counts a character a reader sees, not a UTF-16 unit', () => {
      expect(code(patched({ title: '🎉'.repeat(80) }))).toBeNull()
    })

    it('folds a pasted line break to a space and treats a blank title as none', () => {
      const made = patched({ title: '  Léa fête\nses 40 ans ' })
      expect(made.ok && made.value.title).toBe('Léa fête ses 40 ans')
      const cleared = patched({ title: '   ' }, { ...BLANK, title: 'Avant' })
      expect(cleared.ok && cleared.value.title).toBeNull()
    })

    it('refuses what is not text', () => {
      expect(code(patched({ title: 3 }))).toBe('guestInvite.titleInvalid')
    })
  })

  describe('place', () => {
    it('bounds the venue name at eighty characters on one line', () => {
      expect(code(patched({ venueName: 'x'.repeat(80) }))).toBeNull()
      expect(code(patched({ venueName: 'x'.repeat(81) }))).toBe('guestInvite.venueTooLong')
      expect(code(patched({ venueName: 4 }))).toBe('guestInvite.venueInvalid')
    })

    it('bounds the address at 160 characters and two lines', () => {
      expect(code(patched({ address: 'a\nb' }))).toBeNull()
      expect(code(patched({ address: 'a\nb\nc' }))).toBe('guestInvite.addressTooManyLines')
      expect(code(patched({ address: 'x'.repeat(160) }))).toBeNull()
      expect(code(patched({ address: 'x'.repeat(161) }))).toBe('guestInvite.addressTooLong')
      expect(code(patched({ address: {} }))).toBe('guestInvite.addressInvalid')
    })
  })

  describe('message', () => {
    it('bounds the word at 500 characters and eight lines', () => {
      expect(code(patched({ message: 'x'.repeat(500) }))).toBeNull()
      expect(code(patched({ message: 'x'.repeat(501) }))).toBe('guestInvite.messageTooLong')
      expect(code(patched({ message: 'a\n'.repeat(7) + 'a' }))).toBeNull()
      expect(code(patched({ message: 'a\n'.repeat(8) + 'a' }))).toBe(
        'guestInvite.messageTooManyLines',
      )
      expect(code(patched({ message: 1 }))).toBe('guestInvite.messageInvalid')
    })

    it('keeps a link as plain text: it is never turned into anything', () => {
      const made = patched({ message: 'Voir https://exemple.test <b>ici</b>' })
      expect(made.ok && made.value.message).toBe('Voir https://exemple.test <b>ici</b>')
    })

    it('clears the address and the word with null', () => {
      const made = patched(
        { address: null, message: null },
        { ...BLANK, address: 'a', message: 'b' },
      )
      expect(made.ok && made.value).toMatchObject({ address: null, message: null })
    })

    it('treats an empty word as none', () => {
      const made = patched({ message: ' \n ' }, { ...BLANK, message: 'Avant' })
      expect(made.ok && made.value.message).toBeNull()
    })
  })

  describe('language', () => {
    it('is one of the seven', () => {
      const made = patched({ language: 'de' })
      expect(made.ok && made.value.language).toBe('de')
      expect(code(patched({ language: 'pl' }))).toBe('guestInvite.languageInvalid')
    })
  })

  it('leaves a field the save does not name as it was', () => {
    const made = patched({ message: 'Venez' }, { ...WITH_DATE, title: 'Fête' })
    expect(made.ok && made.value).toMatchObject({ title: 'Fête', message: 'Venez' })
    expect(made.ok && made.value.startsAt?.toISOString()).toBe('2026-12-13T18:00:00.000Z')
  })

  describe('practical information and the address kept for those who come (spec 33)', () => {
    const dress = { kind: 'dress', text: 'Chic' }

    it('applies a list of blocks, and leaves it as it was when the patch does not name it', () => {
      const saved = applyContentPatch(BLANK, { practicalInfo: [dress] })
      expect(saved.ok && saved.value.practicalInfo).toEqual([
        { kind: 'dress', title: null, text: 'Chic', url: null },
      ])
      if (!saved.ok) return
      const untouched = applyContentPatch(saved.value, { title: 'Fête' })
      expect(untouched.ok && untouched.value.practicalInfo).toEqual(saved.value.practicalInfo)
    })

    it('passes a refused block on with its own code', () => {
      expect(
        code(applyContentPatch(BLANK, { practicalInfo: [{ ...dress, url: 'http://a.fr' }] })),
      ).toBe('guestInvite.practicalUrlInvalid')
    })

    it('switches the address on and off, and refuses what is not a boolean', () => {
      const on = applyContentPatch(BLANK, { addressAfterReply: true })
      expect(on.ok && on.value.addressAfterReply).toBe(true)
      if (!on.ok) return
      expect(applyContentPatch(on.value, {}).ok && on.value.addressAfterReply).toBe(true)
      const off = applyContentPatch(on.value, { addressAfterReply: false })
      expect(off.ok && off.value.addressAfterReply).toBe(false)
      expect(code(applyContentPatch(BLANK, { addressAfterReply: 'yes' }))).toBe(
        'guestInvite.addressAfterReplyInvalid',
      )
    })

    it('counts a change of either as a change, and the same values as none', () => {
      const item = { kind: 'dress' as const, title: null, text: 'Chic', url: null }
      expect(contentEquals(BLANK, { ...BLANK, practicalInfo: [item] })).toBe(false)
      expect(contentEquals(BLANK, { ...BLANK, addressAfterReply: true })).toBe(false)
      expect(
        contentEquals(
          { ...BLANK, practicalInfo: [item] },
          { ...BLANK, practicalInfo: [{ ...item }] },
        ),
      ).toBe(true)
    })
  })

  describe('restoreContent (the read path never fails)', () => {
    const RAW = {
      title: 'Fête',
      startsAt: START,
      startTimeKnown: true,
      endsAt: '2026-12-14T02:00:00Z',
      timeZone: 'Europe/Paris',
      venueName: 'Salle',
      address: 'Rue 1',
      message: 'Venez',
      language: 'it',
      practicalInfo: null,
      addressAfterReply: 0,
    }

    it('reads a healthy row as it is', () => {
      const content = restoreContent(RAW, 'fr')
      expect(content).toMatchObject({
        title: 'Fête',
        timeZone: 'Europe/Paris',
        venueName: 'Salle',
        address: 'Rue 1',
        message: 'Venez',
        language: 'it',
      })
      expect(content.endsAt?.toISOString()).toBe('2026-12-14T02:00:00.000Z')
    })

    it('drops a piece the rules refuse instead of failing, and falls back to the language given', () => {
      const content = restoreContent(
        {
          ...RAW,
          title: 'x'.repeat(500),
          message: 12,
          language: 'xx',
          venueName: undefined,
          address: undefined,
        },
        'de',
      )
      expect(content).toMatchObject({
        title: null,
        message: null,
        venueName: null,
        address: null,
        language: 'de',
      })
    })

    it('reads the stored blocks and the switch back, leniently', () => {
      const content = restoreContent(
        {
          ...RAW,
          practicalInfo: [{ kind: 'stay', text: 'Hôtel' }, { kind: 'x' }],
          addressAfterReply: 1,
        },
        'fr',
      )
      expect(content.practicalInfo).toEqual([
        { kind: 'stay', title: null, text: 'Hôtel', url: null },
      ])
      expect(content.addressAfterReply).toBe(true)
      expect(restoreContent({ ...RAW, addressAfterReply: true }, 'fr').addressAfterReply).toBe(true)
      expect(restoreContent({ ...RAW, addressAfterReply: 7 }, 'fr').addressAfterReply).toBe(false)
      expect(restoreContent(RAW, 'fr')).toMatchObject({
        practicalInfo: [],
        addressAfterReply: false,
      })
    })

    it('reads a column that is absent as no value', () => {
      const content = restoreContent({ ...RAW, title: undefined, message: undefined }, 'fr')
      expect(content).toMatchObject({ title: null, message: null })
    })

    it('reads a lost zone as Europe/Paris, keeping the start', () => {
      const content = restoreContent({ ...RAW, timeZone: 'Mars/Olympus' }, 'fr')
      expect(content.timeZone).toBe('Europe/Paris')
      expect(content.startsAt?.toISOString()).toBe('2026-12-13T18:00:00.000Z')
    })

    it('drops an end that is not after the start or is too far from it', () => {
      expect(restoreContent({ ...RAW, endsAt: START }, 'fr').endsAt).toBeNull()
      expect(restoreContent({ ...RAW, endsAt: '2026-12-21T00:00:00Z' }, 'fr').endsAt).toBeNull()
      expect(restoreContent({ ...RAW, endsAt: 'soon' }, 'fr').endsAt).toBeNull()
      expect(restoreContent({ ...RAW, endsAt: null }, 'fr').endsAt).toBeNull()
    })

    it('drops a start that does not parse', () => {
      const content = restoreContent({ ...RAW, startsAt: 'later' }, 'fr')
      expect(content.startsAt).toBeNull()
      expect(content.endsAt).toBeNull()
    })
  })
})
