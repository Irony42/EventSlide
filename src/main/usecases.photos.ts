import { makeDeletePhoto } from '../application/usecases/photos/deletePhoto'
import { makeGetReelMedia } from '../application/usecases/highlights/getReelMedia'
import { makeDeleteAlbumBook } from '../application/usecases/book/deleteAlbumBook'
import { makeDownloadAlbumBook } from '../application/usecases/book/downloadAlbumBook'
import { makeCreateBookDraft } from '../application/usecases/book/createBookDraft'
import { makeDeleteBookDraft } from '../application/usecases/book/deleteBookDraft'
import { makeEditBookDraft } from '../application/usecases/book/editBookDraft'
import { makeGetBookDraft } from '../application/usecases/book/getBookDraft'
import { makePreviewBookDraft } from '../application/usecases/book/previewBookDraft'
import { makeRecomposeBookDraft } from '../application/usecases/book/recomposeBookDraft'
import type { BookDraftDeps } from '../application/usecases/book/bookDraftAccess'
import { makeGetAlbumBook } from '../application/usecases/book/getAlbumBook'
import { makePreviewAlbumBook } from '../application/usecases/book/previewAlbumBook'
import { makeReadBookFacts } from '../application/usecases/book/readBookFacts'
import { makeRequestAlbumBook } from '../application/usecases/book/requestAlbumBook'
import { makeRecoverReels } from '../application/usecases/highlights/recoverReels'
import { makeRequestReel } from '../application/usecases/highlights/requestReel'
import { makeTranscodeNextReel } from '../application/usecases/highlights/transcodeNextReel'
import { makeExportHighlights } from '../application/usecases/highlights/exportHighlights'
import { makeGetHighlights } from '../application/usecases/highlights/getHighlights'
import { makePreselectHighlights } from '../application/usecases/highlights/preselectHighlights'
import { makeSetPhotoHighlight } from '../application/usecases/highlights/setPhotoHighlight'
import { makeDownloadAlbumExport } from '../application/usecases/exports/downloadAlbumExport'
import { makeGetAlbumExport } from '../application/usecases/exports/getAlbumExport'
import { makeRequestAlbumExport } from '../application/usecases/exports/requestAlbumExport'
import { makeExportAlbum } from '../application/usecases/photos/exportAlbum'
import { makeGetPhotoMedia } from '../application/usecases/photos/getPhotoMedia'
import { makeIdentifyMediaViewer } from '../application/usecases/photos/identifyMediaViewer'
import { makeListEventPhotos } from '../application/usecases/photos/listEventPhotos'
import { makeListGuestPhotos } from '../application/usecases/photos/listGuestPhotos'
import { makeSaveGuestPhoto } from '../application/usecases/photos/saveGuestPhoto'
import { makeSetPhotoCaption } from '../application/usecases/photos/setPhotoCaption'
import { makeBackfillAutoFocals } from '../application/usecases/photos/backfillAutoFocals'
import { makeUploadPhotos } from '../application/usecases/photos/uploadPhotos'
import type { Adapters, UseCasePolicy } from './usecases'
import { type SharedHooks } from './usecases.shared'

