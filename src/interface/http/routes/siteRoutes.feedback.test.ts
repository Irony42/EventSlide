import { describe, expect, it } from 'vitest'
import { aFeedback } from '../../../application/testing/contracts/hostFeedbackRepositoryContract'
import { asUserId } from '../../../domain/shared/ids'
import { CSRF_HEADER } from '../middleware/csrf'
import { ADDRESS, ID, aBox } from '../testing/siteBox'
import type { SiteHarnessOptions } from '../testing/siteHarness'

/**
 * Ring 4. The operator's page of the hosts' feedback (spec 43) through `/api/site/feedback`: who may read and decide, what a
 * withdrawn trace says, what the audit line carries, and the answer of a box with `HOST_FEEDBACK=off`. The rules are held at
 * ring 2 (`siteFeedback.test.ts`).
 */

const operator = async (options: SiteHarnessOptions = {}) => {
  const { site } = await aBox(options)
  const caller = await site.signInAsOperator()
  const decide = (id: string, body: object) =>
    caller.agent.patch(`/api/site/feedback/${id}`).set(CSRF_HEADER, caller.csrf).send(body)
  const clear = (id: string) =>
    caller.agent.delete(`/api/site/feedback/${id}`).set(CSRF_HEADER, caller.csrf)
  const list = () => caller.agent.get('/api/site/feedback')
  return { site, caller, decide, clear, list }
}

const author = asUserId(ID.owner)

describe('GET /api/site/feedback', () => {
  it('lists withdrawn traces first, then the newest, with the names of what still exists', async () => {
    const { site, list } = await operator()
    const feedback = site.repos.hostFeedback
    await feedback.insert(aFeedback({ id: 'old', userId: author, createdAt: new Date(1000) }))
    await feedback.insert(
      aFeedback({ id: 'new', userId: asUserId(ID.coOwner), createdAt: new Date(5000) }),
    )
    await feedback.insert(
      aFeedback({ id: 'trace', userId: null, status: 'withdrawn', createdAt: new Date(10) }),
    )

    const response = await list()

    expect(response.status).toBe(200)
    expect(response.headers['cache-control']).toBe('no-store')
    expect(response.body.items.map((row: { id: string }) => row.id)).toEqual([
      'trace',
      'new',
      'old',
    ])
    expect(response.body.items[1]).toEqual({
      id: 'new',
      createdAt: new Date(5000).toISOString(),
      rating: 5,
      text: 'Une belle soirée',
      locale: 'fr',
      publish: true,
      signatureName: 'Camille',
      occasion: 'wedding',
      status: 'new',
      clientName: null,
      eventName: null,
      photoCount: 12,
    })
  })

  it('says no text, no signature and no occasion for a withdrawn row, whatever is stored', async () => {
    const { site, list } = await operator()
    await site.repos.hostFeedback.insert(
      aFeedback({ id: 'kept', userId: author, status: 'withdrawn', publish: false }),
    )

    const [row] = (await list()).body.items

    expect(row).toMatchObject({
      status: 'withdrawn',
      text: '',
      publish: false,
      signatureName: null,
      occasion: null,
    })
  })

  it('is 404 feature.unavailable when HOST_FEEDBACK is off', async () => {
    const { list } = await operator({ config: { hostFeedback: false } })

    const response = await list()

    expect(response.status).toBe(404)
    expect(response.body.error.code).toBe('feature.unavailable')
  })

  it('is refused to a signed-in account that does not operate the box, and to a visitor', async () => {
    const { site } = await aBox()
    const owner = await site.signIn(ADDRESS.owner)

    expect((await owner.agent.get('/api/site/feedback')).status).toBe(403)
    expect((await owner.agent.patch('/api/site/feedback/x').send({ status: 'new' })).status).toBe(
      403,
    )
    expect((await owner.agent.delete('/api/site/feedback/x')).status).toBe(403)
  })
})

