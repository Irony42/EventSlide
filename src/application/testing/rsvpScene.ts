import { asUserId } from '../../domain/shared/ids'
import { FakeEventMenuRepository } from './fakeEventMenuRepository'
import { makeCloseRsvps, makeReopenRsvps } from '../usecases/guestRsvps/closeRsvps'
import { makeCountUnseenRsvps } from '../usecases/guestRsvps/countUnseenRsvps'
import { makeExportRsvps } from '../usecases/guestRsvps/exportRsvps'
import { makeGetRsvpForm } from '../usecases/guestRsvps/getRsvpForm'
import { makeHostAddRsvp } from '../usecases/guestRsvps/hostAddRsvp'
import { makeHostDeleteRsvp } from '../usecases/guestRsvps/hostDeleteRsvp'
import { makePromoteGuestMail, type PromotionTimer } from '../usecases/guestMail/promoteGuestMail'
import { makeGuestAlbumMails, type GuestAlbumMails } from '../usecases/guestMail/albumGuestMails'
import { makeGuestCancelMails, type GuestCancelMails } from '../usecases/guestMail/cancelGuestMails'
import {
  makeCancelGuestInvite,
  makePreviewGuestInviteCancellation,
  makeRestoreGuestInvite,
} from '../usecases/guestInvites/cancelGuestInvite'
import { makeSweepGuestMails } from '../usecases/guestMail/sweepGuestMails'
import { makeHostUpdateRsvp } from '../usecases/guestRsvps/hostUpdateRsvp'
import { makeListRsvps } from '../usecases/guestRsvps/listRsvps'
import { makeSetRsvpDigest } from '../usecases/guestRsvps/setRsvpDigest'
import { FakeMailPreferenceRepository } from './fakeMailPreferenceRepository'
import { makeMarkRsvpsSeen } from '../usecases/guestRsvps/markRsvpsSeen'
import { makePurgeExpiredRsvps } from '../usecases/guestRsvps/purgeExpiredRsvps'
import { makeAttachRsvpToHousehold } from '../usecases/guestRsvps/attachRsvpToHousehold'
import { makeDeleteHousehold } from '../usecases/guestRsvps/deleteHousehold'
import {
  makeMarkHouseholdReminded,
  makeRotateHouseholdToken,
} from '../usecases/guestRsvps/householdActs'
import { makeImportHouseholds } from '../usecases/guestRsvps/importHouseholds'
import { makeListHouseholds } from '../usecases/guestRsvps/listHouseholds'
import { makeSaveHousehold } from '../usecases/guestRsvps/saveHousehold'
import { makeViewHousehold } from '../usecases/guestRsvps/viewHousehold'
import { makeViewInviteAddress } from '../usecases/guestRsvps/viewInviteAddress'
import { makeViewGuestInvite } from '../usecases/guestInvites/viewGuestInvite'
import {
  makeDeleteOwnRsvp,
  makeGetOwnRsvp,
  makeUpdateOwnRsvp,
} from '../usecases/guestRsvps/ownRsvp'
import { makePostAbsentNote } from '../usecases/guestRsvps/postAbsentNote'
import { makeCreateGuestbookEntry } from '../usecases/guestbook/createGuestbookEntry'
import { FakeGuestContactRepository } from './fakeGuestContactRepository'
import { FakeGuestMailLedger } from './fakeGuestMailLedger'
import { FakeGuestMailThrottle } from './fakeGuestMailThrottle'
import { FakeMailBudget } from './fakeMailBudget'
import { FakeMailer } from './fakeMailer'
import { FakeClientRepository } from './fakeClientRepository'
import { CapturingLogger } from './capturingLogger'
import { makeGuestMailReceipts, type GuestMailReceipts } from '../usecases/guestMail/guestReceipts'
import { createGuestMailGate } from '../usecases/guestMail/guestMailGate'
import { makeGuestMailGateReader } from '../usecases/guestMail/guestMailGateReader'
import { makeGuestRecover, type GuestRecover } from '../usecases/guestMail/guestRecover'
import { makeViewOwnMail } from '../usecases/guestRsvps/viewOwnMail'
import { makeStopGuestMails } from '../usecases/guestMail/stopGuestMails'
import { FakeGuestRepository } from './fakeGuestRepository'
import { FakeGuestbookRepository } from './fakeGuestbookRepository'
import { makeSubmitRsvp } from '../usecases/guestRsvps/submitRsvp'
import { FakeSecretTokens } from './fakeSecretTokens'
import { makeSaveRsvpForm } from '../usecases/guestRsvps/saveRsvpForm'
import { FakeGuestHouseholdRepository } from './fakeGuestHouseholdRepository'
import { FakeGuestRsvpRepository } from './fakeGuestRsvpRepository'
import { guestInviteScene, OWNER, PARTY, WEDDING, type GuestInviteScene } from './guestInviteScene'
import { RecordingEventBus } from './recordingEventBus'
import { SequentialIdGenerator } from './sequentialIdGenerator'

