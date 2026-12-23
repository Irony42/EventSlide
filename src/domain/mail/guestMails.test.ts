import { describe, expect, it } from 'vitest'
import { CLIENT_LOCALES, type ClientLocale } from '../clients/clientLocale'
import type { GuestInviteContent } from '../guestInvites/guestInviteContent'
import { aRsvp } from '../guestRsvps/testing/rsvpFixtures'
import { GUEST_MAIL_KINDS, type GuestMailKind } from '../guestMail/guestMailKind'
import { startsInTheEvening } from '../guestMail/guestMailCalendar'
import { EmailAddress } from '../users/emailAddress'
import {
  guestMail,
  guestMailBase,
  guestMailDay,
  guestMailDayIn,
  guestMailWhen,
  receiptDetails,
  type GuestMailFacts,
  type GuestMailLinks,
} from './guestMails'
import { checkOutgoingMail } from './outgoingMail'

const NBSP = String.fromCharCode(160)

const to = ((): EmailAddress => {
  const made = EmailAddress.create('lea@example.test')
  if (!made.ok) throw new Error('fixture')
  return made.value
})()

const STOP_PAGE = 'https://photos.example.test/i/abc/stop#s=STOPTOKEN'
const STOP_API = 'https://photos.example.test/api/i/mail-stop/STOPTOKEN'
const PAGE = 'https://photos.example.test/i/abc'
const START = new Date('2027-05-14T17:30:00.000Z')

const LINKS: GuestMailLinks = { pageUrl: PAGE, stopUrl: STOP_PAGE, unsubscribeUrl: STOP_API }

const content = (over: Partial<GuestInviteContent> = {}): GuestInviteContent => ({
  title: 'Mariage de Léa et Sacha',
  startsAt: START,
  startTimeKnown: true,
  endsAt: null,
  timeZone: 'Europe/Paris',
  venueName: 'Salle des fêtes',
  address: '12 rue des Tilleuls, 69003 Lyon',
  message: 'Venez nombreux, il y aura une surprise',
  language: 'fr',
  practicalInfo: [],
  addressAfterReply: false,
  ...over,
})

const base = (over: Partial<GuestInviteContent> = {}, links: GuestMailLinks = LINKS) =>
  guestMailBase({ content: content(over), eventName: 'Nom interne', startsAt: START, links })

/** One set of facts of every kind, in the language given. */
const factsOf = (
  locale: ClientLocale,
  over: Partial<GuestInviteContent> = {},
): readonly GuestMailFacts[] => {
  const common = { ...base({ language: locale, ...over }) }
  return [
    {
      ...common,
      kind: 'receipt',
      ...receiptDetails(aRsvp({ answer: 'yes', adults: 2, kids: 1 })),
      editUrl: `${PAGE}#r=EDITTOKEN`,
    },
    { ...common, kind: 'recover', links: [`${PAGE}#k=ONE`, `${PAGE}#k=TWO`] },
    { ...common, kind: 'promoted' },
    {
      ...common,
      kind: 'changed',
      newWhen: guestMailWhen(new Date('2027-05-14T18:30:00.000Z'), 'Europe/Paris', locale, true),
      venueChanged: true,
      addressChanged: true,
    },
    { ...common, kind: 'eve', evening: true },
    { ...common, kind: 'maybeNudge', deadline: guestMailDay('2027-05-01', locale) },
    {
      ...common,
      kind: 'album',
      galleryUrl: 'https://photos.example.test/g/GALLERYTOKEN',
      endsOn: guestMailDay('2027-06-14', locale),
      protectedByPassword: true,
    },
    { ...common, kind: 'cancelled' },
    { ...common, kind: 'restored' },
  ]
}