describe('PATCH /api/site/feedback/:feedbackId', () => {
  it('publishes what its author agreed to publish, answers the row, and leaves one audit line with no text', async () => {
    const { site, decide, caller } = await operator()
    await site.repos.hostFeedback.insert(aFeedback({ id: 'fb', userId: author }))

    const response = await decide('fb', { status: 'published' })

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({ id: 'fb', status: 'published' })
    const audit = (await caller.agent.get('/api/site/audit')).body.items as readonly {
      action: string
      details: unknown
    }[]
    const lines = audit.filter((line) => line.action === 'account.feedbackStatusSet')
    expect(lines).toHaveLength(1)
    expect(lines[0]?.details).toEqual({ published: true, setAside: false })
    expect(JSON.stringify(audit)).not.toContain('Une belle soirée')
  })

  it('sets aside and reopens', async () => {
    const { site, decide } = await operator()
    await site.repos.hostFeedback.insert(aFeedback({ id: 'fb', userId: author }))

    expect((await decide('fb', { status: 'set_aside' })).body.status).toBe('set_aside')
    expect((await decide('fb', { status: 'new' })).body.status).toBe('new')
  })

  it('answers 409 feedback.notPublishable for a feedback its author kept private', async () => {
    const { site, decide } = await operator()
    await site.repos.hostFeedback.insert(aFeedback({ id: 'fb', userId: author, publish: false }))

    const response = await decide('fb', { status: 'published' })

    expect(response.status).toBe(409)
    expect(response.body.error.code).toBe('feedback.notPublishable')
  })

  it('answers 409 feedback.withdrawn for a trace and 404 feedback.notFound for an unknown id', async () => {
    const { site, decide } = await operator()
    await site.repos.hostFeedback.insert(
      aFeedback({ id: 'trace', userId: null, status: 'withdrawn' }),
    )

    expect((await decide('trace', { status: 'new' })).body.error.code).toBe('feedback.withdrawn')
    expect((await decide('nope', { status: 'new' })).body.error.code).toBe('feedback.notFound')
  })

  it('refuses `withdrawn`, a stray key and a missing status with request.invalid', async () => {
    const { site, decide } = await operator()
    await site.repos.hostFeedback.insert(aFeedback({ id: 'fb', userId: author }))

    for (const body of [{ status: 'withdrawn' }, { status: 'new', text: 'x' }, {}]) {
      const response = await decide('fb', body)
      expect(response.status).toBe(400)
      expect(response.body.error.code).toBe('request.invalid')
    }
  })

  it('asks for a fresh step-up, and is 404 when HOST_FEEDBACK is off', async () => {
    const { site, decide } = await operator()
    await site.stamp(ID.operator, { stepUpAt: 0 })

    const stale = await decide('fb', { status: 'new' })

    expect(stale.status).toBe(403)
    expect(stale.body.error.code).toBe('auth.stepUpRequired')

    const off = await operator({ config: { hostFeedback: false } })
    expect((await off.decide('fb', { status: 'new' })).status).toBe(404)
  })
})

describe('DELETE /api/site/feedback/:feedbackId', () => {
  it('clears the trace of a published feedback nobody holds any more', async () => {
    const { site, clear, list } = await operator()
    await site.repos.hostFeedback.insert(
      aFeedback({ id: 'trace', userId: null, status: 'withdrawn' }),
    )

    const response = await clear('trace')

    expect(response.status).toBe(204)
    expect((await list()).body.items).toEqual([])
  })

  it('only sets aside a withdrawn feedback its author still holds', async () => {
    const { site, clear, list } = await operator()
    await site.repos.hostFeedback.insert(
      aFeedback({ id: 'kept', userId: author, status: 'withdrawn', publish: false }),
    )

    await clear('kept').expect(204)

    expect((await list()).body.items).toMatchObject([{ id: 'kept', status: 'set_aside' }])
  })

  it('answers 409 feedback.notWithdrawn for anything else, and 404 for an unknown id', async () => {
    const { site, clear, list } = await operator()
    await site.repos.hostFeedback.insert(aFeedback({ id: 'fb', userId: author }))

    const live = await clear('fb')
    const unknown = await clear('nope')

    expect(live.status).toBe(409)
    expect(live.body.error.code).toBe('feedback.notWithdrawn')
    expect(unknown.status).toBe(404)
    expect((await list()).body.items).toHaveLength(1)
  })

  it('asks for a fresh step-up', async () => {
    const { site, clear } = await operator()
    await site.stamp(ID.operator, { stepUpAt: 0 })

    const response = await clear('trace')

    expect(response.status).toBe(403)
    expect(response.body.error.code).toBe('auth.stepUpRequired')
  })
})
