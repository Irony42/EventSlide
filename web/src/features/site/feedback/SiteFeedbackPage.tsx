import { useCallback, useState } from 'react'
import { Badge } from '../../../design-system/components/Badge'
import { Button } from '../../../design-system/components/Button'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { EmptyState } from '../../../design-system/components/EmptyState'
import { Icon } from '../../../design-system/components/Icon'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Notice } from '../../../design-system/components/Notice'
import { useToast } from '../../../design-system/components/useToast'
import { cx } from '../../../design-system/classNames'
import type {
  SiteFeedbackDto,
  SiteFeedbackListDto,
  SiteFeedbackStatusPatch,
} from '../../../lib/api/dto'
import { ApiError } from '../../../lib/http'
import { formatDateTime } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { useOperatorAction } from '../hooks/useOperatorAction'
import { isCopyable, siteEntryText } from './siteEntry'
import styles from './SiteFeedbackPage.module.css'

const STATUS_TONE = {
  new: 'accent',
  published: 'success',
  set_aside: 'neutral',
  withdrawn: 'warning',
} as const

/**
 * The hosts' feedback, for the operator (`/admin/site/feedback`, spec 43, section 4.2). Surface: the
 * operator's laptop.
 *
 * Newest first; a feedback its author took back after it was published stays at the top, without its
 * words, until the operator has taken it off the site and cleared it. "Copier pour le site" puts the
 * entry the site's data file takes on the clipboard: the translation is the site's pull request, never
 * this page's. A box with `HOST_FEEDBACK=off` answers `404`, and the page says how to turn it on.
 */
