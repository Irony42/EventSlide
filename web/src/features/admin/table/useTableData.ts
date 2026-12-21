import { useCallback } from 'react'
import type { EventMenuDto, MissionDto, RsvpListResponseDto } from '../../../lib/api/dto'
import { useApi } from '../../../lib/useApi'
import { useLoader, type LoaderState } from '../../../lib/useLoader'

/**
 * Everything the Table screen reads besides the event (spec 52 §6.1): the challenges, the replies,
 * the menu, and whether the invitation is switched on. Read again before printing, so a paper never
 * carries a challenge, a name or a dish that changed a minute ago.
 *
 * **The replies are read with `api.rsvps` and never marked seen**: opening this screen must not
 * clear the badge of replies the host has not looked at (`useRsvps` marks them; this does not).
 * **A moderator reads the challenges only**: the replies and the menu are the host's
 * (`manageEvent`), so for a moderator those two reads are not made at all, they resolve to nothing.
 *
 * Surface: the host and the moderator, on the printing page.
 */
export interface TableData {
  readonly missions: LoaderState<readonly MissionDto[]>
  readonly replies: LoaderState<RsvpListResponseDto | null>
  readonly menu: LoaderState<EventMenuDto | null>
  /** `true` when the guest invitation is switched on; `null` while unknown or not the host's to read. */
  readonly inviteEnabled: boolean | null
  readonly loading: boolean
  /** Reads everything again. */
  readonly reload: () => void
}

export const useTableData = (slug: string, canManage: boolean): TableData => {
  const api = useApi()
  const loadMissions = useCallback(
    async (signal: AbortSignal) => (await api.listMissions(slug, signal)).items,
    [api, slug],
  )
  const loadReplies = useCallback(
    async (signal: AbortSignal) => (canManage ? await api.rsvps(slug, signal) : null),
    [api, slug, canManage],
  )
  const loadMenu = useCallback(
    async (signal: AbortSignal) => (canManage ? (await api.getEventMenu(slug, signal)).menu : null),
    [api, slug, canManage],
  )
  const loadInvite = useCallback(
    async (signal: AbortSignal) =>
      canManage ? (await api.guestInvite(slug, signal)).guestInvite.enabled : null,
    [api, slug, canManage],
  )
  const missions = useLoader(loadMissions)
  const replies = useLoader(loadReplies)
  const menu = useLoader(loadMenu)
  const invite = useLoader(loadInvite)
  const reloadMissions = missions.reload
  const reloadReplies = replies.reload
  const reloadMenu = menu.reload
  const reloadInvite = invite.reload
  const reload = useCallback(() => {
    reloadMissions()
    reloadReplies()
    reloadMenu()
    reloadInvite()
  }, [reloadMissions, reloadReplies, reloadMenu, reloadInvite])
  return {
    missions,
    replies,
    menu,
    inviteEnabled: invite.data,
    loading: missions.loading || replies.loading || menu.loading || invite.loading,
    reload,
  }
}
