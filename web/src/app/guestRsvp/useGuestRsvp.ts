import { useCallback, useEffect, useRef, useState } from 'react'
import type { GuestRsvpInput } from '../../lib/api/client/invite'
import type { GuestOwnRsvpDto } from '../../lib/api/dto'
import { ApiError } from '../../lib/http'
import {
  discardEditTokenFragment,
  forgetEditToken,
  forgetHouseholdToken,
  householdFragmentWasIncomplete,
  readStoredEditToken,
  readStoredHouseholdToken,
  storeEditToken,
  forgetTakenRecoverToken,
  takeEditTokenFromFragment,
  takeRecoverTokenFromFragment,
  takeHouseholdTokenFromFragment,
} from '../../lib/rsvp/rsvpDevice'
import { useApi } from '../../lib/useApi'

/**
 * A guest's own reply as view-state (spec 30). **No rule lives here**: whether the window is open,
 * what a reply may hold, which refusal means what, are the server's; this keeps the token the
 * device holds, reads the reply with it, and sends what the form built.
 *
 * On first mount (and when the guest pastes another link into the same tab): a token in the link's
 * fragment is taken and removed from the address bar, and kept. `#r=` is a reply's own token; `#f=`
 * is a **household's personal link** (lot 3), which opens the household's name, places and **one**
 * reply and is shared by every device of the household. A fragment on the link wins over what the
 * device remembers: a `#r=` link makes the device forget its household, and a household link keeps
 * offering the older reply token the device also holds (to read it, and to erase it). A token the
 * box refuses (`404 rsvp.notFound`: the reply was deleted, the link changed) is forgotten, so the
 * guest is asked again and nothing stale is ever shown. The page works without any memory.
 *
 * A household's reply that is gone (erased on another phone) is **not** a dead link: the link still
 * opens the household, which is asked again. Only the read of the household itself, or an answer
 * with its link, being refused makes the device forget the link.
 */

export type RsvpPhase = 'reading' | 'ready'

/**
 * A reply and the key it is reached by, always together: the reply's own token, or `null` for a
 * household's reply (its link is the key, kept by the hook).
 */
export interface OwnReply {
  readonly reply: GuestOwnRsvpDto
  readonly editToken: string | null
  /** Where the mails go, masked (spec 45), or `null` when the reply holds no address. */
  readonly mail: string | null
}

/** What a household's link says of itself. */
export interface HouseholdView {
  readonly name: string
  readonly places: number
  /** The moments it is invited to (lot 4), among the form's. */
  readonly moments: readonly { readonly id: string; readonly label: string }[]
}

export interface GuestRsvpState {
  readonly phase: RsvpPhase
  /** The reply this device (or the link it was opened with) holds, once read. */
  readonly own: OwnReply | null
  /**
   * A reply of this device's own that is **older than the household link** just opened: kept visible
   * so it can be read and erased, never silently shadowed.
   */
  readonly older: OwnReply | null
  /** The household the link opened, once read: the form is then the household's. */
  readonly household: HouseholdView | null
  /** The household's link could not be read (a network failure, not a refusal): ask again. */
  readonly householdUnread: boolean
  /** The household's link was refused and dropped: the page may say so once. */
  readonly householdGone: boolean
  /** The link was cut off (a `#f=` with no token in it): it opens nothing. */
  readonly householdIncomplete: boolean
  readonly retryHousehold: () => void
  /** Reads the household again without leaving the form (its moments changed under a page left open). */
  readonly refreshHousehold: () => void
  /** "Ce n'est pas votre foyer ?": the device forgets the household and the reply token, and asks afresh. */
  readonly forgetDevice: () => void
  readonly removeOlder: () => Promise<boolean>
  /** A send is in flight: the buttons wait, and a second tap sends nothing. */
  readonly sending: boolean
  /** The last write's refusal, as the server's code, or `network` / `busy`; `null` when none. */
  readonly failure: string | null
  /** The device's token was refused and dropped: the page may say so once. */
  readonly forgotten: boolean
  /** The recovery link of a mail opened nothing (spec 45): too old, or already used. */
  readonly recoverExpired: boolean
  /** The recovery link could not be opened for want of a network (not a refusal): the link is kept, ask again. */
  readonly recoverFailed: boolean
  /** Opens the recovery link again after `recoverFailed`. */
  readonly retryRecover: () => void
  /** A mail with the link was just asked for (spec 45): the page says where it goes. */
  readonly receipt: boolean
  readonly submit: (input: GuestRsvpInput, website: string) => Promise<boolean>
  readonly update: (own: OwnReply, input: GuestRsvpInput) => Promise<boolean>
  readonly remove: (own: OwnReply) => Promise<boolean>
  /**
   * The address the host keeps for those who come (spec 33), once the box gave it for the reply this
   * device holds; `null` while it is not asked for, not given, or not known.
   */
  readonly address: string | null
  /** The word of a guest who said no, left in the guestbook (lot 4). */
  readonly leaveNote: (
    own: OwnReply,
    note: { readonly text: string; readonly signature: string; readonly website: string },
  ) => Promise<boolean>
  readonly clearFailure: () => void
  /** Says a refusal the form found itself, without asking the server (an empty name). */
  readonly reject: (code: string) => void
}

