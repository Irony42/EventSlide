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
  /** A household whose name has no room on its card: no block given up would make any. */
  readonly longName: string | null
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

/** What is cut in `root`: a text of the invitation, and the first household whose name is. */
const cutIn = (root: HTMLElement): { readonly text: boolean; readonly name: string | null } => {
  const clipped = [...root.querySelectorAll<HTMLElement>('[data-clipped="true"]')]
  const names = clipped.filter((each) => each.matches('[data-household-name]'))
  return {
    text: names.length < clipped.length || leavesItsFace(root),
    name: names[0]?.closest<HTMLElement>('[data-household-card]')?.dataset['householdCard'] ?? null,
  }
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
 * It waits for the fonts (two frames, then `document.fonts.ready`), and measures again from the host's whole
 * card when a face arrives later (the first name of the list to need its other alphabet): a stand-in face
 * measures differently, and a block given up on a wrong measure would not come back.
 *
 * What was given up holds for the card, the `fitKey` and the `cardsKey` it was measured with: another design,
 * a shorter title or a shorter list is measured again from the host's whole card.
 *
 * A card already short of a block is full to the pixel, and the small preview can then cut a text that the paper
 * holds: the host is told the card has no room (`preview`), and the paper gives up nothing more for it.
 *
 * A household's name has a box of its own that nothing optional shares: one that has no room is told
 * (`longName`), and gives nothing up. (The designs that write it in their margin end it with an ellipsis.)
 */
export const useDegradedInvitation = (
  root: RefObject<HTMLElement | null>,
  invitation: PrintCardInvitation,
  /** What else the fit of the cards in `root` depends on (the design, the shape, the title, the photo...). */
  fitKey: string,
  options: {
    readonly keepProgramme?: boolean
    /**
     * The cards in `root`, when they are not all the same (one per household). A new list is measured in
     * the very commit that draws it, without waiting for the fonts again: the list is read again right
     * before printing, and the browser's dialog opens next.
     */
    readonly cardsKey?: string
    /**
     * The same cards as the host sees them, when `root` is the copy the paper takes: laid out smaller, and
     * fitted by their own sheet. Read only for a card that has already given something up.
     */
    readonly preview?: RefObject<HTMLElement | null>
    /**
     * Told what the card gave up once a measure is **over**, for a caller that says it elsewhere than in its own
     * render. What this hook returns passes through the whole card at every new measure (a face that arrives);
     * reported from an effect, those steps reached the screen, and the notice blinked.
     * Called again after every render, with the same answer: the caller keeps its state unchanged then.
     */
    readonly onMeasured?: ((dropped: readonly DroppedBlock[], stuck: boolean) => void) | undefined
  } = {},
): DegradedInvitation => {
  const cardKey = `${fitKey}|${JSON.stringify(invitation)}`
  // How many times faces have arrived. A face loads once, so a measure can never call itself back for ever.
  const [faces, setFaces] = useState(0)
  const key = `${faces}|${cardKey}|${options.cardsKey ?? ''}`
  const [step, setStep] = useState<{
    readonly key: string
    readonly degraded: Degraded
    readonly stuck: boolean
    readonly longName: string | null
  }>({ key, degraded: { invitation, dropped: NONE }, stuck: false, longName: null })
  const measured = step.key === key
  const current: Degraded = measured ? step.degraded : { invitation, dropped: NONE }
  const longName = measured ? step.longName : null
  // The cards in `root` are fitted here, on the card as it is now, **before** the measure below reads them.
  useFitText(root, `${key}|${JSON.stringify(current.invitation)}`)
  const [settled, setSettled] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const done = () => {
      if (!cancelled) setSettled(cardKey)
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
  }, [cardKey])

  useEffect(() => {
    const fonts = document.fonts
    if (fonts === undefined) return
    const arrived = () => setFaces((times) => times + 1)
    fonts.addEventListener('loadingdone', arrived)
    return () => fonts.removeEventListener('loadingdone', arrived)
  }, [])

  const keepProgramme = options.keepProgramme === true
  const { onMeasured, preview } = options
  useLayoutEffect(() => {
    const element = root.current
    if (element === null || settled !== cardKey) return
    const cut = cutIn(element)
    const next = cut.text ? degradeStep(current, { keepProgramme }) : null
    // The measure is the DOM's (an external system): this is the one place it may set state.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (next !== null) setStep({ key, degraded: next, stuck: false, longName: cut.name })
    else {
      const shown = preview?.current
      const cutOnScreen = current.dropped.length > 0 && shown != null && cutIn(shown).text
      const stuck = cut.text || cutOnScreen || (measured && step.stuck)
      // Already said: setting it again would render again, for ever.
      if (stuck !== (measured && step.stuck) || cut.name !== longName)
        setStep({ key, degraded: current, stuck, longName: cut.name })
      else onMeasured?.(current.dropped, stuck)
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  })

  return {
    invitation: current.invitation,
    dropped: current.dropped,
    stuck: measured && step.stuck && settled === cardKey,
    longName: settled === cardKey ? longName : null,
  }
}
