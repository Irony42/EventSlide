import type { BookPhoto } from '../../../domain/book/bookInput'
import type { BookOptionsV2 } from '../../../domain/book/bookOptionsV2'
import type { BookPlan } from '../../../domain/book/bookPlan'
import type {
  EventId,
  GuestId,
  GuestbookEntryId,
  MissionId,
  PhotoId,
} from '../../../domain/shared/ids'
import type { GuestRepository } from '../../ports/guestRepository'
import type { MissionRepository } from '../../ports/missionRepository'
import { MAX_THANKED, textOrNull } from './presentBookPages'

export interface ReadPresentWordsDeps {
  readonly guests: Pick<GuestRepository, 'findNamesByIds'>
  readonly missions: Pick<MissionRepository, 'findByIds'>
}

/**
 * The words a plan shows that are not in the plan (spec 26, spec 47): the prompts of the missions its photographs answer,
 * and, when names are on, the first names of the people it credits. Read only for what the plan keeps.
 */
export const readPresentWords = async (
  { guests, missions }: ReadPresentWordsDeps,
  input: {
    readonly eventId: EventId
    readonly plan: BookPlan
    readonly options: Pick<BookOptionsV2, 'showAuthors'>
    readonly rows: readonly BookPhoto[]
    readonly messageAuthors: ReadonlyMap<GuestbookEntryId, GuestId>
    /** Spec 49: missions the host took out, whose prompt the editor shows beside 'Put back'. */
    readonly extraMissions?: readonly MissionId[] | undefined
  },
): Promise<{
  readonly names: ReadonlyMap<GuestId, string>
  readonly prompts: ReadonlyMap<MissionId, string>
}> => {
  const { eventId, plan, options } = input
  const metaOf = new Map(input.rows.map((row) => [row.id, row]))
  const missionIds = new Set<MissionId>()
  for (const page of plan.pages) {
    for (const slot of page.slots) {
      const id = metaOf.get(slot.photoId as PhotoId)!.missionId
      if (id !== null) missionIds.add(id)
    }
  }
  for (const id of input.extraMissions ?? []) missionIds.add(id)
  const prompts = new Map<MissionId, string>()
  if (missionIds.size > 0) {
    for (const mission of await missions.findByIds(eventId, [...missionIds])) {
      const prompt = textOrNull(mission.prompt.toString(), 80)
      if (prompt !== null) prompts.set(mission.id, prompt)
    }
  }
  const wanted = new Set<GuestId>()
  if (options.showAuthors) {
    for (const page of plan.pages) {
      for (const slot of page.slots) {
        const id = metaOf.get(slot.photoId as PhotoId)!.guestId
        if (id !== null) wanted.add(id)
      }
      for (const id of page.messageIds ?? []) {
        wanted.add(input.messageAuthors.get(id)!)
      }
    }
    for (const photographer of plan.photographers.slice(0, MAX_THANKED)) {
      wanted.add(photographer.guestId)
    }
  }
  const names =
    wanted.size === 0
      ? new Map<GuestId, string>()
      : await guests.findNamesByIds(eventId, [...wanted])
  return { names, prompts }
}
