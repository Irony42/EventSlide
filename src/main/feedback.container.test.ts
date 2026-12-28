import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { aFeedback } from '../application/testing/contracts/hostFeedbackRepositoryContract'
import { aClient, aUser } from '../application/testing/builders'
import { SqliteClientRepository } from '../infrastructure/db/sqliteClientRepository'
import { SqliteUserRepository } from '../infrastructure/db/sqliteUserRepository'
import { asClientId, asUserId } from '../domain/shared/ids'
import { loadConfig } from '../infrastructure/config/env'
import { SqliteHostFeedbackRepository } from '../infrastructure/db/sqliteHostFeedbackRepository'
import { parseMessage, startSmtpSink, type SmtpSink } from '../infrastructure/mail/testing/smtpSink'
import type * as SmtpMailer from '../infrastructure/mail/smtpMailer'
import { createContainer, type Container } from './container'

/**
 * **The hosts' feedback through the real composition root** (spec 43): the erasure rule is applied by the paths that delete an
 * account's feedback or a client (and the operator is told of a published one), and the ask sweep is the one the retention
 * follow-up calls. What a unit test cannot say: that the box wires them at all.
 */

const OWNER = 'hote@example.test'
const OPERATOR_MAIL = 'pierre@example.test'
const CUSTOMER = '22222222-2222-4222-8222-222222222222'
const CLIENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const PASSWORD = 'un-mot-de-passe-solide'

/**
 * Every call of the box's mailer, noted as it is made: a second notice shows here even when
 * nobody awaits it, which the relay alone could only tell after a wait.
 */
const sends = vi.hoisted((): string[] => [])
vi.mock('../infrastructure/mail/smtpMailer', async (importOriginal) => {
  const real = await importOriginal<typeof SmtpMailer>()
  return {
    ...real,
    createSmtpMailer: (...args: Parameters<typeof real.createSmtpMailer>) => {
      const mailer = real.createSmtpMailer(...args)
      return {
        ...mailer,
        send: (mail: Parameters<typeof mailer.send>[0]) => {
          sends.push(mail.subject)
          return mailer.send(mail)
        },
      }
    },
  }
})

let workDir: string | null = null
let container: Container | null = null
let relay: SmtpSink | null = null

afterEach(async () => {
  await container?.dispose()
  await relay?.close()
  container = null
  relay = null
  sends.length = 0
  if (workDir !== null) await rm(workDir, { recursive: true, force: true, maxRetries: 5 })
  workDir = null
})

const boot = async (extra: Record<string, string> = {}) => {
  relay = await startSmtpSink()
  workDir = await mkdtemp(join(tmpdir(), 'eventslide-feedback-'))
  const booted = await createContainer(
    loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      DATABASE_PATH: join(workDir, 'eventslide.sqlite'),
      MEDIA_ROOT: join(workDir, 'media'),
      FFMPEG_PATH: join(workDir, 'no-ffmpeg-here'),
      FFPROBE_PATH: join(workDir, 'no-ffprobe-here'),
      SMTP_URL: `smtp://127.0.0.1:${relay.port}`,
      MAIL_FROM: 'no-reply@photos.example.org',
      PUBLIC_URL: 'https://photos.example.org',
      BOOTSTRAP_OWNER_EMAIL: OWNER,
      BOOTSTRAP_OWNER_PASSWORD: PASSWORD,
      SITE_ADMIN: 'on',
      HOST_FEEDBACK: 'on',
      HOST_FEEDBACK_SITE: 'eventslide.fr',
      FEEDBACK_NOTIFY_EMAIL: OPERATOR_MAIL,
      ...extra,
    }),
  )
  container = booted
  const operator = booted.db
    .prepare<[string], { readonly id: string }>('SELECT id FROM users WHERE email = ?')
    .get(OWNER)
  if (operator === undefined) throw new Error('fixture: no bootstrap account')
  booted.db.prepare('UPDATE users SET must_change_password = 0').run()
  // A client of its own, with one owner who belongs to nothing else: the author of the feedback.
  const ownerId = asUserId(CUSTOMER)
  const clientId = asClientId(CLIENT)
  await new SqliteUserRepository(booted.db).save(
    aUser({ id: CUSTOMER, email: 'client@example.test' }),
  )
  const clients = new SqliteClientRepository(booted.db)
  await clients.save(aClient({ id: CLIENT }))
  await clients.grantMember({ clientId, userId: ownerId, role: 'owner', grantedAt: new Date() })
  return {
    booted,
    ownerId,
    clientId,
    operatorId: asUserId(operator.id),
    feedback: new SqliteHostFeedbackRepository(booted.db),
  }
}

const mails = () =>
  (relay?.messages ?? []).map((message) => ({
    to: message.envelopeTo,
    subject: parseMessage(message.raw).subject ?? '',
  }))

describe('createContainer: the hosts feedback (spec 43)', () => {
  it('deletes a feedback never published, and leaves a trace of a published one that tells the operator', async () => {
    const { booted, ownerId, clientId, feedback } = await boot()
    await feedback.insert(
      aFeedback({ id: 'fb-pub', userId: ownerId, clientId, status: 'published' }),
    )

    const result = await booted.usecases.deleteMyFeedback({ userId: ownerId })

    expect(result.ok).toBe(true)
    expect(await feedback.findById('fb-pub')).toMatchObject({
      userId: null,
      text: '',
      status: 'withdrawn',
    })
    expect(sends).toEqual([expect.stringContaining('Avis retiré')])
    await vi.waitFor(() =>
      expect(mails()).toEqual([
        { to: [OPERATOR_MAIL], subject: expect.stringContaining('Avis retiré') },
      ]),
    )
  })

  it('applies the same rule to the feedback of a client that is erased at once', async () => {
    const { booted, ownerId, clientId, operatorId, feedback } = await boot()
    await feedback.insert(
      aFeedback({
        id: 'fb-new',
        userId: ownerId,
        clientId,
        status: 'new',
        publish: false,
        signatureName: null,
        occasion: null,
      }),
    )

    const erased = await booted.usecases.eraseClient({
      clientId,
      actor: { kind: 'operator', userId: operatorId },
      notifyHost: false,
    })

    expect(erased.ok).toBe(true)
    expect(await feedback.findById('fb-new')).toBeNull()
  })

  it('carries the ask sweep: with no finished evening it writes to nobody', async () => {
    const { booted } = await boot()

    expect(await booted.usecases.sweepFeedbackAsks()).toMatchObject({ noticed: 0, sent: 0 })
  })

  it('sends nothing and notes nothing while HOST_FEEDBACK is off', async () => {
    const { booted } = await boot({ HOST_FEEDBACK: 'off', HOST_FEEDBACK_SITE: '' })

    expect(await booted.usecases.sweepFeedbackAsks()).toMatchObject({ noticed: 0, sent: 0 })
    expect(await booted.usecases.getMyFeedback({ userId: asUserId('anyone') })).toEqual({
      enabled: false,
      site: null,
      ask: null,
      feedback: null,
    })
  })
})