describe('guestMail: the nine mails', () => {
  it.each(
    CLIENT_LOCALES.flatMap((locale) => GUEST_MAIL_KINDS.map((kind) => [locale, kind] as const)),
  )(
    'in %s, %s is a valid message that ends on why it is received and the stop link',
    (locale, kind) => {
      const facts = factsOf(locale).find((f) => f.kind === kind) as GuestMailFacts

      const mail = guestMail(to, facts)

      expect(checkOutgoingMail(mail).ok).toBe(true)
      expect(mail.subject).not.toMatch(/[\r\n]/)
      expect(mail.subject.length).toBeLessThan(120)
      expect(mail.text).toContain(STOP_PAGE)
      expect(mail.text.trimEnd().split('\n').at(-1)).toContain(STOP_PAGE)
      expect(mail.text).toContain('EventSlide')
      expect(mail.text).not.toMatch(/!/)
      expect(mail.listUnsubscribe).toEqual({ url: STOP_API })
    },
  )

  it('has one distinct subject per kind in French, with the new hour in G4 left to the body', () => {
    const subjects = GUEST_MAIL_KINDS.map(
      (kind) => guestMail(to, factsOf('fr').find((f) => f.kind === kind) as GuestMailFacts).subject,
    )

    expect(new Set(subjects).size).toBe(GUEST_MAIL_KINDS.length)
  })
})

describe('G1, the receipt', () => {
  const receipt = (over: Partial<Extract<GuestMailFacts, { kind: 'receipt' }>> = {}) =>
    guestMail(to, {
      ...base(),
      kind: 'receipt',
      ...receiptDetails(aRsvp({ answer: 'yes', adults: 2, kids: 1 })),
      editUrl: `${PAGE}#r=EDITTOKEN`,
      ...over,
    })

  it('says the answer, the number of people, the day, the hour, the venue and the edit link, in French', () => {
    const mail = receipt()

    expect(mail.subject).toBe('Votre réponse est notée')
    expect(mail.text).toContain(`Votre réponse est notée${NBSP}: Je viens (3 personnes).`)
    expect(mail.text).toContain(`Quand${NBSP}: vendredi 14 mai 2027, 19:30.`)
    expect(mail.text).toContain(`Lieu${NBSP}: Salle des fêtes.`)
    expect(mail.text.split('\n')).toContain(`${PAGE}#r=EDITTOKEN`)
    expect(mail.text).toContain(`«${NBSP}Mariage de Léa et Sacha${NBSP}»`)
    expect(mail.text).toContain('EventSlide, pour «')
  })

  it('does not count the people of a reply that says no', () => {
    const mail = receipt(receiptDetails(aRsvp({ answer: 'no' })))

    expect(mail.text).toContain(`Votre réponse est notée${NBSP}: Je ne viens pas.`)
    expect(mail.text).not.toMatch(/\d personne/)
  })

  it('uses the singular for one person and says the waiting list', () => {
    const mail = receipt(receiptDetails(aRsvp({ answer: 'waitlist', adults: 1 })))

    expect(mail.text).toContain(`Liste d’attente (1 personne).`)
  })

  it('says "when" in English with the day in the guest language and the 24-hour clock', () => {
    const mail = guestMail(to, factsOf('en')[0] as GuestMailFacts)

    expect(mail.text).toContain('When: Friday, May 14, 2027, 19:30.')
    expect(mail.text).toContain('Your reply is noted: I am coming (3 people).')
  })

  it('leaves the venue out when the host named none, and the title when there is none to say', () => {
    const mail = guestMail(to, {
      ...base({ venueName: null, title: 'Voir https://exemple.fr/x' }),
      kind: 'receipt',
      ...receiptDetails(aRsvp()),
      editUrl: `${PAGE}#r=T`,
    })

    expect(mail.text).not.toContain('Lieu')
    expect(mail.text).toContain('EventSlide, pour votre invitation')
    expect(mail.text).not.toContain('exemple.fr')
  })
})

describe('the number of people', () => {
  it.each(CLIENT_LOCALES)('in %s, one person and two people are not written alike', (locale) => {
    const text = (adults: number): string =>
      guestMail(to, {
        ...base({ language: locale }),
        kind: 'receipt',
        ...receiptDetails(aRsvp({ answer: 'yes', adults })),
        editUrl: `${PAGE}#r=T`,
      }).text

    expect(text(1)).toMatch(/\(1 \S+\)/)
    expect(text(2)).toMatch(/\(2 \S+\)/)
    expect(text(1)).not.toEqual(text(2).replace('2', '1'))
  })
})

