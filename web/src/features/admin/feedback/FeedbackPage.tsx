import { useCallback, useId, useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../../../design-system/components/Button'
import { CheckboxField } from '../../../design-system/components/CheckboxField'
import { Eyebrow } from '../../../design-system/components/Eyebrow'
import { Field } from '../../../design-system/components/Field'
import { HandNote } from '../../../design-system/components/HandNote'
import { LoadFailure, Pending } from '../../../design-system/components/Async'
import { Medallion } from '../../../design-system/components/Medallion'
import { Notice } from '../../../design-system/components/Notice'
import { Ornament } from '../../../design-system/components/Ornament'
import { Seal } from '../../../design-system/components/Seal'
import { SelectField } from '../../../design-system/components/SelectField'
import { Textarea } from '../../../design-system/components/Textarea'
import { TextInput } from '../../../design-system/components/TextInput'
import { cx } from '../../../design-system/classNames'
import type {
  FeedbackAskDto,
  FeedbackOccasion,
  FeedbackSubmission,
  MyFeedbackDto,
} from '../../../lib/api/dto'
import { formatDay } from '../../../lib/format'
import { initialsOf } from '../../../lib/initials'
import { useLocale, useTranslations } from '../../../lib/i18n/useTranslations'
import { eveningZone } from '../../../lib/invite/timeZones'
import { useApi } from '../../../lib/useApi'
import { useLoader } from '../../../lib/useLoader'
import { useAction } from '../hooks/useAction'
import {
  EMPTY_DRAFT,
  FEEDBACK_NAME_MAX,
  FEEDBACK_OCCASIONS,
  FEEDBACK_TEXT_MAX,
  draftProblem,
  submissionOf,
  type FeedbackDraft,
} from './feedbackForm'
import { FeedbackHearts } from './FeedbackHearts'
import { FeedbackPreview } from './FeedbackPreview'
import styles from './FeedbackPage.module.css'

/**
 * The host's feedback (`/admin/feedback`, spec 43, section 3.2). Surface: the host, after the party,
 * on a laptop or a phone.
 *
 * The page is a card being filled in, in the carton's vocabulary: the party's medallion and name, five
 * hearts, room to write, and, torn off at the bottom like a stub, the agreement to publish with the
 * card a visitor would read. Everything it may show is decided by the server (`GET /api/me/feedback`):
 * the form only while the account has an `ask`, a thank-you once it has a feedback, a quiet word
 * otherwise.
 */
export function FeedbackPage() {
  const t = useTranslations()
  const api = useApi()
  const state = useLoader(useCallback((signal: AbortSignal) => api.myFeedback(signal), [api]))
  const [sent, setSent] = useState<{
    readonly ask: FeedbackAskDto
    readonly feedback: MyFeedbackDto
  } | null>(null)

  if (sent !== null) {
    return <Thanks ask={sent.ask} feedback={sent.feedback} site={state.data?.site ?? null} />
  }
  if (state.data === null) {
    return state.error === null ? (
      <Pending label={t.feedback.pageTitle} />
    ) : (
      <LoadFailure title={t.feedback.loadFailed} message={state.error} onRetry={state.reload} />
    )
  }

  const { ask, feedback, site, enabled } = state.data
  if (enabled && ask !== null && site !== null) {
    return (
      <FeedbackForm ask={ask} site={site} onSent={(given) => setSent({ ask, feedback: given })} />
    )
  }
  return feedback === null ? (
    <Quiet title={t.feedback.nothingTitle} body={t.feedback.nothingBody} />
  ) : (
    <Quiet
      title={t.feedback.alreadyTitle}
      body={t.feedback.alreadyBody}
      action={<Link to="/admin/client">{t.feedback.toAccount}</Link>}
    />
  )
}

interface FeedbackFormProps {
  readonly ask: FeedbackAskDto
  readonly site: string
  readonly onSent: (feedback: MyFeedbackDto) => void
}

function FeedbackForm({ ask, site, onSent }: FeedbackFormProps) {
  const t = useTranslations()
  const { locale } = useLocale()
  const api = useApi()
  const submit = useAction(
    useCallback((body: FeedbackSubmission) => api.submitFeedback(body), [api]),
  )
  const [draft, setDraft] = useState<FeedbackDraft>(EMPTY_DRAFT)
  const [tried, setTried] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const ratingError = useId()
  const change = (patch: Partial<FeedbackDraft>) =>
    setDraft((current) => ({ ...current, ...patch }))

  const problem = draftProblem(draft)
  const startDay =
    ask.startsAt === null
      ? null
      : (formatDay(ask.startsAt, locale, eveningZone(ask.timeZone)) ?? null)

  const send = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    setFailure(null)
    if (problem !== null || draft.rating === null) return
    void submit
      .run('feedback', submissionOf({ ...draft, rating: draft.rating }, ask.eventSlug, locale))
      .then((result) => {
        if (result.ok) onSent(result.value)
        else setFailure(result.message)
      })
  }

  return (
    <div className={styles['page']}>
      <form className={styles['carton']} onSubmit={send} noValidate>
        <header className={styles['head']}>
          <Medallion initials={initialsOf(ask.eventName)} />
          <Eyebrow className={styles['eyebrow']}>{t.feedback.pageEyebrow}</Eyebrow>
          <h1 className={styles['title']}>{t.feedback.pageTitle}</h1>
          <Ornament />
          <p className={styles['party']}>
            <span className={styles['partyName']}>{ask.eventName}</span>
            <span className={styles['partyFacts']}>
              {startDay === null ? null : <span className={styles['day']}>{startDay}</span>}
              <span>{t.admin.photos(ask.photoCount)}</span>
            </span>
          </p>
        </header>

        <fieldset
          className={styles['question']}
          aria-describedby={tried && draft.rating === null ? ratingError : undefined}
        >
          <legend className={styles['legend']}>{t.feedback.ratingQuestion}</legend>
          <FeedbackHearts value={draft.rating} onChange={(rating) => change({ rating })} />
          {tried && draft.rating === null ? (
            <p id={ratingError} className={styles['error']} role="alert">
              {t.feedback.ratingRequired}
            </p>
          ) : null}
        </fieldset>

        <div className={styles['words']}>
          <Field label={t.feedback.textLabel} className={styles['wordsField']}>
            {(control) => (
              <Textarea
                {...control}
                name="text"
                rows={6}
                maxLength={FEEDBACK_TEXT_MAX}
                placeholder={t.feedback.textPlaceholder}
                value={draft.text}
                onChange={(event) => change({ text: event.target.value })}
                className={styles['textarea']}
              />
            )}
          </Field>
          <div className={styles['wordsFoot']}>
            <HandNote lang={locale} className={styles['nudge']}>
              {t.feedback.textHint}
            </HandNote>
            <span className={styles['count']} aria-hidden="true">
              {t.feedback.textCount(draft.text.length, FEEDBACK_TEXT_MAX)}
            </span>
          </div>
        </div>

        <section
          className={cx(styles['stub'], draft.publish && styles['stubOpen'])}
          aria-labelledby="feedback-publish"
        >
          <Eyebrow id="feedback-publish" className={styles['stubEyebrow']}>
            {t.feedback.publishEyebrow}
          </Eyebrow>
          <p className={styles['why']}>{t.feedback.publishWhy}</p>
          <CheckboxField
            label={t.feedback.publishLabel(site)}
            checked={draft.publish}
            onChange={(publish) => change({ publish })}
          />
          {draft.publish ? (
            <div className={styles['publication']}>
              <div className={styles['signatureFields']}>
                <Field label={t.feedback.nameLabel} hint={t.feedback.nameHint}>
                  {(control) => (
                    <TextInput
                      {...control}
                      name="signatureName"
                      autoComplete="given-name"
                      maxLength={FEEDBACK_NAME_MAX}
                      value={draft.signatureName}
                      onChange={(event) => change({ signatureName: event.target.value })}
                    />
                  )}
                </Field>
                <SelectField
                  label={t.feedback.occasionLabel}
                  value={draft.occasion ?? ''}
                  options={[
                    { value: '', label: t.feedback.occasionNone },
                    ...FEEDBACK_OCCASIONS.map((occasion) => ({
                      value: occasion,
                      label: t.feedback.occasions[occasion],
                    })),
                  ]}
                  onChange={(value) =>
                    change({ occasion: value === '' ? null : (value as FeedbackOccasion) })
                  }
                />
              </div>
              <div className={styles['previewBlock']}>
                <p className={styles['previewLabel']}>
                  <span>{t.feedback.previewLabel}</span> {t.feedback.previewCaption}
                </p>
                <FeedbackPreview
                  rating={draft.rating}
                  text={draft.text}
                  signatureName={draft.signatureName}
                  occasion={draft.occasion}
                />
              </div>
              {tried && problem === 'publishNeedsText' ? (
                <p className={styles['error']} role="alert">
                  {t.feedback.publishNeedsText}
                </p>
              ) : null}
            </div>
          ) : null}
          <p className={styles['retract']}>{t.feedback.publishRetract}</p>
        </section>

        {failure === null ? null : (
          <Notice tone="danger" role="alert" variant="boxed">
            {failure}
          </Notice>
        )}

        <Button
          type="submit"
          variant="primary"
          size="lg"
          block
          loading={submit.isPending('feedback')}
          className={styles['submit']}
        >
          {t.feedback.submit}
        </Button>
      </form>
    </div>
  )
}

