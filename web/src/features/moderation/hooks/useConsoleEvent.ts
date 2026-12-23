import { useCallback } from 'react'
import { useRevealSwitch } from '../../../lib/useRevealSwitch'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import type { StreamSignal } from '../../../lib/realtime/useEventStream'
import type { EventDto } from '../../../lib/api/dto'

/** The signals after which what the console says of the event may no longer be true. */
const EVENT_SIGNALS: readonly string[] = ['event.settingsChanged', 'event.statusChanged']

export interface ConsoleEvent {
  /** `null` until the first read answers. A failed re-read keeps the last answer. */
  readonly event: EventDto | null
  readonly onSignal: (signal: StreamSignal) => void
  readonly onReconnect: () => void
}

/**
 * The event as a moderation console sees it, **kept current** (spec 54, 1.2).
 *
 * The console stays open all evening, and what it says of the screen reads the mode, the status and the
 * reveal: all three change from elsewhere (another device, a schedule, the reveal hour). It reads again
 * on the stream's signals, after a reconnection, and at the reveal hour, which announces nothing.
 */
export const useConsoleEvent = (slug: string | undefined): ConsoleEvent => {
  const api = useApi()
  const load = useCallback(
    (signal: AbortSignal) =>
      slug === undefined ? Promise.resolve(null) : api.getEvent(slug, signal),
    [api, slug],
  )
  const { data: event, reload } = useLoader(load)
  useRevealSwitch(event?.reveal, reload)

  const onSignal = useCallback(
    (signal: StreamSignal) => {
      if (EVENT_SIGNALS.includes(signal.type)) reload()
    },
    [reload],
  )

  return { event, onSignal, onReconnect: reload }
}
