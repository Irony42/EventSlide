import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HostFeedback } from '../../../domain/feedback/hostFeedback'
import { asClientId, asEventId, asUserId } from '../../../domain/shared/ids'
import type { HostFeedbackRepository } from '../../ports/hostFeedbackRepository'
import { AT, atPlus } from '../builders'

/** The accounts the subject must know (a foreign key in SQLite). */
export const CONTRACT_USERS = ['user-1', 'user-2'] as const

export const aFeedback = (over: Partial<HostFeedback> = {}): HostFeedback => ({
  id: 'fb-1',
  userId: asUserId('user-1'),
  clientId: asClientId('client-1'),
  eventId: asEventId('event-1'),
  eventPhotoCount: 12,
  rating: 5,
  text: 'Une belle soirée',
  locale: 'fr',
  publish: true,
  signatureName: 'Camille',
  occasion: 'wedding',
  status: 'new',
  consentVersion: 1,
  consentedAt: AT,
  createdAt: AT,
  updatedAt: AT,
  ...over,
})

export const hostFeedbackRepositoryContract = (
  name: string,
  makeSubject: () => Promise<{
    repository: HostFeedbackRepository
    dispose?: () => Promise<void>
  }>,
): void => {
  describe(`HostFeedbackRepository contract: ${name}`, () => {
    let repository: HostFeedbackRepository
    let dispose: (() => Promise<void>) | undefined

    beforeEach(async () => {
      const subject = await makeSubject()
      repository = subject.repository
      dispose = subject.dispose
    })

    afterEach(async () => {
      await dispose?.()
    })

    it('stores a feedback and reads it back by id and by author', async () => {
      expect(await repository.insert(aFeedback())).toBe(true)

      expect(await repository.findById('fb-1')).toEqual(aFeedback())
      expect(await repository.findByUser(asUserId('user-1'))).toEqual(aFeedback())
      expect(await repository.findByUser(asUserId('user-2'))).toBeNull()
      expect(await repository.findById('nope')).toBeNull()
    })

    it('keeps one live feedback per account and refuses the second without storing it', async () => {
      await repository.insert(aFeedback())

      expect(await repository.insert(aFeedback({ id: 'fb-2', text: 'Autre' }))).toBe(false)

      expect(await repository.findById('fb-2')).toBeNull()
      expect(await repository.listByUser(asUserId('user-1'))).toHaveLength(1)
    })

    it('lets several traces, which have no author, live side by side', async () => {
      const trace = { userId: null, text: '', status: 'withdrawn' as const, publish: false }
      expect(await repository.insert(aFeedback({ id: 't1', ...trace }))).toBe(true)
      expect(await repository.insert(aFeedback({ id: 't2', ...trace }))).toBe(true)
    })

    it('updates what the author and the operator may change, and nothing else', async () => {
      await repository.insert(aFeedback())

      await repository.update(
        aFeedback({
          status: 'withdrawn',
          publish: false,
          signatureName: null,
          occasion: null,
          consentedAt: null,
          updatedAt: atPlus(5),
          rating: 1,
          text: 'Changed',
        }),
      )

      expect(await repository.findById('fb-1')).toEqual(
        aFeedback({
          status: 'withdrawn',
          publish: false,
          signatureName: null,
          occasion: null,
          consentedAt: null,
          updatedAt: atPlus(5),
          text: 'Changed',
        }),
      )
    })

    it('deletes a feedback', async () => {
      await repository.insert(aFeedback())

      await repository.delete('fb-1')

      expect(await repository.findById('fb-1')).toBeNull()
    })

    it('lists the feedback of a client, traces included, and of an account', async () => {
      await repository.insert(aFeedback())
      await repository.insert(
        aFeedback({ id: 'fb-2', userId: asUserId('user-2'), clientId: asClientId('client-2') }),
      )
      await repository.insert(aFeedback({ id: 't1', userId: null, status: 'withdrawn' }))

      expect((await repository.listByClient(asClientId('client-1'))).map((f) => f.id)).toEqual([
        'fb-1',
        't1',
      ])
      expect((await repository.listByUser(asUserId('user-2'))).map((f) => f.id)).toEqual(['fb-2'])
    })

    it('lists for the operator the traces first, then the newest first, within the limit', async () => {
      await repository.insert(aFeedback({ id: 'old', userId: asUserId('user-1'), createdAt: AT }))
      await repository.insert(
        aFeedback({ id: 'new', userId: asUserId('user-2'), createdAt: atPlus(10) }),
      )
      await repository.insert(
        aFeedback({ id: 'trace', userId: null, status: 'withdrawn', createdAt: atPlus(1) }),
      )

      expect((await repository.listForOperator(10)).map((row) => row.feedback.id)).toEqual([
        'trace',
        'new',
        'old',
      ])
      expect((await repository.listForOperator(2)).map((row) => row.feedback.id)).toEqual([
        'trace',
        'new',
      ])
    })

    it('has no names for a client and an evening that are gone', async () => {
      await repository.insert(aFeedback())

      const [row] = await repository.listForOperator(10)

      expect(row?.clientName).toBeNull()
      expect(row?.eventName).toBeNull()
    })

    it('has no names for a feedback whose client and evening are gone, through namesOf too', async () => {
      const feedback = aFeedback()
      await repository.insert(feedback)

      expect(await repository.namesOf(feedback)).toEqual({ clientName: null, eventName: null })
    })

    it('keeps the answer to the ask, and replaces it', async () => {
      const user = asUserId('user-1')
      expect(await repository.decisionOf(user)).toBeNull()

      await repository.saveDecision(user, {
        choice: 'later',
        eventId: asEventId('event-1'),
        decidedAt: AT,
      })
      await repository.saveDecision(user, {
        choice: 'never',
        eventId: asEventId('event-2'),
        decidedAt: atPlus(3),
      })

      expect(await repository.decisionOf(user)).toEqual({
        choice: 'never',
        eventId: 'event-2',
        decidedAt: atPlus(3),
      })
      expect(await repository.decisionOf(asUserId('user-2'))).toBeNull()
    })

    it('notes the mail once per account, ever', async () => {
      const user = asUserId('user-1')
      expect(await repository.wasMailed(user)).toBe(false)

      expect(await repository.markMailed(user, AT)).toBe(true)
      expect(await repository.markMailed(user, atPlus(1))).toBe(false)

      expect(await repository.wasMailed(user)).toBe(true)
      expect(await repository.wasMailed(asUserId('user-2'))).toBe(false)
    })
  })
}
