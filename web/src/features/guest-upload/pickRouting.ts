/**
 * One pick, two destinations: the photographs go to the queue, a video goes to the clip.
 *
 * The two pickers take photos and videos alike when the host allows video, so a guest no longer
 * has to know beforehand that a video is sent from somewhere else. What happens to the files is
 * still two different things (`useUploadQueue` and `useClipUpload` explain why), and this is
 * where a pick is split between them.
 *
 * The type the browser reports is only a routing hint, never a check: the server identifies
 * every upload by its magic bytes. A file with no type is a photograph here, as it was before
 * the pickers took videos, and the box answers for it.
 */

export interface SortedPick {
  readonly photos: readonly File[]
  /** The first video of the pick, or `null`. A guest sends one video at a time. */
  readonly clip: File | null
  /** How many more videos the pick held, and were left out. */
  readonly extraClips: number
}

const isVideo = (file: File): boolean => file.type.toLowerCase().startsWith('video/')

export const sortPick = (files: readonly File[], clipsAllowed: boolean): SortedPick => {
  if (!clipsAllowed) return { photos: files, clip: null, extraClips: 0 }
  const videos = files.filter(isVideo)
  return {
    photos: files.filter((file) => !isVideo(file)),
    clip: videos[0] ?? null,
    extraClips: Math.max(0, videos.length - 1),
  }
}

/** What the screen says about a pick it could not take whole. */
export type PickNote = 'oneClipOnly' | 'clipStillSending'
