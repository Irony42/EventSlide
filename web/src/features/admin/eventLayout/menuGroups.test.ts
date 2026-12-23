import { afterEach, describe, expect, it, vi } from 'vitest'
import { eventMenu } from './eventSections'
import {
  isGroupOpen,
  readGroupChoices,
  totalWaiting,
  waitingIn,
  writeGroupChoices,
} from './menuGroups'

const menu = eventMenu({
  status: 'live',
  role: 'owner',
  allowGuestbook: true,
  allowTelegram: false,
  revealEnabled: false,
})
const [before, during, after] = menu
if (before === undefined || during === undefined || after === undefined) throw new Error('menu')

afterEach(() => {
  window.sessionStorage.clear()
  vi.restoreAllMocks()
})

describe('which moments of the menu are unfolded', () => {
  it('opens the moment the event is in and the one of the page on screen', () => {
    expect(isGroupOpen(during, 'after', undefined)).toBe(true)
    expect(isGroupOpen(after, 'after', undefined)).toBe(true)
    expect(isGroupOpen(before, 'after', undefined)).toBe(false)
  })

  it('keeps what the host chose for the moments the page is not in', () => {
    expect(isGroupOpen(during, 'after', false)).toBe(false)
    expect(isGroupOpen(before, null, true)).toBe(true)
  })

  it('shows the page’s own entry, unless the host closed its moment while there', () => {
    expect(isGroupOpen(after, 'after', false)).toBe(true)
    expect(isGroupOpen(during, 'during', false, true)).toBe(false)
  })
})

describe('what waits behind a folded moment', () => {
  const waiting = { photos: 3, messages: 2, replies: 1 }

  it('sums only what its own entries carry', () => {
    expect(totalWaiting(waitingIn(during.sections, waiting))).toBe(5)
    expect(totalWaiting(waitingIn(before.sections, waiting))).toBe(1)
    expect(totalWaiting(waitingIn(after.sections, waiting))).toBe(0)
  })
})

describe('the choices of a visit', () => {
  it('are kept for the event they were made on', () => {
    writeGroupChoices('a', { before: true, during: false })
    expect(readGroupChoices('a')).toEqual({ before: true, during: false })
    expect(readGroupChoices('b')).toEqual({})
  })

  it('are ignored when the stored value is not theirs', () => {
    window.sessionStorage.setItem('eventslide.menuGroups.a', '{"before":"yes","during":true}')
    expect(readGroupChoices('a')).toEqual({ during: true })
    window.sessionStorage.setItem('eventslide.menuGroups.a', 'null')
    expect(readGroupChoices('a')).toEqual({})
    window.sessionStorage.setItem('eventslide.menuGroups.a', '{oops')
    expect(readGroupChoices('a')).toEqual({})
  })

  it('do not break the menu in a browser that keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    expect(() => writeGroupChoices('a', { after: true })).not.toThrow()
  })
})
