import { useCallback, useState } from 'react'
import type { ModerationPhotoDto, PreparationDto, TestSessionDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { RETRY_AFTER_DETAIL } from '../../../lib/http'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { useAction } from '../hooks/useAction'
import { usePollWhile } from '../hooks/usePollWhile'
import { useRevalidateWhenVisible } from '../hooks/useRevalidateWhenVisible'

/**
 * The rehearsal of an evening, as view-state (spec 38, "Tester mon événement").
 *
 * What the page says comes from the server and from nothing else: the state of the test photo (`none`,
 * `waiting`, `pending`, `published`, `rejected`, `onWall`) and whether the wall has been seen are read
 * from `GET …/preparation`, again every few seconds while the tab is visible. **It is read by polling and
 * not through the public stream**, on purpose: opening that stream from the host's own tab would count as
 * the wall having been opened on a screen, the very fact this page checks.
 *
 * The link of the session is **shown once** (the server keeps only a digest of its key), so it lives in
 * this hook's memory: a page reloaded mid-test has the state but not the link, and says so.
 *
 * `enabled` is false for a moderator and for an event that is neither a draft nor live: nothing is asked.
 */

/** How often the page reads the server again while it is open and visible. */
export const TEST_POLL_MS = 2500

export type RehearsalEnd = 'finished' | 'abandoned'

export interface TestRehearsal {
  /** `null` until the first answer. */
  readonly data: PreparationDto | null
  /** The sentence of a failed read or write, or `null`. */
  readonly error: string | null
  /** The session this page started and still holds the link of, or `null`. */
  readonly session: TestSessionDto | null
  /** How the last test ended on this page: a rehearsal confirmed, or given up. */
  readonly ended: RehearsalEnd | null
  /** The rehearsal's photograph in the moderation queue, when it awaits a decision. */
  readonly pendingPhotoId: string | null
  readonly start: () => Promise<void>
  /** "Oui, tout marche" (`finished`) and "Effacer et abandonner" (`abandoned`): both erase the rehearsal. */
  readonly end: (how: RehearsalEnd) => Promise<void>
  /** "Valider la photo de test": the usual decision, the one the queue gives. */
  readonly validate: () => Promise<void>
  readonly isPending: (key: 'start' | 'end' | 'validate') => boolean
}

/** The rehearsal's photograph among the pending ones: the queue marks it `isTest`. */
const testPhotoOf = (items: readonly ModerationPhotoDto[] | undefined): string | null =>
  items?.find((item) => item.isTest === true && item.allowedDecisions.includes('publish'))?.id ??
  null

export const useTestRehearsal = (slug: string, enabled: boolean): TestRehearsal => {
  const api = useApi()
  const t = useTranslations()
  const load = useCallback(
    async (signal: AbortSignal): Promise<PreparationDto | null> =>
      enabled ? api.preparation(slug, signal) : null,
    [api, slug, enabled],
  )
  const state = useLoader(load)
  const { reload } = state
  useRevalidateWhenVisible(reload)

  const awaitsDecision = state.data?.test.state === 'pending'
  const loadQueue = useCallback(
    async (signal: AbortSignal) =>
      awaitsDecision ? api.moderationQueue(slug, { status: 'pending' }, signal) : null,
    [api, slug, awaitsDecision],
  )
  const queue = useLoader(loadQueue)
  const reloadQueue = queue.reload
  const pendingPhotoId = awaitsDecision ? testPhotoOf(queue.data?.items) : null

  const tick = useCallback(() => {
    reload()
    if (awaitsDecision) reloadQueue()
  }, [reload, reloadQueue, awaitsDecision])
  usePollWhile(enabled, TEST_POLL_MS, tick)

  const [session, setSession] = useState<TestSessionDto | null>(null)
  const [ended, setEnded] = useState<RehearsalEnd | null>(null)
  const [writeError, setWriteError] = useState<string | null>(null)

  const starting = useAction(useCallback(() => api.startTestSession(slug), [api, slug]))
  const ending = useAction(useCallback(() => api.endTestSession(slug), [api, slug]))
  const validating = useAction(
    useCallback((photoId: string) => api.moderate(slug, photoId, 'publish'), [api, slug]),
  )

  return {
    data: state.data,
    error: writeError ?? state.error,
    session,
    ended,
    pendingPhotoId,
    start: async () => {
      const result = await starting.run('start')
      if (result.ok) setWriteError(null)
      else {
        // The limit on starting a test is counted over an hour: « wait a moment » would mislead.
        const wait = result.details?.[RETRY_AFTER_DETAIL]
        setWriteError(
          result.code === 'rate.limited' && typeof wait === 'number'
            ? t.preparation.test.startLimited(Math.ceil(wait / 60))
            : result.message,
        )
      }
      if (result.ok) {
        setSession(result.value)
        setEnded(null)
      }
      reload()
    },
    end: async (how) => {
      const result = await ending.run('end')
      setWriteError(result.ok ? null : result.message)
      if (result.ok) {
        setSession(null)
        setEnded(how)
      }
      reload()
    },
    validate: async () => {
      if (pendingPhotoId === null) return
      const result = await validating.run('validate', pendingPhotoId)
      setWriteError(result.ok ? null : result.message)
      reload()
    },
    isPending: (key) =>
      key === 'start'
        ? starting.isPending('start')
        : key === 'end'
          ? ending.isPending('end')
          : validating.isPending('validate'),
  }
}
