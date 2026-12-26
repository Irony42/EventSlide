import { describe, expect, it } from 'vitest'
import { TRANSLATIONS } from './testing/allTables'
import { SUPPORTED_LOCALES } from './locale'

/** Sentences of the console that have to say the right thing in all seven languages. */
const NUMBER_SIX: Readonly<Record<string, RegExp>> = {
  fr: /\bsix\b/iu,
  en: /\bsix\b/iu,
  de: /\bsechs\b/iu,
  es: /\bseis\b/iu,
  it: /\bsei\b/iu,
  nl: /\bzes\b/iu,
  pt: /\bseis\b/iu,
}

/** How each language says « voice » in « voice message ». */
const VOICE: Readonly<Record<string, RegExp>> = {
  fr: /vocaux/u,
  en: /voice/u,
  de: /Sprachnachrichten/u,
  es: /de voz/u,
  it: /vocali/u,
  nl: /spraakberichten/u,
  pt: /de voz/u,
}

describe.each(SUPPORTED_LOCALES)('the console in %s', (locale) => {
  const table = TRANSLATIONS[locale]

  it('counts no ambiances in the custom ambiance’s hint: there are more than it once said', () => {
    expect(table.admin.customFacesHint).not.toMatch(NUMBER_SIX[locale] ?? /$^/u)
  })

  it('says it keeps voice messages, and not the written ones waiting beside them', () => {
    const words = VOICE[locale] ?? /$^/u

    expect(table.guestbookVoiceHost.keepPending(2)).toMatch(words)
    expect(table.guestbookVoiceHost.keepConfirm).toMatch(words)
  })
})
