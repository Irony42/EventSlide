import { beforeEach, describe, expect, it } from 'vitest'
import { aHousehold } from '../../../domain/guestRsvps/testing/householdFixtures'
import { RECOVERS_PER_ADDRESS_PER_DAY } from '../../../domain/guestMail/guestMailLimits'
import { asGuestRsvpId } from '../../../domain/shared/ids'
import { rsvpScene, WEDDING, OWNER, type RsvpScene } from '../../testing/rsvpScene'

/**
 * G2, "Recevoir mon lien" (spec 45, PR 3): the answer that tells nothing, the one mail, the link that works once for
 * an hour and then replaces the reply's token.
 */

const ADDRESS = 'lea.martin@example.test'
const ANSWER = { name: 'Léa Martin', answer: 'yes', adults: 2 }
const HOUR = 60 * 60 * 1000

const code = (result: { ok: boolean; error?: { code: string } }): string | undefined =>
  result.ok ? undefined : result.error?.code

describe('G2, the recovery of a lost link (spec 45)', () => {
  let scene: RsvpScene
  let token: string

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true })
    token = await scene.token()
  })

  /** A reply with an address; its own token. */
  const reply = async (name = 'Léa Martin', email = ADDRESS): Promise<string> => {
    const sent = await scene.submit({ token, ...ANSWER, name, email })
    if (!sent.ok || sent.value.editToken === null) throw new Error('no reply made')
    await scene.guestMail.idle()
    return sent.value.editToken
  }
  const ask = async (email: unknown = ADDRESS, extra: Record<string, unknown> = {}) => {
    const result = await scene.recover.request({ token, email, ...extra })
    await scene.recover.idle()
    return result
  }
  /** The recovery mails (the receipts are not counted). */
  const recoveries = () => scene.mailer.sent.filter((mail) => mail.subject.startsWith('Retrouver'))
  const keysOf = (text: string): string[] =>
    [...text.matchAll(/#k=([A-Za-z0-9_-]+)/g)].map((match) => match[1] ?? '')

  it('mails one link, which opens a new edit token and stops the old one', async () => {
    const old = await reply()

    const asked = await ask()

    expect(asked.ok).toBe(true)
    const [mail, ...others] = recoveries()
    expect(others).toEqual([])
    expect(mail?.to).toBe(ADDRESS)
    expect(mail?.text).toContain(`https://app.example.test/i/${token}#k=`)
    expect(mail?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)
    const [key] = keysOf(mail?.text ?? '')
    // Asking changed nothing for the holder.
    expect((await scene.getOwn({ token, editToken: old })).ok).toBe(true)

    const opened = await scene.recover.confirm({ token, recoverToken: key })

    expect(opened.ok).toBe(true)
    const fresh = opened.ok ? opened.value.editToken : ''
    expect(fresh).not.toBe(old)
    expect(code(await scene.getOwn({ token, editToken: old }))).toBe('rsvp.notFound')
    const read = await scene.getOwn({ token, editToken: fresh })
    expect(read.ok && read.value.name).toBe('Léa Martin')
    expect((await scene.updateOwn({ token, editToken: fresh, ...ANSWER, adults: 3 })).ok).toBe(true)
  })

  it('opens once: the second tap is expired, and the fresh token is not touched', async () => {
    await reply()
    await ask()
    const [key] = keysOf(recoveries()[0]?.text ?? '')
    const first = await scene.recover.confirm({ token, recoverToken: key })

    const second = await scene.recover.confirm({ token, recoverToken: key })

    expect(code(second)).toBe('rsvp.recoverExpired')
    const fresh = first.ok ? first.value.editToken : ''
    expect((await scene.getOwn({ token, editToken: fresh })).ok).toBe(true)
  })

  it('expires after one hour, and not before', async () => {
    await reply()
    await ask()
    const [key] = keysOf(recoveries()[0]?.text ?? '')
    scene.clock.advance(HOUR + 1)

    const late = await scene.recover.confirm({ token, recoverToken: key })

    expect(code(late)).toBe('rsvp.recoverExpired')

    await ask()
    const [, second] = recoveries()
    scene.clock.advance(HOUR - 1)
    const inTime = await scene.recover.confirm({
      token,
      recoverToken: keysOf(second?.text ?? '')[0],
    })
    expect(inTime.ok).toBe(true)
  })

  it('answers the same ok for an address that matches, one that matches nothing, a bad one and a honeypot', async () => {
    await reply()

    const known = await ask()
    const before = recoveries().length
    const unknown = await ask('nobody@example.test')
    const malformed = await ask('not an address')
    const missing = await ask(null)
    const trap = await ask(ADDRESS, { website: 'http://spam.example' })

    expect(known).toEqual(unknown)
    expect(known).toEqual(malformed)
    expect(known).toEqual(missing)
    expect(known).toEqual(trap)
    expect(known.ok).toBe(true)
    // Only the first one wrote to anybody.
    expect(before).toBe(1)
    expect(recoveries()).toHaveLength(1)
  })

  it('does not wait for the lookup: the answer is there before the mail is', async () => {
    await reply()

    const asked = await scene.recover.request({ token, email: ADDRESS })

    expect(asked.ok).toBe(true)
    expect(recoveries()).toHaveLength(0)
    await scene.recover.idle()
    expect(recoveries()).toHaveLength(1)
  })

  it('answers before any lookup runs: the first read of the address comes after the answer', async () => {
    await reply()
    const lookups: string[] = []
    const find = scene.contacts.findByEmail.bind(scene.contacts)
    scene.contacts.findByEmail = async (...args) => {
      lookups.push('findByEmail')
      return find(...args)
    }

    const asked = await scene.recover.request({ token, email: ADDRESS })

    expect(asked.ok).toBe(true)
    expect(lookups).toEqual([])
    await scene.recover.idle()
    expect(lookups).toEqual(['findByEmail'])
  })

  it('mails one message with a link per reply when several share the address, oldest first', async () => {
    const a = await reply('Léa Martin')
    const b = await reply('Tom Martin')

    await ask()

    expect(recoveries()).toHaveLength(1)
    const keys = keysOf(recoveries()[0]?.text ?? '')
    expect(keys).toHaveLength(2)
    expect(new Set(keys).size).toBe(2)
    const first = await scene.recover.confirm({ token, recoverToken: keys[0] })
    const second = await scene.recover.confirm({ token, recoverToken: keys[1] })
    const nameOf = async (editToken: string) => {
      const read = await scene.getOwn({ token, editToken })
      return read.ok ? read.value.name : null
    }
    expect(await nameOf(first.ok ? first.value.editToken : '')).toBe('Léa Martin')
    expect(await nameOf(second.ok ? second.value.editToken : '')).toBe('Tom Martin')
    expect(code(await scene.getOwn({ token, editToken: a }))).toBe('rsvp.notFound')
    expect(code(await scene.getOwn({ token, editToken: b }))).toBe('rsvp.notFound')
  })

  it('names five replies at most', async () => {
    for (let i = 1; i <= 6; i += 1) await reply(`Invité ${i}`)

    await ask()

    expect(keysOf(recoveries()[0]?.text ?? '')).toHaveLength(5)
  })

  it('gives a household reply the household’s own link, and nothing to open', async () => {
    scene.households.seed(
      aHousehold({
        id: 'h-1',
        eventId: WEDDING,
        token: '7QX0M4TZ2KD9WB3H',
        name: 'Famille Martin',
      }),
    )
    await scene.submit({ token, householdToken: '7QX0M4TZ2KD9WB3H', ...ANSWER, email: ADDRESS })
    await scene.guestMail.idle()

    await ask()

    const text = recoveries()[0]?.text ?? ''
    expect(text).toContain(`https://app.example.test/i/${token}#f=7QX0M4TZ2KD9WB3H`)
    expect(keysOf(text)).toEqual([])
  })

  it('does not break the holder’s access until a link is opened, whoever asked, and a refused request arms nothing', async () => {
    const old = await reply()
    for (let i = 0; i < RECOVERS_PER_ADDRESS_PER_DAY; i += 1) await ask()
    expect(recoveries()).toHaveLength(RECOVERS_PER_ADDRESS_PER_DAY)
    const last = keysOf(recoveries()[RECOVERS_PER_ADDRESS_PER_DAY - 1]?.text ?? '')[0]

    // A fourth request in the day is refused by the counter: no mail, and the last link still stands.
    await ask()

    expect(recoveries()).toHaveLength(RECOVERS_PER_ADDRESS_PER_DAY)
    expect((await scene.getOwn({ token, editToken: old })).ok).toBe(true)
    expect((await scene.recover.confirm({ token, recoverToken: last })).ok).toBe(true)
  })

  it('keeps the earlier link valid when another request is mailed: both open', async () => {
    await reply()
    await ask()
    await ask()
    const [first, second] = recoveries().map((mail) => keysOf(mail.text)[0])

    expect((await scene.recover.confirm({ token, recoverToken: first })).ok).toBe(true)
    expect((await scene.recover.confirm({ token, recoverToken: second })).ok).toBe(true)
  })

  /** Records the order of the arming and of the relay's send, and every digest armed. */
  const watch = () => {
    const events: string[] = []
    const armedDigests: string[] = []
    const arm = scene.contacts.armRecover.bind(scene.contacts)
    scene.contacts.armRecover = async (eventId, rsvpId, digest, expiresAt, now) => {
      events.push('arm')
      armedDigests.push(digest)
      return arm(eventId, rsvpId, digest, expiresAt, now)
    }
    const send = scene.mailer.send.bind(scene.mailer)
    scene.mailer.send = async (mail) => {
      events.push('send')
      return send(mail)
    }
    return { events, armedDigests }
  }
  const opens = async (digest: string): Promise<boolean> =>
    (await scene.rsvps.consumeRecoverAndRotate(WEDDING, digest, scene.clock.now(), 'x')) !== null

  it('arms the link before the relay is asked, so a mailed link is always armed', async () => {
    await reply()
    const seen = watch()

    await ask()

    expect(seen.events).toEqual(['arm', 'send'])
    expect(recoveries()).toHaveLength(1)
  })

  it('takes back its own link when the relay refuses the mail, and leaves the earlier link alone', async () => {
    await reply()
    await ask()
    const [mailed] = recoveries().map((mail) => keysOf(mail.text)[0])
    const seen = watch()
    scene.mailer.failNextWith('rejected')

    await ask()

    expect(recoveries()).toHaveLength(1)
    expect(seen.armedDigests).toHaveLength(1)
    expect(await opens(seen.armedDigests[0] ?? '')).toBe(false)
    expect((await scene.recover.confirm({ token, recoverToken: mailed })).ok).toBe(true)
  })

  it('takes back its link when the relay throws', async () => {
    await reply()
    const seen = watch()
    scene.mailer.send = async () => {
      throw new Error('relay down')
    }

    await ask()

    expect(seen.armedDigests).toHaveLength(1)
    expect(await opens(seen.armedDigests[0] ?? '')).toBe(false)
  })

  it('takes back the links it armed when arming itself fails', async () => {
    await reply()
    const seen = watch()
    const arm = scene.contacts.armRecover.bind(scene.contacts)
    scene.contacts.armRecover = async (...args) => {
      await arm(...args)
      throw new Error('disk')
    }

    await ask()

    expect(recoveries()).toHaveLength(0)
    expect(seen.armedDigests).toHaveLength(1)
    expect(await opens(seen.armedDigests[0] ?? '')).toBe(false)
  })

  it('arms nothing when the counters refuse the request', async () => {
    await reply()
    for (let i = 0; i < RECOVERS_PER_ADDRESS_PER_DAY; i += 1) await ask()
    const seen = watch()

    await ask()

    expect(seen.events).toEqual([])
  })

  it('opens at most once when two taps arrive together', async () => {
    await reply()
    await ask()
    const [key] = keysOf(recoveries()[0]?.text ?? '')

    const both = await Promise.all([
      scene.recover.confirm({ token, recoverToken: key }),
      scene.recover.confirm({ token, recoverToken: key }),
    ])

    expect(both.filter((result) => result.ok)).toHaveLength(1)
  })

  it('consumes nothing when the reply is gone', async () => {
    // A link in the contact store whose reply the reply store does not hold: the transaction of the adapter cannot
    // happen (the foreign key forbids it); the fake says the same, and the link stays.
    const ghost = asGuestRsvpId('ghost')
    scene.contacts.write(
      WEDDING,
      ghost,
      { email: ADDRESS, stopToken: 'STOP-GHOST' },
      '2027-05-01',
      scene.clock.now(),
    )
    await scene.contacts.armRecover(
      WEDDING,
      ghost,
      scene.secrets.digestOf('ghost-key'),
      new Date(scene.clock.now().getTime() + HOUR),
      scene.clock.now(),
    )

    expect(code(await scene.recover.confirm({ token, recoverToken: 'ghost-key' }))).toBe(
      'rsvp.recoverExpired',
    )
    expect(
      scene.contacts.linkOf(WEDDING, scene.secrets.digestOf('ghost-key'), scene.clock.now()),
    ).toBe(ghost)
  })

  it('refuses what is not a link of this event: unknown, empty, oversized, not text, another invitation', async () => {
    await reply()
    await ask()
    const [key] = keysOf(recoveries()[0]?.text ?? '')

    for (const bad of ['nope', '', 'x'.repeat(200), 42, undefined, null]) {
      expect(code(await scene.recover.confirm({ token, recoverToken: bad }))).toBe(
        'rsvp.recoverExpired',
      )
    }
    expect(code(await scene.recover.confirm({ token: 'nothing-here', recoverToken: key }))).toBe(
      'guestInvite.notAvailable',
    )
  })

  it('refuses the invitation’s door the way every public call does, and writes no mail', async () => {
    const asked = await scene.recover.request({ token: 'nothing-here', email: ADDRESS })
    await scene.recover.idle()

    expect(code(asked)).toBe('guestInvite.notAvailable')
    expect(scene.mailer.sent).toEqual([])
  })

  it('sends nothing, and says the same, once the address is stopped', async () => {
    await reply()
    const [contact] = await scene.contacts.findByEmail(WEDDING, ADDRESS)
    await scene.stopMails({ stopToken: contact?.stopToken })

    const asked = await ask()

    expect(asked.ok).toBe(true)
    expect(recoveries()).toHaveLength(0)
  })

  it('sends nothing, and says the same, when the box does not write to guests', async () => {
    const off = await rsvpScene({ guestMails: false })
    await off.enable({ eventId: WEDDING, actorId: OWNER })
    const offToken = await off.token()

    const asked = await off.recover.request({ token: offToken, email: ADDRESS })
    await off.recover.idle()

    expect(asked.ok).toBe(true)
    expect(off.mailer.sent).toEqual([])
  })

  it('logs no address and no link when the store fails', async () => {
    await reply()
    scene.contacts.findByEmail = async () => {
      throw new Error(`boom ${ADDRESS}`)
    }

    const asked = await ask()

    expect(asked.ok).toBe(true)
    expect(scene.logger.everything).not.toContain(ADDRESS)
  })
  it('logs only the name of a failure that is not an error', async () => {
    await reply()
    scene.contacts.findByEmail = async () => {
      throw ADDRESS
    }

    const asked = await ask()

    expect(asked.ok).toBe(true)
    expect(scene.logger.everything).not.toContain(ADDRESS)
  })

  it('is expired, not a new token, when the reply is gone between the opening and the swap', async () => {
    await reply()
    await ask()
    const [key] = keysOf(recoveries()[0]?.text ?? '')
    scene.rsvps.consumeRecoverAndRotate = async () => null

    expect(code(await scene.recover.confirm({ token, recoverToken: key }))).toBe(
      'rsvp.recoverExpired',
    )
  })
  it('writes to nobody when the replies behind the address are gone by the time of the read', async () => {
    await reply()
    scene.rsvps.findById = async () => null

    const asked = await ask()

    expect(asked.ok).toBe(true)
    expect(recoveries()).toHaveLength(0)
  })
})
