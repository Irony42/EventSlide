import { asClientId, asAccountTokenId, type ClientId } from '../../domain/shared/ids'
import { issueAccountToken, type AccountToken } from '../../domain/users/accountToken'
import { ok } from '../../domain/shared/result'
import type { ClientLocale } from '../../domain/clients/clientLocale'
import { EmailAddress } from '../../domain/users/emailAddress'
import { AT, aClient } from './builders'
import { CapturingLogger } from './capturingLogger'
import { FakeAccountTokenRepository } from './fakeAccountTokenRepository'
import { FakeAuditLog } from './fakeAuditLog'
import { FakeClientRepository } from './fakeClientRepository'
import { FakeClock } from './fakeClock'
import { FakeDiskSpaceChecker } from './fakeDiskSpaceChecker'
import { FakeEventRepository } from './fakeEventRepository'
import { FakeInvitationAcceptance } from './fakeInvitationAcceptance'
import { FakeMailer } from './fakeMailer'
import { FakeMembershipRepository } from './fakeMembershipRepository'
import { FakePasswordHasher } from './fakePasswordHasher'
import { FakeSecretTokens } from './fakeSecretTokens'
import { FakeUserRepository } from './fakeUserRepository'
import { FakeSignupRepository } from './fakeSignupRepository'
import { SequentialIdGenerator } from './sequentialIdGenerator'
import { makeAcceptInvitation } from '../usecases/auth/acceptInvitation'
import { makeIssueInvitation } from '../usecases/auth/issueInvitation'
import type { ProvisionClientOwner } from '../usecases/clients/provisionClientOwner'
import { makeSignupDiskGuardCheck } from '../usecases/signups/signupDiskGuardCheck'
import type { TermsOfUse } from '../../domain/legal/termsOfUse'
import { makeConfirmSignup } from '../usecases/signups/confirmSignup'
import { makeNotifySignupOperator } from '../usecases/signups/notifySignupOperator'
import { makePreviewSignupConfirmation } from '../usecases/signups/previewSignupConfirmation'
import { makeRequestSignup, type RequestSignupInput } from '../usecases/signups/requestSignup'
import type { SignupMode } from '../../domain/signups/signupMode'

export const PUBLIC_URL = 'https://photos.example.test'
export const ADDRESS = 'lea@example.test'
export const OPERATOR_ADDRESS = 'pierre@example.test'
/** The media root: where the disk guard keeps its headroom. */
export const MEDIA_DISK_PATH = '/data/media'
/** The database's directory: it only keeps the minimum free. */
export const DATABASE_DISK_PATH = '/data'

/** A form as a person fills it. */
export const aForm = (overrides: Partial<RequestSignupInput> = {}): RequestSignupInput => ({
  email: ADDRESS,
  clientName: 'Mariage de Lea et Hugo',
  locale: 'fr' as ClientLocale,
  website: '',
  ...overrides,
})

/** What a person types on the confirmation page (spec 37): a name and a password the policy accepts. */
export const CHOSEN = {
  displayName: 'Lea Martin',
  password: 'un-mot-de-passe-long-et-sur',
} as const
export const WELCOME_GUIDES_LINK = 'https://photos.example.test/guides'

