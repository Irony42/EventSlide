import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { es } from './es'
import { fr } from './fr'
import { it as italian } from './it'

/**
 * Italian and Spanish are formal everywhere (`Lei`, `usted`): every surface of both dictionaries,
 * the printed cards among them, and the text kept outside them (mails, the Telegram bot, the
 * printed book, exports, push notices, mission ideas). `guestAddress.test.ts` holds the other
 * languages to the same rule on what a guest reads.
 *
 * An Italian control is the bare imperative (`Riprova`, `Invia`), which names an action and is
 * not a form of address: the imperative is only refused in prose, a string that closes with a
 * sentence mark, and on the printed cards. Spanish controls are infinitives, so there it is
 * refused anywhere.
 *
 * The lists are closed: a form nobody wrote down here passes. Add it when one is found.
 */

/** A word on its own: letters on either side, accented or not, are another word. */
const word = (list: string): RegExp => new RegExp(`(?<![\\p{L}’'/])(${list})(?![\\p{L}])`, 'iu')

/**
 * The same word where a sentence or what follows a colon starts, which is where an imperative
 * stands. Further in, the same letters are mostly the third person (« y muestra el mensaje »).
 */
const opening = (list: string): RegExp =>
  new RegExp(`(^|[.!?:]\\s+|[¡¿])(${list})(?![\\p{L}])`, 'iu')

const FAMILIAR = {
  es: word(
    'tú|tu|tus|ti|te|tuyos?|tuyas?|contigo|puedes|quieres|tienes|eres|estás|has|vas|haces|debes|sabes|ves|pides|eliges|elijas|quieras|reveles|reanudes|confirmes|guardas de|vosotros|vuestr[oa]s?|venid|sois|\\p{L}+[áé]is|pégalo|cópialo|ábrelo|pídelo|pídeselo|inténtalo|acórtalos?|corrígelos?|créalo|selecciónalo|nómbrame|compruébalo|rehazlo|ponle|ordenaste|escribiste',
  ),
  it: word(
    'tu|tuo|tua|tuoi|tue|te|ti|puoi|hai|vuoi|devi|sai|avevi|vieni|ciao|sei (?:un|una|il|già|stato|stata)|\\p{L}{2,}(?:[ae]rai|irai)|scegline|aggiungine|incollalo|selezionalo|accorcialo|modificala|nominami|ricaricala|controllalo|inviane|rifallo|guardala|portala|ciò che conservi|quando lasci',
  ),
} as const

const IMPERATIVE_VERBS = {
  es: 'elige|indica|escribe|comprueba|vuelve|pulsa|toca|abre|cierra|haz|añade|borra|quita|copia|pega|descarga|sube|activa|desactiva|envía|deja|revisa|recarga|actualiza|selecciona|responde|sigue|pide|avisa|imprime|comparte|escanea|enfoca|muestra|pon|mira|rellena|introduce|publica|prueba|pasa|renombra|apunta',
  it: 'scegli|inserisci|controlla|aggiungi|tocca(?! a )|spunta|apri|chiudi|clicca|invia|salva|incolla|scarica|attiva|disattiva|crea|elimina|rimuovi|usa|scrivi|lascia|indica|riprova|accedi|torna|chiedi|stampa|condividi|inquadra|mostra|togli|guarda|rispondi|digita|manda|spunta|accendi|annulla|avvia|ricomincia|dai|passa|rinomina|promuovi|avanza|timbra',
} as const

const IMPERATIVE = {
  es: opening(IMPERATIVE_VERBS.es),
  it: opening(IMPERATIVE_VERBS.it),
} as const

/** The plural of several people: right towards a household or a whole room, not towards one host. */
const PLURAL_IT = [
  word('voi|vostr[oaie]|avete|potete|siete|sarete|vedrete|tenete'),
  opening(
    'cliccate|scrivete|lasciate|scegliete|toccate|riprovate|ricaricate|usate|fate|controllate|inviate|inquadrate|selezionate|deselezionate|salvate|eliminate',
  ),
  // An imperative with its pronoun attached (toglietelo, provatene).
  word('\\p{L}+[aei]te(?:lo|la|li|le|ne|ci|mi)'),
]

