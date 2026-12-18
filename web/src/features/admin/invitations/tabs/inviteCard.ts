import type { EventDto, GuestRsvpPageDto } from '../../../../lib/api/dto'
import { parseLocale, type Locale } from '../../../../lib/i18n/locale'
import { translationsFor } from '../../../../lib/i18n/translations'
import { circledWordOf, readableLink, shortMessageOf } from '../../../../lib/invite/cardTexts'
import { cardMomentsOf } from '../../../../lib/invite/programme'
import { deadlineLabel } from '../../../../lib/rsvp/rsvpTexts'
import {
  dayMonthLabel,
  dayMonthShortLabel,
  shortDayLabel,
  whenParts,
  type WhenParts,
} from '../../../../lib/invite/inviteTexts'
import type { PrintCardInvitation, PrintCardTexts } from '../../print/PrintCard'
import { hueOfHex } from '../../print/printKit'
import {
  DEFAULT_INVITE_DESIGN,
  DEFAULT_INVITE_FORMAT,
  type InviteFormat,
  type InvitePreferences,
} from './invitePreferences'
import type { InvitationTabProps } from './tabProps'

/**
 * What the invitation card says and wears, from the invitation and the host's choices on this
 * device (spec 29). One function for the paper and the image, so the two stay one look: the same
 * moment read in the same zone and language, the same short word, the same colour.
 *
 * Pure: no screen, no storage. `address` is the one thing that differs between the two: paper goes
 * to the guests the host chose and prints it, an image is posted where everyone sees it and hides
 * it unless the host says so.
 */
export interface InviteCardView {
  readonly lang: Locale
  readonly zone: string
  readonly when: WhenParts
  readonly design: NonNullable<InvitePreferences['design']>
  readonly format: InviteFormat
  readonly focusX: number
  readonly focusY: number
  /** The event's own colour, as CSS. */
  readonly eventColour: string
  /** The host's `#rrggbb`, or `null` for the event's. */
  readonly chosen: string | null
  /** The colour the card is drawn in. */
  readonly colour: string
  readonly hue: number
  /** The automatic short word, and what the field shows now. */
  readonly auto: string | null
  readonly isAuto: boolean
  readonly shown: string
  readonly texts: PrintCardTexts
  readonly invitation: PrintCardInvitation
}

/** The « tenue » line holds 40 characters: longer, it is cut at a word with an ellipsis. */
export const DRESS_MAX = 40

/** The year of the party in the invitation's zone (Cuvée's vintage). */
const yearOf = (startsAt: string, lang: Locale, zone: string): string | null => {
  const year = new Intl.DateTimeFormat(lang, { timeZone: zone, year: 'numeric' }).format(
    new Date(startsAt),
  )
  return /^\d{4}$/.test(year) ? year : null
}

export const inviteCardOf = (
  event: EventDto,
  invite: InvitationTabProps['invite'],
  preferences: InvitePreferences,
  options: {
    readonly showAddress: boolean
    /** What the replies' settings say (absent while they load): the stamp and the reply line read them. */
    readonly rsvp?: GuestRsvpPageDto | undefined
    /** A household's own moments (ids), for a card per household; `null`/absent shows them all. */
    readonly invited?: readonly string[] | null | undefined
  },
): InviteCardView => {
  const lang = parseLocale(invite.language) ?? 'fr'
  const card = translationsFor(lang).guestInvite.card
  const eventHue = event.settings.theme.accentHue
  const eventColour = `oklch(58% 0.14 ${eventHue})`
  const chosen = preferences.colour ?? null

  // Read in the invitation's own zone: the card is for the guests there, not for the host's desk.
  const zone = invite.timeZone ?? 'UTC'
  const when = whenParts(
    { startsAt: invite.startsAt, endsAt: invite.endsAt, timeZone: zone },
    lang,
    zone,
  )
  const auto = shortMessageOf(invite.message)
  const isAuto = preferences.short === undefined
  const shown = isAuto ? (auto ?? '') : (preferences.short ?? '')
  const printed = shortMessageOf(shown)
  const full = shortMessageOf(invite.message, Number.MAX_SAFE_INTEGER)
  const design = preferences.design ?? DEFAULT_INVITE_DESIGN
  const { rsvp } = options
  // The replies' own state decides what the card promises: a deadline the guest can no longer honour,
  // or a reply link while replies are off, is never printed (spec 46 §6.0).
  const replyOn = rsvp !== undefined && rsvp.state !== 'off'
  const reply = replyOn && rsvp.deadline !== null ? deadlineLabel(rsvp.deadline, lang) : null
  // The programme is an option of the card (the host's choice), the content of Carnet de bal.
  const moments =
    rsvp !== undefined && (preferences.programme === true || design === 'carnet')
      ? cardMomentsOf(
          rsvp.form.moments,
          { startsAt: invite.startsAt, endsAt: invite.endsAt, timeZone: zone },
          lang,
          options.invited ?? null,
        )
      : []
  const dressBlock = invite.practicalInfo.find((block) => block.kind === 'dress')
  const dress =
    preferences.dress === true && dressBlock !== undefined
      ? shortMessageOf(dressBlock.text, DRESS_MAX)
      : null

  return {
    lang,
    zone,
    when,
    design,
    format: preferences.format ?? DEFAULT_INVITE_FORMAT,
    focusX: preferences.focusX ?? 50,
    focusY: preferences.focusY ?? 50,
    eventColour,
    chosen,
    colour: chosen ?? eventColour,
    hue: chosen === null ? eventHue : (hueOfHex(chosen) ?? eventHue),
    auto,
    isAuto,
    shown,
    texts: {
      title: invite.title ?? event.name,
      tagline: null,
      note: null,
      date: null,
      table: null,
    },
    invitation: {
      eyebrow: card.eyebrow,
      day: when.day,
      dayShort: shortDayLabel(new Date(invite.startsAt), lang, zone),
      dayLong: dayMonthLabel(new Date(invite.startsAt), lang, zone),
      dayMonth: dayMonthShortLabel(new Date(invite.startsAt), lang, zone),
      moreLabel: card.more,
      hours: when.hours,
      venue: invite.venueName,
      address: options.showAddress ? invite.address : null,
      message: printed,
      more: full !== null && full !== printed ? card.more : null,
      link: card.link(readableLink(invite.url)),
      year: yearOf(invite.startsAt, lang, zone),
      moments,
      dress,
      circled: circledWordOf(printed, preferences.circled),
      stamp: preferences.stamp ?? 'venez',
      eco: preferences.eco === true,
      collar: preferences.collar ?? 'line',
      reply,
      replyOn,
      short: false,
    },
  }
}
