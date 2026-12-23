import { useCallback } from 'react'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { useRevalidateWhenVisible } from './useRevalidateWhenVisible'

/**
 * How many guestbook messages wait for a decision, for the menu's « Livre d'or » entry and the
 * folded moment's title (spec 54). Only the count is read (`limit: 1`, the server counts the
 * whole book). A failed read shows nothing.
 *
 * `enabled` is false without a guestbook or once nothing can be decided (archived).
 */
export const useWaitingMessages = (
  slug: string,
  enabled: boolean,
): { readonly count: number; readonly reload: () => void } => {
  const api = useApi()
  const load = useCallback(
    async (signal: AbortSignal): Promise<number> =>
      enabled ? (await api.guestbookQueue(slug, signal, { limit: 1 })).pendingCount : 0,
    [api, slug, enabled],
  )
  const { data, reload } = useLoader(load)
  useRevalidateWhenVisible(reload)
  return { count: enabled ? (data ?? 0) : 0, reload }
}
