import type { ThemeAmbiance } from '../../../lib/api/dto'
import type { Locale } from '../../../lib/i18n/locale'
import { deIdeas } from './ideas/de'
import { enIdeas } from './ideas/en'
import { esIdeas } from './ideas/es'
import { frIdeas } from './ideas/fr'
import { itIdeas } from './ideas/it'
import { nlIdeas } from './ideas/nl'
import { ptIdeas } from './ideas/pt'
import type { IdeaTable, MissionIdea, MissionOccasion } from './ideaTypes'

export { MISSION_OCCASIONS } from './ideaTypes'
export type { MissionIdea, MissionOccasion } from './ideaTypes'

/**
 * Ready-made mission prompts per occasion (spec 50).
 *
 * **Why these are not in the translation tables**, unlike `challenge.ideas`: they are not the
 * host's interface, they are text that becomes the host's own the moment it is added, in the
 * language of the *evening* (`wallLanguage`), which is not necessarily the language the host
 * reads the console in. A German table loaded for a German console would carry 56 lines it never
 * shows. The labels around them (occasion names, buttons) are interface and live in the tables.
 *
 * Once added, an idea is an ordinary mission: nothing links it back here, and nothing translates
 * it afterwards (a prompt is content).
 */
const IDEAS: Readonly<Record<Locale, IdeaTable>> = {
  fr: frIdeas,
  de: deIdeas,
  en: enIdeas,
  es: esIdeas,
  it: itIdeas,
  nl: nlIdeas,
  pt: ptIdeas,
}

export const missionIdeas = (locale: Locale, occasion: MissionOccasion): readonly MissionIdea[] =>
  IDEAS[locale][occasion]

/**
 * The occasion the panel opens on, from the ambiance. Nothing is stored: an evening does not know
 * it is a wedding, only that it wears the wedding look. Every ambiance answers, so a new one added
 * to `THEME_AMBIANCES` fails the compiler here until somebody decides.
 */
const OCCASION_OF_AMBIANCE: Readonly<Record<ThemeAmbiance, MissionOccasion>> = {
  eventslide: 'any',
  guinguette: 'any',
  riviera: 'any',
  champs: 'any',
  bivouac: 'any',
  cabaret: 'any',
  noces: 'wedding',
  veillee: 'season',
  flocons: 'season',
  minuit: 'season',
  champagne: 'season',
  billetdoux: 'any',
  sortilege: 'any',
  custom: 'any',
}

export const occasionForAmbiance = (ambiance: ThemeAmbiance): MissionOccasion =>
  OCCASION_OF_AMBIANCE[ambiance]

/**
 * What the server does to a prompt before comparing (`toSingleLine`): line breaks and runs of
 * space fold to one space, invisible characters go, the ends are trimmed. A twin written for the
 * web, which may not import `src/domain`; `missionIdeas.test.ts` pins that no idea changes under
 * it, so the two cannot disagree about an idea.
 */
export const toSingleLine = (raw: string): string =>
  raw
    .replace(/[\t\n\r\f\v]+/g, ' ')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s{2,}/gu, ' ')
    .trim()

/**
 * Is the idea already one of the host's missions? The server's own comparison: folded text, exact
 * equality. Not case-insensitive, which would hide an idea the server would accept.
 */
export const isIdeaPresent = (idea: MissionIdea, prompts: readonly string[]): boolean => {
  const wanted = toSingleLine(idea.text)
  return prompts.some((prompt) => toSingleLine(prompt) === wanted)
}
