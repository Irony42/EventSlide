import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Field } from '../../../design-system/components/Field'
import { Icon } from '../../../design-system/components/Icon'
import { Notice } from '../../../design-system/components/Notice'
import { Textarea } from '../../../design-system/components/Textarea'
import { TextInput } from '../../../design-system/components/TextInput'
import { useToast } from '../../../design-system/components/useToast'
import type { EventDto, ShareLinkCreated } from '../../../lib/api/dto'
import { copyToClipboard } from '../../../lib/clipboard'
import { formatDay } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { sectionHref } from '../eventLayout/eventSections'
import { useCreateShareLink } from '../hooks/useEventActions'
import { useShareLink } from '../hooks/useEventData'
import { useLeaveWarning } from '../hooks/useLeaveWarning'
import { AlbumMailDegraded, AlbumMailStatus, AlbumMailTick } from '../albumMail/AlbumMail'
import { isAlbumCardCandidate, shouldOfferAlbumCard } from './albumCardRule'
import styles from './AlbumCard.module.css'
import { canShareText, shareText } from './shareMessage'
import { useAlbumCardDismissal } from './useAlbumCardDismissal'
import { SnippetField } from '../siteSnippet/SnippetField'
import { SnippetTabs } from '../siteSnippet/SnippetTabs'
import { buildAlbumHtml } from '../siteSnippet/siteSnippet'

export type AlbumCardEvent = Pick<
  EventDto,
  'id' | 'slug' | 'name' | 'role' | 'status' | 'publishedCount' | 'reveal'
>

export interface AlbumCardProps {
  readonly event: AlbumCardEvent
}

/**
 * "Send the album to your guests", on the home page of an evening that is over.
 *
 * Two components, so that the request is made as late as it can be. `AlbumCard` asks only what the event and this
 * device already say (`isAlbumCardCandidate`, and the two "not now" choices); only `AlbumOffer` mounts the link's
 * `GET`, so a moderator, a live or draft event, an empty album and a host who said "Non merci" never cost a request.
 *
 * One click makes the gallery link with the server's defaults (thirty days, no password): there is no new route and
 * no new rule. The address exists once, in the answer to that click, so the card turns into the message the host
 * can send (kept in this component's state only, never stored or sent to the server) and asks before the page is
 * left while the address has neither been copied nor shared. On the next visit the link is available and the card is
 * gone: a reminder could not hold something to copy.
 */
export function AlbumCard({ event }: AlbumCardProps) {
  const dismissal = useAlbumCardDismissal(event.id)
  if (!isAlbumCardCandidate(event) || dismissal.never || dismissal.later) return null
  return <AlbumOffer event={event} dismissal={dismissal} />
}

interface AlbumOfferProps {
  readonly event: AlbumCardEvent
  readonly dismissal: ReturnType<typeof useAlbumCardDismissal>
}

