import {
  signupDiskAllowsOpening,
  signupFreshClientsSince,
} from '../../../domain/signups/signupDiskGuard'
import type { ClientRepository } from '../../ports/clientRepository'
import type { DiskSpaceChecker } from '../../ports/diskSpace'

export interface SignupDiskGuardDeps {
  /** Only the count the disk guard multiplies. */
  readonly clients: Pick<ClientRepository, 'countClientsReservingRoom'>
  readonly disk: DiskSpaceChecker
  /** The media root: the disk where a client's 5 GB are reserved. */
  readonly mediaDiskPath: string
  /** The other directories the box writes to (the database's): they only keep `minFreeDiskBytes`. */
  readonly otherDiskPaths: readonly string[]
  /** `MIN_FREE_DISK_BYTES`. */
  readonly minFreeDiskBytes: number
}

/** Whether one more account may open by itself right now (`signupDiskAllowsOpening`). */
export type SignupDiskGuardCheck = (now: Date) => Promise<boolean>

/**
 * The disk guard of mode `open`, read from the box: **one function for the preview of a confirmation link
 * and for pressing its button** (spec 37), so what the page promised and what the press decides on come
 * from the same reading. A free space that cannot be read is a no (`signupDiskAllowsOpening`).
 */
export const makeSignupDiskGuardCheck =
  ({
    clients,
    disk,
    mediaDiskPath,
    otherDiskPaths,
    minFreeDiskBytes,
  }: SignupDiskGuardDeps): SignupDiskGuardCheck =>
  async (now) => {
    const clientsReservingRoom = await clients.countClientsReservingRoom(
      signupFreshClientsSince(now),
    )
    const [mediaFreeBytes, otherFreeBytes] = await Promise.all([
      disk.freeBytes(mediaDiskPath),
      Promise.all(otherDiskPaths.map((path) => disk.freeBytes(path))),
    ])
    return signupDiskAllowsOpening({
      mediaFreeBytes,
      otherFreeBytes,
      minFreeDiskBytes,
      clientsReservingRoom,
    })
  }
