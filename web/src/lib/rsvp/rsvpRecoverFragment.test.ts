import { afterEach, describe, expect, it } from 'vitest'
import {
  discardEditTokenFragment,
  forgetTakenRecoverToken,
  takeRecoverTokenFromFragment,
} from './rsvpDevice'

const TOKEN = '7QX0M4TZ2KD9WB3H'

afterEach(() => {
  forgetTakenRecoverToken(TOKEN)
  window.history.replaceState(null, '', '/')
})

describe('the recovery link of a mail (#k=, spec 45, G2)', () => {
  it('is read once, removed from the address bar, and not kept on the device', () => {
    window.history.replaceState(null, '', `/i/${TOKEN}?x=1#k=ABCDEFGH12345678`)

    const taken = takeRecoverTokenFromFragment(TOKEN)

    expect(taken).toBe('ABCDEFGH12345678')
    expect(window.location.hash).toBe('')
    expect(window.location.pathname + window.location.search).toBe(`/i/${TOKEN}?x=1`)
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('ABCDEFGH12345678')
  })

  it('answers the same token a second time, once the bar is clean, until it is forgotten', () => {
    window.history.replaceState(null, '', `/i/${TOKEN}#k=ABCDEFGH12345678`)
    takeRecoverTokenFromFragment(TOKEN)

    expect(takeRecoverTokenFromFragment(TOKEN)).toBe('ABCDEFGH12345678')
    expect(takeRecoverTokenFromFragment('OTHERINVITE0000')).toBeNull()

    forgetTakenRecoverToken(TOKEN)
    forgetTakenRecoverToken('OTHERINVITE0000')
    expect(takeRecoverTokenFromFragment(TOKEN)).toBeNull()
  })

  it('removes a fragment that holds no token, and leaves one that is not ours alone', () => {
    window.history.replaceState(null, '', `/i/${TOKEN}#k=<script>`)
    expect(takeRecoverTokenFromFragment(TOKEN)).toBeNull()
    expect(window.location.hash).toBe('')

    window.history.replaceState(null, '', `/i/${TOKEN}#section`)
    expect(takeRecoverTokenFromFragment(TOKEN)).toBeNull()
    expect(window.location.hash).toBe('#section')
  })

  it('is removed too when the page is only a preview that uses no token', () => {
    window.history.replaceState(null, '', `/i/${TOKEN}#k=ABCDEFGH12345678`)

    discardEditTokenFragment()

    expect(window.location.hash).toBe('')
  })
})
