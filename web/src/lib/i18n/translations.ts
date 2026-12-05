import { ApiError } from '../http'
import type { Translations } from './fr'

export { withFrenchFallback } from './frenchFallback'
export { translationsFor } from './localeTables'

/**
 * Every string in this app, in seven languages.
 *
 * **This module used to argue for translating only the guest's half**, on the grounds that
 * the admin console "has exactly one reader, and they are the person who installed the
 * box". Two premises to keep, because they are the reasons not to reinstate it: a
 * moderator is invited by e-mail, whatever language the host reads, so nothing implies they
 * read French — and the `wall` copy is *projected*. What survives is its best line, now a
 * reason to be careful rather than not to: a stale translation on the screen that decides
 * what goes on a projector is worse than French.
 *
 * **Which language each surface is in.** The guest's phone and the host's console take the
 * reader's own preference, resolved once by `LocaleProvider`. The projected wall takes the
 * **event's** `wallLanguage`, because it is the one surface with nobody in front of it —
 * `LocaleOverride` is the boundary and `src/domain/events/eventLanguage.ts` the argument.
 *
 * **What is never translated** is what people write: an event's name, a caption, a display
 * name, a mission prompt. So the wall prints a translated heading over untranslated
 * prompts, which is right — the heading is the product speaking and the prompt is the
 * host. `content.test.ts` enforces it.
 *
 * **Where the tables live in memory.** Not here: `localeTables.ts` holds them, French in the entry
 * chunk and each other language as a chunk of its own that is fetched before it is read (a table is
 * ~60 kB gzipped; seven of them were most of what a guest downloaded before the first paint).
 * `translationsFor` is synchronous and answers French for a table that is not there, so whatever
 * reads another language waits for it first: `localeTables.ts` lists who. A test that wants any
 * language at once reads `testing/allTables.ts`.
 *
 * Two strings stay outside this module's reach: `web/index.html`'s `<meta description>`
 * and `manifest.webmanifest`, fetched before any of this code runs. `web/index.html`
 * carries the note and what fixing it would take.
 */

/**
 * The same shape as `fr.ts`, with every literal widened to `string`. `fr.ts` is `as const`,
 * which makes `layoutNames` exhaustive and would otherwise require a second table to
 * contain the French words.
 */
export type Localized<T> = T extends (...args: infer A) => string
  ? (...args: A) => string
  : T extends string
    ? string
    : { readonly [K in keyof T]: Localized<T[K]> }

/**
 * Every string in the app, for one language: what a component renders **and** what
 * `de.ts`, `en.ts`, `es.ts` and `it.ts` have to be. Two types while half the app was
 * exempt; one name now, so they cannot drift apart again.
 *
 * A missing key, an excess key and a drifted parameter *type* all fail
 * `npm run typecheck`. **The compiler cannot see a phrase that declares *fewer*
 * parameters** — `() => string` is assignable to `(name: string) => string`, so
 * `clipHint: (seconds) => …` compiles and drops the megabyte limit out of the sentence.
 * Both are covered in `translations.test.ts`, by `@ts-expect-error` cases and the arity
 * case respectively.
 */
export type UiText = Localized<Translations>

/**
 * The sentence for a server error code, in one language. The server answers with a stable
 * machine code and never with prose, which is why adding a language touches no route.
 * Unknown codes are expected — `event.somethingNew` on a phone is worse than a generic
 * sentence.
 */
export const messageForCode = (code: string | undefined, text: UiText): string => {
  const table: Record<string, string | undefined> = text.errors
  // `Object.hasOwn` rather than a bare lookup: `code` is chosen by whatever answered the
  // request, so `{"error":{"code":"constructor"}}` would otherwise resolve to `Object`
  // itself and hand a guest a function where a sentence belongs.
  const message = code !== undefined && Object.hasOwn(text.errors, code) ? table[code] : undefined
  return message ?? text.errors.unknown
}

/**
 * The same, for a prompt that asks for a password and nothing else: changing it, confirming
 * oneself, setting up the second factor.
 *
 * `auth.invalidCredentials` is one sentence for the sign-in form on purpose: it names the address
 * as well, so that a wrong address and a wrong password cannot be told apart. These prompts have
 * no address field (the person is signed in already), so the same sentence reads as a refusal of
 * something they were never asked for. Here the refusal can only be the password.
 */
export const messageForPasswordError = (cause: unknown, text: UiText): string =>
  cause instanceof ApiError && cause.code === 'auth.invalidCredentials'
    ? text.auth.passwordIncorrect
    : messageForError(cause, text)

/**
 * A thrown value turned into a sentence a person can read, in the language they are reading.
 *
 * An `ApiError` carries the server's stable code and nothing else, so its sentence is
 * `messageForCode`. Anything that is not an `ApiError` is a bug in this build, which nobody
 * at the event can do anything about beyond retrying: it gets the generic sentence, never
 * the English internal message.
 *
 * The table is a parameter because this is a plain function, not a component: whichever hook
 * or screen caught the failure is the one holding the context, and hands over the active
 * table. A screen that needs a different line for "not an `ApiError`" does not use this.
 */
export const messageForError = (cause: unknown, text: UiText): string =>
  cause instanceof ApiError ? messageForCode(cause.code, text) : text.errors.unknown
