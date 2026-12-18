import { describe, expect, it } from 'vitest'
import { CLIENT_LOCALES } from '../clients/clientLocale'
import { EmailAddress } from '../users/emailAddress'
import {
  invitationLink,
  invitationMail,
  type InvitationMailInput,
  type InvitationMailTarget,
} from './invitationMail'
import { checkOutgoingMail } from './outgoingMail'

const parsed = EmailAddress.create('camille@example.test')
if (!parsed.ok) throw new Error('invalid fixture')
const TO = parsed.value

const LINK = 'https://photos.example.test/invite/AbC-123_xyz'

const EVENT: InvitationMailTarget = {
  kind: 'event',
  name: 'Mariage de Camille',
  role: 'moderator',
}
const COHOST: InvitationMailTarget = { ...EVENT, role: 'cohost' }
const OWNER: InvitationMailTarget = { kind: 'client', name: 'Camille et Sacha', role: 'owner' }
const MEMBER: InvitationMailTarget = { kind: 'client', name: 'Camille et Sacha', role: 'member' }

const TARGETS = [
  ['an event', EVENT],
  ['an event, as co-host', COHOST],
  ['a client owner', OWNER],
  ['a client member', MEMBER],
] as const

const mailIn = (
  locale: (typeof CLIENT_LOCALES)[number],
  target: InvitationMailTarget = EVENT,
  over: Partial<InvitationMailInput> = {},
) => invitationMail({ to: TO, locale, link: LINK, target, lifetimeDays: 7, ...over })