describe('G2, the recovery link', () => {
  const recover = (links: readonly string[]) => guestMail(to, { ...base(), kind: 'recover', links })

  it('lists one link per reply, numbered, when there are several', () => {
    const mail = recover([`${PAGE}#k=ONE`, `${PAGE}#k=TWO`])

    expect(mail.text).toContain(`vos liens${NBSP}: un par réponse`)
    expect(mail.text.split('\n')).toEqual(
      expect.arrayContaining([`1. ${PAGE}#k=ONE`, `2. ${PAGE}#k=TWO`]),
    )
    expect(mail.text).toContain('Chaque lien vaut une heure')
  })

  it('gives a lone link as it is, in the singular', () => {
    const mail = recover([`${PAGE}#k=ONE`])

    expect(mail.text).toContain('retrouver votre lien.')
    expect(mail.text).toContain('Ce lien vaut une heure')
    expect(mail.text.split('\n')).toContain(`${PAGE}#k=ONE`)
  })
})

describe('G3 and G8b', () => {
  it('G3 says a place is free and points at the page', () => {
    const mail = guestMail(to, { ...base(), kind: 'promoted' })

    expect(mail.subject).toBe(`Une place s’est libérée${NBSP}: vous êtes attendu`)
    expect(mail.text.split('\n')).toContain(PAGE)
    expect(mail.text).toContain(`Lieu${NBSP}: Salle des fêtes.`)
  })

  it('G8b says the party is on after all, with the day', () => {
    const mail = guestMail(to, { ...base(), kind: 'restored' })

    expect(mail.subject).toBe('Finalement, la fête du vendredi 14 mai 2027 a bien lieu')
    expect(mail.text).toContain(
      `Bonne nouvelle${NBSP}: la fête du vendredi 14 mai 2027 a bien lieu.`,
    )
  })
})

describe('G4, the change', () => {
  const changed = (
    over: Partial<Extract<GuestMailFacts, { kind: 'changed' }>>,
    baseOver: Partial<GuestInviteContent> = {},
  ) =>
    guestMail(to, {
      ...base(baseOver),
      kind: 'changed',
      newWhen: null,
      venueChanged: false,
      addressChanged: false,
      ...over,
    })

  it('names only what changed: the new day and hour', () => {
    const mail = changed({ newWhen: { day: 'samedi 15 mai 2027', time: '20:00' } })

    expect(mail.text).toContain(
      `Nouvelle date et nouvelle heure${NBSP}: samedi 15 mai 2027, 20:00.`,
    )
    expect(mail.text).not.toContain('Nouveau lieu')
    expect(mail.text).not.toContain('adresse')
  })

  it('gives the new venue name, and says the address changed without giving it', () => {
    const mail = changed({ venueChanged: true, addressChanged: true }, { venueName: 'Le Moulin' })

    expect(mail.text).toContain(`Nouveau lieu${NBSP}: Le Moulin.`)
    expect(mail.text).toContain('L’adresse a changé, ouvrez votre invitation pour la voir.')
    expect(mail.text).not.toContain('Tilleuls')
  })

  it('sends the guest to the page when the venue name is gone or was not fit to repeat', () => {
    const mail = changed({ venueChanged: true }, { venueName: 'Chez nous sur www.exemple.fr' })

    expect(mail.text).toContain('Le lieu a changé, il est sur la page.')
    expect(mail.text).not.toContain('exemple.fr')
  })

  it.each(CLIENT_LOCALES)(
    'in %s, the address line points to the invitation and gives no address',
    (locale) => {
      const mail = changed({ addressChanged: true }, { language: locale })

      expect(mail.text).toContain(PAGE)
      expect(mail.text).not.toContain('Tilleuls')
      expect(mail.text.toLowerCase()).not.toMatch(
        /on the page|sur la page|auf der seite|en la página|sulla pagina|op de pagina|na página/,
      )
    },
  )

  it('says a venue or an address that was cleared is no longer announced, not that it is on the page', () => {
    const mail = changed(
      { venueChanged: true, venueRemoved: true, addressChanged: true, addressRemoved: true },
      { venueName: null },
    )

    expect(mail.text).toContain('Le lieu n’est plus annoncé.')
    expect(mail.text).toContain('L’adresse n’est plus annoncée.')
    expect(mail.text).not.toContain('sur la page')
    expect(mail.text).not.toContain('ouvrez votre invitation')
  })

  it.each(CLIENT_LOCALES)('in %s, a cleared venue and address have their own lines', (locale) => {
    const cleared = changed(
      { venueChanged: true, venueRemoved: true, addressChanged: true, addressRemoved: true },
      { language: locale, venueName: null },
    )
    const moved = changed({ venueChanged: true, addressChanged: true }, { language: locale })

    expect(cleared.text).not.toBe(moved.text)
    expect(cleared.text).toContain(PAGE)
    const lines = cleared.text.split('\n')
    // Two lines of their own, and neither is the "changed" sentence of the same locale.
    expect(
      lines.filter((line) => moved.text.includes(line) === false).length,
    ).toBeGreaterThanOrEqual(2)
  })

  it('says nothing about the party when only the address changed', () => {
    const mail = changed({ addressChanged: true })

    expect(mail.text).not.toContain('Nouvelle date')
    expect(mail.text).toContain('L’adresse a changé')
  })
})