/** Read by several people at once, or typed by the host into an example: by key. */
const PLURAL_ADDRESSEES: readonly RegExp[] = [
  /^admin\.welcomeMessagePlaceholder$/,
  /^announcement\.ideas(Discreet)?\./,
  /^challenge\.ideas\./,
  /^errors\.rsvp\.partyTooBig$/,
  /^guestInvite\.email\.attachmentNote$/,
  /^guestInvite\.card\./,
  /^rsvp\.guest\./,
  /^rsvp\.households\.reminderMessage/,
  /^wall\./,
]

/** Words that look like an address and are not one, by key. */
const NOT_AN_ADDRESS: Record<'es' | 'it', readonly RegExp[]> = {
  es: [
    // « Abre el buffet »: the buffet opens.
    /^announcement\.ideas(Discreet)?\./,
    // « Prueba » the noun (a rehearsal), « Rellena » and « Activa » the adjectives.
    /^preparation\.(testPill|test\.finished|test\.abandoned)$/,
    /^admin\.printTinSolid$/,
    /^site\.accountActive$/,
    // Third person: what an action or a screen does, what a guest or the table is doing.
    /^moderation\.removed$/,
    /^admin\.(tablePlacesClearHint|printKitLogoHint)$/,
    /^rsvp\.guest\.stayWaitlist$/,
    /^printKit\.tableKit\.hotel\.wantsPhoto$/,
    /^eventMenu\.newTab$/,
    /^site\.deleteBody$/,
  ],
  it: [
    // Third person: what the action does.
    /^site\.eraseIntro$/,
    // They name two buttons by their labels, each before a colon.
    /^moderation\.decisionsExplained$/,
    /^admin\.tourEveningBody(Manual|Auto)$/,
  ],
}

interface Entry {
  readonly at: string
  readonly text: string
}

const entriesOf = (value: unknown, at: string): Entry[] => {
  if (typeof value === 'string') return [{ at, text: value }]
  if (typeof value === 'function') {
    const call = value as (...args: unknown[]) => unknown
    // Every branch a count or a flag picks.
    return [
      [1, 'X', true, 'Y'],
      [3, 'Z', false, null],
      // « None » has a sentence of its own.
      [0, 0, 0, 0],
      [2, 2, 2, 2],
      // The sentences that are handed a list.
      [['X'], ['Z']],
    ].flatMap((args) => {
      try {
        return entriesOf(call(...args), at)
      } catch {
        // These arguments are not this sentence's shape; another row of them is.
        return []
      }
    })
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, inner]) =>
      entriesOf(inner, at === '' ? key : `${at}.${key}`),
    )
  }
  return []
}

const ROOT = resolve(__dirname, '../../../..')