describe('invitationMail', () => {
  describe.each(TARGETS)('to %s', (_label, target) => {
    it.each(CLIENT_LOCALES)('is a message the mailer accepts, in %s', (locale) => {
      expect(checkOutgoingMail(mailIn(locale, target)).ok).toBe(true)
    })

    it.each(CLIENT_LOCALES)(
      'carries the link exactly once, on a line of its own, in %s',
      (locale) => {
        const { text } = mailIn(locale, target)

        expect(text.split(LINK)).toHaveLength(2)
        expect(text.split('\n')).toContain(LINK)
      },
    )

    it.each(CLIENT_LOCALES)('names the target as it was written, in %s', (locale) => {
      expect(mailIn(locale, target).text).toContain(target.name)
    })

    it.each(CLIENT_LOCALES)(
      'is plain text with nothing that fetches or tracks, in %s',
      (locale) => {
        const mail = mailIn(locale, target)

        expect(mail.html).toBeUndefined()
        expect(mail.text.match(/https?:\/\//g)).toHaveLength(1)
      },
    )

    it.each(CLIENT_LOCALES)('leaves no unfilled placeholder behind, in %s', (locale) => {
      const { subject, text } = mailIn(locale, target)

      expect(`${subject}${text}`).not.toMatch(/[{}]|undefined|NaN/)
    })

    it.each(CLIENT_LOCALES)('says how long the link works, in %s', (locale) => {
      const { text } = mailIn(locale, target, { lifetimeDays: 3 })

      expect(text).toContain('3')
      expect(text).not.toContain('7')
    })
  })

  it('shows a name on one line, without the characters that hide or reorder text', () => {
    // The name is somebody else's typing, set into a sentence the recipient reads: a bidi
    // override would reverse the rest of the line, and a zero-width space would pad it.
    const bidiOverride = String.fromCharCode(0x202e)
    const zeroWidthSpace = String.fromCharCode(0x200b)
    const name = `Camille
${bidiOverride}& Sacha${zeroWidthSpace}  2026`
    const mail = mailIn('fr', { ...EVENT, name })

    expect(mail.text).toContain('Camille & Sacha 2026')
  })

  it.each(CLIENT_LOCALES)(
    'offers to co-host, not to moderate, a co-host invitation, in %s',
    (locale) => {
      const moderator = mailIn(locale, EVENT)
      const cohost = mailIn(locale, COHOST)

      expect(cohost.text).not.toBe(moderator.text)
      expect(cohost.subject).not.toBe(moderator.subject)
    },
  )

  it('says co-organiser in French and keeps the French spacing', () => {
    const { subject, text } = mailIn('fr', COHOST)

    expect(subject).toContain('co-organiser')
    expect(text).toContain(
      `co-organiser «\u00a0Mariage de Camille\u00a0» sur EventSlide\u00a0: réglages, invitations, photos et album.`,
    )
  })

  it('addresses the recipient it was given', () => {
    expect(mailIn('fr').to).toBe(TO)
  })

  it('is written in the language it was asked for', () => {
    expect(mailIn('fr').text).toContain('Bonjour')
    expect(mailIn('en').text).toContain('Hello')
    expect(mailIn('de').text).toContain('Guten Tag')
    expect(mailIn('es').text).toContain('Hola')
    expect(mailIn('it').text).toContain('Buongiorno')
  })

  it('gives each language a subject of its own, and an event a different one from a client', () => {
    const eventSubjects = CLIENT_LOCALES.map((locale) => mailIn(locale, EVENT).subject)
    const clientSubjects = CLIENT_LOCALES.map((locale) => mailIn(locale, OWNER).subject)

    expect(new Set(eventSubjects).size).toBe(CLIENT_LOCALES.length)
    expect(new Set(clientSubjects).size).toBe(CLIENT_LOCALES.length)
    for (const locale of CLIENT_LOCALES) {
      expect(mailIn(locale, EVENT).subject).not.toBe(mailIn(locale, OWNER).subject)
    }
  })

  it('keeps the subject free of the target, which is a name somebody typed', () => {
    for (const locale of CLIENT_LOCALES) {
      for (const [, target] of TARGETS) {
        expect(mailIn(locale, target).subject).not.toContain(target.name)
      }
    }
  })

  it('says a client owner is asked to manage a space and a member to join it', () => {
    expect(mailIn('en', OWNER).text).toContain('manage the EventSlide space')
    expect(mailIn('en', MEMBER).text).toContain('join the EventSlide space')
    expect(mailIn('en', EVENT).text).toContain('moderate the event')
  })

  it('writes the French with its accents, since it is the copy the others follow', () => {
    expect(mailIn('fr').subject).toBe('Invitation à modérer un événement sur EventSlide')
    expect(mailIn('fr').text).toContain("Vous êtes invité(e) à modérer l'événement")
  })

  it('tells a stranger that ignoring it costs nothing, because nothing happens until the link is opened', () => {
    expect(mailIn('en').text).toContain('nothing happens until this link is opened')
    expect(mailIn('fr').text).toContain("rien ne se passe tant que ce lien n'est pas ouvert")
  })

  it('does not say who invited them, or whether they already have an account', () => {
    const { text } = mailIn('en', EVENT)

    expect(text).not.toMatch(/account|compte|invited by|sign in/i)
  })

  describe('a name that would carry a link or a number to call (security review 05/12, L3)', () => {
    // Fullwidth twins, built from code points: NFKC folds them to the ASCII a client would link or dial.
    const fullwidth = (ascii: string): string =>
      Array.from(ascii, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join('')
    const zeroWidthSpace = String.fromCharCode(0x200b)

    // Each branch of the rule has a case no other branch catches: the scheme, `www.` alone (no dot
    // between letters in `www.123`), the `@` alone (`bob@localhost`), the dot, the digits.
    const HOSTILE = [
      'Paiement refusé https://pay.example',
      'Visitez www.123',
      'Paiement refusé : pay-here.example',
      'Écrivez à bob@localhost',
      `Payez sur pay${fullwidth('.')}example`,
      `Écrivez à bob${fullwidth('@')}localhost`,
      `Appelez le ${fullwidth('0123456789')}`,
      `pay${zeroWidthSpace}.example`,
      'Appelez le 01 23 45 67 89',
      'Appelez le +33.6.12.34.56.78',
      'Code 123456789',
    ]

    describe.each(TARGETS)('to %s', (_label, base) => {
      it.each(HOSTILE)('leaves "%s" out of every language', (name) => {
        for (const locale of CLIENT_LOCALES) {
          const mail = mailIn(locale, { ...base, name })

          expect(mail.text).not.toContain(name)
          expect(checkOutgoingMail(mail).ok).toBe(true)
          expect(mail.text.match(/https?:\/\//g)).toHaveLength(1)
          expect(mail.text.split('\n')).toContain(LINK)
        }
      })
    })

    it('still says what is offered, without a name', () => {
      const hostile = 'Appelez le 01 23 45 67 89'

      expect(mailIn('fr', { ...EVENT, name: hostile }).text).toContain(
        'Vous êtes invité(e) à modérer un événement sur EventSlide.',
      )
      expect(mailIn('fr', { ...OWNER, name: hostile }).text).toContain(
        'Vous êtes invité(e) à gérer un espace EventSlide.',
      )
      expect(mailIn('fr', { ...MEMBER, name: hostile }).text).toContain(
        'Vous êtes invité(e) à rejoindre un espace EventSlide.',
      )
      expect(mailIn('en', { ...EVENT, name: hostile }).text).toContain(
        'You have been invited to moderate an event on EventSlide.',
      )
    })

    it('says the same sentence in every language whatever hostile name was typed', () => {
      for (const locale of CLIENT_LOCALES) {
        const texts = HOSTILE.map((name) => mailIn(locale, { ...EVENT, name }).text)
        expect(new Set(texts).size).toBe(1)
      }
    })

    it.each(['St.Louis 2026', 'Promo 2024 2025 2026'])(
      'leaves out "%s" too: a false positive accepted, the mail then says "an event"',
      (name) => {
        expect(mailIn('en', { ...EVENT, name }).text).toContain(
          'You have been invited to moderate an event on EventSlide.',
        )
      },
    )

    it.each(CLIENT_LOCALES)(
      'gives each offer a sentence of its own without the name, in %s',
      (locale) => {
        const hostile = 'Appelez le 01 23 45 67 89'
        const sentences = TARGETS.map(([, target]) => {
          const lines = mailIn(locale, { ...target, name: hostile }).text.split(/\r?\n/u)
          return lines[2] ?? ''
        })

        expect(new Set(sentences).size).toBe(TARGETS.length)
        for (const sentence of sentences) {
          expect(sentence).toMatch(/EventSlide.*[.]$/u)
          expect(sentence).not.toMatch(/[«»"“”„]|null|undefined/u)
        }
      },
    )

    it('leaves out a name with nothing visible in it rather than printing empty quotes', () => {
      const zeroWidthSpace = String.fromCharCode(0x200b)

      expect(mailIn('en', { ...EVENT, name: `${zeroWidthSpace} ` }).text).toContain(
        'You have been invited to moderate an event on EventSlide.',
      )
    })

    it.each([
      'Mariage de Camille & Sacha 2026',
      'Anniversaire du 12/06/2026',
      'M. & Mme Dupont',
      "Fête de l'été — 40 ans",
      'Soirée 2025-2026',
      'Mariage 12.06.2026',
      'Code 12345678',
    ])('prints an ordinary name as written: "%s"', (name) => {
      expect(mailIn('fr', { ...EVENT, name }).text).toContain(`«\u00a0${name}\u00a0»`)
    })
  })

  it('prints a name on one line, so a name cannot lay out the message', () => {
    const { text } = mailIn('en', { ...EVENT, name: 'Line one\r\n\r\nBcc: x\t  Line two' })

    expect(text).toContain('"Line one Bcc: x Line two"')
  })
})

describe('invitationLink', () => {
  it('is a path under the public origin, with the token in the path', () => {
    expect(invitationLink('https://photos.example.test', 'AbC-123_xyz')).toBe(LINK)
  })

  it('keeps the token out of the query string, where logs keep it', () => {
    expect(invitationLink('https://photos.example.test', 'tok')).not.toContain('?')
  })

  it('encodes a token that is not path-safe rather than letting it end the path', () => {
    expect(invitationLink('https://photos.example.test', 'a/b?c#d')).toBe(
      'https://photos.example.test/invite/a%2Fb%3Fc%23d',
    )
  })
})

describe('invitationMail French typography', () => {
  it.each(TARGETS)('%s: no plain space before : ; ! ? nor inside « »', (_label, target) => {
    const message = mailIn('fr', target)
    const lines = [message.subject, ...message.text.split('\n')]

    expect(lines.filter((line) => / [:;!?]|« | »/u.test(line))).toEqual([])
  })

  it.each(TARGETS)('%s without its name: no plain space before : ; ! ?', (_label, target) => {
    const message = mailIn('fr', { ...target, name: 'Appelez le 01 23 45 67 89' })
    const lines = [message.subject, ...message.text.split('\n')]

    expect(lines.filter((line) => / [:;!?]|« | »/u.test(line))).toEqual([])
  })
})
