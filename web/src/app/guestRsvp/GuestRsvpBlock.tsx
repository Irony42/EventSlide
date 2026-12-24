import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { AbsentNote } from './AbsentNote'
import { Button } from '../../design-system/components/Button'
import { Icon, type IconName } from '../../design-system/components/Icon'
import { Notice } from '../../design-system/components/Notice'
import { RingTile } from '../../design-system/components/RingTile'
import { Seal } from '../../design-system/components/Seal'
import { Spinner } from '../../design-system/components/Spinner'
import { Stub } from '../../design-system/components/Stub'
import type { GuestRsvpInput } from '../../lib/api/client/invite'
import type { GuestOwnRsvpDto, GuestRsvpPageDto } from '../../lib/api/dto'
import { copyToClipboard } from '../../lib/clipboard'
import { messageForCode } from '../../lib/i18n/translations'
import { useTranslations } from '../../lib/i18n/useTranslations'
import { useAbout } from '../../lib/useAbout'
import {
  EMPTY_DRAFT,
  bump,
  draftOf,
  householdForm,
  inputOf,
  maxPeople,
  peopleOfDraft,
  personName,
  toggleMoment,
  type RsvpAnswer,
  type RsvpDraft,
} from '../../lib/rsvp/rsvpDraft'
import { ownReplyLink } from '../../lib/rsvp/rsvpDevice'
import {
  deadlineLabel,
  firstNameOf,
  greetingNameOf,
  momentLabels,
  namesItsHousehold,
  nameToSend,
  nameTyped,
  personalFirstNameOf,
  proofLine,
  recapLine,
  recapLines,
} from '../../lib/rsvp/rsvpTexts'
import styles from './GuestRsvpBlock.module.css'
import { GuestRsvpRecover } from './GuestRsvpRecover'
import { useGuestRsvp } from './useGuestRsvp'

/**
 * "Serez-vous là ?": what a guest does at the invitation's link once the host asks for an answer
 * (spec 30, lot 1). Surface: the guest's phone, one thumb, bad Wi-Fi: the buttons are 44 px tall,
 * the form is the same screen as the buttons, and the page works without any memory of the device.
 *
 * **Every state of the window**, as the server says it (`state`): `open` (ask, or show the reply
 * with "Modifier"), `closed` ("Les réponses sont closes", with the reply when the device knows it),
 * `off` (nothing, unless the device holds a reply: then a banner, so the right to erase stays
 * reachable on the evening and after). The words are plain text, never a link.
 *
 * Not interactive in the host's preview (`interactive={false}`): it draws the block from the page it
 * is given and reads and sends nothing.
 */

export interface GuestRsvpBlockProps {
  readonly rsvp: GuestRsvpPageDto
  readonly token: string
  /** The reader's language tag (the invitation follows the reader), for the deadline's date. */
  readonly locale: string
  readonly interactive?: boolean
  /** The host's preview shows the form open on a "yes", this name typed in. */
  readonly previewName?: string
  /**
   * Asks the page to read the invitation again: the host changed the form while this one was open
   * (a menu or a choice is gone), so what the guest typed is kept and the form is read anew.
   */
  readonly onStale?: () => void
  /** Tells the page the name this device's reply was given under (or `null`), for the join screen. */
  readonly onKnownName?: (name: string | null) => void
  /** The page left the address out (spec 33): ask for it with this device's reply. */
  readonly wantsAddress?: boolean
  /** Tells the page the address the box gave for this device's reply, or `null` (spec 33). */
  readonly onAddress?: (address: string | null) => void
  /**
   * Tells the page the moments of the household whose link opened it, `null` for the common
   * link, or `undefined` while the link is still being read (spec 33): the programme then shows
   * only the household's own, and nothing before it knows them.
   */
  readonly onHouseholdMoments?: (ids: readonly string[] | null | undefined) => void
}

/** The question a refusal is about. A refusal that is about none stays by the send button (spec 55, 3.11). */
type Field = 'name' | 'party' | 'moments' | 'people' | 'diet' | 'questions' | 'message'

const FIELD_OF: Readonly<Record<string, Field>> = {
  'rsvp.nameEmpty': 'name',
  'rsvp.nameInvalid': 'name',
  'rsvp.nameTooLong': 'name',
  'rsvp.adultsRequired': 'party',
  'rsvp.partyTooBig': 'party',
  'rsvp.countInvalid': 'party',
  'rsvp.momentsRequired': 'moments',
  'rsvp.momentsInvalid': 'moments',
  'rsvp.companionsInvalid': 'people',
  'rsvp.companionTooLong': 'people',
  'rsvp.companionsTooMany': 'people',
  'rsvp.mealsInvalid': 'people',
  'rsvp.mealsTooMany': 'people',
  'rsvp.dietInvalid': 'diet',
  'rsvp.dietTooLong': 'diet',
  'rsvp.answersInvalid': 'questions',
  'rsvp.answerTooLong': 'questions',
  'rsvp.messageInvalid': 'message',
  'rsvp.messageTooLong': 'message',
  'rsvp.messageTooManyLines': 'message',
}

