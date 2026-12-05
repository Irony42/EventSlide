import { useCallback, useState } from 'react'
import { Button } from '../../../design-system/components/Button'
import { Card } from '../../../design-system/components/Card'
import { ConfirmDialog } from '../../../design-system/components/ConfirmDialog'
import { HandNote } from '../../../design-system/components/HandNote'
import { Notice } from '../../../design-system/components/Notice'
import { useToast } from '../../../design-system/components/useToast'
import { formatDateTime } from '../../../lib/format'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { useAction } from '../hooks/useAction'
import { signatureOf } from './feedbackForm'
import { FeedbackHearts } from './FeedbackHearts'
import styles from './MyFeedbackCard.module.css'

/**
 * The account's own feedback, on its client space (spec 43, section 3.4): what was sent, whether it
 * may be published, and the two ways back, "Ne plus publier" and "Supprimer mon avis". Nothing is
 * drawn for an account that has given none, nor on a box that does not ask.
 */
export function MyFeedbackCard() {
  const t = useTranslations()
  const { locale } = useLocale()
  const api = useApi()
  const toast = useToast()
  const state = useLoader(useCallback((signal: AbortSignal) => api.myFeedback(signal), [api]))
  const unpublish = useAction(useCallback(() => api.unpublishFeedback(), [api]))
  const remove = useAction(useCallback(() => api.deleteFeedback(), [api]))
  const [asking, setAsking] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)

  // Shown whatever HOST_FEEDBACK says: a feedback already given stays its author's to take back.
  const feedback = state.data?.feedback ?? null
  if (feedback === null) return null
  const site = state.data?.site ?? null

  const takeBack = () => {
    setFailure(null)
    void unpublish.run('unpublish').then((result) => {
      if (!result.ok) return setFailure(result.message)
      toast.show(t.feedback.accountUnpublished, { tone: 'success' })
      state.reload()
    })
  }

  const erase = () => {
    setFailure(null)
    void remove.run('delete').then((result) => {
      setAsking(false)
      if (!result.ok) return setFailure(result.message)
      toast.show(t.feedback.accountDeleted, { tone: 'success' })
      state.reload()
    })
  }

  return (
    <Card
      as="h2"
      title={t.feedback.accountTitle}
      subtitle={t.feedback.accountGiven(formatDateTime(feedback.createdAt, locale) ?? '')}
    >
      <div className={styles['body']}>
        <FeedbackHearts value={feedback.rating} onChange={() => undefined} readOnly size="sm" />
        {feedback.text === '' ? null : (
          <HandNote lang={locale} className={styles['note']}>
            {feedback.text}
          </HandNote>
        )}
        <p className={styles['state']}>
          {feedback.publish
            ? `${t.feedback.accountPublished(site)} ${t.feedback.signed(
                signatureOf(feedback.signatureName ?? '', feedback.occasion, t),
              )}`
            : t.feedback.accountPrivate}
        </p>
        {failure === null ? null : (
          <Notice tone="danger" role="alert" variant="inline">
            {failure}
          </Notice>
        )}
        <div className={styles['actions']}>
          {feedback.publish ? (
            <Button
              size="sm"
              variant="secondary"
              loading={unpublish.isPending('unpublish')}
              disabled={unpublish.busy || remove.busy}
              onClick={takeBack}
            >
              {t.feedback.accountUnpublish}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            disabled={unpublish.busy || remove.busy}
            onClick={() => setAsking(true)}
          >
            {t.feedback.accountDelete}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={asking}
        title={t.feedback.accountDeleteTitle}
        description={t.feedback.accountDeleteBody}
        confirmLabel={t.feedback.accountDelete}
        confirmVariant="danger"
        busy={remove.isPending('delete')}
        onConfirm={erase}
        onCancel={() => setAsking(false)}
      />
    </Card>
  )
}