/**
 * The guest invitation scene (spec 29) with the replies use cases of the host over it (spec 30):
 * the same live wedding, draft, closed, archived and frozen events, an owner who is also a member
 * (so the badge has someone to count for), a moderator, a stranger.
 */

export {
  ARCHIVED,
  CLOSED,
  DRAFT,
  FROZEN,
  GALA,
  MODERATOR,
  OWNER,
  STRANGER,
  WEDDING,
} from './guestInviteScene'
export { PARTY }

/**
 * The scene's entropy. `SequentialIdGenerator.bytes` is a fixed ramp that, read mod 32, repeats a
 * 16-byte token every second call: fine for one join code, not for a list of households that must
 * each have a link of their own. A 16-byte request gets a counter in its first three bytes instead.
 */
class SceneIds extends SequentialIdGenerator {
  private tokens = 0

  override bytes(count: number): Uint8Array {
    if (count !== 16) return super.bytes(count)
    this.tokens += 1
    const n = this.tokens
    return Uint8Array.from({ length: 16 }, (_, i) => (i < 3 ? (n >> (5 * i)) % 32 : i))
  }
}

export interface RsvpScene extends GuestInviteScene {
  readonly rsvps: FakeGuestRsvpRepository
  readonly households: FakeGuestHouseholdRepository
  /** The guests of the party and the guestbook the word of an absent guest goes through (lot 4). */
  readonly guests: FakeGuestRepository
  readonly guestbook: FakeGuestbookRepository
  readonly bus: RecordingEventBus
  /** What the photo book and the archive were told, in order (lot 4: an erased note leaves them stale). */
  readonly retired: string[]
  readonly ids: SequentialIdGenerator
  readonly getForm: ReturnType<typeof makeGetRsvpForm>
  readonly saveForm: ReturnType<typeof makeSaveRsvpForm>
  readonly close: ReturnType<typeof makeCloseRsvps>
  readonly reopen: ReturnType<typeof makeReopenRsvps>
  readonly list: ReturnType<typeof makeListRsvps>
  readonly hostAdd: ReturnType<typeof makeHostAddRsvp>
  readonly hostUpdate: ReturnType<typeof makeHostUpdateRsvp>
  readonly hostDelete: ReturnType<typeof makeHostDeleteRsvp>
  readonly exportCsv: ReturnType<typeof makeExportRsvps>
  readonly markSeen: ReturnType<typeof makeMarkRsvpsSeen>
  readonly countUnseen: ReturnType<typeof makeCountUnseenRsvps>
  readonly purge: ReturnType<typeof makePurgeExpiredRsvps>
  readonly listHouseholds: ReturnType<typeof makeListHouseholds>
  readonly saveHousehold: ReturnType<typeof makeSaveHousehold>
  readonly importHouseholds: ReturnType<typeof makeImportHouseholds>
  readonly deleteHousehold: ReturnType<typeof makeDeleteHousehold>
  readonly rotateHouseholdToken: ReturnType<typeof makeRotateHouseholdToken>
  readonly markHouseholdReminded: ReturnType<typeof makeMarkHouseholdReminded>
  readonly attachRsvp: ReturnType<typeof makeAttachRsvpToHousehold>
  readonly viewHousehold: ReturnType<typeof makeViewHousehold>
  readonly viewAddress: ReturnType<typeof makeViewInviteAddress>
  readonly secrets: FakeSecretTokens
  /** Spec 45: the stores and the relay behind an address a guest gives, and the gate that opens them. */
  readonly contacts: FakeGuestContactRepository
  readonly mailLedger: FakeGuestMailLedger
  readonly mailer: FakeMailer
  readonly logger: CapturingLogger
  readonly mailBudget: FakeMailBudget
  readonly mailThrottle: FakeGuestMailThrottle
  readonly guestMail: GuestMailReceipts
  /** G2 (spec 45): the recovery of a lost link. */
  readonly recover: GuestRecover
  /** G3 (spec 45): the queue the retention sweep replays. */
  readonly sweepGuestMails: ReturnType<typeof makeSweepGuestMails>
  readonly gate: ReturnType<typeof createGuestMailGate>
  /** G8 and G8b (spec 45): the host's cancel, restore and the dialog's count; `cancelMails.idle()` waits for the attempts. */
  readonly cancelMails: GuestCancelMails
  /** G7 (spec 45): the gallery link mailed to the guests; `albumMails.idle()` waits for the round. */
  readonly albumMails: GuestAlbumMails
  readonly cancel: ReturnType<typeof makeCancelGuestInvite>
  readonly restore: ReturnType<typeof makeRestoreGuestInvite>
  readonly previewCancel: ReturnType<typeof makePreviewGuestInviteCancellation>
  readonly viewOwnMail: ReturnType<typeof makeViewOwnMail>
  readonly stopMails: ReturnType<typeof makeStopGuestMails>
  readonly preferences: FakeMailPreferenceRepository
  readonly setDigest: ReturnType<typeof makeSetRsvpDigest>
  readonly submit: ReturnType<typeof makeSubmitRsvp>
  readonly getOwn: ReturnType<typeof makeGetOwnRsvp>
  readonly updateOwn: ReturnType<typeof makeUpdateOwnRsvp>
  readonly deleteOwn: ReturnType<typeof makeDeleteOwnRsvp>
  readonly postAbsentNote: ReturnType<typeof makePostAbsentNote>
  /** The wedding's invitation link, as a guest has it. */
  readonly token: () => Promise<string>
}

