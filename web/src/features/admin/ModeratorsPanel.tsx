import { useState, type FormEvent } from 'react'
import { Badge } from '../../design-system/components/Badge'
import { Button } from '../../design-system/components/Button'
import { Card } from '../../design-system/components/Card'
import { ConfirmDialog } from '../../design-system/components/ConfirmDialog'
import { EmptyState } from '../../design-system/components/EmptyState'
import { Notice } from '../../design-system/components/Notice'
import { Field } from '../../design-system/components/Field'
import { SelectField } from '../../design-system/components/SelectField'
import { TextInput } from '../../design-system/components/TextInput'
import { useToast } from '../../design-system/components/useToast'
import { useLocale, useTranslations } from '../../lib/i18n/useTranslations'
import { Async } from '../../design-system/components/Async'
import { useModerators, useModeratorInvitations } from './hooks/useEventData'
import {
  useChangeMemberRole,
  useInviteModerator,
  useRevokeModerator,
  useRevokeModeratorInvitation,
} from './hooks/useEventActions'
import { useLeaveWarning } from './hooks/useLeaveWarning'
import styles from './ModeratorsPanel.module.css'
import type { EventRole, ModeratorDto, ModeratorInvitationDto } from '../../lib/api/dto'
import { canManageCohosts } from '../../lib/eventLifecycle'
import type { UiText } from '../../lib/i18n/translations'
import { copyToClipboard } from '../../lib/clipboard'
import { formatDateTime } from '../../lib/format'

export interface ModeratorsPanelProps {
  readonly slug: string
  /** The viewer's own role: what the panel offers is what the server would accept from them. */
  readonly role: EventRole
  /** False on an archived event: the server refuses a new invitation, and still removes an access. */
  readonly canInvite: boolean
  /** A suspended client's event: who is there is read, and nobody is added, changed or removed. */
  readonly frozen?: boolean
}

const roleLabel = (moderator: ModeratorDto, text: UiText): string =>
  moderator.role === 'owner'
    ? text.admin.roleOwner
    : moderator.role === 'cohost'
      ? text.admin.roleCohost
      : text.admin.roleModerator

/**
 * Who else can decide what reaches the screen, and who runs the event with its owner.
 *
 * Mounted for an owner and a co-host (`inviteModerators`). The owner alone sees the role choice of an
 * invitation and the move between co-host and moderator; a co-host invites and removes moderators,
 * and the rows and invitations of co-hosts carry no button for them. The server decides each of
 * these again (ADR 0028), so a hidden button is a courtesy and never the rule.
 */
