import type { MissionScope } from '../../../lib/api/dto'

/**
 * The seven occasions a host picks from. `any` comes first: it is what a soirée with no
 * recognisable occasion opens on.
 */
export const MISSION_OCCASIONS = [
  'any',
  'wedding',
  'birthday',
  'family',
  'season',
  'friends',
  'company',
] as const

export type MissionOccasion = (typeof MISSION_OCCASIONS)[number]

/** One ready-made prompt: the text that becomes a mission, and who it is asked of. */
export interface MissionIdea {
  readonly text: string
  readonly scope: MissionScope
}

/** Eight ideas per occasion, in one language. */
export type IdeaTable = Readonly<Record<MissionOccasion, readonly MissionIdea[]>>

/** An idea each guest can answer. */
export const guest = (text: string): MissionIdea => ({ text, scope: 'guest' })

/** An idea the whole evening answers once: the first approved photo ticks it for everybody. */
export const evening = (text: string): MissionIdea => ({ text, scope: 'event' })