/** The whole signup world over the fakes, built once per test. */
export const buildSignupScene = (
  options: {
    readonly mode?: SignupMode
    readonly maxPerDay?: number
    /** The terms this box asks for (G2-20). */
    readonly terms?: TermsOfUse
    /**
     * `SIGNUP_DISK_HEADROOM_CLIENTS`. **1 here**, not the box's 4: with the 1 GB minimum the threshold is then
     * 6 GB, under the fake disk's 10 GB, so a test that does not look at the disk opens its accounts.
     */
    readonly diskHeadroomClients?: number
  } = {},
) => {
  const mode = options.mode ?? 'open'
  const clock = new FakeClock(AT)
  const tokens = new FakeAccountTokenRepository()
  const signups = new FakeSignupRepository(tokens)
  const secrets = new FakeSecretTokens()
  const mailer = new FakeMailer()
  const ids = new SequentialIdGenerator()
  const logger = new CapturingLogger()
  const audit = new FakeAuditLog()
  const clients = new FakeClientRepository()
  const disk = new FakeDiskSpaceChecker()
  const users = new FakeUserRepository()
  const events = new FakeEventRepository()
  const memberships = new FakeMembershipRepository({ users })
  /** Every password the hasher was asked to hash: a held request must leave this empty. */
  const hashed: string[] = []
  const hasher = new FakePasswordHasher({
    produces: (password) => {
      hashed.push(password.value)
      return `hash:${password.value}`
    },
  })
  const operator = EmailAddress.create(OPERATOR_ADDRESS)
  if (!operator.ok) throw new Error('fixture')

  const notify = makeNotifySignupOperator({
    mailer,
    to: operator.value,
    publicUrl: PUBLIC_URL,
    clock,
    logger,
  })

  /** The calls `provisionClientOwner` received, and what it answers next (default: a client). */
  const provisioned: Parameters<ProvisionClientOwner>[0][] = []
  const provisioning: {
    next: Awaited<ReturnType<ProvisionClientOwner>> | 'throw' | 'throw-text' | 'link' | null
  } = {
    next: null,
  }
  let clientCount = 0
  const provisionClientOwner: ProvisionClientOwner = async (input) => {
    provisioned.push(input)
    const planned = provisioning.next
    provisioning.next = null
    if (planned === 'throw') throw new Error('storage failed')
    if (planned === 'throw-text') throw 'plain text'
    if (planned !== null && planned !== 'link') return planned
    clientCount += 1
    const clientId = asClientId(`client-${clientCount}`)
    signups.withClients(clientId)
    tokens.withClients(clientId)
    clients.seed(aClient({ id: clientId, name: input.clientName, locale: input.locale }))
    const invitationId = asAccountTokenId(`invitation-${clientCount}`)
    const minted = secrets.mint()
    await tokens.save({
      ...(await invitationRow(ids, minted.digest, input.ownerEmail, clientId, clock.now())),
      id: invitationId,
    })
    const base = { invitationId, expiresAt: new Date(clock.now().getTime() + 7 * 86_400_000) }
    return ok({
      clientId,
      invitation:
        planned === 'link'
          ? { ...base, delivery: 'link' as const, link: 'https://secret.example.test/invite' }
          : input.proof === 'signup'
            ? { ...base, delivery: 'proven' as const, token: minted.token }
            : { ...base, delivery: 'mail' as const },
    })
  }

  const welcomes: Promise<void>[] = []
  const acceptInvitation = makeAcceptInvitation({
    tokens,
    secrets,
    events,
    clients,
    memberships,
    users,
    hasher,
    acceptance: new FakeInvitationAcceptance({ tokens, users, memberships, clients, audit }),
    ids,
    clock,
    ...(options.terms === undefined ? {} : { terms: options.terms }),
    mailer,
    signupMode: mode,
    welcome: { contact: operator.value, guidesLink: WELCOME_GUIDES_LINK },
    logger,
    onWelcome: (settled) => welcomes.push(settled),
  })
  const issueInvitation = makeIssueInvitation({
    tokens,
    secrets,
    mailer,
    ids,
    clock,
    logger,
    publicUrl: PUBLIC_URL,
  })
  const diskGuard = makeSignupDiskGuardCheck({
    disk,
    mediaDiskPath: MEDIA_DISK_PATH,
    otherDiskPaths: [DATABASE_DISK_PATH],
    minFreeDiskBytes: 1_000_000_000,
    headroomClients: options.diskHeadroomClients ?? 1,
  })
  /** The collaborators `makeConfirmSignup` is given, for a test that builds its own with one of them changed. */
  const confirmDeps = {
    mode,
    signups,
    secrets,
    provisionClientOwner,
    acceptInvitation,
    issueInvitation,
    users,
    diskGuard,
    ...(options.terms === undefined ? {} : { terms: options.terms }),
    audit,
    notify,
    clock,
    logger,
  }

  const requestSignup = makeRequestSignup({
    mode,
    signups,
    secrets,
    mailer,
    ids,
    clock,
    logger,
    audit,
    publicUrl: PUBLIC_URL,
    maxPerDay: options.maxPerDay ?? 50,
  })
  const preview = makePreviewSignupConfirmation({
    mode,
    signups,
    secrets,
    diskGuard,
    ...(options.terms === undefined ? {} : { terms: options.terms }),
    clock,
  })
  const confirmNow = makeConfirmSignup(confirmDeps)

  /** Presses the button and waits for the notices behind it, as a test may and the route does not. */
  const confirm: typeof confirmNow = async (input) => {
    const result = await confirmNow(input)
    if (result.ok) await result.value.completion
    await Promise.all(welcomes)
    return result
  }

  /** Submits the form and waits for its completion, as a test may and the route does not. */
  const submit = async (input: RequestSignupInput = aForm()) => {
    const result = await requestSignup(input)
    if (result.ok) await result.value.completion
    return result
  }

  /** The token in the last confirmation mail's link. */
  const lastToken = (): string => {
    const mail = mailer.sent[mailer.sent.length - 1]
    const match = mail?.text.match(/\/signup\/confirm\/([^?\s]+)/)
    if (match?.[1] === undefined) throw new Error('no confirmation link in the last mail')
    return decodeURIComponent(match[1])
  }

  return {
    clock,
    tokens,
    ids,
    signups,
    secrets,
    mailer,
    logger,
    audit,
    clients,
    disk,
    users,
    hasher,
    hashed,
    memberships,
    confirmDeps,
    notify,
    provisioned,
    provisioning,
    provisionClientOwner,
    requestSignup,
    preview,
    confirm,
    confirmNow,
    submit,
    lastToken,
  }
}

/** An invitation row to satisfy `finalize`'s foreign key. */
const invitationRow = async (
  ids: SequentialIdGenerator,
  tokenDigest: string,
  email: string,
  clientId: ClientId,
  now: Date,
): Promise<AccountToken> => {
  const address = EmailAddress.create(email)
  if (!address.ok) throw new Error('fixture')
  const issued = issueAccountToken(
    {
      purpose: 'invitation',
      tokenDigest,
      email: address.value,
      userId: null,
      clientId,
      clientRole: 'owner',
      delivery: 'mail',
      createdBy: null,
    },
    ids.accountTokenId(),
    now,
  )
  if (!issued.ok) throw new Error('fixture')
  return issued.value
}
