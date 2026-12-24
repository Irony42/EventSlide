import { type EventLanguage } from '../events/eventLanguage'

/**
 * The words around a mission's pages (spec 49, D3), by language: the label above the prompt, how many answered, and how many
 * more there were than the sheet shows. The prompt itself is the guests' content (read when the book is drawn, never here).
 * A number is a count, never a name. French keeps its no-break space before `:`, `;`, `!`, `?` (none is used here).
 */
export interface MissionTexts {
  readonly kicker: string
  readonly answers: (count: number) => string
  readonly others: (count: number) => string
}

const plural = (count: number, one: string, many: string): string => (count === 1 ? one : many)

export const MISSION_TEXTS: Readonly<Record<EventLanguage, MissionTexts>> = {
  fr: {
    kicker: 'Mission',
    answers: (n) => `${n} ${plural(n, 'réponse', 'réponses')}`,
    others: (n) => `et ${n} ${plural(n, 'autre', 'autres')}`,
  },
  en: {
    kicker: 'Mission',
    answers: (n) => `${n} ${plural(n, 'answer', 'answers')}`,
    others: (n) => `and ${n} more`,
  },
  de: {
    kicker: 'Mission',
    answers: (n) => `${n} ${plural(n, 'Antwort', 'Antworten')}`,
    others: (n) => `und ${n} weitere`,
  },
  es: {
    kicker: 'Misión',
    answers: (n) => `${n} ${plural(n, 'respuesta', 'respuestas')}`,
    others: (n) => `y ${n} más`,
  },
  it: {
    kicker: 'Missione',
    answers: (n) => `${n} ${plural(n, 'risposta', 'risposte')}`,
    others: (n) => `e altre ${n}`,
  },
  nl: {
    kicker: 'Opdracht',
    answers: (n) => `${n} ${plural(n, 'antwoord', 'antwoorden')}`,
    others: (n) => `en nog ${n}`,
  },
  pt: {
    kicker: 'Missão',
    answers: (n) => `${n} ${plural(n, 'resposta', 'respostas')}`,
    others: (n) => `e mais ${n}`,
  },
}

/**
 * The count of answers the opening and the sheet speak of: the plan's, else what the double page holds. `others` are those
 * neither page shows: the opening's photograph counts as shown, whether or not the sheet repeats it.
 */
export const missionCountsOf = (
  plan: {
    readonly pages: readonly {
      readonly missionId?: string | undefined
      readonly slots: readonly { readonly photoId: string }[]
    }[]
    readonly missionChapters?:
      readonly { readonly missionId: string; readonly answers: number }[] | undefined
  },
  missionId: string | undefined,
): { readonly total: number; readonly others: number } => {
  const shown = new Set(
    plan.pages
      .filter((page) => missionId !== undefined && page.missionId === missionId)
      .flatMap((page) => page.slots.map((slot) => slot.photoId)),
  ).size
  const total = Math.max(
    shown,
    plan.missionChapters?.find((chapter) => chapter.missionId === missionId)?.answers ?? 0,
  )
  return { total, others: total - shown }
}
