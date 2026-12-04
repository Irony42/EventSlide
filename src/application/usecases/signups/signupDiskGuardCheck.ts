import { signupDiskAllowsOpening } from '../../../domain/signups/signupDiskGuard'
import type { DiskSpaceChecker } from '../../ports/diskSpace'

export interface SignupDiskGuardDeps {
  readonly disk: DiskSpaceChecker
  /** The media root: the disk that keeps the headroom. */
  readonly mediaDiskPath: string
  /** The other directories the box writes to (the database's): they only keep `minFreeDiskBytes`. */
  readonly otherDiskPaths: readonly string[]
  /** `MIN_FREE_DISK_BYTES`. */
  readonly minFreeDiskBytes: number
  /** How many clients may fill their 5 GB at once (`SIGNUP_DISK_HEADROOM_CLIENTS_DEFAULT` on a box). */
  readonly headroomClients: number
}

/** Whether one more account may open by itself right now (`signupDiskAllowsOpening`). */
export type SignupDiskGuardCheck = () => Promise<boolean>

/**
 * The disk guard of mode `open`, read from the box: **one function for the preview of a confirmation link
 * and for pressing its button** (spec 37), so what the page promised and what the press decides on come
 * from the same reading. A free space that cannot be read is a no (`signupDiskAllowsOpening`).
 */
export const makeSignupDiskGuardCheck =
  ({
    disk,
    mediaDiskPath,
    otherDiskPaths,
    minFreeDiskBytes,
    headroomClients,
  }: SignupDiskGuardDeps): SignupDiskGuardCheck =>
  async () => {
    const [mediaFreeBytes, otherFreeBytes] = await Promise.all([
      disk.freeBytes(mediaDiskPath),
      Promise.all(otherDiskPaths.map((path) => disk.freeBytes(path))),
    ])
    return signupDiskAllowsOpening({
      mediaFreeBytes,
      otherFreeBytes,
      minFreeDiskBytes,
      headroomClients,
    })
  }
