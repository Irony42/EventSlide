/**
 * How many photographs this process reads and renders at once.
 *
 * Receiving a photograph and processing it are two different costs. A request that is still
 * arriving holds a socket and a file on the disk (`MAX_CONCURRENT_UPLOAD_REQUESTS` bounds those).
 * A photograph being processed holds a thread of libuv's pool of four and, for the duration of
 * its three renders, the decoded pixels in memory. Past two photographs at once the processor is
 * the limit and not the number of requests (measured 09/12/2026 on the production box: 58
 * photographs a minute with 2 at once, 64 with 24), but every extra one takes a pool thread that
 * file reads share, so a stored picture and `GET /api/ready` wait for seconds.
 *
 * The gate is the one place that decides it: **at most `limit` pieces of work run at once, and
 * the others wait in the order they asked**. It is process-wide, built once in the composition
 * root and handed to every caller of `uploadPhotos` (the HTTP route and the Telegram drain), so
 * that two doors cannot add up to more than the setting says.
 *
 * ## What a caller owes it
 *
 * - `work` is **everything that needs the permit and nothing else**. A permit held while the
 *   caller hashes, writes to the media store or commits is a permit another photograph waits for.
 * - `work` must not ask this gate again: a permit held while waiting for another one is how two
 *   photographs deadlock each other. The image processor adapter is therefore not gated itself.
 * - The permit comes back when `work` settles, by returning, by rejecting, or by throwing
 *   before it returns a promise. The caller sees exactly what `work` returned or threw.
 */
export interface PhotoProcessingGate {
  /** Runs `work` once a permit is free, first come first served, and gives the permit back when it settles. */
  run<T>(work: () => Promise<T>): Promise<T>

  /** How many callers are waiting for a permit at this instant (not counting the ones running). */
  waiting(): number

  /**
   * How many pieces of work hold a permit at this instant. A plain read for the operator's server
   * monitor (spec 44): it changes no behaviour and takes no permit.
   */
  inUse(): number
}
