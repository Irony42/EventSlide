import { describe, expect, it } from 'vitest'
import { aGuestInviteHost } from '../../../testing/renderWithProviders'
import {
  fieldOfCode,
  formFromInvite,
  inputFromForm,
  lineCount,
  type InvitationForm,
} from './invitationFormModel'

const BLANK = aGuestInviteHost({
  configured: false,
  enabled: false,
  url: null,
  title: null,
  startsAt: null,
  endsAt: null,
  timeZone: null,
  venueName: null,
  address: null,
  message: null,
  language: 'de',
  defaultStartsAt: '2027-12-11T18:00:00.000Z',
})

const FORM: InvitationForm = {
  title: 'Léa fête ses 40 ans',
  venueName: 'La Guinguette du Port',
  address: '12 quai de la Loire\n44000 Nantes',
  message: 'Apéro à 19 h.',
  language: 'fr',
  practicalInfo: [],
  addressAfterReply: false,
}

describe('formFromInvite', () => {
  it('starts an unwritten invitation from nothing but the reader’s language', () => {
    expect(formFromInvite(BLANK, 'fr')).toEqual({
      title: '',
      venueName: '',
      address: '',
      message: '',
      language: 'fr',
      practicalInfo: [],
      addressAfterReply: false,
    })
  })

  it('shows what was saved, in its own language', () => {
    expect(formFromInvite(aGuestInviteHost(), 'en')).toMatchObject({
      title: 'Léa fête ses 40 ans',
      language: 'fr',
    })
  })
})

describe('inputFromForm', () => {
  it('sends the text, and no date: the date is the evening’s (spec 54)', () => {
    expect(inputFromForm(FORM)).toEqual({
      ok: true,
      input: {
        title: 'Léa fête ses 40 ans',
        venueName: 'La Guinguette du Port',
        address: '12 quai de la Loire\n44000 Nantes',
        message: 'Apéro à 19 h.',
        language: 'fr',
        practicalInfo: [],
        addressAfterReply: false,
      },
    })
  })

  it('sends null for a field left empty, which clears it on the server', () => {
    const built = inputFromForm({ ...FORM, title: '  ', venueName: '', address: '', message: '\n' })

    expect(built.ok && built.input).toMatchObject({
      title: null,
      venueName: null,
      address: null,
      message: null,
    })
  })
})

describe('line counts', () => {
  it('counts lines as the server does: blank lines are not lines, every kind of break is one', () => {
    expect(lineCount('')).toBe(0)
    expect(lineCount('a')).toBe(1)
    expect(lineCount('a\nb')).toBe(2)
    expect(lineCount('a\r\n\r\nb\n\n')).toBe(2)
    expect(lineCount('a\u2028b\u2029c')).toBe(3)
    expect(lineCount('  \n a ')).toBe(1)
  })

  it('refuses an address of three lines and a word of nine before it is sent', () => {
    expect(inputFromForm({ ...FORM, address: 'a\nb\nc' })).toEqual({
      ok: false,
      field: 'address',
      reason: 'tooManyLines',
    })
    expect(inputFromForm({ ...FORM, message: Array(9).fill('x').join('\n') })).toEqual({
      ok: false,
      field: 'message',
      reason: 'tooManyLines',
    })
    expect(
      inputFromForm({ ...FORM, address: 'a\nb', message: Array(8).fill('x').join('\n') }).ok,
    ).toBe(true)
  })
})

describe('fieldOfCode', () => {
  it('ties a server code to the field it is about, and leaves the others to the summary', () => {
    expect(fieldOfCode('guestInvite.titleTooLong')).toBe('title')
    expect(fieldOfCode('guestInvite.venueInvalid')).toBe('venueName')
    expect(fieldOfCode('guestInvite.addressTooManyLines')).toBe('address')
    expect(fieldOfCode('guestInvite.messageTooLong')).toBe('message')
    expect(fieldOfCode('guestInvite.badTimeZone')).toBeNull()
    expect(fieldOfCode('guestInvite.languageInvalid')).toBeNull()
    expect(fieldOfCode('client.suspended')).toBeNull()
  })
})
