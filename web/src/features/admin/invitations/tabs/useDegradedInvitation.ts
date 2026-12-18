import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import {
  degradeStep,
  type Degraded,
  type DroppedBlock,
} from '../../../../lib/print/degradeInvitation'
import type { PrintCardInvitation } from '../../../../lib/print/cardInvitation'
import { useFitText } from '../../print/useFitText'

const NONE: readonly DroppedBlock[] = []

export interface DegradedInvitation {
  /** The card to draw: the host's, minus what it had to give up to keep every text at 7 pt. */
  readonly invitation: PrintCardInvitation
  readonly dropped: readonly DroppedBlock[]
  /** Everything optional is gone and a text is still reported: the host must shorten something. */
  readonly stuck: boolean
}

/**
 * A text that sits below the card's face: the ruled lines of a Seyès page flow down, and a last line (the
 * link of an image) can fall off the bottom without any box of its own being clipped.
 */
const leavesItsFace = (root: HTMLElement): boolean => {
  for (const card of root.querySelectorAll<HTMLElement>('[data-print-card]')) {
    const face = card.firstElementChild
    if (face === null) continue
    const bottom = face.getBoundingClientRect().bottom
    if (bottom <= 0) continue
    for (const text of card.querySelectorAll<HTMLElement>('[data-text]')) {
      const range = document.createRange()
      range.selectNodeContents(text)
      if (Array.from(range.getClientRects()).some((rect) => rect.bottom > bottom + 0.5)) return true
    }
  }
  return false
}

/**
 * Gives up the optional blocks of an invitation card, in order, until nothing on it is reported
 * as cut (spec 46 §4.2.3, §6.0): the « tenue » line, then the programme, then the host's word cut
 * to 64 characters. The measure is the card's own: a strict text that has no room at 7 pt carries
 * `data-clipped="true"` (`useFitText`), and this reads it, one block per render, with the pure
 * {@link degradeStep}.
 *
 * It fits the cards inside `root` itself (`useFitText`, keyed on the card as it stands) and measures
 * in the layout effect that follows, so the measure is always the fresh one.
 * It waits for the fonts (two frames, then `document.fonts.ready`): a stand-in face measures
 * differently, and a block given up on a wrong measure would not come back.
 */
export const useDegradedInvitation = (
  root: RefObject<HTMLElement | null>,
  invitation: PrintCardInvitation,
  /** What else the fit of the cards in `root` depends on (the shape, the photo...): see below. */
  fitKey: string,
  options: { readonly keepProgramme?: boolean } = {},
): DegradedInvitation => {
  const key = JSON.stringify(invitation)
  const [step, setStep] = useState<{
    readonly key: string
    readonly degraded: Degraded
    readonly stuck: boolean
  }>({ key, degraded: { invitation, dropped: NONE }, stuck: false })
  const current: Degraded = step.key === key ? step.degraded : { invitation, dropped: NONE }
  // The cards in `root` are fitted here, on the card as it is now, **before** the measure below reads them.
  useFitText(root, `${fitKey}|${JSON.stringify(current.invitation)}`)
  const [settled, setSettled] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const done = () => {
      if (!cancelled) setSettled(key)
    }
    const fonts = document.fonts
    if (fonts === undefined) {
      done()
      return
    }
    requestAnimationFrame(() => requestAnimationFrame(() => void fonts.ready.then(done)))
    return () => {
      cancelled = true
    }
  }, [key])

  const keepProgramme = options.keepProgramme === true
  useLayoutEffect(() => {
    const element = root.current
    if (element === null || settled !== key) return
    const clipped =
      element.querySelector('[data-clipped="true"]') !== null || leavesItsFace(element)
    if (!clipped) return
    const next = degradeStep(current, { keepProgramme })
    // The measure is the DOM's (an external system): this is the one place it may set state.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (next === null) {
      // Already said: setting it again would render again, for ever.
      if (!(step.key === key && step.stuck)) setStep({ key, degraded: current, stuck: true })
    } else setStep({ key, degraded: next, stuck: false })
    /* eslint-enable react-hooks/set-state-in-effect */
  })

  return {
    invitation: current.invitation,
    dropped: current.dropped,
    stuck: step.key === key && step.stuck && settled === key,
  }
}
