import { useRef, type MouseEvent } from 'react'
import { useToast } from '../design-system/components/useToast'
import { probeArchive, startDownload, type ArchiveRefusal } from './archiveDownload'

/**
 * The click handler of an archive download link: the link stays a link, and a plain click first
 * asks the server (a `HEAD`) whether it would send the archive. A refusal becomes a toast, in the
 * words `sentenceFor` gives it; otherwise the browser's own download starts (see
 * `./archiveDownload`). A click with a modifier (a new tab, "save link as") is left to the browser.
 */
export function useProbedDownload(
  sentenceFor: (refusal: ArchiveRefusal) => string,
): (event: MouseEvent<HTMLAnchorElement>) => void {
  const toast = useToast()
  // One question at a time: a second click while the server is still answering would start a
  // second probe and a second download. Reset on every path, a refusal and a failure included.
  const asking = useRef(false)

  return (event) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    const url = event.currentTarget.getAttribute('href')
    // No address to ask about: let the browser follow the link as it would have.
    if (url === null) return
    event.preventDefault()
    if (asking.current) return
    asking.current = true
    void probeArchive(url)
      .then((refusal) => {
        if (refusal === null) {
          startDownload(url)
          return
        }
        toast.show(sentenceFor(refusal), { tone: 'danger' })
      })
      .finally(() => {
        asking.current = false
      })
  }
}
