import { beforeEach, describe, expect, it } from 'vitest'
import { GuestInvite } from '../../../domain/guestInvites/guestInvite'
import { asGuestRsvpId } from '../../../domain/shared/ids'
import { asEventId } from '../../../domain/shared/ids'
import { AT, aGuestInvite, anEvent } from '../../testing/builders'
import {
  ARCHIVED,
  CLOSED,
  MODERATOR,
  OWNER,
  PARTY,
  STRANGER,
  WEDDING,
  rsvpScene,
  type RsvpScene,
} from '../../testing/rsvpScene'
import { FakeMailBudget } from '../../testing/fakeMailBudget'
import { cancelledKey } from './cancelGuestMails'

/**
 * G8, "the party is cancelled", and G8b, "the party is back" (spec 45, PR 7): the host's two acts, the state they put the
 * invitation in, and the mails that follow, which go through the queue like G3's.
 */

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR

describe('G8 and G8b, cancelling and restoring the party (spec 45)', () => {
  let scene: RsvpScene
  let token: string

  const address = (name: string): string => `${name}@example.test`

  /** A reply with its address; the receipt it sends is out of the way. */
  const reply = async (
    name: string,
    answer: 'yes' | 'maybe' | 'no',
    email: string | null = address(name.toLowerCase()),
  ): Promise<string> => {
    const sent = await scene.submit({
      token,
      name,
      answer,
      adults: 1,
      ...(email === null ? {} : { email }),
    })
    if (!sent.ok) throw new Error('no reply made')
    await scene.guestMail.idle()
    return sent.value.rsvp.id
  }
  const cancel = async () => {
    const done = await scene.cancel({ eventId: WEDDING, actorId: OWNER })
    await scene.cancelMails.idle()
    return done
  }
  const restore = async () => {
    const done = await scene.restore({ eventId: WEDDING, actorId: OWNER })
    await scene.cancelMails.idle()
    return done
  }
  const mailsOf = (word: string) =>
    scene.mailer.sent.filter((mail) => mail.subject.includes(word)).map((mail) => mail.to)
  const cancelledMails = () => mailsOf('annulée')
  const restoredMails = () => mailsOf('a bien lieu')

  beforeEach(async () => {
    scene = await rsvpScene()
    await scene.enable({ eventId: WEDDING, actorId: OWNER })
    await scene.saveForm({ eventId: WEDDING, actorId: OWNER, enabled: true, form: { maybe: true } })
    token = await scene.token()
  })

  describe('cancelling', () => {
    it('writes to the yes, maybe and waitlist replies that gave an address, and to nobody else', async () => {
      await reply('Léa', 'yes')
      await reply('Hugo', 'maybe')
      await reply('Inès', 'no')
      await reply('Zoé', 'yes', null)

      const done = await cancel()

      expect(done.ok && done.value.mailed).toBe(2)
      expect(cancelledMails().sort()).toEqual([address('hugo'), address('léa')])
    })

    it('says only that the party is cancelled, with the page and the stop links, and no word of the host or the guest', async () => {
      await scene.save({ eventId: WEDDING, actorId: OWNER, message: 'Apportez des gâteaux' })
      await reply('Léa', 'yes')

      await cancel()

      const [mail, ...others] = scene.mailer.sent.filter((m) => m.subject.includes('annulée'))
      expect(others).toEqual([])
      expect(mail?.subject).toBe('La fête du dimanche 13 décembre 2026 est annulée')
      expect(mail?.text).toContain(`https://app.example.test/i/${token}`)
      expect(mail?.text).toContain(`https://app.example.test/i/${token}/stop#s=`)
      expect(mail?.text).not.toContain('gâteaux')
      expect(mail?.text).not.toContain('Léa')
    })

    it('puts the page in the cancelled state, closes the replies and refuses a new one', async () => {
      await cancel()

      const page = await scene.view({ token })
      expect(page.ok && page.value.state).toBe('cancelled')
      expect(page.ok && page.value.rsvp.state).toBe('off')
      // The page stays online but serves no address, no word, no way into the wall.
      expect(page.ok && 'address' in page.value).toBe(false)
      expect(page.ok && 'message' in page.value).toBe(false)
      expect(page.ok && 'joinCode' in page.value).toBe(false)
      expect((await scene.invites.findRsvpSettings(WEDDING))?.closedAt).not.toBeNull()
      const refused = await scene.submit({ token, name: 'Tard', answer: 'yes', adults: 1 })
      expect(!refused.ok && refused.error.code).toBe('rsvp.off')
    })

    it('keeps a closing the host had already made, instead of moving it', async () => {
      await scene.close({ eventId: WEDDING, actorId: OWNER })
      const closedAt = (await scene.invites.findRsvpSettings(WEDDING))?.closedAt
      scene.clock.advance(HOUR)

      await cancel()

      expect((await scene.invites.findRsvpSettings(WEDDING))?.closedAt).toEqual(closedAt)
    })

    it('lets a guest read and erase their own reply, and refuses the address of the party', async () => {
      const sent = await scene.submit({ token, name: 'Léa', answer: 'yes', adults: 1 })
      if (!sent.ok) throw new Error('no reply')
      const edit = sent.value.editToken
      await cancel()

      const own = await scene.getOwn({ token, editToken: edit })
      expect(own.ok).toBe(true)
      const address = await scene.viewAddress({ token, editToken: edit })
      expect(!address.ok && address.error.code).toBe('guestInvite.notAvailable')
      const erased = await scene.deleteOwn({ token, editToken: edit })
      expect(erased.ok).toBe(true)
    })

    it('audits the act once, without an address', async () => {
      await reply('Léa', 'yes')

      await cancel()
      await cancel()

      const lines = scene.audit.all().filter((line) => line.action === 'event.guestInviteCancelled')
      expect(lines).toHaveLength(1)
      expect(JSON.stringify(lines)).not.toContain('example.test')
    })

    it('does nothing the second time: no new mail', async () => {
      await reply('Léa', 'yes')
      await cancel()

      const again = await cancel()

      expect(again.ok && again.value.mailed).toBe(0)
      expect(cancelledMails()).toHaveLength(1)
    })

    it('answers 404 guestInvite.notFound when nothing was ever saved', async () => {
      const blank = await rsvpScene({ invited: false })

      const done = await blank.cancel({ eventId: WEDDING, actorId: OWNER })

      expect(!done.ok && done.error.code).toBe('guestInvite.notFound')
    })

    it('writes nothing, and queues nothing, when the box has no relay or the invitation does not mail', async () => {
      await reply('Léa', 'yes')
      await scene.invites.setGuestMails(WEDDING, false)

      const done = await cancel()

      expect(done.ok && done.value.mailed).toBe(0)
      expect(cancelledMails()).toEqual([])
      expect((await scene.invites.findByEvent(WEDDING))?.cancelledAt).not.toBeNull()
    })

    it('writes nothing for an invitation that is switched off', async () => {
      await reply('Léa', 'yes')
      await scene.disable({ eventId: WEDDING, actorId: OWNER })

      const done = await cancel()

      expect(done.ok && done.value.mailed).toBe(0)
      expect(cancelledMails()).toEqual([])
    })

    it('is a mail only for a reply that is still a recipient when it leaves', async () => {
      const id = await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false
      await cancel()
      scene.mailBudget.take = async () => true
      const moved = await scene.hostUpdate({
        eventId: WEDDING,
        actorId: OWNER,
        rsvpId: asGuestRsvpId(id),
        name: 'Léa',
        answer: 'no',
        adults: 1,
      })
      expect(moved.ok).toBe(true)
      scene.clock.advance(9 * HOUR)

      await scene.sweepGuestMails()

      expect(cancelledMails()).toEqual([])
    })
  })

  describe('the queue', () => {
    it('holds what the day budget refuses and the sweep sends it once the budget lets it, by day', async () => {
      await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false

      const done = await cancel()

      expect(done.ok && done.value.mailed).toBe(1)
      expect(cancelledMails()).toEqual([])
      // At night the sweep stays quiet even with a budget.
      scene.mailBudget.take = async () => true
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0 })
      scene.clock.advance(9 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 1, sent: 1 })
      expect(cancelledMails()).toEqual([address('léa')])
      expect(await scene.sweepGuestMails()).toMatchObject({ noticed: 0, sent: 0 })
    })

    it('takes the day budget by batches of ten, sends what fits, and leaves the rest queued, not unsent', async () => {
      for (let n = 0; n < 25; n += 1) await reply('Invité' + n, 'yes')
      const real = new FakeMailBudget(null, 12)
      const asked: number[] = []
      scene.mailBudget.take = async (day, n, options) => {
        asked.push(n)
        return real.take(day, n, options)
      }

      const done = await cancel()

      expect(done.ok && done.value.mailed).toBe(25)
      // Ten places at once; the next ten do not fit, so they go one by one until the budget runs out.
      expect(asked).toEqual([10, 10, 1, 1, 1])
      expect(cancelledMails()).toHaveLength(12)
      expect((await scene.mailLedger.pending(scene.clock.now(), 100)).length).toBe(13)
      expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)

      // The next day's budget lets the rest go (the sweep replays them in the day's hours).
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 13, stale: 0 })
      expect(cancelledMails()).toHaveLength(25)
    })

    it('keeps every row queued for the sweep when the budget itself fails', async () => {
      await reply('Léa', 'yes')
      await reply('Hugo', 'yes')
      scene.mailBudget.take = async () => {
        throw new Error('down')
      }

      const done = await cancel()

      expect(done.ok && done.value.mailed).toBe(2)
      expect(cancelledMails()).toEqual([])
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)
      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 2 })
    })

    it('stays worth sending a week, even past the start of the party', async () => {
      await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false
      await cancel()
      scene.mailBudget.take = async () => true
      // 6 days later at 10:00 Paris: the party (13/12) is long gone by then, the week is not over.
      scene.clock.advance(6 * DAY + 13 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
    })

    it('is not worth sending a week after the cancellation', async () => {
      await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false
      await cancel()
      scene.mailBudget.take = async () => true
      scene.clock.advance(7 * DAY + 13 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
      expect(cancelledMails()).toEqual([])
    })

    it('counts the cancellation the budget held until it went stale, for the host, once', async () => {
      await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false
      await cancel()
      scene.clock.advance(7 * DAY + 1)

      await scene.sweepGuestMails()
      await scene.sweepGuestMails()

      expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(1)
    })

    it('does not queue a second G8 for the same cancellation when the sweep runs', async () => {
      await reply('Léa', 'yes')
      await cancel()
      scene.clock.advance(9 * HOUR)

      await scene.sweepGuestMails()

      expect(cancelledMails()).toHaveLength(1)
    })
  })

  describe('a queued mail the invitation has moved past', () => {
    const switchOff = {
      'the guests’ mails are switched off': () => scene.invites.setGuestMails(WEDDING, false),
      'the invitation is switched off': () =>
        scene.invites.setEnabled(WEDDING, false, scene.clock.now()),
    }
    const switchOn = {
      'the guests’ mails are switched off': () => scene.invites.setGuestMails(WEDDING, true),
      'the invitation is switched off': () =>
        scene.invites.setEnabled(WEDDING, true, scene.clock.now()),
    }

    it.each(Object.keys(switchOff))(
      'settles the G8 waiting when the party is restored while %s: it never leaves once everything is back on',
      async (what) => {
        await reply('Léa', 'yes')
        scene.mailBudget.take = async () => false
        await cancel()
        await switchOff[what as keyof typeof switchOff]()

        await restore()
        await switchOn[what as keyof typeof switchOn]()
        scene.mailBudget.take = async () => true
        // Settled by the restoration itself: a week on, the sweep does not count it as a mail that could not leave.
        scene.clock.advance(8 * DAY)

        expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 0 })
        expect(cancelledMails()).toEqual([])
        expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)
      },
    )

    it('settles the G8b waiting when the party is cancelled again while the mails are off', async () => {
      await reply('Léa', 'yes')
      await cancel()
      scene.mailBudget.take = async () => false
      await restore()
      await scene.invites.setGuestMails(WEDDING, false)
      scene.clock.advance(HOUR)

      await cancel()
      await scene.invites.setGuestMails(WEDDING, true)
      scene.mailBudget.take = async () => true
      // Settled by the new cancellation: a week on, it is not counted as a mail that could not leave.
      scene.clock.advance(8 * DAY)
      await scene.sweepGuestMails()

      expect(restoredMails()).toEqual([])
      expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)
    })

    it('writes one G8 per round: cancel, restore, cancel again is told once, with the second round’s key', async () => {
      const leaId = await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false
      await cancel()
      await restore()
      scene.clock.advance(HOUR)
      const second = scene.clock.now()
      await cancel()
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)

      await scene.sweepGuestMails()
      await scene.sweepGuestMails()

      expect(cancelledMails()).toHaveLength(1)
      const first = new Date(second.getTime() - HOUR)
      expect(
        await scene.mailLedger.hasSent(asGuestRsvpId(leaId), 'cancelled', cancelledKey(second)),
      ).toBe(true)
      expect(
        await scene.mailLedger.hasSent(asGuestRsvpId(leaId), 'cancelled', cancelledKey(first)),
      ).toBe(false)
    })

    describe('when only the invitation, not the ledger, has moved', () => {
      it('never sends the G8 of an earlier round: it is settled as stale', async () => {
        await reply('Léa', 'yes')
        scene.mailBudget.take = async () => false
        await cancel()
        await scene.invites.restore(WEDDING)
        scene.clock.advance(HOUR)
        await scene.invites.cancel(WEDDING, scene.clock.now())
        scene.mailBudget.take = async () => true
        scene.clock.advance(9 * HOUR)

        expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
        expect(cancelledMails()).toEqual([])
      })

      it('never sends a G8 once the party is not cancelled', async () => {
        await reply('Léa', 'yes')
        scene.mailBudget.take = async () => false
        await cancel()
        await scene.invites.restore(WEDDING)
        scene.mailBudget.take = async () => true
        scene.clock.advance(9 * HOUR)

        expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
        expect(cancelledMails()).toEqual([])
      })

      it('never sends a G8b while the party is cancelled', async () => {
        await reply('Léa', 'yes')
        await cancel()
        scene.mailBudget.take = async () => false
        await restore()
        await scene.invites.cancel(WEDDING, scene.clock.now())
        scene.mailBudget.take = async () => true
        scene.clock.advance(9 * HOUR)

        expect(await scene.sweepGuestMails()).toMatchObject({ sent: 0, stale: 1 })
        expect(restoredMails()).toEqual([])
      })
    })
  })

  describe('restoring', () => {
    it('writes G8b only to the guests who got the cancellation', async () => {
      await reply('Léa', 'yes')
      await reply('Hugo', 'maybe')
      // Léa is told; Hugo's G8 is held by the budget and never leaves (the batch of two is refused, then one place each).
      let calls = 0
      scene.mailBudget.take = async () => calls++ === 1
      await cancel()
      scene.mailBudget.take = async () => true
      expect(cancelledMails()).toHaveLength(1)

      const done = await restore()

      expect(done.ok && done.value.mailed).toBe(1)
      expect(restoredMails()).toEqual([cancelledMails()[0]])
    })

    it('never lets a G8 that did not leave go once the party is back, and writes no G8b', async () => {
      await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false
      await cancel()
      scene.mailBudget.take = async () => true

      const done = await restore()
      scene.clock.advance(9 * HOUR)
      await scene.sweepGuestMails()

      expect(done.ok && done.value.mailed).toBe(0)
      expect(cancelledMails()).toEqual([])
      expect(restoredMails()).toEqual([])
      expect((await scene.invites.findMailSettings(WEDDING))?.unsentGuestMails).toBe(0)
    })

    it('settles only the G8 of the round it lifts, not a row of another key', async () => {
      const leaId = asGuestRsvpId(await reply('Léa', 'yes'))
      scene.mailBudget.take = async () => false
      await cancel()
      const other = 'cancelled@2026-01-01T00:00:00.000Z'
      await scene.mailLedger.enqueue(
        leaId,
        WEDDING,
        'cancelled',
        other,
        new Date(AT.getTime() + 30 * DAY),
      )

      await restore()

      expect(
        await scene.mailLedger.isSettled(leaId, 'cancelled', cancelledKey(scene.clock.now())),
      ).toBe(true)
      expect(await scene.mailLedger.isSettled(leaId, 'cancelled', other)).toBe(false)
      const round = (await scene.mailLedger.pending(scene.clock.now(), 10)).map((row) => row.key)
      expect(round).toEqual([other])
    })

    it('says the party is on, with the page link and nothing of the host', async () => {
      await reply('Léa', 'yes')
      await cancel()

      await restore()

      const [mail] = scene.mailer.sent.filter((m) => m.subject.includes('a bien lieu'))
      expect(mail?.subject).toBe('Finalement, la fête du dimanche 13 décembre 2026 a bien lieu')
      expect(mail?.text).toContain(`https://app.example.test/i/${token}`)
    })

    it('puts the page back but leaves the replies closed', async () => {
      await cancel()

      await restore()

      const page = await scene.view({ token })
      // The scene's party is live, so the way into the wall is back with the page.
      expect(page.ok && page.value.state).toBe('joinable')
      expect(page.ok && page.value.rsvp.state).toBe('closed')
      expect((await scene.invites.findByEvent(WEDDING))?.cancelledAt).toBeNull()
    })

    it('audits the act once, and does nothing for an invitation that is not cancelled', async () => {
      await reply('Léa', 'yes')
      const idle = await restore()
      expect(idle.ok && idle.value.mailed).toBe(0)
      await cancel()

      await restore()
      await restore()

      expect(
        scene.audit.all().filter((l) => l.action === 'event.guestInviteRestored'),
      ).toHaveLength(1)
      expect(restoredMails()).toHaveLength(1)
    })

    it('is not sent once the party has begun', async () => {
      await reply('Léa', 'yes')
      scene.clock.set(new Date('2026-12-12T10:00:00Z'))
      await cancel()
      scene.clock.set(new Date('2026-12-13T19:00:00Z'))

      const done = await restore()

      expect(done.ok && done.value.mailed).toBe(0)
      expect(restoredMails()).toEqual([])
    })

    it('is sent after the start when the budget held it: the cancellation is bound by its week only', async () => {
      await reply('Léa', 'yes')
      scene.clock.set(new Date('2026-12-12T10:00:00Z'))
      scene.mailBudget.take = async () => false
      await cancel()
      scene.mailBudget.take = async () => true
      scene.clock.set(new Date('2026-12-14T10:00:00Z'))

      await scene.sweepGuestMails()

      expect(cancelledMails()).toHaveLength(1)
    })

    it('is held by the budget like any queued mail, and the sweep sends it', async () => {
      await reply('Léa', 'yes')
      await cancel()
      scene.mailBudget.take = async () => false
      await restore()
      expect(restoredMails()).toEqual([])
      scene.mailBudget.take = async () => true
      scene.clock.advance(9 * HOUR)

      expect(await scene.sweepGuestMails()).toMatchObject({ sent: 1 })
      expect(restoredMails()).toHaveLength(1)
    })

    it('cancelling again settles a G8b still waiting: "it is back" never leaves while it is cancelled', async () => {
      await reply('Léa', 'yes')
      await cancel()
      scene.mailBudget.take = async () => false
      await restore()
      scene.mailBudget.take = async () => true
      scene.clock.advance(HOUR)
      await cancel()
      scene.clock.advance(9 * HOUR)

      await scene.sweepGuestMails()

      expect(restoredMails()).toEqual([])
    })

    it('is told round by round: a second cancellation is a second G8, a second restoration a second G8b', async () => {
      await reply('Léa', 'yes')
      await cancel()
      await restore()
      scene.clock.advance(HOUR)

      await cancel()
      await restore()

      expect(cancelledMails()).toHaveLength(2)
      expect(restoredMails()).toHaveLength(2)
    })
  })

  describe('the dialog', () => {
    it('counts the guests the cancellation will write to, then those the restoration will', async () => {
      await reply('Léa', 'yes')
      await reply('Hugo', 'maybe')
      await reply('Inès', 'no')
      await reply('Zoé', 'yes', null)

      const before = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })
      await cancel()
      const after = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })

      expect(before.ok && before.value).toEqual({
        cancelled: false,
        cancellable: true,
        willMail: 2,
        reason: null,
      })
      expect(after.ok && after.value).toEqual({
        cancelled: true,
        cancellable: true,
        willMail: 2,
        reason: null,
      })
    })

    it('counts only those who got the cancellation once it is cancelled', async () => {
      await reply('Léa', 'yes')
      scene.mailBudget.take = async () => false
      await cancel()

      const held = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })

      expect(held.ok && held.value).toEqual({
        cancelled: true,
        cancellable: true,
        willMail: 0,
        reason: 'noneTold',
      })
    })

    it('counts nobody for the restoration once the party has begun: no G8b is written then', async () => {
      await reply('Léa', 'yes')
      scene.clock.set(new Date('2026-12-12T10:00:00Z'))
      await cancel()
      const before = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })
      scene.clock.set(new Date('2026-12-13T19:00:00Z'))

      const begun = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })

      expect(before.ok && before.value).toEqual({
        cancelled: true,
        cancellable: true,
        willMail: 1,
        reason: null,
      })
      expect(begun.ok && begun.value).toEqual({
        cancelled: true,
        cancellable: true,
        willMail: 0,
        reason: 'begun',
      })
    })

    const reasonOf = async () => {
      const done = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })
      return done.ok ? { willMail: done.value.willMail, reason: done.value.reason } : null
    }

    it('says why nobody will be written to when no reply gave an address, cancelling or restoring', async () => {
      await reply('Léa', 'yes', null)

      expect(await reasonOf()).toEqual({ willMail: 0, reason: 'noAddress' })
      await cancel()
      expect(await reasonOf()).toEqual({ willMail: 0, reason: 'noneTold' })
    })

    it('says the guests’ mails are off for this event', async () => {
      await reply('Léa', 'yes')
      await scene.invites.setGuestMails(WEDDING, false)

      expect(await reasonOf()).toEqual({ willMail: 0, reason: 'mailsOff' })
    })

    it('says the invitation is switched off, and cancelling stays allowed', async () => {
      await reply('Léa', 'yes')
      await scene.invites.setEnabled(WEDDING, false, scene.clock.now())

      expect(await reasonOf()).toEqual({ willMail: 0, reason: 'inviteOff' })
      const done = await scene.cancel({ eventId: WEDDING, actorId: OWNER })
      expect(done.ok && done.value.mailed).toBe(0)
      expect((await scene.invites.findByEvent(WEDDING))?.cancelledAt).not.toBeNull()
    })

    it('says the box has no relay', async () => {
      await reply('Léa', 'yes')
      Object.defineProperty(scene.mailer, 'canDeliver', { value: false })

      expect(await reasonOf()).toEqual({ willMail: 0, reason: 'noRelay' })
    })

    it('says the invitation has no start', async () => {
      await reply('Léa', 'yes')
      const held = await scene.invites.findByEvent(WEDDING)
      if (held === null) throw new Error('no invitation')
      await scene.invites.saveContent(
        GuestInvite.restore({
          ...held.toProps(),
          content: { ...held.content, startsAt: null },
        }),
      )

      expect(await reasonOf()).toEqual({ willMail: 0, reason: 'noStart' })
    })

    it('counts nobody when the box would write to nobody, and fails soft on a broken store', async () => {
      await reply('Léa', 'yes')
      await scene.invites.setGuestMails(WEDDING, false)

      const off = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })

      expect(off.ok && off.value.willMail).toBe(0)
      const failing = scene.rsvps.listByEvent.bind(scene.rsvps)
      await scene.invites.setGuestMails(WEDDING, true)
      scene.rsvps.listByEvent = async () => {
        throw new Error('down')
      }
      const broken = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })
      scene.rsvps.listByEvent = failing
      expect(broken.ok && broken.value).toMatchObject({ willMail: 0, reason: 'unknown' })
    })

    it('answers 404 guestInvite.notFound before anything is saved', async () => {
      const blank = await rsvpScene({ invited: false })

      const done = await blank.previewCancel({ eventId: WEDDING, actorId: OWNER })

      expect(!done.ok && done.error.code).toBe('guestInvite.notFound')
    })
  })

  describe('who may, and what a broken collaborator changes', () => {
    it.each([
      ['a stranger', STRANGER, 'event.notFound'],
      ['a moderator', MODERATOR, 'auth.forbidden'],
    ])('refuses %s every act and the count', async (_who, actorId, code) => {
      const acts = [
        await scene.cancel({ eventId: WEDDING, actorId }),
        await scene.restore({ eventId: WEDDING, actorId }),
        await scene.previewCancel({ eventId: WEDDING, actorId }),
      ]

      expect(acts.map((act) => !act.ok && act.error.code)).toEqual([code, code, code])
    })

    it('refuses to cancel or restore on an archived event', async () => {
      const cancelled = await scene.cancel({ eventId: ARCHIVED, actorId: OWNER })
      const restored = await scene.restore({ eventId: ARCHIVED, actorId: OWNER })

      expect(!cancelled.ok && cancelled.error.code).toBe('guestInvite.eventArchived')
      expect(!restored.ok && restored.error.code).toBe('guestInvite.eventArchived')
    })

    const inviteClosedEvent = async () => {
      const saved = await scene.save({ eventId: CLOSED, actorId: OWNER, title: 'Fête', ...PARTY })
      if (!saved.ok) throw new Error('no invitation')
    }

    it('refuses to cancel a closed event, writes nothing, and says so to the dialog', async () => {
      await inviteClosedEvent()
      const refused = await scene.cancel({ eventId: CLOSED, actorId: OWNER })
      const dialog = await scene.previewCancel({ eventId: CLOSED, actorId: OWNER })
      const live = await scene.previewCancel({ eventId: WEDDING, actorId: OWNER })

      expect(!refused.ok && refused.error.code).toBe('guestInvite.eventClosed')
      expect((await scene.invites.findByEvent(CLOSED))?.cancelledAt).toBeNull()
      expect(scene.audit.all().filter((l) => l.action === 'event.guestInviteCancelled')).toEqual([])
      expect(dialog.ok && dialog.value.cancellable).toBe(false)
      expect(live.ok && live.value.cancellable).toBe(true)
    })

    it('still lets the host take back a cancellation on a closed event', async () => {
      await inviteClosedEvent()
      await scene.invites.cancel(CLOSED, scene.clock.now())

      const restored = await scene.restore({ eventId: CLOSED, actorId: OWNER })

      expect(restored.ok).toBe(true)
      expect((await scene.invites.findByEvent(CLOSED))?.cancelledAt).toBeNull()
    })

    it('answers 404 guestInvite.notFound to a cancel or a restore before anything is saved', async () => {
      const blank = await rsvpScene({ invited: false })

      const cancelled = await blank.cancel({ eventId: WEDDING, actorId: OWNER })
      const restored = await blank.restore({ eventId: WEDDING, actorId: OWNER })

      expect(!cancelled.ok && cancelled.error.code).toBe('guestInvite.notFound')
      expect(!restored.ok && restored.error.code).toBe('guestInvite.notFound')
    })

    it('writes nobody when another host cancelled or restored in the same instant', async () => {
      await reply('Léa', 'yes')
      scene.invites.cancel = async () => false
      const lost = await cancel()
      expect(lost.ok && lost.value.mailed).toBe(0)

      const real = await rsvpScene()
      await real.enable({ eventId: WEDDING, actorId: OWNER })
      await real.cancel({ eventId: WEDDING, actorId: OWNER })
      real.invites.restore = async () => null
      const raced = await real.restore({ eventId: WEDDING, actorId: OWNER })

      expect(raced.ok && raced.value.mailed).toBe(0)
      expect(cancelledMails()).toEqual([])
    })

    it('queues a round once: a row already waiting under the same instant is not queued twice', async () => {
      const id = await reply('Léa', 'yes')
      const at = scene.clock.now()
      await scene.mailLedger.enqueue(
        asGuestRsvpId(id),
        WEDDING,
        'cancelled',
        cancelledKey(at),
        new Date(at.getTime() + DAY),
      )

      const done = await cancel()

      expect(done.ok && done.value.mailed).toBe(0)
    })

    it('writes nobody on restoring when the invitation has been switched off from mail since', async () => {
      await reply('Léa', 'yes')
      await cancel()
      await scene.invites.setGuestMails(WEDDING, false)

      const done = await restore()

      expect(done.ok && done.value.mailed).toBe(0)
      expect(restoredMails()).toEqual([])
    })

    it('stops before changing anything when the audit entry cannot be made', async () => {
      const BAD = asEventId('evt not auditable')
      scene.events.seed(
        anEvent({ id: BAD, ownerId: OWNER, slug: 'sans-audit', joinCode: 'K9M2NP' }),
      )
      await scene.memberships.grant({ eventId: BAD, userId: OWNER, role: 'owner', grantedAt: AT })
      scene.invites.seed(aGuestInvite({ eventId: BAD, enabled: true, tokenByte: 9, ...PARTY }))

      const cancelled = await scene.cancel({ eventId: BAD, actorId: OWNER })
      await scene.invites.cancel(BAD, AT)
      const restored = await scene.restore({ eventId: BAD, actorId: OWNER })

      expect(cancelled.ok).toBe(false)
      expect(restored.ok).toBe(false)
      expect((await scene.invites.findByEvent(BAD))?.cancelledAt).toEqual(AT)
    })
  })

  it('names a round by the instant of the cancellation', () => {
    expect(cancelledKey(new Date('2026-06-20T21:00:00.000Z'))).toBe(
      'cancelled@2026-06-20T21:00:00.000Z',
    )
  })
})
