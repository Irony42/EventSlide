import { describe, expect, it } from 'vitest'
import { DomainError } from '../../../domain/shared/errors'
import { err, ok } from '../../../domain/shared/result'
import { asUserId } from '../../../domain/shared/ids'
import { EmailAddress } from '../../../domain/users/emailAddress'
import type { AcceptInvitation } from '../auth/acceptInvitation'
import type { IssueInvitation } from '../auth/issueInvitation'
import type { ProvisionClientOwner } from '../clients/provisionClientOwner'
import { aUser } from '../../testing/builders'
import {
  ADDRESS,
  buildSignupScene,
  CHOSEN,
  MEDIA_DISK_PATH,
  WELCOME_GUIDES_LINK,
} from '../../testing/signupScene'
import { makeConfirmSignup } from './confirmSignup'

type Scene = ReturnType<typeof buildSignupScene>

const TERMS = { url: 'https://example.test/cgu', version: '2026-12' } as const

/** A form submitted and the link of its mail: what the visitor holds when the page opens. */
const linkOf = async (scene: Scene): Promise<string> => {
  await scene.submit()
  return scene.lastToken()
}

const lea = (): EmailAddress => {
  const parsed = EmailAddress.create(ADDRESS)
  if (!parsed.ok) throw new Error('fixture')
  return parsed.value
}

