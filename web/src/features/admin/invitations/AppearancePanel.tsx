import type { EventDto, GuestRsvpPageDto } from '../../../lib/api/dto'
import { useTranslations } from '../../../lib/i18n/useTranslations'
import { INVITE_COLLARS, INVITE_STAMPS } from './tabs/invitePreferences'
import { circleCandidates } from '../../../lib/invite/cardTexts'
import {
  OFFERED_INVITATION_DESIGNS,
  invitationUsesPhoto,
  isInvitationDesign,
} from '../../../lib/print/printDesigns'
import { DesignPicker, PhotoControls } from '../print/PrintCardControls'
import { inviteCardOf } from './tabs/inviteCard'
import type { InvitationTabProps } from './tabs/tabProps'
import type { InviteLook } from './useInvitePreferences'
import { CardColourPicker } from './CardColourPicker'
import { Disclosure } from './Disclosure'
import styles from './AppearancePanel.module.css'

export interface AppearancePanelProps {
  readonly event: EventDto
  /** The invitation as it is being written, once it can be shown. */
  readonly invite: InvitationTabProps['invite']
  readonly look: InviteLook
  /** The replies' settings once loaded: the thumbnail says « Réponse avant… » as the printed card does. */
  readonly rsvp?: GuestRsvpPageDto
}

/**
 * "L'apparence": the model, the colour and the photograph, set **once** for the card and the image
 * (they were in the print tab, and the image borrowed them from there). Each choice is on the
 * preview at once and kept on this device.
 */
export function AppearancePanel({ event, invite, look, rsvp }: AppearancePanelProps) {
  const t = useTranslations()
  const text = t.guestInvite.host
  const card = t.guestInvite.card
  const { preferences, update, updateSoft, photoUrl, photoKept, choosePhoto } = look
  const view = inviteCardOf(event, invite, preferences, { showAddress: true, rsvp })
  const { lang, design, focusX, focusY, eventColour, chosen, hue, texts, invitation } = view

  const setCircled = (word: string | null) => {
    const { circled: _dropped, ...rest } = preferences
    update(word === null ? rest : { ...rest, circled: word })
  }
  const candidates = circleCandidates(view.shown === '' ? null : view.shown)

  const setColour = (colour: string | null) => {
    const { colour: _dropped, ...rest } = preferences
    update(colour === null ? rest : { ...rest, colour })
  }

  return (
    <div className={styles['group']}>
      {/* The thumbnails are small cards with layers of their own: kept under what sticks over them. */}
      <div className={styles['designs']}>
        <DesignPicker
          design={design}
          onDesign={(chosenDesign) => {
            if (isInvitationDesign(chosenDesign)) update({ ...preferences, design: chosenDesign })
          }}
          previewTexts={texts}
          steps={false}
          photoUrl={photoUrl}
          focusX={focusX}
          focusY={focusY}
          accentHue={hue}
          colour={chosen}
          eventColour={eventColour}
          locale={lang}
          designs={OFFERED_INVITATION_DESIGNS}
          invitation={invitation}
          name="invite-design"
        />
      </div>

      <CardColourPicker chosen={chosen} eventColour={eventColour} onColour={setColour} />

      {design === 'seyes' && candidates.length > 0 ? (
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{text.circledLegend}</legend>
          <p className={styles['help']}>{text.circledHint}</p>
          <div className={styles['words']}>
            <label className={styles['word']}>
              <input
                type="radio"
                name="invite-circled"
                checked={preferences.circled === undefined}
                onChange={() => setCircled(null)}
              />
              {text.circledAuto}
            </label>
            {candidates.map((word) => (
              <label key={word} className={styles['word']}>
                <input
                  type="radio"
                  name="invite-circled"
                  checked={preferences.circled?.toLowerCase() === word.toLowerCase()}
                  onChange={() => setCircled(word)}
                />
                {word}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {design === 'roneo' ? (
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{text.stampLegend}</legend>
          <p className={styles['help']}>{text.stampHint}</p>
          <div className={styles['words']}>
            {INVITE_STAMPS.map((stamp) => (
              <label key={stamp} className={styles['word']}>
                <input
                  type="radio"
                  name="invite-stamp"
                  checked={(preferences.stamp ?? 'venez') === stamp}
                  onChange={() => {
                    const { stamp: _dropped, ...rest } = preferences
                    update(stamp === 'venez' ? rest : { ...rest, stamp })
                  }}
                />
                {stamp === 'venez' ? card.stampVenez : card.stampFree}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {design === 'bocal' ? (
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{text.ecoLegend}</legend>
          <p className={styles['help']}>{text.ecoHint}</p>
          <label className={styles['word']}>
            <input
              type="checkbox"
              checked={preferences.eco === true}
              onChange={(event) => {
                const { eco: _dropped, ...rest } = preferences
                update(event.target.checked ? { ...rest, eco: true } : rest)
              }}
            />
            {text.ecoLabel}
          </label>
        </fieldset>
      ) : null}

      {design === 'cuvee' ? (
        <fieldset className={styles['group']}>
          <legend className={styles['legend']}>{text.collarLegend}</legend>
          <p className={styles['help']}>{text.collarHint}</p>
          <div className={styles['words']}>
            {INVITE_COLLARS.map((collar) => (
              <label key={collar} className={styles['word']}>
                <input
                  type="radio"
                  name="invite-collar"
                  checked={(preferences.collar ?? 'line') === collar}
                  onChange={() => {
                    const { collar: _dropped, ...rest } = preferences
                    update(collar === 'line' ? rest : { ...rest, collar })
                  }}
                />
                {collar === 'line' ? text.collarLine : text.collarFull}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {invitationUsesPhoto(design) ? (
        <Disclosure
          id="photo"
          title={t.admin.printKitPhoto}
          summary={photoUrl === null ? text.photoNone : text.photoChosen}
        >
          <PhotoControls
            photoUrl={photoUrl}
            onPhoto={choosePhoto}
            focusX={focusX}
            focusY={focusY}
            onFocus={(axis, value) => updateSoft({ ...preferences, [axis]: value })}
            hint={text.photoHint}
            notKept={photoKept ? undefined : text.photoNotKept}
          />
        </Disclosure>
      ) : null}
    </div>
  )
}
