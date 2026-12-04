import { describe, expect, it } from 'vitest'
import { asClientId, asUserId } from '../../../domain/shared/ids'
import {
  CLIENT,
  HOST,
  OTHER_HOST,
  aStoredFeedback,
  feedbackScene,
  recordingNotice,
} from '../../testing/feedbackScene'
import { makeFeedbackErasure } from './feedbackErasure'

/**
 * The withdrawal rule applied to an account (`deleteAccount`, `finalizeOffboardedClients`) and to a client (`eraseClient`):
 * a feedback that cannot be on the site goes, one that may be leaves a trace with no author, text or signature, and the
 * operator is told of those only.
 */

const world = async () => {
  const { feedback, clock } = feedbackScene()
  const told = recordingNotice()
  await feedback.insert(aStoredFeedback({ id: 'mine', status: 'published' }))
  await feedback.insert(
    aStoredFeedback({
      id: 'theirs',
      userId: OTHER_HOST,
      status: 'new',
      publish: false,
      signatureName: null,
      occasion: null,
    }),
  )
  await feedback.insert(
    aStoredFeedback({
      id: 'elsewhere',
      userId: asUserId('user-third'),
      clientId: asClientId('client-2'),
      status: 'published',
    }),
  )
  await feedback.insert(
    aStoredFeedback({ id: 'trace', userId: null, status: 'withdrawn', text: '' }),
  )
  return { feedback, told, erasure: makeFeedbackErasure({ feedback, notice: told.notice, clock }) }
}

describe('feedback erasure', () => {
  it("of an account: empties its published feedback, tells the operator, and touches nobody else's", async () => {
    const { erasure, feedback, told } = await world()

    expect(await erasure.forUser(HOST)).toBe(1)

    const byId = Object.fromEntries(feedback.all().map((row) => [row.id, row]))
    expect(byId['mine']).toMatchObject({
      userId: null,
      text: '',
      status: 'withdrawn',
      signatureName: null,
    })
    expect(byId['theirs']?.userId).toBe(OTHER_HOST)
    expect(told.withdrawn).toEqual(['mine'])
  })

  it('of an account: tells nobody about a feedback whose publication was already taken back', async () => {
    const { erasure, feedback, told } = await world()
    await feedback.update(aStoredFeedback({ id: 'mine', status: 'withdrawn', publish: false }))

    await erasure.forUser(HOST)

    expect(told.withdrawn).toEqual([])
    expect(feedback.all().find((row) => row.id === 'mine')).toMatchObject({
      userId: null,
      text: '',
    })
  })

  it('of an account that holds nothing: does nothing', async () => {
    const { erasure } = await world()

    expect(await erasure.forUser(asUserId('user-nobody'))).toBe(0)
  })

  it('of a client: deletes what cannot be on the site, empties the rest, and leaves traces and other clients alone', async () => {
    const { erasure, feedback, told } = await world()

    expect(await erasure.forClient(CLIENT)).toBe(2)

    const byId = Object.fromEntries(feedback.all().map((row) => [row.id, row]))
    expect(byId['theirs']).toBeUndefined()
    expect(byId['mine']).toMatchObject({ userId: null, text: '', status: 'withdrawn' })
    expect(byId['trace']).toBeDefined()
    expect(byId['elsewhere']?.text).toBe('Une belle soirée')
    expect(told.withdrawn).toEqual(['mine'])
  })
})
