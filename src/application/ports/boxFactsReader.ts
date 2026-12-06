import type { BoxFacts } from '../../domain/site/diagnostic'

/**
 * What the box knows about its own optional capabilities, as booleans (the operator's diagnostic).
 *
 * Properties every implementation has:
 * - **no probe per call**: the answer is what the boot found and the configuration says, so reading it
 *   starts no process and opens no connection;
 * - **nothing leaves the box**, and nothing in the answer is a value: no host, address, key or token;
 * - synchronous and cheap, because the route that reads it is behind a console page that is refreshed.
 */
export interface BoxFactsReader {
  read(): BoxFacts
}