function AlbumOffer({ event, dismissal }: AlbumOfferProps) {
  const t = useTranslations()
  const { locale } = useLocale()
  const toast = useToast()
  const shareLink = useShareLink(event.slug)
  const create = useCreateShareLink()
  const [created, setCreated] = useState<ShareLinkCreated | null>(null)
  const [message, setMessage] = useState('')
  const [failure, setFailure] = useState<string | null>(null)
  /** Also mail the link to the guests who asked (spec 45, G7): offered only when there are some. */
  const [mailGuests, setMailGuests] = useState(false)
  /** The address left this page: the message or the link was copied or shared. */
  const [left, setLeft] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const messageField = useRef<HTMLTextAreaElement>(null)

  useLeaveWarning(created !== null && !left, t.albumCard.leaveWarning)

  const audience = shareLink.data?.guestMail?.audience ?? 0

  const make = () => {
    setFailure(null)
    const input = mailGuests ? { mailGuests: true } : {}
    void create.run('create', event.slug, input).then((result) => {
      if (!result.ok) {
        setFailure(result.message)
        return
      }
      const until = formatDay(result.value.link.expiresAt, locale) ?? result.value.link.expiresAt
      setMessage(t.albumCard.message(event.name, result.value.url, until))
      setLeft(false)
      setCopyFailed(false)
      setCreated(result.value)
      setMailGuests(false)
    })
  }

  const copy = (text: string, said: string) => {
    void copyToClipboard(text).then((ok) => {
      if (ok) {
        setLeft(true)
        setCopyFailed(false)
        toast.show(said, { tone: 'success' })
        return
      }
      // The text is on screen: selected, so the host's own Ctrl+C finishes what the browser refused.
      setCopyFailed(true)
      messageField.current?.focus()
      messageField.current?.select()
    })
  }

  const share = () => {
    void shareText(message).then((outcome) => {
      if (outcome === 'shared') setLeft(true)
      else if (outcome === 'failed') copy(message, t.albumCard.copied)
    })
  }

  if (created === null) {
    // Nothing is drawn until the server has said there is no link to open: a card that flashed and went would
    // be worse than a card that comes a moment late. A refusal to answer hides it too: it is a courtesy.
    const link = shareLink.data
    if (link === undefined || link === null) return null
    if (
      !shouldOfferAlbumCard(event, {
        link: link.link,
        dismissedForGood: dismissal.never,
        later: dismissal.later,
      })
    ) {
      return null
    }
  }

  return (
    <section className={styles['frame']} aria-labelledby="album-card-title">
      <div className={styles['card']}>
        <span className={styles['mark']} aria-hidden="true">
          <Icon name="send" />
        </span>
        <div className={styles['body']}>
          <Eyebrow className={styles['eyebrow']}>{t.admin.shareLink}</Eyebrow>
          <h2 id="album-card-title" className={styles['title']}>
            {t.albumCard.title}
          </h2>
          {created === null ? (
            <>
              <p className={styles['text']}>{t.albumCard.body}</p>
              <p className={styles['hint']}>{t.albumCard.lifetimeHint}</p>
              <AlbumMailTick audience={audience} checked={mailGuests} onChange={setMailGuests} />
              {failure === null ? null : (
                <Notice tone="danger" role="alert" variant="inline">
                  {failure}
                </Notice>
              )}
            </>
          ) : (
            <div className={styles['created']}>
              <p className={styles['text']}>{t.albumCard.created}</p>
              {created.guestMail?.degraded === true ? <AlbumMailDegraded /> : null}
              {created.guestMail === undefined || created.guestMail.sending <= 0 ? null : (
                <AlbumMailStatus
                  key={created.link.id}
                  slug={event.slug}
                  sending={created.guestMail.sending}
                  initial={null}
                />
              )}
              <Field label={t.admin.shareLinkUrl}>
                {(control) => (
                  <TextInput
                    {...control}
                    readOnly
                    value={created.url}
                    onFocus={(focused) => focused.target.select()}
                    // A hand copy counts: the address has left this page.
                    onCopy={() => setLeft(true)}
                  />
                )}
              </Field>
              <SnippetTabs
                label={t.albumCard.tabsLabel}
                tabs={[
                  {
                    id: 'text',
                    label: t.albumCard.tabText,
                    panel: (
                      <Field label={t.albumCard.messageLabel}>
                        {(control) => (
                          <Textarea
                            {...control}
                            ref={messageField}
                            rows={4}
                            value={message}
                            onChange={(changed) => setMessage(changed.target.value)}
                            onCopy={() => setLeft(true)}
                          />
                        )}
                      </Field>
                    ),
                  },
                  {
                    id: 'html',
                    label: t.albumCard.tabHtml,
                    panel: (
                      <>
                        <p className={styles['text']}>{t.albumCard.siteHint}</p>
                        <SnippetField
                          label={t.albumCard.htmlLabel}
                          value={buildAlbumHtml(message, created.url)}
                          copyLabel={t.albumCard.copyHtml}
                          copiedMessage={t.albumCard.htmlCopied}
                          copyFailedMessage={t.albumCard.copyFailed}
                          onCopied={() => setLeft(true)}
                        />
                      </>
                    ),
                  },
                ]}
              />
              {copyFailed ? (
                <Notice tone="warning" role="alert" variant="inline">
                  {t.albumCard.copyFailed}
                </Notice>
              ) : null}
            </div>
          )}
        </div>
        <div className={styles['actions']}>
          {created === null ? (
            <>
              <Button variant="primary" loading={create.busy} onClick={make}>
                {create.busy ? t.albumCard.creating : t.albumCard.create}
              </Button>
              <div className={styles['ways']}>
                <Button variant="ghost" size="sm" onClick={dismissal.dismissLater}>
                  {t.albumCard.later}
                </Button>
                <Button variant="ghost" size="sm" onClick={dismissal.dismissForGood}>
                  {t.albumCard.never}
                </Button>
              </div>
            </>
          ) : (
            <>
              <Button variant="primary" onClick={() => copy(message, t.albumCard.copied)}>
                {t.albumCard.copyMessage}
              </Button>
              {canShareText() ? (
                <Button variant="secondary" onClick={share}>
                  {t.albumCard.share}
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                onClick={() => copy(created.url, t.admin.shareLinkCopied)}
              >
                {t.admin.shareLinkCopy}
              </Button>
              <Link className={styles['options']} to={sectionHref(event.slug, 'share')}>
                {t.albumCard.options}
              </Link>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