export function SiteFeedbackPage() {
  const t = useTranslations()
  const { locale } = useLocale()
  const api = useApi()
  const toast = useToast()
  // A box that does not ask for feedback answers 404: said on the page, not as a failure to retry.
  const list = useLoader(
    useCallback(
      async (signal: AbortSignal): Promise<SiteFeedbackListDto | 'disabled'> => {
        try {
          return await api.siteFeedback(signal)
        } catch (cause) {
          if (cause instanceof ApiError && cause.status === 404) return 'disabled'
          throw cause
        }
      },
      [api],
    ),
  )
  const [onlyPublishable, setOnlyPublishable] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const setStatus = useOperatorAction(
    useCallback(
      (id: string, patch: SiteFeedbackStatusPatch) => api.setSiteFeedbackStatus(id, patch),
      [api],
    ),
  )
  const clear = useOperatorAction(useCallback((id: string) => api.deleteSiteFeedback(id), [api]))

  const header = (
    <>
      <h1 className={styles['title']}>{t.siteFeedback.title}</h1>
      <p className={styles['hint']}>{t.siteFeedback.intro}</p>
    </>
  )

  if (list.data === 'disabled') {
    return (
      <div className={styles['page']}>
        {header}
        <EmptyState title={t.siteFeedback.disabled} description={t.siteFeedback.disabledHint} />
      </div>
    )
  }
  if (list.data === null) {
    return (
      <div className={styles['page']}>
        {header}
        {list.error === null ? (
          <Pending label={t.siteFeedback.title} />
        ) : (
          <LoadFailure message={list.error} onRetry={list.reload} />
        )}
      </div>
    )
  }

  const items = list.data.items.filter(
    (item) => !onlyPublishable || item.publish || item.status === 'withdrawn',
  )
  // The withdrawn ones first: they are the only rows that ask the operator to act on the site.
  const ordered = [
    ...items.filter((item) => item.status === 'withdrawn'),
    ...items.filter((item) => item.status !== 'withdrawn'),
  ]

  const change = (item: SiteFeedbackDto, status: SiteFeedbackStatusPatch['status']) => {
    setFailure(null)
    void setStatus.run(item.id, item.id, { status }).then((result) => {
      if (result.ok) {
        toast.show(t.siteFeedback.changed, { tone: 'success' })
        list.reload()
      } else if (result.message !== null) setFailure(result.message)
    })
  }

  const remove = (item: SiteFeedbackDto) => {
    setFailure(null)
    void clear.run(item.id, item.id).then((result) => {
      if (result.ok) {
        toast.show(t.siteFeedback.cleared, { tone: 'success' })
        list.reload()
      } else if (result.message !== null) setFailure(result.message)
    })
  }

  const copy = (item: SiteFeedbackDto) => {
    void navigator.clipboard.writeText(siteEntryText(item)).then(
      () => toast.show(t.siteFeedback.copied, { tone: 'success' }),
      () => toast.show(t.siteFeedback.copyFailed, { tone: 'danger' }),
    )
  }

  const busy = (item: SiteFeedbackDto) => setStatus.isPending(item.id) || clear.isPending(item.id)

  return (
    <div className={styles['page']}>
      {header}
      <CheckboxField
        label={t.siteFeedback.onlyPublishable}
        checked={onlyPublishable}
        onChange={setOnlyPublishable}
      />
      {failure === null ? null : (
        <Notice tone="danger" role="alert" variant="boxed">
          {failure}
        </Notice>
      )}
      {ordered.length === 0 ? (
        <EmptyState title={onlyPublishable ? t.siteFeedback.emptyFiltered : t.siteFeedback.empty} />
      ) : (
        <ul className={styles['list']}>
          {ordered.map((item) => (
            <li
              key={item.id}
              className={cx(styles['item'], item.status === 'withdrawn' && styles['withdrawn'])}
            >
              <div className={styles['top']}>
                <span
                  className={styles['hearts']}
                  role="img"
                  aria-label={t.siteFeedback.rating(item.rating)}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <span
                      key={n}
                      className={cx(styles['heart'], n <= item.rating && styles['lit'])}
                    >
                      <Icon name="heart" size="sm" />
                    </span>
                  ))}
                </span>
                <Badge tone={STATUS_TONE[item.status]}>{t.siteFeedback.status[item.status]}</Badge>
                {item.status === 'withdrawn' ? null : (
                  <Badge tone={item.publish ? 'success' : 'neutral'}>
                    {item.publish ? t.siteFeedback.publishYes : t.siteFeedback.publishNo}
                  </Badge>
                )}
              </div>

              <p className={styles['facts']}>
                <span>{formatDateTime(item.createdAt, locale) ?? item.createdAt}</span>
                <span lang={item.locale}>{item.locale.toUpperCase()}</span>
                <span>{item.clientName ?? t.siteFeedback.erasedClient}</span>
                <span>{item.eventName ?? t.siteFeedback.purgedEvent}</span>
                <span>{t.admin.photos(item.photoCount)}</span>
              </p>

              {item.status === 'withdrawn' ? (
                <p className={styles['withdrawnNote']}>{t.siteFeedback.withdrawnNote(item.id)}</p>
              ) : item.text === '' ? null : (
                <blockquote className={styles['text']} lang={item.locale}>
                  {item.text}
                </blockquote>
              )}

              {item.publish && item.status !== 'withdrawn' ? (
                <p className={styles['signature']}>
                  {t.feedback.signed(
                    item.occasion === null
                      ? (item.signatureName ?? t.siteFeedback.anonymous)
                      : `${item.signatureName ?? t.siteFeedback.anonymous}, ${t.feedback.occasions[item.occasion]}`,
                  )}
                </p>
              ) : null}

              <div className={styles['actions']}>
                {item.status === 'withdrawn' ? (
                  <Button
                    size="sm"
                    variant="danger"
                    loading={clear.isPending(item.id)}
                    disabled={busy(item)}
                    onClick={() => remove(item)}
                  >
                    {t.siteFeedback.clear}
                  </Button>
                ) : (
                  <>
                    {isCopyable(item) ? (
                      <Button size="sm" variant="secondary" onClick={() => copy(item)}>
                        {t.siteFeedback.copy}
                      </Button>
                    ) : null}
                    {item.publish && item.status !== 'published' ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy(item)}
                        onClick={() => change(item, 'published')}
                      >
                        {t.siteFeedback.markPublished}
                      </Button>
                    ) : null}
                    {item.status === 'set_aside' ? null : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy(item)}
                        onClick={() => change(item, 'set_aside')}
                      >
                        {t.siteFeedback.setAside}
                      </Button>
                    )}
                    {item.status === 'new' ? null : (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy(item)}
                        onClick={() => change(item, 'new')}
                      >
                        {t.siteFeedback.reopen}
                      </Button>
                    )}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
