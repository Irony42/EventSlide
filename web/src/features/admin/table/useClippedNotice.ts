import type { DefisFace } from '../../../lib/print/tableDesigns'
import { useEffect, useState, type RefObject } from 'react'

/**
 * Whether some text of the faces inside `root` still does not fit its box at its floor: the strict
 * fitting (`useFitText`) marks it `data-clipped`. Read after every render and whenever a mark
 * appears or goes (the fonts arriving re-run the fitting later), so the « trop de texte » notice
 * follows what the paper will show. `key` says when the faces changed.
 */
export const useClippedNotice = (root: RefObject<HTMLElement | null>, key: string): boolean => {
  const [clipped, setClipped] = useState(false)
  useEffect(() => {
    const element = root.current
    if (element === null) return
    const read = () => setClipped(element.querySelector('[data-clipped]') !== null)
    read()
    const observer = new MutationObserver(read)
    observer.observe(element, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-clipped'],
    })
    return () => observer.disconnect()
  }, [root, key])
  return clipped
}

/**
 * The « too much text » notice: where the challenges are an A6 or A5 the host may pick the A5; a
 * collection with an object of its own (door hanger, goose board) has no A5 to suggest.
 */
export const tooMuchTextOf = (
  sentences: { readonly withA5: string; readonly alone: string },
  face: DefisFace,
): string => (face === 'door' || face === 'board' ? sentences.alone : sentences.withA5)
