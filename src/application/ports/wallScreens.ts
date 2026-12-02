import type { EventId } from '../../domain/shared/ids'

/**
 * How many walls are open on an event right now (spec 40, §2.8): the number the remote control page
 * says as « 2 écrans ouverts ».
 *
 * An indication, not a record: it counts the live connections of the public wall's stream, in this
 * process, and nothing is stored. A wall that was closed leaves the count when its connection ends
 * (at most one heartbeat later), and a wall tab left open counts. The moderation console is not a wall.
 */
export interface WallScreens {
  count(eventId: EventId): number
}
