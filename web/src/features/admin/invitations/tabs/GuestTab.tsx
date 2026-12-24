import { useState } from 'react'
import { GuestInvitation } from '../../../../app/GuestInvitation'
import { NO_RSVP_PAGE } from '../../../../lib/rsvp/rsvpDraft'
import { Button } from '../../../../design-system/components/Button'
import { themeSurfaceProps } from '../../../../design-system/eventTheme'
import { Notice } from '../../../../design-system/components/Notice'
import { useToast } from '../../../../design-system/components/useToast'
import type { GuestInvitePageDto } from '../../../../lib/api/dto'
import { copyToClipboard } from '../../../../lib/clipboard'
import { LocaleOverride } from '../../../../lib/i18n/LocaleProvider'
import { DEFAULT_LOCALE, parseLocale } from '../../../../lib/i18n/locale'
import { useTranslations } from '../../../../lib/i18n/useTranslations'
import { PreviewBox } from './PreviewBox'
import type { OutputProps } from './tabProps'
import { useFitScale } from './useFitScale'
import styles from './GuestTab.module.css'

type Moment = GuestInvitePageDto['state']
const MOMENTS: readonly Moment[] = ['upcoming', 'joinable', 'over']

/** The phone's own width, in CSS pixels: the page is drawn at it and shrunk to the room. */
const PHONE_WIDTH = 375
/** A phone is about twice as tall as wide. */
const PHONE_RATIO: readonly [number, number] = [9, 18.5]
const PHONE_HEIGHT = Math.round((PHONE_WIDTH * PHONE_RATIO[1]) / PHONE_RATIO[0])

/**
 * The guest's page, shown the way a guest sees it (spec 29): what opens at the link or the QR code,
 * in a phone frame, from **what the host is typing** (not only what is saved). The page is the one
 * the guest sees (`app/GuestInvitation`), fed with the draft; the server's `state` is the one thing
 * it cannot know here, so the host picks the moment (before, during, after) to look at each.
 * Surface: the host's laptop. The frame is out of reach of the keyboard and the pointer: nothing in
 * it can be pressed, and nothing is sent anywhere.
 */
export function GuestTab({ event, invite, rsvp, children }: OutputProps) {
  const t = useTranslations()
  const text = t.guestInvite.host
  const toast = useToast()
  // Read once: the preview does not tick, and the render stays the same for the same draft.
  const [readAt] = useState(() => Date.now())
  const [moment, setMoment] = useState<Moment>('upcoming')
  const [frame, scale] = useFitScale(PHONE_WIDTH)
  const language = parseLocale(invite.language) ?? DEFAULT_LOCALE

  const page: GuestInvitePageDto = {
    // The preview is the card, not the page: the "Create your wall" line is not part of it.
    signupInvite: false,
    state: moment,
    title: invite.title ?? event.name,
    when: {
      startsAt: invite.startsAt,
      startTimeKnown: invite.startTimeKnown,
      endsAt: invite.endsAt,
      timeZone: invite.timeZone ?? 'UTC',
    },
    venueName: invite.venueName,
    // What the server says of an evening that is over: no address, no word.
    // The host sees the address even when it is kept for those who come: their preview is of a "yes".
    ...(moment === 'over'
      ? {}
      : { address: invite.address, message: invite.message, practicalInfo: invite.practicalInfo }),
    language: invite.language,
    accentHue: event.settings.theme.accentHue,
    // The look of the event, never its venue photograph (the page's own rule, spec 42).
    theme: {
      accentHue: event.settings.theme.accentHue,
      fonts: event.settings.theme.fonts,
      frame: event.settings.theme.frame,
      ambiance: event.settings.theme.ambiance,
      ...(event.settings.theme.custom === undefined ? {} : { custom: event.settings.theme.custom }),
    },
    // The host's own preview shows no answering block until the panel of the replies exists.
    rsvp: rsvp ?? NO_RSVP_PAGE,
    ...(moment === 'joinable' ? { joinUrl: `/join/${event.joinCode}` } : {}),
  }

  // The screen wears the ambiance's ground (grade and photograph), as the real page does through the
  // root, which a preview must not touch: the marker keeps it from re-skinning the host's own page.
  // Never the venue's own photograph, which the invitation does not carry (spec 42, 2.8).
  const screen = themeSurfaceProps({ ...page.theme, groundUrl: null }, 'guest', { preview: true })

  const copy = async () => {
    const copied = await copyToClipboard(invite.url)
    toast.show(copied ? text.copied : text.copyFailed, { tone: copied ? 'success' : 'warning' })
  }

  const options = (
    <div className={styles['controls']}>
      <fieldset className={styles['group']}>
        <legend className={styles['legend']}>{text.guestStateLegend}</legend>
        {MOMENTS.map((choice) => (
          <label key={choice} className={styles['radio']}>
            <input
              type="radio"
              name="invite-guest-moment"
              value={choice}
              checked={moment === choice}
              onChange={() => setMoment(choice)}
            />
            {choice === 'upcoming'
              ? text.guestStateUpcoming
              : choice === 'joinable'
                ? text.guestStateJoinable
                : text.guestStateOver}
          </label>
        ))}
      </fieldset>
      <p className={styles['help']}>{text.guestHelp}</p>
      <Notice tone="accent" variant="boxed">
        {text.openNote}
      </Notice>
    </div>
  )

  const actions = (
    <div className={styles['actions']}>
      <Button
        variant="primary"
        onClick={() => window.open(invite.url, '_blank', 'noopener,noreferrer')}
      >
        {text.guestOpen}
      </Button>
      <Button onClick={() => void copy()}>{text.guestCopy}</Button>
    </div>
  )

  const preview = (
    <PreviewBox ratio={PHONE_RATIO} maxWidth={PHONE_WIDTH} label={text.guestPreviewLabel}>
      <div ref={frame} {...screen} data-template-preview="invitation" className={styles['phone']}>
        <div
          className={styles['scaled']}
          style={{
            transform: `scale(${scale})`,
            width: `${PHONE_WIDTH}px`,
            height: `${PHONE_HEIGHT}px`,
          }}
        >
          {/* Scrolls like a phone does; what is inside cannot be reached, so nothing is pressed or sent. */}
          <div
            {...screen}
            data-template-preview="invitation"
            className={styles['screen']}
            tabIndex={0}
            role="group"
            aria-label={text.guestPreviewLabel}
          >
            <div inert>
              <LocaleOverride locale={language}>
                <GuestInvitation
                  page={page}
                  token="preview"
                  readAt={readAt}
                  interactive={false}
                  preview
                  previewName={t.rsvp.host.previewName}
                />
              </LocaleOverride>
            </div>
          </div>
        </div>
      </div>
    </PreviewBox>
  )

  return <>{children({ preview, options, actions })}</>
}