describe('confirmSignup with a password chosen on the page (spec 37)', () => {
  it('opens the account in the one request, signed in, without a second mail', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)

    const result = await scene.confirm({ token, credentials: CHOSEN })

    expect(result).toMatchObject({ ok: true, value: { next: 'signedIn' } })
    const user = await scene.users.findByEmail(lea())
    expect(user).not.toBeNull()
    expect(user?.emailVerifiedAt).toEqual(scene.clock.now())
    expect(user?.mustChangePassword).toBe(false)
    expect(user?.siteRole).toBe('none')
    expect(user?.displayName).toBe(CHOSEN.displayName)
    if (!result.ok) throw new Error('unreachable')
    expect(result.value.signedInAs).toEqual({ userId: user?.id, email: ADDRESS })
    expect(await scene.clients.membershipsForUser(asUserId(user?.id ?? ''))).toMatchObject([
      { clientId: 'client-1', role: 'owner' },
    ])
    expect(scene.signups.all[0]).toMatchObject({ status: 'approved', clientId: 'client-1' })
    expect(scene.provisioned).toMatchObject([{ proof: 'signup', createdBy: null }])
  })

  it('sends the confirmation mail and then the welcome mail to the visitor, and never an invitation', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)

    await scene.confirm({ token, credentials: CHOSEN })

    const toVisitor = scene.mailer.sent.filter((mail) => mail.to === ADDRESS)
    expect(toVisitor).toHaveLength(2)
    expect(toVisitor[0]?.text).toContain('/signup/confirm/')
    expect(toVisitor[1]?.text).toContain(WELCOME_GUIDES_LINK)
    expect(scene.mailer.sent.some((mail) => mail.text.includes('/invite/'))).toBe(false)
  })

  it('writes signup.opened for the system, with the password route, and never the address', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)

    await scene.confirm({ token, credentials: CHOSEN })

    const line = scene.audit.all().find((entry) => entry.action === 'signup.opened')
    expect(line).toMatchObject({
      action: 'signup.opened',
      subject: { type: 'access_request', id: scene.signups.all[0]?.id },
      actor: { kind: 'system' },
      details: { withPassword: true },
    })
    expect(JSON.stringify(line)).not.toContain('example.test')
  })

  it('keeps the invitation token out of the answer, the logs and every mail', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    let secret = ''
    const spy: ProvisionClientOwner = async (input) => {
      const provisioned = await scene.provisionClientOwner(input)
      if (provisioned.ok && provisioned.value.invitation.delivery === 'proven') {
        secret = provisioned.value.invitation.token
      }
      return provisioned
    }
    const token = await linkOf(scene)

    const result = await makeConfirmSignup({ ...scene.confirmDeps, provisionClientOwner: spy })({
      token,
      credentials: CHOSEN,
    })

    expect(secret).not.toBe('')
    expect(JSON.stringify(result)).not.toContain(secret)
    expect(scene.logger.everything).not.toContain(secret)
    expect(JSON.stringify(scene.mailer.sent)).not.toContain(secret)
  })

  it('never logs the password, the name or the address', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)
    scene.provisioning.next = 'throw'

    await scene.confirm({ token, credentials: CHOSEN })

    expect(scene.logger.everything).not.toContain(CHOSEN.password)
    expect(scene.logger.everything).not.toContain(CHOSEN.displayName)
    expect(scene.logger.everything).not.toContain('example.test')
  })

  it('still opens the account when the audit line cannot be written', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)

    const result = await makeConfirmSignup({
      ...scene.confirmDeps,
      audit: {
        record: async () => {
          throw new Error('log locked')
        },
      },
    })({ token, credentials: CHOSEN })

    expect(result).toMatchObject({ ok: true, value: { next: 'signedIn' } })
    expect(
      scene.logger.find('a signup was opened but its audit line was not written'),
    ).toBeDefined()
  })

  it('still opens the account when the log refuses the line, and says so', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)
    const real = scene.signups.confirm.bind(scene.signups)

    const result = await makeConfirmSignup({
      ...scene.confirmDeps,
      signups: {
        peekConfirmation: scene.signups.peekConfirmation.bind(scene.signups),
        release: scene.signups.release.bind(scene.signups),
        finalize: async () => true,
        confirm: async (input) => {
          const confirmed = await real(input)
          return confirmed.kind === 'invalid'
            ? confirmed
            : { ...confirmed, request: { ...confirmed.request, id: 'not an id!' } }
        },
      },
    })({ token, credentials: CHOSEN })

    expect(result).toMatchObject({ ok: true, value: { next: 'signedIn' } })
    expect(scene.audit.all().some((entry) => entry.action === 'signup.opened')).toBe(false)
    expect(
      scene.logger.find('a signup was opened but its audit line was not written'),
    ).toBeDefined()
  })

  it('opens one account when the same link is pressed twice at once', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)

    const [first, second] = await Promise.all([
      scene.confirm({ token, credentials: CHOSEN }),
      scene.confirm({ token, credentials: CHOSEN }),
    ])

    expect([first.ok, second.ok].sort()).toEqual([false, true])
    expect(scene.provisioned).toHaveLength(1)
    expect(scene.hashed).toHaveLength(1)
  })

  describe('what is judged before the link is spent', () => {
    const refusals: readonly [string, { displayName: string; password: string }, string][] = [
      ['a password that is too short', { ...CHOSEN, password: 'court' }, 'password.tooShort'],
      ['a common password', { ...CHOSEN, password: 'motdepasse123' }, 'password.tooCommon'],
      ['a password equal to the address', { ...CHOSEN, password: ADDRESS }, 'password.sameAsEmail'],
      [
        'a password equal to the name',
        { displayName: 'Lea Martin 2026', password: 'lea martin 2026' },
        'password.sameAsName',
      ],
      [
        'a repetitive password',
        { ...CHOSEN, password: 'aaaaaaaaaaaaaa' },
        'password.tooRepetitive',
      ],
      ['an empty name', { ...CHOSEN, displayName: '   ' }, 'accountName.empty'],
    ]

    it.each(refusals)(
      'refuses %s with a 400 that leaves the link unspent and creates nothing',
      async (_label, credentials, code) => {
        const scene = buildSignupScene({ mode: 'open' })
        const token = await linkOf(scene)

        const refused = await scene.confirm({ token, credentials })

        expect(refused).toMatchObject({ ok: false, error: { code } })
        expect(scene.signups.all[0]?.status).toBe('unconfirmed')
        expect(scene.provisioned).toHaveLength(0)
        expect(scene.hashed).toHaveLength(0)
        expect(await scene.users.findByEmail(lea())).toBeNull()

        // The same link still works with a password the policy accepts.
        expect(await scene.confirm({ token, credentials: CHOSEN })).toMatchObject({
          ok: true,
          value: { next: 'signedIn' },
        })
      },
    )

    it('refuses a missing tick of the terms on a box that asks for them, link unspent', async () => {
      const scene = buildSignupScene({ mode: 'open', terms: TERMS })
      const token = await linkOf(scene)

      const refused = await scene.confirm({ token, credentials: CHOSEN })

      expect(refused).toMatchObject({ ok: false, error: { code: 'terms.notAccepted' } })
      expect(scene.signups.all[0]?.status).toBe('unconfirmed')

      const accepted = await scene.confirm({ token, credentials: CHOSEN, termsAccepted: true })
      expect(accepted).toMatchObject({ ok: true, value: { next: 'signedIn' } })
      const line = scene.audit.all().find((entry) => entry.action === 'account.termsAccepted')
      expect(line?.details).toEqual({ version: TERMS.version })
    })

    it('does not ask for the tick on a box with no terms', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)

      expect(
        await scene.confirm({ token, credentials: CHOSEN, termsAccepted: false }),
      ).toMatchObject({ ok: true, value: { next: 'signedIn' } })
    })

    it('answers a dead link 404 before it judges anything', async () => {
      const scene = buildSignupScene({ mode: 'open' })

      expect(
        await scene.confirm({
          token: 'nothing',
          credentials: { ...CHOSEN, password: 'court' },
        }),
      ).toMatchObject({ ok: false, error: { code: 'signup.confirmationNotFound' } })
    })
  })

  describe('when the box holds the request back', () => {
    it('keeps no password: it is not hashed, the request waits and the answer is held', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)
      scene.disk.set(MEDIA_DISK_PATH, 0)

      const result = await scene.confirm({ token, credentials: CHOSEN })

      expect(result).toMatchObject({ ok: true, value: { next: 'held' } })
      expect(scene.hashed).toHaveLength(0)
      expect(scene.signups.all[0]?.status).toBe('pending')
      expect(scene.provisioned).toHaveLength(0)
      expect(await scene.users.findByEmail(lea())).toBeNull()
    })

    it('gives the claim back, hashes nothing and answers held when the client cannot be opened', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)
      scene.provisioning.next = err(DomainError.conflict('invitation.rateLimited'))

      const result = await scene.confirm({ token, credentials: CHOSEN })

      expect(result).toMatchObject({ ok: true, value: { next: 'held' } })
      expect(scene.hashed).toHaveLength(0)
      expect(scene.signups.all[0]).toMatchObject({ status: 'pending', claimedAt: null })
    })

    it('ignores a body in mode review: nothing is judged, hashed or kept', async () => {
      const scene = buildSignupScene({ mode: 'review' })
      const token = await linkOf(scene)

      const result = await scene.confirm({
        token,
        credentials: { ...CHOSEN, password: 'court' },
        termsAccepted: false,
      })

      expect(result).toMatchObject({ ok: true, value: { next: 'review' } })
      expect(scene.hashed).toHaveLength(0)
      expect(scene.signups.all[0]?.status).toBe('pending')
      expect(scene.provisioned).toHaveLength(0)
    })
  })

  describe('an address that already has an account', () => {
    it('is opened a client and sent the invitation by mail; the password is dropped unhashed', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      await scene.users.save(aUser({ id: 'user-1', email: ADDRESS }))
      const token = await linkOf(scene)

      const result = await scene.confirm({ token, credentials: CHOSEN })

      expect(result).toMatchObject({ ok: true, value: { next: 'mail' } })
      expect(result.ok && result.value.signedInAs).toBeFalsy()
      expect(scene.hashed).toHaveLength(0)
      expect(scene.provisioned).toEqual([
        expect.not.objectContaining({ proof: expect.anything() as unknown }),
      ])
      expect(scene.signups.all[0]?.status).toBe('approved')
      const accounts = await scene.users.findByEmail(lea())
      expect(accounts?.id).toBe('user-1')
    })

    it('is judged first like everybody: a weak password is a 400, whoever holds the address', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      await scene.users.save(aUser({ id: 'user-1', email: ADDRESS }))
      const token = await linkOf(scene)

      expect(
        await scene.confirm({ token, credentials: { ...CHOSEN, password: 'court' } }),
      ).toMatchObject({ ok: false, error: { code: 'password.tooShort' } })
      expect(scene.signups.all[0]?.status).toBe('unconfirmed')
    })
  })

  describe('when the acceptance does not go through', () => {
    const failing: AcceptInvitation = async () =>
      err(DomainError.conflict('invitation.signInRequired'))

    it('mails a new invitation, revokes the unmailed one, tells the operator and answers mail', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)

      const result = await makeConfirmSignup({ ...scene.confirmDeps, acceptInvitation: failing })({
        token,
        credentials: CHOSEN,
      })
      if (result.ok) await result.value.completion

      expect(result).toMatchObject({ ok: true, value: { next: 'mail' } })
      expect(result.ok && result.value.signedInAs).toBeFalsy()
      const invitationMail = scene.mailer.sent.find((mail) => mail.text.includes('/invite/'))
      expect(invitationMail?.to).toBe(ADDRESS)
      expect(scene.tokens.all.find((row) => row.id === 'invitation-1')?.revokedAt).not.toBeNull()
      expect(
        scene.mailer.sent.some(
          (mail) => mail.to === 'pierre@example.test' && mail.subject.includes('à valider'),
        ),
      ).toBe(true)
      expect(scene.logger.find('a signup account could not be accepted')?.context).toEqual({
        clientId: 'client-1',
        code: 'invitation.signInRequired',
      })
      expect(await scene.users.findByEmail(lea())).toBeNull()
    })

    it('does the same when the acceptance throws, and logs no more than the error text', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)
      const throwing: AcceptInvitation = async () => {
        throw new Error('storage failed')
      }

      const result = await makeConfirmSignup({ ...scene.confirmDeps, acceptInvitation: throwing })({
        token,
        credentials: CHOSEN,
      })

      expect(result).toMatchObject({ ok: true, value: { next: 'mail' } })
      expect(scene.logger.find('a signup account could not be accepted')?.context).toEqual({
        clientId: 'client-1',
        error: 'storage failed',
      })
      expect(scene.mailer.sent.some((mail) => mail.text.includes('/invite/'))).toBe(true)
    })

    it('answers held when even the invitation by mail cannot be sent', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)
      const lost: IssueInvitation = async () =>
        ok({
          invitationId: scene.tokens.all[0]?.id ?? 'x',
          expiresAt: scene.clock.now(),
          delivery: 'link',
          link: 'https://secret.example.test/x',
        } as never)

      const result = await makeConfirmSignup({
        ...scene.confirmDeps,
        acceptInvitation: failing,
        issueInvitation: lost,
      })({ token, credentials: CHOSEN })

      expect(result).toMatchObject({ ok: true, value: { next: 'held' } })
      expect(JSON.stringify(result)).not.toContain('secret.example.test')
    })

    it('answers held when the invitation by mail is refused or throws', async () => {
      for (const issue of [
        async () => err(DomainError.rateLimited('invitation.tooManyForAddress')),
        async () => {
          throw new Error('relay down')
        },
      ] as const satisfies readonly IssueInvitation[]) {
        const scene = buildSignupScene({ mode: 'open' })
        const token = await linkOf(scene)

        const result = await makeConfirmSignup({
          ...scene.confirmDeps,
          acceptInvitation: failing,
          issueInvitation: issue,
        })({ token, credentials: CHOSEN })

        expect(result).toMatchObject({ ok: true, value: { next: 'held' } })
      }
    })

    it('is caught up by mail too when the composition does not hand back the proven invitation', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)
      const mailed: ProvisionClientOwner = async (input) => {
        const { proof: _dropped, ...withoutProof } = input
        return scene.provisionClientOwner(withoutProof)
      }

      const result = await makeConfirmSignup({
        ...scene.confirmDeps,
        provisionClientOwner: mailed,
      })({ token, credentials: CHOSEN })

      expect(result).toMatchObject({ ok: true, value: { next: 'mail' } })
      expect(await scene.users.findByEmail(lea())).toBeNull()
      expect(scene.hashed).toHaveLength(0)
    })

    it('does not open the account when the request could not be finalized', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)

      const result = await makeConfirmSignup({
        ...scene.confirmDeps,
        signups: {
          peekConfirmation: scene.signups.peekConfirmation.bind(scene.signups),
          confirm: scene.signups.confirm.bind(scene.signups),
          release: scene.signups.release.bind(scene.signups),
          finalize: async () => false,
        },
      })({ token, credentials: CHOSEN })

      expect(result).toMatchObject({ ok: true, value: { next: 'held' } })
      expect(await scene.users.findByEmail(lea())).toBeNull()
      expect(scene.hashed).toHaveLength(0)
    })
  })

  describe('without a body in mode open', () => {
    it('keeps the way it always was: the invitation by mail, with no proof asked', async () => {
      const scene = buildSignupScene({ mode: 'open' })
      const token = await linkOf(scene)

      const result = await scene.confirm({ token })

      expect(result).toMatchObject({ ok: true, value: { next: 'mail' } })
      expect(scene.provisioned).toEqual([
        {
          clientName: 'Mariage de Lea et Hugo',
          ownerEmail: ADDRESS,
          locale: 'fr',
          createdBy: null,
        },
      ])
      expect(scene.hashed).toHaveLength(0)
      const line = scene.audit.all().find((entry) => entry.action === 'signup.opened')
      expect(line?.details).toEqual({ withPassword: false })
    })
  })
})

