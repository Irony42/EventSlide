import type { PreparationDto, PreparationItemDto } from '../../../lib/api/dto'
import { formatDateTime, formatEventStart } from '../../../lib/format'
import type { Locale } from '../../../lib/i18n/locale'
import type { UiText } from '../../../lib/i18n/translations'
import { eveningZone } from '../../../lib/invite/timeZones'
import { canUndoDecline } from './preparationView'

/** What the page knows of the event, to say what was chosen. */
export interface LineFacts {
  readonly startsAt: string | null
  readonly startTimeKnown: boolean
  readonly timeZone: string | null
  readonly moderation: 'manual' | 'auto'
  readonly ambiance: string
}

const ambianceName = (text: UiText, ambiance: string): string => {
  const names: Readonly<Record<string, string>> = text.admin.themeAmbianceNames
  return names[ambiance] ?? ambiance
}

/**
 * One line's sentence in the list: what was chosen when it is done (so a named agreement is no longer blind),
 * why it matters when it is to do. The facts come from the server's answer and from the event; nothing is guessed.
 */
export const lineSentence = (
  item: PreparationItemDto,
  data: PreparationDto,
  facts: LineFacts,
  text: UiText,
  locale: Locale,
): string => {
  const sentence = chosenSentence(item, data, facts, text, locale)
  // Spec 54, 5.14: a line the host never touched says who settled it.
  return item.byTemplate === true ? `${sentence} · ${text.preparation.byTemplate}` : sentence
}

const chosenSentence = (
  item: PreparationItemDto,
  data: PreparationDto,
  facts: LineFacts,
  text: UiText,
  locale: Locale,
): string => {
  if (item.state !== 'done') return text.preparation.why[item.key]
  const when = item.doneAt === null ? null : (formatDateTime(item.doneAt, locale) ?? item.doneAt)
  const stamp = when === null ? text.preparation.done : text.preparation.chosen.doneOn(when)
  switch (item.key) {
    case 'schedule':
      return (
        (facts.startsAt === null
          ? null
          : formatEventStart(
              facts.startsAt,
              locale,
              eveningZone(facts.timeZone),
              facts.startTimeKnown,
            )) ?? text.preparation.done
      )
    case 'appearance': {
      const name = text.preparation.chosen.appearance(ambianceName(text, facts.ambiance))
      return when === null ? name : `${name} · ${stamp}`
    }
    case 'moderation':
      return facts.moderation === 'manual'
        ? text.preparation.chosen.moderationManual
        : text.preparation.chosen.moderationAuto
    case 'invitations':
      return canUndoDecline(data)
        ? text.preparation.chosen.invitationDeclined
        : text.preparation.chosen.invitationOn
    case 'rsvps':
      return text.preparation.chosen.rsvps
    case 'print':
    case 'rehearsal':
    case 'moderator':
      return stamp
  }
}
