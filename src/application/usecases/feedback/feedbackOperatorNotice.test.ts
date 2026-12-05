import { describe, expect, it } from 'vitest'
import { asClientId } from '../../../domain/shared/ids'
import { EmailAddress } from '../../../domain/users/emailAddress'
import { aClient } from '../../testing/builders'
import { CapturingLogger } from '../../testing/capturingLogger'
import { FakeClientRepository } from '../../testing/fakeClientRepository'
import { FakeMailer } from '../../testing/fakeMailer'
import { aStoredFeedback } from '../../testing/feedbackScene'
import { makeFeedbackOperatorNotice } from './feedbackOperatorNotice'

const TO = (() => {
  const made = EmailAddress.create('pierre@example.test')
  if (!made.ok) throw new Error('bad address')
  return made.value
})()

const build = (options: { to?: EmailAddress | null; canDeliver?: boolean } = {}) => {
  const mailer = new FakeMailer()
  const logger = new CapturingLogger()
  const clients = new FakeClientRepository().seed(aClient({ id: 'client-1', name: 'Studio Léa' }))
  const mailerView =
    options.canDeliver === false ? { canDeliver: false, send: mailer.send.bind(mailer) } : mailer
  const notice = makeFeedbackOperatorNotice({
    mailer: mailerView,
    to: options.to === undefined ? TO : options.to,
    clients,
    publicUrl: 'https://photos.example.test',
    logger,
  })
  return { notice, mailer, logger, clients }
}

describe('feedback operator notice', () => {
  it('tells the operator of a new feedback, with the client and the console link', async () => {
    const { notice, mailer } = build()

    await notice.received(aStoredFeedback())

    expect(mailer.sent).toHaveLength(1)
    expect(mailer.sent[0]?.to).toBe('pierre@example.test')
    expect(mailer.sent[0]?.text).toContain('Client : Studio Léa')
    expect(mailer.sent[0]?.text).toContain('https://photos.example.test/admin/site/feedback')
  })

  it('tells the operator of a published feedback taken back, with its id', async () => {
    const { notice, mailer } = build()

    await notice.withdrawn('host-feedback-7')

    expect(mailer.sent[0]?.subject).toBe('Avis retiré, à enlever du site')
    expect(mailer.sent[0]?.text).toContain('host-feedback-7')
  })

  it('writes the mail without the client name when it cannot be read', async () => {
    const { notice, mailer, clients } = build()
    clients.findById = async () => {
      throw new Error('disk')
    }

    await notice.received(aStoredFeedback())

    expect(mailer.sent[0]?.text).toContain('Client : -')
  })

  it('writes the mail without the client name when the client is gone', async () => {
    const { notice, mailer } = build()

    await notice.received(aStoredFeedback({ clientId: asClientId('gone') }))

    expect(mailer.sent[0]?.text).toContain('Client : -')
  })

  it('names a failure that is not an Error as unknown', async () => {
    const { notice, mailer, logger } = build()
    mailer.send = async () => {
      throw 'boom'
    }

    await notice.withdrawn('x')

    expect(logger.find('a feedback notice failed')?.context).toEqual({ error: 'unknown' })
  })

  it('says nothing without an address, or on a box that cannot mail', async () => {
    const nobody = build({ to: null })
    const noRelay = build({ canDeliver: false })

    await nobody.notice.received(aStoredFeedback())
    await noRelay.notice.withdrawn('x')

    expect(nobody.mailer.sent).toEqual([])
    expect(noRelay.mailer.sent).toEqual([])
  })

  it('logs a refusal of the relay by its code, and never throws', async () => {
    const { notice, mailer, logger } = build()
    mailer.failNextWith('rejected')

    await expect(notice.withdrawn('x')).resolves.toBeUndefined()

    expect(logger.find('a feedback notice was not sent')?.context).toEqual({
      code: expect.any(String),
    })
  })

  it('logs a failure that is not a refusal, and never throws', async () => {
    const { notice, mailer, logger } = build()
    mailer.send = async () => {
      throw new Error('boom')
    }

    await expect(notice.withdrawn('x')).resolves.toBeUndefined()

    expect(logger.find('a feedback notice failed')?.context).toEqual({ error: 'Error' })
  })
})