describe('G5, G6, G7 and G8', () => {
  it('G5 says tomorrow, or tomorrow evening', () => {
    expect(guestMail(to, { ...base(), kind: 'eve', evening: false }).subject).toBe('C’est demain')
    const evening = guestMail(to, { ...base(), kind: 'eve', evening: true })

    expect(evening.subject).toBe('C’est demain soir')
    expect(evening.text).toContain('C’est demain soir.')
    expect(evening.text).toContain(`Quand${NBSP}: vendredi 14 mai 2027, 19:30.`)
    expect(evening.text).toContain('le lien pour rejoindre le mur')
  })

  it.each([
    ['fr', 'C’est demain soir', `Quand${NBSP}: samedi 15 mai 2027, 00:30.`],
    ['en', 'It is tomorrow evening', 'When: Saturday, May 15, 2027, 00:30.'],
  ] as const)(
    'G5 for a party at 00:30 says tomorrow evening and the hour after midnight (%s)',
    (language, subject, when) => {
      // 00:30 on Saturday 15 May in Paris: the Friday's evening, announced on the Thursday.
      const startsAt = new Date('2027-05-14T22:30:00.000Z')
      const mail = guestMail(to, {
        ...guestMailBase({
          content: content({ language, startsAt }),
          eventName: 'Nom interne',
          startsAt,
          links: LINKS,
        }),
        kind: 'eve',
        evening: startsInTheEvening(startsAt, 'Europe/Paris'),
      })

      expect(mail.subject).toBe(subject)
      expect(mail.text).toContain(when)
      expect(mail.text).toContain(`${subject}.`)
    },
  )

  it('G6 asks to confirm before the deadline, which the subject says too', () => {
    const mail = guestMail(to, {
      ...base(),
      kind: 'maybeNudge',
      deadline: guestMailDay('2027-05-01', 'fr'),
    })

    expect(mail.subject).toBe(`Pouvez-vous confirmer avant le 1er mai 2027${NBSP}?`)
    expect(mail.text).toContain(`«${NBSP}peut-être${NBSP}»`)
    expect(mail.text.split('\n')).toContain(PAGE)
  })

  it('G7 gives the gallery link, its end, and says the host gives the password when there is one', () => {
    const facts = {
      ...base(),
      kind: 'album' as const,
      galleryUrl: 'https://photos.example.test/g/G',
      endsOn: '14 juin 2027',
    }

    const open = guestMail(to, { ...facts, protectedByPassword: false })
    const locked = guestMail(to, { ...facts, protectedByPassword: true })
    const endless = guestMail(to, { ...facts, endsOn: null, protectedByPassword: false })

    expect(open.text.split('\n')).toContain('https://photos.example.test/g/G')
    expect(open.text).toContain('Le lien est ouvert jusqu’au 14 juin 2027.')
    expect(open.text).not.toContain('mot de passe')
    expect(locked.text).toContain(
      `Il est protégé par un mot de passe${NBSP}: l’hôte vous le donnera.`,
    )
    expect(endless.text).not.toContain('jusqu’au')
  })

  it('G8 says the party is cancelled with a fixed text and the page that stays', () => {
    const mail = guestMail(to, { ...base(), kind: 'cancelled' })

    expect(mail.subject).toBe('La fête du vendredi 14 mai 2027 est annulée')
    expect(mail.text).toContain('La fête du vendredi 14 mai 2027 est annulée.')
    expect(mail.text.split('\n')).toContain(PAGE)
  })
})

