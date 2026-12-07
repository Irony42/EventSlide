import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { LoadFailure, Pending } from '../../design-system/components/Async'
import { Button } from '../../design-system/components/Button'
import { HostEventsLink } from '../../app/HostEventsLink'
import { isEventLogoUrl } from '../../lib/brand'
import { canManageEvent } from '../../lib/eventLifecycle'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { LogoField } from './components/LogoField'
import { useEvent } from './hooks/useEventData'
import styles from './WelcomePage.module.css'

/**
 * The screen a new event opens on (surface: the host's laptop, the moment after « Créer
 * l'évènement »).
 *
 * A short "what next" (revue UX 07/12, H12): the date, while the event has none (the link goes to
 * Réglages › Horaires, where it is set), then the logo, because the guest's page, the room's screen,
 * the invitation and the printed QR all carry it. Both are skippable and nothing is said twice:
 * `LogoField` already says where the logo appears. It sends nothing of its own: `LogoField` is the
 * same control, and the same endpoint, as on the Apparence page.
 *
 * Owner only, on an event that can still change: anyone else who reaches this address is sent to
 * the event's page, which is where the host goes next either way.
 */
export function WelcomePage() {
  const t = useTranslations()
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const { data: event, loading, error, reload, replace } = useEvent(slug)
  const [uploading, setUploading] = useState(false)
  const home = `/admin/events/${encodeURIComponent(slug)}`

  if (event === null) {
    if (loading) return <Pending label={t.admin.eventLoading} />
    return (
      <div className={styles['page']}>
        <LoadFailure
          message={error ?? t.errors.unknown}
          onRetry={reload}
          as="h1"
          secondaryAction={<HostEventsLink />}
        />
      </div>
    )
  }

  // A presentation of the rule, not the rule: the logo routes themselves are the owner's and
  // refuse an archived event. The screen is for the moment right after the creation, so anything
  // but a draft goes to the event page (« est créé » would be false later), and so does a moderator.
  if (!canManageEvent(event.role) || event.status !== 'draft') {
    return <Navigate to={home} replace />
  }

  const copy = t.admin.welcome
  const hasLogo = isEventLogoUrl(event.settings.brand?.logoUrl)
  // Any date the host gave: the printed start (never sent by the create form) or the automatic opening.
  const hasDate = event.startsAt !== null || event.scheduledOpenAt !== null

  return (
    <div className={styles['page']}>
      <h1 className={styles['title']}>{copy.title(event.name)}</h1>
      <p className={styles['lead']}>{copy.lead}</p>

      {hasDate ? null : (
        <section className={styles['date']} aria-labelledby="welcome-date">
          <h2 id="welcome-date" className={styles['dateTitle']}>
            {copy.dateTitle}
          </h2>
          <p className={styles['dateHint']}>{copy.dateHint}</p>
          <Link
            className={styles['dateLink']}
            to={`${home}/settings#schedule`}
            replace
            aria-disabled={uploading}
            // Held like the button below while the logo is on its way: leaving now would drop the upload.
            onClick={(event) => {
              if (uploading) event.preventDefault()
            }}
          >
            {copy.dateLink}
          </Link>
        </section>
      )}

      <LogoField
        slug={slug}
        logoUrl={event.settings.brand?.logoUrl}
        disabled={false}
        onChanged={replace}
        onBusyChange={setUploading}
      />

      <div className={styles['actions']}>
        {/* « Plus tard » is the way out of a step the host may not want; « Continuer » is the
            primary action only once there is a logo to go on with. */}
        {/* Held while the file is on its way: leaving now would land on an event page that still asks. */}
        <Button
          disabled={uploading}
          variant={hasLogo ? 'primary' : 'secondary'}
          onClick={() => navigate(home, { replace: true })}
        >
          {hasLogo ? copy.continue : copy.later}
        </Button>
      </div>
    </div>
  )
}
