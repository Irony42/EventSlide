import type { ComponentType } from 'react'
import type { IconName } from '../../../design-system/components/Icon'
import type { EventSettingsPatch } from '../../../lib/api/client'
import type { EventSettingsDto } from '../../../lib/api/dto'
import type { UiText } from '../../../lib/i18n/translations'

/**
 * What the panel hands a section (spec 13, §6).
 *
 * `settings` is what the screen shows **now**: the server's last answer with the host's pending
 * changes laid over it, so a control moves at once and goes back to the saved value if the save
 * fails. `save` takes **only the field that changed**: the server merges the `wall` group per
 * key and the panel and the settings page write at different moments.
 */
export interface WallPanelContext {
  readonly slug: string
  readonly settings: EventSettingsDto
  /** The day an ambiance's season is judged on: the event's own date, or today. */
  readonly seasonDay: Date
  readonly save: (patch: EventSettingsPatch) => void
  readonly screen: ScreenControls
}

/**
 * One section of the panel, declared by its own file in `./sections/` and nothing else
 * (`wallPanelSections.ts` collects them): adding one is adding a file, not touching the panel.
 * The names and the order of the first six sections were fixed for the whole batch (spec 13, §3); a later spec slots in between with its own number (Annonces is 55).
 */
export interface WallPanelSection {
  readonly id: string
  /** 10 Affichage, 20 Ambiance, 30 QR code, 40 A l'ecran, 50 Defi photo, 55 Annonces, 60 Son. */
  readonly order: number
  readonly title: (text: UiText) => string
  /** The glyph of the section's badge and of its button in the drawer's jump row (spec 17). */
  readonly icon: IconName
  /** The current value, one short line under the title; `null` or absent when the section has none. */
  readonly summary?: (text: UiText, settings: EventSettingsDto) => string | null
  readonly Component: ComponentType<WallPanelContext>
}

/**
 * What only **this screen** does (spec 13, section "Cet écran seulement"): not saved, lost at
 * the next reload. Handed to the panel by the wall page, which owns each of these.
 */
export interface ScreenControls {
  readonly paused: boolean
  readonly onTogglePause: () => void
  /**
   * Set while the wall remote control holds every screen (spec 40): the panel says so and offers the
   * same command as the phone. `failure` is the sentence for the last refused attempt, if any.
   */
  readonly remotePause: {
    readonly onResume: () => void
    readonly pending: boolean
    readonly failure: string | null
  } | null
  readonly onToggleFullscreen: () => void
  /** The layout this screen shows now, in the room's language, and the `L` key's own action. */
  readonly layoutName: string
  readonly onCycleLayout: () => void
  /** Set while the `L` key has put this screen on a layout of its own; `onReset` goes back to the event's. */
  readonly localLayout: { readonly onReset: () => void } | null
  /** `null` when there is no corner card to put away (closed event, empty wall, no invitation). */
  /** The speakers of this screen (spec 12): whether the browser lets it play, and the gesture that allows it. */
  readonly sound: { readonly active: boolean; readonly onActivate: () => void }
  readonly qr: { readonly hidden: boolean; readonly onToggle: () => void } | null
}
