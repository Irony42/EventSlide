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
