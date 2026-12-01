import type { EventStatus } from './api/dto'

/**
 * What the "Retirer de l'écran" block of the event page does for this event (spec 39), as a
 * pure function so the page draws nothing the facts do not say.
 *
 * - **Shown** while the event is `live`, and only then: a draft has nothing on the screen, and a
 *   closed or archived event refuses a moderation decision (`moderatePhoto` asks
 *   `allowsModeration()`), so a button there would be refused every time. Both roles that
 *   moderate (owner, moderator) see it; the caller only draws it for them.
 * - **Open** in automatic publication, where a photo reaches the wall the instant it is sent and
 *   the gesture is urgent. In manual publication somebody approved the photo already, so the
 *   block is folded to one line the host can open.
 * - **`beforeReveal`** for a disposable camera whose reveal has not happened: nothing is on the
 *   screen yet, the published photos are being kept, and this is the time to set one aside.
 */
export interface RemoverFactsInput {
  readonly status: EventStatus
  readonly moderation: 'manual' | 'auto'
  /** The reveal is on and has not happened yet (`revealBandOf(...)?.kind === 'waiting'`). */
  readonly revealHeld: boolean
}

export interface RemoverFacts {
  readonly shown: boolean
  readonly open: boolean
  readonly kind: 'onScreen' | 'beforeReveal'
}

export const removerFacts = ({
  status,
  moderation,
  revealHeld,
}: RemoverFactsInput): RemoverFacts => ({
  shown: status === 'live',
  open: moderation === 'auto',
  kind: revealHeld ? 'beforeReveal' : 'onScreen',
})