/** The photos slice of the use-case bag: composition only, built by `buildUseCases`. */
export const photosUseCases = (
  adapters: Adapters,
  policy: UseCasePolicy,
  {
    invalidateReel,
    invalidateBook,
    invalidateExport,
    clearFeatured,
    engagement,
    jobNotice,
  }: SharedHooks,
) => ({
  // photos
  uploadPhotos: makeUploadPhotos({
    events: adapters.events,
    clients: adapters.clients,
    photos: adapters.photos,
    challenges: adapters.challenges,
    missions: adapters.missions,
    media: adapters.media,
    imageProcessor: adapters.imageProcessor,
    interestPoints: adapters.interestPoints,
    photoGate: adapters.photoProcessingGate,
    hasher: adapters.contentHasher,
    bus: adapters.bus,
    clock: adapters.clock,
    ids: adapters.ids,
    logger: adapters.logger,
    limits: { maxPixels: policy.maxImagePixels },
    // Files refused for want of room, counted (spec 44).
    engagement,
    // The rehearsal's photograph (spec 38): its key and its one slot.
    rehearsal: { preparation: adapters.preparation, secretTokens: adapters.secretTokens },
  }),
  // The points the uploads before this existed did not compute (spec 53, P2): outside requests, one at a time.
  backfillAutoFocals: makeBackfillAutoFocals({
    photos: adapters.photos,
    media: adapters.media,
    finder: adapters.interestPoints,
    isBusy: () =>
      adapters.photoProcessingGate.inUse() > 0 || adapters.photoProcessingGate.waiting() > 0,
  }),
  listEventPhotos: makeListEventPhotos({ events: adapters.events, photos: adapters.photos }),
  listGuestPhotos: makeListGuestPhotos({
    events: adapters.events,
    photos: adapters.photos,
    missions: adapters.missions,
    clock: adapters.clock,
  }),
  deletePhoto: makeDeletePhoto({
    clearFeatured,
    invalidateReel,
    invalidateBook,
    invalidateExport,
    events: adapters.events,
    photos: adapters.photos,
    clips: adapters.clips,
    media: adapters.media,
    bus: adapters.bus,
    clock: adapters.clock,
  }),
  setPhotoCaption: makeSetPhotoCaption({
    events: adapters.events,
    photos: adapters.photos,
    bus: adapters.bus,
    clock: adapters.clock,
    invalidateBook,
  }),
  getPhotoMedia: makeGetPhotoMedia({
    photos: adapters.photos,
    media: adapters.media,
    events: adapters.events,
    clock: adapters.clock,
  }),
  saveGuestPhoto: makeSaveGuestPhoto({
    events: adapters.events,
    photos: adapters.photos,
    media: adapters.media,
    engagement,
    clock: adapters.clock,
  }),
  identifyMediaViewer: makeIdentifyMediaViewer({
    guests: adapters.guests,
    tokens: adapters.guestTokens,
    memberships: adapters.memberships,
    clock: adapters.clock,
  }),
  exportAlbum: makeExportAlbum({
    events: adapters.events,
    photos: adapters.photos,
    guestbook: adapters.guestbook,
    guests: adapters.guests,
    media: adapters.media,
    archive: adapters.archive,
    clients: adapters.clients,
    streamHasher: adapters.streamHasher,
    clock: adapters.clock,
    logger: adapters.logger,
  }),

  // the verified archive (spec 22)
  invalidateExport,
  requestAlbumExport: makeRequestAlbumExport({
    events: adapters.events,
    clients: adapters.clients,
    photos: adapters.photos,
    voices: adapters.voices,
    exports: adapters.exports,
    exportFiles: adapters.exportFiles,
    bus: adapters.bus,
    clock: adapters.clock,
    logger: adapters.logger,
    freeDiskBytes: policy.export.freeDiskBytes,
    policy: policy.export,
  }),
  getAlbumExport: makeGetAlbumExport({
    events: adapters.events,
    clients: adapters.clients,
    exports: adapters.exports,
    clock: adapters.clock,
  }),
  downloadAlbumExport: makeDownloadAlbumExport({
    events: adapters.events,
    clients: adapters.clients,
    exports: adapters.exports,
    exportFiles: adapters.exportFiles,
    bus: adapters.bus,
    clock: adapters.clock,
    policy: { ttlDays: policy.export.ttlDays, capNoticeDays: policy.retention.capNoticeDays },
  }),

  // photo book
  invalidateBook,
  requestAlbumBook: makeRequestAlbumBook({
    events: adapters.events,
    clients: adapters.clients,
    photos: adapters.photos,
    books: adapters.books,
    drafts: adapters.bookDrafts,
    readFacts: makeReadBookFacts({
      photos: adapters.photos,
      reactions: adapters.reactions,
      guests: adapters.guests,
      missions: adapters.missions,
      guestbook: adapters.guestbook,
      invites: adapters.guestInvites,
    }),
    measurer: adapters.bookText,
    bus: adapters.bus,
    clock: adapters.clock,
    policy: policy.book,
  }),
  getAlbumBook: makeGetAlbumBook({
    events: adapters.events,
    books: adapters.books,
    photos: adapters.photos,
    guestbook: adapters.guestbook,
    bookFiles: adapters.bookFiles,
    drafts: adapters.bookDrafts,
    maxPhotos: policy.book.maxPhotos,
    maxMessages: policy.book.maxMessages,
    printEnabled: policy.book.printEnabled,
    maxPerEventPerDay: policy.book.maxPerEventPerDay,
    clock: adapters.clock,
  }),
  previewAlbumBook: makePreviewAlbumBook({
    events: adapters.events,
    clients: adapters.clients,
    photos: adapters.photos,
    reactions: adapters.reactions,
    guests: adapters.guests,
    guestbook: adapters.guestbook,
    missions: adapters.missions,
    invites: adapters.guestInvites,
    clock: adapters.clock,
    measurer: adapters.bookText,
    policy: policy.book,
  }),
  // the host's draft of the book (spec 47)
  getBookDraft: makeGetBookDraft(draftDepsOf(adapters, policy)),
  createBookDraft: makeCreateBookDraft(draftDepsOf(adapters, policy)),
  editBookDraft: makeEditBookDraft(draftDepsOf(adapters, policy)),
  recomposeBookDraft: makeRecomposeBookDraft(draftDepsOf(adapters, policy)),
  deleteBookDraft: makeDeleteBookDraft(draftDepsOf(adapters, policy)),
  previewBookDraft: makePreviewBookDraft({
    ...draftDepsOf(adapters, policy),
    guests: adapters.guests,
    missions: adapters.missions,
  }),
  downloadAlbumBook: makeDownloadAlbumBook({
    events: adapters.events,
    books: adapters.books,
    bookFiles: adapters.bookFiles,
    clock: adapters.clock,
  }),
  deleteAlbumBook: makeDeleteAlbumBook({
    events: adapters.events,
    books: adapters.books,
    bookFiles: adapters.bookFiles,
    bus: adapters.bus,
  }),

  // highlight reel
  invalidateReel,
  requestReel: makeRequestReel({
    events: adapters.events,
    clients: adapters.clients,
    photos: adapters.photos,
    reels: adapters.reels,
    renderer: adapters.reelRenderer,
    media: adapters.media,
    bus: adapters.bus,
    clock: adapters.clock,
    logger: adapters.logger,
    policy: policy.reel,
  }),
  transcodeNextReel: makeTranscodeNextReel({
    events: adapters.events,
    clients: adapters.clients,
    photos: adapters.photos,
    reels: adapters.reels,
    media: adapters.media,
    renderer: adapters.reelRenderer,
    hasher: adapters.contentHasher,
    bus: adapters.bus,
    clock: adapters.clock,
    logger: adapters.logger,
    policy: {
      secondsPerPhoto: policy.reel.secondsPerPhoto,
      maxOutputBytes: policy.reel.maxOutputBytes,
    },
    onFinished: jobNotice.notify,
  }),
  recoverReels: makeRecoverReels({
    reels: adapters.reels,
    media: adapters.media,
    clock: adapters.clock,
    logger: adapters.logger,
  }),

  // favourites
  setPhotoHighlight: makeSetPhotoHighlight({
    events: adapters.events,
    photos: adapters.photos,
    clock: adapters.clock,
  }),
  preselectHighlights: makePreselectHighlights({
    events: adapters.events,
    photos: adapters.photos,
    reactions: adapters.reactions,
    clock: adapters.clock,
  }),
  getHighlights: makeGetHighlights({
    events: adapters.events,
    photos: adapters.photos,
    reels: adapters.reels,
    media: adapters.media,
    secondsPerPhoto: policy.reel.secondsPerPhoto,
  }),
  getReelMedia: makeGetReelMedia({
    events: adapters.events,
    photos: adapters.photos,
    reels: adapters.reels,
    media: adapters.media,
    invalidateReel,
  }),
  exportHighlights: makeExportHighlights({
    events: adapters.events,
    photos: adapters.photos,
    media: adapters.media,
    archive: adapters.archive,
    logger: adapters.logger,
  }),
})

/** What every use case on the host's draft of the photo book reads (spec 47). */
const draftDepsOf = (adapters: Adapters, policy: UseCasePolicy): BookDraftDeps => ({
  events: adapters.events,
  clients: adapters.clients,
  drafts: adapters.bookDrafts,
  invites: adapters.guestInvites,
  readFacts: makeReadBookFacts({
    photos: adapters.photos,
    reactions: adapters.reactions,
    guests: adapters.guests,
    missions: adapters.missions,
    guestbook: adapters.guestbook,
    invites: adapters.guestInvites,
  }),
  measurer: adapters.bookText,
  bus: adapters.bus,
  clock: adapters.clock,
  logger: adapters.logger,
  policy: policy.book,
})
