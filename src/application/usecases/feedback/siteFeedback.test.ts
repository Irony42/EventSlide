import { describe, expect, it } from 'vitest'
import { asUserId } from '../../../domain/shared/ids'
import { FakeAuditLog } from '../../testing/fakeAuditLog'
import { HOST, aStoredFeedback, feedbackScene } from '../../testing/feedbackScene'
import {
  SITE_FEEDBACK_LIMIT,
  makeDeleteSiteFeedback,
  makeListSiteFeedback,
  makeSetSiteFeedbackStatus,
} from './siteFeedback'

const OPERATOR = asUserId('user-operator')

const world = () => {
  const { feedback, clock } = feedbackScene()
  const audit = new FakeAuditLog().withAccounts(OPERATOR)
  return {
    feedback,
    audit,
    list: makeListSiteFeedback({ feedback }),
    setStatus: makeSetSiteFeedbackStatus({ feedback, audit, clock }),
    remove: makeDeleteSiteFeedback({ feedback, clock }),
  }
}

describe('listSiteFeedback', () => {
  it('lists at most 200 rows, with the names of what still exists', async () => {
    const { list, feedback } = world()
    feedback.nameClient(aStoredFeedback().clientId, 'Studio Léa')
    await feedback.insert(aStoredFeedback())

    const rows = await list()

    expect(SITE_FEEDBACK_LIMIT).toBe(200)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual(expect.objectContaining({ clientName: 'Studio Léa' }))
  })
})

describe('setSiteFeedbackStatus', () => {
  it('publishes a feedback whose author agreed, and leaves one audit line without its text', async () => {
    const { setStatus, feedback, audit } = world()
    await feedback.insert(aStoredFeedback())

    const result = await setStatus({
      id: 'host-feedback-1',
      status: 'published',
      operatorId: OPERATOR,
    })

    expect(result.ok && result.value.feedback.status).toBe('published')
    expect((await feedback.findById('host-feedback-1'))?.status).toBe('published')
    expect(audit.all()).toEqual([
      expect.objectContaining({
        action: 'account.feedbackStatusSet',
        details: { published: true, setAside: false },
      }),
    ])
    expect(JSON.stringify(audit.all())).not.toContain('belle soirée')
  })

  it('sets aside, then reopens, and says which in the audit line', async () => {
    const { setStatus, feedback, audit } = world()
    await feedback.insert(aStoredFeedback())

    await setStatus({ id: 'host-feedback-1', status: 'set_aside', operatorId: OPERATOR })
    await setStatus({ id: 'host-feedback-1', status: 'new', operatorId: OPERATOR })

    expect(audit.all().map((line) => line.details)).toEqual([
      { published: false, setAside: true },
      { published: false, setAside: false },
    ])
  })

  it('refuses to publish what its author did not agree to publish, and writes nothing', async () => {
    const { setStatus, feedback, audit } = world()
    await feedback.insert(aStoredFeedback({ publish: false }))

    const result = await setStatus({
      id: 'host-feedback-1',
      status: 'published',
      operatorId: OPERATOR,
    })

    expect(!result.ok && result.error.code).toBe('feedback.notPublishable')
    expect((await feedback.findById('host-feedback-1'))?.status).toBe('new')
    expect(audit.all()).toEqual([])
  })

  it('refuses to change a trace', async () => {
    const { setStatus, feedback } = world()
    await feedback.insert(aStoredFeedback({ status: 'withdrawn', userId: null }))

    const result = await setStatus({ id: 'host-feedback-1', status: 'new', operatorId: OPERATOR })

    expect(!result.ok && result.error.code).toBe('feedback.withdrawn')
  })

  it('answers feedback.notFound for an unknown id', async () => {
    const { setStatus } = world()

    const result = await setStatus({ id: 'nope', status: 'new', operatorId: OPERATOR })

    expect(!result.ok && result.error.code).toBe('feedback.notFound')
  })

  it('refuses an actor the log would refuse, and changes nothing', async () => {
    const { setStatus, feedback } = world()
    await feedback.insert(aStoredFeedback())

    const result = await setStatus({
      id: 'host-feedback-1',
      status: 'published',
      operatorId: asUserId('bad id!'),
    })

    expect(result.ok).toBe(false)
    expect((await feedback.findById('host-feedback-1'))?.status).toBe('new')
  })
})

describe('deleteSiteFeedback', () => {
  it('deletes a trace nobody holds', async () => {
    const { remove, feedback } = world()
    await feedback.insert(aStoredFeedback({ status: 'withdrawn', userId: null }))

    expect(await remove({ id: 'host-feedback-1' })).toEqual({ ok: true, value: undefined })

    expect(feedback.all()).toEqual([])
  })

  it('only sets aside a withdrawn feedback its author still holds', async () => {
    const { remove, feedback } = world()
    await feedback.insert(aStoredFeedback({ status: 'withdrawn', userId: HOST, publish: false }))

    await remove({ id: 'host-feedback-1' })

    expect(feedback.all()).toEqual([expect.objectContaining({ status: 'set_aside', userId: HOST })])
  })

  it('refuses anything that is not a trace with feedback.notWithdrawn', async () => {
    const { remove, feedback } = world()
    await feedback.insert(aStoredFeedback({ status: 'published' }))

    const result = await remove({ id: 'host-feedback-1' })

    expect(!result.ok && result.error.code).toBe('feedback.notWithdrawn')
    expect(feedback.all()).toHaveLength(1)
  })

  it('answers feedback.notFound for an unknown id', async () => {
    const { remove } = world()

    const result = await remove({ id: 'nope' })

    expect(!result.ok && result.error.code).toBe('feedback.notFound')
  })
})
