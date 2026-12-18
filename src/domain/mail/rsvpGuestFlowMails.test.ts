import { describe, expect, it } from 'vitest'
import { CLIENT_LOCALES } from '../clients/clientLocale'
import { EmailAddress } from '../users/emailAddress'
import { checkOutgoingMail } from './outgoingMail'
import { rsvpFirstMail, rsvpFreedMail, rsvpWaitlistPageUrl } from './rsvpGuestFlowMails'

const to = (() => {
  const made = EmailAddress.create('hote@example.test')
  if (!made.ok) throw new Error('fixture')
  return made.value
})()
const NBSP = String.fromCharCode(160)
const PAGE = 'https://photos.example.com/admin/events/camille-et-sacha/rsvps?tab=waitlist'
const FOUND = { free: 2, waiting: 3, fitting: 1 }

describe('H1, a place was freed', () => {
  it('says the three figures in French, with one link and where to switch it off', () => {
    const mail = rsvpFreedMail({
      to,
      locale: 'fr',
      eventName: 'Camille et Sacha',
      pageUrl: PAGE,
      found: FOUND,
    })

    expect(mail.subject).toBe(`Une place s’est libérée pour «${NBSP}Camille et Sacha${NBSP}»`)
    expect(mail.text).toContain(
      '2 places libres. 1 réponse en attente pourrait prendre une de ces places.',
    )
    expect(mail.text).toContain(`Les réponses en attente${NBSP}:\n${PAGE}`)
    expect(mail.text).toContain(`Pour ne plus recevoir ces e-mails${NBSP}: menu du compte`)
    expect(mail.text.match(/https?:\/\//g)).toHaveLength(1)
  })

  it('agrees singular and plural', () => {
    const one = rsvpFreedMail({
      to,
      locale: 'fr',
      eventName: 'x',
      pageUrl: PAGE,
      found: { free: 1, waiting: 1, fitting: 1 },
    })
    const many = rsvpFreedMail({
      to,
      locale: 'en',
      eventName: 'x',
      pageUrl: PAGE,
      found: { free: 3, waiting: 4, fitting: 2 },
    })

    expect(one.text).toContain('1 place libre. 1 réponse en attente pourrait prendre cette place.')
    expect(many.text).toContain('3 places free. 2 waiting replies could take one of those places.')
  })

  it('folds the event name to one line', () => {
    const mail = rsvpFreedMail({
      to,
      locale: 'en',
      eventName: 'Camille\net\nSacha',
      pageUrl: PAGE,
      found: FOUND,
    })

    expect(mail.subject).toBe('A place has opened up for "Camille et Sacha"')
  })

  it('is a valid, plain mail in every language of the app', () => {
    for (const locale of CLIENT_LOCALES) {
      const mail = rsvpFreedMail({ to, locale, eventName: 'Fête', pageUrl: PAGE, found: FOUND })
      expect(checkOutgoingMail(mail).ok, locale).toBe(true)
      expect(mail.text, locale).toContain(PAGE)
      expect(mail.text, locale).toContain('EventSlide')
      expect(mail.text, locale).not.toMatch(/undefined|\[object/)
    }
  })
})

describe('H2, the first reply', () => {
  it('says the first reply arrived and that the daily summary exists, in French', () => {
    const mail = rsvpFirstMail({
      to,
      locale: 'fr',
      eventName: 'Camille et Sacha',
      pageUrl: 'https://photos.example.com/admin/events/camille-et-sacha/rsvps',
    })

    expect(mail.subject).toBe(`Première réponse à «${NBSP}Camille et Sacha${NBSP}»`)
    expect(mail.text).toContain(
      `Votre première réponse est arrivée pour «${NBSP}Camille et Sacha${NBSP}».`,
    )
    expect(mail.text).toContain(`Un résumé quotidien des réponses existe${NBSP}: il se coche`)
    expect(mail.text).toContain(`Les réponses${NBSP}:\nhttps://photos.example.com/admin/events`)
  })

  it('is a valid, plain mail in every language of the app', () => {
    for (const locale of CLIENT_LOCALES) {
      const mail = rsvpFirstMail({ to, locale, eventName: 'Fête', pageUrl: PAGE })
      expect(checkOutgoingMail(mail).ok, locale).toBe(true)
      expect(mail.text, locale).toContain(PAGE)
      expect(mail.text, locale).not.toMatch(/undefined|\[object/)
    }
  })
})

describe('rsvpWaitlistPageUrl', () => {
  it('leads to the replies page on the waiting list tab, the slug encoded', () => {
    expect(rsvpWaitlistPageUrl('https://photos.example.com', 'a b')).toBe(
      'https://photos.example.com/admin/events/a%20b/rsvps?tab=waitlist',
    )
  })
})
