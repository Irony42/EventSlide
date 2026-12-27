import type { BookMission } from '../../../domain/book/bookMissions'
import type { BookPhoto } from '../../../domain/book/bookInput'
import { dropsLetters } from '../../../domain/book/pdfSafeText'
import type { EventId, MissionId } from '../../../domain/shared/ids'
import type { MissionRepository } from '../../ports/missionRepository'

/**
 * The missions the published photographs answer (spec 49): ids and creation instants, for `composeBook` and the facts. Scoped by
 * the event, so a mission id a guest supplied that is not this event's is simply absent. A mission nobody answered has no pair
 * and is not asked for.
 */
export const readBookMissions = async (
  missions: Pick<MissionRepository, 'findByIds'> | undefined,
  eventId: EventId,
  rows: readonly Pick<BookPhoto, 'missionId'>[],
): Promise<BookMission[]> => {
  if (missions === undefined) return []
  const ids = [...new Set(rows.flatMap((row) => (row.missionId === null ? [] : [row.missionId])))]
  if (ids.length === 0) return []
  return (await missions.findByIds(eventId, ids as MissionId[])).map((mission) => ({
    id: mission.id,
    createdAt: mission.createdAt,
    ...(dropsLetters(mission.prompt.toString()) ? { promptLosesLetters: true } : {}),
  }))
}