interface ThanksProps {
  readonly ask: FeedbackAskDto
  readonly feedback: MyFeedbackDto
  readonly site: string | null
}

/** After the button: the card folds onto its seal, and the words the host sent stay in view. */
function Thanks({ ask, feedback, site }: ThanksProps) {
  const t = useTranslations()
  const { locale } = useLocale()
  return (
    <div className={styles['page']}>
      <section className={cx(styles['carton'], styles['thanks'])} aria-labelledby="feedback-thanks">
        <Seal name={t.feedback.sealSent} icon="heart" />
        <Eyebrow>{t.feedback.thanksEyebrow}</Eyebrow>
        <h1 id="feedback-thanks" className={styles['title']} tabIndex={-1}>
          {t.feedback.thanksTitle}
        </h1>
        <Ornament />
        <HandNote lang={locale} size="xl">
          {t.feedback.thanksNote}
        </HandNote>
        {feedback.publish && site !== null ? (
          <>
            <p className={styles['why']}>{t.feedback.thanksPublished(site)}</p>
            <FeedbackPreview
              rating={feedback.rating}
              text={feedback.text}
              signatureName={feedback.signatureName ?? ''}
              occasion={feedback.occasion}
              className={styles['thanksPreview']}
            />
          </>
        ) : null}
        <Link className={styles['back']} to={`/admin/events/${encodeURIComponent(ask.eventSlug)}`}>
          {t.feedback.backToEvent}
        </Link>
      </section>
    </div>
  )
}

interface QuietProps {
  readonly title: string
  readonly body: string
  readonly action?: ReactNode
}

function Quiet({ title, body, action }: QuietProps) {
  const t = useTranslations()
  return (
    <div className={styles['page']}>
      <section className={cx(styles['carton'], styles['quiet'])} aria-labelledby="feedback-quiet">
        <Medallion icon="heart" />
        <h1 id="feedback-quiet" className={styles['quietTitle']}>
          {title}
        </h1>
        <Ornament />
        <p className={styles['why']}>{body}</p>
        {action ?? null}
        <Link className={styles['back']} to="/admin">
          {t.feedback.backToEvents}
        </Link>
      </section>
    </div>
  )
}