describe('previewSignupConfirmation: which form the page shows', () => {
  it('says password in mode open with the disk guard satisfied', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)

    expect(await scene.preview({ token })).toMatchObject({
      ok: true,
      value: { form: 'password', terms: null },
    })
  })

  it('says button in mode open when the disk guard holds the request back, without saying why', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)
    scene.disk.set(MEDIA_DISK_PATH, 0)

    const preview = await scene.preview({ token })

    expect(preview).toMatchObject({ ok: true, value: { form: 'button' } })
    expect(JSON.stringify(preview)).not.toMatch(/disk|space/i)
  })

  it('says button in mode review, and does not look at the disk', async () => {
    const scene = buildSignupScene({ mode: 'review' })
    const token = await linkOf(scene)
    let reads = 0
    scene.disk.freeBytes = async () => {
      reads += 1
      return 0
    }

    expect(await scene.preview({ token })).toMatchObject({ ok: true, value: { form: 'button' } })
    expect(reads).toBe(0)
  })

  it('does not look at the disk for a link that is spent', async () => {
    const scene = buildSignupScene({ mode: 'open' })
    const token = await linkOf(scene)
    await scene.confirm({ token })
    let reads = 0
    scene.disk.freeBytes = async () => {
      reads += 1
      return 0
    }

    expect(await scene.preview({ token })).toMatchObject({
      ok: true,
      value: { state: 'spent', form: 'button' },
    })
    expect(reads).toBe(0)
  })

  it('carries the terms of the box, and a dead link still carries nothing', async () => {
    const scene = buildSignupScene({ mode: 'open', terms: TERMS })
    const token = await linkOf(scene)

    expect(await scene.preview({ token })).toMatchObject({ ok: true, value: { terms: TERMS } })
    expect(JSON.stringify(await scene.preview({ token: 'nothing' }))).not.toContain(TERMS.url)
  })
})
