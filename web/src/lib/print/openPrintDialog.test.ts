import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { installLoadingFonts, removeFonts } from '../../testing/fakeFonts'
import { FACES_WAIT_MS, openPrintDialog } from './openPrintDialog'

const paper = (): HTMLElement => {
  const sheet = document.createElement('div')
  sheet.dataset['print'] = 'sheet'
  document.body.appendChild(sheet)
  return sheet
}

describe('openPrintDialog', () => {
  let print: ReturnType<typeof vi.fn<() => void>>

  beforeEach(() => {
    vi.useFakeTimers()
    print = vi.fn<() => void>()
    vi.stubGlobal('print', print)
  })

  afterEach(async () => {
    // A print left waiting would answer the next test's.
    await vi.advanceTimersByTimeAsync(FACES_WAIT_MS)
    vi.useRealTimers()
    vi.unstubAllGlobals()
    removeFonts()
    document.body.innerHTML = ''
  })

  it('prints at once when no face is on its way', () => {
    openPrintDialog()
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('waits for the faces, then for the texts to be fitted again with them', async () => {
    paper()
    const fonts = installLoadingFonts()
    openPrintDialog()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(print).not.toHaveBeenCalled()

    let frames = 0
    const count = () => {
      frames += 1
      if (print.mock.calls.length === 0) requestAnimationFrame(count)
    }
    requestAnimationFrame(count)
    fonts.arrive()
    await vi.advanceTimersByTimeAsync(200)
    expect(print).toHaveBeenCalledTimes(1)
    expect(frames).toBeGreaterThanOrEqual(2)
  })

  it('prints all the same when a face is too long to come, and not again when it does', async () => {
    paper()
    const fonts = installLoadingFonts()
    openPrintDialog()
    await vi.advanceTimersByTimeAsync(FACES_WAIT_MS - 1)
    expect(print).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(print).toHaveBeenCalledTimes(1)

    fonts.arrive()
    await vi.advanceTimersByTimeAsync(200)
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('opens one dialog for a button pressed twice while it waits, and prints again afterwards', async () => {
    paper()
    const fonts = installLoadingFonts()
    openPrintDialog()
    openPrintDialog()
    fonts.arrive()
    await vi.advanceTimersByTimeAsync(FACES_WAIT_MS * 2)
    expect(print).toHaveBeenCalledTimes(1)

    openPrintDialog()
    expect(print).toHaveBeenCalledTimes(2)
  })

  it('opens one dialog for a button pressed again as the faces arrive', async () => {
    paper()
    const fonts = installLoadingFonts()
    openPrintDialog()
    fonts.arrive()
    openPrintDialog()
    await vi.advanceTimersByTimeAsync(FACES_WAIT_MS * 2)
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('prints the sheet of the screen the host moved to, asked for while the first one waited', async () => {
    const first = paper()
    const fonts = installLoadingFonts()
    openPrintDialog()
    first.remove()
    paper()
    openPrintDialog()
    fonts.arrive()
    await vi.advanceTimersByTimeAsync(FACES_WAIT_MS * 2)
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('prints nothing once the host has left the page', async () => {
    const sheet = paper()
    const fonts = installLoadingFonts()
    openPrintDialog()
    sheet.remove()
    fonts.arrive()
    await vi.advanceTimersByTimeAsync(FACES_WAIT_MS)
    expect(print).not.toHaveBeenCalled()
  })

  it('does nothing in a browser that cannot print', () => {
    vi.stubGlobal('print', undefined)
    expect(openPrintDialog).not.toThrow()
  })
})
