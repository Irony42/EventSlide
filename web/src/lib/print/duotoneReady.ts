/**
 * The duotone of a Ronéo photograph is made after the card mounts (`DuotonePhoto` marks its box
 * `data-duotone="pending"` until it is). A capture or a print taken before it is made would carry
 * the grey stand-in, not the two-ink photograph the host saw: both wait here first.
 */

/** Longest a capture or a print waits for a duotone: past it, the stand-in is what there is. */
export const DUOTONE_WAIT_MS = 4_000

const PENDING = '[data-duotone="pending"]'

/** Whether a photograph under `root` is still being made. */
export const duotonePending = (root: ParentNode = document): boolean =>
  root.querySelector(PENDING) !== null

/** Resolves when no photograph under `root` is pending, or after `timeoutMs`. */
export const whenDuotoneReady = (
  root: ParentNode = document,
  timeoutMs: number = DUOTONE_WAIT_MS,
): Promise<void> =>
  new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs
    const look = (): void => {
      if (!duotonePending(root) || Date.now() >= deadline) resolve()
      else window.setTimeout(look, 50)
    }
    look()
  })