const sources = (folder: string): string[] =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
    .map((path) => `${folder}/${path.replaceAll('\\', '/')}`)
    .filter((path) => /\.tsx?$/.test(path) && !/\.test\.|\/testing\/|\/i18n\//.test(path))

/**
 * The `es` and `it` tables of a module kept outside the dictionaries: what hangs under an `es:` or
 * `it:` key, a `const ES` or `const IT` phrase book, or a whole `ideas/es.ts`.
 */
const tablesIn = (path: string, lang: 'es' | 'it'): Entry[] => {
  const lines = readFileSync(join(ROOT, path), 'utf8').split(/\r?\n/)
  const whole = path.endsWith(`/ideas/${lang}.ts`)
  const start = new RegExp(`^(\\s*)(?:'?${lang}'?:|const ${lang.toUpperCase()}\\b)`)
  const picked: number[] = []
  lines.forEach((line, index) => {
    if (whole) picked.push(index)
    const match = start.exec(line)
    if (match === null || whole) return
    picked.push(index)
    if (!/([{[(:]|=>)\s*$/.test(line)) return
    const indent = (match[1] ?? '').length
    for (let next = index + 1; next < lines.length; next += 1) {
      const depth = lines[next]?.search(/\S/) ?? -1
      if (depth >= 0 && depth <= indent) break
      picked.push(next)
    }
  })
  return picked.flatMap((index) => {
    const line = lines[index] ?? ''
    if (/^\s*(\/\/|\/?\*|import )/.test(line)) return []
    const literals = line.match(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`?/g) ?? []
    return literals.map((literal) => ({
      at: `${path}:${index + 1}`,
      text: literal.replace(/^['"`]|['"`]$/g, ''),
    }))
  })
}

/**
 * Where the French asks the reader to do something (`-ez`), a clause that follows a comma is an
 * instruction too (« pour corriger un nom, renommez le moment »).
 */
const AFTER_COMMA: Record<'es' | 'it', RegExp> = {
  es: new RegExp(`[,;]\\s+(${IMPERATIVE_VERBS.es})(?![\\p{L}])`, 'iu'),
  it: new RegExp(`[,;]\\s+(${IMPERATIVE_VERBS.it})(?![\\p{L}])`, 'iu'),
}

/** Headings that are an instruction to the reader and close without a mark: held as prose. */
const INSTRUCTION_HEADINGS = /^(printKit\.|preparation\.test\.\w+Title$)/

const LANGUAGES = [
  ['es', es],
  ['it', italian],
] as const

const familiarIn = (lang: 'es' | 'it', entries: readonly Entry[], allProse: boolean): string[] =>
  entries
    .filter(({ text }) => {
      const prose = allProse || lang === 'es' || /[.!?]$/.test(text)
      return FAMILIAR[lang].test(text) || (prose && IMPERATIVE[lang].test(text))
    })
    .map(({ at, text }) => `${at}: ${text}`)

describe('Italian and Spanish are formal everywhere', () => {
  it.each(LANGUAGES)('%s: no familiar form in the dictionary', (lang, table) => {
    const entries = entriesOf(table, '').filter(
      ({ at }) => !NOT_AN_ADDRESS[lang].some((known) => known.test(at)),
    )
    expect(entries.length).toBeGreaterThan(3000)
    const headings = entries.filter(({ at }) => INSTRUCTION_HEADINGS.test(at))
    expect([...familiarIn(lang, entries, false), ...familiarIn(lang, headings, true)]).toEqual([])
  })

  it.each(LANGUAGES)('%s: no familiar imperative after a comma', (lang, table) => {
    const asked = new Set(
      entriesOf(fr, '')
        .filter(({ text }) => /\p{L}ez(?!\p{L})/u.test(text))
        .map(({ at }) => at),
    )
    expect(asked.size).toBeGreaterThan(300)
    const familiar = entriesOf(table, '').filter(
      ({ at, text }) =>
        asked.has(at) &&
        AFTER_COMMA[lang].test(text) &&
        !NOT_AN_ADDRESS[lang].some((known) => known.test(at)),
    )
    expect(familiar.map(({ at, text }) => `${at}: ${text}`)).toEqual([])
  })

  it.each(LANGUAGES)('%s: the guided tour names its two buttons by their labels', (_, table) => {
    for (const body of [table.admin.tourEveningBodyManual, table.admin.tourEveningBodyAuto]) {
      expect(body).toContain(`${table.admin.openWall}: `)
    }
  })

  it('it: one person is not addressed in the plural', () => {
    const plural = entriesOf(italian, '').filter(
      ({ at, text }) =>
        PLURAL_IT.some((form) => form.test(text)) &&
        !PLURAL_ADDRESSEES.some((known) => known.test(at)),
    )
    expect(plural.map(({ at, text }) => `${at}: ${text}`)).toEqual([])
  })

  it.each(['es', 'it'] as const)('%s: no familiar form outside the dictionaries', (lang) => {
    const entries = [...sources('src'), ...sources('web/src')].flatMap((path) =>
      tablesIn(path, lang),
    )
    expect(entries.length).toBeGreaterThan(400)
    expect(familiarIn(lang, entries, true)).toEqual([])
  })
})