/** The scene, and the wedding's invitation saved with a date (replies hang on it). */
export const rsvpScene = async (
  options: {
    invited?: boolean
    guestMails?: boolean
    promotionTimer?: PromotionTimer
  } = {},
): Promise<RsvpScene> => {
  const base = await guestInviteScene()
  const contacts = new FakeGuestContactRepository()
  const mailLedger = new FakeGuestMailLedger().withContacts(contacts)
  const rsvps = new FakeGuestRsvpRepository({ contacts, mailLedger })
  const households = new FakeGuestHouseholdRepository(rsvps)
  const guests = new FakeGuestRepository()
  const preferences = new FakeMailPreferenceRepository().withMembers(
    { eventId: WEDDING, userId: OWNER },
    { eventId: WEDDING, userId: asUserId('user-mod') },
  )
  const guestbook = new FakeGuestbookRepository()
  const bus = new RecordingEventBus()
  const ids = new SceneIds()
  const { events, memberships, invites, audit, clock } = base
  mailLedger.withUnsentSink((eventId, n) => void invites.addUnsentGuestMails(eventId, n))
  const access = { events, memberships, invites }
  const publicAccess = { events, invites }
  const secrets = new FakeSecretTokens()
  const mailer = new FakeMailer()
  const logger = new CapturingLogger()
  const mailBudget = new FakeMailBudget(null, null)
  const mailThrottle = new FakeGuestMailThrottle()
  const gate = createGuestMailGate(
    options.guestMails ?? true,
    makeGuestMailGateReader({ events, invites, clients: new FakeClientRepository() }),
  )
  const mailDeps = {
    ledger: mailLedger,
    contacts,
    rsvps,
    throttle: mailThrottle,
    budget: mailBudget,
    mailer,
    logger,
    digest: (text: string) => secrets.digestOf(text),
    gate,
    secrets,
    publicUrl: 'https://app.example.test',
  }
  const guestMail = makeGuestMailReceipts(mailDeps)
  const promotion = makePromoteGuestMail(mailDeps, options.promotionTimer)
  const sweepGuestMails = makeSweepGuestMails({ ...mailDeps, events, invites, clock })
  const cancelMails = makeGuestCancelMails(mailDeps)
  const albumMails = makeGuestAlbumMails({ ...mailDeps, invites })
  const cancelDeps = { ...access, audit, clock, mails: cancelMails }
  const recover = makeGuestRecover({ ...mailDeps, events, invites, households, clock })
  const retired: string[] = []
  const invalidateBook = async (eventId: string, reason: string): Promise<void> =>
    void retired.push(`book:${eventId}:${reason}`)
  const invalidateExport = async (eventId: string, reason: string): Promise<void> =>
    void retired.push(`export:${eventId}:${reason}`)
  const hooks = { invalidateBook, invalidateExport }

  // Every event of the scene holds its owner as a member of the replies badge too.
  rsvps.addMember(WEDDING, OWNER)
  if (options.invited ?? true) {
    const saved = await base.save({ eventId: WEDDING, actorId: OWNER, title: 'Fête', ...PARTY })
    if (!saved.ok) throw new Error('the scene could not save its invitation')
  }

  return {
    ...base,
    rsvps,
    households,
    guests,
    guestbook,
    bus,
    retired,
    ids,
    getForm: makeGetRsvpForm({ ...access, rsvps, clock }),
    saveForm: makeSaveRsvpForm({ ...access, rsvps, audit, bus, clock, ids }),
    close: makeCloseRsvps({ ...access, rsvps, audit, bus, clock }),
    reopen: makeReopenRsvps({ ...access, rsvps, audit, bus, clock }),
    list: makeListRsvps({
      ...access,
      rsvps,
      households,
      preferences,
      contacts,
      promotion,
      clock,
    }),
    preferences,
    setDigest: makeSetRsvpDigest({ ...access, preferences }),
    hostAdd: makeHostAddRsvp({ ...access, rsvps, audit, bus, ids, clock }),
    hostUpdate: makeHostUpdateRsvp({
      ...access,
      rsvps,
      households,
      audit,
      bus,
      clock,
      promotion,
    }),
    hostDelete: makeHostDeleteRsvp({ ...access, rsvps, audit, bus, clock, ...hooks }),
    exportCsv: makeExportRsvps({ ...access, rsvps, households, audit, clock }),
    markSeen: makeMarkRsvpsSeen({ ...access, rsvps, clock }),
    countUnseen: makeCountUnseenRsvps({ rsvps }),
    purge: makePurgeExpiredRsvps({ rsvps, households, clock, bus, ...hooks }),
    listHouseholds: makeListHouseholds({ ...access, rsvps, households }),
    saveHousehold: makeSaveHousehold({ ...access, rsvps, households, bus, ids, clock }),
    importHouseholds: makeImportHouseholds({ ...access, households, audit, bus, ids, clock }),
    deleteHousehold: makeDeleteHousehold({ ...access, households, audit, bus, clock }),
    rotateHouseholdToken: makeRotateHouseholdToken({
      ...access,
      rsvps,
      households,
      audit,
      bus,
      ids,
      clock,
    }),
    markHouseholdReminded: makeMarkHouseholdReminded({
      ...access,
      rsvps,
      households,
      audit,
      bus,
      ids,
      clock,
    }),
    attachRsvp: makeAttachRsvpToHousehold({ ...access, rsvps, households, bus }),
    viewHousehold: makeViewHousehold({ ...publicAccess, rsvps, households }),
    viewAddress: makeViewInviteAddress({ ...publicAccess, rsvps, households, secrets }),
    secrets,
    contacts,
    mailLedger,
    mailer,
    logger,
    mailBudget,
    mailThrottle,
    guestMail,
    recover,
    sweepGuestMails,
    gate,
    cancelMails,
    albumMails,
    cancel: makeCancelGuestInvite(cancelDeps),
    restore: makeRestoreGuestInvite(cancelDeps),
    previewCancel: makePreviewGuestInviteCancellation(cancelDeps),
    submit: makeSubmitRsvp({
      ...publicAccess,
      rsvps,
      households,
      secrets,
      ids,
      bus,
      clock,
      guestMail,
    }),
    getOwn: makeGetOwnRsvp({ ...publicAccess, rsvps, households, secrets, bus, clock }),
    updateOwn: makeUpdateOwnRsvp({
      ...publicAccess,
      rsvps,
      households,
      secrets,
      bus,
      clock,
      guestMail,
    }),
    viewOwnMail: makeViewOwnMail({ ...publicAccess, rsvps, households, secrets, guestMail }),
    stopMails: makeStopGuestMails({ contacts, bus }),
    deleteOwn: makeDeleteOwnRsvp({
      ...publicAccess,
      rsvps,
      households,
      secrets,
      bus,
      clock,
      ...hooks,
    }),
    postAbsentNote: makePostAbsentNote({
      ...publicAccess,
      rsvps,
      households,
      secrets,
      guests,
      createEntry: makeCreateGuestbookEntry({ events, guestbook, ids, bus, clock }),
      ids,
      clock,
    }),
    view: makeViewGuestInvite({
      menus: new FakeEventMenuRepository(),
      events,
      invites,
      rsvps,
      clock,
      gateReader: makeGuestMailGateReader({ events, invites, clients: new FakeClientRepository() }),
    }),
    token: async () => (await invites.findByEvent(WEDDING))?.token.value ?? 'absent',
  }
}