describe('the headers', () => {
  it('carries no List-Unsubscribe when the box is not served over https', () => {
    const mail = guestMail(to, {
      ...base({}, { ...LINKS, unsubscribeUrl: null }),
      kind: 'promoted',
    })

    expect(mail.listUnsubscribe).toBeUndefined()
    expect(mail.text).toContain(STOP_PAGE)
  })
})

describe('the dates', () => {
  it.each(CLIENT_LOCALES)(
    'gives the day and no hour when none is known, in %s (spec 54)',
    (language) => {
      const when = guestMailWhen(START, 'Europe/Paris', language, false)
      expect(when.time).toBeNull()

      const mail = guestMail(to, {
        ...base({ language, startTimeKnown: false }),
        kind: 'changed',
        newWhen: when,
        venueChanged: false,
        addressChanged: false,
      })

      expect(mail.text).toContain(when.day)
      expect(mail.text).not.toMatch(/\d{1,2}[:h]\d{2}|null|undefined/)
      expect(base({ language, startTimeKnown: false }).when?.time).toBeNull()
    },
  )

  it.each(CLIENT_LOCALES)(
    'writes the “when” line of a mail with the day alone, in %s (spec 54)',
    (language) => {
      const timed = guestMail(to, { ...base({ language }), kind: 'promoted' })
      const day = guestMail(to, { ...base({ language, startTimeKnown: false }), kind: 'promoted' })
      const when = base({ language }).when

      expect(timed.text).toContain(when.time)
      expect(day.text).toContain(`${when.day}.`)
      expect(day.text).not.toContain(when.time)
    },
  )

  it('writes the day an instant falls on in the invitation’s zone, and in Paris when it has none', () => {
    const late = new Date('2027-01-17T22:30:00.000Z')

    expect(guestMailDayIn(late, 'Europe/Paris', 'fr')).toBe('17 janvier 2027')
    expect(guestMailDayIn(late, 'Asia/Tokyo', 'fr')).toBe('18 janvier 2027')
    expect(guestMailDayIn(late, 'America/New_York', 'en')).toBe('January 17, 2027')
    expect(guestMailDayIn(late, null, 'fr')).toBe('17 janvier 2027')
    expect(guestMailDayIn(new Date('2027-06-01T22:30:00.000Z'), null, 'fr')).toBe('2 juin 2027')
  })

  it('writes the first of the month as 1er in French and the hour on the 24-hour clock', () => {
    expect(guestMailDay('2027-06-01', 'fr')).toBe('1er juin 2027')
    expect(guestMailWhen(new Date('2027-06-01T22:00:00.000Z'), 'Europe/Paris', 'fr', true)).toEqual(
      {
        day: 'mercredi 2 juin 2027',
        time: '00:00',
      },
    )
  })

  it('reads the zone where the party is, and falls back on Paris for one it cannot read', () => {
    const tokyo = guestMailWhen(START, 'Asia/Tokyo', 'en', true)
    const broken = guestMailWhen(START, 'Not/AZone', 'en', true)

    expect(tokyo).toEqual({ day: 'Saturday, May 15, 2027', time: '02:30' })
    expect(broken.time).toBe('19:30')
    expect(guestMailWhen(START, null, 'en', true).time).toBe('19:30')
  })
})

describe('French typography', () => {
  const FRENCH = GUEST_MAIL_KINDS.flatMap((kind) => {
    const facts = factsOf('fr').find((f) => f.kind === kind) as GuestMailFacts
    const mail = guestMail(to, facts)
    return [[`${kind} subject`, mail.subject] as const, [`${kind} text`, mail.text] as const]
  })

  it.each(FRENCH)(
    '%s: a no-break space before : ; ! ? and inside « », never a plain one',
    (_n, text) => {
      for (const line of text.split('\n')) {
        // A link carries its own colon and fragment characters.
        if (/^(\d\. )?https?:/.test(line)) continue
        // A mark that ends a word (followed by a space or the end of the line) takes a no-break space before it: "19:30" is no mark.
        for (const [i, char] of [...line].entries()) {
          if (!':;!?'.includes(char)) continue
          const next = line[i + 1]
          if (next === undefined || next === ' ') expect(line[i - 1], line).toBe(NBSP)
        }
        expect(line).not.toMatch(/ [:;!?]/)
        // Inside « » too.
        expect(line).not.toMatch(/« | »/)
      }
    },
  )
})

