import type { AutoFocal } from '../../domain/photos/autoFocal'

/**
 * Where the eye goes in a picture (spec 53, P2). `bytes` is a thumbnail the ingest pipeline rendered.
 *
 * `null` when the picture cannot be read: a photograph without a point is cropped around its centre, so a failure is
 * never worth refusing an upload for.
 */
export interface InterestPointFinder {
  find(bytes: Uint8Array): Promise<AutoFocal | null>
}
