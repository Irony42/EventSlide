import { evaluateDiskSpace, type FreeBytesReading } from '../shared/diskSpaceGuard'

/**
 * The disk guard of mode `open` (spec 31 section 3, `docs/costs.md` 4.4): a box that opens accounts by
 * itself keeps room for the clients it already has to fill up. Pure; the use case reads the free space.
 *
 * **The guard is not atomic**: two confirmations may both read the same free space and both pass. What
 * bounds that race is the day's ceiling (`SIGNUP_MAX_PER_DAY`), which caps how many can pass at once.
 */

/** What one client may fill on the hosted box (`NEW_CLIENT_MAX_TOTAL_BYTES`): 5 GB. */
export const SIGNUP_DISK_PER_CLIENT_BYTES = 5_000_000_000

/** `SIGNUP_DISK_HEADROOM_CLIENTS` when the box sets nothing: room for 4 clients filling up at once. */
export const SIGNUP_DISK_HEADROOM_CLIENTS_DEFAULT = 4

/**
 * The free space the **media disk** of an `open` box must still have to open one more account: the
 * minimum the box keeps free anyway (`MIN_FREE_DISK_BYTES`), plus 5 GB for each of the `headroomClients`
 * clients that could fill their room at the same time, the newcomer among them.
 *
 * **It does not depend on how many clients the box has.** The free space it is compared with already lacks
 * what every client has really stored, and each client stays capped at its own ceiling. The 3.19 rule
 * (5 GB set aside per client with an event or created in the last 30 days) promised every client its full
 * room at once: on the hosted box, 52 GB of media holding 0.6 GB of photographs, it held every signup past
 * the eighth client. This one overbooks on purpose, like most hosts do: it keeps room for a few clients to
 * fill up before the operator grows the disk, and the upload guard (`MIN_FREE_DISK_BYTES`) refuses
 * photographs rather than let the disk fill if more of them do.
 */
export const signupDiskThreshold = (input: {
  readonly minFreeDiskBytes: number
  /** `SIGNUP_DISK_HEADROOM_CLIENTS`: how many clients may fill their 5 GB at once. */
  readonly headroomClients: number
}): number => input.minFreeDiskBytes + SIGNUP_DISK_PER_CLIENT_BYTES * input.headroomClients

/**
 * Whether one more account may open by itself. **The headroom is photographs, so only the media disk
 * carries it**: every other disk the box writes to (the database's) must only keep `MIN_FREE_DISK_BYTES`,
 * as it must for any upload. Applying the headroom to the database's disk would hold every signup on a box
 * whose database sits on a small volume of its own (10 GB on the hosted box, against 52 GB of media).
 *
 * A reading that failed (`null`) holds the signup, as `evaluateDiskSpace` does. When the database
 * shares the media disk, the media check is the stricter of the two and decides alone.
 */
export const signupDiskAllowsOpening = (input: {
  readonly mediaFreeBytes: FreeBytesReading
  readonly otherFreeBytes: readonly FreeBytesReading[]
  readonly minFreeDiskBytes: number
  readonly headroomClients: number
}): boolean => {
  const threshold = signupDiskThreshold({
    minFreeDiskBytes: input.minFreeDiskBytes,
    headroomClients: input.headroomClients,
  })
  if (!evaluateDiskSpace([input.mediaFreeBytes], threshold).sufficient) return false
  return (
    input.otherFreeBytes.length === 0 ||
    evaluateDiskSpace(input.otherFreeBytes, input.minFreeDiskBytes).sufficient
  )
}
