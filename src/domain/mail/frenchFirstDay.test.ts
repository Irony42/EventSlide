import { describe, expect, it } from 'vitest'
import { accountChangeMail } from './accountChangeMail'
import { eventClosedMail, windowEndingMail } from './eventNoticeMails'
import { purgeNoticeMail } from './purgeNoticeMail'
import { rsvpDeadlineMail } from './rsvpFamilyMails'
import { rsvpErasureMail } from './rsvpNoticeMails'
import { takedownMail } from './takedownMail'
import { EmailAddress } from '../users/emailAddress'

/** The first of the month is « 1er » in a French mail, whichever mail writes the day. */

const made = EmailAddress.create('hote@example.test')
if (!made.ok) throw new Error('bad address in the test')
const to = made.value
const FIRST = new Date('2026-12-01T12:00:00.000Z')
const base = { to, eventName: 'Mariage de Léa', pageUrl: 'https://x.test/a' }

const mailsOf = (locale: 'fr' | 'en') => [
  accountChangeMail({
    to,
    locale,
    kind: 'passwordChanged',
    at: FIRST,
    forgotUrl: 'https://x.test/f',
    replyTo: null,
  }),
  eventClosedMail({
    ...base,
    locale,
    photos: 1,
    videos: 0,
    messages: 0,
    deleteAt: FIRST,
  }),
  windowEndingMail({ ...base, locale, endsAt: FIRST, timeZone: 'Europe/Paris' }),
  purgeNoticeMail({ ...base, locale, deleteAt: FIRST }),
  rsvpErasureMail({
    to,
    locale,
    eventName: base.eventName,
    erasureDate: FIRST,
    replies: 2,
    pageUrl: base.pageUrl,
  }),
  rsvpDeadlineMail({ ...base, locale, unanswered: 2, deadline: '2026-12-01' }),
  takedownMail({
    to,
    locale,
    kind: 'event',
    name: 'Mariage de Léa',
    at: FIRST,
    reason: null,
    replyTo: null,
    purgeAt: FIRST,
  }),
]

describe('the day a mail writes', () => {
  it.each(mailsOf('fr').map((mail, i) => [i, mail] as const))(
    'mail %i says « 1er décembre », never « 1 décembre »',
    (_i, mail) => {
      expect(mail.text).toMatch(/1er décembre/u)
      expect(mail.text).not.toMatch(/(^|\s)1 décembre/u)
    },
  )

  it('leaves the English day alone', () => {
    for (const mail of mailsOf('en')) expect(mail.text).not.toMatch(/1er/u)
  })
})
