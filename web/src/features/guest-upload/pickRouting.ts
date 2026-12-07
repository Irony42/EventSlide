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

/**
 * What a pick is screened for before anything is queued (UX pass 07/12, G5): a file the pickers
 * never meant, which the guest used to see as "Prête" with a broken picture, and learn was refused
 * only after "Envoyer".
 *
 * **A courtesy, never the check.** The server identifies every upload by its magic bytes and stays
 * the authority; this only refuses what is plainly not a picture or a video — a declared type that
 * is neither, or a file whose first bytes are all plain text (a note renamed `.jpg`) — so a real
 * photograph in a format this code has never heard of (a HEIC with no type, say) is never turned
 * away here.
 */
export interface PickScreening {
  readonly accepted: readonly File[]
  /** Files that are not a photo (nor a video, when the host allows them): named, and left out. */
  readonly refused: readonly string[]
  /** Accepted files heavier than the box's limit before the phone shrinks them: named, and kept. */
  readonly heavy: readonly string[]
}

/** How much of a file is read to tell text from a picture: a picture's header is never plain text. */
const SNIFF_BYTES = 512

const TAB = 9
const LINE_FEED = 10
const CARRIAGE_RETURN = 13
const FIRST_PRINTABLE = 32
const LAST_PRINTABLE = 126

const isPlainTextByte = (byte: number): boolean =>
  byte === TAB ||
  byte === LINE_FEED ||
  byte === CARRIAGE_RETURN ||
  (byte >= FIRST_PRINTABLE && byte <= LAST_PRINTABLE)

/** Whether the file is empty or starts with nothing but plain text (so it cannot be a photograph). */
export const looksLikeText = async (file: File): Promise<boolean> => {
  if (file.size === 0) return true
  try {
    const head = new Uint8Array(await file.slice(0, SNIFF_BYTES).arrayBuffer())
    return head.every(isPlainTextByte)
  } catch {
    // A file that cannot be read here is left to the server, which can say why.
    return false
  }
}

const declaredAsMedia = (file: File, clipsAllowed: boolean): boolean => {
  const type = file.type.toLowerCase()
  // No type at all, or the generic one a document provider reports for a photo it knows nothing
  // about: a photograph, as `sortPick` has always taken it, and the bytes decide below.
  if (type === '' || type === 'application/octet-stream' || type.startsWith('binary/')) return true
  return type.startsWith('image/') || (clipsAllowed && type.startsWith('video/'))
}

/** One line per name: a phone camera names every shot alike. */
const unique = (names: readonly string[]): readonly string[] => [...new Set(names)]

export const screenPick = async (
  files: readonly File[],
  options: { readonly clipsAllowed: boolean; readonly maxBytes: number },
): Promise<PickScreening> => {
  const verdicts = await Promise.all(
    files.map(async (file) => {
      if (!declaredAsMedia(file, options.clipsAllowed)) return false
      // A video is never read as text: its type is declared and the clip path judges it.
      if (file.type.toLowerCase().startsWith('video/')) return true
      return !(await looksLikeText(file))
    }),
  )
  const accepted = files.filter((_, index) => verdicts[index] === true)
  return {
    accepted,
    refused: unique(files.filter((_, index) => verdicts[index] !== true).map((file) => file.name)),
    heavy: unique(
      accepted
        .filter(
          (file) => !file.type.toLowerCase().startsWith('video/') && file.size > options.maxBytes,
        )
        .map((file) => file.name),
    ),
  }
}
