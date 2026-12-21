import { useCallback } from 'react'
import { ApiError } from '../../../lib/http'
import { messageForError } from '../../../lib/i18n/translations'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import type { MissionIdea } from './ideaTypes'

/** What one `POST` of an idea came to. A refusal keeps the server's code: the batch reads it. */
export type IdeaOutcome =
  | { readonly created: true }
  | { readonly created: false; readonly code: string | null; readonly message: string }

/**
 * Creates a mission from an idea, and reports the outcome rather than throwing.
 *
 * `useCreateMission` gives a message and drops the code, and "Add these 6" has to tell a
 * `mission.duplicate` (skip it, the idea is there already) from `mission.limitReached` (stop,
 * nothing more will fit). Same endpoint, same body as the form: an idea is an ordinary mission.
 */
export const useMissionIdeaWrites = (): {
  readonly create: (slug: string, idea: MissionIdea) => Promise<IdeaOutcome>
} => {
  const api = useApi()
  const t = useTranslations()

  const create = useCallback(
    async (slug: string, idea: MissionIdea): Promise<IdeaOutcome> => {
      try {
        await api.createMission(slug, { prompt: idea.text, scope: idea.scope })
        return { created: true }
      } catch (cause) {
        return {
          created: false,
          code: cause instanceof ApiError ? cause.code : null,
          message: messageForError(cause, t),
        }
      }
    },
    [api, t],
  )

  return { create }
}