const CHOICES: readonly RsvpAnswer[] = ['yes', 'maybe', 'no']

/** The glyph over each answer's word: the word is the tile's name, the glyph is decoration. */
const CHOICE_ICON: Readonly<Record<RsvpAnswer, IconName>> = {
  yes: 'heart',
  maybe: 'question',
  no: 'close',
}

function Stepper({
  label,
  hint,
  value,
  onLess,
  onMore,
  less,
  more,
}: {
  readonly label: string
  readonly hint?: string
  readonly value: number
  readonly onLess: () => void
  readonly onMore: () => void
  readonly less: string
  readonly more: string
}) {
  return (
    <div className={styles['stepper']}>
      <div>
        <span>{label}</span>
        {hint === undefined ? null : <small>{hint}</small>}
      </div>
      <div className={styles['count']}>
        <button type="button" onClick={onLess} aria-label={`${less} · ${label}`}>
          −
        </button>
        <output aria-label={label}>{value}</output>
        <button type="button" onClick={onMore} aria-label={`${more} · ${label}`}>
          +
        </button>
      </div>
    </div>
  )
}

export function GuestRsvpBlock({
  rsvp,
  token,
  locale,
  interactive = true,
  previewName,
  onStale,
  onKnownName,
  wantsAddress = false,
  onAddress,
  onHouseholdMoments,
}: GuestRsvpBlockProps) {
  const all = useTranslations()
  const t = all.rsvp.guest
  const state = useGuestRsvp(token, interactive, wantsAddress, onStale)
  const [draft, setDraft] = useState<RsvpDraft>(
    interactive ? EMPTY_DRAFT : { ...EMPTY_DRAFT, answer: 'yes', name: previewName ?? '' },
  )
  const [website, setWebsite] = useState('')
  const [editingRequested, setEditing] = useState(false)
  const [asking, setAsking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [deleted, setDeleted] = useState(false)
  // The address (spec 45): offered when the box sends mail to guests and the invitation allows it. Kept out of
  // the draft: it is not part of what a reply says, and it is never shown back, only masked.
  const boxMails = useAbout().features.guestMail === true && rsvp.mailOffered && interactive
  // The server said the mails are off for this invitation since the page was read (`409 rsvp.emailOff`): the field
  // goes, the draft stays, and the guest sends the reply again without an address.
  const [mailRefused, setMailRefused] = useState(false)
  // A new or changed address may be typed; letting the held one go is offered whatever the box says now.
  const mailOffered = boxMails && !mailRefused
  const mailEmailRef = useRef<HTMLInputElement>(null)
  const mailHintId = useId()
  const mailErrorId = useId()
  const [wantsMail, setWantsMail] = useState(false)
  const [mailAddress, setMailAddress] = useState('')
  const [stopMail, setStopMail] = useState(false)

  // A household answers with the host's form, its own places as the ceiling and the counter always asked.
  const household = state.household
  const form = household === null ? rsvp.form : householdForm(rsvp.form, household)
  // The link tells the page who is answering: the household greets it, and is the name of a reply
  // whose sender types none. The field itself asks a person's first name, and stays empty.
  const householdName = household?.name ?? null
  const [nameSeeded, setNameSeeded] = useState(false)
  if (householdName !== null && !nameSeeded) {
    setNameSeeded(true)
    // The household's own places are what it most likely comes with: the counter starts there.
    const places = household?.places ?? 1
    setDraft((current) => ({
      ...current,
      adults: current.adults === EMPTY_DRAFT.adults ? places : current.adults,
    }))
  }
  // What an empty form is: a household's places stay counted after a send or an erasure.
  const emptyDraft: RsvpDraft =
    household === null ? EMPTY_DRAFT : { ...EMPTY_DRAFT, adults: household.places }
  const knownName = state.own?.reply.name ?? null
  useEffect(() => {
    onKnownName?.(knownName)
  }, [knownName, onKnownName])
  useEffect(() => {
    onAddress?.(state.address)
  }, [state.address, onAddress])
  // One string for the effect: a new array of the same ids is no change.
  const householdMoments =
    household !== null
      ? household.moments.map((m) => m.id).join(',')
      : state.phase === 'reading' || state.householdUnread
        ? undefined
        : null
  useEffect(() => {
    onHouseholdMoments?.(
      householdMoments === undefined || householdMoments === null
        ? householdMoments
        : householdMoments === ''
          ? []
          : householdMoments.split(','),
    )
  }, [householdMoments, onHouseholdMoments])
  const failureCode = state.failure
  // Adjusted while rendering, like the household's name below: the refusal is remembered once it is read.
  if (failureCode === 'rsvp.emailOff' && !mailRefused) setMailRefused(true)
  useEffect(() => {
    if (failureCode === 'rsvp.emailInvalid') mailEmailRef.current?.focus()
  }, [failureCode])
  // The server ignores a moment the form (or the household) no longer has, so "none chosen" after
  // something was ticked means the page is stale; the plain "forgot to tick" case is not.
  const momentsStale = failureCode === 'rsvp.momentsRequired' && draft.moments.length > 0
  const refreshHousehold = state.refreshHousehold
  const hasHousehold = household !== null
  useEffect(() => {
    if (failureCode === 'rsvp.mealNotOffered' || failureCode === 'rsvp.answerNotAnOption') {
      onStale?.()
    }
  }, [failureCode, onStale])
  useEffect(() => {
    if (!momentsStale) return
    onStale?.()
    if (hasHousehold) refreshHousehold()
  }, [momentsStale, onStale, hasHousehold, refreshHousehold])
  const formRef = useRef<HTMLFormElement>(null)
  // Counts the sends, so a refusal the form repeats without asking the server takes the guest back too.
  const [sends, setSends] = useState(0)
  const fieldErrorId = useId()
  const momentsHintId = useId()
  const householdHintId = useId()
  const momentsGoneId = useId()
  // A refusal drawn under a question takes the screen and the focus to it (spec 55, 3.11).
  useEffect(() => {
    if (failureCode === null) return
    const field = formRef.current
      ?.querySelector(`[id="${fieldErrorId}"]`)
      ?.closest<HTMLElement>('[data-field]')
    if (!field) return
    field
      .querySelector<HTMLElement>('input, select, textarea, button')
      ?.focus({ preventScroll: true })
    field.scrollIntoView?.({ block: 'center' })
  }, [failureCode, sends, fieldErrorId])
  const open = rsvp.state === 'open' || rsvp.state === 'full'
  const own = state.own
  // A reply that vanished while it was being changed (a deletion elsewhere) ends the change.
  const editing = editingRequested && own !== null

  if (state.phase === 'reading') {
    return (
      <section className={styles['block']} aria-busy="true">
        <Spinner size="sm" label={t.title} />
      </section>
    )
  }

  // The household's link could not be read (the network, not a refusal): say so, and let the guest ask again.
  if (state.householdUnread) {
    return (
      <section className={styles['block']}>
        <Notice tone="warning" variant="boxed" role="alert">
          {t.householdFailed}
        </Notice>
        <Button variant="secondary" size="lg" block onClick={state.retryHousehold}>
          {t.householdRetry}
        </Button>
      </section>
    )
  }

  // What a link that opens nothing says, whatever state the replies are in: a household that follows a
  // dead or cut-off link must know why it is asked as a stranger.
  const deadText = state.householdGone
    ? t.householdGone
    : state.householdIncomplete
      ? t.householdIncomplete
      : null
  const recoverNotice = state.recoverExpired ? (
    <p className={styles['deleted']} role="alert">
      {t.recoverExpired}
    </p>
  ) : state.recoverFailed ? (
    <div className={styles['deleted']} role="alert">
      <p>{t.recoverOpenFailed}</p>
      <Button type="button" onClick={state.retryRecover}>
        {t.recoverRetry}
      </Button>
    </div>
  ) : null

  const deadNotice =
    deadText === null || deleted ? null : (
      <p className={styles['deleted']} role="status">
        {deadText}
      </p>
    )

  // Nothing is asked, and nothing is held: the page is the invitation alone.
  if (rsvp.state === 'off' && own === null && !deleted) {
    return deadNotice === null ? null : <section className={styles['block']}>{deadNotice}</section>
  }

  const failureText = (code: string | null): string | null =>
    code === null
      ? null
      : code === 'network'
        ? t.failed
        : code === 'busy'
          ? t.busy
          : code === 'request.tooLarge'
            ? t.tooLarge
            : messageForCode(code, all)

  const failure = failureText(state.failure)
  const set = (patch: Partial<RsvpDraft>) => setDraft((current) => ({ ...current, ...patch }))
  const choose = (answer: RsvpAnswer) => {
    state.clearFailure()
    set({ answer })
  }

  /** The form only exists once an answer is chosen, so the answer is the one it is built for. */
  const send = (answer: RsvpAnswer) => async (event: FormEvent) => {
    event.preventDefault()
    setSends((count) => count + 1)
    // An empty name is the form's to refuse: no round trip to be told what the screen already knows.
    const name = nameToSend(draft.name, householdName)
    if (name === '') {
      state.reject('rsvp.nameEmpty')
      return
    }
    const typed = mailAddress.trim()
    // The address rides with the reply: a new one, a different one, or `null` to let it go. Nothing typed
    // and nothing ticked leaves what the reply holds as it is.
    const mailPart: Pick<GuestRsvpInput, 'email'> = !interactive
      ? {}
      : heldMail !== null
        ? stopMail
          ? { email: null }
          : typed === '' || !mailOffered
            ? {}
            : { email: typed }
        : wantsMail && mailOffered
          ? { email: typed }
          : {}
    const input: GuestRsvpInput = { ...inputOf({ ...draft, name, answer }, form), ...mailPart }
    // A reply that brings people comes to at least one moment, as the server judges it: no round
    // trip to be told what the screen already shows (the stale-page case is read from the same code).
    if (answer !== 'no' && input.moments !== undefined && input.moments.length === 0) {
      state.reject('rsvp.momentsRequired')
      return
    }
    const ok =
      editing && own !== null ? await state.update(own, input) : await state.submit(input, website)
    if (ok) {
      setEditing(false)
      setDraft(emptyDraft)
      setWantsMail(false)
      setMailAddress('')
      setStopMail(false)
    }
  }

  const startEditing = (current: GuestOwnRsvpDto) => {
    state.clearFailure()
    const asked = draftOf(current, form, { clamp: true })
    setDraft({ ...asked, name: nameTyped(asked.name, householdName) })
    setWantsMail(false)
    setMailAddress('')
    setStopMail(false)
    setEditing(true)
    setAsking(false)
  }

  const erase = async () => {
    if (own !== null && (await state.remove(own))) {
      setAsking(false)
      setEditing(false)
      setDeleted(true)
      setDraft(emptyDraft)
    }
  }

  const copy = async (editToken: string) => {
    const link = ownReplyLink(window.location.origin, token, editToken)
    setCopied(await copyToClipboard(link))
  }

  /** Who is answering, when the link is a household's: greeted as the block's title, its places under it. */
  const greeting =
    household === null ? null : (
      <div className={styles['household']}>
        <h2>{t.householdGreeting(household.name)}</h2>
        <p>{t.householdPlaces(household.places)}</p>
        {/* A shared phone: whoever holds it can drop the household from this device. */}
        <Button variant="ghost" size="sm" onClick={state.forgetDevice}>
          {t.householdNotYours}
        </Button>
        {state.older === null ? null : (
          <Notice tone="neutral" variant="boxed" role="status">
            {t.olderReply(state.older.reply.name)}
            <Button
              variant="secondary"
              size="sm"
              loading={state.sending}
              onClick={() => void state.removeOlder()}
            >
              {t.olderReplyDelete}
            </Button>
          </Notice>
        )}
      </div>
    )

  const deadline =
    rsvp.deadline === null ? null : (
      <p className={styles['deadline']}>{t.deadline(deadlineLabel(rsvp.deadline, locale))}</p>
    )

  // Nobody has said yes yet: « 0 personnes ont dit oui » is the opposite of a proof, so no line.
  const proof =
    rsvp.proof === undefined || rsvp.proof.count === 0 ? null : (
      <p className={styles['proof']}>{proofLine(rsvp.proof, t)}</p>
    )

  // --- the form, to answer or to change ------------------------------------------------------
  /** Places are all taken and this guest has none: a yes is an entry on the waiting list. */
  const full = rsvp.state === 'full' && own?.reply.answer !== 'yes'
  /** A reply on the waiting list stays there when its guest says yes: "Oui" is no way out of it. */
  const waiting = editing && own?.reply.answer === 'waitlist'
  const choices = (
    <div className={styles['choices']} role="group" aria-label={t.title}>
      {CHOICES.filter((answer) => answer !== 'maybe' || form.maybe).map((answer) => (
        <RingTile
          key={answer}
          icon={CHOICE_ICON[answer]}
          pressed={draft.answer === answer}
          onClick={() => choose(answer)}
        >
          {answer === 'yes'
            ? waiting
              ? t.stayWaitlistChoice
              : full
                ? t.waitlistJoin
                : t.yes
            : t[answer]}
        </RingTile>
      ))}
    </div>
  )

  // The device knows no reply: a guest who lost their link can ask for it again (spec 45, G2).
  const recover =
    boxMails && state.own === null && state.household === null && state.older === null ? (
      <GuestRsvpRecover token={token} />
    ) : null

  const people = peopleOfDraft(draft, form)
  // One line per person, their first name then their menu. The first is the sender, whose name is the
  // field above: their line only exists to carry a menu.
  const asksNames = draft.answer !== 'no' && form.companionNames && people > 1
  const asksMeals = draft.answer === 'yes' && form.meals.enabled
  const peopleRows = Array.from({ length: people }, (_, index) => index).filter(
    (index) => asksMeals || (asksNames && index > 0),
  )
  /** Nothing ticked after the server asked for one. */
  const momentsMissing = failureCode === 'rsvp.momentsRequired' && draft.moments.length === 0
  /** Which of the questions on the screen the refusal is about, or `null`: then it stays by the button. */
  const shown: Readonly<Record<Field, boolean>> = {
    name: true,
    party: draft.answer !== 'no' && form.partySize.enabled,
    moments: draft.answer !== 'no' && form.moments.length > 0 && !momentsStale,
    people: peopleRows.length > 0,
    diet: draft.answer !== 'no' && form.diet,
    questions: draft.answer !== 'no' && form.questions.length > 0,
    message: true,
  }
  const asked = failureCode === null ? undefined : FIELD_OF[failureCode]
  const faulty = asked !== undefined && shown[asked] ? asked : null
  const flaw = (field: Field) =>
    faulty === field ? (
      <span id={fieldErrorId} role="alert" className={styles['fieldError']}>
        {failure}
      </span>
    ) : null
  const invalid = (field: Field) =>
    faulty === field ? { 'aria-invalid': true, 'aria-describedby': fieldErrorId } : {}
  /** Changing a reply whose own moments no longer exist (removed, or the household was narrowed). */
  const momentsGone =
    editing &&
    own !== null &&
    own.reply.answer !== 'no' &&
    form.moments.length > 0 &&
    momentLabels(own.reply.moments, form).length === 0
  const heldMail = editing && own !== null ? own.mail : null
  /** Said once, by the field itself: the general notice below the form leaves it out. */
  const emailInvalid = failureCode === 'rsvp.emailInvalid' && mailOffered
  const addressInput = (hint: boolean) => (
    <input
      ref={mailEmailRef}
      type="email"
      name="email"
      autoComplete="email"
      maxLength={320}
      value={mailAddress}
      aria-invalid={emailInvalid ? true : undefined}
      aria-describedby={[hint ? mailHintId : null, mailErrorId]
        .filter((id) => id !== null)
        .join(' ')}
      onChange={(event) => setMailAddress(event.target.value)}
    />
  )
  // Rendered empty first, so that a screen reader that watches it hears the message when it comes.
  const emailError = (
    <span id={mailErrorId} role="alert" className={styles['shownLine']}>
      {emailInvalid ? failureText(failureCode) : null}
    </span>
  )
  const mailFields =
    heldMail !== null ? (
      <div className={styles['shown']}>
        <p>{t.mailHeld(heldMail)}</p>
        {stopMail || !mailOffered ? null : (
          <>
            <label className={styles['field']}>
              <span>
                {t.mailChangeLabel} <small>{t.optional}</small>
              </span>
              {addressInput(false)}
            </label>
            {emailError}
          </>
        )}
        <label className={styles['check']}>
          <input
            type="checkbox"
            name="stopMail"
            checked={stopMail}
            onChange={(event) => setStopMail(event.target.checked)}
          />
          <span>{t.mailStopLabel}</span>
        </label>
      </div>
    ) : (
      <div className={styles['shown']}>
        <label className={styles['check']}>
          <input
            type="checkbox"
            name="wantsMail"
            checked={wantsMail}
            onChange={(event) => setWantsMail(event.target.checked)}
          />
          <span>{t.mailLabel}</span>
        </label>
        {wantsMail ? (
          <>
            <label className={styles['field']}>
              <span>{t.mailAddressLabel}</span>
              {addressInput(true)}
            </label>
            {emailError}
            <small id={mailHintId} className={styles['shownLine']}>
              {t.mailHint}
            </small>
          </>
        ) : null}
      </div>
    )

  const formFields =
    draft.answer === null ? null : (
      <form ref={formRef} className={styles['form']} onSubmit={send(draft.answer)} noValidate>
        <div className={styles['field']} data-field="name">
          <label className={styles['field']}>
            {household === null ? (
              <span>{t.nameLabel}</span>
            ) : (
              <span>
                {t.firstNameLabel} <small>{t.optional}</small>
              </span>
            )}
            <input
              type="text"
              name="name"
              autoComplete={household === null ? 'name' : 'given-name'}
              maxLength={60}
              placeholder={household === null ? t.namePlaceholder : t.companionPlaceholder}
              aria-invalid={faulty === 'name' ? true : undefined}
              aria-describedby={
                [
                  household === null ? null : householdHintId,
                  faulty === 'name' ? fieldErrorId : null,
                ]
                  .filter((id) => id !== null)
                  .join(' ') || undefined
              }
              value={draft.name}
              onChange={(event) => set({ name: event.target.value })}
            />
          </label>
          {flaw('name')}
        </div>
        {household === null ? null : (
          <small id={householdHintId} className={styles['nameHint']}>
            {t.householdNameHint(household.name)}
          </small>
        )}
        {draft.answer !== 'no' && form.partySize.enabled ? (
          <div className={styles['field']} data-field="party">
            <span>
              {t.howManyLabel} <small>{t.howManyHint(maxPeople(form))}</small>
            </span>
            <Stepper
              label={form.kidsSeparate ? t.adults : t.people}
              value={draft.adults}
              less={t.less}
              more={t.more}
              onLess={() => setDraft((d) => bump(d, form, 'adults', -1))}
              onMore={() => setDraft((d) => bump(d, form, 'adults', 1))}
            />
            {form.kidsSeparate ? (
              <Stepper
                label={t.kids}
                hint={t.kidsHint}
                value={draft.kids}
                less={t.less}
                more={t.more}
                onLess={() => setDraft((d) => bump(d, form, 'kids', -1))}
                onMore={() => setDraft((d) => bump(d, form, 'kids', 1))}
              />
            ) : null}
            {flaw('party')}
          </div>
        ) : null}
        {draft.answer !== 'no' && form.moments.length > 0 ? (
          <fieldset
            className={styles['field']}
            data-field="moments"
            aria-describedby={`${momentsHintId}${momentsGone ? ` ${momentsGoneId}` : ''}${faulty === 'moments' ? ` ${fieldErrorId}` : ''}`}
          >
            <legend>{t.momentsLabel}</legend>
            <small id={momentsHintId}>{t.momentsHint}</small>
            {momentsGone ? (
              <small id={momentsGoneId} role="status">
                {t.momentsGone}
              </small>
            ) : null}
            {form.moments.map((moment) => (
              <label key={moment.id} className={styles['check']}>
                <input
                  type="checkbox"
                  aria-invalid={momentsMissing ? true : undefined}
                  name={`moment-${moment.id}`}
                  checked={draft.moments.includes(moment.id)}
                  onChange={() => setDraft((current) => toggleMoment(current, moment.id))}
                />
                <span>{moment.label}</span>
              </label>
            ))}
            {flaw('moments')}
          </fieldset>
        ) : null}
        {peopleRows.length === 0 ? null : (
          <fieldset
            className={styles['field']}
            data-field="people"
            aria-describedby={faulty === 'people' ? fieldErrorId : undefined}
          >
            <legend>
              {asksNames && asksMeals
                ? t.peopleLabel
                : asksNames
                  ? t.companionsLabel
                  : t.mealsLabel}
            </legend>
            {peopleRows.map((index) => {
              const who = personName(draft, index, t.personFallback(index + 1), householdName)
              return (
                <div key={index} className={styles['person']} data-testid="person">
                  {index === 0 ? (
                    <span>{personalFirstNameOf(draft.name, householdName) || t.you}</span>
                  ) : asksNames ? (
                    <input
                      type="text"
                      name={`companion-${index}`}
                      autoComplete="off"
                      maxLength={40}
                      aria-label={t.companionLabel(index)}
                      placeholder={t.companionPlaceholder}
                      value={draft.companions[index - 1] ?? ''}
                      onChange={(event) => {
                        const next = [...draft.companions]
                        while (next.length < index) next.push('')
                        next[index - 1] = event.target.value
                        set({ companions: next })
                      }}
                    />
                  ) : (
                    <span>{t.personLabel(index + 1)}</span>
                  )}
                  {asksMeals ? (
                    <select
                      name={`meal-${index + 1}`}
                      aria-label={
                        index === 0 && personalFirstNameOf(draft.name, householdName) === ''
                          ? t.myMeal
                          : t.mealFor(who)
                      }
                      value={draft.meals[index] ?? ''}
                      onChange={(event) => {
                        const next = [...draft.meals]
                        while (next.length <= index) next.push('')
                        next[index] = event.target.value
                        set({ meals: next })
                      }}
                    >
                      <option value="">{t.mealPick}</option>
                      {form.meals.options.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              )
            })}
            {flaw('people')}
          </fieldset>
        )}
        {draft.answer !== 'no' && form.diet ? (
          <div className={styles['field']} data-field="diet">
            <label className={styles['field']}>
              <span>
                {t.dietLabel} <small>{t.dietHint}</small>
              </span>
              <input
                type="text"
                name="diet"
                maxLength={120}
                placeholder={t.dietPlaceholder}
                value={draft.diet}
                onChange={(event) => set({ diet: event.target.value })}
                {...invalid('diet')}
              />
            </label>
            {flaw('diet')}
          </div>
        ) : null}
        {shown.questions ? (
          <div className={styles['questions']} data-field="questions">
            {form.questions.map((question) => (
              <label key={question.id} className={styles['field']}>
                <span>
                  {question.label} <small>{t.optional}</small>
                </span>
                {question.kind === 'choice' ? (
                  <select
                    name={`question-${question.id}`}
                    value={draft.answers[question.id] ?? ''}
                    onChange={(event) =>
                      set({ answers: { ...draft.answers, [question.id]: event.target.value } })
                    }
                  >
                    <option value="">{t.answerPick}</option>
                    {(question.options ?? []).map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    name={`question-${question.id}`}
                    maxLength={120}
                    value={draft.answers[question.id] ?? ''}
                    onChange={(event) =>
                      set({ answers: { ...draft.answers, [question.id]: event.target.value } })
                    }
                  />
                )}
              </label>
            ))}
            {flaw('questions')}
          </div>
        ) : null}
        {/* A reply named as its household has no first name to show: the box is not offered (and the
            server would not publish it). */}
        {draft.answer === 'yes' &&
        form.visibility === 'names' &&
        !namesItsHousehold(nameToSend(draft.name, householdName), householdName) ? (
          <div className={styles['shown']}>
            <label className={styles['check']}>
              <input
                type="checkbox"
                name="showName"
                checked={draft.showName}
                onChange={(event) => set({ showName: event.target.checked })}
              />
              <span>{t.showNameLabel}</span>
            </label>
            {/* Exactly what would be published: the first word of the name typed above. */}
            {firstNameOf(draft.name) === '' ? null : (
              <small className={styles['shownLine']} aria-live="polite">
                {t.showNameShown(firstNameOf(draft.name))}
              </small>
            )}
          </div>
        ) : null}
        <div className={styles['field']} data-field="message">
          <label className={styles['field']}>
            <span>
              {t.messageLabel} <small>{t.optional}</small>
            </span>
            <textarea
              name="message"
              rows={2}
              maxLength={280}
              value={draft.message}
              onChange={(event) => set({ message: event.target.value })}
              {...invalid('message')}
            />
          </label>
          {flaw('message')}
        </div>
        {interactive && (mailOffered || heldMail !== null) ? mailFields : null}
        {/* The honeypot: a person never sees it, a script fills every field it finds. */}
        {editing ? null : (
          <label className={styles['trap']} aria-hidden="true">
            {t.trap}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
          </label>
        )}
        {failure === null || emailInvalid || faulty !== null ? null : (
          <Notice tone="danger" variant="boxed" role="alert">
            {failure}
          </Notice>
        )}
        <Button
          type="submit"
          variant="seal"
          size="lg"
          block
          icon={<Icon name="mail" />}
          loading={state.sending}
        >
          {editing ? t.save : draft.answer === 'yes' && full ? t.waitlistJoin : t.send}
        </Button>
        {editing ? (
          <Button variant="ghost" size="lg" block onClick={() => setEditing(false)}>
            {t.cancel}
          </Button>
        ) : null}
        <p className={styles['notice']}>
          {form.visibility === 'names'
            ? t.noticeNames
            : form.visibility === 'count'
              ? t.noticeCount
              : t.notice}
        </p>
      </form>
    )

  const deleteControl = (() => {
    if (asking) {
      return (
        <div className={styles['delete']} role="alertdialog" aria-label={t.deleteAsk}>
          <strong>{t.deleteAsk}</strong>
          <p>{t.deleteSub}</p>
          {failure === null ? null : (
            <Notice tone="danger" variant="boxed" role="alert">
              {failure}
            </Notice>
          )}
          <Button variant="danger" size="lg" block loading={state.sending} onClick={erase}>
            {t.deleteYes}
          </Button>
          <Button variant="ghost" size="lg" block onClick={() => setAsking(false)}>
            {t.cancel}
          </Button>
        </div>
      )
    }
    return (
      <Button variant="ghost" size="md" block onClick={() => setAsking(true)}>
        {t.delete}
      </Button>
    )
  })()

  // --- the reply the device knows ------------------------------------------------------------
  if (own !== null && !editing) {
    const { reply } = own
    // "C'est noté, Léa", or the household's whole name: "Famille" is nobody's first name.
    const first = greetingNameOf(reply.name, householdName)
    const heading =
      reply.answer === 'no'
        ? t.doneNo(first)
        : reply.answer === 'maybe'
          ? t.doneMaybe
          : reply.answer === 'waitlist'
            ? t.doneWaitlist
            : t.doneYes(first)
    const sub =
      reply.answer === 'no'
        ? t.noSub
        : reply.answer === 'maybe'
          ? t.maybeSub
          : reply.answer === 'waitlist'
            ? t.waitlistSub
            : null
    // Not asked any more (the party is on, or over) or closed: the line is a banner, not a form.
    if (!open && rsvp.state !== 'closed') {
      return (
        <section className={styles['block']}>
          <p className={styles['banner']}>{t.earlier(recapLine(reply, form, t))}</p>
          {deleteControl}
        </section>
      )
    }
    return (
      <section className={styles['block']} aria-live="polite">
        {greeting}
        {rsvp.state === 'closed' ? (
          <div className={styles['done']}>
            <h2>{t.closedTitle}</h2>
            <p>{t.closedSub}</p>
          </div>
        ) : (
          <div className={styles['done']}>
            {/* No seal on a no: the Seal has only a check, a heart and a clock, and a check on a decline
                reads as approval. The heading and the stub below carry it. */}
            {reply.answer === 'no' ? null : (
              <Seal
                name={all.carton.sealReplied}
                icon={reply.answer === 'yes' ? 'heart' : 'check'}
              />
            )}
            <h2>{heading}</h2>
            {sub === null ? null : <p>{sub}</p>}
          </div>
        )}
        <Stub lines={recapLines(reply, form, t)} />
        {own.mail === null ? null : (
          <p className={styles['notice']} role="status">
            {state.receipt ? t.mailSent(own.mail) : t.mailHeld(own.mail)}
          </p>
        )}
        {open ? (
          <Button variant="secondary" size="lg" block onClick={() => startEditing(reply)}>
            {t.edit}
          </Button>
        ) : null}
        {/* A household's link is its key: nothing to copy, every device of the household has it. */}
        {own.editToken === null ? null : (
          <div className={styles['link']}>
            <span>{t.linkTitle}</span>
            <Button variant="secondary" size="md" onClick={() => copy(own.editToken as string)}>
              {copied ? t.copied : t.copy}
            </Button>
          </div>
        )}
        {/* A shared phone: the device can let go of a reply that is not its owner's. */}
        {own.editToken === null ? null : (
          <Button variant="ghost" size="sm" onClick={state.forgetDevice}>
            {t.replyNotYours}
          </Button>
        )}
        {/* The word of a guest who cannot come: the guestbook's door, offered on the guest's own no. */}
        {reply.answer === 'no' && rsvp.absentNoteAvailable && interactive ? (
          <AbsentNote
            sent={reply.absentNoteSent}
            sending={state.sending}
            failure={state.failure}
            onClearFailure={state.clearFailure}
            defaultSignature={greetingNameOf(reply.name, householdName)}
            onSend={(note) => state.leaveNote(own, note)}
          />
        ) : null}
        {deleteControl}
        {proof}
      </section>
    )
  }

  // --- editing, or nothing sent yet ----------------------------------------------------------
  if (editing) {
    return (
      <section className={styles['block']}>
        {greeting}
        <h2>{t.title}</h2>
        {waiting ? (
          <p className={styles['full']} role="status">
            {t.stayWaitlist}
          </p>
        ) : null}
        {choices}
        {formFields}
        {deleteControl}
      </section>
    )
  }

  if (deleted && !open) {
    return (
      <section className={styles['block']}>
        <p className={styles['deleted']}>{t.deleted}</p>
      </section>
    )
  }

  // Replies are closed and this device holds nothing: say so, and who to ask.
  if (rsvp.state === 'closed') {
    return (
      <section className={styles['block']}>
        {deadNotice}
        <div className={styles['done']}>
          <h2>{t.closedTitle}</h2>
          <p>{t.closedSub}</p>
        </div>
        {recoverNotice}
        {recover}
      </section>
    )
  }

  return (
    <section className={styles['block']}>
      {deleted ? <p className={styles['deleted']}>{t.deleted}</p> : null}
      {state.forgotten && !deleted ? <p className={styles['deleted']}>{t.forgotten}</p> : null}
      {deleted ? null : recoverNotice}
      {deadNotice}
      {greeting}
      <h2>{t.title}</h2>
      {deadline}
      {rsvp.form.limited && rsvp.state === 'open' ? (
        <p className={styles['deadline']}>{t.limitedPlaces}</p>
      ) : null}
      {full ? (
        <div className={styles['full']} role="status">
          <strong>{t.fullTitle}</strong>
          <p>{t.fullSub}</p>
        </div>
      ) : null}
      {choices}
      {formFields}
      {draft.answer === null ? proof : null}
      {recover}
    </section>
  )
}
