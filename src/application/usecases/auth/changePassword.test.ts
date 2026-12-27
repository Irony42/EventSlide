import { beforeEach, describe, expect, it } from 'vitest'
import { asUserId } from '../../../domain/shared/ids'
import type { PasswordHash } from '../../../domain/users/user'
import { AT, aUser, anAccountToken } from '../../testing/builders'
import { FakeAccountTokenRepository } from '../../testing/fakeAccountTokenRepository'
import { subscribedBrowsers } from '../../testing/subscribedBrowsers'
import { FakeClock } from '../../testing/fakeClock'
import { FakeUserRepository } from '../../testing/fakeUserRepository'
import { makeChangePassword, type ChangePasswordInput } from './changePassword'
import { FakePasswordHasher } from '../../testing/fakePasswordHasher'

/** The plaintext behind `aUser()`'s default hash, so a fixture and a change agree. */
const CURRENT = 'un-mot-de-passe-solide'
const NEW = 'une-phrase-de-passe-neuve'

const hashOf = (plaintext: string): PasswordHash => `hash:${plaintext}`

describe('changePassword', () => {
  let users: FakeUserRepository
  let hasher: FakePasswordHasher
  let clock: FakeClock
  let tokens: FakeAccountTokenRepository
  let browsers: Awaited<ReturnType<typeof subscribedBrowsers>>

  const change = (overrides: Partial<ChangePasswordInput> = {}) =>
    makeChangePassword({ users, hasher, clock, tokens, pushSubscriptions: browsers.repo })({
      userId: asUserId('user-1'),
      currentPassword: CURRENT,
      newPassword: NEW,
      ...overrides,
    })

  const stored = () => users.findById(asUserId('user-1'))

  const resetLink = async () => {
    const link = anAccountToken({ id: 'tok-1', email: (await stored())!.email.value })
    await tokens.save(link)
    return () => tokens.findUsable(link.tokenDigest, 'passwordReset', clock.now())
  }

  beforeEach(async () => {
    users = new FakeUserRepository()
    hasher = new FakePasswordHasher()
    clock = new FakeClock(AT)
    users.seed(aUser({ id: 'user-1' }))
    tokens = new FakeAccountTokenRepository().withAccounts(asUserId('user-1'))
    browsers = await subscribedBrowsers()
  })

  it('ends the reset links the account had waiting', async () => {
    const usable = await resetLink()

    await change()

    expect(await usable()).toBeNull()
  })

  it('forgets the browsers that were told about the account’s events, and nobody else’s', async () => {
    await change()

    expect(await browsers.remaining()).toEqual(['s-3'])
  })

  it('keeps the reset links and the browsers when the change is refused', async () => {
    const usable = await resetLink()
    await change({ currentPassword: 'pas-le-bon-mot-de-passe' })

    expect(await usable()).not.toBeNull()
    expect(await browsers.remaining()).toHaveLength(3)
  })

  it('replaces the stored hash for a caller who proves the current password', async () => {
    const result = await change()

    expect(result.ok).toBe(true)
    expect((await stored())?.passwordHash).toBe(hashOf(NEW))
  })

  it('ends every session issued before the change, by raising the credentials epoch', async () => {
    clock.advance(60_000)

    await change()

    const state = await users.authStateFor(asUserId('user-1'))
    expect(state.credentialsChangedAt?.toISOString()).toBe(clock.now().toISOString())
  })

  it('leaves the epoch alone when the change is refused, so a wrong guess signs nobody out', async () => {
    await change({ currentPassword: 'pas-le-bon-mot-de-passe' })
    await change({ newPassword: 'court' })
    await change({ newPassword: CURRENT })

    expect((await users.authStateFor(asUserId('user-1'))).credentialsChangedAt).toBeNull()
  })

  it('clears the forced change once the invitee has chosen their own password', async () => {
    users.seed(aUser({ id: 'user-1', mustChangePassword: true }))

    await change()

    expect((await stored())?.mustChangePassword).toBe(false)
  })

  it('refuses an account that no longer exists', async () => {
    const result = await change({ userId: asUserId('user-supprime') })

    expect(!result.ok && result.error.code).toBe('user.notFound')
  })

  it('refuses a wrong current password and leaves the stored hash alone', async () => {
    const result = await change({ currentPassword: 'un-autre-mot-de-passe' })

    expect(!result.ok && result.error.code).toBe('auth.invalidCredentials')
    expect((await stored())?.passwordHash).toBe(hashOf(CURRENT))
  })

  it('refuses a new password below the password policy', async () => {
    const result = await change({ newPassword: 'court' })

    expect(!result.ok && result.error.code).toBe('password.tooShort')
  })

  it('refuses a new password that is only the account name', async () => {
    users.seed(aUser({ id: 'user-1', displayName: 'Camille Bonnet' }))

    const result = await change({ newPassword: 'Camille Bonnet' })

    expect(!result.ok && result.error.code).toBe('password.sameAsName')
  })

  it('refuses the password already on the account', async () => {
    const result = await change({ newPassword: CURRENT })

    expect(!result.ok && result.error.code).toBe('password.unchanged')
    expect((await stored())?.passwordHash).toBe(hashOf(CURRENT))
  })

  it('reports failure when the hasher returns the hash already on file', async () => {
    hasher = new FakePasswordHasher({ produces: () => hashOf(CURRENT) })

    const result = await change()

    expect(!result.ok && result.error.code).toBe('user.passwordUnchanged')
    expect((await stored())?.passwordHash).toBe(hashOf(CURRENT))
  })

  // ------------------------------------------------- what finished meanwhile --

  /** Runs the change with `meanwhile` happening while the new hash is being computed. */
  const changeWhileHashing = (meanwhile: () => Promise<void>) => {
    hasher = new FakePasswordHasher({ whileHashing: meanwhile })
    return change()
  }

  it('does not re-enable an account disabled while the new hash was being computed', async () => {
    const result = await changeWhileHashing(async () => {
      const row = await stored()
      if (row === null) throw new Error('fixture missing')
      await users.save(row.disable(clock.now()))
    })

    expect(!result.ok && result.error.code).toBe('auth.invalidCredentials')
    const after = await stored()
    expect(after?.isDisabled()).toBe(true)
    expect(after?.passwordHash).toBe(hashOf(CURRENT))
  })

  it('does not overwrite a password reset that finished meanwhile', async () => {
    const result = await changeWhileHashing(async () => {
      await users.replacePasswordHash(
        asUserId('user-1'),
        hashOf(CURRENT),
        hashOf('le-mot-de-passe-de-la-reinitialisation'),
        clock.now(),
      )
    })

    expect(!result.ok && result.error.code).toBe('auth.invalidCredentials')
    expect((await stored())?.passwordHash).toBe(hashOf('le-mot-de-passe-de-la-reinitialisation'))
    // A change that wrote nothing ends nothing else either.
    expect(await browsers.remaining()).toHaveLength(3)
  })

  it('raises the epoch to the instant after the hashing, so a session issued meanwhile does not survive', async () => {
    await changeWhileHashing(async () => {
      clock.advance(200)
    })

    expect((await users.authStateFor(asUserId('user-1'))).credentialsChangedAt?.toISOString()).toBe(
      clock.now().toISOString(),
    )
    expect(clock.now().getTime()).toBe(AT.getTime() + 200)
  })
})