describe('what a mail never carries: the leak test', () => {
  // A reply with everything a guest could type, and an invitation with everything a host could type.
  const REPLY = aRsvp({
    name: 'SECRET-NAME Dupont',
    answer: 'yes',
    adults: 2,
    kids: 1,
    diet: 'SECRET-DIET sans gluten',
    message: 'SECRET-MESSAGE bonne soirée',
    details: {
      companions: ['SECRET-COMPANION Jean'],
      meals: ['SECRET-MEAL poisson'],
      answers: [{ questionId: 'q1', label: 'SECRET-LABEL', value: 'SECRET-ANSWER' }],
      moments: ['SECRET-MOMENT'],
      showName: true,
    },
  })
  const INVITE = content({
    title: 'Fête sur https://evil.example/photos',
    venueName: 'Chez nous, www.evil.example',
    address: 'SECRET-ADDRESS 12 rue des Tilleuls',
    message: 'SECRET-HOSTWORD venez en short',
    practicalInfo: [
      { kind: 'other', title: 'SECRET-PRACTICAL-TITLE', text: 'SECRET-PRACTICAL', url: null },
    ],
  })

  const SECRETS = [
    'SECRET-NAME',
    'SECRET-DIET',
    'SECRET-MESSAGE',
    'SECRET-COMPANION',
    'SECRET-MEAL',
    'SECRET-LABEL',
    'SECRET-ANSWER',
    'SECRET-MOMENT',
    'SECRET-ADDRESS',
    'Tilleuls',
    'SECRET-HOSTWORD',
    'SECRET-PRACTICAL',
    'evil.example',
    'https://evil',
  ]

  const everyMail = (locale: ClientLocale): readonly [GuestMailKind, string][] => {
    const common = guestMailBase({
      content: { ...INVITE, language: locale },
      eventName: 'Nom de l’évènement',
      startsAt: START,
      links: LINKS,
    })
    const facts: readonly GuestMailFacts[] = [
      {
        ...common,
        kind: 'receipt',
        ...receiptDetails(REPLY),
        editUrl: `${PAGE}#r=EDITTOKEN`,
      },
      { ...common, kind: 'recover', links: [`${PAGE}#k=ONE`] },
      { ...common, kind: 'promoted' },
      {
        ...common,
        kind: 'changed',
        newWhen: common.when,
        venueChanged: true,
        addressChanged: true,
      },
      { ...common, kind: 'eve', evening: false },
      { ...common, kind: 'maybeNudge', deadline: guestMailDay('2027-05-01', locale) },
      {
        ...common,
        kind: 'album',
        galleryUrl: 'https://photos.example.test/g/G',
        endsOn: null,
        protectedByPassword: false,
      },
      { ...common, kind: 'cancelled' },
      { ...common, kind: 'restored' },
    ]
    return facts.map((f) => {
      const mail = guestMail(to, f)
      return [f.kind, `${mail.subject}\n${mail.text}`] as const
    })
  }

  it.each(CLIENT_LOCALES)(
    'no text of the reply or of the invitation is in any of the nine mails, in %s',
    (locale) => {
      const mails = everyMail(locale)

      expect(mails).toHaveLength(GUEST_MAIL_KINDS.length)
      for (const [kind, text] of mails) {
        for (const secret of SECRETS) {
          expect(text, `${kind} must not carry ${secret}`).not.toContain(secret)
        }
        // The title was an address: the mail says it is the guest's invitation, and the venue is left out.
        expect(text).not.toMatch(/Chez nous/)
      }
    },
  )

  it('keeps the host’s title when it is a plain one, and the event’s name when the host left none', () => {
    const plain = guestMailBase({
      content: content({ title: null }),
      eventName: 'Mariage de Léa',
      startsAt: START,
      links: LINKS,
    })

    expect(plain.title).toBe('Mariage de Léa')
    expect(plain.venueName).toBe('Salle des fêtes')
  })

  it('reads only the answer and the number of people of a reply', () => {
    expect(receiptDetails(REPLY)).toEqual({ answer: 'yes', people: 3 })
  })
})
