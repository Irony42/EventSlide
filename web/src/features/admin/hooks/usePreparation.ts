import { useCallback, useState } from 'react'
import type { AcknowledgeableKey, PreparationDto } from '../../../lib/api/dto'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { useAction } from './useAction'
import { useRevalidateWhenVisible } from './useRevalidateWhenVisible'

/**
 * The preparation checklist of a draft (spec 38, 41): what the server has seen, and the host's three words
 * ("Garder celle-ci", "Garder ce réglage", "Pas d'invitation", which can be taken back).
 *
 * View-state only. Every line, the count and whether the card is folded are the server's: nothing here
 * decides a rule. Read again when the tab regains focus, because the lines are ticked by what happens
 * elsewhere (the kit printed, the wall opened on another screen, the rehearsal sent).
 *
 * `enabled` is false for a moderator and for an event that is no longer a draft: the checklist is the
 * owner's (`404` for anybody else), so nothing is asked.
 */

export interface PreparationController {
  /** `null` until the first answer, and always for a checklist that is not asked. */
  readonly data: PreparationDto | null
  /** The sentence of a failed read or write, or `null`. */
  readonly error: string | null
  readonly acknowledge: (key: AcknowledgeableKey) => Promise<void>
  /** Takes "Pas d'invitation" back. */
  readonly retract: (key: 'invitations') => Promise<void>
  readonly isPending: (key: string) => boolean
  /** Reads the checklist again: the host has just done something on another page. */
  readonly reload: () => void
}

export const usePreparation = (slug: string, enabled: boolean): PreparationController => {
  const api = useApi()
  const load = useCallback(
    async (signal: AbortSignal): Promise<PreparationDto | null> =>
      enabled ? api.preparation(slug, signal) : null,
    [api, slug, enabled],
  )
  const state = useLoader(load)
  useRevalidateWhenVisible(state.reload)

  const { reload } = state
  const acknowledging = useAction(
    useCallback((key: AcknowledgeableKey) => api.acknowledgePreparation(slug, key), [api, slug]),
  )
  const retracting = useAction(
    useCallback((key: 'invitations') => api.retractPreparation(slug, key), [api, slug]),
  )
  const [writeError, setWriteError] = useState<string | null>(null)

  const finish = useCallback(
    (result: { readonly ok: boolean; readonly message?: string }) => {
      setWriteError(result.ok ? null : (result.message ?? null))
      reload()
    },
    [reload],
  )

  return {
    data: state.data,
    error: writeError ?? state.error,
    acknowledge: async (key) => finish(await acknowledging.run(key, key)),
    retract: async (key) => finish(await retracting.run(key, key)),
    isPending: (key) => acknowledging.isPending(key) || retracting.isPending(key),
    reload,
  }
}