export function ModeratorsPanel({ slug, role, canInvite, frozen = false }: ModeratorsPanelProps) {
  const owner = canManageCohosts(role)
  const t = useTranslations()
  const { locale } = useLocale()
  const moderators = useModerators(slug)
  const { reload } = moderators
  const invite = useInviteModerator()
  const revoke = useRevokeModerator()
  const changeRole = useChangeMemberRole()
  const invitations = useModeratorInvitations(slug)
  const cancelInvitation = useRevokeModeratorInvitation()
  const toast = useToast()

  const [email, setEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'moderator' | 'cohost'>('moderator')
  /**
   * The link of an invitation that was **not** mailed, for the host to pass on: present only
   * when the box has no mail relay (or it refused), and the only time it exists outside the
   * host's own message. Cleared by the next invitation, and never stored.
   */
  const [pending, setPending] = useState<{ readonly email: string; readonly link: string } | null>(
    null,
  )
  /** The link left this page: the copy button worked, or the host copied it by hand. */
  const [copied, setCopied] = useState(false)
  const [inviteFailure, setInviteFailure] = useState<string | null>(null)
  const [selected, setSelected] = useState<ModeratorDto | null>(null)
  const [promoting, setPromoting] = useState<ModeratorDto | null>(null)

  // Like the share link: the address is held in this page only, so leaving before it has been
  // copied asks first (QUAL-05).
  useLeaveWarning(pending !== null && !copied, t.admin.shareLinkLeaveWarning)

  const list = moderators.data ?? []
  /**
   * An event with no owner can never be settled again — its settings, its join code
   * and its purge all require one. The server refuses to remove the last one; the UI
   * does not offer it, so a host never presses a button that cannot work.
   */
  const owners = list.filter((moderator) => moderator.role === 'owner').length

  const submitInvite = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setInviteFailure(null)
    setPending(null)
    setCopied(false)

    const address = email.trim()

    // The language of this page is the language the invitation is written in: the host is
    // writing to somebody in their own language, and the form has no field for another.
    void invite
      .run('invite', slug, { email: address, locale, role: owner ? inviteRole : 'moderator' })
      .then((result) => {
        if (!result.ok) {
          setInviteFailure(result.message)
          return
        }
        // The answer is the same whether or not the address already has an account, so the
        // panel says the same: an invitation exists, and the person has to accept it. With no
        // mail it carries the link, which the host passes on.
        if (result.value.link === undefined) {
          toast.show(t.admin.moderatorInviteSent(address), { tone: 'success' })
        } else {
          setPending({ email: address, link: result.value.link })
        }
        setEmail('')
        reload()
        invitations.reload()
      })
  }

  const copyLink = () => {
    if (pending === null) return
    // The address is also selectable in the field beside this button, so a browser that
    // refuses the clipboard (or has none, on a plain-HTTP address) costs the host a long-press
    // rather than the link, and says so.
    void copyToClipboard(pending.link).then((done) => {
      if (done) setCopied(true)
      toast.show(done ? t.admin.inviteLinkCopied : t.admin.inviteLinkCopyFailed, {
        tone: done ? 'success' : 'danger',
      })
    })
  }

  /**
   * Cancelling is one press, no dialog: it costs nothing that cannot be undone by inviting
   * again, and the row it removes names the address.
   */
  const cancelPending = (invitation: ModeratorInvitationDto) => {
    // A link still on screen for this address would belong to the invitation being withdrawn.
    if (pending?.email === invitation.email) setPending(null)
    void cancelInvitation.run(invitation.id, slug, invitation.id).then((result) => {
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      toast.show(t.admin.invitationCancelled, { tone: 'success' })
      invitations.reload()
    })
  }

  /**
   * The box keeps only a digest of the link, so a lost link cannot be shown again: a new
   * invitation to the same address replaces it (and is mailed again when the box can mail).
   */
  const renew = (invitation: ModeratorInvitationDto) => {
    setInviteFailure(null)
    setPending(null)
    setCopied(false)
    void invite
      .run('invite', slug, { email: invitation.email, locale, role: invitation.role })
      .then((result) => {
        if (!result.ok) {
          toast.show(result.message, { tone: 'danger' })
          return
        }
        if (result.value.link === undefined) {
          toast.show(t.admin.moderatorInviteSent(invitation.email), { tone: 'success' })
        } else {
          setPending({ email: invitation.email, link: result.value.link })
        }
        invitations.reload()
      })
  }

  // The other direction is the same dialog with the other words: the member's new role is the
  // opposite of the one they hold.
  const confirmChangeRole = () => {
    if (promoting === null) return
    const member = promoting
    const to = member.role === 'cohost' ? 'moderator' : 'cohost'
    void changeRole.run(member.userId, slug, member.userId, to).then((result) => {
      setPromoting(null)
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      toast.show(t.admin.memberRoleChanged, { tone: 'success' })
      reload()
    })
  }

  const confirmRevoke = () => {
    if (selected === null) return
    const moderator = selected
    void revoke.run(moderator.userId, slug, moderator.userId).then((result) => {
      setSelected(null)
      if (!result.ok) {
        toast.show(result.message, { tone: 'danger' })
        return
      }
      toast.show(t.admin.moderatorRevoked, { tone: 'success' })
      reload()
    })
  }

  return (
    <Card as="h2" title={t.admin.moderatorsPanelTitle}>
      <Async
        state={moderators}
        as="h3"
        empty={<EmptyState as="h3" title={t.admin.moderatorsEmpty} />}
      >
        {(rows) => (
          <ul className={styles['list']}>
            {rows.map((moderator) => {
              const lastOwner = moderator.role === 'owner' && owners <= 1
              const canPromote = owner && moderator.role !== 'owner'
              const canRevoke = owner || moderator.role === 'moderator'
              return (
                <li key={moderator.userId} className={styles['row']}>
                  <div className={styles['identity']}>
                    <span className={styles['email']}>{moderator.email}</span>
                    <span className={styles['details']}>
                      <Badge tone={moderator.role === 'owner' ? 'accent' : 'neutral'}>
                        {roleLabel(moderator, t)}
                      </Badge>
                      {moderator.displayName === null ? null : (
                        <span className={styles['meta']}>{moderator.displayName}</span>
                      )}
                    </span>
                  </div>
                  {frozen ? null : lastOwner ? (
                    <span className={styles['locked']}>{t.admin.lastOwnerHint}</span>
                  ) : canPromote || canRevoke ? (
                    <div className={styles['controls']}>
                      {canPromote ? (
                        <Button
                          size="sm"
                          loading={changeRole.isPending(moderator.userId)}
                          disabled={changeRole.busy || revoke.busy}
                          onClick={() => setPromoting(moderator)}
                        >
                          {moderator.role === 'cohost' ? t.admin.makeModerator : t.admin.makeCohost}
                        </Button>
                      ) : null}
                      {canRevoke ? (
                        <Button
                          variant="danger"
                          size="sm"
                          loading={revoke.isPending(moderator.userId)}
                          disabled={revoke.busy}
                          onClick={() => setSelected(moderator)}
                        >
                          {t.admin.revokeModerator}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </Async>

      {(invitations.data ?? []).length === 0 ? null : (
        <section className={styles['waiting']} aria-labelledby="pending-invitations">
          <h3 id="pending-invitations" className={styles['waitingTitle']}>
            {t.admin.pendingInvitations}
          </h3>
          <p className={styles['meta']}>{t.admin.pendingInvitationsHint}</p>
          <ul className={styles['list']}>
            {(invitations.data ?? []).map((invitation) => {
              const until = formatDateTime(invitation.expiresAt, locale) ?? invitation.expiresAt
              return (
                <li key={invitation.id} className={styles['row']}>
                  <div className={styles['identity']}>
                    <span className={styles['email']}>{invitation.email}</span>
                    <span className={styles['meta']}>
                      {invitation.role === 'cohost' ? `${t.admin.roleCohost} · ` : ''}
                      {invitation.delivery === 'mail'
                        ? t.admin.invitationMailedUntil(until)
                        : t.admin.invitationLinkUntil(until)}
                    </span>
                  </div>
                  {!frozen && (owner || invitation.role === 'moderator') ? (
                    <div className={styles['controls']}>
                      <Button
                        size="sm"
                        loading={invite.busy}
                        disabled={!canInvite || cancelInvitation.busy}
                        onClick={() => renew(invitation)}
                      >
                        {invitation.delivery === 'mail'
                          ? t.admin.invitationResend
                          : t.admin.invitationNewLink}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={cancelInvitation.isPending(invitation.id)}
                        disabled={invite.busy}
                        onClick={() => cancelPending(invitation)}
                      >
                        {t.admin.invitationCancel}
                      </Button>
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {pending === null ? null : (
        <div className={styles['created']}>
          <p>{t.admin.inviteLinkCreated(pending.email)}</p>
          <Field label={t.admin.inviteLinkUrl}>
            {(control) => (
              <TextInput
                {...control}
                readOnly
                // Focus lands on the link and selects it (below), so a screen reader reads what
                // appeared and a long-press or Ctrl+C copies it: the block would otherwise
                // appear silently above the form, behind the button that was just pressed.
                autoFocus
                value={pending.link}
                onFocus={(focused) => focused.target.select()}
                // A hand copy counts: the address has left this page.
                onCopy={() => setCopied(true)}
              />
            )}
          </Field>
          <div>
            <Button variant="primary" onClick={copyLink}>
              {t.admin.inviteLinkCopy}
            </Button>
          </div>
        </div>
      )}

      {frozen ? null : (
        <>
          {canInvite ? null : (
            <Notice tone="neutral" role="status" variant="boxed">
              {t.admin.moderatorsArchived}
            </Notice>
          )}

          <form className={styles['invite']} onSubmit={submitInvite} noValidate>
            <Field
              label={
                inviteRole === 'cohost' ? t.admin.moderatorEmailCohost : t.admin.moderatorEmail
              }
              hint={
                inviteRole === 'cohost'
                  ? t.admin.moderatorEmailCohostHint
                  : t.admin.moderatorEmailHint
              }
              {...(inviteFailure === null ? {} : { error: inviteFailure })}
            >
              {(control) => (
                <TextInput
                  {...control}
                  type="email"
                  name="moderatorEmail"
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  required
                  disabled={!canInvite}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              )}
            </Field>
            {owner ? (
              <SelectField
                label={t.admin.inviteRole}
                hint={
                  inviteRole === 'cohost'
                    ? t.admin.inviteRoleCohostHint
                    : t.admin.inviteRoleModeratorHint
                }
                value={inviteRole}
                disabled={!canInvite}
                options={[
                  { value: 'moderator', label: t.admin.inviteRoleModerator },
                  { value: 'cohost', label: t.admin.inviteRoleCohost },
                ]}
                onChange={(value) => setInviteRole(value === 'cohost' ? 'cohost' : 'moderator')}
              />
            ) : null}
            <div>
              <Button type="submit" loading={invite.busy} disabled={!canInvite}>
                {t.admin.inviteSubmit}
              </Button>
            </div>
          </form>
        </>
      )}

      <ConfirmDialog
        open={promoting !== null}
        title={
          promoting?.role === 'cohost'
            ? t.admin.makeModeratorTitle(promoting.displayName ?? promoting.email)
            : t.admin.makeCohostTitle(promoting?.displayName ?? promoting?.email ?? '')
        }
        description={
          promoting?.role === 'cohost' ? t.admin.makeModeratorHint : t.admin.makeCohostHint
        }
        confirmLabel={promoting?.role === 'cohost' ? t.admin.makeModerator : t.admin.makeCohost}
        busy={changeRole.busy}
        onConfirm={confirmChangeRole}
        onCancel={() => setPromoting(null)}
      />

      <ConfirmDialog
        open={selected !== null}
        title={t.admin.revokeModeratorTitle}
        description={t.admin.revokeModeratorHint}
        confirmLabel={t.admin.revokeModerator}
        busy={revoke.busy}
        onConfirm={confirmRevoke}
        onCancel={() => setSelected(null)}
      />
    </Card>
  )
}
