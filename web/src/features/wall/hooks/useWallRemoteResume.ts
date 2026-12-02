import { useCallback, useRef, useState } from 'react'
import { useApi } from '../../../lib/useApi'
import { asError } from '../../../lib/http'

export interface WallRemoteResume {
  /** "Reprendre pour tous les écrans": the same command as the phone's button (spec 40). */
  readonly resume: () => void
  readonly pending: boolean
  /** Why the last attempt failed, until the next one starts. */
  readonly failure: Error | null
}

/**
 * Lifts the wall remote's pause from the projector's own panel or help. The owner's convenience,
 * not a barrier: the route is a moderator's on the server whatever this page believes. It asks and
 * does nothing else: the wall learns the answer from the `wall.remoteChanged` signal, like every
 * other screen, so there is no local copy of the pause to fall out of step.
 */
export const useWallRemoteResume = (slug: string, onResumed: () => void): WallRemoteResume => {
  const api = useApi()
  const inFlight = useRef(false)
  const [pending, setPending] = useState(false)
  const [failure, setFailure] = useState<Error | null>(null)

  const resume = useCallback(() => {
    if (inFlight.current) return
    inFlight.current = true
    setPending(true)
    setFailure(null)
    api.resumeWallRemote(slug).then(
      () => {
        inFlight.current = false
        setPending(false)
        // The signal says it too; this is for a screen whose stream is down.
        onResumed()
      },
      (cause: unknown) => {
        inFlight.current = false
        setPending(false)
        setFailure(asError(cause))
      },
    )
  }, [api, slug, onResumed])

  return { resume, pending, failure }
}
