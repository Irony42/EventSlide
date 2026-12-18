import { beforeEach, describe, expect, it } from 'vitest'
import { aHousehold } from '../../../domain/guestRsvps/testing/householdFixtures'
import { OWNER, WEDDING, rsvpScene, type RsvpScene } from '../../testing/rsvpScene'

/**
 * The address a host keeps for those who come (spec 33, section 2.3): a guest whose reply is "yes"
 * or "maybe" reads it with the key to that reply; a "no", a place on the waiting list, a key that
 * opens nothing and a page that is over read nothing.
 */

const LINK = '7QX0M4TZ2KD9WB3H'
const ANSWER = { name: 'Léa Martin', answer: 'yes', adults: 2 }

describe('viewInviteAddress (spec 33)', () => {
  let scene: RsvpScene
  let token: string

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.save({
      eventId: WEDDING,
      actorId: OWNER,
      address: '1 rue de la Gare',
      addressAfterReply: true,
    })
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
    scene.households.seed(
      aHousehold({ id: 'h-1', eventId: WEDDING, token: LINK, name: 'Famille Martin', places: 4 }),
    )
    token = await scene.token()
  })

  const code = (result: { ok: boolean; error?: { code: string } }) =>
    result.ok ? undefined : result.error?.code
  const keyOf = async (answer: Record<string, unknown>): Promise<string> => {
    const sent = await scene.submit({ token, ...ANSWER, ...answer })
    if (!sent.ok || sent.value.editToken === null) throw new Error('the reply was refused')
    return sent.value.editToken
  }

  it('gives a "yes" and a "maybe" the address', async () => {
    const yes = await scene.viewAddress({ token, editToken: await keyOf({}) })
    const maybe = await scene.viewAddress({ token, editToken: await keyOf({ answer: 'maybe' }) })

    expect(yes).toEqual({ ok: true, value: { address: '1 rue de la Gare' } })
    expect(maybe).toEqual({ ok: true, value: { address: '1 rue de la Gare' } })
  })

  it('refuses a "no", and a reply the host put on the waiting list', async () => {
    const no = await scene.viewAddress({ token, editToken: await keyOf({ answer: 'no' }) })
    const held = await keyOf({ name: 'Paul' })
    const [reply] = (await scene.rsvps.listByEvent(WEDDING)).filter((r) => r.name === 'Paul')
    if (reply === undefined) throw new Error('setup')
    await scene.rsvps.update(reply.withAnswer('waitlist'))
    const waiting = await scene.viewAddress({ token, editToken: held })

    expect(code(no)).toBe('guestInvite.addressForReplies')
    expect(code(waiting)).toBe('guestInvite.addressForReplies')
  })

  it('gives a household that said yes its address by its link alone', async () => {
    await scene.submit({ token, householdToken: LINK, ...ANSWER, name: 'Famille Martin' })

    const viewed = await scene.viewAddress({ token, editToken: undefined, householdToken: LINK })

    expect(viewed).toEqual({ ok: true, value: { address: '1 rue de la Gare' } })
  })

  it('refuses a household whose reply is "no"', async () => {
    await scene.submit({ token, householdToken: LINK, name: 'Famille Martin', answer: 'no' })

    const viewed = await scene.viewAddress({ token, editToken: undefined, householdToken: LINK })

    expect(code(viewed)).toBe('guestInvite.addressForReplies')
  })

  it('answers rsvp.notFound for a key that opens nothing', async () => {
    const none = await scene.viewAddress({ token, editToken: undefined })
    const wrong = await scene.viewAddress({ token, editToken: 'not-a-token' })
    const household = await scene.viewAddress({
      token,
      editToken: undefined,
      householdToken: LINK,
    })

    expect([code(none), code(wrong), code(household)]).toEqual([
      'rsvp.notFound',
      'rsvp.notFound',
      'rsvp.notFound',
    ])
  })

  it('answers the page’s neutral 404 for a dead link, and once the party is over', async () => {
    const editToken = await keyOf({})
    const dead = await scene.viewAddress({ token: 'ZZZZZZZZZZZZZZZZ', editToken })
    const event = await scene.events.findById(WEDDING)
    if (event === null) throw new Error('setup')
    const closed = event.close(scene.clock.now())
    if (!closed.ok) throw new Error('close')
    await scene.events.save(closed.value)
    const over = await scene.viewAddress({ token, editToken })

    expect(code(dead)).toBe('guestInvite.notAvailable')
    expect(code(over)).toBe('guestInvite.notAvailable')
  })

  it('answers the same 404 once the host has cancelled the party', async () => {
    const editToken = await keyOf({})
    await scene.invites.cancel(WEDDING, scene.clock.now())

    const cancelled = await scene.viewAddress({ token, editToken })

    expect(code(cancelled)).toBe('guestInvite.notAvailable')
  })

  it('answers whether or not the address is still kept back, and `null` when there is none', async () => {
    const editToken = await keyOf({})
    await scene.save({ eventId: WEDDING, actorId: OWNER, address: null, addressAfterReply: false })

    expect(await scene.viewAddress({ token, editToken })).toEqual({
      ok: true,
      value: { address: null },
    })
  })
})
