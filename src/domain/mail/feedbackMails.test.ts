import { describe, expect, it } from 'vitest'
import { CLIENT_LOCALES } from '../clients/clientLocale'
import { FEEDBACK_OCCASIONS } from '../feedback/feedbackOccasion'
import { EmailAddress } from '../users/emailAddress'
import {
  feedbackAskMail,
  feedbackConsoleLink,
  feedbackFormLink,
  feedbackReceivedMail,
  feedbackWithdrawnMail,
} from './feedbackMails'

const address = (value: string): EmailAddress => {
  const made = EmailAddress.create(value)
  if (!made.ok) throw new Error('bad address in the test')
  return made.value
}

const to = address('hote@example.test')
const LINK = 'https://x.test/admin/feedback'

describe('feedbackAskMail', () => {
  it.each(CLIENT_LOCALES)(
    'is written in %s, with the evening, its figure and the one link',
    (locale) => {
      const mail = feedbackAskMail({
        to,
        locale,
        eventName: 'Mariage\nde Léa',
        photos: 42,
        link: LINK,
      })

      expect(mail.to).toBe(to)
      expect(mail.subject.length).toBeGreaterThan(3)
      expect(mail.text).toContain('Mariage de Léa')
      expect(mail.text).toContain('42')
      expect(mail.text.match(/https?:\/\//g)).toHaveLength(1)
      expect(mail.text).toContain(LINK)
      expect(mail.text.endsWith('EventSlide\n')).toBe(true)
    },
  )

  it('says a single photograph in the singular', () => {
    const fr = feedbackAskMail({ to, locale: 'fr', eventName: 'A', photos: 1, link: LINK })
    const en = feedbackAskMail({ to, locale: 'en', eventName: 'A', photos: 1, link: LINK })
    expect(fr.text).toContain('1 photo.')
    expect(en.text).toContain('1 photo.')
  })

  it('puts a no-break space where French spacing wants one, and nowhere a plain space', () => {
    const mail = feedbackAskMail({ to, locale: 'fr', eventName: 'Fête', photos: 12, link: LINK })
    const all = `${mail.subject}\n${mail.text}`

    expect(all).not.toMatch(/ [:;!?»]/)
    expect(all).not.toMatch(/« /)
    expect(all).toContain('« Fête »')
  })
})

describe('feedbackReceivedMail', () => {
  const base = {
    to,
    rating: 5 as const,
    text: 'Super soirée',
    locale: 'fr',
    publish: true,
    signatureName: 'Camille',
    occasion: 'wedding' as const,
    clientName: 'Studio Léa',
    link: feedbackConsoleLink('https://x.test'),
  }

  it('gives the operator the rating, the words, the signature, the occasion, the client and the console', () => {
    const mail = feedbackReceivedMail(base)

    expect(mail.subject).toBe('Nouvel avis d’hôte : 5/5, publication acceptée')
    expect(mail.text).toContain('Note : 5/5')
    expect(mail.text).toContain('Publication acceptée : oui')
    expect(mail.text).toContain('Signature : Camille')
    expect(mail.text).toContain('Occasion : mariage')
    expect(mail.text).toContain('Client : Studio Léa')
    expect(mail.text).toContain('Super soirée')
    expect(mail.text).toContain('https://x.test/admin/site/feedback')
  })

  it('names every occasion', () => {
    for (const occasion of FEEDBACK_OCCASIONS) {
      expect(feedbackReceivedMail({ ...base, occasion }).text).toMatch(
        new RegExp(`Occasion${String.fromCharCode(160)}: \\S`),
      )
    }
  })

  it('shows no signature or occasion for a feedback that is not to be published', () => {
    const mail = feedbackReceivedMail({ ...base, publish: false, text: '', clientName: null })

    expect(mail.subject).toBe('Nouvel avis d’hôte : 5/5')
    expect(mail.text).toContain('Publication acceptée : non')
    expect(mail.text).not.toContain('Signature')
    expect(mail.text).not.toContain('Occasion')
    expect(mail.text).toContain('(pas de texte)')
    expect(mail.text).toContain('Client : -')
  })

  it('shows an anonymous signature and no occasion when the host gave neither', () => {
    const mail = feedbackReceivedMail({ ...base, signatureName: null, occasion: null })

    expect(mail.text).toContain('Signature : anonyme')
    expect(mail.text).toContain('Occasion : -')
  })

  it('keeps French spacing', () => {
    const mail = feedbackReceivedMail(base)
    expect(`${mail.subject}\n${mail.text}`).not.toMatch(/ [:;!?»]/)
  })
})

describe('feedbackWithdrawnMail', () => {
  it('says what to remove from the site, with its id and the console', () => {
    const mail = feedbackWithdrawnMail({ to, id: 'fb-9', link: 'https://x.test/c' })

    expect(mail.subject).toBe('Avis retiré, à enlever du site')
    expect(mail.text).toContain('Identifiant : fb-9')
    expect(mail.text).toContain('https://x.test/c')
    expect(mail.text).not.toMatch(/ [:;!?»]/)
  })
})

describe('links', () => {
  it('point at the host form and the operator page', () => {
    expect(feedbackFormLink('https://x.test')).toBe('https://x.test/admin/feedback')
    expect(feedbackConsoleLink('https://x.test')).toBe('https://x.test/admin/site/feedback')
  })
})
