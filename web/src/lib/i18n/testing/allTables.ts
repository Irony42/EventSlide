import { de } from '../de'
import { en } from '../en'
import { es } from '../es'
import { fr } from '../fr'
import { it } from '../it'
import { nl } from '../nl'
import { pt } from '../pt'
import { withFrenchFallback } from '../frenchFallback'
import { registerLocale } from '../localeTables'
import type { Locale } from '../locale'
import type { UiText } from '../translations'

/**
 * Every language, loaded, for tests. The app itself loads one table at a time
 * (`localeTables.ts`); a test that reads `TRANSLATIONS.de` or renders a surface in German
 * wants the table now, so `testing/setup.ts` registers all seven before each file.
 */
export const TRANSLATIONS: Readonly<Record<Locale, UiText>> = {
  fr,
  de: withFrenchFallback(de),
  en: withFrenchFallback(en),
  es: withFrenchFallback(es),
  it: withFrenchFallback(it),
  nl: withFrenchFallback(nl),
  pt: withFrenchFallback(pt),
}

export const registerAllTables = (): void => {
  for (const [locale, table] of Object.entries(TRANSLATIONS) as [Locale, UiText][]) {
    registerLocale(locale, table)
  }
}
