import { isAbortError } from '../../../lib/http'

/**
 * Hand the host's message to the system share sheet, where the browser has one.
 *
 * `canShareText` is the feature test (a phone has the sheet, most laptops do not), and `shareText` the call.
 * Only `text` is given, never a separate `url`: the address is inside the message, and some targets drop a
 * `url` field. A closed sheet is the host's answer and not a failure, so it is told apart from the rest.
 */
export type ShareOutcome = 'shared' | 'dismissed' | 'failed'

export const canShareText = (): boolean =>
  typeof navigator !== 'undefined' && typeof navigator.share === 'function'

export const shareText = async (text: string): Promise<ShareOutcome> => {
  try {
    await navigator.share({ text })
    return 'shared'
  } catch (cause) {
    // `AbortError`: the host closed the sheet. Nothing went wrong and nothing is said.
    if (isAbortError(cause)) return 'dismissed'
    return 'failed'
  }
}
