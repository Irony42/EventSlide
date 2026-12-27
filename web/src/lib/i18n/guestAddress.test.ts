import { describe, expect, it } from 'vitest'
import { es } from './es'
import { it as italian } from './it'
import { nl } from './nl'
import { de } from './de'
import { en } from './en'
import { pt } from './pt'
import { fr } from './fr'
import type { UiText } from './translations'

/**
 * What a guest reads addresses them formally (DESIGN-SYSTEM.md section 10, « vouvoiement
 * everywhere »): the invitation page and its replies, the card that is sent to them, the upload
 * page and the camera roll, the link that stops the mails. The mails already do
 * (`guestMails.ts`); a page that says « tú » and then a mail that says « usted » reads as two
 * products. German has its own file (`deSie.test.ts`).
 *
 * Dutch is formal on the invitation and what follows from it (reply, card, mail stop); its
 * upload app still says « je » throughout, which is not judged here.
 */

const stringsOf = (value: unknown): string[] => {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') {
    const call = value as (...args: unknown[]) => unknown
    // Every branch a count or a flag picks: one and several, on and off.
    return [
      [1, 'un', true],
      [3, 'trois', false],
    ].flatMap((args) => stringsOf(call(...args)))
  }
  if (typeof value === 'object' && value !== null) return Object.values(value).flatMap(stringsOf)
  return []
}

const replyErrors = (table: UiText): string[] =>
  Object.entries(table.errors)
    .filter(([code]) => code.startsWith('rsvp.') || code.startsWith('household.'))
    .flatMap(([, message]) => stringsOf(message))

const invitation = (table: UiText): string[] =>
  stringsOf([
    table.rsvp.guest,
    table.rsvp.absent,
    table.guestInvite.page,
    table.guestInvite.card,
    table.guestMailStop,
    // The reminder a household that has not answered is sent.
    table.rsvp.households.reminderSubject,
    table.rsvp.households.reminderMessage,
    replyErrors(table),
  ])

const uploadApp = (table: UiText): string[] => stringsOf([table.upload, table.reveal])

/** A word on its own: letters on either side, accented or not, are another word. */
const words = (list: string): RegExp => new RegExp(`(?<![\\p{L}’'])(${list})(?![\\p{L}])`, 'iu')

const CASES: readonly (readonly [string, readonly string[], RegExp])[] = [
  [
    'es',
    [...invitation(es), ...uploadApp(es)],
    words(
      'tú|tu|tus|te|ti|contigo|podéis|venís|puedes|quieres|tienes|vendrás|vienes|respondes|seréis|sigues|habías|responde|inténtalo|comprueba|cópialo|pídeselo|pide uno|avisa al|redúcelo|escribe|indica|elige|ábrelo|recibirás|acorta|deja|sois|vosotros|vuestro|vuestra',
    ),
  ],
  [
    'it',
    [...invitation(italian), ...uploadApp(italian)],
    // Bare imperatives on a control stay (« Riprova », « Invia »): the file's own convention.
    words('tu|tuo|tua|tuoi|tue|te|ti|puoi|sei|hai|vuoi|sarai|resti|avevi|vieni|ciao|riceverai'),
  ],
  ['nl', invitation(nl), words('hoi|je|jij|jou|jouw|jullie|jezelf')],
  ['pt', [...invitation(pt), ...uploadApp(pt)], words('tu|teu|tua|teus|tuas|contigo')],
  ['fr', [...invitation(fr), ...uploadApp(fr)], words('tu|toi|ton|ta|tes|te')],
]

describe('the guest is addressed formally', () => {
  // A control keeps the bare imperative in Italian; a sentence that asks something does not.
  it('it: no familiar imperative in an error sentence', () => {
    const imperative = words(
      'indica|riducilo|avvisa|scegli|rispondi|inserisci|controlla|chiedine|copialo|lascia|salva|aggiungi',
    )
    expect(replyErrors(italian).filter((text) => imperative.test(text))).toEqual([])
  })

  // « Scegli … le sue foto » reads as choosing among somebody else's photos.
  it('it: the upload buttons put no possessive after their bare imperative', () => {
    const buttons = [italian.upload.addPhotos, italian.upload.addPhotosOrClips]
    expect(buttons.filter((text) => words('sue|suoi|tue|tuoi').test(text))).toEqual([])
  })

  it.each(CASES)('%s: no familiar form on what a guest reads', (_locale, strings, informal) => {
    expect(strings.length).toBeGreaterThan(100)
    expect(strings.filter((text) => informal.test(text))).toEqual([])
  })
})

describe('the host’s setting quotes the reply block by the title the guest sees', () => {
  it.each(Object.entries({ fr, en, es, it: italian, de, nl, pt }))('%s', (_locale, table) => {
    expect(table.rsvp.host.askHint).toContain(table.rsvp.guest.title)
  })
})
