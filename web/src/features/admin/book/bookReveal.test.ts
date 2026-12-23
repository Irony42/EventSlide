import { afterEach, describe, expect, it, vi } from 'vitest'
import { followReveal, revealPage } from './bookReveal'

/** A title pinned over the top, a page under it, a sheet over the foot of the screen from `sheetTop`. */
const screenWith = (photo: { top: number; bottom: number }, position = 'sticky') => {
  document.body.innerHTML = `<div id="editor"><div data-book-head style="position: ${position}"></div>
    <section id="stage"><button aria-pressed="true"></button></section><div data-book-side></div></div>`
  const editor = document.getElementById('editor')!
  const stage = document.getElementById('stage')!
  Object.defineProperty(editor.querySelector('[data-book-head]')!, 'offsetHeight', { value: 86 })
  const rect = (top: number, bottom: number) => () => ({ top, bottom }) as DOMRect
  stage.querySelector('button')!.getBoundingClientRect = rect(photo.top, photo.bottom)
  editor.querySelector('[data-book-side]')!.getBoundingClientRect = rect(390, 812)
  const scrollBy = vi.fn()
  vi.stubGlobal('scrollBy', scrollBy)
  return { editor, stage, scrollBy }
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('revealPage', () => {
  it('stops the page under the pinned title, not under the top of the screen', () => {
    const { editor, stage } = screenWith({ top: 90, bottom: 300 })
    revealPage(stage, editor)
    expect(stage.style.scrollMarginBlockStart).toBe('86px')
  })

  it('leaves no margin for a title that scrolls away with the page', () => {
    const { editor, stage } = screenWith({ top: 90, bottom: 300 }, 'static')
    revealPage(stage, editor)
    expect(stage.style.scrollMarginBlockStart).toBe('0px')
  })

  it('brings a photograph hidden by the sheet above it', () => {
    const { editor, stage, scrollBy } = screenWith({ top: 250, bottom: 430 })
    revealPage(stage, editor)
    expect(scrollBy).toHaveBeenCalledWith({ top: 40, behavior: 'instant' })
  })

  it('never pushes the photograph under the title to do it', () => {
    const { editor, stage, scrollBy } = screenWith({ top: 100, bottom: 500 })
    revealPage(stage, editor)
    expect(scrollBy).toHaveBeenCalledWith({ top: 14, behavior: 'instant' })
  })

  it('scrolls no further when the photograph is already in sight', () => {
    const { editor, stage, scrollBy } = screenWith({ top: 100, bottom: 300 })
    revealPage(stage, editor)
    expect(scrollBy).not.toHaveBeenCalled()
  })
})

describe('followReveal, on a screen still settling', () => {
  const settling = () => {
    vi.useFakeTimers()
    const view = screenWith({ top: 250, bottom: 430 })
    return { ...view, stop: followReveal(view.stage, view.editor) }
  }

  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows the photograph again while the layout may still move', () => {
    const { scrollBy, stop } = settling()
    vi.advanceTimersByTime(300)
    expect(scrollBy).toHaveBeenCalledTimes(3)
    stop()
  })

  it.each(['pointerdown', 'wheel', 'keydown'])(
    'leaves the page to the host after a %s',
    (gesture) => {
      const { scrollBy } = settling()
      window.dispatchEvent(new Event(gesture))
      vi.advanceTimersByTime(600)
      expect(scrollBy).toHaveBeenCalledTimes(1)
    },
  )

  it('stops by itself once the screen has settled', () => {
    const { scrollBy } = settling()
    vi.advanceTimersByTime(1_500)
    const settled = scrollBy.mock.calls.length
    vi.advanceTimersByTime(1_500)
    expect(scrollBy).toHaveBeenCalledTimes(settled)
  })
})
