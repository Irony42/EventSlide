import type { EventMoment, EventSection, MenuGroup } from './eventSections'

/**
 * Which moments of the menu are unfolded (spec 54, point 5.1; surface: the host and the
 * moderator, laptop). Pure view state: the menu's groups and their sections are
 * `eventSections.ts`'s.
 *
 * By default the moment the event is in and the moment of the page on screen are open. A group
 * the host opened or closed stays so for the rest of their visit (the browser tab's), except that
 * arriving on a page always shows its entry: a moment closed earlier opens again for that page,
 * and closes if the host closes it while there.
 */

export type GroupChoices = Partial<Record<EventMoment, boolean>>

export const isGroupOpen = (
  group: MenuGroup,
  pageMoment: EventMoment | null,
  choice: boolean | undefined,
  closedOnThisPage = false,
): boolean => (group.moment === pageMoment ? !closedOnThisPage : (choice ?? group.current))

/** What waits for a gesture, by the entry that carries its count. */
export interface Waiting {
  readonly photos: number
  readonly messages: number
  readonly replies: number
}

export const NOTHING_WAITING: Waiting = { photos: 0, messages: 0, replies: 0 }

/** The waiting things whose entry is among these sections: a folded group says them on its title. */
export const waitingIn = (sections: readonly EventSection[], waiting: Waiting): Waiting => ({
  photos: sections.includes('moderation') ? waiting.photos : 0,
  messages: sections.includes('guestbook') ? waiting.messages : 0,
  replies: sections.includes('rsvps') ? waiting.replies : 0,
})

export const totalWaiting = ({ photos, messages, replies }: Waiting): number =>
  photos + messages + replies

const keyOf = (slug: string): string => `eventslide.menuGroups.${slug}`

/** The host's own openings and closings of this visit; nothing when the browser keeps none. */
export const readGroupChoices = (slug: string): GroupChoices => {
  try {
    const stored: unknown = JSON.parse(window.sessionStorage.getItem(keyOf(slug)) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    const choices: GroupChoices = {}
    for (const moment of ['before', 'during', 'after'] as const) {
      const value = (stored as Record<string, unknown>)[moment]
      if (typeof value === 'boolean') choices[moment] = value
    }
    return choices
  } catch {
    return {}
  }
}

export const writeGroupChoices = (slug: string, choices: GroupChoices): void => {
  try {
    window.sessionStorage.setItem(keyOf(slug), JSON.stringify(choices))
  } catch {
    // Storage refused (private browsing, quota): the choices last as long as the menu does.
  }
}