/** When a lost read of the kept address is tried again (spec 33): three tries, then the page waits for a reload. */
const ADDRESS_RETRIES_MS = [2_000, 5_000, 15_000] as const

const failureOf = (cause: unknown): string => {
  if (cause instanceof ApiError) return cause.status === 429 ? 'busy' : cause.code
  return 'network'
}

const isNotFound = (cause: unknown): boolean =>
  cause instanceof ApiError && cause.code === 'rsvp.notFound'

/** A recovery link the server refused (`404 rsvp.recoverExpired`): unknown, expired or already opened. */
const isRefusedLink = (cause: unknown): boolean => cause instanceof ApiError && cause.status === 404

/** The tokens the device holds, decided at the start and again when another link is pasted in. */
interface Held {
  readonly household: string | null
  readonly edit: string | null
  readonly incomplete: boolean
  /** A recovery link's token (`#k=`, spec 45): opened once for a new edit token. */
  readonly recover: string | null
}

const NOTHING: Held = { household: null, edit: null, incomplete: false, recover: null }

/**
 * The recovery links being opened, by token: the link works once, and React may run an effect twice (StrictMode), so
 * the second run joins the first call instead of spending the link again.
 */
const opening = new Map<string, Promise<{ readonly editToken: string }>>()

export const useGuestRsvp = (
  token: string,
  interactive: boolean,
  /** The page left the address out (spec 33): ask for it with the key of the reply, when there is one. */
  wantsAddress = false,
  /** A reply was created, changed or withdrawn: the page re-reads, so « N personnes ont dit oui » follows. */
  onChanged?: () => void,
): GuestRsvpState => {
  const api = useApi()
  // Both fragments are taken (and removed from the bar) before any is chosen: a fragment on the link
  // is the way in and beats the memory.
  const decide = useCallback((): Held => {
    const fromHouseholdLink = takeHouseholdTokenFromFragment(token)
    const fromReplyLink = takeEditTokenFromFragment(token)
    const fromRecoverLink = takeRecoverTokenFromFragment(token)
    const incomplete = householdFragmentWasIncomplete(token)
    if (fromHouseholdLink !== null) {
      return {
        household: fromHouseholdLink,
        edit: readStoredEditToken(token),
        incomplete: false,
        recover: null,
      }
    }
    if (fromRecoverLink !== null) {
      // A recovery link is a reply's, but the device forgets its household only once the link was opened (a refused
      // or failed opening must not cost the household link it held). Its old token (if any) is read only then.
      return {
        household: null,
        edit: readStoredEditToken(token),
        incomplete: false,
        recover: fromRecoverLink,
      }
    }
    if (fromReplyLink !== null) {
      // The link in hand is a reply's: the device is not the household's any more.
      forgetHouseholdToken(token)
      return { household: null, edit: fromReplyLink, incomplete: false, recover: null }
    }
    return {
      household: readStoredHouseholdToken(token),
      edit: readStoredEditToken(token),
      incomplete,
      recover: null,
    }
  }, [token])

  // Decided once and lazily, so the first render already knows whether there is something to wait for
  // and no effect has to set state to say so.
  const [initial, setInitial] = useState<Held>(() => {
    if (!interactive) {
      discardEditTokenFragment()
      return NOTHING
    }
    return decide()
  })
  const [householdToken, setHouseholdToken] = useState<string | null>(initial.household)
  const [phase, setPhase] = useState<RsvpPhase>(
    initial.household === null && initial.edit === null && initial.recover === null
      ? 'ready'
      : 'reading',
  )
  const [recoverExpired, setRecoverExpired] = useState(false)
  const [recoverFailed, setRecoverFailed] = useState(false)
  // The link's token, kept in memory while its opening failed for want of a network: a retry spends it then.
  const pendingRecover = useRef<string | null>(null)
  const [own, setOwn] = useState<OwnReply | null>(null)
  const [older, setOlder] = useState<OwnReply | null>(null)
  const [household, setHousehold] = useState<HouseholdView | null>(null)
  const [householdUnread, setHouseholdUnread] = useState(false)
  const [householdGone, setHouseholdGone] = useState(false)
  const [incomplete, setIncomplete] = useState(initial.incomplete)
  const [attempt, setAttempt] = useState(0)
  const [sending, setSending] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [forgotten, setForgotten] = useState(false)
  const [receipt, setReceipt] = useState(false)
  const busy = useRef(false)

  const held = initial.edit
  const recovering = initial.recover
  const withHouseholdLink = initial.household !== null

  // A recovery link (spec 45, G2): opened once, it gives a new edit token and the old one stops.
  useEffect(() => {
    if (recovering === null) return
    let alive = true
    const confirm = () => api.guestRecoverConfirm(token, recovering)
    const call =
      opening.get(recovering) ??
      confirm()
        .then(
          (opened) => {
            forgetTakenRecoverToken(token)
            return opened
          },
          (cause: unknown) => {
            // Spent or refused: nothing left to open. A failed network keeps the token in memory, for a retry.
            if (isRefusedLink(cause)) forgetTakenRecoverToken(token)
            throw cause
          },
        )
        .finally(() => {
          opening.delete(recovering)
        })
    opening.set(recovering, call)
    call.then(
      ({ editToken }) => {
        if (!alive) return
        pendingRecover.current = null
        // Only now: the link opened, the device is this reply's and no household's any more.
        forgetHouseholdToken(token)
        setHouseholdToken(null)
        storeEditToken(token, editToken)
        setForgotten(false)
        setInitial((current) => ({ ...current, edit: editToken, recover: null }))
      },
      (cause: unknown) => {
        if (!alive) return
        // The device keeps what it held either way. A refusal (404: unknown, expired, already opened) says the link
        // opens nothing; anything else (a lost network, a 5xx) keeps the link in memory so that a retry can spend it.
        if (isRefusedLink(cause)) {
          pendingRecover.current = null
          setRecoverExpired(true)
        } else {
          pendingRecover.current = recovering
          setRecoverFailed(true)
        }
        setInitial((current) => ({ ...current, recover: null }))
        setPhase('ready')
      },
    )
    return () => {
      alive = false
    }
  }, [api, token, recovering])

  useEffect(() => {
    if (held === null || recovering !== null) return
    const stop = new AbortController()
    api.guestRsvp(token, held, stop.signal).then(
      ({ rsvp, mail }) => {
        if (stop.signal.aborted) return
        const found = { reply: rsvp, editToken: held, mail: mail?.masked ?? null }
        // With a household link in hand the device's own reply is the older one: shown aside.
        if (withHouseholdLink) setOlder(found)
        else {
          setOwn(found)
          setPhase('ready')
        }
      },
      (cause: unknown) => {
        if (stop.signal.aborted) return
        // Only a refusal of the token itself makes the device forget it: a failed network read
        // leaves the memory alone, and the page asks again as if nothing were known.
        if (isNotFound(cause)) {
          forgetEditToken(token)
          if (!withHouseholdLink) setForgotten(true)
        }
        if (!withHouseholdLink) setPhase('ready')
      },
    )
    return () => stop.abort()
  }, [api, token, held, recovering, withHouseholdLink, attempt])

  // The household's link: its name and places, and its reply if it gave one.
  useEffect(() => {
    if (householdToken === null) return
    const stop = new AbortController()
    api.guestHousehold(token, householdToken, stop.signal).then(
      ({ household: opened, mail }) => {
        if (stop.signal.aborted) return
        setHousehold({ name: opened.name, places: opened.places, moments: opened.moments })
        setOwn(
          opened.rsvp === undefined
            ? null
            : { reply: opened.rsvp, editToken: null, mail: mail?.masked ?? null },
        )
        setHouseholdUnread(false)
        setPhase('ready')
      },
      (cause: unknown) => {
        if (stop.signal.aborted) return
        if (isNotFound(cause)) {
          // The link was changed or the household deleted: it opens nothing, so it is forgotten.
          forgetHouseholdToken(token)
          setHouseholdToken(null)
          setHouseholdGone(true)
        } else {
          setHouseholdUnread(true)
        }
        setPhase('ready')
      },
    )
    return () => stop.abort()
  }, [api, token, householdToken, attempt])

  // A link pasted into the tab that is already open changes only its hash: nothing would remount, so
  // it is taken (and removed from the bar) here with the same rules as at the start.
  useEffect(() => {
    if (!interactive) return
    const onHashChange = () => {
      if (!/^#[rfk]=/.test(window.location.hash)) return
      const next = decide()
      setInitial(next)
      setHouseholdToken(next.household)
      setIncomplete(next.incomplete)
      setOwn(null)
      setOlder(null)
      setHousehold(null)
      setHouseholdGone(false)
      setHouseholdUnread(false)
      setForgotten(false)
      setRecoverExpired(false)
      setPhase(
        next.household === null && next.edit === null && next.recover === null
          ? 'ready'
          : 'reading',
      )
      setAttempt((count) => count + 1)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [interactive, decide])

  // The address kept for those who come (spec 33). Asked whenever the device holds a reply and the
  // page left it out: whether that reply opens it is the box's to say (a "no" is refused). The answer
  // is kept with the key and the answer it was given for, so a change of either never shows a stale one.
  const [given, setGiven] = useState<{ readonly for: string; readonly address: string | null }>({
    for: '',
    address: null,
  })
  const addressKey =
    own === null
      ? null
      : own.editToken !== null
        ? { editToken: own.editToken }
        : householdToken !== null
          ? { household: householdToken }
          : null
  const askedFor =
    !wantsAddress || addressKey === null || own === null
      ? null
      : `${'editToken' in addressKey ? `r:${addressKey.editToken}` : `f:${addressKey.household}`}|${own.reply.answer}`
  // A read lost to the venue's Wi-Fi is tried again, a little later each time; a refusal is final.
  const [addressTry, setAddressTry] = useState(0)
  useEffect(() => {
    if (askedFor === null || addressKey === null) return
    const stop = new AbortController()
    let retry: number | undefined
    api.guestInviteAddress(token, addressKey, stop.signal).then(
      ({ address: read }) => {
        if (!stop.signal.aborted) setGiven({ for: askedFor, address: read })
      },
      (cause: unknown) => {
        // A refusal (a "no", a reply gone) leaves the page without it: nothing to try again.
        if (stop.signal.aborted || cause instanceof ApiError) return
        if (addressTry >= ADDRESS_RETRIES_MS.length) return
        retry = window.setTimeout(
          () => setAddressTry((count) => count + 1),
          ADDRESS_RETRIES_MS[addressTry],
        )
      },
    )
    return () => {
      stop.abort()
      window.clearTimeout(retry)
    }
    // `addressKey` is rebuilt every render; `askedFor` says everything it holds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, token, askedFor, addressTry])
  const address = askedFor !== null && given.for === askedFor ? given.address : null

  const retryHousehold = useCallback(() => {
    setHouseholdUnread(false)
    setPhase('reading')
    setAttempt((count) => count + 1)
  }, [])

  const refreshHousehold = useCallback(() => setAttempt((count) => count + 1), [])

  const forgetDevice = useCallback(() => {
    forgetHouseholdToken(token)
    forgetEditToken(token)
    setInitial(NOTHING)
    setHouseholdToken(null)
    setOwn(null)
    setOlder(null)
    setHousehold(null)
    setHouseholdGone(false)
    setHouseholdUnread(false)
    setIncomplete(false)
    setForgotten(false)
    setFailure(null)
    setPhase('ready')
  }, [token])

  /**
   * One write at a time, and its refusal kept for the form to say. `ofReply` says the write is about
   * a household's **reply** (a change), whose absence is not the link's: the reply was erased on
   * another phone, and the household is asked again with its link kept.
   */
  const write = useCallback(
    async (run: () => Promise<void>, ofReply = false): Promise<boolean> => {
      if (busy.current) return false
      busy.current = true
      setSending(true)
      setFailure(null)
      try {
        await run()
        return true
      } catch (cause) {
        if (isNotFound(cause)) {
          setOwn(null)
          if (householdToken !== null && ofReply) return false
          // A reply that is gone, or a token refused, is not a stale form to retry: forget it.
          if (householdToken !== null) {
            forgetHouseholdToken(token)
            setHouseholdToken(null)
            setHousehold(null)
            setHouseholdGone(true)
          } else {
            forgetEditToken(token)
            setForgotten(true)
          }
        }
        setFailure(failureOf(cause))
        return false
      } finally {
        busy.current = false
        setSending(false)
      }
    },
    [token, householdToken],
  )

  const submit = useCallback(
    (input: GuestRsvpInput, website: string) =>
      (async () => {
        const ok = await write(async () => {
          if (householdToken !== null) {
            // A household has one reply: a second answer changes it, and no reply token comes back.
            const sent = await api.guestHouseholdRsvpCreate(token, householdToken, {
              ...input,
              website,
            })
            setOwn({ reply: sent.rsvp, editToken: null, mail: sent.mail?.masked ?? null })
            if (typeof input.email === 'string') setReceipt(true)
            return
          }
          const created = await api.guestRsvpCreate(token, { ...input, website })
          storeEditToken(token, created.editToken)
          setOwn({
            reply: created.rsvp,
            editToken: created.editToken,
            mail: created.mail?.masked ?? null,
          })
          setReceipt(created.receipt === 'sending')
          setForgotten(false)
        })
        if (ok) onChanged?.()
        return ok
      })(),
    [api, token, write, householdToken, onChanged],
  )

  const update = useCallback(
    (current: OwnReply, input: GuestRsvpInput) =>
      (async () => {
        const ok = await write(async () => {
          if (current.editToken === null) {
            const changed = await api.guestHouseholdRsvpUpdate(token, householdToken ?? '', input)
            setOwn({ reply: changed.rsvp, editToken: null, mail: changed.mail?.masked ?? null })
            setReceipt(typeof input.email === 'string')
            return
          }
          const changed = await api.guestRsvpUpdate(token, current.editToken, input)
          setOwn({
            reply: changed.rsvp,
            editToken: current.editToken,
            mail: changed.mail?.masked ?? null,
          })
          setReceipt(typeof input.email === 'string')
        }, current.editToken === null)
        if (ok) onChanged?.()
        return ok
      })(),
    [api, token, write, householdToken, onChanged],
  )

  const remove = useCallback(
    (current: OwnReply) =>
      (async () => {
        const ok = await write(async () => {
          if (current.editToken === null) {
            // The household keeps its link: it may answer again.
            await api.guestHouseholdRsvpDelete(token, householdToken ?? '')
            setOwn(null)
            return
          }
          await api.guestRsvpDelete(token, current.editToken)
          forgetEditToken(token)
          setOwn(null)
        }, current.editToken === null)
        if (ok) onChanged?.()
        return ok
      })(),
    [api, token, write, householdToken, onChanged],
  )

  const leaveNote = useCallback(
    (
      current: OwnReply,
      note: { readonly text: string; readonly signature: string; readonly website: string },
    ) =>
      write(async () => {
        const key =
          current.editToken === null
            ? { household: householdToken ?? '' }
            : { editToken: current.editToken }
        await api.guestAbsentNote(token, key, note)
        // One word per reply: the page stops offering it, without asking the server again.
        setOwn({
          reply: { ...current.reply, absentNoteSent: true },
          editToken: current.editToken,
          mail: current.mail,
        })
      }, current.editToken === null),
    [api, token, write, householdToken],
  )

  const removeOlder = useCallback(
    () =>
      write(async () => {
        if (older === null || older.editToken === null) return
        try {
          await api.guestRsvpDelete(token, older.editToken)
        } catch (cause) {
          // Already gone: the wish to erase it is done.
          if (!isNotFound(cause)) throw cause
        }
        forgetEditToken(token)
        setOlder(null)
      }),
    [api, token, write, older],
  )

  const retryRecover = useCallback(() => {
    const kept = pendingRecover.current
    if (kept === null) return
    setRecoverFailed(false)
    setPhase('reading')
    setInitial((current) => ({ ...current, recover: kept }))
  }, [])

  const clearFailure = useCallback(() => setFailure(null), [])
  const reject = useCallback((code: string) => setFailure(code), [])

  return {
    phase,
    own,
    older,
    household,
    householdUnread,
    householdGone,
    householdIncomplete: incomplete,
    retryHousehold,
    refreshHousehold,
    forgetDevice,
    removeOlder,
    sending,
    failure,
    forgotten,
    recoverExpired,
    recoverFailed,
    retryRecover,
    receipt,
    submit,
    update,
    remove,
    address,
    leaveNote,
    clearFailure,
    reject,
  }
}
