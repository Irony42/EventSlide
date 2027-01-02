import { formattersFor } from './formatters'
import type { UiText } from './translations'

/**
 * English, for every surface: the guest’s phone, the host’s and the moderators’
 * consoles, and the projected wall.
 *
 * The type on this table is `UiText` — the whole of `fr.ts`, every literal widened to
 * `string` — so a key added to the French table fails the build here until this one
 * carries it. `translations.ts` has the argument, including the guest-only one it
 * reversed.
 *
 * Register: "you", polite, sentence case, no exclamation marks. The French table is
 * written in the vouvoiement the app uses everywhere; English has one form, so what
 * carries the same distance is the absence of slang and of contractions in refusals.
 *
 * Typography: the apostrophe is U+2019 (’), never the ASCII one — `orthography.test.ts`
 * refuses the ASCII apostrophe in every language, French included.
 */

const t = formattersFor('en')

export const en: UiText = {
  app: {
    name: 'EventSlide',
    loading: 'Loading…',
    loadFailed: 'Loading failed',
    retry: 'Try again',
    cancel: 'Cancel',
    close: 'Close',
    save: 'Save',
    confirm: 'Confirm',
    language: 'Language',
  },

  join: {
    title: 'Join the event',
    codeLabel: 'Event code',
    codeHint: 'The code printed on the card or shown on the screen.',
    nameLabel: 'Your first name',
    nameHint: (max: number) =>
      `It will appear under your photos (${t.number(max)} characters at most). You can leave it empty.`,
    submit: 'Join',
    submitting: 'Connecting…',
    welcome: (eventName: string) => `Welcome to ${eventName}`,
    logoAlt: (eventName: string) => `Logo of ${eventName}`,
    anonymous: 'Stay anonymous',
    /* Navigation pass, batch A: leaving a wrong event, a code that opens nothing, the way to the organiser area. */
    notYourEvening: 'Not your event?',
    notOpenHint:
      'If you scanned a QR code, the event may not be open yet, or it may be over. Try again in a moment, or ask the organiser.',
    albumHint: 'Party already over? Ask the organiser for the album link.',
    /* UX pass H2: "not your evening" asks before it wipes the device. */
    leaveTitle: 'Leave this event on this phone?',
    leaveBody:
      'Photos and voice messages still waiting to be sent from this phone will be removed. To manage or delete the photos you already sent, you will have to join the event again. Photos already on the screen stay there.',
    leaveConfirm: 'Leave the event',
    leaveCancel: 'Stay',
    /* Draft event (UX pass G8b): a right code on an event that has not opened. */
    notOpenYetTitle: 'This event is not open yet',
    notOpenYetOpensAt: (when: string) => `Opening planned: ${when}.`,
    notOpenYetLater: 'Your code is right. Come back a little later, or ask the organiser.',
    tryAgain: 'Try again',
    otherCode: 'Enter another code',
    organiserLink: 'Organiser area',
  },

  upload: {
    intro: 'Add your photos. They will appear on the screen once they are approved.',
    addPhotos: 'Choose from your photos',
    takePhoto: 'Take a photo',
    captionPlaceholder:
      'A few words to go with your photos? They will show with them on the screen.',
    captionPlaceholderClip:
      'A few words to go with your video? They will show with it on the screen.',
    takePhotoOrClip: 'Take a photo or video',
    addPhotosOrClips: 'Choose from your photos and videos',
    clipLimitLine: (seconds: number) =>
      `Video: ${t.number(seconds)}\u00a0s maximum, shown without sound.`,
    sendWithClip: (count: number) =>
      t.count(count, {
        one: 'Send the photo and the video',
        other: `Send the ${t.number(count)} photos and the video`,
      }),
    pickOneClipOnly: 'One video at a time: only the first one was kept.',
    pickRefused: (name: string, withClips: boolean) =>
      withClips
        ? `“${name}” is not a photo or a video, so it was left out.`
        : `“${name}” is not a photo, so it was left out.`,
    pickHeavy: (name: string) => `“${name}” is very large: preparing it may take a moment.`,
    pickClipStillSending: 'A video is already on its way: choose the next one once it has arrived.',
    captionLabel: 'Caption',
    captionHint: (max: number) => `${t.number(max)} characters maximum.`,
    send: 'Send',
    sendCount: (count: number) =>
      t.count(count, { one: 'Send the photo', other: `Send the ${t.number(count)} photos` }),
    queueEmpty: 'No photos selected yet.',
    foldPane: 'Fold',
    /* The pane while a guestbook message is written (spec 55, 3.9): one line that leads back to it. */
    writingBack: 'Back to the photos',
    writingPhotos: (count: number) =>
      t.count(count, { one: '1 photo chosen', other: `${t.number(count)} photos chosen` }),
    writingVideo: '1 video chosen',
    writingPhotosAndVideo: (count: number) =>
      t.count(count, {
        one: '1 photo and 1 video chosen',
        other: `${t.number(count)} photos and 1 video chosen`,
      }),
    openPane: 'Send a photo',
    openPaneReady: (count: number) =>
      t.count(count, {
        one: 'Reopen the pane: 1 photo ready',
        other: `Reopen the pane: ${t.number(count)} photos ready`,
      }),
    itemPending: 'Ready',
    itemUploading: 'Sending',
    itemDone: 'Sent',
    itemDuplicate: 'Already sent',
    itemFailed: 'Failed',
    mine: 'Your uploads',
    statusPending: 'Waiting for approval',
    statusPublished: 'On the screen',
    statusRejected: 'Not selected',
    statusHidden: 'Taken off the screen',
    deleteOwn: 'Delete',
    deleteOwnConfirm: 'Delete this photo? This cannot be undone.',
    eraseOpen: 'Delete everything I sent',
    eraseTitle: 'Delete everything?',
    eraseBody:
      'Your photos, videos, captions, reactions and first name will be erased from the event: from the screen, the album and the organiser’s list. This cannot be undone.',
    eraseLimits:
      'A copy the organiser or another guest has already saved, or that someone captured with a screenshot, cannot be taken back.',
    eraseConfirm: 'Yes, delete everything',
    eraseCancel: 'No, keep them',
    eraseFailed: 'The deletion did not go through. Try again, or ask the organiser.',
    eraseDoneTitle: 'Done',
    eraseDone:
      'Everything you had sent has been deleted from the event. This phone is no longer linked to it.',
    revokedTitle: 'Your access was removed',
    revokedBody:
      'The organiser removed your access, so you can no longer send photos. You can still delete everything you sent.',

    itemPreparing: 'Preparing…',
    queueLabel: 'Photos to send',
    queueSummary: (done: number, total: number) => `${t.number(done)} of ${t.number(total)} sent`,
    queueFailed: (count: number) =>
      t.count(count, {
        one: 'One upload failed.',
        other: `${t.number(count)} uploads failed.`,
      }),
    /**
     * What the pane says once every photo of the batch has arrived, in one line: how many, and
     * how many of them the event already held. The rows behind it keep each photo's own word.
     * Counted by `t.count`, so the agreement is the language's own, zero included.
     */
    queueDone: (arrived: number, already: number) => {
      if (already > 0 && already === arrived) {
        return t.count(arrived, {
          one: 'This photo was already there',
          other: `These ${t.number(arrived)} photos were already there`,
        })
      }
      const sent = t.count(arrived, {
        one: `${t.number(arrived)} photo sent`,
        other: `${t.number(arrived)} photos sent`,
      })
      if (already === 0) return sent
      const there = t.count(already, {
        one: `${t.number(already)} was already there`,
        other: `${t.number(already)} were already there`,
      })
      return `${sent} (${there})`
    },
    queueViewMine: 'See my uploads',
    queueDetails: 'Details',
    queueDismiss: 'Hide the summary',
    itemAlt: (position: number) => `Photo ${t.number(position)} to send`,
    itemProgress: (position: number) => `Sending photo ${t.number(position)}`,
    removeItem: (position: number) => `Remove photo ${t.number(position)}`,
    retryItem: (position: number) => `Send photo ${t.number(position)} again`,
    captionRemaining: (remaining: number) =>
      t.count(remaining, {
        one: `${t.number(remaining)} character left.`,
        other: `${t.number(remaining)} characters left.`,
      }),
    signedAs: (name: string) => `Your photos will appear under the name ${name}.`,
    signedAnonymous: 'Your photos will appear without a name.',
    mineEmpty: 'You have not sent any photos yet.',
    mineFailed: 'The list of your uploads could not be updated. Try again.',
    mineAlt: 'Your photo',
    /* "Levez les yeux" (UX review 2026-10-30): a photo of the guest's goes from waiting to on the wall. */
    photoDeveloped: 'Approved! It is about to appear on the screen: look up.',
    photoDevelopedAway: 'It has been on the screen.',
    deleteOwnNumbered: (position: number) => `Delete photo ${t.number(position)}`,
    notJoinedTitle: 'Join the event to send your photos',
    notJoinedHint: 'Scan the QR code again, or type the event code.',
    notJoinedAction: 'Enter the code',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    galleryUnavailable: 'This event is no longer available. You can no longer send photos to it.',
    rowUnavailable: 'Event unavailable.',
    galleryUnavailableAction: 'Enter the code again',

    missionsTitle: 'Missions',
    missionsHint: 'Tap a mission, then send your photo.',
    missionDone: 'Done',
    missionChosen: 'Chosen',
    missionDoneByRoom: 'Already photographed',
    missionFor: (prompt: string) => `These photos will count towards “${prompt}”.`,

    itemQueued: 'Will go as soon as the network is back',
    itemExpiredHint: 'This photo could not be sent. Send it again if you still have it.',
    offlineTitle: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo is waiting for the network`,
        other: `${t.number(count)} photos are waiting for the network`,
      }),
    offlineHint:
      'They are saved on your phone and will leave as soon as the connection is back. You can close this page.',
    offlineSending: 'Sending the waiting photos…',
    offlineRetry: 'Send now',

    /* Guest traps and end-of-evening pass (revue UX 30/10: INV-1, 4, 7, 8). */
    offlineHintNoSync:
      'They are saved on your phone and will leave as soon as the connection is back. Keep this page open until then.',
    queueReady: (count: number) =>
      t.count(count, {
        one: 'One photo ready: tap Send.',
        other: `${t.number(count)} photos ready: tap Send.`,
      }),
    leaveWaitCount: (done: number, total: number) =>
      `Please wait, sending (${t.number(done)}/${t.number(total)})`,
    leaveWait: 'Please wait, sending…',
    endedTitle: 'That’s it for tonight.',
    endedThanks: (count: number) =>
      t.count(count, {
        one: 'Thank you for your photo!',
        other: `Thank you for your ${t.number(count)} photos!`,
      }),
    endedThanksNone: 'Thank you for being with us!',
    endedAlbum: 'The organisers will share the album.',
    endedPending: (count: number) =>
      t.count(count, {
        one: 'One photo is still waiting for the organiser to approve it.',
        other: `${t.number(count)} photos are still waiting for the organiser to approve them.`,
      }),
    queueClosed: (count: number) =>
      t.count(count, {
        one: 'The evening is over: this photo was not sent.',
        other: 'The evening is over: these photos were not sent.',
      }),

    installTitle: 'Keep the event within reach',
    installHint:
      'Add it to your home screen to find the event again later, without looking for the QR code.',
    installIosHint: 'Open the Share menu, then choose “Add to Home Screen”.',
    installAction: 'Add to home screen',
    installDismiss: 'Hide this suggestion',

    clipSection: 'Video',
    clipHint: (seconds: number, megabytes: number) =>
      `${t.number(seconds)} seconds and ${t.number(megabytes)} MB maximum. The video is played without sound.`,
    clipSend: 'Send the video',
    clipDiscard: 'Remove this video',
    clipCancel: 'Cancel the upload',
    clipAlreadySent:
      'This video is already on the server. It will be processed, then offered to the organiser.',
    clipChosen: 'Video ready to send',
    clipSize: (megabytes: number) => `${t.number(megabytes)} MB`,
    clipTooLarge: (megabytes: number) =>
      `This video is over ${t.number(megabytes)} MB. Record a shorter sequence.`,
    clipTooLong: (seconds: number) =>
      `This video is over ${t.number(seconds)} seconds. Record a shorter sequence.`,
    clipNotAVideo: 'This file is not a video.',
    /**
     * The trim screen (spec 16), opened in place of a "too long" refusal. Nothing on it
     * can be wrong: the handles keep the range valid, so there is no error sentence here.
     */
    clipTrimTitle: (seconds: number) => `Choose the ${t.number(seconds)} seconds to keep`,
    clipTrimStart: 'Start of the clip',
    clipTrimEnd: 'End of the clip',
    clipTrimValue: (seconds: number) => `${t.number(seconds)} seconds`,
    clipTrimSummary: (seconds: number, maxSeconds: number) =>
      `Clip: ${t.number(seconds)} s of ${t.number(maxSeconds)} s at most`,
    clipTrimPlay: 'Play the clip',
    clipTrimPause: 'Pause the clip',
    clipTrimNoPreview: 'No preview on this device. The clip will still be cut.',
    clipTrimWholeFileSent:
      'Only the part you chose is kept. If this phone cannot cut it, the whole video is sent and then cut.',
    clipSendTrimmed: 'Send this clip',
    clipUploading: 'Sending the video…',
    clipQueued: 'In the queue…',
    clipRunning: 'Processing the video…',
    clipDone: 'Video sent. It will appear on the screen once it is approved.',
    clipProgress: 'Sending the video',
    clipQueueFullRetry: (seconds: number) =>
      seconds <= 1
        ? 'A lot of videos are being processed. Try again in a moment.'
        : `A lot of videos are being processed. Try again in ${t.number(seconds)} seconds.`,
    clipQueueFreed: 'The queue has cleared. You can send the video again.',
    clipStillWorking:
      'This video is taking longer than expected to process. Reload the page in a few minutes to find out whether it worked.',
    clipNotQueued:
      'Videos are not held on your phone: they are too heavy. Try again when the connection is back.',
    mineClipAlt: 'Your video',
    mineClipBadge: 'Video',
    mineClipLength: (seconds: number) => `Video · ${t.number(seconds)} s`,
    mineMission: (prompt: string) => `Mission: ${prompt}`,
    mineChallenge: 'Challenge',
    introImmediate: 'Add your photos. They will appear on the screen straight away.',
    noticeLink: 'How your photos are used',
    noticeTitle: 'Before your first photo',
    noticeEyebrow: 'Good to know',
    noticeChangedTitle: 'This information has changed',
    noticeChangedHint:
      'The rules have changed since you agreed, and we cannot tell which ones. The details list them all.',
    noticeAcknowledge: 'I understand',
    noticeGist: {
      seen: {
        afterReview:
          'Once approved, your photos go to the screen, the guests and the album the organiser can share.',
        immediate:
          'Your photos go straight to the screen, the guests and the album the organiser can share.',
      },
      held: 'Until the reveal, only the organiser and the moderators see them.',
      heldAt: (time: string) =>
        `Until the reveal at ${time}, only the organiser and the moderators see them.`,
      heldOn: (when: string) =>
        `Until the reveal on ${when}, only the organiser and the moderators see them.`,
      keptDays: (days: number) =>
        t.count(days, {
          one: `They are deleted ${t.number(days)} day after the organiser ends the event.`,
          other: `They are deleted ${t.number(days)} days after the organiser ends the event.`,
        }),
      keptUntilErased: 'They stay until the organiser deletes them.',
      askHost: 'To have one taken down, ask the organiser.',
      selfRemovalSeconds: (seconds: number) =>
        t.count(seconds, {
          one: `${t.number(seconds)} second after sending to delete a photo not yet approved; after that, ask the organiser.`,
          other: `${t.number(seconds)} seconds after sending to delete a photo not yet approved; after that, ask the organiser.`,
        }),
      selfRemovalMinutes: (minutes: number) =>
        t.count(minutes, {
          one: `${t.number(minutes)} minute after sending to delete a photo not yet approved; after that, ask the organiser.`,
          other: `${t.number(minutes)} minutes after sending to delete a photo not yet approved; after that, ask the organiser.`,
        }),
      selfRemovalHours: (hours: number) =>
        t.count(hours, {
          one: `${t.number(hours)} hour after sending to delete a photo not yet approved; after that, ask the organiser.`,
          other: `${t.number(hours)} hours after sending to delete a photo not yet approved; after that, ask the organiser.`,
        }),
    },
    noticeReadDetail: 'Read the details',
    noticeWhatHappens: 'What happens to your photos',
    noticeWhoSees: 'Who sees your photos',
    noticeHowLong: 'How long they are kept',
    noticeRemoval: 'Having one removed',
    noticeMetadataStripped:
      'The location and device details are removed from every photo as it arrives.',
    noticePublication: {
      afterReview: 'The organiser approves each photo before it appears on the screen.',
      immediate:
        'They appear on the screen as soon as they arrive. The organiser can take any of them down at any time.',
    },
    noticeAudiences: {
      wall: 'Anyone looking at the event’s screen, in the room or through its link, once a photo is on it.',
      guestFeed:
        'The other guests at the event, on their own phones, in “Photos from the evening”: they see the photo shown on the screen, with your first name if you gave one, and its caption.',
      organisers:
        'The organiser and their team, who see everything you send and can download the photos shown on the screen.',
      sharedGallery:
        'Anyone the organiser sends a private link to the album, if they make one, and anyone that link is forwarded to: they can view and download the photos shown on the screen in full resolution, until the link expires or is withdrawn.',
    },
    /** Said after the audiences, only on an evening where saving is on (spec 24). */
    noticeGuestSave:
      'The other guests can save your photo on their phone, without the place or the camera it was taken with. A saved copy cannot be taken back.',
    noticeRetentionDays: (days: number) =>
      t.count(days, {
        one: `They are deleted automatically ${t.number(days)} day after the organiser ends the event.`,
        other: `They are deleted automatically ${t.number(days)} days after the organiser ends the event.`,
      }),
    noticeRetentionNone:
      'No automatic deletion is planned: they stay until the organiser deletes them.',
    noticeRemovalSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `You can delete one yourself within ${t.number(seconds)} second of sending it, as long as it has not been approved.`,
        other: `You can delete one yourself within ${t.number(seconds)} seconds of sending it, as long as it has not been approved.`,
      }),
    noticeRemovalMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `You can delete one yourself within ${t.number(minutes)} minute of sending it, as long as it has not been approved.`,
        other: `You can delete one yourself within ${t.number(minutes)} minutes of sending it, as long as it has not been approved.`,
      }),
    noticeRemovalHours: (hours: number) =>
      t.count(hours, {
        one: `You can delete one yourself within ${t.number(hours)} hour of sending it, as long as it has not been approved.`,
        other: `You can delete one yourself within ${t.number(hours)} hours of sending it, as long as it has not been approved.`,
      }),
    noticeRemovalOtherwise: 'Otherwise, ask the organiser: they can delete any photo.',
    noticeRemovalAskHost: 'Ask the organiser: they can delete any photo.',
    noticeErasure: (action: string, section: string) =>
      `You can also delete everything from your phone: “${action}”, under “${section}”.`,
    clipDoneImmediate: 'Video sent. It is going up on the screen.',

    /* ---- Added by guest reactions. ---- */

    reactionKinds: {
      love: 'Love',
      laugh: 'Haha',
      wow: 'Wow',
      cheers: 'Cheers',
      clap: 'Applause',
    },
    reactionsGroup: (position: number) => `React to photo ${t.number(position)}`,
    reactionsFailed: 'The reactions could not be loaded.',
  },

  ui: {
    dialogClose: 'Close the dialog',
    tourStep: (step: number, total: number) => `Step ${step} of ${total}`,
    tourNext: 'Next',
    tourPrevious: 'Back',
    tourSkip: 'Skip',
    tourFinish: 'Done',
    tourLater: 'Later',
    tourStart: 'Take the tour',
    dismissNotification: 'Hide this notification',
    percent: (value: number) => t.percent(value),
    optional: 'Optional',
  },

  shell: {
    skipToContent: 'Skip to main content',
    sessionChecking: 'Checking your session…',
    sessionFailed: 'Your session could not be checked. Check your network, then try again.',
    crashTitle: 'This screen stopped',
    crashHint: 'Nothing is lost: your photos are on the server. Try again to carry on.',
    notFoundTitle: 'Page not found',
    notFoundHint: 'This address does not exist. Check the link, or go back to the start.',
    notFoundHome: 'Back to the start',
    /* Navigation pass, batch B: the way home from a 404 or a crash, and the expired-session banner. */
    hostHome: 'Go to your events',
    sessionExpired: 'Your session has expired.',
    sessionExpiredAction: 'Sign in again',
    sessionExpiredKeeps:
      'Sign-in opens in a new tab: come back here afterwards, what you typed is still there.',
    crashAutoRetry: 'Trying again automatically in a moment…',
  },

  consoleErrors: {
    'event.notFound': 'You do not have access to this event, or it no longer exists.',
  },

  errors: {
    'feedback.alreadyGiven': 'You have already given your feedback. Thank you!',
    'feedback.notPublishable': 'Its author did not agree to publication.',
    'feedback.notAsked': 'This party is not waiting for your feedback.',
    'feedback.notFound': 'This feedback no longer exists.',
    'feedback.withdrawn': 'This feedback was withdrawn by its author.',
    'feedback.notWithdrawn': 'Only withdrawn feedback can be cleared.',
    'feedback.ratingInvalid': 'Choose one to five hearts.',
    'feedback.textInvalid': 'This text contains a character that is not accepted.',
    'feedback.textTooLong': 'This text is too long.',
    'feedback.textRequired': 'To publish your feedback, write us a few words.',
    'feedback.publishInvalid': 'This publication choice is not accepted.',
    'feedback.localeInvalid': 'This language is not supported.',
    'feedback.signatureInvalid': 'This first name contains a character that is not accepted.',
    'feedback.signatureTooLong': 'This first name is too long.',
    'feedback.occasionInvalid': 'This occasion is not in the list.',
    'clientName.empty': 'Give the client a name.',
    'clientName.tooLong': 'This name is too long.',
    'clientName.invalid': 'This name contains a character that is not accepted.',
    'clientCeilings.maxEventsInvalid': 'This number of events is not accepted.',
    'clientCeilings.maxEventsPerPeriodInvalid': 'This number of events per period is not accepted.',
    'clientCeilings.maxTotalBytesInvalid': 'This total storage is not accepted.',
    'clientCeilings.maxEventQuotaBytesInvalid': 'This event quota is not accepted.',
    'clientCeilings.maxRetentionDaysInvalid':
      'This retention is not accepted: from 1 to 3,650 days.',
    'clientCeilings.maxLiveDaysInvalid':
      'This length of an ongoing event is not accepted: from 1 to 365 days.',
    'clientCeilings.periodStartedAtInvalid': 'This start of period is not accepted.',
    'clientCeilings.clipsAllowedInvalid': 'This video setting is not accepted.',
    'clientCeilings.channelsAllowedInvalid': 'This messaging setting is not accepted.',
    'clientCeilings.booksAllowedInvalid': 'This photo book setting is not accepted.',
    'clientCeilings.liveAllowedInvalid': 'This opening setting is not accepted.',
    'siteLookup.queryInvalid':
      'Enter an id, a code, an address or an event name (300 characters at most).',
    'takedown.hostReasonInvalid': 'The reason for the host must fit in 500 characters at most.',
    'hostAnnouncement.subjectInvalid':
      'The subject must fit on one line of 150 characters at most.',
    'hostAnnouncement.textInvalid': 'The message must be 1 to 5000 characters long.',
    'hostAnnouncement.linkInvalid':
      'The link must be an https:// address of at most 500 characters, with no space.',
    'hostAnnouncement.mailerRequired':
      'This instance does not send mail: no announcement can go out.',
    'hostAnnouncement.noRecipients': 'There is no active owner to write to.',
    'hostAnnouncement.duplicate':
      'This announcement was just saved: the same words are still going out or went out less than ten minutes ago.',
    'audit.reasonInvalid':
      'The reason must fit on one line of 200 characters at most, with no e-mail address.',
    'reset.mailerRequired': 'This instance does not send mail: no reset link can be issued.',
    'reset.mailNotSent': 'The mail server refused the message. No link was issued.',
    'reset.approverUnavailable':
      'This account belongs to no client, or to several: no owner can approve the request.',
    'reset.requestNotFound': 'This request does not exist, or has not been approved yet.',
    'reset.tooManyForAddress':
      'This address has already received several resets. Try again in an hour.',
    'account.disabled': 'This account is switched off.',
    'account.operatorProtected': 'An operator’s account can be neither switched off nor deleted.',
    'account.holdsEvents': 'This account owns an event: hand it over or purge it first.',
    'account.holdsMedia': 'This account uploaded photos or videos, whose files would stay on disk.',
    'account.holdsReviews': 'This account reviewed photos, whose rows carry its name.',
    'account.lastClientOwner':
      'This account is the only owner of a client that still has members or events: add an owner, or end the client’s engagement.',
    'client.graceInvalid': 'This grace period is not accepted. Give a whole number of days.',
    'client.offboarding': 'This client’s engagement is ending: its suspension cannot be lifted.',
    'client.purgeHeld':
      'An event of this client has its purge held to keep evidence. Release the hold before deleting the client.',
    'client.eraseIncomplete':
      'The deletion could not finish. What was deleted stays deleted, no e-mail was sent and the client stays suspended: try again, or the automatic purge will finish it.',
    unknown: 'Something went wrong. Try again in a moment.',
    network: 'The connection dropped. Check your network, then try again.',
    'request.invalid': 'The information sent is not valid.',

    'auth.invalidCredentials': 'Wrong email address or password.',
    'auth.required': 'Sign in to continue.',
    'auth.forbidden': 'You do not have the rights for this action.',
    'auth.passwordChangeRequired': 'Choose a new password before you continue.',
    'auth.invalidToken': 'This link is no longer valid. Ask for a new one.',
    'auth.invalidSecondFactor':
      'That code is not valid. Wait for the next one in your app, or use a recovery code.',
    'auth.secondFactorExpired': 'This sign-in has expired. Start again with your password.',
    'auth.tooManySecondFactorAttempts': 'Too many wrong codes. Try again in a quarter of an hour.',
    'auth.secondFactorRequired': 'This account must first pass two-step verification.',
    'auth.stepUpRequired': 'Confirm who you are to continue.',
    'signup.notPending': 'This request has already been handled.',
    'signup.notFound': 'This request no longer exists.',
    'auth.secondFactorAlreadyEnrolled': 'Two-step verification is already on for this account.',
    'auth.noEnrolmentInProgress': 'No set-up is in progress. Start again.',
    'auth.secondFactorUnavailable':
      'This server cannot check the app’s code right now. Use a recovery code.',
    'auth.totpCodeInvalid': 'Enter the six digits the app is showing.',
    'auth.secondFactorNotEnrolled': 'Two-step verification is not on for this account.',
    'feature.unavailable': 'This feature is not available on this server.',

    // The rehearsal (spec 38).
    'preparation.keyInvalid': 'That step of the preparation does not exist.',
    'preparation.testNotAllowed':
      'The test is only possible for an event that is being prepared or open.',
    'preparation.testTokenInvalid':
      'This test link has expired. Start again from your event’s page.',
    'preparation.testAlreadySent':
      'A test photo has already been sent. Start again from your event’s page to send another.',
    'preparation.testSingleFile': 'The test takes one photo at a time.',

    'event.notFound': 'This code does not match any open event.',
    'event.guestsFull':
      'This event has reached its maximum number of guests. Let the organiser know.',
    'event.notAcceptingUploads': 'This event is no longer accepting photos.',
    'event.quotaExceeded': 'The event is full. Let the organiser know.',
    'event.slugUnavailable': 'This address is already in use.',
    'event.customSlugNotAllowed': 'This instance does not allow choosing your own address.',
    'event.creationRateLimited': 'You created too many events recently. Try again later.',
    'event.quotaAboveCeiling': 'This quota exceeds the limit this server allows.',
    'event.duplicateFailed':
      'The copy could not be completed. Nothing was created, you can try again.',
    'event.creationNotAllowed': 'Your account cannot create events on this server.',
    'client.notFound': 'This client account could not be found.',
    'client.suspended':
      'The account this event belongs to is suspended: this action is not possible.',
    'client.ownerRequired': 'Only an owner of the account can read this.',
    'client.ceilingReached': 'Your account has reached the number of events it is allowed.',
    'client.storageFull': 'The event is full. Let the organiser know.',
    'client.liveNotAllowed': 'Your account cannot open an event right now.',
    'client.liveWindowOver':
      'The opening period of this event is over: it can no longer be reopened.',
    'client.retentionAboveCeiling': 'This retention period is longer than your account allows.',
    'client.clipsNotAllowed': 'Videos are not available for this event.',
    'event.immutable': 'This event is archived and can no longer be changed.',
    'event.illegalTransition': 'This change of state is not possible.',

    'guest.revoked': 'Your access was withdrawn by the organiser.',
    'guestToken.expired': 'Your access has expired. Scan the QR code again.',
    'guestToken.malformed': 'Your access is no longer valid. Scan the QR code again.',
    'guestToken.badSignature': 'Your access is no longer valid. Scan the QR code again.',

    'photo.notFound': 'This photo no longer exists.',
    'photo.illegalTransition': 'This action is not possible on this photo.',
    'moderation.statusChanged':
      'This photo was changed in the meantime: it is not put back on the screen.',
    'highlight.notPublished': 'Only a published photo can be a favourite.',
    'highlight.empty': 'No favourites yet.',
    'book.alreadyRunning': 'A book is already being prepared.',
    'book.empty': 'No published photo yet: there is no book to make.',
    'book.draftExists': 'A draft already exists: go back to the automatic book to make a new one.',
    'book.draftConflict': 'The draft changed in the meantime: reload it before going on.',
    'book.proofBlocking': 'Red points remain to be fixed before the book can be validated.',
    'book.editInvalid': 'This change is not possible on this book.',
    'book.dailyLimitReached': 'You have reached today’s limit of books. Try again tomorrow.',
    'book.unavailable': 'Photo books are unavailable at the moment.',
    'book.notAllowed': 'Your space does not include photo books.',
    'book.notFound': 'This book is no longer available. Make it again.',
    'book.titleEmpty': 'Give the book a title.',
    'book.titleTooLong': 'This title is too long.',
    'book.subtitleTooLong': 'This subtitle is too long.',
    'export.alreadyRunning': 'An archive is already being prepared.',
    'export.notClosed': 'The archive can be prepared once the event is closed.',
    'export.noRoom':
      'The server does not have enough room to prepare the archive. Download the album directly, or tell the operator.',
    'export.tooLarge':
      'The archive would be larger than the server agrees to prepare. Download the album directly.',
    'export.dailyLimitReached':
      'The daily limit of archives for this event has been reached. Try again tomorrow, or download the album directly.',
    'export.unavailable':
      'Preparing archives is switched off on this server. Download the album directly.',
    'export.notFound': 'This archive is no longer available. Prepare it again.',
    'reel.notEnoughPhotos': 'You need at least three published favourites to make a video.',
    'reel.tooManyPhotos': 'Too many favourites for one video: remove a few.',
    'reel.alreadyRunning': 'A video is already being made.',
    'reel.queueFull': 'Many videos are waiting. Try again in a few minutes.',
    'reel.notAllowed': 'The highlight video is not part of your plan.',
    'reel.transcoderUnavailable': 'The highlight video is not available on this server.',
    'reel.notReady': 'The video is not ready.',
    'reel.eventUnavailable': 'This event is no longer available.',
    'reel.renderFailed': 'The video could not be made. Try again.',
    'reel.storageFailed': 'The video could not be saved. Try again.',
    'reel.timedOut': 'The video took too long. Try again.',
    'reel.cancelled': 'The video was interrupted. Try again.',

    'image.unsupportedFormat': 'This file is not a photo. Accepted formats: JPEG, PNG, HEIC, WebP.',
    'image.corrupt': 'This photo looks damaged. Try another one.',
    'image.animated': 'Animated images are not accepted.',
    'image.renderFailed': 'This photo could not be processed. Try another one.',
    'image.renderUnavailable':
      'This photo could not be processed right now: the server is temporarily unavailable. Try again in a moment.',
    'upload.tooLarge': 'This photo is over the maximum size.',
    'upload.tooManyFiles': 'Too many photos at once. Send them in several batches.',

    'caption.tooLong': 'Caption too long.',
    'caption.empty': 'The caption is empty.',

    'password.tooShort': 'Password too short.',
    'password.tooLong': 'Password too long.',
    'password.tooCommon': 'This password is too common.',
    'password.sameAsEmail': 'The password cannot be your email address.',
    'password.sameAsName': 'The password cannot be your name.',
    'password.tooRepetitive': 'This password is too repetitive.',
    'password.unchanged': 'Choose a password different from the current one.',
    'password.mismatch': 'The two passwords do not match.',

    'eventName.empty': 'Give your event a name.',
    'eventName.tooShort': 'This name is too short.',
    'eventName.tooLong': 'This name is too long.',
    'eventName.malformed': 'The name needs at least one letter or digit.',
    'slug.tooShort': 'The address must be at least two characters.',
    'slug.tooLong': 'This address is too long.',
    'slug.malformed': 'The address accepts only unaccented letters, digits and hyphens.',
    'slug.reserved': 'This address is reserved. Choose another one.',
    'logo.tooLarge': 'This logo is too heavy, even once shrunk. Try another one.',
    'logo.notFound': 'This logo no longer exists.',
    'logo.saveFailed': 'The logo could not be saved. Try again.',
    'eventSettings.welcomeInvalid': 'This message is not valid.',
    'eventSettings.welcomeTooLong': 'This message is too long.',
    'eventSettings.welcomeTooManyLines': 'This message has too many lines.',
    'eventSettings.saveFailed': 'The settings could not be saved. Try again.',
    'eventSettings.revealInPast': 'The reveal time must be in the future.',
    'eventSettings.revealDone':
      'The evening is already revealed: the time can no longer be moved or cleared.',
    'eventSettings.revealInstantInvalid': 'This reveal time is not valid.',
    'eventSettings.graceSecondsInvalid': 'This deletion window is not accepted.',
    'eventSettings.retentionDaysInvalid': 'This retention period is not accepted.',
    'eventSettings.maxPhotosPerGuestInvalid': 'This number of photos per guest is not accepted.',
    'wallMixed.wallTooShort': 'The time on the wall must be between 30 seconds and 60 minutes.',
    'wallMixed.wallTooLong': 'The time on the wall must be between 30 seconds and 60 minutes.',
    'wallMixed.slideshowTooShort': 'The slideshow time must be between 15 seconds and 30 minutes.',
    'wallMixed.slideshowTooLong': 'The slideshow time must be between 15 seconds and 30 minutes.',
    'eventSettings.wallLanguageInvalid':
      'This language is not available. Choose one from the list.',
    'email.malformed': 'This email address is not valid.',
    'user.notFound': 'No account matches this email address.',
    'membership.alreadyExists': 'This person already moderates this event.',
    'invitation.tooManyForAddress':
      'This address has already received several invitations. Try again in an hour.',
    'invitation.notFound':
      'This invitation is no longer valid. Ask the person who sent it for a new one.',
    'invitation.signInRequired':
      'An account already uses the address this invitation was written to. Sign in with that account: you will come back here to accept.',
    'terms.notAccepted': 'To continue, tick the box that accepts the terms of use.',
    'invitation.wrongAccount':
      'This invitation was written for a different email address than this account’s.',
    'invitation.credentialsRequired':
      'Sign in with the invited account, or choose a name and a password.',
    'accountName.empty': 'Enter your name.',
    'accountName.tooLong': 'That name is too long.',

    'displayName.tooLong': 'First name too long.',
    'joinCode.wrongLength': 'This code has the wrong number of characters.',
    'joinCode.malformed': 'This code contains an unexpected character.',

    'reaction.rateLimited': 'Gently — wait a moment before reacting again.',
    'rate.limited': 'Too many attempts. Wait a moment.',

    'event.captionsNotAllowed': 'Captions are not enabled for this event.',
    'event.reactionsDisabled': 'Reactions are not enabled for this event.',
    'event.guestSelfDeleteDisabled': 'The organiser does not let guests delete their photos.',
    'photo.captionEditForbidden': 'This caption can no longer be changed.',
    'photo.deleteForbidden': 'You can no longer delete this photo yourself.',
    'reaction.alreadyExists': 'You have already reacted this way to this photo.',
    'reaction.notPublished': 'This photo is not on the screen yet.',
    'reaction.notFound': 'This reaction no longer exists.',
    'reaction.ownPhoto': 'You cannot react to your own photo.',
    'upload.noFiles': 'No photo was received. Select one, then try again.',
    'upload.unexpectedField': 'This upload could not be read. Try again.',
    'request.csrfMissing': 'This page has expired. Reload it, then try again.',
    'request.csrfMismatch': 'This page has expired. Reload it, then try again.',

    'event.photoLimitReached': 'You have reached the number of photos allowed.',
    'photo.pixelBudgetExceeded': 'This photo is too large. Make it smaller, then try again.',
    'upload.rejected': 'This upload could not be read. Try again.',
    'event.notModeratable': 'This event is archived: decisions no longer apply.',
    'membership.lastOwner': 'An event must keep at least one owner.',
    'membership.notFound': 'This person does not moderate this event.',
    'membership.notChangeable': 'This person’s role cannot be changed here.',
    'guest.notFound': 'This guest is no longer in the list. Refresh the page.',

    'event.scheduleOutOfOrder': 'The end must come after the opening.',
    'event.scheduleInPast':
      'That time has already passed. Check the date: for the end of the evening, choose the next day.',
    'event.scheduleInvalid': 'These dates cannot be read. Choose them again.',

    'event.clipsNotAllowed': 'Videos are not enabled for this event.',
    'clip.queueFull': 'A lot of videos are being processed. Try again in a minute.',
    'clip.transcoderUnavailable': 'This server cannot process videos. Let the organiser know.',
    'clip.unsupportedFormat': 'This file is not a video. Accepted formats: MP4, MOV, WebM.',
    'clip.corrupt': 'This video looks damaged. Try another one.',
    'clip.noVideoStream': 'This file contains no picture. Try another one.',
    'clip.durationUnknown': 'The length of this video cannot be read. Try another one.',
    'clip.tooShort': 'This video is too short.',
    'clip.tooLong': 'This video is too long. Record a shorter sequence.',
    'clip.trimInvalid': 'This part of the video is not valid. Pick another one.',
    'clip.trimOutOfRange': 'The part you chose goes past the end of the video. Pick another one.',
    'clip.transcodeFailed': 'This video could not be processed. Try another one.',
    'clip.transcodeTimedOut': 'This video is too heavy to process. Try another one.',
    'clip.storageFailed': 'This video could not be saved. Try again.',
    'clip.sourceMissing': 'This video is no longer available. Send it again.',
    'clip.stageFailed': 'This video could not be received. Try again.',
    'clip.abandoned': 'Processing this video was interrupted. Send it again.',
    'clip.sourceByteSizeInvalid': 'This file is empty. Choose another one.',
    'clip.transcodeCancelled':
      'Processing this video was interrupted. It will be picked up again automatically.',
    'clip.probeUnreadable': 'This video could not be analysed. Try again.',
    'clip.pixelBudgetExceeded': 'This video is too large. Record at a lower resolution.',
    'clipJob.notFound': 'This video no longer exists.',
    'clipJob.illegalTransition': 'This action is not possible on this video.',
    'photo.rangeNotSatisfiable': 'That part of the file does not exist.',

    'mission.notFound': 'That mission no longer exists. Reload the page.',
    'mission.duplicate': 'That mission already exists.',
    'mission.limitReached': 'You have reached the maximum number of missions.',
    'mission.promptEmpty': 'Write what the mission asks for.',
    'mission.promptTooLong': 'That wording is too long for the screen.',
    'mission.promptInvalid': 'That wording is not valid.',
    'challenge.alreadyRunning': 'A challenge is already running. Stop it before starting another.',
    'challenge.limit': 'This event has reached the number of challenges allowed.',
    'challenge.eventNotOpen': 'A challenge can only start while the event is open.',
    'challenge.durationInvalid': 'That duration is not valid.',
    'announcement.textInvalid': 'Write the announcement text (80 characters at most).',
    'announcement.atInvalid': 'That time has already passed. Use “Launch now”.',
    'announcement.kindInvalid': 'That type of announcement is not valid.',
    'announcement.durationInvalid': 'That duration is not valid for this type of announcement.',
    'announcement.countdownInvalid': 'That countdown is not valid for this type of announcement.',
    'announcement.notFound': 'This announcement no longer exists. Reload the page.',
    'announcement.overlap': 'Another announcement is planned for that time.',
    'announcement.showing': 'An announcement is already on screen.',
    'announcement.locked': 'This announcement is on screen: take it off to correct it.',
    'announcement.limit': 'You have reached 50 announcements. Delete some.',
    'announcement.eventNotOpen': 'The event is not open: the announcement will not be shown.',
    'wallRemote.eventNotOpen': 'The remote works during the event.',
    'wallRemote.notOnWall': 'This photo is not visible on the wall, so it cannot be featured.',
    'wallRemote.durationInvalid': 'This duration is not valid.',
    'wallRemote.momentDisabled': 'The special moment is switched off: change it in Appearance.',
    'wallRemote.noMoment': 'This ambiance has no moment to start.',
    'announcement.notShowing': 'This announcement is no longer on screen.',

    'eventTheme.accentHueInvalid': 'That colour is not recognised. Choose one from the list.',
    'eventTheme.accentUnreadable':
      'That colour would not be readable on the screen in the room. Choose one from the list.',
    'eventTheme.accentTooCloseToStatus':
      'That colour is too close to the application’s status colours. Choose another hue.',
    'gallery.notAvailable': 'This link is no longer available.',
    'gallery.passwordRequired': 'This album is protected by a password.',
    'gallery.wrongPassword': 'Incorrect password.',
    'gallery.tooManyAttempts': 'Too many attempts. Try again in a quarter of an hour.',
    'gallery.cursorInvalid': 'The list of photos has changed. Reload the page.',
    'shareLink.lifetimeInvalid': 'Choose a length between 1 and 90 days.',
    'shareLink.mailing':
      'The e-mails of the previous link are still being sent. Try again in a moment.',

    'upload.busy': 'A lot of uploads are in progress. Try again in a moment.',
    'upload.timedOut': 'The upload took too long. Try again.',
    'storage.boxFull': 'There is no room left to save this file. Let the organiser know.',
    /* ---- The host's venue photograph (ADR 0010, decision 8). ---- */
    'venuePhoto.tooLarge': 'This photo is too heavy, even resized. Try another one.',
    'venuePhoto.notFound': 'This photo no longer exists.',
    'venuePhoto.saveFailed': 'The photo could not be saved. Try again.',
    /* ---- Added by spec 29: the host's invitation form. ---- */
    'guestInvite.titleTooLong': 'This title is too long: 80 characters at most.',
    'guestInvite.titleInvalid': 'This title is not valid.',
    'guestInvite.venueTooLong': 'This venue name is too long: 80 characters at most.',
    'guestInvite.venueInvalid': 'This venue name is not valid.',
    'guestInvite.addressTooLong': 'This address is too long: 160 characters at most.',
    'guestInvite.addressTooManyLines': 'The address fits on two lines at most.',
    'guestInvite.addressInvalid': 'This address is not valid.',
    'guestInvite.messageTooLong': 'Your message is too long: 500 characters at most.',
    'guestInvite.messageTooManyLines': 'Your message fits on eight lines at most.',
    'guestInvite.messageInvalid': 'This message is not valid.',
    'guestInvite.startsAtInvalid': 'This start date is not valid.',
    'guestInvite.endsAtInvalid': 'This end date is not valid.',
    'guestInvite.endBeforeStart': 'The end must be after the start.',
    'guestInvite.tooLong': 'The end must fall within 7 days of the start.',
    'guestInvite.endNeedsStart': 'Add a start before the end.',
    'guestInvite.badTimeZone': 'This time zone is not recognised.',
    'guestInvite.timeZoneRequired': 'Choose the time zone of the party.',
    'guestInvite.languageInvalid': 'This language is not offered.',
    'guestInvite.needsDate': 'Add the date of the event before switching the invitation on.',
    'guestInvite.dateBelongsToEvent':
      'The date is now changed with the “Save the date” button. Reload the page.',
    'event.endNeedsTime': 'An end time needs a start time.',
    'guestInvite.eventArchived': 'The event is archived: the invitation can no longer change.',
    'guestInvite.eventClosed': 'The event is over: the party can no longer be cancelled.',
    'rsvp.notFound': 'This reply no longer exists.',
    'rsvp.closed': 'Replies are closed.',
    'rsvp.off': 'The host is not asking for replies right now.',
    'rsvp.tooMany': 'This invitation has reached its maximum number of replies.',
    'rsvp.emailInvalid': 'This e-mail address is not valid.',
    'rsvp.emailOff': 'This invitation does not send e-mails right now.',
    'rsvp.emailTooManyChanges':
      'You have changed your address too often today. Try again tomorrow.',
    'rsvp.inviteRequired': 'Save the invitation first.',
    'rsvp.nameEmpty': 'Enter your first and last name.',
    'rsvp.nameInvalid': 'This name is not valid.',
    'rsvp.nameTooLong': 'This name is too long: 60 characters at most.',
    'rsvp.answerInvalid': 'Choose an answer.',
    'rsvp.maybeNotOffered': '“Maybe” is not offered for this party.',
    'rsvp.adultsRequired': 'At least one adult is needed.',
    'rsvp.partyTooBig': 'There are too many of you for this form.',
    'rsvp.countInvalid': 'This number of people is not valid.',
    'rsvp.dietInvalid': 'This text is not valid.',
    'rsvp.dietTooLong': 'This text is too long: 120 characters at most.',
    'rsvp.messageInvalid': 'This word is not valid.',
    'rsvp.messageTooLong': 'This word is too long: 280 characters at most.',
    'rsvp.messageTooManyLines': 'This word fits on four lines at most.',
    'rsvp.enabledInvalid': 'This setting is not valid.',
    'rsvp.deadlineInvalid': 'This deadline is not valid.',
    'rsvp.deadlineNeedsDate': 'Add the date of the event first.',
    'rsvp.deadlineAfterStart': 'The deadline cannot be after the day of the party.',
    'rsvp.formInvalid': 'This form setting is not valid.',
    'rsvp.partyMaxInvalid': 'The number of people goes from 1 to 10.',
    'rsvp.companionsInvalid': 'These first names are not valid.',
    'rsvp.companionTooLong': 'A first name is too long: 40 characters at most.',
    'rsvp.companionsTooMany': 'There are too many first names for the number of people.',
    'rsvp.mealsInvalid': 'These meals are not valid: 2 to 6 meals, all different.',
    'rsvp.mealsTooMany': 'There are more meals than people.',
    'rsvp.mealNotOffered':
      'The meals have changed: the page has just been updated. Please choose again.',
    'rsvp.answersInvalid': 'These answers are not valid.',
    'rsvp.answerTooLong': 'An answer is too long: 120 characters at most.',
    'rsvp.answerNotAnOption':
      'The choices have changed: the page has just been updated. Please choose again.',
    'eventMenu.invalid': 'This menu is not valid: 7 courses at most.',
    'eventMenu.courseLabelInvalid': 'The name of a course is 30 characters at most.',
    'eventMenu.dishInvalid': 'A dish is 80 characters at most.',
    'eventMenu.tooManyDishes': 'There are too many dishes: 6 a course and 16 at most.',
    'guestInvite.practicalInfoInvalid':
      'This practical information is not valid: six blocks at most, one of each kind.',
    'guestInvite.practicalTextInvalid':
      'A block’s text is 1 to 300 characters, on four lines at most.',
    'guestInvite.practicalTitleInvalid': 'Give the block a title, 40 characters at most.',
    'guestInvite.practicalUrlInvalid':
      'This link is not valid: it must start with https:// and name a website.',
    'guestInvite.addressAfterReplyInvalid': 'This setting is not valid.',
    'guestInvite.addressForReplies': 'The address is shown to those who come.',
    'rsvp.momentScheduleInvalid':
      'This programme is not valid: a time such as 16:30, a place of 80 characters at most.',
    'rsvp.questionsInvalid':
      'These questions are not valid: three at most, and 2 to 6 choices for a multiple-choice question.',
    'rsvp.momentsInvalid': 'These moments are not valid: four at most, all different.',
    'rsvp.momentsRequired': 'Pick at least one moment.',
    'household.momentsInvalid': 'These moments are not valid for this household.',
    'rsvp.capacityInvalid': 'The number of places goes from 1 to 2000.',
    'rsvp.full': 'Not enough places are left for that number: reduce it or tell the host.',
    'household.nameEmpty': 'Enter a household name.',
    'household.nameInvalid': 'This household name is not valid.',
    'household.nameTooLong': 'This name is too long: 80 characters at most.',
    'household.placesInvalid': 'The number of places goes from 1 to 10.',
    'household.placesExceeded': 'This reply counts more people than the household has places.',
    'household.tooMany': 'The list is full: 500 households at most.',
    'household.notFound': 'This household no longer exists.',
    'household.alreadyAnswered': 'Another reply is already filed under this household.',
    'household.importTooLong': 'The list is too long: 300 lines at most.',
    'household.importInvalid': 'This list is not valid.',
    'household.tokenInvalid': 'This household link is not valid.',
    'guestInvite.notFound': 'This invitation does not exist yet. Save it first.',
  },

  /** The guestbook, guest side (spec 01). What guests and hosts write is never translated. */
  guestbook: {
    title: 'Guestbook',
    helpManual: 'A few words for the evening. The organiser reads it before showing it.',
    helpAuto: 'Your note appears in the guestbook.',
    open: 'Leave a note',
    label: 'Your message',
    placeholder: 'Your message…',
    counter: (length: number, max: number) => `${t.number(length)} / ${t.number(max)}`,
    counterNear: (left: number) =>
      t.count(left, {
        one: '1 character left.',
        other: `${t.number(left)} characters left.`,
      }),
    counterFull: 'Limit reached.',
    send: 'Send my message',
    cancel: 'Cancel',
    thanksManual: 'Thank you! Your message will appear once the organiser approves it.',
    thanksAuto: 'Thank you! Your message is in the guestbook.',
    mine: 'My messages',
    statusPending: 'Waiting for approval',
    statusPublished: 'On the screen',
    statusPublishedNotOnWall: 'Published, not shown on the screen',
    statusRejected: 'Not selected',
    statusHidden: 'Taken off the screen',
    remove: 'Remove this message',
    removeTitle: 'Remove this message for good?',
    removeConfirm: 'Remove',
    removeCancel: 'Keep',
    removed: 'Message removed.',
    tooLong: (max: number) => `Message too long (${t.number(max)} characters at most).`,
    errors: {
      'guestbook.empty': 'Write at least one word.',
      'guestbook.invalid': 'This message cannot be sent as it is.',
      'guestbook.tooManyLines': 'Message too tall: please keep it shorter.',
      'guestbook.limitReached':
        'You have already left 3 messages, written or voice. Remove one to leave another.',
      'guestbook.voiceDisabled': 'Voice messages are switched off for now.',
      'guestbook.voiceEventFull': 'The guestbook is full.',
      'voice.queueFull': 'Please try again in a moment.',
      'voice.unsupportedFormat': 'This file is not a readable voice message.',
      'voice.notAudio': 'This file is not a readable voice message.',
      'voice.corrupt': 'This file is not a readable voice message.',
      'voice.tooLong': 'This voice message is too long.',
      'voice.tooShort': 'This voice message is too short.',
      'guestbook.eventFull': 'The guestbook is full.',
      'guestbook.disabled': 'The guestbook is not open right now.',
      'event.notAcceptingUploads': 'The guestbook is not open right now.',
      'guestbook.deleteForbidden':
        'This message can no longer be removed. Ask the organiser: they can delete it.',
      'event.guestSelfDeleteDisabled':
        'The organiser has not turned removal on. Ask them: they can delete a message.',
      'guestbook.notFound': 'This message no longer exists.',
      'guestbook.deleteFailed': 'The removal did not go through. Try again, or ask the organiser.',
      'rate.limited': 'Too many messages at once, try again in a minute.',
    },
    eraseBody:
      'Your photos, videos, captions, guestbook messages, including your voice messages, reactions and first name will be erased from the event: from the screen, the album and the organiser’s list. This cannot be undone.',
    noticeWhatHappens: 'What happens to your photos and messages',
    noticeWhoSees: 'Who sees your photos and messages',
    noticeHowLong: 'How long they are kept',
    noticeRemoval: 'Having one removed',
    noticeMessagePublication: {
      afterReview: 'A guestbook message is read by the organiser before it can go on the screen.',
      immediate:
        'A guestbook message can go on the screen as soon as it is sent. The organiser can remove it at any time.',
    },
    noticeMessageAudience:
      'Your messages are read by the organiser and their team, and may be shown on the event screen. They are not in “Photos from the evening”.',
    noticeMessageBook:
      'The organiser may put your words, with your first name, in the evening’s photo book, which they may have printed.',
    noticeMessageRetention: 'Your messages are kept as long as the photos, and erased with them.',
    noticeMessageRemoval:
      'A message is removed like a photo, from “My messages” and under the same conditions.',
  },

  /**
   * The voice message of the guestbook, guest side (spec 25): recording it, listening before sending,
   * where it stands afterwards and what the privacy notice says about it. What a guest says is never
   * translated and never appears here, only the words around it. Never "IA", "intelligent" or
   * "transcription" in a sentence of this table: nothing listens to a voice but the organiser.
   */
  guestbookVoice: {
    open: 'Leave a voice message',
    record: 'Record',
    stop: 'Stop',
    clock: (elapsed: string, max: string) => `${elapsed} / ${max}`,
    recordingAnnounce: 'Recording',
    nearEnd: '10 seconds left',
    recordedAnnounce: (duration: string) => `Recording finished, ${duration}`,
    closeToTheMicrophone: 'Speak close to the phone: people around you may be heard',
    listen: 'Listen',
    listenPause: 'Pause',
    restart: 'Start over',
    send: 'Send my voice message',
    cancel: 'Cancel',
    captionLabel: 'A few words to go with it',
    micBlocked:
      'The microphone is blocked. Allow it in your browser settings, then come back here.',
    micUnavailableHere: 'The microphone is not available on this page. Reopen the event link.',
    micMissing: 'No microphone could be used on this device. You can write a note instead.',
    tooShort: 'Too short: speak for at least a second.',
    writeInstead: 'Write a note instead',
    openInBrowser: 'To leave a voice message, open this page in Safari or Chrome.',
    previewFailed: 'The preview will not play here, but you can still send it',
    interrupted: (duration: string) =>
      `The recording stopped because the page was left. It lasts ${duration}.`,
    notKept: 'The recording could not be kept on your phone. Please start over.',
    helpManual: 'The organiser decides whether to keep your message.',
    helpAuto:
      'Your message is kept in the guestbook. Only the organiser and their team can listen to it.',
    thanksManual: 'Thank you! The organiser will decide whether to keep your message.',
    thanksAuto: 'Thank you! Your voice message has been received.',
    waitingNetwork: 'Your voice message is waiting for a network.',
    offlineHintKeepOpen:
      'Keep this page open: your photos and your voice message will go as soon as the network is back.',
    keptOnPhone: 'Your recording stays on your phone.',
    messageLabel: (duration: string | null) =>
      duration === null ? 'Voice message' : `Voice message, ${duration}`,
    statusProcessing: 'Processing',
    statusPublished: 'In the guestbook',
    failed: 'Your voice message could not be saved. Please record it again.',
    retry: 'Try again',
    localWaiting: 'Waiting for a network',
    localBlocked: 'Kept on your phone',
    saveToPhone: 'Save to my phone',
    deleteLocal: 'Delete',
    noticeVoiceAudience: 'Your voice message can only be heard by the organiser and their team.',
    noticeVoiceNeverRoom: 'It is never played on the room’s screen or heard by the other guests.',
    noticeVoicePublication: {
      afterReview: 'The organiser decides whether to keep your message.',
      immediate:
        'Your message is kept in the album straight away, without being listened to first.',
    },
    noticeVoiceRetention:
      'It is kept like your photos and goes into the album the organiser downloads.',
    noticeVoiceRetentionDays: (count: number) =>
      t.count(count, {
        one: 'It is kept like your photos (1 day after the event closes) and goes into the album the organiser downloads.',
        other: `It is kept like your photos (${t.number(count)} days after the event closes) and goes into the album the organiser downloads.`,
      }),
    noticeVoiceMicrophone:
      'The microphone only runs while you record. The recording stays on your phone until you send it.',
    noticeVoiceSealed:
      'Voice messages stay secret until the end of the evening, unless the organiser decides otherwise.',
    noticeVoiceRemovalSeconds: (count: number) =>
      t.count(count, {
        one: 'You can remove your voice message for 1 second after sending it.',
        other: `You can remove your voice message for ${t.number(count)} seconds after sending it.`,
      }),
    noticeVoiceRemovalMinutes: (count: number) =>
      t.count(count, {
        one: 'You can remove your voice message for 1 minute after sending it.',
        other: `You can remove your voice message for ${t.number(count)} minutes after sending it.`,
      }),
    noticeVoiceRemovalHours: (count: number) =>
      t.count(count, {
        one: 'You can remove your voice message for 1 hour after sending it.',
        other: `You can remove your voice message for ${t.number(count)} hours after sending it.`,
      }),
    noticeVoiceRemovalAskHost: 'To remove a voice message, ask the organiser.',
  },

  moderation: {
    title: 'Moderation',
    // Navigation pass, batch C: the way to the other console.
    openMobile: 'Phone version, one photo at a time',
    intro: 'Nothing reaches the screen without your approval.',
    pending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo waiting`,
        other: `${t.number(count)} photos waiting`,
      }),
    empty: 'Nothing to approve right now.',
    emptyHint: 'New photos arrive here automatically.',
    introAuto: 'Photos go straight to the screen.',
    introAutoHeld: 'No approval: on the screen at the reveal.',
    introAutoMessages: 'Messages are published without waiting for your approval.',
    modeSettingLink: 'Change',
    modeSettingName: 'Change moderation',
    emptyHintAuto: 'New photos are published without approval: find them under “On the screen”.',
    publish: 'Publish',
    reject: 'Reject',
    hide: 'Take off the screen',
    undo: 'Undo',
    undone: 'Decision undone.',
    selectAll: 'Select all',
    clearSelection: 'Clear the selection',
    bulkPublish: (count: number) => `Publish (${t.number(count)})`,
    bulkReject: (count: number) => `Reject (${t.number(count)})`,
    bulkSkipped: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo skipped: that action was not possible.`,
        other: `${t.number(count)} photos skipped: that action was not possible.`,
      }),
    filterAll: 'All',
    filterPending: 'Waiting',
    filterPublished: 'On the screen',
    filterPublishedMessages: 'In the guestbook',
    filterRejected: 'Rejected',
    filterHidden: 'Off the screen',
    by: (name: string) => `by ${name}`,
    byAnonymous: 'Anonymous guest',
    shortcuts: 'Shortcuts',
    shortcutsLine:
      'J/K browse · P publish · R reject · H take off the screen · Z undo (not a reject) · Space select · Esc clear · F favourite',
    queueLabel: 'Photos to moderate',
    filterLabel: 'Filter by state',
    emptyFiltered: 'No photos in this category.',
    emptyFilteredHint: 'Change the filter to see the other photos.',
    loadFailed: 'The moderation queue could not be loaded.',
    live: 'Live updates',
    liveLost: 'Connection lost — reconnecting.',
    // The word beside the border colour and the icon, so the status survives stage
    // lighting and a red-green colourblind host.
    statePending: 'Waiting',
    statePublished: 'On the screen',
    stateRejected: 'Rejected',
    stateHidden: 'Taken off the screen',
    selected: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo selected`,
        other: `${t.number(count)} photos selected`,
      }),
    anonymousInName: 'the anonymous guest',
    selectPhoto: (author: string) => `Select the photo by ${author}`,
    publishPhoto: (author: string) => `Publish the photo by ${author}`,
    rejectPhoto: (author: string) => `Reject the photo by ${author}`,
    hidePhoto: (author: string) => `Take the photo by ${author} off the screen`,
    enlargePhoto: (author: string) => `Enlarge the photo by ${author}`,
    photoOf: (author: string) => `Photo by ${author}`,
    photoAlt: (author: string) => `Photo sent by ${author}`,
    photoAltWithCaption: (caption: string, author: string) =>
      `${caption} — photo sent by ${author}`,
    previousPhoto: 'Previous photo',
    nextPhoto: 'Next photo',
    bulkHide: (count: number) => `Take off the screen (${t.number(count)})`,
    published: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo published.`,
        other: `${t.number(count)} photos published.`,
      }),
    refused: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo rejected.`,
        other: `${t.number(count)} photos rejected.`,
      }),
    removed: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo taken off the screen. It stays in your album.`,
        other: `${t.number(count)} photos taken off the screen. They stay in your album.`,
      }),
    highlight: 'Favourite',
    highlightAddHint: 'Add to favourites',
    highlightRemoveHint: 'Remove from favourites',
    decisionFailed: 'The decision could not be saved. Try again.',
    undoFailed: 'The decision could not be undone. Try again.',
    deletePhoto: 'Delete',
    deletePhotoOf: (author: string) => `Delete the photo by ${author} for good`,
    confirmDeleteTitle: 'Delete this photo?',
    confirmDeleteBody:
      'It disappears from the screen, the album and its author’s phone, and its file is erased from the server. Nothing will bring it back. A copy a guest already saved stays on their phone.',
    confirmDeleteLabel: 'Delete for good',
    deleted: 'Photo deleted.',
    deleteFailed: 'The photo could not be deleted. Try again.',
    dimensions: (width: number, height: number) => `${width} × ${height} pixels`,
    noCaption: 'No caption',

    /* ---- Moderation traps pass (MOD-1, MOD-4, MOD-9, MOD-13). Keep additions inside this block. ---- */
    nothingToUndo: 'Nothing to undo.',
    /** Z after refusing a photo that was waiting: nothing takes that back, so say where it went. */
    refusalNotUndoable:
      'A refusal can’t be undone. The photo is in Rejected, where you can publish it.',
    undoPublish: 'Take off',
    seeRejected: 'See Rejected',
    republish: 'Put back on the screen',
    republishPhoto: (author: string) => `Put the photo by ${author} back on the screen`,
    publishAnyway: 'Publish anyway',
    publishAnywayPhoto: (author: string) => `Publish the photo by ${author} anyway`,
    alreadyOnScreen: 'This photo is already on the screen.',
    alreadyRefused: 'This photo is already rejected.',
    messageAlreadyPublished: 'This message is already published.',
    messageAlreadyRefused: 'This message is already rejected.',
    messageNotPublished: 'This message is not published.',
    notOnScreen: 'This photo is not on the screen.',
    decisionsExplained:
      'Take off the screen: the photo stays in your album. Reject: it leaves the album and its guest sees “Not selected”.',
    filterRejectedHint: 'Out of the album. The guest sees “Not selected”.',
    filterHiddenHint: 'Taken off the screen. They stay in your album.',
    confirmRejectTitle: (count: number) => `Reject ${t.number(count)} photos?`,
    confirmRejectBody:
      'Their guests will see “Not selected” and the photos will leave the album. This cannot be undone.',
    confirmRejectLabel: (count: number) => `Reject ${t.number(count)} photos`,

    videoBadge: 'Video',
    videoLength: (seconds: number) => `Video · ${seconds} s`,
    watchVideo: (author: string) => `Watch the video by ${author}`,
    playVideo: (author: string) => `Play the video by ${author}`,
    pauseVideo: (author: string) => `Pause the video by ${author}`,
    videoOf: (author: string) => `Video by ${author}`,
    videoAlt: (author: string) => `Video sent by ${author}`,
    videoAltWithCaption: (caption: string, author: string) =>
      `${caption} — video sent by ${author}`,
    videoMuted: 'The sound could not be turned on: this video is playing without sound.',
    videoUnplayable: 'This video cannot be played here. Only the preview frame is shown.',
    /* Spec 15: the guestbook's tab in the console. Its own block, at the end. */
    tabPhotos: 'Photos',
    tabMessages: 'Messages',
    tabsLabel: 'What you are moderating',
    tabCounted: (label: string, count: number) => `${label}, ${t.number(count)} to review`,
    tabFresh: (label: string, count: number) => `${label}, ${t.number(count)} new to read`,
    messagesPendingAnnounce: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} message waiting`,
        other: `${t.number(count)} messages waiting`,
      }),
    messagesEmptyFiltered: 'No messages in this category.',
    messagesEmptyFilteredHint: 'Change the filter to see the other messages.',
    messagesEmpty: 'No message to review right now.',
    messagesEmptyHint: 'The notes your guests leave arrive here automatically.',
    messagesEmptyHintAuto:
      'New messages are published without approval: find them under “On the screen”.',
    messagesEmptyHintAutoOffWall:
      'New messages are published without approval: find them under “Published”.',
    messagePublished: (author: string) => `Message from ${author} published.`,
    messageRejected: (author: string) => `Message from ${author} rejected.`,
    messageHidden: (author: string) => `Message from ${author} taken off the screen.`,
    messageRemoved: (author: string) => `Message from ${author} removed from the guestbook.`,
    messagesListLabel: 'Guestbook messages',
    messagesLoadFailed: 'The messages could not be loaded.',
    /* Spec 15, phone console: messages. */
    messageOf: (author: string) => `Message from ${author}`,
    onScreenMessagesTitle: 'Latest messages on screen',
    onScreenMessagesEmpty: 'No message on screen yet.',
    publishedMessagesTitle: 'Latest published messages',
    publishedMessagesEmpty: 'No published message yet.',
    publishMessageOf: (author: string) => `Publish the message from ${author}`,
    rejectMessageOf: (author: string) => `Reject the message from ${author}`,
    readMessage: 'Read',
    readMessageOf: (author: string) => `Read the message from ${author}`,
  },

  /* The guest's view of the evening: the published photographs, with the reactions. */
  feed: {
    title: 'Photos from the evening',
    link: 'See the photos from the evening',
    back: 'Send your photos',
    refresh: 'Refresh',
    more: 'Show more photos',
    empty: 'No photo is on the screen yet.',
    emptyHint: 'Photos the organisers approve will appear here.',
    failed: 'The photos could not be loaded. Try again.',
    own: 'Your photo',
    /* Navigation pass, batch A: a gallery the server no longer serves. */
    unavailable: 'This event is no longer on display.',
    unavailableHint:
      'The evening is over, so there are no photos to see here. Ask the organisers for the album link.',
    /* Spec 24: saving a photograph from the feed. */
    saving: 'Saving…',
    saveReady: 'Tap to save it',
    /** The accessible name of a save button: its word, then the photograph it is under. */
    saveNamed: (action: string, description: string) => `${action}: ${description}`,
    /* UX pass H3: what the button under a photograph does is a download, so it says so. */
    download: 'Download',
    saveDownloaded: 'Photo downloaded.',
    saveNetworkFailed: 'The photo could not be retrieved. Try again when the network is back.',
    saveBusy: 'Many guests are saving at the same time. Try again in a moment.',
    saveGone: 'This photo is no longer available.',
    saveMediaMissing: 'The photo could not be retrieved.',
    saveDisabled: 'The organiser has turned saving off.',
    saveRevoked: 'The organiser has removed your access.',
    /** A lapsed access reads by the state of the evening: open, the code reopens it; over, only the album's link is left. */
    saveExpiredOpen:
      'Your access to the evening has expired. Reopen the evening from the code or the link you received.',
    saveExpiredClosed:
      'Your access to the evening has expired. Ask the organisers for the album link.',
    saveHelpSheet: 'In the sheet that opens, choose “Save Image” to put it in Photos.',
    saveHelpFiles:
      'The photo is in the Files app, in the Downloads folder. To have it go to Photos, open the evening in Safari: in your messaging app, tap Share, then “Open in Safari”.',
    /* The live feed (ADR 0026): the pill that counts what arrived while the guest was scrolled, and the placeholder of a removed photo. */
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} new photo`,
        other: `${t.number(count)} new photos`,
      }),
    /** The accessible name of that pill. */
    newPhotosShow: (count: number) =>
      t.count(count, {
        one: 'Show the new photo',
        other: `Show the ${t.number(count)} new photos`,
      }),
    retired: 'Photo removed',
    retiredHint: 'This photo was removed from the evening.',
  },

  wall: {
    empty: 'The first photos will arrive soon',
    offline: 'New photos waiting for the network',
    paused: 'Wall paused',

    /* ---- Spec 11: the souvenir counter and the new-photo signal. Keep additions inside this block. ---- */
    souvenirCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} memory shared`,
        other: `${t.number(count)} memories shared`,
      }),
    arrivalPhoto: 'New photo added',
    arrivalClip: 'New video added',
    arrivalPhotos: (count: number) => `${t.number(count)} new photos`,
    arrivalClips: (count: number) => `${t.number(count)} new videos`,
    arrivalMixed: (count: number) => `${t.number(count)} new memories`,

    /* ---- Spec 21: scheduled announcements on the wall. The text inside is the host's, never translated. ---- */
    announcementSay: (text: string) => `Announcement: ${text}.`,
    /* The midnight moment (31/12 and 24/12): the greetings, the clock's caption and the line a screen reader gets. */
    momentNewYear: 'Happy New Year',
    momentChristmas: 'Merry Christmas',
    momentClock: 'Midnight is coming',
    momentNewYearSay: (year: number) => `Midnight: Happy New Year ${year}!`,
    momentChristmasSay: 'Midnight: Merry Christmas!',
    /* The other moments (Halloween, Saint-Valentin and the host's five): the words on the wall and the line a screen reader gets. */
    moments: {
      /** The host's moments by name: the remote's button and the settings' sentence say them as written here. */
      names: {
        tournee: 'Round on the house',
        sante: 'Cheers!',
        maries: 'To the happy couple',
        rideau: 'Curtain up',
        feu: 'Stoke the fire',
      },
      title: {
        halloween: 'Happy Halloween',
        valentine: 'Happy Valentine’s Day',
        tournee: 'Round on the house',
        sante: 'Cheers!',
        maries: 'To the happy couple!',
        rideau: 'Ladies and gentlemen',
        feu: 'Under the stars',
      },
      sub: {
        halloween: 'Midnight has struck · trick or treat!',
        valentine: 'For the two of you',
        tournee: 'The dance is open, let’s toast under the lanterns',
        sante: 'The sun is setting over the bay',
        maries: 'To their happiness',
        rideau: 'The show is about to begin',
        feu: 'The fire flares up · good night, everyone',
      },
      /** The small line above the clock (the date) and above the letter. */
      caption: { halloween: '31 October', valentine: 'For the two of you' },
      say: {
        halloween: 'Midnight: happy Halloween!',
        valentine: 'Midnight: happy Valentine’s Day!',
        tournee: 'Round on the house!',
        sante: 'Cheers!',
        maries: 'To the happy couple!',
        rideau: 'Curtain up: ladies and gentlemen, the show is about to begin.',
        feu: 'The fire flares up.',
      },
    },
    announcementIn: (time: string) => `in ${time}`,
    announcementImminent: (time: string) => `any moment now · ${time}`,
    /* A discreet announcement's pill (spec 21): rounded up to the minute, two minutes and over; the last minute has its own words. */
    announcementMinutesLeft: (minutes: number) => `${minutes} min left`,
    announcementLastMinute: 'under 1 min left',

    // The accessible name of the inline QR. Read by nothing in the room, but the wall
    // is also opened on a laptop while a host sets the projector up.
    qrTitle: 'QR code to join the event',
    // The alt text of a photo. 1.0 used the filename, which reads aloud as IMG_4821.jpg.
    photoBy: (name: string) => `Photo sent by ${name}`,
    photoByAnonymous: 'Photo sent by a guest',
    errorTitle: 'The photos could not be loaded',
    errorHint: 'Trying again. Check the venue network if the screen stays empty.',
    notServedTitle: 'This screen is not available',
    notServedHint:
      'The address may be wrong, or the event is archived. If it only opens later, this screen will switch on by itself.',
    dismissJoinCard: 'Hide the code reminder',
    shortcuts: 'Keyboard shortcuts',
    shortcutsHint:
      'Space pauses, the arrow keys change photo, F goes full screen, L changes the layout, Q hides or shows the QR code.',
    /* Navigation pass, batch A: how to leave the wall. */
    leaveHint: 'To leave: Esc or F exit full screen, then close the tab.',
    mixedHint:
      'The wall alternates an overview and one large photo: L (or ?layout=) fixes a layout on this screen and stops the alternation until the page is reloaded.',
    /* Spec 12: the muted-speaker icon, and the S key in the shortcuts. */
    soundActivate: 'Turn the sound on for this screen',
    soundShortcutHint: 'S turns the sound on for this screen, when it is enabled in the settings.',
    /* "Levez les yeux" (UX review 2026-10-30): the line under a guest's first photo on the wall. */
    firstPhotoOf: (name: string) => `First photo from ${name}`,

    /* ---- Before and after the evening (UX review 30/10, MUR-2 to MUR-9). Keep additions inside this block. ---- */
    // The corner card's title: what to do, in a verb a guest reads from ten metres.
    sendPrompt: 'Send your photos to the screen',
    // Under the code, for the phone that cannot read the QR. The host is interpolated as given; the code itself is the big line above (UX pass 07/12, H21).
    typeCodeAt: (host: string) => `or type the code at ${host}`,
    invitePrompt: {
      tile: 'Your photo here',
      cell: 'The next one is yours',
      print: 'Your photo here',
      tag: 'Hang yours up',
      seam: 'Send yours',
    },
    // An empty wall of an event the host has closed: nobody can send a photo any more.
    emptyClosed: 'Thank you for coming!',
    // In the shortcuts panel, only when the browser could not keep the screen awake itself.
    keepAwakeHint: 'Turn off sleep mode on this computer.',

    layoutNames: {
      spotlight: 'Full screen',
      mosaic: 'Mosaic',
      polaroid: 'Polaroid',
      filmstrip: 'Filmstrip',
      collage: 'Collage',
      split: 'Side by side',
      clothesline: 'Clothesline',
    },
    layoutOrder: (names: readonly string[]) => `Layouts, in order: ${names.join(', ')}.`,

    /* ---- The settings panel on the wall (spec 13). Keep additions to it inside this block. ---- */
    panel: {
      open: 'Settings',
      pause: 'Pause',
      resume: 'Resume',
      fullscreen: 'Full screen',
      /* Spec 17: what the owner bar's icons say on hover and on focus, with their key. */
      openTip: 'Settings (R)',
      pauseTip: 'Pause (Space)',
      resumeTip: 'Resume (Space)',
      fullscreenTip: 'Full screen (F)',
      /* UX pass 07/12, G6: the few seconds' hint the owner sees when the wall opens. */
      ownerHintFullscreen: 'full screen',
      ownerHintSettings: 'settings',
      ownerHintHelp: 'help',
      /* A key and what it does, as the hint writes each pair (the key itself is never translated). */
      ownerHintKey: (key: string, label: string) => `${key} ${label}`,
      /* Spec 17: the drawer's section row and the current value under each section's title. */
      sectionJump: 'Jump to section',
      summaryNone: 'None',
      summaryHidden: 'Hidden',
      summaryOff: 'Off',
      rhythmAuto: 'Auto',
      summaryRhythm: (n: number) => `${n} s`,
      barLabel: 'Wall controls',
      panelLabel: 'Wall settings',
      title: 'Settings',
      close: 'Close settings',
      sectionDisplay: 'Display',
      sectionAmbiance: 'Ambiance',
      sectionQr: 'QR code',
      forAll: 'For every screen',
      thisScreen: 'This screen only',
      thisScreenHint: 'These controls only change this screen and are lost when the page reloads.',
      screenLayout: (name: string) => `Layout of this screen: ${name} (L key)`,
      screenShows: (name: string) => `This screen shows ${name} (L key)`,
      backToEvent: 'Back to the event setting',
      hideQr: 'Hide the QR card',
      showQr: 'Show the QR card',
      saving: 'Saving…',
      saved: 'Saved',
      saveFailed: 'Could not save, try again',
      sessionExpired: 'Your session has expired. Sign in again to set the wall.',
      signIn: 'Sign in',
      signInToSet: 'Sign in to set this wall',
      openHint: 'R opens the wall settings.',
      remotePaused: 'Paused from the remote',
      resumeAll: 'Resume on all screens',
      remotePausedHint: 'The wall is paused from the remote: Space does not restart it.',
      /* Spec 12: the state of this screen's speakers, in the "Son" section. */
      soundScreenOn: 'This screen: sound on.',
      soundScreenOff: 'This screen: sound off.',
    },

    videoBy: (name: string) => `Video sent by ${name}`,
    videoByAnonymous: 'Video sent by a guest',

    /** The signature under a guestbook card (spec 01) when the guest gave no name. */
    guestbookAnonymous: 'A guest',

    missionsTitle: 'Missions',
    /* UX pass 07/12, H18: under the panel's title, what to do to take part. */
    missionsHowTo: 'Send the photo from your phone',
    missionDone: 'Done',
    missionGuests: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} guest`,
        other: `${t.number(count)} guests`,
      }),
    missionTurn: (position: number, total: number) =>
      `Mission ${t.number(position)} of ${t.number(total)}`,
    missionYours: 'Your turn!',
    missionCartonSend: (code: string, host: string | null) =>
      host === null
        ? `Send yours with the code ${code}`
        : `Send yours: type the code ${code} at ${host}`,
  },

  admin: {
    events: 'Your events',
    breadcrumbLabel: 'Breadcrumb',
    newEvent: 'New event',
    eventName: 'Event name',
    eventNameHint: 'Visible to your guests, for example “Camille & Sacha”.',
    slug: 'End of the link',
    joinCode: 'Event code',
    rotateJoinCode: 'Change the code',
    rotateJoinCodeHint:
      'The QR codes already printed, and the link already sent or put on a website, will stop working: you will need to reprint them and send the link again. Guests who have already joined stay joined.',
    openWall: 'Open the screen',
    remoteTile: 'Remote',
    openModeration: 'Moderate',
    download: 'Download the album',
    statusDraft: 'Draft',
    statusLive: 'Live',
    statusClosed: 'Ended',
    statusArchived: 'Archived',
    archivedEvents: (count: number) => `Archived (${t.number(count)})`,
    goLive: 'Open to guests',
    closeEvent: 'End the event',
    reopenEvent: 'Reopen',
    archiveEvent: 'Archive',
    photos: (count: number) =>
      t.count(count, { one: `${t.number(count)} photo`, other: `${t.number(count)} photos` }),
    guests: (count: number) =>
      t.count(count, { one: `${t.number(count)} guest`, other: `${t.number(count)} guests` }),
    /** Beside the total, while the evening is live: how many were seen in the last five minutes. */
    guestsHereNow: (count: number) => `${t.number(count)} here right now`,
    stats: {
      title: 'Statistics for the event',
      tile: 'Statistics',
      loading: 'Loading the statistics…',
      empty: 'Nothing to count yet. The figures appear as soon as guests join the event.',
      emptyAction: 'Show the QR code',
      figureUploads: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} upload received`,
          other: `${t.number(count)} uploads received`,
        }),
      figureGuests: (count: number) =>
        t.count(count, { one: `${t.number(count)} guest`, other: `${t.number(count)} guests` }),
      figureHere: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} here now`,
          other: `${t.number(count)} here now`,
        }),
      figurePending: (count: number) =>
        t.count(count, { one: `${t.number(count)} waiting`, other: `${t.number(count)} waiting` }),
      timelineTitle: 'Uploads over time',
      timelineCaption: 'Uploads per hour',
      hourColumn: 'Hour',
      uploadsColumn: 'Uploads',
      timelineEmpty: 'No uploads yet.',
      peak: (hour: string, count: number) =>
        `Peak: ${hour}, ${t.count(count, { one: `${t.number(count)} upload`, other: `${t.number(count)} uploads` })}`,
      statusTitle: 'Uploads by status',
      statusPublished: 'Published',
      statusPending: 'Waiting',
      statusRejected: 'Rejected',
      statusHidden: 'Hidden',
      publishedShare: 'Share of uploads published',
      guestsTitle: 'Guests',
      guestsJoined: 'Joined',
      guestsContributors: 'Sent at least one file',
      guestsRevoked: 'Removed by you',
      reactionsTitle: 'Reactions',
      reactionsTotal: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} reaction`,
          other: `${t.number(count)} reactions`,
        }),
      topTitle: 'Who shared the most',
      topEmpty: 'Nobody has published an upload yet.',
      topLine: (photos: number, reactions: number) =>
        `${t.count(photos, { one: `${t.number(photos)} published upload`, other: `${t.number(photos)} published uploads` })} · ${t.count(reactions, { one: `${t.number(reactions)} reaction received`, other: `${t.number(reactions)} reactions received` })}`,
      anonymous: (guests: number, photos: number) =>
        `Guests without a first name are grouped: ${t.count(guests, { one: `${t.number(guests)} guest`, other: `${t.number(guests)} guests` })}, ${t.count(photos, { one: `${t.number(photos)} upload`, other: `${t.number(photos)} uploads` })}.`,
      engagementTitle: 'After the party',
      engagementNone: 'Not measured yet: no album link opened, no ZIP launched and no photo saved.',
      albumOpens: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} album link opening`,
          other: `${t.number(count)} album link openings`,
        }),
      zipLaunches: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} ZIP launched`,
          other: `${t.number(count)} ZIPs launched`,
        }),
      guestSaves: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} photo saved by guests`,
          other: `${t.number(count)} photos saved by guests`,
        }),
      measuredSince: (date: string) => `Measured since ${date}. Nothing was counted before.`,
      engagementNote:
        'An opening is a load of the album page, not a person. A launched ZIP is not necessarily finished. A save is an accepted request, not necessarily a photo that reached the phone. These figures are indicative.',
      retention:
        'These figures disappear with the event, when it is deleted or when its retention period ends.',
    },
    storageUsed: (used: string, total: string) => `${used} of ${total}`,
    settings: 'Settings',
    moderationMode: 'Moderation',
    moderationManual: 'Approve every photo',
    moderationAuto: 'Publish automatically',
    moderationManualEffect:
      'Every upload (photo, video, message) waits for your approval before it reaches the screen.',
    moderationAutoEffect: 'Uploads reach the screen without approval.',
    moderationAutoWarning:
      'Photos, videos and guestbook messages will appear on the screen with nobody having approved them. Keep this for events among people you know well.',
    allowCaptions: 'Allow captions',
    allowReactions: 'Allow reactions',
    learnMore: 'Learn more',
    allowClips: 'Allow videos',
    allowClipsHint: 'Guests can send short videos as well as photos.',
    allowClipsMore:
      'When the box is unticked, videos are refused: because you unticked it, because the template chosen when the event was created set it that way, or because the event is older than this feature. Tick it to allow them.',
    /** The host's switch over saving from the feed (spec 24). */
    allowGuestSave: 'Guests can save the photos of the evening',
    allowGuestSaveHint:
      'Each guest can keep on their phone a photo shown on the screen, in high quality, without the place or the camera it was taken with. Changing this setting during the evening makes guests read the notice again before their next photo.',
    allowGuestSaveMore:
      'You stay in control of the album: a photo you remove can no longer be saved, but a photo already saved stays on the person’s phone, and you cannot stop a single photo from being copied without removing it. Once the evening is over, a guest whose access has expired can no longer save: send them the album link, which also gives the full resolution.',
    allowGuestbook: 'Open the guestbook',
    allowGuestbookHint:
      'Guests leave a short message. Unticked: the guestbook is closed; messages already written are kept.',
    guestbookOnWall: 'Show messages on the room screen',
    guestbookOnWallHint:
      'Unticked: published messages stay in the guestbook but do not appear on the screen.',
    /** The "Create your wall" line on the guest pages: shown only on a box that takes signups. */
    guestSignupInvite: 'Invite your guests to create their own wall',
    guestSignupInviteHint:
      'A discreet line at the bottom of the shared album, the invitation and the evening’s photos, with a link to this site’s sign-up.',
    guestSignupInviteMore:
      'Never on the room’s screen, never while a photo is being sent. The link says nothing about your event.',
    allowGuestSelfDelete: 'Allow guests to delete their photos',

    wallLanguage: 'Language of the screen in the room',
    wallLanguageHint:
      'The words on the screen in the room: “Join the event”, “Missions”, the waiting messages.',
    wallLanguageMore:
      'What you and your guests write — the event name, the captions, the mission prompts — is shown as it is and is never translated. Your guests choose their own language on their phone; this setting does not apply to them.',

    /* ---- Wall display block of the settings page (spec 13). Keep additions to it inside this block. ---- */
    wallDisplay: {
      title: 'Wall display',
      forAll: 'For every screen',
      hint: 'These choices are saved for the event: every screen in the room follows them.',
      layout: 'Layout',
      layoutHint: 'An L key press, or an address with ?layout=, still wins on that one screen.',
      layoutUnset: 'Each screen decides',
      interval: 'Pace',
      intervalHint: 'How long each photo stays on screen.',
      intervalDefault: 'Default (one photo every 8 s)',
      intervalSeconds: (n: number) => `One photo every ${n} s`,
      mixed: 'Alternate wall and slideshow',
      mixedHint: 'The wall shows an overview, then one large photo, in turn.',
      mixedWall: 'Time on the wall',
      mixedSlideshow: 'Time on the slideshow',
      freshLane: 'New photos first',
      freshLaneHint: 'A published photo takes the next slide, three in a row at most.',
      tilt: 'Slightly tilted photos',
      tiltHint: 'Polaroids and clothesline: a fixed angle of a few degrees.',
      showTime: 'Send time under the photo',
      showTimeHint: 'The time the photo was sent, on the clock of the screen in the room.',
      // Spec 11.
      onScreen: 'On screen',
      souvenirCounter: 'Show the memories counter',
      souvenirCounterHint:
        'A discreet counter at the top centre: “17 memories shared”. It counts the photos and videos visible on the wall.',
      newPhotoSignal: 'Announce new photos',
      newPhotoSignalHint:
        'A brief message at the top centre when a photo or video has just appeared on the wall. Never the guest’s name.',
      // Spec 14: the invitation card.
      qrTitle: 'QR code',
      qrVisible: 'Show the QR on the wall',
      qrVisibleHint:
        'Guests who arrive late will no longer have the QR. The empty wall keeps its invitation.',
      qrOnly: 'In full screen, the QR alone without the text',
      qrOnlyHint:
        'The other layouts keep the code and the address beside the QR, as the empty wall does.',
      qrSize: 'QR size',
      qrSizeValue: (n: number) => `× ${String(Math.round(n * 100) / 100)}`,
      qrSizeSmall: 'Small',
      qrSizeMedium: 'Medium',
      qrSizeLarge: 'Large',
      qrSizeHint: 'The QR never goes below a readable size: a long link keeps it larger.',
      qrPlacement: 'Position',
      qrCorners: {
        'top-start': 'Top left',
        'top-end': 'Top right',
        'bottom-start': 'Bottom left',
        'bottom-end': 'Bottom right',
      },
      qrPlacementHint:
        'The corner applies to the Full screen layout. The others place the QR within their own composition: a mosaic tile, a print, a tag on the line…',
    },
    wallSound: {
      title: 'Sound',
      hint: 'A short sound when a photo or clip is published on the wall. Off by default.',
      enable: 'A sound for each new photo',
      enableHint:
        'Each screen must also be switched on in the room: one click on the wall (or the S key) is enough.',
      tone: 'Sound',
      toneNames: { chime: 'Chime', bell: 'Bell', drop: 'Drop', pop: 'Pop' },
      tonePlay: (name: string) => `Play ${name}`,
      volume: 'Volume',
      volumeValue: (n: number) => `Volume ${n}%`,
      test: 'Test',
      testHint: 'Plays the chosen sound on this computer, at this volume.',
    },

    theme: 'Appearance',
    themeAccentNames: {
      violet: 'Ambiance colour (default)',
      rose: 'Pink',
      azure: 'Blue',
      teal: 'Teal',
    },
    themeFontsNames: {
      sans: 'Editorial',
      serif: 'Classic',
    },
    themeFrame: 'Photo frame',
    themeFrameNames: {
      soft: 'Rounded corners',
      square: 'Square corners',
      round: 'Very rounded corners',
    },
    themeAmbiance: 'Ambiance',
    themeAmbianceNames: {
      eventslide: 'EventSlide',
      guinguette: 'Guinguette',
      riviera: 'Riviera',
      champs: 'Golden fields',
      bivouac: 'Bivouac',
      cabaret: 'Cabaret',
      noces: 'Wedding',
      veillee: 'Christmas Eve',
      flocons: 'Snowflakes',
      minuit: 'Midnight',
      champagne: 'Champagne',
      billetdoux: 'Love letter',
      sortilege: 'Spellbound',
      custom: 'Custom',
    },

    /* ---- The screen that follows the creation of an event: the logo is asked for early. ---- */
    welcome: {
      title: (name: string) => `“${name}” is created`,
      lead: 'Nothing here is required: you can finish everything from the event page.',
      dateTitle: 'Date of the event',
      dateHint: 'The same date is used on the wall, the invitation and your guests’ pages.',
      dateLink: 'Choose the date',
      later: 'Later',
      continue: 'Continue',
    },
    /* ---- The Apparence page (/appearance): what guests and the room see, with a preview. ---- */
    appearance: {
      title: 'Appearance',
      lead: 'What your guests see on their phones and on the room’s screen.',
      imagesTitle: 'Your images',
      imagesHelp:
        'They dress everything your guests see. The preview shows them in the ambiance you choose.',
      ambianceTitle: 'Ambiance',
      ambianceHelp:
        'The setting of the evening: background photo, name typeface, colours. Click and the preview changes right away.',
      /**
       * « Moment spécial » (right under the ambiances, only for an ambiance that has one): one switch and one
       * sentence that says what happens, when and for how long. `seconds` is the greeting's length.
       */
      moment: {
        title: 'Special moment',
        tryLink: 'See a trial',
        sentences: {
          newYear: (seconds: number) =>
            `At midnight on 31 December, a countdown and then “Happy New Year” fill the whole screen for ${seconds} seconds.`,
          christmas: (seconds: number) =>
            `At midnight on 24 December, a few seconds of clock and then “Merry Christmas” fill the whole screen for ${seconds} seconds.`,
          halloween: (seconds: number) =>
            `At midnight on 31 October, the clock strikes and “Happy Halloween” fills the whole screen for ${seconds} seconds, with bats.`,
          valentine: (seconds: number) =>
            `At midnight on 14 February, an envelope opens on “Happy Valentine’s Day” for ${seconds} seconds.`,
          tournee: (seconds: number) =>
            `A “Round on the house” button on the screen remote launches bunting, confetti and the message for ${seconds} seconds.`,
          sante: (seconds: number) =>
            `A “Cheers!” button on the screen remote launches a sunset over the sea and the message for ${seconds} seconds.`,
          maries: (seconds: number) =>
            `A “To the happy couple” button on the screen remote launches a shower of petals and the message for ${seconds} seconds.`,
          rideau: (seconds: number) =>
            `A “Curtain up” button on the screen remote closes the curtain, then opens it on a shower of gold, for ${seconds} seconds.`,
          feu: (seconds: number) =>
            `A “Stoke the fire” button on the screen remote swells the embers, sends shooting stars across and shows the message for ${seconds} seconds.`,
        },
      },
      /** One sentence per ambiance, under its picture: what it looks like. */
      sentences: {
        eventslide: 'Deep violet and soft light, the house look.',
        guinguette: 'Wood, cream and strings of bulbs: a garden party.',
        riviera: 'Navy blue and white sails, an evening by the sea.',
        champs: 'Tall grass and honey in golden light.',
        bivouac: 'Blue night and embers, a campfire under the stars.',
        cabaret: 'Ebony and champagne gold, a velvet curtain.',
        noces: 'White and ivory, with red roses.',
        veillee: 'Fir green and warm gold, a tree lit up on Christmas Eve.',
        flocons: 'Snow, firs and red knitwear, a white Christmas.',
        minuit: 'Midnight blue and gold, fireworks over the rooftops.',
        champagne: 'Cream and pale gold, champagne bubbles.',
        billetdoux: 'Burgundy and cream, an envelope sealed in red wax, petals and soft lights.',
        sortilege:
          'Indigo night and pumpkin orange, a big moon, bare branches and glowing jack-o’-lanterns.',
        custom: 'Your own background, light or dark, tinted to your taste.',
      },
      /** Who it is for, after the label: `Pour : …`. « Sur mesure » has none. */
      audiences: {
        eventslide: 'Goes with anything',
        guinguette: 'Birthday, village fête',
        riviera: 'Summer party, terrace',
        champs: 'Country wedding',
        bivouac: 'Evening with friends',
        cabaret: 'Gala, dressy evening',
        noces: 'Wedding',
        veillee: 'Family Christmas',
        flocons: 'Christmas, winter party',
        minuit: 'New Year’s Eve',
        champagne: 'New Year’s Eve, dressy evening',
        billetdoux: 'Valentine’s Day',
        sortilege: 'Halloween',
      },
      audience: (audience: string) => `For: ${audience}`,
      customCardAction: 'Open the editor',
      outOfSeasonSummary: (count: number) => `Out of season (${count})`,
      outOfSeasonHint: 'For a party at another time of year.',
      seasonalTitle: 'In season',
      yearRoundTitle: 'All year round',
      currentAmbiance: '(current ambiance)',
      colourTitle: 'Colour',
      colourHelp: 'The one on the buttons and the QR card. All four stay readable at ten metres.',
      /** The first swatch: no hue of the host's, the ambiance's own accent. */
      colourFromAmbiance: 'From the ambiance',
      messageTitle: 'Welcome message',
      detailsTitle: 'Details of the room’s screen',
      fontsLegend: 'Typeface of the name on screen',
      fontsAmbiance: 'The ambiance’s own',
      fontsClassic: 'Classic',
      fontsAmbianceSummary: 'ambiance typeface',
      fontsClassicSummary: 'classic typeface',
      previewTitle: 'Preview',
      previewWallPhotos: 'With photos',
      previewWallWaiting: 'Before the first photos',
      previewNote:
        'Sample photos. What you change here is saved and immediately visible to your guests.',
      previewBig: 'View larger',
      previewClose: 'Close',
      /** The summary row the settings page keeps in place of the controls. */
      rowEdit: 'Edit',
      rowEditLabel: 'Edit the appearance',
      rowWithLogo: 'with logo',
      rowWithoutLogo: 'no logo',
    },

    /** The optional row under the templates: the in-season ambiances, offered first at creation. */
    seasonalAmbianceTitle: 'An ambiance for the season?',
    seasonalAmbianceHint:
      'Optional. It replaces the template’s ambiance and nothing else: the rest of the template stays as it is. You can change it at any time.',
    seasonalAmbianceNone: 'Keep the usual ambiance',
    template: 'Type of event',
    templateHint:
      'A starting point, suited to the kind of evening. All these settings can still be changed at any time, before the event and during it.',
    templateNone: 'No template',
    templateNoneSummary:
      'Default settings: every photo approved before it reaches the screen, kept indefinitely.',
    templateNoneSummaryCapped: (retention: string) =>
      `Default settings: every photo approved before it reaches the screen, deleted automatically ${retention}, the most your space allows.`,
    templateRetentionCapNote: 'the most your space allows',
    templateChanges: 'This template sets:',
    moreOptions: 'More options',
    templatePreviewSample: 'Your event',
    templateClipsOn: 'Videos allowed',
    templateClipsOff: 'Videos turned off',
    templateSelfDeleteOn: 'Deleting photo by photo allowed',
    templateSelfDeleteOff: 'Deleting photo by photo turned off',
    templateGuestSaveOn: 'Guests can save photos',
    templateGuestSaveOff: 'Saving photos turned off for guests',
    templateVoiceOn: 'Voice messages in the guestbook turned on',
    templateVoiceOff: 'Voice messages turned off',
    templateVoiceSealed: 'Voice messages kept secret until the reveal',
    templateNames: {
      wedding: 'Wedding',
      birthday: 'Birthday',
      conference: 'Conference',
      party: 'Party',
      disposable: 'Disposable camera',
    },

    retention: 'Automatic deletion',
    retentionNever: 'Never',
    retentionDays: (days: number) =>
      t.count(days, {
        one: `${t.number(days)} day after the event ends`,
        other: `${t.number(days)} days after the event ends`,
      }),
    retentionUnlimited: 'Kept indefinitely',
    moderators: 'Moderators',

    loading: 'Loading your events…',
    eventLoading: 'Loading the event…',
    eventsEmpty: 'No events yet.',
    create: 'Create the event',
    duplicate: {
      link: 'Duplicate',
      fromLabel: 'Start from one of your events',
      fromScratch: 'Start from scratch',
      heading: (eventName: string) => `Starting from “${eventName}”`,
      copyName: (eventName: string) => `${eventName} (copy)`,
      intro: 'Reuses the event’s settings, not what the guests left there.',
      carried:
        'What is reused: the look, moderation, missions, the guestbook and voice messages, the disposable camera (without the reveal time), the welcome message, the logo, the venue photo, the practical info of the invitation and the RSVP questions.',
      notCarried:
        'What is not: the photos, the guests, their replies, the share links, the moderators and the Telegram connections. You pick the dates again, and the address and the event code are new.',
      submit: 'Create from this event',
      none: 'You have no event to start from yet.',
      unknownSource: 'This event does not exist or is not yours.',
    },
    slugHint: 'Optional. Leave it empty to derive it from the name.',
    slugPreviewLabel: 'Event link',
    slugPreviewEmpty: 'Type a name to see the link.',
    startsAtLabel: 'Date of the event',
    startsAtHint:
      'Optional. The same date is used on the wall, the invitation and your guests’ pages. Without a time, no time is shown.',
    templateModerationManual: 'Photos approved before they go on screen',
    templateModerationAuto: 'Photos straight to the screen',
    slugRandomSuffixNote: 'The link ends with six random characters, so nobody can guess it.',
    joinLink: 'Link for your guests',
    printCards: 'Print cards or a poster',
    qrScanPrompt: 'Scan to send your photos.',
    qrAlt: (eventName: string) => `QR code to join ${eventName}`,
    printKitTitle: 'Cards and poster',
    printNavLabel: 'Printing',
    printNavTable: 'Table',
    printNavNew: 'New',
    /* Spec 52: the Table screen of the printing page. Content (a challenge, a dish, a name) is never translated. */
    tableKitIntro:
      'The photo challenges, the menu and the place cards to set on the tables, with the evening’s QR code.',
    tablePanelLabel: 'Table workshop',
    tablePanelObject: 'Item',
    tablePanelCollection: 'Collection',
    tablePanelContent: 'Content',
    tablePanelColour: 'Colour',
    tablePanelPrint: 'Printing',
    tableObjectNames: {
      service: 'The full service',
      defis: 'Photo challenges',
      cartes: 'Challenge cards',
      menu: 'Menu',
      places: 'Place cards',
    },
    tableObjectHints: {
      service: 'Everything at once: sheets, cards, menus and place cards.',
      defis: 'One sheet for each table, with the list of challenges.',
      cartes: 'One card per challenge, to draw or to set down.',
      menu: 'The evening’s menu, three to a sheet.',
      places: 'A folded card per person, with their name and their dish.',
    },
    tableCollectionLead: 'One look draws all four items.',
    tableCollectionNames: {
      essentiel: 'Essential',
      bistrot: 'Bistro',
      ligne: 'Line',
      marche: 'Market',
      hotel: 'Hotel',
      jeux: 'Games',
    },
    tableCollectionHints: {
      essentiel: 'Plain, readable from afar, little ink.',
      bistrot: 'Zinc bar, chalkboard and a loyalty card.',
      ligne: 'Line map, direction signs and a street plate.',
      marche: 'Greengrocer’s slate, shopping list, embroidered tea towel.',
      hotel: 'Room key, door hanger, room-service menu.',
      jeux: 'Playing card, tarot card, goose game, happy families.',
    },
    tableCollectionColour: 'The design’s colour',
    tableCollectionPreview: (collection: string) => `Choose the ${collection} collection`,
    tableTableLabel: 'Table (optional)',
    tableTableHint: 'Up to 18 characters. Printed on every item.',
    tableMissionsLead: 'The evening’s challenges, as the guests will see them.',
    tableMissionsCount: (count: number) => (count === 1 ? '1 challenge' : `${count} challenges`),
    tableMissionsEdit: 'Edit the challenges',
    tableMissionsNone: 'No challenge yet. Add some to print them.',
    tableMissionsExample: 'example',
    tableMissionsExampleNote: 'The example challenge is not printed.',
    tableModeratorNote:
      'You can print the challenges and their cards. The menu and the place cards are for the host.',
    tableMenuLead: 'The evening’s menu, printed for the tables and shown on the invitation.',
    tableMenuCourse: (number: number) => `Course ${number}`,
    tableMenuCourseLabel: 'Name of the course (optional)',
    tableMenuCourseLabelHint: 'Starter, main, dessert…',
    tableMenuDish: (number: number) => `Dish ${number}`,
    tableMenuAddCourse: 'Add a course',
    tableMenuAddDish: 'Add a dish',
    tableMenuRemoveCourse: (number: number) => `Remove course ${number}`,
    tableMenuRemoveDish: (course: number, dish: number) =>
      `Remove dish ${dish} of course ${course}`,
    tableMenuFromForm: 'Use the dishes of the form',
    tableMenuFromFormLabel: 'Main',
    tableMenuLimits: '7 courses, 6 dishes a course and 16 dishes at most.',
    tableMenuSave: 'Save the menu',
    tableMenuSaving: 'Saving…',
    tableMenuSaved: 'Menu saved.',
    tableMenuUnsaved: 'Unsaved changes.',
    tableMenuShowOnInvite: 'Show the menu on the invitation',
    tableMenuInviteOn: 'The invitation is on: guests see the menu.',
    tableMenuInviteOff: 'Shown once the invitation is switched on.',
    tableMenuInviteLink: 'Go to the invitations',
    tableMenuSaveFirst: 'Save the menu before printing.',
    tableMenuEmpty:
      'Add a course to write the menu. Without a menu the sheet is left to fill in by hand.',
    tableMenuLoadFailed: 'The menu could not be read.',
    tableMenuLine: (courses: number) =>
      courses === 0 ? 'No menu' : `Menu: ${courses} course${courses === 1 ? '' : 's'}`,
    tableMenuLineEdit: 'Edit',
    tablePlacesHostOnly: 'Reserved to the host of the evening.',
    tablePlacesNone: 'Nobody has replied yes yet.',
    tablePlacesNoneErased: 'The replies have been erased.',
    tablePlacesNoneAdded: 'Only the names you add will be printed.',
    tablePlacesExampleNote:
      'This place card is an example and is not printed: nobody has said yes yet. Add names, or wait for the replies.',
    tablePlacesLead: 'A place card for everyone who comes, companions included.',
    tablePlacesCount: (count: number) => (count === 1 ? '1 place card' : `${count} place cards`),
    tablePlacesFailed: 'The replies could not be read.',
    tablePlacesNameForm: 'How the name is written',
    tablePlacesNameFirst: 'First name only',
    tablePlacesNameFull: 'First and last name',
    tablePlacesMealOnBack: 'Print the chosen dish on the back',
    tablePlacesSkip: (name: string) => `Print a name card for ${name}`,
    tablePlacesTableOf: (name: string) => `Table of ${name}`,
    tablePlacesCompanionOf: (first: string) => `${first}’s companion`,
    tablePlacesAdd: 'Add names',
    tablePlacesAddHint:
      'One name a line: caterer, children, guests who did not reply. Kept in this browser for 90 days.',
    tablePlacesAddButton: 'Add these names',
    tablePlacesMore: (count: number) => `Show the next ${count}`,
    tablePlacesClear: 'Clear the list',
    tablePlacesClearHint:
      'Erases the added names, the unticked boxes and the tables typed, from this browser.',
    tablePrintLead: 'Choose the format, then print. The QR code is read again before each print.',
    tableDefisFormat: 'Format of the challenges',
    tableDefisA6: 'A6, four to a sheet',
    tableDefisA5: 'A5, two to a sheet',
    tableDefisSuggestA5: 'Your challenges will fit better on A5.',
    tableDefisFixedDoor:
      'This collection draws the challenges as a 95\u00a0×\u00a0200\u00a0mm door hanger, three to an A4 landscape sheet: the A6 / A5 choice does not apply.',
    tableDefisFixedBoard:
      'This collection draws the challenges as a 287\u00a0×\u00a0200\u00a0mm goose board on one A4 landscape sheet: the A6 / A5 choice does not apply.',
    tableBoardReminder: 'Goose board: print with no margins, or at 97\u00a0%.',
    tablePlacesBatch: 'Batch of place cards',
    tablePlacesBatchHint: 'At most 300 place cards a print.',
    tablePlacesBatchRange: (from: number, to: number) => `Places ${from} to ${to}`,
    tableSummaryObject: 'Item',
    tableSummaryCollection: 'Collection',
    tableSummaryLanguage: 'Language',
    tableSummarySheets: 'Sheets',
    tableSheetsCount: (count: number) => (count === 1 ? '1 sheet' : `${count} sheets`),
    tableTooMuchText: 'Too much text for this design: shorten it, or choose A5.',
    /* The collections whose challenges have no A5: the same notice without the way out. */
    tableTooMuchTextFixed: 'Too much text for this design: shorten it.',
    tableSplitNotice:
      'This browser does not mix portrait and landscape pages: the full service prints in two goes.',
    tableSplitPortrait: 'Print the portrait pages',
    tableSplitLandscape: 'Print the landscape pages',
    tableObjectPreview: 'Preview of the item',
    printKitCrumb: 'Cards and poster',
    printKitIntro:
      'Print something to put on the tables: the QR code, the backup code and three lines of instructions.',
    printKitFormat: 'Format',
    printKitInk: 'QR colour',
    printInkBlack: 'Black (the safest)',
    printInkEvent: 'Colour of the event',
    printKitLogo: 'Event logo at the centre of the QR',
    printKitLogoHint:
      'The QR code switches to the highest error correction: it stays readable, but a little denser.',
    printFormatA4: 'A4 poster (1 per sheet)',
    printFormatA5: 'A5 poster (2 per sheet)',
    printFormatCard: 'A6 table cards (4 per sheet)',
    printKitLanguage: 'Language of the sheet',
    printKitLanguageHint: 'This is the language of the evening, not of your screen.',
    printKitPrint: 'Print',
    printKitPrinting: 'Updating the code…',
    printKitHelp:
      'In the print window, choose A4, scale 100%, no headers or footers. Your browser also offers “Save as PDF” there. Use the Print button: Ctrl+P does not check the code.',
    printKitCodeChanged:
      'The code for the evening has changed: the sheet below is up to date. Throw the old ones away.',
    printKitClosed:
      'This evening is closed: guests who scan can no longer join. If you reopen it, the same code works again.',
    printKitDraft: 'Not yet open to guests.',
    printKitArchived: 'This event is archived: its QR code no longer leads anywhere.',
    printKitBack: 'Back to the event',
    printKitLongLink: 'The link is long, so the QR code will be small. Prefer the poster.',
    printKitPreview: 'Preview of the sheet',
    /* Spec 28: the designs of the printed card and what the host writes on it. */
    printDesignNames: {
      essentiel: 'Essential',
      classique: 'Classic',
      ticket: 'Till receipt',
      bd: 'Comic strip',
      magazine: 'Magazine',
      souvenir: 'Keepsake',
      postale: 'Postcard',
      billet: 'Ticket',
      embarquement: 'Boarding pass',
      jetable: 'Disposable camera',
      affiche: 'Poster',
      confettis: 'Confetti',
      seventies: 'Seventies',
      nuit: 'Night',
      guirlande: 'Garland',
      quine: 'Bingo',
      carreau: 'Tile',
      conserve: 'Tin',
      fanzine: 'Fanzine',
      grille: 'Grid',
      seyes: 'School exercise book',
      roneo: 'Mimeo',
      carnet: 'Dance card',
      bocal: 'Jar',
      cuvee: 'Vintage label',
    },
    printSwatchNames: {
      coral: 'Coral',
      raspberry: 'Raspberry',
      plum: 'Plum',
      lavender: 'Lavender',
      navy: 'Navy',
      ocean: 'Ocean',
      fir: 'Fir',
      olive: 'Olive',
      mustard: 'Mustard',
      terracotta: 'Terracotta',
      charcoal: 'Charcoal',
    },
    printKitDesign: 'Design',
    printKitTexts: 'Words on the card',
    printKitTitleField: 'Title',
    printKitTitleHint: 'Left empty, it is the name of the event.',
    printKitTagline: 'Headline',
    printKitNote: 'Short note',
    printKitDate: 'Date and place',
    printKitTable: 'Table',
    printKitDateExample: '14 June 2026 · The Old Barn',
    printKitTableHint: 'Number or name, optional.',
    printKitOptional: 'Optional.',
    printKitSteps: 'The three steps, on the designs that have room for them',
    printKitPhoto: 'Photo',
    printKitPhotoChoose: 'Choose a photo',
    printKitPhotoRemove: 'Remove the photo',
    printKitPhotoHint:
      'The photo stays in this browser: it is not uploaded, and another device will not see it.',
    printKitPhotoFailed: 'This image cannot be read. Try a JPEG or PNG photo.',
    printKitFocusX: 'Horizontal framing',
    printKitFocusY: 'Vertical framing',
    printKitColour: 'Colour of the card',
    printKitColourEvent: 'Colour of the event',
    printKitColourCustom: 'Another colour',
    printKitInkHeavy: 'Full background: this design uses a lot of ink.',
    printKitDisc: 'Grid disc',
    printDiscFill: 'Solid disc',
    printDiscOutline: 'Outline only',
    printKitMotif: 'Tile pattern',
    printMotifDaisy: 'Daisy',
    printMotifLozenge: 'Lozenge',
    printMotifCross: 'Cross',
    printKitBorder: 'Tile border',
    printBorderFull: 'Full border',
    printBorderThin: 'Thin border',
    printKitTin: 'Tin style',
    printTinSolid: 'Solid',
    printTinLines: 'Lines only',
    printWorkshopLabel: 'Card settings',
    printPanelTexts: 'Text',
    printPanelColours: 'Colours',
    printPanelPrint: 'Print',
    printKitColoursHint: 'Card and QR code together: you judge the contrast at a glance.',
    printFormatShortCard: 'A6 cards ×4',
    printFormatShortA5: 'A5 ×2',
    printFormatShortA4: 'A4 poster',
    printToolbarLabel: 'Format and printing',
    printViewLabel: 'Preview',
    printViewCard: 'One card',
    printViewSheet: 'The sheet',
    printSeeBig: 'View large',
    printCloseBig: 'Close the preview',
    printPhotoDragHint: 'Drag the photo on the card to frame it, or use the sliders.',
    printPanelPrintLead: 'Check the sheet, then print from the bar above the preview.',
    storageLabel: 'Photo storage used',
    storage: (used: string) => `${used} used`,
    rotateJoinCodeTitle: 'Change the event code?',
    codeRotated: 'New code active. The old one no longer works.',
    settingsReadOnly: 'This event is archived: its settings can no longer be changed.',
    settingsOwnerOnly: 'Only the event’s owner can change its settings.',
    /* The settings page in sections, saved as the host changes it. */
    settingsPage: {
      guests: 'Guests',
      guestbook: 'Guestbook',
      wall: 'Room screen',
      schedule: 'Schedule and retention',
      autosave: 'Every change is saved straight away.',
      autosaveExceptDate:
        'Every change is saved straight away, except the event date, which has its own button.',
      saving: 'Saving…',
      saved: 'Changes saved',
      saveFailed: 'The last change was not saved.',
      manual: 'Every photo approved',
      auto: 'Published automatically',
      clipsOn: 'videos allowed',
      clipsOff: 'no videos',
      guestSaveOn: 'photos can be saved',
      guestSaveOff: 'photos cannot be saved',
      /** Said only when the host turned the "Create your wall" line off, on a box that takes signups. */
      signupInviteOff: 'no invitation to create a wall',
      open: 'Open',
      closed: 'Closed',
      onWall: 'messages on screen',
      voice: 'voice messages',
      on: 'On',
      off: 'Off',
      timed: 'reveal at a set time',
      byHand: 'reveal by hand',
      qrOn: 'QR shown',
      qrOff: 'no QR',
      sound: 'sound for each photo',
      opensAt: 'Opening scheduled',
      opensByHand: 'Opened by hand',
      closesAt: 'end scheduled',
      closesByHand: 'ended by hand',
      keptForever: 'photos kept indefinitely',
      deletedAfter: (days: number) =>
        t.count(days, {
          one: `photos deleted ${t.number(days)} day after the end`,
          other: `photos deleted ${t.number(days)} days after the end`,
        }),
      confirmAutoTitle: 'Publish automatically?',
      confirmRevealTitle: 'Turn on the disposable camera now?',
    },
    retentionHint:
      'The photos are deleted this long after the event has ended. Until it ends, nothing is deleted.',
    selfDeleteGrace: 'Deletion window',
    selfDeleteGraceHint: 'During this window, a guest can delete their own photo.',
    graceNone: 'No window',
    graceSeconds: (seconds: number) =>
      t.count(seconds, {
        one: `${t.number(seconds)} second`,
        other: `${t.number(seconds)} seconds`,
      }),
    graceMinutes: (minutes: number) =>
      t.count(minutes, {
        one: `${t.number(minutes)} minute`,
        other: `${t.number(minutes)} minutes`,
      }),
    graceHours: (hours: number) =>
      t.count(hours, { one: `${t.number(hours)} hour`, other: `${t.number(hours)} hours` }),
    maxPhotosPerGuest: 'Photos per guest',
    maxPhotosUnlimited: 'No limit',
    guestList: 'Guests',
    guestsEmpty: 'Nobody has joined the event yet.',
    guestsEmptyHint: 'Guests appear here as soon as they scan the QR code.',
    lastSeen: (when: string) => `Last active: ${when}`,
    dateUnknown: 'Date unknown',
    guestRevokedBadge: 'Access withdrawn',
    revokeGuest: 'Withdraw access',
    searchGuest: 'Find a guest',
    noGuestMatch: 'No guest matches.',
    guestsWithoutPhotos: (count: number) => `No photo (${t.number(count)})`,
    guestActions: (name: string) => `Actions for ${name}`,
    revokeGuestTitle: 'Withdraw this guest’s access?',
    revokeGuestHint:
      'Their photos already on the screen stay there, but they will not be able to send any more.',
    guestRevoked: 'The access has been withdrawn.',
    moderatorsEmpty: 'You are the only person moderating this event.',
    moderatorEmail: 'Moderator’s email address',
    moderatorEmailHint:
      'They will get an invitation, valid for seven days, to moderate this event only.',
    moderatorsArchived:
      'This event is archived: you can no longer invite anyone. You can still remove someone’s access.',
    moderatorEmailCohost: 'Co-organiser’s email address',
    moderatorEmailCohostHint:
      'They will get an invitation, valid for seven days, to run this event with you.',
    inviteSubmit: 'Invite',
    /** An invitation went out by e-mail: nothing to copy. */
    moderatorInviteSent: (email: string) => `An invitation was sent to ${email}.`,
    /** No mail relay, or it refused: the link is for the host to pass on, once. */
    inviteLinkCreated: (email: string) =>
      `This link was not sent by email. Pass it on to ${email} yourself: it works once and stays valid for seven days.`,
    inviteLinkUrl: 'Link to pass on',
    inviteLinkCopy: 'Copy the link',
    inviteLinkCopied: 'Link copied.',
    /** No clipboard (an address that is not secure) or a refusal: the field is selectable. */
    inviteLinkCopyFailed: 'Copying is not possible here: select the link and copy it yourself.',
    revokeModerator: 'Remove',
    revokeModeratorTitle: 'Remove this moderator?',
    revokeModeratorHint: 'They will lose access to this event. Their past decisions are kept.',
    moderatorRevoked: 'The moderator has been removed.',
    pendingInvitations: 'Pending invitations',
    pendingInvitationsHint:
      'An invitation’s link is shown only once. To pass it on again, ask for a new link: it replaces the old one.',
    invitationMailedUntil: (until: string) => `Sent by e-mail, valid until ${until}`,
    invitationLinkUntil: (until: string) => `Link to pass on, valid until ${until}`,
    invitationResend: 'Resend',
    invitationNewLink: 'New link',
    invitationCancel: 'Cancel invitation',
    invitationCancelled: 'The invitation has been cancelled.',
    roleOwner: 'Organiser',
    roleModerator: 'Moderator',
    roleCohost: 'Co-organiser',
    moderatorsPanelTitle: 'Organisers and moderators',
    inviteRole: 'Role of the person invited',
    inviteRoleModerator: 'Moderator',
    inviteRoleCohost: 'Co-organiser',
    inviteRoleModeratorHint: 'Moderator: approves photos and runs the screen during the evening.',
    inviteRoleCohostHint:
      'Co-organiser: runs the event with you (settings, invitations, replies, album). They cannot delete it, change how long photos are kept, or invite other co-organisers.',
    makeCohost: 'Make co-organiser',
    makeModerator: 'Make moderator',
    makeCohostTitle: (name: string) => `Make ${name} a co-organiser?`,
    makeCohostHint:
      'They will be able to change the settings, the invitations and the replies, and to invite moderators. They will not be able to delete the event.',
    makeModeratorTitle: (name: string) => `Make ${name} a moderator?`,
    makeModeratorHint:
      'They will no longer be able to change the settings or the invitations. The album links they created will stop working.',
    memberRoleChanged: 'The role has been changed.',
    retentionOwnerOnly: 'How long photos are kept is for the organiser to decide.',
    lastOwnerHint: 'The last organiser cannot be removed.',
    purge: 'Delete the event',
    purgeGuestsNotice: (count: number) =>
      count === 1
        ? '1 guest left an address. To tell them, cancel the party first: deleting the event erases their address at once, with no e-mail.'
        : `${count} guests left an address. To tell them, cancel the party first: deleting the event erases their addresses at once, with no e-mail.`,
    purgeGuestsAction: 'Cancel the party first',
    purgeTitle: 'Permanently delete this event?',
    purgeWarning:
      'All the photos, the guests and the album will be deleted. This cannot be undone.',
    purgeConfirmLabel: 'Event address',
    purgeConfirmHint: (slug: string) => `Type “${slug}” to confirm the deletion.`,
    purged: (name: string) => `${name} has been deleted.`,

    scheduleHint:
      'Leave this empty to open and end the event yourself. The times are your computer’s.',
    scheduleOpenAt: 'Open to guests on',
    scheduleCloseAt: 'End the event on',
    scheduleCloseAtHint: 'The photos and the album are kept: ending the event deletes nothing.',
    scheduleSaved: 'The schedule has been saved.',
    scheduleNone: 'No schedule: you open and end the event yourself.',
    scheduleArmed: (opensAt: string, closesAt: string) =>
      `Opens on ${opensAt}, ends on ${closesAt}.`,
    scheduleOpensOnly: (opensAt: string) => `Opens on ${opensAt}. You will end it yourself.`,
    scheduleClosesOnly: (closesAt: string) => `Ends on ${closesAt}. You will open it yourself.`,
    /* ---- Added by the host lifecycle pass (revue UX 30/10). ---- */
    noticeOpened: 'Event opened to guests.',
    noticeClosed: 'Event ended. Guests can no longer send photos.',
    endHint: 'Guests will no longer be able to send photos. You can reopen the event afterwards.',
    endHintPending: (count: number) =>
      t.count(count, {
        one: '1 photo is still waiting for your approval.',
        other: `${t.number(count)} photos are still waiting for your approval.`,
      }),
    noticeReopened: 'Event reopened: guests can send photos again.',
    noticeArchived: 'Event archived. The album can still be downloaded.',
    noticeArchivedDraft: 'Event archived.',
    archiveTitle: (eventName: string) => `Archive ${eventName}?`,
    archiveHint:
      'The screen stops, the settings freeze, and it cannot be undone. The album can still be downloaded.',
    archiveDraftHint: 'The settings freeze and the event can never be opened: it cannot be undone.',
    openTitle: (eventName: string) => `Open ${eventName} to guests?`,
    openHint:
      'Everyone who has the QR code will be able to send photos. You will not be able to go back to draft.',
    wallDraftHint: 'Will light up by itself as soon as the event opens to guests',
    wallDraftHintOwner: 'To see the wall before opening, run “Test my event”',
    codeRotatedAction: 'Print new cards',
    nowDraftEyebrow: 'Before the evening',
    nowDraftTitle: 'All set?',
    nowDraftSettings: 'Choose the ambiance and the times',
    nowDraftPrint: 'Print the table cards',
    nowDraftWall: 'Test the screen on the projector',
    nowDraftModerators: 'Invite someone to moderate with you',
    nowDraftLogo: 'Add your logo',
    nowLiveEyebrow: 'Live',
    nowLiveTitle: 'The evening is on',
    nowClosedEyebrow: 'Evening over',
    nowClosedTitle: 'Time for the memories',
    accessEndedHint:
      'The evening is over: the link and the QR code no longer let anyone send photos.',
    accessEndedLink: 'See the QR code and link',
    afterPendingNotice:
      'Some photos are waiting for your approval. Until you approve them, they will not be in the album.',
    afterPendingAction: 'Moderate the photos',
    nowArchivedEyebrow: 'Event archived',
    nowArchivedTitle: 'The album is still yours',
    moderationWaiting: (count: number) =>
      count === 1
        ? '1 photo is waiting for your approval'
        : `${count} photos are waiting for your approval`,
    moderationNothingWaiting: 'Nothing is waiting for your approval',
    wallTileHint: 'In a new tab, for the projector',
    downloadHint: 'The whole album, as one ZIP file',
    accessTitle: 'To join the evening',
    qrDraftNotice: 'This link and QR code will only work once the evening is open to guests.',
    qrDraftNoticeOn: (dateTime: string) =>
      `This link and QR code will only work once the evening opens to guests, scheduled for ${dateTime}.`,
    copyJoinLink: 'Copy the link',
    joinLinkCopied: 'Link copied.',
    joinLinkCopyFailed: 'The link could not be copied: select it by hand.',
    siteSnippet: {
      button: 'For a website or invitation',
      title: 'Put the link on your wedding website or online invitation',
      help: 'Paste it into a page of your site (Zola, The Knot, Wix…). Guests who open it before the party see that it has not started yet. After the party, this link leads nowhere: replace it with the album link.',
      tabsLabel: 'Format to copy',
      textTab: 'Text',
      htmlTab: 'HTML',
      textLabel: 'Text to paste',
      htmlLabel: 'HTML to paste',
      copy: 'Copy',
      downloadQr: 'Download the QR (PNG)',
      qrFailed: 'The QR image could not be created. Try again, or try another browser.',
      rotateReminder:
        'If you change the event code, this link will stop working: replace it on your site.',
      albumFold: 'For your website or invitation',
      albumHint:
        'Paste the text or the HTML into a page of your site. Copy it now: once you leave this page, the link is not shown again.',
      albumPasswordHint:
        'This link has a password, which is not written anywhere here: a password pasted on a public site is no longer a password. Give it to your guests another way.',
    },
    qrEnlarge: 'Show the QR code full size',
    qrEnlargedHint: 'Your guests scan this screen, or type the code.',
    /* The first visit's guided tour of this page (features/admin/eventTour.ts). */
    tourButton: 'Guided tour',
    tourWelcomeTitle: 'Welcome to your event',
    tourWelcomeBody: (name: string) =>
      `This is where you prepare “${name}”, run it on the day and get the album afterwards. Shall we look around the screen?`,
    tourWelcomeModeratorTitle: 'Welcome to the team',
    tourWelcomeModeratorBody: (name: string) =>
      `You moderate “${name}”. Shall we look at what you will find here?`,
    tourNowTitle: 'What matters now',
    tourNowBody:
      'This card follows the evening: before, what is left to prepare; during, moderation and the screen; after, the album. Always start here.',
    tourAccessTitle: 'Letting your guests in',
    tourAccessBody:
      'They scan this QR code or type the code: no app, no account. Print the table cards, or show the QR code full screen on the day.',
    tourOpenTitle: 'Nothing is sent before you open',
    tourOpenBody:
      'While the event is a draft, nobody can send a photo. Open it here when the time comes, or schedule the opening in the settings.',
    tourCloseTitle: 'End the event at the right time',
    tourCloseBody:
      'Guests can send photos until you end the event here, or at the time set in the settings.',
    tourAfterTitle: 'Reopen or archive',
    tourAfterBody:
      'The evening is over: nothing more can be sent. Reopen it if needed, or archive it once the album is saved.',
    tourEveningTitle: 'The two moves of the big day',
    tourEveningBodyManual:
      'Moderate: every photo waits for your approval before it appears, from the laptop or the phone. Open the screen: the page to show full screen on the projector.',
    tourEveningBodyAuto:
      'Moderate: photos appear as they arrive, and you take down in one move any that do not belong on the screen. Open the screen: the page to show full screen on the projector.',
    tourOverviewTitle: 'Everything else is here',
    tourOverviewBody:
      'Guestbook, photo challenge, guests, album… The menu sorts the whole event into three moments: getting ready, the party, afterwards. Each subject has its own page.',
    /* The phone's variants: the tab bar takes the side menu's place (features/admin/eventTour.ts). */
    tourEveningPhoneTitle: 'On the big day, everything is in “Party”',
    tourEveningPhoneBodyManual:
      'Moderation (every photo waits for your approval) and the screen to show full screen on the projector.',
    tourEveningPhoneBodyAuto:
      'Moderation (photos appear as they arrive, and you take down the ones that do not belong on the screen) and the screen to show full screen on the projector.',
    tourOverviewPhoneBody:
      'These three tabs sort the whole event: getting ready, the party, afterwards. Guestbook, photo challenge, guests, album… each subject has its own page.',
    tourEndTitle: 'Over to you',
    tourEndBody: 'This button starts the tour again whenever you like. Enjoy the evening!',
    overviewHints: {
      remote: 'Pause, feature a photo',
      guestbook: 'The words your guests left',
      challenge: 'A timed photo challenge',
      missions: 'Photo ideas to take on',
      moderators: 'Moderate together',
      bestOf: 'Your favourite photos',
      book: 'A photo book to print',
      stats: 'Who posted what, and when',
      settings: 'Date and time, who sees the photos, screen',
    },
    autoOpenAt: (time: string) => `Opens automatically at ${time}`,
    autoOpenOn: (dateTime: string) => `Opens automatically on ${dateTime}`,
    autoCloseAt: (time: string) => `Ends automatically at ${time}`,
    autoCloseOn: (dateTime: string) => `Ends automatically on ${dateTime}`,
    autoEdit: 'Edit the schedule',
    scheduleDiscardedAction: 'Set a new schedule',

    scheduleDiscarded: (when: string) =>
      `The automatic schedule could not be applied on ${when}: the event could not change state at that moment. It has been cleared. Save a new one if you still want one.`,

    missionsTitle: 'Photo missions',
    missionsHint:
      'A short list of prompts that your guests see as a checklist, and that the screen shows in a corner.',
    missionsEmpty: 'No missions yet.',
    missionPrompt: 'Prompt',
    missionPromptHint: (max: number) =>
      `${t.number(max)} characters maximum. Written in the language of the event: it is not translated.`,
    missionScope: 'To be answered',
    missionScopeGuest: 'By each guest',
    missionScopeEvent: 'Once for the event',
    missionScopeHint:
      'By each guest: everyone can answer it. Once: the first approved photo ticks it for everybody.',
    missionAdd: 'Add the mission',
    missionSave: 'Save',
    missionCancel: 'Cancel',
    missionEditShort: 'Edit',
    missionDeleteShort: 'Delete',
    missionEdit: (prompt: string) => `Edit “${prompt}”`,
    missionDelete: (prompt: string) => `Delete “${prompt}”`,
    missionDeleteTitle: 'Delete this mission?',
    missionDeleteAction: 'Delete the mission',
    missionDeleteConfirm:
      'The photos already sent stay in the album: they will simply no longer count towards this mission.',
    missionAdded: 'The mission has been added.',
    missionSaved: 'The mission has been saved.',
    missionDeleted: 'The mission has been deleted.',
    missionAnswered: (photos: number, guests: number) =>
      `${t.count(photos, {
        one: `${t.number(photos)} photo`,
        other: `${t.number(photos)} photos`,
      })}, ${t.count(guests, {
        one: `${t.number(guests)} guest`,
        other: `${t.number(guests)} guests`,
      })}`,
    missionUnanswered: 'Not answered yet',
    missionsFull: (max: number) =>
      `${t.number(max)} missions at most: that is what keeps the list readable at ten metres.`,
    missionIdeas: {
      title: 'Need ideas?',
      occasionLegend: 'Occasion',
      occasions: {
        any: 'Any occasion',
        wedding: 'Wedding',
        birthday: 'Birthday',
        family: 'Family celebration',
        season: 'Holiday season',
        friends: 'Night with friends',
        company: 'Company event',
      },
      language: (language: string) =>
        `Language of the ideas: ${language}, the language of the event.`,
      add: 'Add',
      addIdea: (idea: string) => `Add “${idea}”`,
      added: 'Added',
      evening: 'Whole event',
      addSix: 'Add these 6',
      ideasAdded: (count: number) =>
        t.count(count, {
          one: `${t.number(count)} idea added`,
          other: `${t.number(count)} ideas added`,
        }),
      ideasAddedOf: (added: number, total: number) =>
        t.count(added, {
          one: `${t.number(added)} idea added out of ${t.number(total)}`,
          other: `${t.number(added)} ideas added out of ${t.number(total)}`,
        }),
    },
    shareLink: 'Share the album',
    shareLinkHint:
      'A link to send after the party: the published photos, to download at full resolution.',
    shareLinkNone: 'No link is active.',
    shareLinkActive: (date: string) => `Open until ${date}`,
    shareLinkUnavailable:
      'This link no longer opens: it has expired, or the person who made it no longer organises the event.',
    shareLinkProtected: 'Protected by a password',
    shareLinkUnprotected: 'No password',
    shareLinkLifetime: 'Open for',
    shareLinkDays: (days: number) =>
      t.count(days, { one: `${t.number(days)} day`, other: `${t.number(days)} days` }),
    shareLinkPassword: 'Password',
    shareLinkPasswordHint: (min: number) =>
      `At least ${t.number(min)} characters. Send it separately from the link.`,
    shareLinkCreate: 'Create the link',
    shareLinkReplace: 'Replace with a new link',
    shareLinkReplaceHint: 'The current link will stop working at once.',
    shareLinkStillWorks:
      'The link you already sent still works. For security, it cannot be shown again.',
    shareLinkNewFold: 'Make a new link (the old one stops working)',
    shareLinkCreated: 'Here is the link. Copy it now: it will not be shown again.',
    bestOf: 'Best-of',
    bestOfHint: 'Your favourite photos, to take home after the party.',
    bestOfCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} favourite`,
        other: `${t.number(count)} favourites`,
      }),
    bestOfNone: 'No favourites yet. Star your favourite photos in moderation.',
    bestOfPreselect: 'Pre-select the most liked',
    bestOfPreselected: (added: number) =>
      t.count(added, {
        one: `${t.number(added)} of the most liked photos was added to your favourites. You can remove or add some.`,
        other: `${t.number(added)} of the most liked photos were added to your favourites. You can remove or add some.`,
      }),
    bestOfPhoto: (n: number) => `Favourite photo ${n}`,
    bestOfRemove: (name: string) => `Remove from favourites: ${name}`,
    bestOfRemoved: 'Removed from favourites.',
    bestOfShown: (shown: number, total: number) =>
      `Showing ${t.number(shown)} of ${t.number(total)} favourites; the ZIP holds them all.`,
    bestOfPreselectNothing:
      'Nothing to add: the most liked photos are already favourites, or nobody has reacted yet.',
    bestOfDownload: 'Download favourites (ZIP)',
    exportBusy: (seconds: number | null) =>
      seconds === null
        ? 'An export is already running for your account.'
        : `An export is already running for your account. ${t.count(seconds, {
            one: `Try again in ${t.number(seconds)} second.`,
            other: `Try again in ${t.number(seconds)} seconds.`,
          })}`,
    exportNotReady: (seconds: number | null) =>
      seconds === null
        ? 'The server is already preparing other exports.'
        : `The server is already preparing other exports. ${t.count(seconds, {
            one: `Try again in ${t.number(seconds)} second.`,
            other: `Try again in ${t.number(seconds)} seconds.`,
          })}`,
    exportFailed: 'The download could not start. Try again in a moment.',
    // Spec 04: the photo book (a PDF of the published album) on the event page.
    book: 'Photo book',
    bookHint: 'A PDF book of the album, ready to send or to have printed.',
    bookStyleLegend: 'Style',
    bookStyleNames: {
      classique: 'Classic',
      magazine: 'Magazine',
      souvenir: 'Souvenir',
      noir: 'Black album',
      planche: 'Contact sheet',
      collection: 'Collection',
      gazette: 'The Gazette',
      riso: 'Riso',
    },
    bookStyleHints: {
      classique: 'Understated, ivory paper',
      magazine: 'Big photos, big headlines',
      souvenir: 'Polaroids and handwritten words',
      noir: 'Black pages, photos held by corners',
      planche: 'Contact sheets, circled in pencil',
      collection: 'Numbered stickers to stick in',
      gazette: 'A newspaper of the evening, in columns',
      riso: 'Two inks, photos in one tint',
    },
    bookStyleFromWall: 'Chosen from the ambiance of your wall.',
    bookNoirInkNote:
      'Heavy ink: solid black pages, ask your printer for rich black. The cover is black cloth.',
    bookPlancheInkNote:
      'Medium to heavy ink: light baryta paper, solid black film strips. The cover is a roll of film.',
    bookCollectionInkNote:
      'Medium ink: pale blue paper, a cover in the flat colour of the evening.',
    bookGazetteInkNote:
      'Medium ink: pale newsprint, bands in the colour of the evening. The cover is a front page.',
    bookRisoInkNote:
      'Medium to heavy ink (solid areas): two inks only, the blue and the colour of the evening. If that colour is light, the disc is no longer overprinted on the blue. A version without transparency is made for the printer.',
    bookTitle: 'Title',
    bookSubtitle: 'Subtitle',
    bookSubtitleHint: 'Left empty: the date of the evening.',
    bookPhotosLegend: 'Photos',
    bookSelectionAll: (count: number) => `Every photo (${t.number(count)})`,
    bookSelectionAllTooMany: (max: number) =>
      `More than ${t.number(max)} photos: choose a selection.`,
    bookSelectionBest: 'A selection',
    bookSelectionBestHint:
      'The starred photos, at least one per photographer, then the most liked, spread across the evening.',
    bookLengthLegend: 'Length of the selection',
    bookLengthNames: {
      short: 'Short',
      medium: 'Medium',
      long: 'Long',
    },
    bookLengthChip: (name: string, photos: number) => `${name} · ${t.number(photos)} photos`,
    bookCoverKindLegend: 'Cover design',
    bookCoverKinds: {
      auto: 'The style’s own',
      plain: 'Plain',
      photoFull: 'Full-page photo',
      cloth: 'Cloth and label',
      masthead: 'Newspaper front page',
      typeBig: 'Giant title',
      cahier: 'Notebook cover',
      roll: 'Film roll leader',
    },
    bookOpenerKindLegend: 'Chapter openers',
    bookOpenerKinds: {
      auto: 'The style’s own',
      hour: 'Giant hour',
      contact: 'Strip of thumbnails',
      bandeau: 'Newspaper banner',
      glassine: 'Tracing paper',
      tab: 'Colour tab',
      flat: 'Flat colour',
    },
    bookOptionsLegend: 'Contents',
    bookShowAuthors: 'First names',
    bookShowAuthorsHint: 'Under the photos, under the guest book words and on the thank-you page.',
    bookShowCaptions: 'Captions',
    bookGuestbook: 'Guest book words',
    bookGuestbookHint: (count: number, max: number) =>
      `${t.count(count, { one: '1 written message', other: `${t.number(count)} written messages` })}.${count > max ? ` The first ${t.number(max)} will go in the book.` : ''} Voice messages do not go in the book.`,
    bookTimeline: 'The curve of the evening',
    bookTimelineHint:
      'One more page: the photos received every quarter of an hour, with the peak of the night.',
    bookHourFooter: 'The time at the foot of the pages',
    bookHourFooterHint:
      'The time of the first photo of each page of photos, small, at the foot of the page.',
    bookMissions: 'A chapter for each mission',
    bookMissionsHint:
      'For each mission answered at least 3 times: a double page, the most loved answer on the opening and the answers as a contact sheet. No effect when there are none.',
    bookEndpapersLegend: 'Endpapers',
    bookEndpapers: {
      none: 'None',
      colour: 'Flat colour',
      pattern: 'Marbled paper',
      mosaic: 'Mosaic of the evening',
    },
    bookEndpapersHint:
      'Two pages at the start and two at the end of the book, like the sheet glued inside the cover. The marbled paper is generated for your evening; the mosaic gathers the photos of the book.',
    bookGuestbookObjectLegend: 'How the words are set',
    bookGuestbookObjects: {
      auto: 'Style default',
      postcards: 'Postcards',
      letters: 'Letter paper',
      columns: 'Columns',
      cards: 'Index cards',
      pencil: 'Pencil',
      back: 'Back of a print',
    },
    bookPrintVersion: 'Printer version',
    bookPrintVersionHint: 'Two extra files, with bleed, to send to an online printer.',
    bookPrintPresetLegend: 'Printer preset',
    bookPrintPresets: {
      standard: 'EventSlide standard',
      glued: 'Glued binding',
      layflat: 'Layflat',
      noBleed: 'Bleed added by the printer',
    },
    bookPrintPresetHints: {
      standard: 'The usual file: 3 mm of bleed, a two-page cover, no spine.',
      glued: 'Cover as one sheet with a spine worked out from the page count, 3 mm of bleed.',
      layflat:
        'A book that opens flat: cover as one sheet with a spine, double pages kept in one piece.',
      noBleed: 'No bleed: the printer adds it. Two-page cover.',
    },
    bookRetouch: 'Automatic retouch',
    bookRetouchHint:
      'Lifts dark photos a little in the PDFs and lightly sharpens the printer version. The preview beside the form is not retouched.',
    bookFormNote: 'Only published photos are included.',
    bookCreate: 'Create the book',
    bookRebuild: 'Make the book again',
    bookRecreate: 'Make the book again',
    bookWorking: 'The book is being prepared…',
    bookWorkingDetail: (style: string, target: number | null) =>
      `Style ${style}, ${target === null ? 'every photo' : `about ${t.number(target)} photos`}. You can leave this page.`,
    bookDone: (photos: number, ofAlbum: number | null, pages: number, until: string | null) =>
      `Book ready: ${t.count(pages, { one: `${t.number(pages)} page`, other: `${t.number(pages)} pages` })}, ${t.count(photos, { one: `${t.number(photos)} photo`, other: `${t.number(photos)} photos` })}${ofAlbum === null ? '' : ` (the album now holds ${t.number(ofAlbum)})`}.${until === null ? '' : ` Available until ${until}.`}`,
    bookDownload: 'Download the book',
    bookDownloadMeta: (size: string) => `PDF · ${size}`,
    bookDownloadPrintInterior: 'The pages, for the printer',
    bookDownloadPrintCover: 'The cover, for the printer',
    bookPrintSkippedTooManyPages: (pages: number, max: number) =>
      `Printer version not made: the book has ${t.number(pages)} pages and printers accept ${t.number(max)} at most. Choose a shorter selection and make the book again.`,
    bookPrintSkippedTooLarge:
      'Printer version not made: its files are too large. Choose a shorter selection and make the book again.',
    bookHelpLink: 'How to get it printed?',
    bookHelpIntro: 'The printer version is two files made from the same book.',
    bookHelpStep1:
      'Pick an online printer that accepts a PDF for a square 21 × 21 cm hardcover book.',
    bookHelpStep2:
      'Send the interior and the cover. The cover file holds two pages (the back, then the front) or, with the “Glued binding” and “Layflat” presets, one sheet with the spine.',
    bookHelpStep3:
      'With the “EventSlide standard” and “Bleed added by the printer” presets, compose the spine with the printer’s own tool. Either way, order a test copy first.',
    bookDelete: 'Delete the book',
    bookDeleteTitle: 'Delete the book?',
    bookDeleteHint:
      'The file is erased from the server. You can make another one, up to three a day.',
    bookStale:
      'The book was withdrawn because some content was removed or a caption changed. Recreate it: your choices are kept.',
    bookReadyTitle: (style: string) => `Book ready, in the ${style} style`,
    bookReadyMade: (
      version: number,
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
    ) => {
      const when =
        kind === 'today'
          ? `today at ${time}`
          : kind === 'yesterday'
            ? `yesterday at ${time}`
            : `on ${day} at ${time}`
      return version > 0 ? `Version ${t.number(version)}, made ${when}.` : `Made ${when}.`
    },
    bookReadyContents: (pages: number, photos: number, ofAlbum: number | null) =>
      `${t.count(pages, { one: `${t.number(pages)} page`, other: `${t.number(pages)} pages` })}, ${t.count(photos, { one: `${t.number(photos)} photo`, other: `${t.number(photos)} photos` })}${ofAlbum === null ? '' : ` (the album now holds ${t.number(ofAlbum)})`}.`,
    bookReadyUntil: (until: string) => `Download it before ${until}.`,
    bookOutdated: 'This PDF is out of date.',
    bookOutdatedStyle: (style: string) => `You have moved to the ${style} style since.`,
    bookOutdatedSettings: 'You have changed settings since.',
    bookOutdatedPages: 'You have changed pages since.',
    bookOutdatedPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo has been published since.`,
        other: `${t.number(count)} photos have been published since.`,
      }),
    bookOutdatedHandPages: 'It holds the pages you had edited by hand.',
    bookOutdatedMessages: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} guest book message has arrived since.`,
        other: `${t.number(count)} guest book messages have arrived since.`,
      }),
    bookValidatedStyle: (style: string) => `In the ${style} style.`,
    bookFileScreen: 'The book to look at',
    bookFilesOpen: 'Files and printing',
    bookVersionDownload: (version: number) => `Download version ${t.number(version)}`,
    bookMore: 'More actions',
    bookFailed: 'The book could not be made. Try again in a moment.',
    bookFailedTooLarge: 'The album is too large for a single book.',
    // Spec 08, step 2: the highlight video.
    reelTitle: 'Highlight video',
    reelHint: 'A slideshow video of your favourites, oldest first.',
    reelCreate: 'Create the video',
    reelRedo: 'Create it again',
    reelQueued: 'The video is waiting for its turn…',
    reelRunning: 'The video is being made, this can take a few minutes…',
    reelFailed: 'The video could not be made.',
    reelStale: 'Your favourites have changed: this video is out of date. Create it again.',
    reelDownload: 'Download the video (MP4)',
    reelPlayer: 'Preview of the highlight video',
    reelAsked: 'The video has been started.',
    reelReady: (count: number) => `Video ready, ${t.number(count)} photos.`,
    shareLinkUrl: 'Link address',
    shareLinkCopy: 'Copy the link',
    shareLinkCopied: 'Link copied.',
    // Navigation pass, batch C: a copy that failed, and the link that is never shown again.
    shareLinkCopyFailed:
      'Copying failed. The address is selected: copy it with Ctrl+C (or by long-pressing on a phone).',
    shareLinkLeaveWarning:
      'This address will never be shown again and you have not copied it. Leave the page anyway?',
    shareLinkRevoke: 'Switch off the link',
    shareLinkRevokeTitle: 'Switch off this link?',
    shareLinkRevokeHint:
      'Nobody will be able to open the album with this link any more, even with the password. You can make a new one.',
    shareLinkRevoked: 'The link has been switched off.',

    /* ---- The host's own photograph of their venue (ADR 0010, decision 8). ---- */
    venuePhoto: 'Photo of your venue',
    venuePhotoHint:
      'Replaces the ambiance’s photo behind your guests’ screen and the room’s. It is resized and stripped of its metadata, GPS position included, then veiled so the text stays readable.',
    venuePhotoPreviewAlt: 'Preview of your venue photo',
    venuePhotoDefault: 'No photo of your venue: the ambiance shows its default photo.',
    venuePhotoChoose: 'Choose a photo',
    venuePhotoReplace: 'Replace the photo',
    venuePhotoRemove: 'Go back to the default photo',
    venuePhotoBusy: 'Uploading the photo…',
    venuePhotoSaved: 'Your venue photo is saved.',
    venuePhotoRemoved: 'The default photo is back.',
    welcomeMessage: 'Welcome message',
    welcomeMessageHint:
      'A few words shown to your guests when they join the party. Write in your guests’ language: this text is not translated. Anyone with the QR code can read it, so put nothing private in it.',
    welcomeMessagePlaceholder: 'Welcome! Take photos, we will see them on the screen in the room.',
    welcomeMessageClear: 'Clear the message',
    welcomeMessageCount: (count, max) => `${count} / ${max}`,
    logo: 'Event logo',
    logoHint:
      'A PNG with a transparent background works best (PNG, JPEG or WebP). It appears on your guests’ page, on the room’s screen, on the invitation and in the centre of the printed QR code, never on the photos.',
    logoPreviewAlt: 'Preview of the event logo',
    logoNone: 'No logo yet.',
    logoChoose: 'Choose a logo',
    logoReplace: 'Replace the logo',
    logoRemove: 'Remove the logo',
    logoBusy: 'Uploading the logo…',
    logoSaved: 'The logo is saved.',
    logoRemoved: 'The logo is removed.',
    customAmbianceCreate: 'Create my ambiance (Custom)',
    customAmbianceEdit: 'Edit my ambiance',
    customAmbianceTitle: 'Your custom ambiance',
    customAmbianceCrumb: 'Custom',
    customAmbianceIntro:
      'Choose a light or dark ground, its tint, your accent colour and a typeface. The previews show the real screens with your choices, and nothing is saved until you press Save.',
    customGround: 'Ground',
    customGroundNames: { light: 'Light', dark: 'Dark' },
    customGroundHue: 'Ground tint',
    customGroundHueHint:
      'From 0° to 359°: only the tint is yours to choose; the lightness is fixed so everything stays readable.',
    customAccentHue: 'Accent colour',
    customAccentHueHint:
      'Every hue is allowed, including ones close to the application’s green, yellow or red: the label on the button stays readable on each, and an alert always carries an icon and a word.',
    customFaces: 'Typeface',
    customFacesHint:
      'The fonts and button corners of one of the ambiances, each shown in its own font.',
    customPreview: 'Preview',
    customPreviewHint:
      'An illustration of what your guests and the room will see, with sample photos.',
    customPreviewPhone: 'Your guests’ screen',
    customPreviewWall: 'The room’s screen',
    customPreviewCaption: 'What a lovely evening!',
    customPreviewAuthor: 'Lea',
    customKept: 'Your choice is kept as you left it: change it, then save again.',
    customSaved: 'Your ambiance is saved.',
    customLeaveWarning: 'Your ambiance is not saved. Leave the page?',
  },

  /** The guestbook, host side (spec 01). What guests write is never translated. */
  guestbookHost: {
    title: 'Guestbook',
    anonymous: 'Guest with no name',
    statusPending: 'Waiting',
    statusPublished: 'On screen',
    statusRejected: 'Not kept',
    statusHidden: 'Taken off screen',
    statusRemoved: 'Removed',
    removeFromBook: 'Remove from the guestbook',
    removeFromBookOf: (author: string) => `Remove the message from ${author} from the guestbook`,
    copyId: 'Copy the identifier',
    idCopied: 'Identifier copied.',
    copyFailed: (id: string) => `Could not copy. Identifier: ${id}`,
  },

  /**
   * The voice messages in the host's console and settings (spec 25): the card, the secret, the
   * action that keeps what waits, and the settings section. What a guest says is never here.
   * The interface says "gardé secret" / "kept secret", never the code's word for it. Never "IA",
   * "intelligent" or "transcription" in a sentence of this table.
   */
  guestbookVoiceHost: {
    cardLabel: (author: string, duration: string) => `Voice message from ${author}, ${duration}`,
    duration: (duration: string) => `Length: ${duration}`,
    voiceBadge: 'Voice message',
    processing: 'Processing',
    processingCount: (count: number) =>
      t.count(count, {
        one: '1 voice message being processed',
        other: `${t.number(count)} voice messages being processed`,
      }),
    sealedCard: 'Kept secret until the end of the evening',
    sealedCardReveal: 'Kept secret until the evening is revealed',
    sealedUntil: (time: string) => `Kept secret until ${time}`,
    sealedUntilOrReveal: (time: string) =>
      `Kept secret until ${time}, or until the evening is revealed if that comes first`,
    notListened: 'You have not listened to this message',
    cannotHide: 'A voice message cannot be hidden: it is never on the screen.',
    keepPending: (count: number) =>
      t.count(count, {
        one: 'Keep the waiting voice message',
        other: `Keep the ${t.number(count)} waiting voice messages`,
      }),
    keepConfirm: 'You have not listened to all of these voice messages. Keep them in the album?',
    keepConfirmLabel: 'Keep them',
    kept: (count: number) =>
      t.count(count, {
        one: '1 voice message kept.',
        other: `${t.number(count)} voice messages kept.`,
      }),
    settingsEnabled: 'Voice messages',
    settingsEnabledHint:
      'Turning voice messages on during the evening makes every guest read the notice again before their next message: better to turn them on beforehand.',
    settingsSealed: 'Keep voice messages secret until the end of the evening',
    settingsSealedReveal: 'Keep voice messages secret until the reveal',
    settingsSealedHint:
      'You will not be able to listen before then. You can still decide to keep or refuse them.',
    settingsSealedRevealHint:
      'On a develop-later evening they open when you reveal the evening, or when it ends. You will not be able to listen before then.',
    settingsSealedRevealMore: 'You can still decide to keep or decline them.',
    openNow: 'Open now',
    openConfirmTitle: 'Open the voice messages?',
    openConfirmBody: 'You will be able to listen to them right away. This cannot be undone.',
    opened: 'The voice messages are open.',
    insecure: 'This address is not secure: your guests will not be able to record',
  },

  /* ---- Added by spec 31: signing up for an account by oneself. ---- */
  signup: {
    title: 'Create an account',
    intro: 'An address, your name, and a confirmation link waits in your inbox.',
    clientName: 'Your name or your club’s',
    clientNameHint: 'For example “Léa and Hugo” or “The Nimble Feet Club”. 80 characters at most.',
    clientNameMissing: 'Enter your name or your club’s.',
    note: 'What is the occasion?',
    noteHint:
      'A few words about your event. 300 characters at most. Do not write anything sensitive (health, religion…): this text is only used to open your account.',
    eventDate: 'Date of the event',
    eventDateOutOfRange: 'Enter a date between yesterday and two years from now.',
    submit: 'Create my account',
    notice:
      'Your address is only used to write to you about this account. The request is erased 60 days after it was sent at the latest.',
    unavailable: 'Sign-up is not open on this server.',
    haveAccount: 'Already have an account?',
    loginPrompt: 'No account yet?',
    loginLink: 'Create an account',
    sentTitle: 'Check your inbox',
    sent: 'A link to confirm your address is waiting for you (valid for 24 h). Nothing there? Check your spam.',
    busyTitle: 'A lot of requests today',
    busy: 'A lot of requests today, please come back tomorrow.',
    confirmTitle: 'Confirm your address',
    confirmIntro: (email: string) =>
      `You are signing up with ${email}. Press the button to confirm this address.`,
    confirmSubmit: 'Confirm my address',
    confirmPasswordIntro: (email: string) =>
      `You are signing up with ${email}. Choose your name and a password: when you submit, your address is confirmed and your account opens right away.`,
    confirmPasswordSubmit: 'Confirm and open my account',
    confirmByMail: 'I would rather get a link by e-mail',
    heldBeforeConfirm:
      'I check accounts by hand for now: after you confirm, I will write to you as soon as your space is open.',
    welcomeToast: 'Your account is open. Welcome!',
    signInTitle: 'Your account is open',
    signInDone: 'Your account is open: sign in with the password you just chose.',
    reviewTitle: 'Address confirmed',
    reviewDone:
      'Thank you, your address is confirmed. I check every account by hand, usually within the day. You will get an e-mail with the link to choose your password.',
    mailTitle: 'Your space is open',
    mailDone:
      'Your space is open: an e-mail with the link to get in is on its way to your inbox. Nothing there? Check your spam.',
    pendingTitle: 'Address confirmed',
    pendingDone:
      'Your address is confirmed. I will open your account as soon as I can; you will then get an e-mail with the link to choose your password. If you typed one, it was not kept.',
    spentTitle: 'This link has already been used',
    spent:
      'This link has already been used. If your account is open, sign in; otherwise you will get an e-mail as soon as it is ready.',
    invalidTitle: 'This link is not valid',
    invalid:
      'It may be incomplete: open it again from the e-mail. Otherwise, start the sign-up again to get a new one.',
    expiredTitle: 'This link has expired',
    expired: 'A confirmation link is valid for 24 h. Start the sign-up again to get a new one.',
    restart: 'Start the sign-up again',
  },
  auth: {
    title: 'Sign in',
    email: 'Email address',
    password: 'Password',
    submit: 'Sign in',
    // The sign-in form refuses an empty box itself, before asking the server.
    credentialsMissing: 'Enter your email address and your password.',
    logout: 'Sign out',
    changePassword: 'Change your password',
    currentPassword: 'Current password',
    newPassword: 'New password',
    newPasswordHint: (min: number) => `At least ${min} characters. A phrase is safer than a word.`,
    confirmPassword: 'Confirm the new password',

    changePasswordIntro: 'Choose a password you do not use anywhere else.',
    passwordSaved: 'Password saved.',
    passwordIncorrect: 'Wrong password.',
    deleteAccount: 'Delete my account',
    deleteAccountIntro:
      'Deleting your account erases your address, your password and your access. Any events you still own must first be deleted or handed to someone else. For a few days at most, sessions that are already open remain, and the audit log keeps anonymous lines: an identifier that no longer points to anyone, with neither your name nor your address. This cannot be undone.',
    deleteAccountConfirm: 'Enter your password to confirm.',
    deleteAccountSubmit: 'Permanently delete my account',
    deleteAccountDone: 'Your account has been deleted.',
    deleteAccountCode: 'Code from your authenticator app',
    deleteAccountCodeHint: 'Only if you turned on a second factor; otherwise leave it empty.',
    deleteAccountHoldsEvents:
      'You still own at least one event. Delete it or hand it to someone else, then try again. Need help? Contact the site operator.',
    deleteAccountHoldsMedia:
      'You uploaded photos or videos to an event, so your account cannot be deleted on your own. Contact the site operator.',
    deleteAccountHoldsReviews:
      'You moderated photos, so your account cannot be deleted on your own. Contact the site operator.',
    deleteAccountLastOwner:
      'You are the only owner of your space, which still has members or events. Add another owner, or contact the site operator.',

    /* ---- Added by G2-13: the second factor. ---- */
    secondFactorTitle: 'Two-step verification',
    secondFactorIntro: 'Enter the six-digit code your authenticator app is showing.',
    secondFactorCode: 'Six-digit code',
    secondFactorSubmit: 'Verify',
    secondFactorRecoveryToggle: 'Use a recovery code',
    secondFactorAppToggle: 'Use the code from the app',
    secondFactorRecoveryIntro:
      'Enter one of the recovery codes you were given when you switched this on. Each works once.',
    recoveryCode: 'Recovery code',
    secondFactorRestart: 'Start again with your password',
    securityTitle: 'Account security',
    /** The account menu's entry and the page's title: the page also holds the e-mail switches (spec 32). */
    securityMenu: 'Security and e-mails',
    mailPreferences: {
      title: 'E-mails',
      legend: 'E-mail me about',
      intro:
        'The e-mails this server writes to you about your events. They carry figures and your own words only, never a guest’s name, diet or message.',
      rsvpLabel: 'Guests’ replies',
      rsvpHint:
        'The reminder before the deadline, the summary once replies are closed and the “full” notice when every place is taken. The daily summary is ticked event by event, on the replies page.',
      eventLabel: 'Life of your events',
      eventHint:
        'An archive, a photo book or a film that is ready, the end of an event with its figures, the wall about to close within a day, an invitation accepted.',
      always:
        'Whatever you tick here, you always receive the security e-mails of your account (password, two-step verification, account switched off or deleted) and the warning before the replies are erased.',
      saving: 'Saving…',
      failed: 'The choice could not be saved. Try again in a moment.',
      loadFailed: 'Your e-mail choices could not be read.',
      retry: 'Try again',
    },
    securityNothingToSet: 'There is nothing to set on this page for your account.',
    securityUnavailable:
      'This server has no encryption key for two-step verification. Ask its administrator to set one.',
    setupIntro:
      'An authenticator app (Aegis, 1Password, Google Authenticator…) makes a six-digit code that is added to your password.',
    setupStart: 'Switch on verification',
    setupScan: 'Scan this QR code with your app. With no camera, type the key in by hand.',
    setupQrLabel: 'Setup QR code',
    setupKeyLabel: 'Setup key',
    setupConfirm: 'Confirm',
    recoveryCodesTitle: 'Recovery codes',
    recoveryCodesIntro:
      'If you lose your phone, each of these ten codes lets you in once. Write them down now: they will not be shown again.',
    recoveryCodesCopy: 'Copy the codes',
    recoveryCodesCopied: 'Codes copied.',
    recoveryCodesCopyFailed:
      'Copying is not possible here: select the codes and copy them yourself.',
    recoveryCodesSaved: 'I have written them down',
    securityEnabled: 'Two-step verification is on for this account.',
    securityManageIntro:
      'To renew your recovery codes or switch verification off, confirm who you are first.',
    stepUpSubmit: 'Confirm it is me',
    stepUpDone: 'Identity confirmed for five minutes.',
    recoveryCodesRegenerate: 'Make new recovery codes',
    secondFactorDisable: 'Switch verification off',
    secondFactorDisabled: 'Two-step verification switched off.',

    /* ---- Added by G2-10: the invitation page, the reset by e-mail and the account menu. ---- */
    invitationTitle: 'Invitation',
    invitationToCohost: (name: string) => `You have been invited as a co-organiser of “${name}”.`,
    invitationToModerate: (name: string) =>
      `You have been invited to moderate the event “${name}”.`,
    invitationToOwn: (name: string) =>
      `You have been invited to create and manage the events of “${name}”.`,
    invitationToJoin: (name: string) => `You have been invited to join the team of “${name}”.`,
    invitationExpires: (when: string) => `Valid until ${when}.`,
    invitationChoose:
      'Choose your name and a password: your account is created when you submit this form.',
    invitationName: 'Your name',
    invitationNameHint: 'It appears in the list of people who have access.',
    invitationConfirmPassword: 'Confirm the password',
    invitationSubmit: 'Create my account and accept',
    invitationAccepted: 'Invitation accepted.',
    invitationHaveAccount: 'Already have an account?',
    invitationSignedInAs: (email: string) => `You are signed in as ${email}.`,
    invitationAcceptAs: 'Accept with this account',
    invitationUseAnother: 'Use another account',
    /* ---- Added by G2-20: the terms of use an invitation's acceptance agrees to. ---- */
    invitationAcceptTerms: (version: string) =>
      `I accept the terms of use (version ${version}), including the data processing clauses.`,
    invitationReadTerms: 'Read the terms of use',
    deadLinkTitle: 'This link is not valid',
    forgotLink: 'Forgot your password?',
    forgotTitle: 'Forgot your password',
    forgotIntro:
      'Enter the e-mail address of your account. If an account uses it, you will receive a link to choose a new password.',
    forgotSubmit: 'Send the link',
    forgotSentTitle: 'Check your inbox',
    forgotSent:
      'If an account uses this address, a message with a link has just been sent. The link is valid for one hour and works once.',
    forgotUnavailable:
      'This server cannot send e-mail, so passwords cannot be reset here this way. Ask whoever runs it.',
    backToLogin: 'Back to sign-in',
    resetTitle: 'New password',
    resetIntro:
      'Choose a password you do not use anywhere else. You will be signed out on all your devices.',
    resetSubmit: 'Change the password',
    resetDoneTitle: 'Password changed',
    resetDone: 'All your sessions were closed. Sign in with your new password.',
    resetAskAgain: 'Ask for a new link',
    accountMenu: 'Account',
    accountSignedInAs: (email: string) => `Signed in as ${email}`,
    logoutEverywhere: 'Sign out everywhere',
    logoutEverywhereTitle: 'Sign out everywhere?',
    logoutEverywhereHint:
      'Your session will be closed on every device, this one included, and you will have to sign in again. Useful if you lost a device or used a shared computer.',

    /* ---- Navigation pass, batch D: accounts and sign-in. ---- */
    alreadySignedIn: 'You are already signed in. Redirecting…',
    forgotNoMail:
      'Forgotten your password? This server sends no e-mail: ask whoever runs it to reset it for you.',
    changePasswordForced:
      'Your password was chosen for you: replace it before going further. You will then return to where you were going.',
    menuMustChange: 'Change your password first: the rest of your space stays closed until then.',
    securityBack: 'Back',
    secondFactorEnabled: 'Two-step verification turned on.',
    recoveryCodesLeaveTitle: 'Leave without writing down your codes?',
    recoveryCodesLeaveHint:
      'These codes are shown only once: if you leave this page you can no longer read them. Getting new ones means confirming your identity again.',
    recoveryCodesLeaveStay: 'Stay and write them down',
    recoveryCodesLeaveGo: 'Leave anyway',
    deadInvitationSignIn: 'If you have already accepted it, your account exists: sign in.',
    deadInvitationSignedIn:
      'You are already signed in: if you accepted it with this account, your events are there.',
  },

  mobileModeration: {
    title: 'Moderation on a phone',
    // Navigation pass, batch C: the way to the other console.
    openConsole: 'Full version, for a computer',
    intro: 'Swipe the photo right to publish, left to reject.',
    releaseToPublish: 'Release to publish',
    releaseToReject: 'Release to reject',
    nowDeciding: (photo: string) => `Photo to moderate. ${photo}`,
    undoLast: 'Undo the last decision',
    undoUnavailable: 'Only publishing can be undone.',

    /* ---- Moderation traps pass (MOD-2). Keep additions inside this block. ---- */
    onScreenTitle: 'Latest photos on the screen',
    onScreenHint: 'Tap “Remove” under a photo to take it off the screen.',
    onScreenEmpty: 'Nothing on the screen right now.',
  },
  gallery: {
    title: 'Shared album',
    opening: 'Opening the album…',
    unavailableTitle: 'This link is no longer available',
    unavailableHint:
      'It may have expired or been switched off. Ask the person who sent it to you for a new one.',
    lockedTitle: 'Protected album',
    lockedHint: 'Enter the password you were given with the link.',
    passwordLabel: 'Password',
    unlock: 'Open the album',
    photoCount: (count: number) =>
      t.count(count, { one: `${t.number(count)} photo`, other: `${t.number(count)} photos` }),
    availableUntil: (date: string) => `Available until ${date}`,
    privacyNote: 'Photos download at full resolution, without their location data.',
    downloadAll: 'Download everything (.zip)',
    downloadBusy: (seconds: number | null) =>
      seconds === null
        ? 'Too many downloads of this album are already running. Try again in a moment.'
        : `Too many downloads of this album are already running. ${t.count(seconds, {
            one: `Try again in ${t.number(seconds)} second.`,
            other: `Try again in ${t.number(seconds)} seconds.`,
          })}`,
    downloadNotReady: (seconds: number | null) =>
      seconds === null
        ? 'The server is very busy at the moment. Try again in a moment.'
        : `The server is very busy at the moment. ${t.count(seconds, {
            one: `Try again in ${t.number(seconds)} second.`,
            other: `Try again in ${t.number(seconds)} seconds.`,
          })}`,
    downloadFailed: 'The download could not start. Reload the page, then try again.',
    download: 'Download the original',
    downloadClip: 'Download the video',
    openPhoto: (position: number) => `Enlarge photo ${t.number(position)}`,
    photoAlt: (position: number) => `Photo ${t.number(position)} of the album`,
    clipBadge: 'Video',
    empty: 'No photo has been published in this album yet.',
    loadMore: 'Show more photos',
    previousPhoto: 'Previous photo',
    nextPhoto: 'Next photo',
    viewerTitle: (position: number, total: number) =>
      `Photo ${t.number(position)} of ${t.number(total)}`,
  },
  about: {
    sourceCode: 'Source code (AGPL-3.0)',
    opensInNewTab: 'opens a new tab',
    aboutLink: 'About',
    /* Navigation pass, batch A: a way back from the page. */
    back: 'Back',
    home: 'Home',

    title: 'About EventSlide',
    intro:
      'EventSlide is free software: you can read, modify and redistribute its source code under the terms of its licence.',
    versionLabel: 'Version',
    licenseLabel: 'Licence',
    sourceLabel: 'Source code',
    sourceNote: 'This link leads to the source code of the version shown above.',
    noticesLabel: 'Third-party licences',
    noticesLink: 'Notices of the bundled libraries',
    noticesNote: 'The licence texts of the free libraries this application contains.',

    supportLink: 'Support the project',
    supportTitle: 'The project runs on donations',
    supportIntro: 'EventSlide is free software, at no charge and without ads.',
    supportNoCounterpart: 'A donation unlocks nothing: same service for everyone.',
    budgetLink: 'See the public budget',
    supportDismiss: 'Hide this message',

    termsLink: 'Terms of use',
    privacyLink: 'Privacy policy',
    legalNoticeLink: 'Legal notice',
    helpLink: 'Help',
    reportLink: 'Report content',
    operatorTitle: 'Who runs this instance',
    operatorNameLabel: 'Operator',
    operatorContactLabel: 'Contact',
    operatorHostedBy: 'Hosted by',
  },
  clientSpace: {
    bannerLabel: 'Your account’s limits',
    warningTitle: 'You are close to a limit of your account',
    reachedTitle: 'A limit of your account has been reached',
    eventsMeter: (used: number, max: number) => `Events: ${used} of ${max}`,
    eventsPerPeriodMeter: (used: number, max: number) =>
      `Events created this period: ${used} of ${max}`,
    storageMeter: (used: string, max: string) => `Storage: ${used} of ${max}`,
    liveNotAllowed: 'Opening new events is paused on your account.',
    contactHint: 'To lift a limit, contact your operator.',
    contactAction: 'Contact the operator',
    suspendedTitle: 'Your account is suspended',
    suspendedBody:
      'While the suspension lasts, you cannot create, open or edit an event, the photos can no longer be viewed and the public no longer sees your screens. If an end of service is announced, each event page lets you download its album.',
    spaceLink: 'Client space',
    spaceTitle: 'Client space',
    limitsTitle: 'Limits and usage',
    noLimits: 'Your operator has not set any limit on your account.',
    // Navigation pass, batch C: an account that belongs to no client.
    noClient: 'Your account does not belong to any client.',
    noClientHint:
      'So there is no limit or usage to read here. Your events are on the page that lists them.',
    roleOwner: 'Owner',
    roleMember: 'Member',
    pendingTitle: 'Waiting for your approval',
    pendingHint:
      'Your operator has invited these people to your account. They only get in with an owner’s approval.',
    pendingEmpty: 'Nothing is waiting for your approval.',
    pendingValidUntil: (date: string) => `Valid until ${date}`,
    approve: 'Approve',
    approved: 'Invitation approved.',
    auditTitle: 'Activity log',
    auditHint:
      'Everything your operator, the system or your team did on your account, newest first.',
    auditEmpty: 'No action has been recorded yet.',
    auditMore: 'Show older actions',
    actorOperator: 'Operator',
    actorMember: 'Your team',
    actorSystem: 'System',
    actorIntegration: 'Integration',
    actionCeilingsChanged: 'Your limits were changed.',
    actionPeriodReset: 'Your period was renewed.',
    actionInvitationIssued: 'An invitation was issued.',
    actionInvitationIssuedPending: 'An invitation was issued; it is waiting for your approval.',
    actionInvitationApproved: 'An invitation was approved.',
    actionResetRequested: 'A password reset was requested for a member.',
    actionResetApproved: 'A password reset was approved.',
    actionResetMailed: 'A reset link was sent to the member.',
    actionResetShown: 'A reset link was handed to the operator.',
    actionTermsAccepted: 'A person accepted the terms of use.',
    actions: {
      'client.created': 'Your space was opened.',
      'client.renamed': 'Your space was renamed.',
      'client.suspended': 'Your space was suspended.',
      'client.resumed': 'The suspension of your space was lifted.',
      'client.offboarded': 'The end of the engagement was started: the albums will be purged.',
      'client.finalized': 'The space was deleted at the end of the engagement.',
      'client.erased': 'The space was deleted by the operator.',
      'account.disabled': 'A member’s account was disabled.',
      'account.enabled': 'A member’s account was enabled again.',
      'account.deleted': 'A member’s account was deleted.',
      'event.memberRoleChanged': 'The role of a member of an event was changed.',
      'event.memberRemoved': 'A member left an event or was removed from it.',
      'event.revealed': 'The photos of an evening were revealed.',
      'event.voiceOpened': 'Listening to the voice messages of an event was opened.',
      'event.voicesKept': 'Waiting voice messages were kept.',
      'event.shareLinkRevoked': 'The album link of an event was withdrawn.',
      'event.albumMailed': 'Sending the album link to the guests was requested.',
      'event.guestInviteSaved': 'The invitation of an event was saved.',
      'event.guestInviteEnabled': 'The invitation link of an event was switched on.',
      'event.guestInviteDisabled': 'The invitation link of an event was switched off.',
      'event.guestInviteRotated': 'The invitation link of an event was replaced.',
      'event.guestMailsSwitched': 'The setting for e-mails to the guests was changed.',
      'event.guestInviteCancelled': 'A party was cancelled.',
      'event.guestInviteRestored': 'A cancelled party was reinstated.',
      'event.menuSaved': 'The menu of an event was saved.',
      'event.dateSaved': 'The date of an event was saved.',
      'event.rsvpFormSaved': 'The reply settings of an event were saved.',
      'event.rsvpsClosed': 'Replies to an invitation were closed.',
      'event.rsvpsReopened': 'Replies to an invitation were reopened.',
      'event.rsvpHostAdded': 'A reply was entered by hand.',
      'event.rsvpHostEdited': 'A reply was changed by hand.',
      'event.rsvpHostDeleted': 'A reply was deleted.',
      'event.rsvpsExported': 'The list of replies was downloaded.',
      'event.householdsImported': 'A list of households was imported.',
      'event.householdDeleted': 'A household was deleted.',
      'event.householdTokenRotated': 'A household’s link was replaced.',
    },
    actionOther: 'An action was recorded.',
    liveWindowEnd: (date: string) => `The event ends on ${date}.`,
  },

  /* ---- Spec 32, A8: the operator’s page of announcements to the hosts (`/admin/site/announcements`). ---- */
  siteAnnouncements: {
    nav: 'Announcements',
    title: 'Announcements to hosts',
    hint: 'A change of terms, of a sub-processor, the end of the service: write it here and it goes to every owner of a space, once per address. You write in the language of your choice: nothing is translated.',
    subject: 'Subject',
    subjectHint: 'One line, 150 characters at most.',
    text: 'Message',
    textHint: '5000 characters at most. Line breaks are kept.',
    link: 'Link (optional)',
    linkHint: 'An https:// address, the only link in the message.',
    preview: 'Preview',
    previewEmpty: 'Write a subject and a message to see the mail.',
    audience: (n: number) =>
      t.count(n, {
        one: `This announcement will go to ${t.number(n)} account (the active owners of at least one space).`,
        other: `This announcement will go to ${t.number(n)} accounts (the active owners of at least one space).`,
      }),
    send: 'Send the announcement',
    confirmTitle: 'Send this announcement?',
    confirmBody: (n: number) =>
      t.count(n, {
        one: `It goes to ${t.number(n)} account, in batches and within the day’s mail limit, and cannot be recalled.`,
        other: `It goes to ${t.number(n)} accounts, in batches and within the day’s mail limit, and cannot be recalled.`,
      }),
    sent: (n: number) =>
      t.count(n, {
        one: `Announcement saved: it goes to ${t.number(n)} account.`,
        other: `Announcement saved: it goes to ${t.number(n)} accounts.`,
      }),
    past: 'Announcements sent',
    pastCaption: 'Announcements to hosts and how far they have gone',
    refresh: 'Refresh',
    loading: 'Loading announcements',
    none: 'No announcement yet.',
    colSubject: 'Subject',
    colWritten: 'Written on',
    colProgress: 'Progress',
    going: (sent: number, owed: number) =>
      t.count(owed, {
        one: `In progress: ${t.number(sent)} of ${t.number(owed)} sent`,
        other: `In progress: ${t.number(sent)} of ${t.number(owed)} sent`,
      }),
    done: (n: number, date: string) =>
      t.count(n, {
        one: `Finished on ${date}: ${t.number(n)} sent`,
        other: `Finished on ${date}: ${t.number(n)} sent`,
      }),
  },

  /**
   * The "Create your wall" line at the foot of the shared album, the invitation and the feed of the evening's photos:
   * a guest who liked the evening may open a wall of their own. Never on the wall, the upload page or the join screen.
   */
  signupInvite: {
    /** The shared album and the feed: a wall like this one exists. */
    line: 'A photo wall like this one for your party?',
    /** The invitation: no wall exists yet. */
    lineInvitation: 'A party coming up? Start your own photo wall.',
    action: 'Create mine',
  },

  siteSignups: {
    nav: 'Signups',
    navPending: (count: number) => `Signups (${count})`,
    title: 'Signups',
    hintOpen:
      'Accounts open by themselves as soon as the person has confirmed their address. These are the ones from the last 30 days.',
    hintReview:
      'Each person has confirmed their address. Nothing opens before you approve it, and a request left unanswered disappears after 30 days.',
    tabsLabel: 'Signup requests',
    tabOpened: 'Accounts opened',
    tabPending: 'To approve',
    tabProcessed: 'Handled',
    openedHeading: 'Accounts opened in the last 30 days',
    heldHeading: 'Held requests',
    heldHint:
      'There was not enough disk space to open these accounts on their own: it is up to you to approve or refuse them.',
    processedHint: 'Refused requests, kept for 30 days.',
    emptyOpened: 'No account opened in the last 30 days.',
    emptyPending: 'No request to approve.',
    emptyProcessed: 'No refused request.',
    /** The operator's card: where the requests come from (anonymous counters). */
    originsTitle: 'Where requests come from',
    originsHint:
      'Anonymous counters, with no address or event, kept beyond the 60 days the requests are kept.',
    originColumn: 'Origin',
    requestsColumn: 'Requests',
    openedAccountsColumn: 'Accounts opened',
    last30Column: 'Last 30 days',
    allTimeColumn: 'Since the start',
    originGallery: 'Shared album',
    originInvitation: 'Invitation',
    originFeed: 'Photos of the evening',
    originDirect: 'Direct',
    originsError: 'The counters could not be read.',
    originsRetry: 'Try again',
    /** The operator's list: the pages of the showcase site the requests start from. */
    pagesTitle: 'Site pages the requests come from',
    pagesHint:
      'The twenty busiest pages of the site, ranked by requests over the last 30 days. Anonymous counters, with no address or event.',
    pageColumn: 'Site page',
    pagesEmpty: 'No request has come from a page of the site yet.',
    pagesError: 'The pages could not be read.',
    pagesRetry: 'Try again',
    tableLabel: 'Signup requests',
    emailColumn: 'Address',
    spaceColumn: 'Space',
    occasionColumn: 'Occasion',
    eventDateColumn: 'Event date',
    languageColumn: 'Language',
    confirmedColumn: 'Confirmed on',
    openedColumn: 'Opened on',
    decidedColumn: 'Refused on',
    actionsColumn: 'Actions',
    none: '—',
    existingAccount: 'Existing account',
    clientLink: 'Client page',
    approve: 'Approve',
    refuse: 'Refuse',
    approveTitle: (name: string) => `Approve the signup of “${name}”`,
    approveIntro:
      'The client opens with the limits below, prefilled with the instance’s own, and the invitation goes to the person’s address.',
    existingAccountNotice: 'Existing account: the person will have to sign in to accept',
    approveConfirm: 'Approve and send the invitation',
    approvedDone: (name: string) => `Account “${name}” opened, invitation sent.`,
    refuseTitle: (name: string) => `Refuse the signup of “${name}”`,
    refuseBody: 'The request is refused. No reason is kept.',
    notify: 'Let the person know',
    notifyHint: 'A neutral e-mail, with no reason.',
    refuseConfirm: 'Refuse the request',
    refusedDone: 'Request refused.',
    actions: {
      'signup.approved': 'Signup approved, account opened.',
      'signup.opened': 'Signup opened automatically.',
      'signup.refused': 'Signup refused.',
      'signup.expired': 'Signup request expired with no decision.',
      'signup.dailyCeilingReached': 'Daily signup ceiling reached.',
    },
  },

  siteStats: {
    nav: 'Statistics',
    title: 'Statistics',
    subnavLabel: 'Parts of the page',
    firstMeasures: 'First readings, the curve will draw itself in a few minutes.',
    chartSummary: (label: string, min: string, max: string, last: string) =>
      `${label}: minimum ${min}, maximum ${max}, latest ${last}`,
    sections: {
      server: 'Server',
      activity: 'Activity',
      languages: 'Languages',
      evenings: 'Events',
      albums: 'Albums',
      accounts: 'Clients and accounts',
      journey: 'Journey',
    },
    server: {
      title: 'The server',
      intro: 'What the box sees of itself, live. No path, no address: only sizes and durations.',
      health: { ok: 'All is well', watch: 'Keep an eye on it', alert: 'Alert' },
      refreshed: (seconds: number) => `Server read ${seconds}\u00a0s ago · every 10\u00a0s`,
      pause: 'Pause',
      resume: 'Resume',
      paused: 'Paused: the figures no longer update.',
      refreshFailed: 'The refresh failed: the figures shown are not up to date.',
      version: 'Version',
      node: 'Node',
      started: 'App started',
      startedAgo: (since: string) => `${since} ago`,
      machineUp: 'Machine on',
      machineUpSince: (since: string) => `for ${since}`,
      cores: 'Cores',
      daysHours: (days: number, hours: number) => `${days}\u00a0d ${hours}\u00a0h`,
      hoursMinutes: (hours: number, minutes: number) => `${hours}\u00a0h ${minutes}\u00a0min`,
      minutes: (minutes: number) => `${minutes}\u00a0min`,
      unreadable: 'Unreadable',
      disk: {
        title: 'Photo disk',
        free: 'available',
        used: (used: string, total: string) => `${used} used of ${total}`,
        growth: (perDay: string) => `+${perDay}/day`,
        full: (days: number) => `full in about ${days}\u00a0days`,
        noTrend: 'A trend shows after 7 days of readings.',
        trendLabel: 'Space used over 30 days',
      },
      memory: {
        title: 'App memory',
        container: 'in a container',
        process: 'single process',
        of: (limit: string) => `of ${limit}`,
        noLimit: 'no ceiling',
        detail: (heap: string) => `JS heap ${heap}`,
        curveLabel: 'App memory, last 24 hours',
      },
      cpu: {
        title: 'Processor',
        unit: (cores: number) => `load on ${cores}\u00a0cores`,
        averages: (five: string, fifteen: string) => `5\u00a0min ${five} · 15\u00a0min ${fifteen}`,
        curveLabel: 'Processor load, last 24 hours',
      },
      machine: {
        title: 'Machine memory',
        free: (total: string) => `free of ${total}`,
        hint: 'the app, the web server, the system and the disk cache',
      },
      loop: {
        title: 'Responsiveness',
        hint: (max: string) => `Node loop delay (p99) · 24\u00a0h peak ${max}`,
        curveLabel: 'Node loop delay, last 24 hours',
      },
      database: {
        title: 'SQLite database',
        hint: (wal: string) => `WAL journal ${wal}`,
        sameDisk: 'same disk as the photos',
        otherDisk: 'separate disk',
      },
      temp: {
        title: 'Temporary files',
        hint: (total: string) => `of ${total} (counted in the container’s memory)`,
        shared: 'Same disk',
        sharedHint: 'as the photos, no figure of its own',
      },
      errors: {
        title: 'Server errors',
        hint: (last: string | null) =>
          last === null
            ? '5xx responses in 24 h · none'
            : `5xx responses in 24\u00a0h · last ${last}`,
      },
      response: {
        title: 'Response time',
        hint: (p95: string) => `median · p95 ${p95} (uploads excluded)`,
      },
      reserve: {
        title: 'Sign-up reserve',
        allows: (required: string, free: string) => `${required} required, ${free} free`,
        blocks: (required: string, free: string) =>
          `${required} required, ${free} free: sign-ups are held`,
      },
      nowTitle: 'Right now',
      uploads: {
        title: 'Uploads in progress',
        places: (max: number) => `/ ${max} slots`,
        hint: (clips: number, clipPlaces: number) => `clips: ${clips} / ${clipPlaces}`,
      },
      processing: {
        title: 'Photos being processed',
        hint: (waiting: number) => `resizing and thumbnails · waiting: ${waiting}`,
      },
      clips: {
        title: 'Clips converting',
        idle: 'queue empty',
        hint: (queued: number, average: string | null, failed: number) =>
          `waiting: ${queued}${average === null ? '' : ` · ${average} on average`} · failures 24\u00a0h: ${failed}`,
      },
      walls: {
        title: 'Open walls',
        hint: 'screens connected live',
        byEvent: 'Open walls by event',
        screensColumn: 'Screens',
        noClient: 'No client',
      },
      phones: { title: 'Connected phones', hint: 'guest pages open' },
      live: { title: 'Events live', hint: 'open to uploads' },
      servicesTitle: 'Services',
      mails: {
        title: 'Mails today',
        cap: (cap: number) => `/ ${cap}`,
        hint: 'the instance’s daily ceiling',
      },
      push: { title: 'Push notifications', hint: 'subscribed phones' },
      telegram: {
        title: 'Telegram',
        hint: (late: number) => `linked groups · late sends: ${late}`,
      },
      backups: {
        title: 'Backups',
        value: 'watched by the host',
        hint: 'not readable from the app: the host’s Telegram alert covers them',
      },
      memoryChart: {
        title: 'App memory, 24 h',
        hint: 'One reading per quarter hour, the container’s ceiling at the top.',
      },
      loadChart: {
        title: 'Processor load, 24 h',
        hint: 'Load over 1 minute; 4 = four full cores.',
      },
      resetNote:
        'The curves keep 24 h in memory, one reading a minute: they start again from zero when the app restarts.',
    },
    instance: {
      periodNamed: (label: string) => `Period: ${label}.`,
      barTip: (label: string, value: string, share: string | null) =>
        `${label}: ${value}${share === null ? '' : ` (${share})`}`,
      periodLegend: 'Period',
      period: { '7d': '7 days', '30d': '30 days', '90d': '90 days', all: 'Since the start' },
      scope: 'Figures for the whole instance: your own events and rehearsal photos are left out.',
      range: (from: string, to: string) => `From ${from} to ${to}.`,
      rangeAll: (to: string) => `Since the start, up to ${to}.`,
      loadFailed: 'The statistics could not be loaded.',
      notCounted: 'Not counted yet',
      noData: 'Nothing to show for this period.',
      changeUp: (percent: string) => `+${percent} on the period before`,
      changeDown: (percent: string) => `-${percent} on the period before`,
      changeSame: 'steady on the period before',
      changeNew: 'nothing in the period before',
      activity: {
        title: 'Activity',
        intro: 'What the instance received.',
        photos: 'Photos received',
        clips: 'Clips',
        clipsHint: (hours: number, minutes: number) => `${hours} h ${minutes} min of video`,
        guests: 'Guests who came',
        guestsHint: (channel: string) => `${channel} of them through Telegram`,
        senders: 'Guests who send',
        sendersHint: (arrived: number, perSender: string | null) =>
          `${t.count(arrived, { one: `${t.number(arrived)} guest arrived`, other: `${t.number(arrived)} guests arrived` })} in the period${perSender === null ? '' : ` · ${perSender} photos each`}`,
        reactions: 'Reactions',
        reactionsHint: (perPhoto: string) => `${perPhoto} per photo`,
        events: 'Evenings held',
        eventsHint: (minPhotos: number, median: string | null) =>
          median === null
            ? `at least ${minPhotos} guest photos`
            : `at least ${minPhotos} photos · median ${median}`,
        data: 'Data received',
        dataHint: (photo: string | null, clip: string | null) =>
          [photo === null ? null : `${photo} per photo`, clip === null ? null : `${clip} per clip`]
            .filter((part) => part !== null)
            .join(' · '),
        highlighted: 'Photos highlighted',
        highlightedHint: 'by hosts, on the wall',
      },
      daily: {
        title: 'What arrives, day by day',
        intro: 'Photos and clips received each day. Hover a bar for the detail.',
        photos: 'Photos',
        clips: 'Clips',
        label: (days: number, photos: string, clips: string, busiest: string | null) =>
          `Photos and clips received per day, over ${days} days: ${photos} photos and ${clips} clips${busiest === null ? '' : `. Busiest day: ${busiest}`}.`,
      },
      heat: {
        title: 'When the photos arrive',
        intro: 'Average per hour and per day of the week, in the instance’s time zone.',
        label: 'Photos and clips received, by day of the week and hour',
        summary: (weekday: string, hour: number, average: string, perWeek: string) =>
          `Peak: ${weekday}, ${hour}:00, ${average} per hour on average; ${perWeek} per week on average.`,
        summaryNone: 'No uploads in the period.',
        less: 'quieter',
        more: 'busier',
        tip: (weekday: string, hour: number, average: string) =>
          `${weekday}, ${hour}:00: ${average} per hour on average`,
      },
      load: {
        title: 'Upload load',
        intro: 'To know whether the upload limits hold.',
        peak: 'Upload peak',
        peakUnit: '/min',
        peakNone: 'no uploads',
        busy: '“Busy” refusals',
        busyHint: 'the instance was at its upload maximum',
        tooLarge: 'Uploads too large',
        tooLargeHint: 'refused above the allowed size',
        quota: 'Quotas reached',
        quotaHint: 'files refused for lack of room',
      },
      origin: {
        title: 'Where the photos come from',
        intro: 'The channel each upload arrived through.',
        app: 'App (browser)',
        channel: 'Telegram',
        host: 'Host, from their own space',
      },
      fate: {
        title: 'What becomes of the photos',
        published: 'Published',
        pending: 'Waiting',
        rejected: 'Rejected by the host',
        hidden: 'Hidden by the host',
        takenDown: 'Taken down by the operator',
        moderation: (manual: string, auto: string) =>
          `Moderation of the evenings created in the period: ${manual} approve each photo, ${auto} publish at once.`,
      },
      sizes: {
        title: 'Size of the evenings',
        intro: 'Evenings that received guest photos, by number of photos received.',
        byGuests: 'And by number of guests',
        range: (from: string, to: string) => `${from} to ${to}`,
        atLeast: (from: string) => `${from} and more`,
        small: (share: string) => `${share} of evenings stay under 10 GB.`,
      },
      languages: {
        title: 'Languages',
        intro: 'Three ways of counting: who organises, what guests are sent, what guests read.',
        hosts: {
          title: 'Hosts',
          hint: 'Language of the e-mails, per client created in the period.',
        },
        invitations: {
          title: 'Invitations',
          hint: 'Language of the invitation, per event that has one.',
        },
        guests: {
          title: 'Guests',
          hint: 'Language of the page on arrival, per guest who came.',
          notCounted:
            'Hatched: not counted yet. The counter starts with this version; the first figures come with the next evenings.',
        },
        callout: (guestShare: string, language: string, hosts: number, total: number) =>
          `To read together: ${guestShare} of guests read ${language}, while ${hosts} of ${total} clients write it.`,
      },
      evenings: {
        title: 'What guests do',
        intro: 'Over the period, all evenings together.',
        reactions: 'Reactions',
        missions: 'Missions',
        withMissions: 'Evenings with missions',
        withoutMissions: 'Evenings without',
        missionsHint: (photos: number) =>
          t.count(photos, {
            one: `${t.number(photos)} mission photo.`,
            other: `${t.number(photos)} mission photos.`,
          }),
        guestbook: 'Guestbook',
        words: 'Words written',
        voices: 'Voice messages',
        guestbookHint: (events: number) =>
          t.count(events, {
            one: `${t.number(events)} evening received at least one word.`,
            other: `${t.number(events)} evenings received at least one word.`,
          }),
        invitations: 'Invitations open',
        invitationsHint: 'events created with an invitation page',
        replies: 'Replies',
        repliesHint: (yes: string, no: string, households: number) =>
          `${yes} yes · ${no} no · ${t.count(households, { one: `${t.number(households)} household`, other: `${t.number(households)} households` })}`,
        announcements: 'Wall announcements',
        announcementsHint: 'sent by hosts',
        remote: 'Remote control',
        remoteHint: 'evenings run from a phone',
      },
      albums: {
        title: 'After the evening',
        intro: 'What becomes of the albums.',
        shared: 'Albums shared',
        sharedHint: (opens: string) =>
          `share link active at the end of the period · ${opens} opens`,
        archives: 'Archives downloaded',
        archivesHint: 'downloads in the period',
        books: 'Photo books',
        booksHint: (ready: string) => `requested · ${ready} ready`,
        reels: 'Souvenir films',
        reelsHint: 'generated',
        purgeHeld: 'Purges on hold',
        purgeHeldHint: 'events kept by the operator, right now',
      },
      accounts: {
        title: 'Clients and accounts',
        intro: 'Who uses the instance.',
        clients: 'Clients',
        clientsHint: (created: string, suspended: string) =>
          `${created} created in the period · ${suspended} suspended`,
        accounts: 'Accounts',
        accountsHint: (seen: string) => `${seen} signed in during the period`,
        events: 'Events',
        eventsHint: (created: string, live: string) =>
          `${created} created in the period · ${live} live`,
        rating: 'Host ratings',
        ratingOutOf: '/ 5',
        ratingNone: 'no rating',
        ratingHint: (count: number, fresh: string) =>
          `${t.count(count, { one: `${t.number(count)} rating`, other: `${t.number(count)} ratings` })} · ${fresh} to read`,
        secondFactor: '2-step verification',
        secondFactorHint: 'accounts that turned it on',
        storage: 'Storage allotted',
        storageHint: (used: string) => `promised to clients · ${used} used`,
        signups: 'Signup requests',
        signupStatus: {
          approved: 'Approved',
          pending: 'Waiting',
          refused: 'Refused',
          expired: 'Expired',
          unconfirmed: 'Never confirmed',
          approving: 'Being approved',
        },
        signupLanguages: 'By language of the request',
      },
    },
  },
  site: {
    /** The operator's activation card: where the signups stop (counts only, GET /api/site/activation). */
    activation: {
      title: 'Activation',
      intro:
        'Where people who sign up stop. Counts from the database, with no analytics tool and no cookie.',
      periodLegend: 'Period',
      period7d: 'Last 7 days',
      period30d: 'Last 30 days',
      period90d: 'Last 90 days',
      periodAll: 'All time',
      accountsHeading: 'Accounts created in the period',
      eventsHeading: 'Events created in the period',
      stepColumn: 'Step',
      countColumn: 'Count',
      shareColumn: 'Share of the first line',
      accountsCreated: 'Client accounts created',
      accountsWithEvent: 'Created an event',
      eventsCreated: 'Events created',
      eventsWithGuestPhoto: 'Received a first photo from a guest',
      eventsFinished: (n: number) => `Reached ${n} guest photos`,
      eventsShared: 'Of those, album shared or exported',
      note: 'Your own account, its events, rehearsal photos and removed photos are left out. The two tables count different things, so do not compare their lines with each other.',
    },
    /** The operator's diagnostic: which optional capability works (states only, GET /api/site/diagnostic). */
    diagnostic: {
      title: 'Diagnostic',
      intro:
        'What works on this installation, and what is missing. Nothing is sent outside and no secret value is shown.',
      stateOk: 'OK',
      stateMissing: 'Missing',
      stateOff: 'Off',
      checks: {
        ffmpeg: {
          label: 'ffmpeg',
          problem:
            'Without ffmpeg there are no clips, no voice messages and no highlight reel. Install ffmpeg or set FFMPEG_PATH (INSTALL.md).',
        },
        voice: {
          label: 'Voice messages',
          problem:
            'Guests get no microphone button: it needs ffmpeg (OPERATING.md, “Voice messages”).',
        },
        https: {
          label: 'HTTPS',
          problem:
            'This request did not arrive over https as the app sees it: the session and the microphone may fail. Serve the site over https and set TRUST_PROXY_HOPS (INSTALL.md).',
        },
        publicUrl: {
          label: 'Public address',
          problem:
            'PUBLIC_URL is not an https address, so invitation links and QR codes will be wrong. Set PUBLIC_URL (INSTALL.md).',
        },
        microphone: {
          label: 'Microphone on guest pages',
          problem:
            'The browser will refuse the microphone: the app does not grant microphone=(self) in Permissions-Policy on guest pages (OPERATING.md, “Diagnostic”).',
        },
        push: {
          label: 'Push notifications',
          problem:
            'No browser notification for hosts. Generate keys with npm run push:keys, then set the three VAPID_* variables (OPERATING.md).',
        },
        mail: {
          label: 'E-mail',
          problem:
            'No invitation, password reset or follow-up mail: the link has to be copied by hand. Set SMTP_URL and MAIL_FROM (OPERATING.md).',
        },
        telegram: {
          label: 'Telegram bot',
          problem: 'No Telegram channel for guests. Set TELEGRAM_BOT_TOKEN (TELEGRAM.md).',
        },
      },
    },
    menuLink: 'Operator console',
    consoleTitle: 'Operator console',
    consoleIntro:
      'What you see here is shapes and sizes, never what your clients made: no photograph, no event name.',
    navLabel: 'Console sections',
    navClients: 'Clients',
    navAccounts: 'Accounts',
    navAudit: 'Log',
    factorTitle: 'Two-step verification required',
    factorEnrol:
      'This instance requires it of the operator, and your account has not turned it on yet. Turn it on, then come back here.',
    factorEnrolLink: 'Turn on two-step verification',
    factorSignIn:
      'This sign-in has not passed two-step verification. Sign in again and enter the code from your app.',
    factorSignOut: 'Sign in again',
    stepUpTitle: 'Confirm your identity',
    stepUpIntro:
      'This action changes a shared instance. Enter your password, and the code from your app if you have one: the confirmation lasts five minutes.',
    more: 'Show more',

    clientsTitle: 'Clients',
    clientsHint:
      'A client is an account, its events and its limits. You read its sizes, never its contents.',
    newClient: 'New client',
    clientsEmpty: 'No client yet.',
    clientsEmptyHint:
      'Open a client: its owner receives an invitation and chooses their own password.',
    clientsTableLabel: 'The instance’s clients',
    clientColumn: 'Client',
    occasionColumn: 'Occasion',
    statusColumn: 'Status',
    eventsColumn: 'Events',
    membersColumn: 'Members',
    storageColumn: 'Storage',
    lastPhotoColumn: 'Last photo',
    noPhotoYet: 'None yet',
    createdColumn: 'Opened on',
    statusActive: 'Active',
    statusSuspended: 'Suspended',
    statusOffboarding: 'Winding down',
    eventsCell: (total: number, live: number) => `${t.number(total)} (${t.number(live)} live)`,
    storageOf: (used: string, max: string) => `${used} of ${max}`,
    noCeiling: 'No limit',

    newClientTitle: 'Open a client',
    newClientIntro:
      'The client is opened with no member and no event, and its owner is invited by e-mail, or by a link for you to pass on if the instance cannot send mail. You never choose their password.',
    clientName: 'Client name',
    ownerEmail: 'Owner’s e-mail address',
    inviteLanguage: 'Language of the invitation',
    defaultsHint:
      'The limits are the ones this instance gives a new client by default. Empty a field to set no limit.',
    createClient: 'Open the client',
    clientCreated: 'Client opened.',

    invitationMailed: (email: string) => `An invitation was sent to ${email}.`,
    invitationPending:
      'The invitation is written, but it only opens once an owner of the client agrees.',
    invitationLinkTitle: 'No e-mail went out',
    invitationLinkBody:
      'This instance cannot send mail, or the mail server refused this message. This link is the only copy: pass it on to the recipient, then close this box.',
    invitationLinkLabel: 'Invitation link',
    copyLink: 'Copy the link',
    linkCopied: 'Link copied.',
    linkCopyFailed: 'Copying is not possible here: select the link and copy it yourself.',
    invitationValidUntil: (date: string) => `Valid until ${date}.`,

    ceilingsLegend: 'Limits',
    maxEvents: 'Events, at most',
    maxEventsPerPeriod: 'Events created per period, at most',
    maxTotalGigabytes: 'Total storage, in GB',
    maxEventQuotaGigabytes: 'Quota of one event, in GB',
    maxRetentionDays: 'Retention after the event ends, in days, at most',
    maxLiveDays: 'Length of an ongoing event, in days, at most',
    clipsAllowed: 'Videos allowed',
    booksAllowed: 'Photo books (PDF) allowed',
    channelsAllowed: 'Messaging groups (Telegram) allowed',
    liveAllowed: 'Opening events allowed',
    renewPeriod: 'Renew the period now',
    renewPeriodHint: 'Resets the counter of events created in the period.',
    emptyMeansNone: 'Empty: no limit.',
    notANumber: 'Enter a positive number.',

    allClients: 'All clients',
    memberCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} member`,
        other: `${t.number(count)} members`,
      }),
    periodEvents: (count: number) => `Created in the period: ${t.number(count)}`,
    suspendedSince: (date: string) => `Suspended since ${date}.`,
    purgeOn: (date: string) => `The albums will be purged on ${date} at the latest.`,
    suspend: 'Suspend',
    suspendTitle: 'Suspend this client?',
    suspendBody:
      'Guests can no longer join its events or send photos, the public no longer sees its screens or its albums, and its members can no longer change anything. Nothing is deleted and no account is switched off.',
    suspended: 'Client suspended.',
    resume: 'Lift the suspension',
    resumeTitle: 'Lift the suspension?',
    resumeBody:
      'The client’s screens and albums become visible again at once, and its guests can join and send photos again.',
    resumed: 'Suspension lifted.',
    rename: 'Rename',
    renameTitle: 'Client name',
    renamed: 'Client renamed.',
    ceilingsTitle: 'Limits',
    ceilingsReason: 'Reason for the change',
    ceilingsReasonHint:
      'One sentence on one line, 200 characters at most, with no e-mail address. It goes in the operator’s log and the client does not read it. Non-financial reasons only: the size of an event, capacity, abuse.',
    ceilingsSave: 'Save the limits',
    ceilingsSaved: 'Limits saved.',
    ceilingsUnchanged: 'No limit has changed.',
    inviteTitle: 'Invite into this client',
    inviteIntro:
      'A person joins the client’s account, never an event. If the client already has events or members, an owner must approve the invitation.',
    inviteEmail: 'E-mail address',
    inviteRole: 'Role',
    inviteSend: 'Invite',
    roleOwner: 'Owner',
    roleMember: 'Member',
    eventsTitle: 'Events',
    eventsHint: 'Shapes and sizes only: no name, no address, no photograph.',
    eventsEmpty: 'This client has no event.',
    eventsTableLabel: 'The client’s events',
    eventColumn: 'Event',
    eventStatusColumn: 'Status',
    photosColumn: 'Photos',
    usedColumn: 'Space used',
    startsColumn: 'Planned start',
    eventLabel: (short: string) => `Event ${short}`,
    /** The client page's figures (spec 44, track C): the card of totals and the events table's added columns. */
    clientStats: {
      title: 'This client’s figures',
      intro: 'All its events, since it opened. Counts, never content.',
      photos: 'Photos received',
      photosOfHost: (n: number) => `${t.number(n)} from the host`,
      clips: 'Clips',
      clipMinutes: (n: number) => `${t.number(n)} min of video`,
      clipSeconds: (n: number) => `${t.number(n)} s of video`,
      guests: 'Guests who came',
      guestsOfTelegram: (n: number) => `${t.number(n)} through Telegram`,
      senders: 'Guests who send',
      sendsEach: (a: string) => `${a} sends each`,
      reactions: 'Reactions',
      reactionsPerPhoto: (a: string) => `${a} per photo`,
      languages: 'Guest languages',
      notCounted: 'not counted yet',
      none: '–',
      clipsColumn: 'Clips',
      guestsColumn: 'Guests',
      sendersColumn: 'Senders',
      reactionsColumn: 'Reactions',
      peakColumn: 'Peak',
      peakValue: (n: number) => `${t.number(n)}/min`,
      invitationColumn: 'Invitation',
      invitationNone: 'none',
      rhythmColumn: 'Rhythm',
      rhythmPeak: (count: number) =>
        t.count(count, {
          one: `Peak of ${t.number(count)} photo in a quarter of an hour`,
          other: `Peak of ${t.number(count)} photos in a quarter of an hour`,
        }),
    },
    eventStatuses: {
      draft: 'Draft',
      live: 'Live',
      closed: 'Ended',
      archived: 'Archived',
    },
    photoCount: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo`,
        other: `${t.number(count)} photos`,
      }),
    auditLink: 'See this client’s log',

    accountsTitle: 'Accounts',
    accountsHint:
      'The addresses of the people who have an account on this instance, and nothing else: no display name, no password.',
    accountsEmpty: 'No account yet.',
    accountsTableLabel: 'The instance’s accounts',
    addressColumn: 'Address',
    roleColumn: 'Role on the instance',
    accountStateColumn: 'Status',
    lastLoginColumn: 'Last sign-in',
    termsColumn: 'Terms accepted',
    termsNone: 'None on record',
    termsAccepted: (version: string, at: string) => `Version ${version}, on ${at}`,
    ownedColumn: 'Events owned',
    clientsColumn: 'Clients',
    siteRoleOperator: 'Operator',
    accountActive: 'Active',
    accountDisabled: 'Switched off',
    neverSignedIn: 'Never',
    mustChange: 'Must change their password',
    resetPassword: 'Reset the password',
    resetTitle: 'Reset this password?',
    resetBody:
      'A link valid for one hour goes to the account’s own address and nowhere else: you only see it on an instance that cannot send mail.',
    resetSent: 'The link was sent to the account’s address.',
    resetPending: 'Waiting for an owner',
    resetPendingBody:
      'This instance does not send mail. Another owner of the client must approve the request before the link is handed to you.',
    resetRequestId: 'Request identifier',
    resetHowToApprove:
      'Give this identifier to another owner of the client who does not operate the instance. They approve the request through the API, signed in to their account and with the X-CSRF-Token header (see docs/API.md), as no screen offers it:',
    resetFetch: 'Get the approved link',
    resetLinkTitle: 'Reset link',
    resetLinkBody: 'It works once. Pass it on to the account’s holder, then close this box.',

    auditTitle: 'Log',
    auditHint:
      'Everything that was done on the instance, newest first. The reason for a change of limits is the operator’s own sentence.',
    auditEmpty: 'No action recorded yet.',
    auditMore: 'Show older actions',
    auditShowAll: 'Show the whole log',

    /* ---- Navigation pass, batch D: the console's links and the invitation link. ---- */
    exitsLabel: 'Leave the console',
    accountsLink: 'See all accounts',
    noClient: 'None',
    auditFilteredFor: (name: string) => `Log of the client “${name}”.`,
    auditToClient: 'See this client',
    linkLeaveTitle: 'Leave without copying the link?',
    linkLeaveHint:
      'No e-mail went out: this link is shown only here, once. If you leave this page you can no longer copy it; you will have to issue a new one.',
    linkLeaveStay: 'Stay and copy the link',
    linkLeaveGo: 'Leave anyway',
    auditReason: (reason: string) => `Reason: ${reason}`,
    auditAccount: (short: string) => `account ${short}`,
    actors: {
      operator: 'Operator',
      member: 'Member',
      system: 'System',
      integration: 'Integration',
    },
    actions: {
      'client.created': 'Client opened.',
      'client.renamed': 'Client renamed.',
      'client.ceilingsChanged': 'Limits changed.',
      'client.periodReset': 'Period renewed.',
      'client.suspended': 'Client suspended.',
      'client.resumed': 'Suspension lifted.',
      'account.hostAnnouncementSent': 'Announcement sent to the hosts.',
      'account.feedbackStatusSet': 'Status of a host’s feedback changed.',
      'invitation.issued': 'Invitation issued.',
      'invitation.approved': 'Invitation approved by an owner.',
      'account.resetRequested': 'Password reset requested.',
      'account.resetApproved': 'Reset approved by an owner.',
      'account.resetIssued': 'Reset issued.',
      'account.disabled': 'Account switched off.',
      'client.offboarded': 'End of engagement started.',
      'client.finalized': 'Client deleted at the end of its engagement.',
      'client.erased': 'Client erased at once by the operator.',
      'account.enabled': 'Account switched on.',
      'account.deleted': 'Account deleted.',
      'account.termsAccepted': 'Terms of use accepted.',
      'account.secondFactorEnrolled': 'Two-step verification turned on.',
      'account.secondFactorDisabled': 'Two-step verification turned off.',
      'account.recoveryCodesRegenerated': 'Recovery codes renewed.',
      'account.recoveryCodeUsed': 'A recovery code was used.',
      'account.mailPreferencesChanged': 'E-mail choices changed.',
      'photo.takenDown': 'Photograph taken down.',
      'photo.restored': 'Photograph put back online.',
      'guestbook.takenDown': 'Guestbook message taken down.',
      'guestbook.restored': 'Guestbook message put back online.',
      'event.takenDown': 'Event taken down.',
      'event.restored': 'Event put back online.',
      'event.purgeHeld': 'Purge of an event held.',
      'event.purgeReleased': 'Purge of an event released.',
    },
    actionInvitationIssuedPending: 'Invitation issued; it is waiting for an owner’s approval.',
    actionOther: 'An action was recorded.',
    accountActionsColumn: 'Actions on the account',
    disableAccount: 'Switch off',
    enableAccount: 'Switch on',
    deleteAccount: 'Delete',
    disableTitle: (address: string) => `Switch off the account of ${address}?`,
    disableBody:
      'Every session it has ends at once and the person can no longer sign in. Nothing is deleted: switching it back on gives the access back, but they will have to sign in again.',
    accountDisabledDone: 'Account switched off.',
    accountEnabledDone: 'Account switched on.',
    deleteTitle: (address: string) => `Delete the account of ${address}?`,
    deleteBody:
      'This answers an erasure request. The account, its memberships, the invitations addressed to it, its second factor and the share links it created go away. The log lines it wrote stay, without its name, and so do the invitations it issued. Its address stays in its live sessions (seven days at most) and in links already issued until they expire. This cannot be undone.',
    accountDeletedDone: 'Account deleted.',
    offboardTitle: 'End of engagement',
    offboardIntro:
      'Live events are ended, drafts are archived, the client is suspended, and its albums are purged at the latest when the grace period you give runs out: it is the time the client has to export what it wants to keep (an event’s own retention or the client’s limits may purge sooner). Then the accounts that belonged only to it and hold nothing else are deleted, and the client with them.',
    graceDays: 'Grace period before the purge, in days',
    graceDaysHint: 'A whole number of days: the limits are the server’s.',
    offboardAction: 'End the engagement',
    offboardConfirmTitle: 'End this client’s engagement?',
    offboardConfirmBody: (days: number) =>
      t.count(days, {
        one: `In ${t.number(days)} day at the latest, this client’s albums will be purged, then the client will be deleted along with the accounts that belonged only to it and hold nothing else. There is no way back: neither the date nor the suspension can be changed. Until then its live events are ended, its drafts archived and the client suspended.`,
        other: `In ${t.number(days)} days at the latest, this client’s albums will be purged, then the client will be deleted along with the accounts that belonged only to it and hold nothing else. There is no way back: neither the date nor the suspension can be changed. Until then its live events are ended, its drafts archived and the client suspended.`,
      }),
    offboardedDone: 'Engagement ending.',
    offboardingRunning:
      'This engagement is ending: the albums will be purged on the date shown above at the latest.',
    daysNotWhole: 'Give a whole number of days.',
    eraseTitle: 'Delete for good',
    eraseIntro:
      'Deletes this client and everything it holds right now: its events, their photos, videos and messages, its signup request, the accounts that belonged only to it, then the client itself. No window to export, and nothing can be recovered. An event whose purge is held prevents it.',
    eraseAction: 'Delete for good',
    eraseConfirmTitle: 'Delete this client and everything it holds?',
    eraseConfirmBody:
      'Its events, their photos, videos and messages, its signup request and the accounts that belonged only to it are deleted now. An account that also belongs to another client is only removed from this one. This cannot be undone.',
    eraseTypeName: 'To confirm, type the client’s name',
    erasedDone: 'Client deleted.',
    takedownNav: 'Takedown',
    takedownTitle: 'Remove without looking',
    takedownIntro:
      'Take down a reported photograph or event from its id, without ever opening it: this console shows no thumbnail, no caption, no guest name and no media address. Every act asks for a reason, which is written to the instance log and which the client does not read. Taking down does not stop the purge: to keep the content as evidence, take it down and then hold its purge.',
    takedownEventTitle: 'An event',
    takedownEventIntro:
      'Find the reported event by its address, its event code or its exact name. All you see of it is its id and its state.',
    takedownEventLabel: 'Address, code or exact name',
    takedownEventAction: 'Search for the event',
    takedownEventNone: 'No event matches. The name must be exact: part of a name is not enough.',
    takedownEventHeading: (id: string) => `Event ${id}`,
    takedownClient: 'Open the client',
    takedownNoClient: 'No client',
    takedownStateDown: 'Taken down',
    takedownStateUp: 'Online',
    takedownStateHeld: 'Purge held',
    takedownStateFree: 'Normal purge',
    takedownEventDown: 'Take the event down',
    takedownEventUp: 'Put back online',
    takedownHold: 'Hold the purge',
    takedownRelease: 'Release the purge',
    takedownPhotoTitle: 'A photograph',
    takedownPhotoIntro:
      'Paste the photograph id as the report gives it (the last part of its address before the variant name). All you see is the event it belongs to and its state.',
    takedownPhotoLabel: 'Photograph id',
    takedownPhotoAction: 'Search for the photograph',
    takedownPhotoNone: 'No photograph has this id.',
    takedownPhotoHeading: (id: string) => `Photograph ${id}`,
    takedownPhotoOf: (id: string) => `In event ${id}`,
    takedownPhotoDown: 'Take the photograph down',
    takedownPhotoUp: 'Put the photograph back',
    takedownGuestbookTitle: 'A guestbook message',
    takedownGuestbookIntro:
      'Paste the identifier of the message as the report gives it. You only see the event it belongs to and its state, never its text.',
    takedownGuestbookLabel: 'Message identifier',
    takedownGuestbookAction: 'Find the message',
    takedownGuestbookNone: 'No message has this identifier.',
    takedownGuestbookHeading: (id: string) => `Message ${id}`,
    takedownGuestbookOf: (id: string) => `In event ${id}`,
    takedownGuestbookDown: 'Take the message down',
    takedownGuestbookUp: 'Put the message back',
    hostNotice: {
      notify: 'Tell the host',
      notifyHint:
        'An e-mail goes to the owners, with the reason below. Untick only when the host must not be told (see the instance’s procedure).',
      dialogHint:
        'Ticked, the owners get an e-mail as soon as it is done, before they could react; each removal sends its own e-mail. Untick when the host may be the person concerned.',
      reason: 'Reason for the host',
      reasonHint:
        'What the host will read, 500 characters at most. Separate from the log reason, which the host never reads.',
    },
    takedownReason: 'Reason',
    takedownReasonHint:
      'One sentence on a single line, 200 characters at most, with no e-mail address. It is written to the instance log.',
    takedownUnknown:
      'State unknown: the act may or may not have gone through, search again to find out.',
    takedownDone: 'Done.',
    takedownOps: {
      eventDown: {
        title: 'Take this event down?',
        body: 'The wall, the guest feed, the album link and the host’s space answer as if the event did not exist, and open screens close. Nothing is deleted. Retention carries on: to keep the content as evidence, hold its purge as well.',
        confirm: 'Take the event down',
      },
      eventUp: {
        title: 'Put this event back online?',
        body: 'The wall, the guests, the album and the host get it back as it was.',
        confirm: 'Put back online',
      },
      purgeHold: {
        title: 'Hold this event’s purge?',
        body: 'The retention sweep skips it, and neither the host nor a guest can delete the event or a photograph any more. Nothing is hidden: the hold cannot be seen in the room. Backups are not held.',
        confirm: 'Hold the purge',
      },
      purgeRelease: {
        title: 'Release this event’s purge?',
        body: 'The event becomes purgeable again at its own deadline, which may have passed: the next sweep will then purge it.',
        confirm: 'Release the purge',
      },
      photoDown: {
        title: 'Take this photograph down?',
        body: 'It leaves the wall, the guest feed, the album link and the host screens at once, and open screens forget it. The file is kept. The host cannot put it back.',
        confirm: 'Take the photograph down',
      },
      photoUp: {
        title: 'Put this photograph back?',
        body: 'It reappears with the status the host had given it.',
        confirm: 'Put the photograph back',
      },
      guestbookDown: {
        title: 'Take this message down?',
        body: 'It leaves the wall, the host’s queue and its author’s list at once, and open screens forget it. The text is kept. The host cannot put it back, and its author does not get the place back.',
        confirm: 'Take the message down',
      },
      guestbookUp: {
        title: 'Put this message back?',
        body: 'It reappears in the state the host had given it.',
        confirm: 'Put the message back',
      },
    },
  },

  /** The text on the printed sheet, in the language of the evening (spec 02). */
  printKit: {
    title: 'Share your photos of the evening',
    step1: 'Scan the QR code with your phone’s camera.',
    step2: 'Send your photos.',
    step3: 'They join the evening’s screen.',
    fallback: (code: string, address: string) => `No QR code? Type the code ${code} at ${address}.`,
    /* Spec 28: the words the designs print around the host's own. */
    table: (name: string) => `Table ${name}`,
    ourEvening: 'our evening',
    scanMe: 'Scan me!',
    greetings: 'Greetings from',
    seeYou: 'See you on the screen!',
    toScreen: 'To: the screen in the room',
    ticketGuest: 'Guest ticket',
    freeEntry: 'Free entry',
    dateLabel: 'Date',
    tableLabel: 'Table',
    seatLabel: 'Seat',
    everywhere: 'Anywhere',
    freeSeat: 'Open',
    tonight: 'Tonight',
    scan: 'Scan',
    stubLine: 'Your photos go up on the screen of the evening.',
    boarding: 'Boarding pass',
    partyClass: 'Party class',
    fromCode: 'PHN',
    toCode: 'SCR',
    fromName: 'Your phone',
    toName: 'The screen in the room',
    flight: 'Special flight',
    gate: 'Gate',
    allGates: 'All',
    boardingTime: 'Boarding',
    now: 'Now',
    shortSteps: '1. Scan · 2. Send · 3. Watch the screen',
    shots: 'Endless film',
    partyIso: 'Party ISO',
    issue: 'Special issue',
    headline: 'Cover story',
    freeIssue: 'Free',
    forAll: 'for all',
    coverCta: 'Scan, post: you make the cover',
    receipt1: 'Photos of the evening',
    receipt2: 'Fits of laughter',
    receipt3: 'Failed selfies',
    receipt4: 'Dance moves',
    price: '0.00',
    total: 'Total',
    unlimited: 'Unlimited',
    receiptFoot: 'Receipt no. 000142 · Thank you!',
    boom: 'Scan!',
    meanwhileTable: (table: string) => `Meanwhile, at table ${table}…`,
    meanwhile: 'Meanwhile, on the screen…',
    /* Spec 46: the fixed words of the designs, one block per design. */
    designs: {
      quine: { sticker: 'BINGO\n!', free: 'Free' },
      conserve: {
        vintage: 'Vintage',
        limited: 'Limited\nedition',
        contest: 'Out of\ncontest',
        grandPrize: 'Grand prize',
        tableNo: (n: string) => `table ${n}`,
        evening: 'tonight',
        ingredients: 'Ingredients:',
        net: 'Net weight: 1 party',
      },
    },
    /* Spec 52: the words the table objects print around the host's own (the Essentiel collection). */
    tableKit: {
      defisHeading: 'The evening’s photo challenges',
      defisHow: 'One photo per challenge: scan, pick the challenge, send.',
      cardNumber: (number: number) => `Challenge no. ${number}`,
      cardOf: (total: number) => `of ${total}`,
      cardCta: 'Your photo for this challenge goes here.',
      menuTitle: 'Menu',
      menuQr: 'Tonight’s photos are this way: scan.',
      menuOr: 'or',
      placeHello: (first: string) => `Good evening ${first},`,
      placeHelloNameless: 'Good evening,',
      placeSay: 'Your photos of the evening go on the wall: scan the code.',
      placeMeal: (meal: string) => `Your dish: ${meal}`,
      companionOf: (first: string) => `${first}’s companion`,
      exampleMission: 'Your best photo of the evening',
      examplePerson: { first: 'Emma', last: 'Wilson' },
      bistrot: {
        loyaltyTitle: 'Loyalty card',
        stampWords: 'Good for one photo',
        stampHere: 'Stamp here',
        loyaltyHow: 'One photo posted, one box stamped: scan, pick the challenge.',
        bill: 'The bill',
        billTotal: 'Total due',
        billOne: '1 photo',
        billQty: '1 ×',
        billCta: 'Pay here, in a photo.',
        slate: 'Today’s special: your photos, on the wall!',
        slateHow: 'Scan with your phone’s camera.',
        lid: 'Close the cover before striking',
        strike: 'A photo? Strike a match: scan, it goes to the wall.',
        tonight: (m: string) => `Tonight: ${m}`,
      },
      ligne: {
        defisTitle: 'Challenge line',
        terminus: 'Last stop: the wall',
        defisHow: 'One photo per stop: scan, pick the challenge.',
        station: (i: number, n: number) => `Stop ${i} of ${n}`,
        transfer: 'Interchange',
        cardCta: 'Scan: the photo goes to the wall.',
        menuLine: (n: number) => `Line ${n}`,
        menuLineNameless: 'Dinner line',
        toDessert: 'Next stop: dessert',
        transferPhotos: 'Photo interchange',
        menuCta: 'Scan: your photos join the wall.',
        plate: 'Place',
        hello: (f: string) => `Good evening ${f}.`,
        helloNameless: 'Good evening.',
        say: 'Your photos of the evening join the wall: scan.',
      },
      /* Spec 52, PR 6: the Marché collection's own words. */
      marche: {
        stitchedMenu: 'MENU',
        menuPatchTitle: 'The table in photos',
        menuPatchText: 'Scan: your photos go on the wall.',
        listTitle: 'To bring home tonight',
        listPostTitle: 'Don’t forget:',
        listPostText: 'post every photo here.',
        recipeNumber: (number: number) => `Recipe no. ${number}`,
        recipeIngredients: 'Ingredients:',
        recipeIngredientsText: 'a phone, at least two friends, a pinch of daring.',
        recipeCta: 'Send the finished recipe: scan.',
        placeCategory: 'Extra grade',
        placePrice: 'Price: priceless',
        placeHello: (first: string) => `Good evening, ${first},`,
        placeHelloNameless: 'Good evening,',
        placeSay: 'Scan the label: your photos go on the evening’s wall.',
        placeMeal: (meal: string) => `Your dish: ${meal}`,
      },
      /* The Hôtel collection (spec 52 PR 5): fixed words, humour included. */
      hotel: {
        serviceTitle: 'Room service',
        conciergeTitle: 'The concierge',
        conciergeText: 'keeps your photos: scan, they’ll go on the wall.',
        defisTitle: 'Tonight’s challenges',
        defisAsk: 'Tick each challenge you have photographed.',
        deskTitle: 'Reception',
        deskText: 'Scan: your photos are left on the wall.',
        absence: 'While you were out',
        forLabel: 'For:',
        called: 'phoned',
        willReturn: 'will call back',
        wantsPhoto: 'wants a photo',
        urgentTick: 'urgent',
        reply: 'Reply to reception: scan.',
        dnd: 'Please do not disturb',
        butPhoto: (first: string) => `…except for a photo, ${first}.`,
        butPhotoNameless: '…except for a photo.',
        say: 'Scan: your photos join the evening’s wall.',
      },
      /* The Jeux collection (spec 52 PR 5). */
      jeux: {
        menuName: 'The Menu',
        menuText: 'Photo trump: scan, your photos go on the wall.',
        boardTitle: 'The challenge goose game',
        boardRules:
          'Each square you win is played in a photo: scan, pick the challenge, send. Tick the square. First to the finish: the whole table earns the right to get up and dance.',
        start: 'Start',
        finish: 'Finish',
        finishText: 'All the photos on the wall',
        goose: 'Goose: take another photo',
        bridge: 'Bridge: move on two squares',
        well: 'Well: wait until someone photographs you',
        familyIn: 'In the family',
        iAsk: 'I ask for…',
        won: 'Card won when the photo is on the wall: scan.',
        play: (first: string) => `Your turn, ${first}!`,
        playNameless: 'Your turn!',
        say: 'Scan: your photos join the evening’s wall.',
      },
    },
  },
  /** The timed photo challenge (spec 10): the console's panel. The prompt inside it is content, never translated. */
  challenge: {
    title: 'Photo challenge',
    /** The console's name for it, beside the missions: the guest and the wall keep `title`. */
    hostTitle: 'Timed challenge',
    hint: 'Type what you ask of the room. The text only appears once the challenge starts.',
    prompt: 'Challenge text',
    /** The text box's counter: how much of the sixty characters is used. */
    promptCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    recent: 'Recent challenges',
    ideasTitle: 'Ideas',
    /** Ready-made challenges the host may take as they are or correct; each is at most 60 characters. */
    ideas: [
      'A selfie with your neighbour at the table',
      'Everyone at the table in the shot',
      'The best smile of the evening',
      'A photo of your feet on the dance floor',
      'A toast to the camera',
      'A silly face, all together',
    ],
    moreIdeas: 'More ideas',
    fewerIdeas: 'Fewer ideas',
    fromMission: 'One of my missions',
    duration: 'Duration',
    minutes: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} minute`,
        other: `${t.number(count)} minutes`,
      }),
    launch: 'Start as a challenge',
    stop: 'Stop',
    remaining: (time: string) => `Challenge in progress · ${time}`,
    notOpen: 'A challenge can start once the event is open.',
    ended: 'Challenge over',
    answers: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo`,
        other: `${t.number(count)} photos`,
      }),
    /** Said once to a screen reader when a challenge begins; the prompt in it is content. */
    announceStart: (prompt: string) => `Photo challenge started: ${prompt}`,
    /** The box above "Envoyer" while a challenge runs (spec 18): checked, the photo answers it. */
    participate: 'I’m taking part in the challenge',
    announceEnd: 'Photo challenge over',
  },
  /** The disposable camera (spec 23): the host's section, band and confirmation. The guest's and the wall's sentences come with their own surfaces. */
  reveal: {
    title: 'Disposable camera',
    hint: 'Photos stay hidden from guests and the room until the reveal. You see them as soon as they arrive.',
    enabled: 'Turn on the disposable camera',
    timed: 'Reveal at a set time',
    timedHint: 'With no time, you reveal yourself, with the “Reveal now” button on the event page.',
    at: 'Reveal time',
    atLocked: 'The evening is already revealed: the time can no longer be moved.',
    shots: 'Shots per guest',
    shotsHint:
      'A shot is one photo sent. With no limit, each guest sends as many photos as they like.',
    shotsMore: 'This limit also applies without a reveal.',
    film: 'Film look',
    filmHint:
      'On screens, photos take on the look of a roll of film. Your originals and downloads stay untouched.',
    liveWarning: 'Photos have already arrived: the ones on screen will disappear until the reveal.',
    countdown: (hours: number, minutes: number) =>
      hours > 0
        ? `Reveal in ${t.number(hours)} h ${String(minutes).padStart(2, '0')} min`
        : `Reveal in ${t.number(minutes)} min`,
    soon: 'Reveal in less than a minute',
    manual: 'Photos stay hidden until you reveal them.',
    scheduledFor: (when: string) => `Reveal scheduled for ${when}`,
    waiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} published photo is waiting for the reveal`,
        other: `${t.number(count)} published photos are waiting for the reveal`,
      }),
    revealNow: 'Reveal now',
    editTime: 'Change the time',
    revealedAt: (time: string) => `Revealed at ${time}`,
    revealedOn: (when: string) => `Revealed on ${when}`,
    confirmTitle: 'Reveal now?',
    confirmPublished: (count: number) =>
      count === 0
        ? 'No photo is published yet.'
        : t.count(count, {
            one: 'The published photo will appear on the wall and on phones.',
            other: `The ${t.number(count)} published photos will appear on the wall and on phones.`,
          }),
    confirmPending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo is still waiting for a decision: it will stay hidden.`,
        other: `${t.number(count)} photos are still waiting for a decision: they will stay hidden.`,
      }),
    definitive: 'This cannot be undone.',
    closeTitle: (name: string) => `End “${name}”?`,
    closeHeld:
      'The photos have not been revealed yet. Once the event is over they stay hidden until you reveal them, and photo retention counts from the closing.',
    closedNotRevealed:
      'The photos have not been revealed. The event is closed: they stay hidden until you reveal them.',
    closesBefore:
      'The scheduled closing comes before the reveal. Without a reveal, the photos will stay hidden.',
    templateOn: 'Photos hidden until the reveal',
    templateOff: 'No delayed reveal',
    templateFilmOn: 'Film look on screen',
    templateFilmOff: 'No film look',
    wallAt: (time: string) => `Reveal at ${time}`,
    wallOn: (when: string) => `Reveal on ${when}`,
    wallSoon: 'Reveal coming soon',
    developing: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo being developed`,
        other: `${t.number(count)} photos being developed`,
      }),
    /* The guest's phone (spec 23): the roll, the veiled photographs, the hour and the moment of the reveal. */
    poses: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} shot left`,
        other: `${t.number(count)} shots left`,
      }),
    freshRoll: (count: number) =>
      t.count(count, {
        one: `Fresh roll: ${t.number(count)} shot`,
        other: `Fresh roll: ${t.number(count)} shots`,
      }),
    rollEmpty: 'Roll finished: your camera is empty',
    rollKept: (kept: number) =>
      t.count(kept, {
        one: 'You had 1 shot left, so the first one is kept.',
        other: `You had ${t.number(kept)} shots left, so the first ${t.number(kept)} are kept.`,
      }),
    undeveloped: 'Will be developed at the reveal',
    guestAt: (time: string) => `Reveal at ${time}`,
    guestOn: (when: string) => `Reveal on ${when}`,
    /* A day written out and its hour, for the line that says when the photos are developed (once, in the reader's language). */
    guestDayAt: (day: string, hour: string) => `${day} at ${hour}`,
    guestLeft: (hours: number, minutes: number) =>
      hours > 0
        ? `in ${t.number(hours)} h ${String(minutes).padStart(2, '0')}`
        : `in ${t.number(minutes)} min`,
    guestSoon: 'in under a minute',
    guestManual: 'The hosts will reveal the photos during the evening.',
    bannerManual: 'Reveal at the press of a button',
    bannerWaiting: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo waiting`,
        other: `${t.number(count)} photos waiting`,
      }),
    guestIntro: 'Take your photos: they will be developed at the reveal.',
    guestIntroAt: (time: string) =>
      `Take your photos: they will be developed at the reveal, at ${time}.`,
    guestIntroOn: (when: string) =>
      `Take your photos: they will be developed at the reveal, on ${when}.`,
    noticeHeld: {
      afterReview:
        'The organiser approves each photo, and approved photos reach the screen only at the reveal. The organiser and the moderators see them as they arrive.',
      immediate:
        'They reach the screen at the reveal, not before. The organiser and the moderators see them as they arrive and can take any of them down at any time.',
    },
    noticeShots: (count: number) =>
      t.count(count, {
        one: `You have ${t.number(count)} shot: a shot is one photo sent.`,
        other: `You have ${t.number(count)} shots: a shot is one photo sent.`,
      }),
    noticeFilm: 'The film look exists only on screen: your original photo is kept as it is.',
    wallDeveloping: 'The photos will be developed at the reveal',
    developedNow: (count: number) =>
      t.count(count, {
        one: 'Your photo has just been developed.',
        other: `Your ${t.number(count)} photos have just been developed.`,
      }),
    feedAt: (time: string) => `The photos will be revealed at ${time}`,
    feedOn: (when: string) => `The photos will be revealed on ${when}`,
    feedSoon: 'The photos will be revealed soon',
    feedHint: 'They will appear here at the reveal. Your own photos stay in your list.',
    /* The shared gallery (spec 23): a link that opens before the reveal, and what a download is. */
    galleryHeld: (when: string) => `The photos will be revealed on ${when}.`,
    galleryHeldSoon: 'The photos will be revealed soon.',
    galleryOriginal: 'Photos download at full resolution, without the film look or location data.',
  },
  /** Messaging channels (spec 27): the settings switch, the "Telegram group" panel and the badge of the moderation console. The group's title is content, never translated. */
  channels: {
    settingsSection: 'Messaging',
    allowTelegram: 'Receive photos from a Telegram group',
    allowTelegramHint:
      'Photos and videos sent in the group go through Telegram before they reach this event; only the first name and a fingerprint of the Telegram account are kept. They follow the same moderation mode as your guests’ photos.',
    on: 'On',
    off: 'Off',
    notAllowed: 'Not included in your plan',
    noBot: 'This installation has no Telegram bot: the operator has to set one up.',
    notLive: 'A group can only be linked while the event is open.',
    title: 'Telegram group',
    hint: 'Photos posted in a Telegram group arrive here, like your guests’ photos.',
    step1: (bot: string) => `Add @${bot} to your Telegram group.`,
    step2: 'In the group, send:',
    /** The word that connects a group, as the bot's profile lists it in this language (the bot accepts them all). */
    bindCommand: 'event',
    copyCommand: 'Copy the command',
    copied: 'Command copied',
    copyFailed: 'The command could not be copied: select it and copy it by hand.',
    visibility:
      'The bot has to see the photos: make it an administrator of the group, or use a bot whose privacy mode is turned off (that setting only applies to groups the bot joins afterwards: remove it and add it again).',
    listTitle: 'Linked groups',
    none: 'No group is linked yet.',
    boundOn: (date: string) => `linked on ${date}`,
    photos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo received`,
        other: `${t.number(count)} photos received`,
      }),
    unlink: 'Unlink',
    ownerOnlyUnlink: 'Only the owner of the event can unlink a group.',
    unlinkConfirmTitle: 'Unlink this group?',
    unlinkConfirmBody: (title: string) =>
      `The bot will stop taking photos from “${title}”. It will say so in the group and stay in it: you can remove it yourself.`,
    unlinked: 'Group unlinked',
    viaTelegram: 'via Telegram',
  },
  /** Scheduled announcements (spec 21): the host's panel and the wall drawer's section. The text inside is content, never translated. */
  announcement: {
    title: 'Announcements',
    hint: 'One sentence for the whole room, at the time you choose. It only appears when it is due.',
    text: 'Announcement text',
    /** The text box's counter: how much of the eighty characters is used. */
    textCount: (used, max) => `${t.number(used)} / ${t.number(max)}`,
    ideasTitle: 'Ideas',
    /** Ready-made texts for a full-screen card; each is at most 80 characters. */
    ideas: [
      { label: 'Cake', text: 'It’s time for the cake!' },
      { label: 'Speeches', text: 'Time for the speeches!' },
      { label: 'First dance', text: 'It’s time for the first dance!' },
      { label: 'Buffet opens', text: 'The buffet is opening, help yourselves!' },
      { label: 'Last song', text: 'Here is the last song of the night!' },
    ],
    /** The same for a discreet one, which says something that stays true for a while; each at most 80 characters. */
    ideasDiscreet: [
      { label: 'Buffet', text: 'The buffet is open' },
      { label: 'Photo booth', text: 'The photo booth is waiting for you' },
      { label: 'Bar', text: 'Last call at the bar' },
    ],
    time: 'Time',
    timeHint: 'Leave empty to use “Launch now”.',
    /** The line that says which moment the typed time is: the day, the time, and how far away it is. */
    resolvedToday: (time, lead) => `Today ${time}, in ${lead}`,
    resolvedTomorrow: (time, lead) => `Tomorrow ${time}, in ${lead}`,
    resolvedOn: (date, time, lead) => `${date} ${time}, in ${lead}`,
    /** How far away, from whole minutes: "1 h 12", "45 min". */
    lead: (minutes) => {
      if (minutes <= 0) return 'a moment'
      if (minutes < 60) return `${minutes} min`
      const rest = minutes % 60
      const hours = Math.floor(minutes / 60)
      return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`
    },
    far: 'More than 12 hours from now: check the time and the day.',
    kind: 'Type of announcement',
    kindFullscreen: 'Full screen',
    kindFullscreenHelp: 'A card in the middle of the screen, for a few seconds.',
    kindDiscreet: 'Discreet',
    kindDiscreetHelp: 'A discreet text over the photos, for 5 to 30 minutes.',
    countdown: 'Countdown',
    countdownNone: 'None',
    duration: 'Time on screen',
    /** A span of seconds as the chips say it: under a minute in seconds, from a minute in minutes. */
    span: (seconds) => (seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`),
    schedule: 'Schedule',
    launchNow: 'Launch now',
    save: 'Save',
    cancel: 'Cancel',
    edit: 'Edit',
    relaunch: 'Launch again',
    remove: 'Delete',
    withdraw: 'Take off the screen',
    editing: 'Editing an announcement',
    textOnly: 'This announcement is on screen: only its text can change.',
    listLabel: 'Announcements of the event',
    empty: 'No announcements yet.',
    loadFailed: 'The announcements could not be loaded.',
    eventOver:
      'The evening is over: announcements can no longer be changed. Reopen the event to launch one.',
    notLive:
      'The event is not open yet: the announcement will only be shown once the screen is open.',
    /** The state the row is in, in words: never by colour alone. */
    states: {
      upcoming: 'Upcoming',
      counting: 'Counting down',
      showing: 'On screen',
      over: 'Past',
    },
  },
  exportPurge: {
    advanced: 'Advanced verification',
    deletesOn: (date: string, days: number) =>
      `This album will be deleted on ${date} (${t.count(days, { one: 'in 1 day', other: `in ${t.number(days)} days` })}).`,
    deletesToday: (date: string) => `This album will be deleted today, ${date}.`,
    passed: 'The planned deletion date has passed.',
    downloadFirst: 'Download it first: after that date it will no longer exist anywhere.',
    downloadAlbum: 'Download the album',
    directNote:
      'The server cannot check this direct download: the MANIFEST.sha256 file inside lets you check it yourself.',
    prepare: 'Prepare a verified archive',
    downloadArchive: 'Download the archive',
    rebuild: 'Prepare the archive again',
    working: 'Archive being prepared. You can leave this page: it updates by itself.',
    digest: 'SHA-256 fingerprint',
    ready: (entries: number, size: string, sealedOn: string, until: string | null) =>
      `Archive ready: ${t.count(entries, { one: `${t.number(entries)} file`, other: `${t.number(entries)} files` })}, ${size}, verified on ${sealedOn}.${until === null ? '' : ` Available until ${until}.`}`,
    sent: (date: string) =>
      `Archive sent in full on ${date}. Check your file before deleting anything.`,
    incomplete: (missing: number) =>
      `Archive ready, but ${t.count(missing, { one: `${t.number(missing)} file was`, other: `${t.number(missing)} files were` })} missing from the server’s disk: ${t.count(missing, { one: 'it is not in it.', other: 'they are not in it.' })}`,
    voiceSecret: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} voice message is still kept secret: it would go without having been heard.`,
        other: `${t.number(count)} voice messages are still kept secret: they would go without having been heard.`,
      }),
    voicePending: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} voice message is waiting for your decision: it will not be in the album.`,
        other: `${t.number(count)} voice messages are waiting for your decision: they will not be in the album.`,
      }),
    retired: 'The archive was withdrawn because a photo was deleted. Prepare it again.',
    changed:
      'The album changed after the archive was prepared, so it is no longer offered. Prepare it again.',
    noRoom:
      'The server does not have enough room to prepare the archive. Download the album directly, or tell the operator.',
    tooLarge:
      'The archive would be larger than the server agrees to prepare. Download the album directly.',
    failed:
      'The archive could not be prepared. Try again; if it keeps happening, contact the operator.',
    deleteNow: 'Delete now',
    deleteWithout: 'Delete without an archive…',
    needsArchive:
      'To delete the album now, first prepare the verified archive and download it in full.',
    needsDownload: 'To delete the album now, first download the archive in full.',
    needsComplete:
      'The archive is incomplete: files were missing from the server’s disk. You can still delete the album, after confirming.',
    wordPrompt: (word: string) =>
      `This album was not archived completely. To delete it anyway, type ${word}.`,
    confirmWord: 'DELETE',
    wordLabel: 'Confirmation word',
  },
  /* Added by spec 29 (guest invitations): the page a guest opens from an invitation. */
  /** The page a mail's "stop" link opens (spec 45). */
  guestMailStop: {
    title: 'Stop receiving e-mails',
    sub: 'No more e-mails will be sent to your address for this party. Your reply stays saved.',
    button: 'Stop receiving e-mails',
    done: 'Done. You will not receive any more e-mails for this party.',
    failed: 'That could not be done. Try again in a moment.',
    missing: 'This link is incomplete. Open it from the e-mail you received.',
  },

  guestInvite: {
    page: {
      eyebrow: 'Invitation',
      when: 'When',
      where: 'Where',
      itinerary: 'Directions',
      agenda: 'Add to my calendar',
      join: 'Join the photo wall',
      answer: 'Answer the invitation',
      live: 'The party has started',
      tonight: 'On the night, come back to this page to share your photos on the party’s wall.',
      notOpen: 'The photo wall is not open yet.',
      over: 'This party is over. Thank you for coming.',
      cancelled: 'The party is cancelled. Replies are closed.',
      gone: 'This invitation is no longer available',
      goneSub: 'The host may have changed the link. Ask them for the new one.',
      report: 'Report this invitation',
      madeWith: 'Invitation made with EventSlide',
      otherTz: (when: string, place: string) => `That is ${when} in ${place}`,
      loading: 'Loading the invitation',
      failed: 'The invitation could not be loaded. Check your connection.',
      busy: 'A lot of people are opening this invitation right now. Try again in a moment.',
      retry: 'Try again',
      logoAlt: (title: string) => `Logo of ${title}`,
      programme: 'Programme',
      practical: 'Practical information',
      practicalKinds: {
        dress: 'Dress code',
        stay: 'Where to stay',
        travel: 'Getting there, parking',
        kids: 'Children',
        gifts: 'Gift list, kitty',
      },
      menu: 'On the menu',
      openLink: 'Open the link',
      addressAfterReply: (maybe: boolean) =>
        maybe
          ? 'The address shows once you answer “I’m coming” or “Maybe”.'
          : 'The address shows once you answer “I’m coming”.',
    },
    host: {
      crumb: 'Invitations',
      title: 'Invitations',
      formTitle: 'The text',
      titleLabel: 'Title',
      titleHint: (name: string) => `default: ${name}`,
      venueLabel: 'Venue',
      addressLabel: 'Address',
      addressHint: '2 lines',
      addressWarning:
        'Anyone who has the invitation link sees this address until the party is over.',
      messageLabel: 'Your message',
      messageCount: (count: number, max: number) => `${count} / ${max}`,
      lineCount: (count: number, max: number) => `${count} / ${max} lines`,
      languageLabel: 'Language of the invitation',
      languageHint: 'fixed labels only',
      linkIntro: 'Once switched on, the invitation has a link and a QR code.',
      activate: 'Switch the invitation on',
      activateNeedsDate: 'Add the date of the event to be able to switch the invitation on.',
      linkLabel: 'Link address',
      copy: 'Copy link',
      copied: 'Link copied.',
      copyFailed: 'The browser refused to copy. Select the link and copy it by hand.',
      rotate: 'Change the link',
      rotateTitle: 'Change the invitation link?',
      rotateBody:
        'The old link and the QR codes already printed will stop working. Remember to reprint and to send the new link. The code of the party does not change.',
      rotateConfirm: 'Change the link',
      rotated: 'New link. The old one no longer works.',
      /** The bar's menu of rarer acts (spec 54, 5.9). */
      more: 'More',
      cancelParty: 'Cancel the party',
      cancelTitle: 'Cancel the party?',
      cancelBody:
        'Guests who open the link see “The party is cancelled”. The page stays online, replies close, and everyone can still read or erase their own reply.',
      cancelMailNone: 'Nobody will be told by e-mail: no guest left an address.',
      cancelMailOne: '1 guest will be told by e-mail.',
      cancelMail: (count: number) => `${count} guests will be told by e-mail.`,
      cancelConfirm: 'Cancel the party',
      cancelDone: 'Party cancelled. Replies are closed.',
      cancelledStatus: 'The party is cancelled. Replies are closed.',
      restoreParty: 'Reinstate',
      restoreTitle: 'Reinstate the party?',
      restoreBody:
        'The invitation page is the page of a party that is on again. Replies stay closed: reopen them from the Replies page if you wish.',
      restoreMailNone: 'Nobody will be told by e-mail.',
      restoreMailOne: '1 guest who was told of the cancellation will get an e-mail.',
      restoreMail: (count: number) =>
        `${count} guests who were told of the cancellation will get an e-mail.`,
      cancelMailInviteOff:
        'The invitation is switched off: its page answers “not available” and nobody will be told by e-mail. The cancellation shows once you switch it on again.',
      restoreMailInviteOff: 'The invitation is switched off: nobody will be told by e-mail.',
      mailsOff: 'E-mails to guests are off for this event: nobody will be told by e-mail.',
      mailNoRelay: 'This installation cannot send e-mails: nobody will be told by e-mail.',
      mailNoStart: 'The invitation has no date: nobody will be told by e-mail.',
      restoreMailBegun: 'The party has already begun: nobody will be told it is back on.',
      mailUnknown: 'We could not check how many guests will be told by e-mail.',
      restoreConfirm: 'Reinstate the party',
      restoreDone: 'Party reinstated.',
      disable: 'Switch off',
      disabled:
        'Invitation switched off. The page answers “not available”; switching it on again gives the same link back.',
      enabled: 'Invitation switched on. The link and the QR code exist.',
      openNote:
        'As soon as you open the party, even as a test, the invitation page shows the button to join the wall.',
      formatsLabel: 'Invitation formats',
      tabPrint: 'Printed card',
      tabImage: 'Image to share',
      tabEmail: 'E-mail',
      locked: 'Add the date and switch the invitation on to share it.',
      nonexistentHour:
        'That time does not exist on that day in this zone (the clocks go forward). Choose another.',
      loadFailed: 'The invitations could not be loaded.',
      ownerOnly: 'Only the owner of the event writes the invitation.',
      printFormatLegend: 'Format',
      printFormatCard: 'A6 card · 4 per A4',
      printFormatA5: 'A5 · 2 per A4',
      shortLabel: 'Message on the card',
      shortCount: (count: number, max: number) => `${count} / ${max}`,
      shortAuto: 'auto',
      /* Spec 46: the circled word of the Cahier Seyès card, and what a card gives up to keep every text at 7 pt. */
      circledLegend: 'Circled word',
      circledHint:
        'The word the pen circles on the exercise-book card: one word of the short note.',
      circledAuto: 'Automatic',
      /* Spec 46 (Ronéo): the stamp's choice. */
      stampLegend: 'Stamp',
      stampHint: 'The stamp of the Mimeo card. “Free” is a claim: choose it only if entry is free.',
      /* Spec 46 (Bocal and Cuvée): the eco mode and the collar. */
      ecoLegend: 'Eco mode',
      ecoLabel: 'Print the gingham as a 25\u00a0% screen',
      ecoHint: 'The gingham lid stays readable and the ink load drops a notch.',
      collarLegend: 'Collar',
      collarLine: 'Rule',
      collarFull: 'Solid',
      collarHint:
        'The collar of the Vintage label card: a hairline rule, or a flat band of colour (heavy ink).',
      degradedDress:
        'So that everything fits at 7 pt or more on this design, the dress-code line is removed.',
      degradedProgramme:
        'So that everything fits at 7 pt or more on this design, the programme is removed.',
      degradedWord:
        'So that everything fits at 7 pt or more on this design, the short note is shortened.',
      degradedTooLong: 'This design has no room: shorten the title, the place or the address.',
      degradedHousehold: (name: string) =>
        `The household name “${name}” is too long for this design: shorten it, or choose another design.`,
      shortHint: 'The full message is on the invitation page.',
      shortReset: 'Back to the automatic word',
      printA5Help: 'For A5, print from Chrome, Edge or Firefox: Safari cannot turn the sheet.',
      photoHint:
        'The photo stays in this browser: EventSlide sends it nowhere, and another device will not see it.',
      photoNotKept:
        'The photo could not be kept on this device: it will be gone when you leave the page.',
      printButton: 'Print',
      previewLabel: 'Card preview',
      printPerHouseholdLegend: 'Cards for the households',
      printPerHouseholdFailed: 'The list of households could not be read.',
      printPerHouseholdStale:
        'The list of households could not be read again: nothing was printed. Check your connection and try again.',
      printHouseholdQrAlt: (name: string) => `QR code of the personal link of ${name}`,
      printPerHousehold: 'One card per household',
      printPerHouseholdHint: (households: number, sheets: number) =>
        `${households} ${households === 1 ? 'card' : 'cards'} to print, on ${sheets} ${sheets === 1 ? 'sheet' : 'sheets'}. The household’s name is on the card.`,
      printPerHouseholdPrivacy:
        'Each card’s QR opens its household’s personal link: hand the card to that household only. The secret link is not written anywhere in clear text.',
      printPerHouseholdPreview: 'The preview shows the first sheet; printing includes them all.',
      printHelp:
        'In the print window, choose a scale of 100% and no margins. The address is printed on the card: hand it only to the guests you chose.',
      lookTitle: 'The look',
      moreTitle: 'Address, note and language',
      moreAddress: 'address',
      moreMessage: 'note',
      photoNone: 'none',
      photoChosen: 'photo chosen',
      colourMore: 'More colours',
      colourAll: 'All colours',
      sharePanelTitle: 'Share and print',
      entryShareSummary: 'Card, image, e-mail, guest page',
      shareLocked: 'Add the date and switch the invitation on to share and print.',
      repliesSummary: (until: string | null, options: number) =>
        `${until === null ? 'Asked' : `Asked until ${until}`}\u00a0·\u00a0${options} ${options === 1 ? 'option' : 'options'}`,
      fieldProblem: (field: string, message: string) => `${field}: ${message}`,
      practicalTitle: 'Practical information',
      practicalNone: 'none',
      practicalHint:
        'What guests often ask: what to wear, where to stay, how to get there. Six blocks at most, in the order you choose.',
      practicalAdd: 'Add a block',
      practicalKinds: {
        dress: 'Dress code',
        stay: 'Where to stay',
        travel: 'Getting there, parking',
        kids: 'Children',
        gifts: 'Gift list, kitty',
        other: 'Other',
      },
      practicalTitleLabel: 'Block title',
      practicalTextLabel: 'Text',
      practicalUrlLabel: 'Link',
      practicalUrlHint: 'Optional. An address starting with https://',
      practicalUp: (name: string) => `Move “${name}” up`,
      practicalDown: (name: string) => `Move “${name}” down`,
      practicalRemove: (name: string) => `Remove “${name}”`,
      practicalFull: 'Six blocks at most.',
      practicalWarning:
        'These blocks are shown to anyone who has the link, even when the address is kept for those who come.',
      addressAfterReplyLabel: 'Show the address only to guests who answer “I’m coming”',
      addressAfterReplyHint:
        'The venue’s name stays visible. Once replies are closed, the address is shown to everyone. The e-mail and the printed card keep it.',
      addressAfterReplyNeedsReplies: 'Switch on the guests’ replies first.',
      repliesUnavailable: 'Settings not loaded',
      statusOn: 'Invitation on',
      statusOff: 'Invitation off',
      statusBarLabel: 'Invitation link',
      saving: 'Saving…',
      savedAuto: 'Saved',
      saveFailed: 'The last change was not saved.',
      saveRetry: 'Try again',
      leaveWarning: 'Changes to the invitation are not saved yet. Leave the page?',
      lockedTitle: 'Your invitation is not ready yet',
      lockedStepDate: 'Add the date of the event',
      lockedStepActivate: 'Switch the invitation on',
      lockedDateFocus: 'Enter the date',
      tabGuest: 'Guest page',
      guestStateLegend: 'Moment',
      guestStateUpcoming: 'Before the party',
      guestStateJoinable: 'During',
      guestStateOver: 'After',
      guestHelp:
        'What a guest sees after scanning the QR code or opening the link. On the night itself, the page leads to the photo wall.',
      guestOpen: 'Open the page',
      guestCopy: 'Copy the link',
      guestPreviewLabel: 'Preview of the guest page',
      previewEnlarge: 'See the preview full size',
      previewClose: 'Close the preview',
      lookLocked: 'The design, colour and photo are set here as soon as the invitation is ready.',
    },
    image: {
      sameLook: 'The design, colour and photo are set on the card screen, under “The look”.',
      formatLegend: 'Format',
      formatSquare: 'Square',
      formatStory: 'Story',
      addressLegend: 'Address on the image',
      addressLabel: 'Show the address',
      addressHint:
        'A story is seen by all your followers: without the address, only people with the link will see it.',
      textLabel: 'Text that goes with the image',
      textNote: 'this time only',
      share: 'Share',
      download: 'Download the image',
      copy: 'Copy the text',
      rendering: 'Preparing the image…',
      copied: 'Text copied.',
      copiedBeforeShare: 'Text copied: paste it under the image if the app did not keep it.',
      copyFailed: 'The text could not be copied: select it in the field.',
      renderFailed: 'The image could not be made on this device.',
      retry: 'Try again',
      revertText: 'Back to the automatic text',
      downloaded: 'Image downloaded.',
      shareFailed: 'Sharing did not go through: download the image and send it from your phone.',
      previewLabel: 'Image preview',
      help: 'On a phone, “Share” opens WhatsApp, Instagram, Messages… with the image and the text. The text is also copied, in case the app forgets it.',
      fileName: 'invitation',
    },
    email: {
      subjectLabel: 'Subject',
      bodyLabel: 'Message',
      bodyNote: 'this time only',
      counter: (length: number, max: number) =>
        `mailto link: ${length} / ${max} encoded characters`,
      counterCut: 'word cut, the end points to the page',
      open: 'Open in my mail app',
      copy: 'Copy the text',
      copied: 'Text copied.',
      copyFailed: 'The text could not be copied: select it in the field.',
      download: 'Download the image',
      rendering: 'Preparing the image…',
      renderFailed: 'The image could not be made on this device.',
      retry: 'Try again',
      revertText: 'Back to the automatic text',
      size: (kilobytes: number) => `${kilobytes} KB`,
      bccAdvice:
        'Put your guests in blind copy (Bcc) so their addresses are not shared with each other. EventSlide sends nothing and keeps no address.',
      previewLabel: 'Message preview',
      previewHeader: 'New message',
      previewTo: 'To',
      previewToValue: 'yourself',
      previewBcc: 'Bcc',
      previewBccValue: 'your guests',
      attachmentNote: '(if you attach it)',
      fileName: 'invitation',
    },
    card: {
      eyebrow: 'Invitation',
      more: 'All the details on the invitation page.',
      link: (link: string) => `Details and photo wall: ${link}`,
      entry: 'Entry: you',
      hourLabel: 'Time',
      placeLabel: 'Place',
      stubLine: 'All the details, and the photo wall on the night.',
      startLabel: 'Start',
      endLabel: 'End',
      storyTop: 'You’re invited',
      /* Spec 46 (Cahier Seyès): the words of the invitation cards. */
      subject: 'Subject:',
      replyBefore: 'Reply by',
      noted: 'Note the date',
      stampVenez: 'Come one, come all',
      stampFree: 'Free',
      programme: 'Programme:',
      forHousehold: 'For: ',
      /* Spec 46 (Carnet de bal): the programme's title and the last line of the dance card. */
      eveningProgramme: 'The programme for the evening',
      dance: 'Your dance:',
      /* Spec 46 (Bocal and Cuvée): the jar's and the bottle's mentions. */
      jarOccasions: 'Housewarming, Birthday, Party, Dinner, Brunch, Barbecue, Drinks, Reunion',
      jarDefault: 'House party',
      jarMadeOn: 'Made merry on',
      jarEatAt: 'To be enjoyed without moderation at',
      jarEatSoon: 'To be enjoyed without moderation soon',
      jarAddressSoon: 'address to follow',
      jarContains: 'Contains: friends',
      jarContainsMore: 'Contains: friends and good cheer',
      jarComposition: 'Ingredients:',
      jarDress: 'Suggested dress:',
      jarAdvice: 'Advice from the jar:',
      jarOpen: 'Open without delay:',
      cuveeCollar: 'Celebrated on the estate',
      cuveeVintage: 'Vintage',
      cuveeAppellation: 'Appellation Party Controlled',
      cuveeContent: 'Good-times content: 100\u00a0%',
      cuveeClean: 'No preservatives. Contains belly laughs.',
      cuveeTasting: 'Tasting notes:',
      cuveeLater: 'Place and time to follow.',
      dress: 'Dress code: ',
      replyLink: 'Reply: ',
      detailsLink: 'Details: ',
      infos: 'Details and photo wall',
      shareIntro: (title: string) => `${title}: you’re invited.`,
      mailHello: 'Hello,',
      mailIntro: (title: string) => `${title}, and you’re invited.`,
      whenLabel: 'When',
      whereLabel: 'Where',
      mailDetails: 'All the details, and the party’s photo wall on the night:',
      mailSubject: (title: string, day: string) => `Invitation: ${title}, ${day}`,
      mailMore: '(more on the invitation page)',
    },
  },

  /**
   * The menu of one event (`eventLayout/`): the three moments, one entry per subject, the phone's
   * tab bar, and the few words of the pages that only exist because the event page was cut up.
   */
  /**
   * The guests' replies on the invitation's page (spec 30): the guest's block. Read in the
   * invitation's language, like the rest of the page. The host's panel and page come with their own
   * namespaces in later pull requests.
   */
  rsvp: {
    guest: {
      title: 'Will you be there?',
      deadline: (day: string) => `Please reply before ${day}.`,
      yes: 'I’m coming',
      maybe: 'Maybe',
      no: 'I can’t make it',
      nameLabel: 'Your first and last name',
      namePlaceholder: 'So the host knows who you are',
      howManyLabel: 'How many of you?',
      howManyHint: (max: number) => `yourself included, ${max} at most`,
      adults: 'Adults',
      people: 'People',
      kids: 'Children',
      kidsHint: 'under 12',
      less: 'Fewer',
      more: 'More',
      dietLabel: 'Allergies or diet',
      dietHint: 'optional, seen only by the host',
      dietPlaceholder: 'E.g. gluten-free',
      messageLabel: 'A word for the host',
      optional: '(optional)',
      send: 'Send my reply',
      save: 'Save my changes',
      cancel: 'Cancel',
      notice:
        'Your reply is seen only by the host. It is erased at the latest two months after the party (or after the last change of its date, if later). You can change or delete it with your link.',
      showNameLabel: 'Show my first name to the other guests',
      mailLabel: 'E-mail me my link and news about the party',
      mailAddressLabel: 'Your e-mail address',
      mailHint:
        'An e-mail with your link is sent right away. The host never sees your address, and every e-mail lets you stop them in one click.',
      mailHeld: (masked: string) => `The e-mails for this party go to ${masked}.`,
      mailChangeLabel: 'A different address',
      mailStopLabel: 'Stop receiving e-mails for this party',
      recoverAsk: 'Already replied? Get my link',
      recoverLabel: 'The e-mail address you gave with your reply',
      recoverSend: 'Send me my link',
      recoverDone: 'If this address was given with a reply, an e-mail is on its way.',
      recoverBusy: 'Too many requests right now. Try again later.',
      recoverFailed: 'The request could not be sent. Try again.',
      recoverExpired: 'This link is no longer valid. Ask for a new one.',
      recoverOpenFailed: 'The link could not be opened: the connection failed. Try again.',
      recoverRetry: 'Try again',
      recoverEmpty: 'Enter the address given with your reply.',
      mailSent: (masked: string) => `An e-mail with your link is on its way to ${masked}.`,
      noticeNames:
        'Your reply is seen by the host. Only your first name can be shown to anyone who has the invitation link, if you tick the box. It is erased at the latest two months after the party (or after the last change of its date, if later). You can change or delete it with your link.',
      noticeCount:
        'Your reply is seen by the host. The number of people coming is shown to anyone who has the invitation link. It is erased at the latest two months after the party (or after the last change of its date, if later). You can change or delete it with your link.',
      showNameShown: (first: string) => `Will be shown: “${first}” (the first word of your name)`,
      recapShowName: 'Your first name is shown to the other guests',
      doneYes: (first: string) => `Got it, ${first}`,
      doneMaybe: 'Noted: maybe',
      doneNo: (first: string) => `Too bad, ${first}`,
      maybeSub: 'The host is counting on a firm answer before the party.',
      noSub: 'The host has received your reply. You can change your mind while replies are open.',
      recapYes: 'You’re coming',
      recapMaybe: 'Maybe',
      person: { one: 'person', other: 'people' },
      child: { one: 'child', other: 'children' },
      recapKids: (count: number, label: string) => `including ${count} ${label}`,
      proofCountOne: '1 person has said yes',
      proofCount: (count: number) => `${count} people have said yes`,
      proofNameOne: (name: string) => `${name} is coming`,
      proofNames: (names: string) => `${names} are coming`,
      proofNamesAndOne: (names: string) => `${names} and 1 other are coming`,
      proofNamesAndMany: (names: string, others: number) =>
        `${names} and ${others} others are coming`,
      recapNo: 'You’re not coming',
      recapDiet: (diet: string) => `Diet: ${diet}`,
      recapMessage: (message: string) => `Your word: ${message}`,
      edit: 'Change my reply',
      delete: 'Delete my reply',
      deleteAsk: 'Delete my reply?',
      deleteSub: 'The host will no longer see it. You can reply again while replies are open.',
      deleteYes: 'Yes, delete',
      deleted: 'Your reply is deleted.',
      linkTitle: 'To make changes from another device',
      copy: 'Copy link',
      copied: 'Link copied',
      closedTitle: 'Replies are closed',
      closedSub: 'A change? Please tell the host directly.',
      earlier: (summary: string) => `You had replied: ${summary}`,
      failed: 'Your reply could not be sent. Check your connection and try again.',
      busy: 'Many people are replying right now. Try again in a moment.',
      householdGreeting: (name: string) => `Hello ${name}`,
      householdPlaces: (n: number) =>
        n === 1 ? 'One place kept for you' : `${n} places kept for you`,
      householdFailed:
        'Your household’s link could not be read. Check your connection and try again.',
      householdRetry: 'Try again',
      householdIncomplete:
        'This household link is incomplete: it was probably cut off on the way. Copy it in full, or ask the host for it.',
      householdNotYours: 'Not your household?',
      replyNotYours: 'Not your reply?',
      olderReply: (name: string) =>
        `This device also keeps a reply saved under the name “${name}”.`,
      olderReplyDelete: 'Delete this reply',
      householdGone:
        'This household link no longer works. Ask the host for a new one, or answer below.',
      forgotten: 'This device can no longer find your reply: it was deleted or the link changed.',
      companionsLabel: 'First names of those coming with you',
      companionLabel: (n: number) => `Companion ${n}`,
      companionPlaceholder: 'First name',
      you: 'You',
      personLabel: (n: number) => `Person ${n}`,
      peopleLabel: 'Names and meals',
      firstNameLabel: 'Your first name',
      householdNameHint: (name: string) => `Without a first name, the reply goes under ${name}.`,
      mealPick: 'Choose a meal',
      myMeal: 'Your meal',
      mealsLabel: 'Meals',
      mealFor: (who: string) => `Meal for ${who}`,
      personFallback: (n: number) => `Person ${n}`,
      answerPick: 'Choose',
      recapCompanions: (names: string) => `With you: ${names}`,
      recapMeals: (meals: string) => `Meals: ${meals}`,
      recapAnswer: (label: string, value: string) => `${label}: ${value}`,
      recapAsked: (question: string, value: string) => `${question} ${value}`,
      momentsLabel: 'Which moments will you be there for?',
      momentsHint: 'at least one',
      recapMoments: (moments: string) => `Moments: ${moments}`,
      momentsGone: 'The moment you picked no longer exists: please pick one.',
      fullTitle: 'It is full',
      fullSub:
        'There is no place left. You can join the waiting list: the host tells you if a place frees up.',
      waitlistJoin: 'Join the waiting list',
      doneWaitlist: 'You are on the waiting list',
      waitlistSub:
        'The host tells you if a place frees up. You can change your mind while replies are open.',
      recapWaitlist: 'On the waiting list',
      limitedPlaces: 'Places are limited.',
      stayWaitlist: 'You stay on the waiting list until the host moves you up.',
      stayWaitlistChoice: 'Stay on the waiting list',
      trap: 'Leave this field empty',
      tooLarge: 'Your reply is too long to be sent. Please shorten your texts.',
    },
    host: {
      absentNote: 'Let guests who cannot come write a note in the guestbook',
      absentNoteHint:
        'A guest who answers no may leave a note, which goes through the guestbook’s moderation. The guestbook must be open.',
      title: 'Guests’ replies',
      stateOff: 'Not asked',
      stateOpen: 'Asked',
      stateClosed: 'Closed',
      needsInvite: 'Save the invitation first (title and date): replies are asked on its page.',
      askLabel: 'Ask for a reply',
      askHint: 'The “Will you be there?” block appears on the invitation’s page.',
      deadlineLabel: 'Deadline',
      deadlineHint:
        'Shown to guests. Replies stay open until the end of that day, then close: change the date to reopen them.',
      deadlineClear: 'Remove the deadline',
      closeAction: 'Close replies',
      reopenAction: 'Reopen replies',
      closedNote: 'Closed: the invitation’s page says “Replies are closed”.',
      closesOn: (date: string) =>
        `With no deadline, replies close when the party starts, on ${date}.`,
      erasedOn: (date: string) => `Replies will be erased on ${date}.`,
      offNote: 'Guests see the card without a reply form.',
      presetPartyNote: 'maybe, party size',
      presetWeddingNote: 'menus, first names',
      presetCustomNote: 'your choices',
      essentialsTitle: 'The essentials',
      moreOptionsTitle: 'More options',
      groupMeals: 'Meals and companions',
      groupPlaces: 'Places and visibility',
      groupAbsent: 'Note from those who can’t come',
      groupData: 'Your data and your guests’',
      summaryCompanions: 'first names',
      summaryMeals: (count: number) => `${count} menus`,
      summaryNone: 'no',
      summaryOneMoment: 'just one',
      summaryNoLimit: 'no limit',
      summaryPlaces: (count: number) => `${count} ${count === 1 ? 'place' : 'places'}`,
      summaryNothingShown: 'nothing shown',
      summaryCountShown: 'count shown',
      summaryNamesShown: 'first names shown',
      summaryYes: 'yes',
      summaryNo: 'no',
      summaryMore: 'read more',
      presetLabel: 'Kind of party',
      presetParty: 'Party',
      presetWedding: 'Wedding',
      presetCustom: 'Custom',
      presetHint:
        'A wedding does not offer “Maybe”, takes 6 people a reply and asks for the companions’ first names; a party, the opposite.',
      maybeLabel: 'Offer “Maybe”',
      maybeHint: 'Handy for a birthday, often removed for a wedding.',
      sizeLabel: 'Number of people',
      sizeHint: 'The guest says how many are coming, themselves included.',
      sizeMax: 'At most',
      sizeUnit: 'per reply',
      sizeRange: (min: number, max: number) => `Between ${min} and ${max}`,
      kidsLabel: 'Count children apart',
      kidsHint: 'Useful for the caterer and children’s menus.',
      dietLabel: 'Allergies and diets',
      dietHint: 'Optional free text. Health data: seen by you alone, erased with the replies.',
      saving: 'Saving…',
      saved: 'Saved',
      retry: 'Try again',
      loadFailed: 'The replies’ settings could not be loaded.',
      fewTitle: 'Why so little is required',
      few: 'A name and an answer are enough. Every extra field loses replies: questions come after the “yes”, on the same screen.',
      noContactTitle: 'No address, no number',
      noContact:
        'EventSlide sends no e-mail or text message. Guests keep their private link; you follow up from your own apps.',
      erasedTitle: 'Erased after the party',
      erased:
        'Replies disappear 30 days after the evening closes, or 60 days after it starts (or after the last change of its date, if later). Export them before.',
      previewName: 'Camille',
      archived: 'The event is archived: the settings can no longer change.',
      openUntil: (day: string) => `Replies are open until ${day}, included.`,
      closedByDate: 'Closed by the deadline: change it to reopen the replies.',
      reopenNeedsDate: 'The deadline has passed: change it to be able to reopen.',
      stateFull: 'Full',
      companionsLabel: 'Companions’ first names',
      companionsHint: 'The guest writes the first name of each person coming with them.',
      companionsNeedSize:
        'First names are asked for each person besides the guest: also switch on the number of people.',
      visibilityLabel: 'Who is coming',
      visibilityHint:
        'What the invitation page says about the replies, to anyone who has the link. Never the “no”, the “maybe”, the notes or the diets. At a small party, the number can reveal one person’s reply. Leaving “first names” withdraws the ticked boxes: guests will have to tick again.',
      visibilityOff: 'Nothing',
      visibilityCount: 'The number of people coming',
      visibilityNames: 'The number, and the first names of those who agree',
      mealsLabel: 'Choice of meals',
      mealsHint: 'One meal per person, asked only of those who come.',
      mealsOptionsLabel: 'The meals',
      mealsOptionsHint: 'One per line, 2 to 6.',
      questionsTitle: 'Your questions',
      questionsHint:
        'Three at most, asked of those who answer “yes” or “maybe”. Removing a question does not erase the answers already given.',
      questionAdd: 'Add a question',
      questionLabelLabel: 'The question',
      questionKindLabel: 'Type of answer',
      questionKindText: 'Free text',
      questionKindChoice: 'Choice',
      questionOptionsLabel: 'The choices',
      questionOptionsHint: 'One per line, 2 to 6.',
      questionRemove: (label: string) => `Remove the question “${label}”`,
      questionConfirm: 'Add the question',
      questionsFull: 'Three questions at most.',
      momentsTitle: 'Several moments',
      momentsHint:
        'For example a brunch and an evening. Four at most. Each guest ticks the moments they will attend; a household can be invited to some only. Removing a moment drops the guests’ choices for it.',
      momentAdd: 'Add a moment',
      momentLabelLabel: (n: number) => `Moment ${n}`,
      momentPlaceholder: 'E.g. Sunday brunch',
      momentRemove: (label: string) => `Remove the moment “${label}”`,
      momentsFull: 'Four moments at most.',
      momentRemoveTitle: (label: string) => `Remove the moment “${label}”?`,
      momentRemoveBody: (count: number) =>
        count === 0
          ? 'No reply has picked this moment. To fix a name, rename the moment instead of removing it.'
          : `${count} ${count === 1 ? 'reply has' : 'replies have'} picked this moment and will lose that choice. To fix a name, rename the moment instead of removing it.`,
      momentRemoveUnknown:
        'Replies already given for this moment will lose that choice. To fix a name, rename the moment instead of removing it.',
      momentRemoveYes: 'Remove the moment',
      momentDayLabel: 'Day',
      momentDaySame: 'The day of the party',
      momentDayAfter: (n: number) => (n === 1 ? 'The next day' : `${n} days later`),
      momentTimeLabel: 'Time',
      momentPlaceLabel: 'Place',
      momentPlaceHint: 'The venue’s name, shown to every guest.',
      capacityLabel: 'Limited places',
      capacityHint:
        'Beyond the number of people you set, a “yes” goes on the waiting list and you promote it by hand. What you add yourself is not limited.',
      capacityField: 'People at most',
      capacityFieldHint: 'from 1 to 2000, children included',
      presetConfirmTitle: 'Replace your settings?',
      presetConfirm: (kind: string) =>
        `Your choices for “Maybe”, the number of people, children and companions’ first names will be replaced by those of ${kind}.`,
      presetConfirmYes: 'Replace',
      presetKindParty: 'a party',
      presetKindWedding: 'a wedding',
    },
    /** The host's replies page (spec 30, lot 1). */
    absent: {
      offer: 'Leave a note in the guestbook',
      title: 'A note in the guestbook',
      hint: 'Your note is signed with your first name and goes through the event’s moderation before it is read.',
      label: 'Your note',
      signatureLabel: 'Signed',
      signatureHint:
        'Your first name, which you can change. Empty the field to sign “A guest who could not come”.',
      anonymous: 'A guest who could not come',
      send: 'Send my note',
      sent: 'Thank you, your note is sent.',
      sentSub: 'The organiser will read it.',
      unavailable: 'The guestbook is not taking notes at the moment.',
      already: 'You have already left a note.',
    },
    digest: {
      label: 'Get a summary by e-mail (at most one a day)',
      hint: 'Figures only, never the name of a guest.',
      offByAccount: 'You turned off the replies e-mails in Security and e-mails.',
      failed: 'The choice could not be saved. Try again in a moment.',
    },
    push: {
      // What the service worker shows (it has no locale table of its own: `lib/push/pushNotice.ts` holds the
      // same words, and a test holds the two together).
      noticeOne: 'One new reply',
      noticeMany: (count: number) => `${count} new replies`,
      noticeSome: 'New replies',
      label: 'Browser notification',
      hint: 'This browser tells you when replies come in, without saying who replied or what.',
      unsupported: 'This browser cannot show notifications.',
      addToHomeScreen:
        'On iPhone, first add EventSlide to your home screen, then open it from its icon: notifications only exist in the installed app.',
      denied:
        'Notifications are blocked for this site: allow them in the browser settings, then come back here.',
      failed: 'The notification could not be turned on. Try again in a moment.',
      offFailed: 'The notification could not be turned off. Try again in a moment.',
    },
    list: {
      crumb: 'Replies',
      title: 'Replies',
      loadFailed: 'The replies could not be loaded.',
      retry: 'Try again',
      settings: 'Settings',
      reply: { one: 'reply', other: 'replies', zero: 'replies' },
      person: { one: 'person', other: 'people', zero: 'people' },
      adult: { one: 'adult', other: 'adults', zero: 'adults' },
      child: { one: 'child', other: 'children', zero: 'children' },
      expected: { one: 'person expected', other: 'people expected', zero: 'people expected' },
      line: { one: 'row', other: 'rows', zero: 'rows' },
      menuNew: { one: 'new reply', other: 'new replies', zero: 'new replies' },
      deadlineSub: (d: string) => `deadline ${d}`,
      closedSub: 'replies closed',
      tilesLabel: 'The figures',
      tileYes: 'Coming',
      tileMaybe: 'Maybe',
      tileNo: 'Not coming',
      tileMaybeDetail: (replies: string, people: string) => `${replies} · ${people}`,
      adultsKids: (a: string, k: string) => `${a}, ${k}`,
      barSummary: (parts: string) => `How the replies split: ${parts}`,
      legendItem: (label: string, count: number, unit: string) => `${label}: ${count} ${unit}`,
      barUpTo: (n: number) => `, up to ${n} with the “maybes”`,
      tabsLabel: 'Filter the replies',
      tabAll: 'All',
      tabYes: 'Coming',
      tabMaybe: 'Maybe',
      tabNo: 'Not coming',
      searchLabel: 'Search a name',
      add: 'Add a reply',
      export: 'Export (spreadsheet)',
      colName: 'Name',
      colAnswer: 'Reply',
      colPeople: 'People',
      colDiet: 'Diet',
      colCompanions: 'With',
      colMeals: 'Meals',
      colMessage: 'Note',
      colReceived: 'Received',
      answerYes: 'Coming',
      answerMaybe: 'Maybe',
      answerNo: 'Not coming',
      answerWaitlist: 'Waiting list',
      none: '—',
      peopleKids: (a: number, k: number) => `${a} + ${k} kids`,
      mealCount: (meal: string, count: number) => `${meal} × ${count}`,
      showMore: (n: number) => `Show the ${n} others`,
      rowsOf: (s: number, t: number) => `${s} of ${t}.`,
      rowsAll: (n: number, w: string) =>
        `${n} ${w}. A reply received by phone or in person? “Add a reply” above the table.`,
      noneHere: 'No reply here.',
      emptyTitle: 'No reply yet',
      emptyBody:
        'Replies appear here as soon as your guests answer, with no need to reload the page.',
      emptyOff: 'You are not asking for replies yet. Switch them on in the invitation’s settings.',
      detailPeople: 'People',
      detailDiet: 'Diet',
      detailCompanions: 'Companions',
      detailMeals: 'Meals',
      detailShowName: 'First name shown to the guests',
      detailYes: 'Yes',
      detailMessage: 'Note',
      detailReceived: 'Received',
      sourceOpen: 'shared link',
      sourceHost: 'entered by you',
      sourceHousehold: 'household link',
      receivedVia: (d: string, s: string) => `${d} · ${s}`,
      edit: 'Edit',
      remove: 'Delete',
      deleteNote:
        'Deleting is for duplicates and joke replies: the shared link does not identify anyone. The guest’s private link then stops working.',
      closeDetail: 'Close',
      formAddTitle: 'Add a reply',
      formEditTitle: 'Edit the reply',
      formHint:
        'The guest’s own form, filled in by you: for a reply received by phone or in person. The limits on places do not hold you back.',
      formName: 'Name',
      formAnswer: 'Reply',
      formAdults: 'Adults',
      formKids: 'Children',
      formDiet: 'Diet or allergy',
      formCompanion: (n: number) => `Companion ${n}`,
      formMeal: (who: string) => `Meal for ${who}`,
      formQuestionNone: '—',
      formMessage: 'Note',
      formSave: 'Save',
      formSaving: 'Saving…',
      deleteTitle: (n: string) => `Delete ${n}’s reply?`,
      deleteBody: 'It disappears from the list and from the figures. This cannot be undone.',
      deleteYes: 'Delete',
      latestTitle: 'Latest replies',
      latestYes: (n: string) => `${n} is coming`,
      latestYesMany: (n: string, p: number) => `${n} is coming with ${p} people`,
      latestMaybe: (n: string) => `${n} may come`,
      latestNo: (n: string) => `${n} is not coming`,
      notifyTitle: 'Get told',
      notifyApp: 'Badge in the app',
      notifyAppHint: 'The number of new replies, on the “Replies” entry of the event’s menu.',
      notifyLive: 'Live table',
      notifyLiveHint: 'While it is open, it updates by itself at every reply.',
      notifyNoEmail: 'The instance sends no e-mail to guests.',
      mailToggleLabel: 'Offer guests to receive e-mails',
      mailToggleHint:
        'A box appears on the reply form. You never see the addresses, only how many guests gave one.',
      mailCountNone: 'No guest asked to receive news by e-mail.',
      mailCountOne: '1 guest will receive news by e-mail.',
      mailCount: (count: number) => `${count} guests will receive news by e-mail.`,
      mailUnsentOne: '1 e-mail to a guest could not be sent in time.',
      mailUnsent: (count: number) => `${count} e-mails to guests could not be sent in time.`,
      mailIcon: 'Will receive e-mails',
      mailFailed: 'The choice could not be saved. Try again in a moment.',
      catererTitle: 'Caterer',
      catererHint: 'What to tell them: those who are coming, without the “maybes”.',
      catererAdults: 'Adults',
      catererKids: 'Children',
      catererMaybe: 'Maybe (not counted)',
      catererMeals: 'Meals',
      catererNoMeals: 'No meal chosen yet.',
      catererDiets: 'Diets and allergies',
      catererPrivate: 'Health data: seen by you alone, never on the guests’ page.',
      catererExport: 'Export for the caterer (CSV)',
      catererPrint: 'Print the list',
      printTitle: (event: string) => `Guests who are coming · ${event}`,
      printConfidential: 'Confidential document: it contains diets.',
      printTotals: (adults: number, kids: number) => `Adults: ${adults} · Children: ${kids}`,
      printPeople: (n: number) => `People: ${n}`,
      colMoments: 'Moments',
      detailMoments: 'Moments',
      formMoments: 'Moments',
      momentsTitle: 'By moment',
      momentLine: (label: string, yes: string, maybe: string | null) =>
        `${label}: ${yes}${maybe === null ? '' : ` (+ ${maybe} maybe)`}`,
      catererMoments: 'By moment',
      printMoments: 'Moments',
      momentNoneLine: (people: string) => `No moment: ${people}`,
      formMomentsHint: 'at least one, for those who come',
      tabWaitlist: 'Waiting list',
      tileWaitlist: 'Waiting list',
      promote: 'Promote',
      detailWaitlistHint: 'On the waiting list: this reply does not count in the places.',
      promoteOver: (capacity: number) => `This promotion goes past the capacity of ${capacity}.`,
      promoteAnyway: 'Promote anyway',
      promoteMail: 'Confirm and notify by e-mail',
      promoteMailAnyway: 'Confirm anyway and notify by e-mail',
      promoteMailHeld: 'The guest’s e-mail will go out as soon as the day’s sending limit allows.',
      promoteMailUnsent:
        'The guest’s e-mail could not be sent. The reply is confirmed all the same.',
      overCapacity: (capacity: number) => `over the capacity of ${capacity}`,
      waitlistOrderHint: 'Oldest first: promote in this order.',
      tileNoReply: 'No reply yet',
      tileNoReplyDetail: (households: string, places: number) => `${households} · ${places} places`,
      household: { one: 'household', other: 'households', zero: 'households' },
      guests: 'Guest list',
      detailHousehold: 'Household',
      detailHouseholdNone: 'No household',
      detailHouseholdHint: 'File this reply under a household of your list.',
      detailHouseholdFile: 'File',
      detailHouseholdUnfile: 'Detach',
    },
    households: {
      title: 'Guest list',
      backToReplies: 'Replies',
      intro:
        'Optional. Enter your households (a name and a number of places, never an e-mail address or a phone number). Each household gets its personal link. EventSlide sends nothing: you remind from your own apps.',
      loadFailed: 'The list could not be loaded.',
      retry: 'Try again',
      summary: (households: number, places: number) =>
        `${households} ${households === 1 ? 'household' : 'households'} · ${places} ${places === 1 ? 'place' : 'places'}`,
      filtersLabel: 'Filter the list',
      filterAll: 'All',
      filterPending: 'No reply',
      filterAnswered: 'Replied',
      searchLabel: 'Search a household',
      add: 'Add a household',
      importList: 'Paste a list',
      remindAll: (n: number) => `Remind the ${n} who have not replied`,
      colMoments: 'Moments',
      momentsAll: 'All',
      formMoments: 'Moments invited to',
      formMomentsHint: 'By default a household is invited to every moment.',
      colHousehold: 'Household',
      colPlaces: 'Places',
      colStatus: 'Reply',
      colLink: 'Personal link',
      statusPending: 'No reply yet',
      statusReminded: (date: string) => `Reminded on ${date}`,
      statusYes: (people: number) => `Coming · ${people}`,
      statusMaybe: (people: number) => `Maybe · ${people}`,
      statusNo: 'Not coming',
      statusWaitlist: 'Waiting list',
      copyLink: 'Copy the link',
      linkCopied: 'Link copied.',
      copyFailed: (link: string) => `Copying did not work. Copy the link by hand: ${link}`,
      edit: 'Edit',
      remove: 'Delete',
      rotate: 'Change the link',
      moreFor: (name: string) => `More actions for ${name}`,
      viewReply: 'See the reply',
      noneHere: 'No household here.',
      emptyTitle: 'No household yet',
      emptyBody:
        'Add a household, or paste your list in one go: one line per household, “Martin family ; 4”.',
      noInvite: 'Save the invitation first: each household’s link depends on it.',
      noInviteLink: 'Open the invitation',
      formAddTitle: 'Add a household',
      formEditTitle: 'Edit the household',
      formHint: 'A name and the number of places you keep for it. Nothing else.',
      formName: 'Household name',
      formNamePlaceholder: 'E.g. The Martin family',
      formPlaces: 'Places',
      formPlacesHint: 'from 1 to 10',
      formSave: 'Save',
      formSaving: 'Saving…',
      importTitle: 'Paste a list',
      importHint:
        'One line per household: “Martin family ; 4”. A list copied from a spreadsheet works too (the name, a tab, the places). Without a number, a household has one place. 300 lines at most.',
      importLabel: 'Your list',
      importPlaceholder: 'Martin family ; 4\nLea Durand ; 2',
      importSubmit: 'Add these households',
      importSending: 'Adding…',
      importDone: (n: number) => (n === 1 ? '1 household added.' : `${n} households added.`),
      importNothing: 'No household to add.',
      importSkippedTitle: 'Lines left out',
      importSkippedLine: (line: number, reason: string) => `Line ${line}: ${reason}`,
      importReasons: {
        name: 'empty name, or more than 80 characters',
        places: 'places must be written as a number from 1 to 10',
        duplicate: 'name already in the list',
      },
      importClose: 'Close',
      deleteTitle: (name: string) => `Delete “${name}”?`,
      deleteBody:
        'The household leaves the list and its link stops working. Its reply, if it gave one, stays among the replies.',
      deleteYes: 'Delete the household',
      rotateTitle: (name: string) => `Change the link of “${name}”?`,
      rotateBody:
        'The old link, and a card printed with it, stops working at once. The household’s reply stays.',
      rotateYes: 'Change the link',
      reminderTitle: 'Guided reminder',
      reminderClose: 'Close the reminder',
      reminderProgress: (i: number, n: number) => `${i} of ${n} without a reply`,
      reminderMessageLabel: 'Message',
      reminderEditable: 'editable',
      reminderWhatsapp: 'WhatsApp',
      reminderSms: 'SMS',
      reminderEmail: 'E-mail',
      reminderCopy: 'Copy',
      reminderCopied: 'Message copied.',
      reminderPrevious: 'Previous',
      reminderNext: 'Next',
      reminderNote:
        'WhatsApp, SMS and e-mail open with the message ready: you pick the contact in your app. EventSlide knows no number and no address.',
      reminderArchived: 'The event is archived: no more reminders are possible.',
      reminderLoading: 'Loading the invitation…',
      reminderInviteFailed: 'The invitation could not be read.',
      reminderNoteMarked: 'The “reminded” note is saved as soon as you click a channel.',
      reminderAllDone: 'Everyone has replied.',
      reminderNoLink: 'Save the invitation first: without a link there is nothing to send.',
      reminderNoteFailed: 'The “reminded” note could not be saved.',
      reminderSubject: (title: string) => `Quick reminder: ${title}`,
      reminderMessage: (
        name: string,
        title: string,
        deadline: string | null,
        link: string | null,
      ) =>
        `Hello ${name}, a quick reminder: ${title}. Could you tell us whether you are coming${deadline === null ? '' : ` before ${deadline}`}? Two taps are enough:${link === null ? '' : `\n${link}`}`,
    },
  },

  /** The evening’s one date (spec 54): the form of the settings and of the invitation. */
  eveningDate: {
    dayLabel: 'Date of the event',
    timeLabel: 'Time',
    endLabel: 'End',
    zone: (zone: string) => `Time zone: ${zone}`,
    zoneChange: 'change time zone',
    zoneLabel: 'Time zone',
    zoneHint:
      'The one where the party is. The times you typed stay as they are when you change it.',
    save: 'Save the date',
    saveAndTell: (n: number) => (n === 1 ? 'Save and tell 1 guest' : `Save and tell ${n} guests`),
    saved: 'The date has been saved.',
    willMail: (n: number) =>
      n === 1
        ? 'The guest who replied and left an email will receive “The invitation has changed”, about two hours after you save.'
        : `The ${n} guests who replied and left an email will receive “The invitation has changed”, about two hours after you save.`,
    capReached:
      'Three change emails have already been sent: your guests will not be told. The invitation page will show the new date.',
    nobodyPage: 'Nobody will be told by email. The invitation page will show the new date.',
    nobody: 'Nobody will be told by email.',
    pastDate: 'This date has already passed: nobody will be told by email.',
    willMailLater: (n: number, when: string) =>
      n === 1
        ? `The guest who replied with their e-mail will receive “The invitation has changed” from ${when}.`
        : `The ${n} guests who replied with their e-mail will receive “The invitation has changed” from ${when}.`,
    tooClose:
      'The evening is too close: the e-mail would not arrive in time, so nobody will be told.',
    noticeUnknown: 'We cannot tell whether your guests will be told by email.',
    openStays: (when: string) =>
      `Opening stays scheduled for ${when}. It does not follow the date of the event.`,
    closeStays: (when: string) =>
      `The end stays scheduled for ${when}. It does not follow the date of the event.`,
    deadlineClosed: (day: string) =>
      `Replies have been closed since the reply deadline, ${day}. Changing the date does not reopen them.`,
    deadlineAfter: (day: string) =>
      `The reply deadline, ${day}, does not move. It no longer comes before the party: replies will close when the party starts.`,
    deadlineStays: (day: string) => `The reply deadline stays ${day}.`,
    seeReplies: 'See the replies',
    removeWhileOn: 'The invitation is switched on: switch it off before removing the date.',
    leaveWarning: 'The date of the event is not saved. Leave the page?',
    noDate: 'No date',
  },

  /* The preparation checklist of a draft (spec 38). */
  preparation: {
    title: 'Prepare the evening',
    eyebrowLate: 'It’s time',
    next: 'Next step',
    continue: 'Continue',
    seeAll: 'See the whole checklist',
    otherSteps: 'Other steps',
    why: {
      schedule: 'The date sets the rest: invitations, automatic opening and closing.',
      appearance: 'Colours, mood and logo: what your guests and the room will see.',
      moderation: 'Decide whether photos go through you before they reach the screen.',
      invitations:
        'Venue, welcome message and online replies. Your guests get the invitation weeks ahead.',
      rsvps: 'Know who is coming, the diets, the menus. Opens with the invitation.',
      print: 'The QR code for the tables, ready to print.',
      rehearsal: 'A real photo along the real path, then erased.',
      moderator: 'Someone to approve photos while you dance.',
    },
    from: (date: string) => `from ${date}`,
    partial: 'wall open · photo to send',
    daysUntil: (days: number) =>
      days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`,
    firstEvent: {
      hint: 'Three steps to be ready on the day.',
      essentials: 'The essentials: the date, the look and who sees the photos first.',
      invite: 'Inviting: the invitation, then the replies, a few weeks ahead.',
      dayOf:
        'The day itself: cards to print, the dress rehearsal and the moderators, the week before.',
    },
    count: (done: number, total: number) => `${done} of ${total}`,
    lines: {
      schedule: 'Date of the event',
      appearance: 'Look',
      moderation: 'Who sees the photos first',
      invitations: 'Invitations',
      rsvps: 'Replies',
      print: 'Cards and poster',
      rehearsal: 'Test my event',
      moderator: 'Moderators',
    },
    pageIntro:
      'Everything that is done before the guests arrive. The list ticks itself when it is done; it sends nothing to anyone.',
    groups: {
      essentials: 'The essentials',
      invite: 'Invite',
      dayOf: 'The day itself',
    },
    groupNow: 'advised right now',
    groupDone: 'done',
    fold: 'Fold what is done',
    unfold: 'Unfold what is done',
    others: 'Other pages',
    go: {
      schedule: 'Choose the date',
      appearance: 'Choose the look',
      moderation: 'Choose the setting',
      invitations: 'Create the invitation',
      rsvps: 'See the replies',
      print: 'Print',
      rehearsal: 'Do the rehearsal',
      moderator: 'Invite',
    },
    edit: 'Edit',
    resume: 'Resume',
    chosen: {
      appearance: (name: string) => `${name} look`,
      moderationManual: 'You approve every photo before the screen',
      moderationAuto: 'Photos reach the screen without approval',
      invitationOn: 'Invitation on',
      invitationDeclined: 'No invitation for this event',
      rsvps: 'Guests are on the list or have replied',
      doneOn: (when: string) => `Done on ${when}`,
    },
    chips: {
      wallOpen: 'Wall open',
      wallNotYet: 'Wall not open yet',
      photoSeen: 'Test photo seen on the wall',
      photoNotYet: 'Test photo not seen yet',
    },
    byTemplate: 'set by the template, check it if needed',
    byTemplateLead: 'Set by the template, check if needed:',
    undo: 'Undo this choice',
    liveNote: 'The event is open: the list is for reading and is no longer edited here.',
    barTodo: (count: string, line: string) => `${count} · ${line}: to do`,
    barDone: (count: string, line: string) => `${count} · ${line}: done`,
    barLabel: 'This step of the list',
    barNext: 'Next:',
    optional: 'Optional',
    done: 'Done',
    loading: 'Loading the checklist…',
    keepAppearance: 'Keep this one',
    keepModeration: 'Keep this setting',
    noInvitation: 'No invitation',
    allReady: 'Everything is ready for your evening',
    review: 'Review the checklist',
    remaining: (count: number) =>
      count === 1 ? '1 thing left to check' : `${count} things left to check`,
    testLink: 'Test my event',
    wallBanner: 'Preparation mode: guests cannot send photos yet',
    testPill: 'Test',
    test: {
      title: 'Test my event',
      intro:
        'A dress rehearsal: a real test photo goes through the real path (QR code, moderation, wall), then it is erased without a trace.',
      unavailable: 'The test is only possible for an event that is being prepared or open.',
      back: 'Back to the event',
      moderatorOnly: 'The test is for the event’s organiser only.',
      starting: 'Getting the test ready…',
      stepName: (n: number) => `Step ${n}`,
      wallTitle: 'Open the wall on a screen',
      wallSeen: 'The wall is open on a screen.',
      wallOpen: 'Open the wall',
      wallCopy: 'Copy the wall link',
      wallCopied: 'Wall link copied',
      wallPhoneHint:
        'A phone is not the screen: send this link to the computer that will be the screen.',
      wallNeedsTest:
        'The wall of an event being prepared only opens during a test: start it first.',
      liveAutoWarning:
        'Your event is open and moderation is automatic: the test photo will appear on the public wall, in front of everybody, until you are done.',
      sendTitle: 'Send a photo with your phone',
      start: 'Start the test',
      restart: 'Start again',
      scan: 'Scan this code with your phone.',
      openOnPhone: 'Open the guest link on this phone',
      copyInvite: 'Copy the guest link',
      inviteCopied: 'Guest link copied',
      privateWindow: 'No phone at hand? Open this link in a private window or in another browser.',
      erasedNotice:
        'This photo is a test. It will be erased as soon as you are done, and it will never appear in the album, the book or the statistics.',
      validUntil: (when: string) => `This link is valid until ${when}.`,
      qrLabel: 'QR code of the test link',
      linkLost: 'A test is running, but its link is only shown once. Start again to get a new one.',
      startLimited: (minutes: number) =>
        t.count(minutes, {
          one: `Too many tests started. Try again in ${t.number(minutes)} minute.`,
          other: `Too many tests started. Try again in ${t.number(minutes)} minutes.`,
        }),
      moderationTitle: 'Watch it go through moderation',
      waitingPhoto: 'Waiting for your photo…',
      pendingPhoto:
        'The photo is waiting for your decision. This is what your moderators will see.',
      validate: 'Approve the test photo',
      publishedPhoto: 'It is published.',
      autoPublished: 'Moderation is automatic: the photo is published straight away.',
      rejectedPhoto: 'You rejected it. The test stops here: it will not reach the wall.',
      lookTitle: 'Look at the wall',
      needWall: 'Open the wall first.',
      notYetOnWall: 'The photo is not on the wall yet.',
      onWall: 'Your photo is on the wall. Can you see it?',
      yes: 'Yes, everything works',
      no: 'No, I cannot see it',
      causesTitle: 'The most common causes',
      causeOtherEvent: 'The wall is open on another event.',
      causeSleeping: 'The wall’s tab is asleep: bring it to the front for a moment.',
      causeBlocker: 'A content blocker stops the wall from updating.',
      abandon: 'Erase and give up',
      eraseTest: 'Erase the test',
      newLink: 'New link',
      finished:
        'Test finished. The test photo is erased: nothing is left in the album, the book or the statistics.',
      abandoned: 'Test abandoned. The test photo is erased.',
    },
    guest: {
      banner: 'Test photo: it will be erased',
      title: 'Send your test photo',
      intro: 'Pick a photo. It will go to the event’s screen, then be erased.',
      pick: 'Pick a photo',
      sending: 'Sending…',
      sent: 'Photo sent. Look at the screen of whoever is running the test: you can close this page.',
      joining: 'Opening the test…',
      noLink: 'To run the test, scan the QR code on the test page with this phone.',
      retry: 'Try again',
    },
  },

  eventMenu: {
    label: 'Event menu',
    tabBar: 'Event navigation',
    /** The workshops' button that opens the whole menu (spec 54). */
    open: 'Menu',
    home: 'Home',
    /** Beside the moment the event is in. */
    current: 'now',
    moments: {
      before: 'Get ready',
      during: 'During the party',
      after: 'After the party',
    },
    /** The phone's tab bar, where four words share one line. */
    momentsShort: {
      before: 'Get ready',
      during: 'Party',
      after: 'After',
    },
    momentIntros: {
      before: 'What to set up before your guests arrive.',
      during: 'What happens during the party.',
      after: 'What you keep from the party.',
    },
    /** Beside an entry whose line of the preparation is done (read out, never alone). */
    prepared: 'done',
    sections: {
      appearance: 'Appearance',
      access: 'QR code and link',
      print: 'Cards and poster',
      rehearsal: 'Test my event',
      invitations: 'Invitations',
      rsvps: 'Replies',
      missions: 'Photo missions',
      moderators: 'Moderators',
      moderation: 'Moderation',
      wall: 'Room screen',
      remote: 'Screen remote',
      announcements: 'Announcements',
      challenge: 'Timed challenge',
      guestbook: 'Guestbook',
      reveal: 'Reveal',
      telegram: 'Telegram',
      guests: 'Guests',
      album: 'Album to download',
      bestOf: 'Best-of',
      book: 'Photo book',
      share: 'Share the album',
      stats: 'Statistics',
      settings: 'Settings',
    },
    /** One line under each entry, on the lists of the moments' pages. */
    hints: {
      appearance: 'Ambiance, colour and logo',
      access: 'The code, the link and the QR code to get in',
      print: 'The QR code for the tables',
      rehearsal: 'A real photo, end to end',
      invitations: 'The invitation and its link',
      rsvps: 'Who comes, and how many',
      missions: 'Photo ideas to take on',
      moderators: 'Moderate as a team',
      moderation: 'What reaches the screen',
      wall: 'Open it on the projector',
      remote: 'Pause, featured photo, QR code',
      announcements: 'A message for the whole room',
      challenge: 'A timed photo challenge',
      guestbook: 'The words your guests left',
      reveal: 'When the photos appear',
      telegram: 'The group linked to the party',
      guests: 'Who joined the party',
      album: 'Every photo, in one file',
      bestOf: 'Your favourite photos',
      book: 'A photo book to print',
      share: 'A link for those who missed it',
      stats: 'Who posted what, and when',
      settings: 'Date and time, who sees the photos, screen',
    },
    newTab: 'opens a new tab',
    notHere: 'This page does not exist for this party.',
    /** A page only the organiser has, reached by a moderator at its address: a matter of right, not of existence. */
    ownerOnly: 'This page is for the party’s organiser only.',
    backHome: 'Back to the party’s home',
    albumTitle: 'The album',
    albumIntro: 'Every published photo and video, in one ZIP file.',
    dangerTitle: 'Delete the party',
  },
  /* The photo book's own page (spec 26): the live preview beside the settings. */
  bookPage: {
    back: 'Back to the event',
    groupTexts: 'Texts',
    groupPrint: 'Print',
    groupNoTitle: 'No title',
    groupCoverBy: (name: string) => `photo by ${name}`,
    groupStyleSummary: (name: string, hint: string) => `${name} · ${hint}`,
    groupContentWords: {
      shownAuthors: 'first names',
      shownCaptions: 'captions',
      shownGuestbook: 'guest book',
      shownMissions: 'missions',
      shownTimeline: 'the evening’s curve',
      shownHourFooter: 'time at the foot of pages',
    },
    groupTextsSummary: (chapters: number, captions: number, dedication: boolean) =>
      `${dedication ? 'A dedication' : 'No dedication'}, ${t.number(chapters)} ${chapters === 1 ? 'chapter' : 'chapters'}, ${t.number(captions)} ${captions === 1 ? 'caption' : 'captions'}`,
    groupTextsHint: 'The dedication, chapter names and captions are written page by page.',
    groupPrintScreen: 'PDF to read and to send',
    groupPrintBoth: (preset: string) => `PDF to send and printer version (${preset})`,
    counts: (pages: number, photos: number) =>
      `${t.number(pages)} pages, ${t.number(photos)} ${photos === 1 ? 'photo' : 'photos'}`,
    stripStart: 'Opening',
    stripEnd: 'End',
    coverLegend: 'Cover',
    previewLabel: 'Book preview',
    openHint: 'Choose a photo or a text to edit it.',
    previewNote: 'Preview: the final layout is made when the book is created.',
    summary: (pages: number, photos: number, style: string) =>
      `${t.count(pages, { one: `${t.number(pages)} page`, other: `${t.number(pages)} pages` })} · ${t.count(photos, { one: `${t.number(photos)} photo`, other: `${t.number(photos)} photos` })} · ${style} style`,
    refreshing: 'Updating the preview…',
    failed: 'The preview could not be loaded.',
    retry: 'Try again',
    empty:
      'No photo is published yet. The book is made from published photos: publish some from moderation.',
    unsupported: 'The photo book is not available on this server.',
    prev: 'Previous pages',
    next: 'Next pages',
    cover: 'Cover',
    inside: 'Inside of the cover',
    backCover: 'Back cover',
    pageNumber: (n: number) => `Page ${n}`,
    pageNumbers: (a: number, b: number) => `Pages ${a} and ${b}`,
    pageList: 'Go to a page',
    pageOf: (k: number, n: number) => `Page ${k} of ${n}`,
    spreadPosition: (k: number, n: number) => `Spread ${k} of ${n}`,
    backCoverPrintOnly: 'Back cover: in the print-shop version only',
    stripLabel: 'Spreads',
    stripItem: (label: string) => `Go to: ${label}`,
    big: 'Leaf through',
    queued: 'Waiting for its turn…',
    running: 'Laying out the book on the server…',
    workingNote: 'Your book is being prepared. You can leave the page: it will be waiting here.',
  },

  bookEditor: {
    open: 'Edit page by page',
    opening: 'Opening the draft…',
    gone: 'The draft no longer exists.',
    goneBack: 'Back to the book',
    noPhotoLeft: 'There is no photo left in this book.',
    saved: 'Changes saved',
    saving: 'Saving…',
    textUnsaved: 'Text not saved',
    validateUnsaved: 'A text is not saved: try again before creating the book.',
    undo: 'Undo',
    redo: 'Redo',
    undone: 'Change undone.',
    redone: 'Change redone.',
    browse: 'Leaf through',
    validate: 'Create the book',
    editAgain: 'Edit again',
    revert: 'Back to the automatic book',
    revertTitle: 'Go back to the automatic book?',
    revertHint:
      'The draft and your changes are deleted. A PDF that is already ready stays available to download.',
    changedElsewhere: 'The book was changed elsewhere. We reloaded the latest version.',
    badgeDraft: 'Draft',
    badgeValidated: 'Approved · what you see is what gets printed',
    proofTitle: 'Book check',
    proofIntro:
      'Read the book as it will be printed. Red points stop you from creating it, yellow ones are worth a look.',
    proofCounts: 'Result of the checks',
    tileRed: 'to fix',
    tileYellow: 'to check',
    tileGreen: 'checks passed',
    proofClear: 'Nothing to fix: you can create the book.',
    groupRed: 'To fix before creating the book',
    groupYellow: 'To check',
    groupAcked: 'Left as they are',
    newPhotos: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} photo arrived since the draft: it is waiting in the tray.`,
        other: `${t.number(count)} photos arrived since the draft: they are waiting in the tray.`,
      }),
    seePage: (page: number) => `Go to page ${page}`,
    makeSmaller: 'Make it smaller',
    changeLayout: 'Change the layout',
    leaveAsIs: 'Leave as it is',
    checkAgain: 'Check again',
    dpiBlockTitle: 'Photo too small for this spot',
    dpiBlockBody: (author: string, width: number, height: number, dpi: number) =>
      `${author} sent it at ${t.number(width)} × ${t.number(height)} px: ${t.number(Math.round(dpi))} dpi printed here, 150 at least.`,
    dpiWarnTitle: 'Photo a little soft when large',
    dpiWarnBody: (author: string, dpi: number) =>
      `${author}’s photo is at ${t.number(Math.round(dpi))} dpi here: 200 gives a sharp print.`,
    overflowTitle: 'A text does not fit',
    overflowBody: (name: string) => `${name} does not fit in its place: shorten it.`,
    emptyPageTitle: 'Empty text page',
    emptyPageBody: 'Write something on it or delete it.',
    captionNoBoxTitle: 'Caption not printed',
    captionNoBoxBody: (author: string) => `This layout has no room for ${author}’s caption.`,
    captionLongTitle: 'Caption too long',
    captionLongBody: (author: string) =>
      `${author}’s caption will be printed smaller than the others.`,
    emojiDroppedTitle: 'Emoji not printed',
    emojiDroppedBody: (count: number) =>
      count === 1
        ? 'One text will lose its emoji: the book does not print them.'
        : `${count} texts will lose their emoji: the book does not print them.`,
    lettersDroppedTitle: 'Characters not printed',
    lettersDroppedBody: (count: number) =>
      count === 1
        ? 'One name or text has characters the book cannot print (Arabic, Hebrew or Chinese, for example): they will be left out.'
        : `${count} names or texts have characters the book cannot print (Arabic, Hebrew or Chinese, for example): they will be left out.`,
    hostLettersBody: (name: string) =>
      `${name} contains characters the book cannot print (Arabic, Hebrew or Chinese, for example): they will be removed.`,
    guestbookOutTitle: 'Guest book words not printed',
    guestbookOutBody: (count: number) =>
      t.count(count, {
        one: `${t.number(count)} guest book message does not fit in the book.`,
        other: `${t.number(count)} guest book messages do not fit in the book.`,
      }),
    printTooLongTitle: 'Too many pages for the print version',
    printTooLongBody: (pages: number) =>
      `With ${t.number(pages)} pages, the book will have no print version.`,
    otherTitle: 'A point to check',
    texts: {
      title: 'The title',
      subtitle: 'The subtitle',
      back: 'The back cover text',
      thanksTitle: 'The thanks heading',
      endNote: 'The closing note',
      dedication: 'The dedication',
      chapterTitle: (chapter: number) => `The title of chapter ${chapter}`,
      chapterSubtitle: (chapter: number) => `The subtitle of chapter ${chapter}`,
      dedicationSignature: 'The dedication’s signature',
      textPageTitle: 'The title of a text page',
      textPage: 'The text of an added page',
      mission: 'The prompt of a mission',
      programmeLabel: 'The name of a moment in the invitation’s programme',
      programmePlace: 'The place of a moment in the invitation’s programme',
      other: 'A text',
    },
    editHint: 'Choose a photo in the book. Drag a photo onto another spot to swap them.',
    checkChip: (count: number) => `${t.number(count)} to check`,
    proofClose: 'Close the proofreading',
    factCheckSee: 'See them',
    arrivalNotice:
      'You are now editing this book. Photos published from now on do not join it by themselves.',
    arrivalDismiss: 'Got it',
    openCover: 'Edit the cover',
    openText: 'Edit this text',
    openPhoto: (name: string) => `Edit the photo by ${name}`,
    photoHeading: 'Photo',
    fsEnter: 'Full screen',
    fsExit: 'Leave full screen',
    fsModes: 'Mode',
    fsEdit: 'Edit',
    fsBrowse: 'Browse',
    fsPages: 'Pages',
    fsTools: 'Photo actions',
    fsCaption: 'Caption',
    fsLayout: 'Layout',
    fsReplace: 'Replace',
    fsSwap: 'Swap',
    fsCrop: 'Crop',
    fsEnlarge: 'Enlarge',
    fsShrink: 'Shrink',
    fsCover: 'Cover',
    fsUncover: 'Not the cover',
    fsRemove: 'Remove',
    fsRemoveMission: 'Remove mission',
    fsClose: 'Close',
    fsMissions: 'Missions taken out',
    fsSwapping: 'Touch the photo to swap it with.',
    closeSheet: 'Close the photo panel',
    photoOf: (name: string) => `Photo by ${name}`,
    photoPage: (page: number) => `page ${page}`,
    photoHearts: (hearts: number) =>
      `${t.count(hearts, { one: `${t.number(hearts)} heart`, other: `${t.number(hearts)} hearts` })}`,
    stripCover: 'Cover',
    resolutionSharp: 'Sharp in print',
    resolutionWarn: 'A little soft when large',
    resolutionBlock: 'Too small for this spot',
    replaceHint: 'Replace: choose a photo below.',
    moveHint: 'Swap: touch the photo to swap it with.',
    replaceBySwap: 'All your photos are already in the book: touch the one to swap it with.',
    replaceNothing: 'All your photos are already in the book: none can take this place.',
    cancel: 'Cancel',
    actions: 'Actions',
    replace: 'Replace…',
    move: 'Swap with…',
    crop: 'Crop',
    cover: 'Use as cover',
    uncover: 'Remove from cover',
    remove: 'Remove from the book',
    layoutHeading: (page: number) => `Layout of page ${page}`,
    layouts: {
      full: 'Full page',
      single: 'Single photo with caption',
      bleedPage: 'Full bleed page',
      bleedSpread: 'Double page',
      twoStack: 'Two photos, one above the other',
      twoSide: 'Two photos side by side',
      heroTwo: 'One large, two small',
      portraitHero: 'One large left, two right',
      threePortraits: 'Two left, one large right',
      grid4: 'Four photos',
      grid4Portrait: 'Four portraits',
      strip6: 'Six photos',
      endpaper: 'Endpaper (book option)',
    },
    resetPage: 'Back to the automatic layout',
    optionPage: (label: string) => `Book option: ${label}`,
    optionWithdraw: 'Remove',
    removeMission: 'Take this mission out of the book',
    missionsOut: 'Missions taken out',
    restoreMission: 'Put back',
    photoButton: (name: string, level: 'block' | 'check' | null) =>
      `Photo by ${name}${level === 'block' ? ', to fix' : level === 'check' ? ', to check' : ''}`,
    trayTitle: 'Photos outside the book',
    trayClose: 'Close the photos outside the book',
    trayCount: (total: number) =>
      t.count(total, {
        one: `${t.number(total)} photo · sorted by hearts`,
        other: `${t.number(total)} photos · sorted by hearts`,
      }),
    trayHint: 'Touch a photo in the book, then “Replace…”, to pick one here.',
    trayChoose: 'Touch the photo that takes its place.',
    trayEmpty: 'Every published photo is in the book.',
    trayMore: 'Show the next ones',
    trayPhotoChoose: (position: number, total: number) =>
      `Use photo ${position} of ${total} instead`,
    trayPhotoAlt: 'Photo outside the book',
    settingsHeading: 'Book settings',
    coverTitles: 'Edit the title and subtitle',
    settingsHint:
      'Style, photos, first names, guest book, printer version. Nothing changes until you confirm.',
    settingsUnapplied: 'Settings not applied yet.',
    settingsUnappliedSee: 'See them',
    settingsUnappliedValidate:
      'The settings you chose are not applied: the book will be made without them.',
    settingsApply: 'Apply the settings',
    settingsPending: 'Working out what changes…',
    settingsConfirmTitle: 'Apply these settings?',
    settingsConfirm: 'Apply',
    settingsKept: 'Your texts, your captions and the photos you removed are kept.',
    settingsPlanKept: 'The layout is kept: only the drawing changes.',
    settingsRearranged: (pages: number) =>
      t.count(pages, {
        one: 'The page you arranged by hand is made again.',
        other: `${t.number(pages)} pages you arranged by hand are made again.`,
      }),
    settingsLostTitles: (chapters: string) =>
      `The chapter titles you wrote are lost (chapters ${chapters}).`,
    settingsNoUndo: 'Your earlier gestures can no longer be undone.',
    settingsApplied: 'Settings applied.',
    textsSaved: 'Change saved.',
    txIntro:
      'Every word printed in the book, in one place. What is written in grey is the automatic text: write over it to replace it.',
    txCover: 'Cover and title',
    txCount: (count: number) =>
      t.count(count, { one: 'one text', other: `${t.number(count)} texts` }),
    txTitle: 'Book title',
    txSubtitle: 'Subtitle',
    txBack: 'Back cover',
    txAuto: 'Automatic text',
    txProgramme: 'From the programme',
    txMine: 'My text',
    txRestore: 'Restore',
    txFitOk: 'Fits on the page',
    txFitSmaller: 'Fits, smaller',
    txFitOver: 'Too long',
    txChapters: 'Chapter titles',
    txChapterTitle: (chapter: number) => `Chapter ${t.number(chapter)} title`,
    txChapterSubtitle: (chapter: number) => `Chapter ${t.number(chapter)} subtitle`,
    txDedication: 'Dedication',
    txDedicationMeta: 'page 2',
    txDedicationAdd: 'Add a dedication',
    txDedicationText: 'Dedication',
    txDedicationSignature: 'Signature',
    txDedicationRemove: 'Remove the dedication',
    txThanks: 'Thanks and ending',
    txThanksTitle: 'Thanks title',
    txEndNote: 'Closing note',
    txPages: 'Added text pages',
    txPagesNone: 'none',
    txPageAdd: 'Add a text page',
    txPageTitle: 'Page title',
    txPageText: 'Page text',
    txPageRemove: 'Remove this page',
    txCaptions: 'Photo captions',
    txCaptionsOf: (printed: number, total: number) => `${t.number(printed)} of ${t.number(total)}`,
    txFilterAll: (count: number) => `All (${t.number(count)})`,
    txFilterGuest: (count: number) => `Guest caption (${t.number(count)})`,
    txFilterOwn: (count: number) => `My caption (${t.number(count)})`,
    txFilterNone: (count: number) => `No caption (${t.number(count)})`,
    txCaptionPage: (page: number) => `page ${t.number(page)}`,
    txCaptionsEmpty: 'No photo in the book.',
    txGuestbook: 'Guest book',
    txGuestbookOff: 'The guest book is off in the settings: no words are printed.',
    txGuestbookLoading: 'Loading the words…',
    txGuestbookEmpty: 'No published words in the guest book.',
    txGuestbookNote:
      'The guests’ words are printed as they wrote them. You choose which ones go in and which one becomes the large quotation, not what they say.',
    txGuestbookCount: (inBook: number, total: number) =>
      t.count(total, {
        one: `${t.number(inBook)} of ${t.number(total)} word in the book`,
        other: `${t.number(inBook)} of ${t.number(total)} words in the book`,
      }),
    txGuestbookQuote: 'As the quotation',
    txGuestbookAnonymous: 'A guest',
    txGuestbookInclude: (name: string) => `Put ${name}’s words in the book`,
    txGuestbookVoice: 'Voice messages never go in the book.',
    noticePageRefreshedTitle: 'A page was redone',
    noticePageRefreshedBody:
      'A photo on this page left the album: the book redid the page to fill the gap.',
    noticePhotoRemovedTitle: 'Photo removed from the album',
    noticePhotoRemovedBody:
      'A photo left the album, so it left the book. The PDF you already validated is out of date: validate again to rebuild it.',
    noticeCoverResetTitle: 'Cover replaced',
    noticeCoverResetBody: 'The cover photo is no longer in the album: the book chose another one.',
    captionHeading: 'Caption in the book',
    captionGuest: (name: string) => `${name}’s caption`,
    captionNone: 'None',
    captionOwn: 'Mine',
    captionYours: 'Your caption',
    captionFitOk: 'Fits on the page',
    captionFitSmaller: 'Fits, in smaller type',
    captionFitOver: 'Too long',
    captionOverHint: 'Shorten it: the book cannot be created with a caption that does not fit.',
    captionCount: (used: number, max: number) => `${t.number(used)} / ${t.number(max)}`,
    captionChanged: 'Caption saved.',
    captionBlocked: (count: number) =>
      t.count(count, {
        one: 'One caption is too long: shorten it to create the book.',
        other: `${t.number(count)} captions are too long: shorten them to create the book.`,
      }),
    captionSee: 'See the caption',
    validateBlocked: (count: number) =>
      t.count(count, {
        one: 'A red point stops the book: fix it first.',
        other: `${t.number(count)} red points stop the book: fix them first.`,
      }),
    proofEditText: 'Edit this text',
    captionNoBoxBodyOwn: 'This layout has no room for your caption.',
    captionLongBodyOwn: 'Your caption will be printed smaller than the others.',
    removed: 'Photo removed from the book.',
    replaced: 'Photo replaced.',
    swapped: 'Photos swapped.',
    resized: 'Photo size changed.',
    coverSet: 'Cover changed.',
    layoutSet: 'Layout changed.',
    pageReset: 'Automatic layout restored.',
    missionRemoved: 'Mission taken out of the book.',
    missionRestored: 'Mission put back in the book.',
    cropped: 'Crop saved.',
    acked: 'Point left as it is.',
    unacked: 'Point to check again.',
    cropTitle: 'Crop the photo',
    cropHint: 'Drag the photo and zoom to choose what appears on the page.',
    cropPicture: 'Page frame on the photo: drag it, or use the arrow keys',
    cropZoom: 'Zoom',
    cropPreview: 'Preview on the page',
    cropAuto: 'Automatic crop',
    cropSave: 'Save',
    validateTitle: 'Create the book?',
    validateIntro:
      'The PDF is made from what you see, page by page. You can still change it afterwards: a new version will be created.',
    keepReading: 'Keep proofreading',
    validateConfirm: 'Create the PDF',
    factPages: 'Pages',
    factPagesValue: (pages: number) => `${t.number(pages)}, plus the cover`,
    factPhotos: 'Photos',
    factStyle: 'Style',
    factPrint: 'Print version',
    factPrintYes: 'yes (inside and cover)',
    factPrintNo: 'no',
    factCheck: 'To check',
    factCheckValue: (left: number, open: number) =>
      open > 0
        ? `${t.count(left, { one: `${t.number(left)} point left as it is`, other: `${t.number(left)} points left as they are` })}, ${t.number(open)} to read again`
        : t.count(left, {
            one: `${t.number(left)} point left as it is`,
            other: `${t.number(left)} points left as they are`,
          }),
    blockedFirst: (count: number, title: string, page: number | null) =>
      `${t.count(count, { one: `${t.number(count)} point to fix first`, other: `${t.number(count)} points to fix first` })}: ${title}${page === null ? '' : ` (page ${page})`}.`,
    requestsLeft: (left: number) =>
      left < 1
        ? 'You have reached the limit of books for today.'
        : left === 1
          ? 'This is the last book you can create today.'
          : `You can create ${t.number(left)} more books today.`,
    readBox: 'I have read the texts, the captions and the names.',
    validatedAt: (
      kind: 'today' | 'yesterday' | 'on',
      day: string,
      time: string,
      version: number,
    ) => {
      const when =
        kind === 'today'
          ? `today at ${time}`
          : kind === 'yesterday'
            ? `yesterday at ${time}`
            : `on ${day} at ${time}`
      return `Book approved ${when}\u00a0· version ${t.number(version)}`
    },
    validatedBody: 'What you see is exactly what is printed. The PDF is ready.',
  },

  titles: {
    welcome: 'Event created',
    appearance: 'Event appearance',
    print: 'Cards and poster',
    eventBook: 'Photo book',
    eventTest: 'Test my event',
    eventRemote: 'Screen remote',
    guestTest: 'Test photo',
    join: 'Join the event',
    upload: 'Send photos',
    feed: 'Photos from the evening',
    wall: 'Event screen',
    gallery: 'Shared album',
    guestInvite: 'Invitation',
    guestMailStop: 'Stop receiving e-mails',
    guestInviteHost: 'Invitations',
    rsvps: 'Replies',
    rsvpGuests: 'Guest list',
    about: 'About',
    notFound: 'Page not found',
    login: 'Sign in',
    forgotPassword: 'Forgot your password',
    resetPassword: 'New password',
    signup: 'Create an account',
    signupSent: 'Sign-up sent',
    signupConfirm: 'Confirm your address',
    invitation: 'Invitation',
    changePassword: 'Change your password',
    security: 'Security and e-mails',
    deleteAccount: 'Delete my account',
    dashboard: 'Your events',
    newEvent: 'New event',
    event: 'Event',
    eventAccess: 'QR code and link',
    eventMissions: 'Photo missions',
    eventModerators: 'Moderators',
    eventAnnouncements: 'Announcements',
    eventChallenge: 'Timed challenge',
    eventGuestbook: 'Guestbook',
    eventReveal: 'Reveal',
    eventTelegram: 'Telegram',
    eventGuests: 'Guests',
    eventAlbum: 'Album to download',
    eventBestOf: 'Best-of',
    eventShare: 'Share the album',
    eventBefore: 'Get the party ready',
    eventDuring: 'During the party',
    eventAfter: 'After the party',
    moderation: 'Moderation',
    stats: 'Statistics for the event',
    settings: 'Event settings',
    customAmbiance: 'Custom ambiance',
    clientSpace: 'Client space',
    site: 'Operator console',
    siteClient: 'Client',
    siteAccounts: 'Instance accounts',
    siteAudit: 'Instance log',
    siteStats: 'Instance statistics',
    siteTakedown: 'Content takedown',
    siteSignups: 'Signups',
    siteAnnouncements: 'Announcements to hosts',
    feedback: 'Your feedback',
    siteFeedback: 'Hosts’ feedback',
  },
  /* ==== Spec 39: remove what has just appeared, in one gesture. Keep additions inside this block. ==== */
  /** The wall remote's page (spec 40): one column, a thumb, a room looking at the screen. */
  wallRemote: {
    title: 'Screen remote',
    notLive: 'The remote works while the event is live.',
    loadFailed: 'The remote could not be loaded.',
    status: {
      running: 'The wall is playing',
      pausedSince: (time: string) => `The wall has been paused since ${time}`,
      paused: 'The wall is paused',
      featured: (author: string, left: string) => `${author}’s photo is on screen · ${left} left`,
      /** The part of the line that does not tick: what a screen reader is told, once. */
      featuredNow: (author: string) => `${author}’s photo is on screen`,
      featuredNowUnknown: 'A photo is on screen',
      featuredUnknown: (left: string) => `A photo is on screen · ${left} left`,
      qrHidden: (time: string) => `QR card hidden · back at ${time}`,
      qrHiddenUnknown: 'QR card hidden',
      /** How many walls are open now: zero is its own sentence (French counts it as singular). */
      screens: (count: number) =>
        count === 0
          ? 'No screen open: the remote controls nothing for now.'
          : t.count(count, {
              one: '1 screen open',
              other: `${t.number(count)} screens open`,
            }),
    },
    left: (seconds: number) => {
      if (seconds < 60) return `${seconds} s`
      const rest = seconds % 60
      const minutes = Math.floor(seconds / 60)
      return rest === 0 ? `${minutes} min` : `${minutes} min ${String(rest).padStart(2, '0')} s`
    },
    pause: 'Pause all screens',
    resume: 'Resume all screens',
    pauseHint: 'The wall stays paused until you resume it. Announcements still show.',
    resumeHint: 'Tap the button to start the wall again. Announcements still show.',
    gridHint: 'Tap a photo to take it off the screen or to put it up front.',
    gridHintBeforeReveal:
      'These photos are being kept for the reveal. Tap one you do not want to show.',
    photoGone: 'This photo is no longer on screen.',
    photoGoneBeforeReveal: 'This photo has already been set aside.',
    openPhoto: (author: string, time: string) => `Photo by ${author}, sent at ${time}`,
    durationLegend: 'For how long',
    duration15: '15 s',
    duration30: '30 s',
    duration60: '1 min',
    durationUntilRemoved: 'until I remove it',
    putOnScreen: 'Put up front',
    cancel: 'Cancel',
    clearFeatured: 'Take it off the front',
    /** The host's moment (Guinguette, Riviera, Noces, Cabaret, Bivouac): a button only while the setting is on. */
    moment: {
      title: 'Special moment',
      /** `name` is the moment's own name (`wall.moments.names`). */
      launch: (name: string) => `Start “${name}”`,
      hint: (seconds: number) => `Lasts about ${seconds} seconds, on every screen.`,
      playing: (left: string) => `Already playing · ${left} left`,
    },
    qrTitle: 'QR card',
    hideQr: 'Hide the QR card',
    showQr: 'Show the QR card',
    qrHint: 'The card comes back by itself after 10 minutes.',
    qrChallenge: 'A challenge is running: the card stays visible.',
    qrSettingOff: 'The QR card is hidden in the settings.',
    qrSettingLink: 'Open the settings',
    announcementsTitle: 'Announcements',
    announcementsNone: 'No announcement right now.',
    announcementCounting: (left: string) => `Countdown · ${left} left`,
    announcementShowing: (left: string) => `On screen · ${left} left`,
    cutAnnouncement: 'Cut the announcement',
    nextTitle: 'Coming up',
    launchNow: 'Launch now',
    launchBlocked: 'An announcement of this type is already on screen.',
    writeAnnouncement: 'Write an announcement',
  },
  removeFromScreen: {
    title: 'Remove from screen',
    titleBeforeReveal: 'Remove before the reveal',
    hint: 'The latest photos shown on the wall. Tapping “Remove” takes one off every screen at once.',
    hintBeforeReveal:
      'These photos are kept for the reveal. Remove the ones you do not want to show.',
    empty: 'Nothing on screen yet.',
    emptyBeforeReveal: 'No photo kept yet.',
    remove: 'Remove',
    removed: (author: string) => `${author}’s photo removed from the screen.`,
    removedBeforeReveal: (author: string) => `${author}’s photo removed from the reveal.`,
    undo: 'Undo',
    removeFailed: 'The photo could not be removed. Try again.',
    restoreFailed: 'The photo could not be put back on the screen. Try again.',
    moreOptions: 'More options',
    removeAt: (author: string, time: string) => `Remove the photo by ${author}, sent at ${time}`,
    moreOptionsOf: (author: string, time: string) =>
      `More options for the photo by ${author}, sent at ${time}`,
    newPhotos: (count: number) =>
      t.count(count, {
        one: 'One new photo',
        other: `${t.number(count)} new photos`,
      }),
    rejectTitle: 'Reject this photo?',
    rejectBody:
      'The photo leaves the album, the book and the archive, and its author sees it as “Not selected”. This cannot be undone.',
    rejectConfirm: 'Reject photo',
    wallRemoved: 'Photo removed · Z to undo',
    wallKeys: 'X removes the photo on screen, Z undoes the removal for 10 seconds.',
  },
  /*
   * The carton everywhere (spec 42, ADR 0024): the words of its eyebrows and the question of the
   * guestbook, declared together so that the screens that wear it only read them. The Appareil
   * jetable eyebrow is `reveal.title`, which the guest's surface reads as well.
   */
  carton: {
    eyebrowWelcome: 'Welcome',
    eyebrowTonight: 'Tonight',
    eyebrowShare: 'Share your photos',
    scanPrompt: 'Scan, snap, send',
    guestbookPrompt: (eventName: string) => `A few words for ${eventName}?`,
    sealReplied: 'Reply recorded',
    eyebrowThanks: 'Thank you',
    eyebrowAnnouncement: 'Announcement',
    sealClosed: 'Evening over',
  },
  feedback: {
    cardEyebrow: 'Your feedback',
    cardTitle: 'So, how was the party?',
    cardBody: (eventName: string, photos: string) =>
      `“${eventName}” received ${photos}. Two minutes to tell us what you thought?`,
    cardGive: 'Give my feedback',
    cardLater: 'Later',
    cardNever: 'No thanks',
    cardLaterDone: 'All right, we will ask again after another party.',
    cardNeverDone: 'Noted, we won’t ask again.',
    pageEyebrow: 'After the party',
    pageTitle: 'Tell us about your party',
    ratingQuestion: 'Would you recommend EventSlide to someone planning a party?',
    ratingWords: ['Not at all', 'Meh', 'Maybe', 'Yes', 'Without a doubt'],
    ratingOption: (rating: number) => `${rating} out of 5`,
    ratingRequired: 'First choose one to five hearts.',
    textLabel: 'What you liked, what you missed',
    textHint: 'A moment, a story, a flaw: it all helps us.',
    textPlaceholder: 'The wall made its mark when…',
    textCount: (count: number, max: number) => `${count} / ${max}`,
    publishEyebrow: 'On the website',
    publishLabel: (site: string) =>
      `I agree that my feedback may be published on ${site}, possibly translated into other languages.`,
    publishWhy: 'Honest feedback helps other people take the plunge for their own party.',
    publishRetract: 'You can withdraw it at any time from your client space.',
    publishNeedsText: 'To publish your feedback, write us a few words.',
    nameLabel: 'Your first name',
    nameHint: 'Leave it empty to stay anonymous.',
    occasionLabel: 'The occasion',
    occasionNone: 'Don’t say',
    occasions: {
      wedding: 'Wedding',
      birthday: 'Birthday',
      family: 'Family celebration',
      friends: 'Party with friends',
      company: 'Company event',
      association: 'Association',
      other: 'Other party',
    },
    previewLabel: 'Preview',
    previewCaption: 'Your feedback as it would appear on the website.',
    previewEmpty: 'Your words will appear here.',
    anonymous: 'Anonymous',
    signed: (who: string) => `— ${who}`,
    submit: 'Send my feedback',
    thanksEyebrow: 'Thank you',
    thanksTitle: 'It has arrived.',
    thanksNote: 'Every piece of feedback is read, one by one.',
    thanksPublished: (site: string) =>
      `If we publish it on ${site}, it will be signed as in the preview.`,
    sealSent: 'Feedback sent',
    backToEvent: 'Back to the party',
    backToEvents: 'Back to my events',
    nothingTitle: 'Nothing to do here for now',
    nothingBody: 'We will ask for your feedback after your next party.',
    alreadyTitle: 'Thank you for your feedback',
    alreadyBody: 'You will find it in your client space, where you can also withdraw it.',
    toAccount: 'Go to my client space',
    loadFailed: 'This page could not be loaded.',
    accountTitle: 'Your feedback',
    accountGiven: (date: string) => `Sent on ${date}.`,
    accountPublished: (site: string | null) =>
      site === null ? 'Publication accepted.' : `Publication on ${site} accepted.`,
    accountPrivate: 'Read by the team only, not published.',
    accountUnpublish: 'Stop publishing',
    accountUnpublished: 'Your feedback will not be published.',
    accountDelete: 'Delete my feedback',
    accountDeleteTitle: 'Delete your feedback?',
    accountDeleteBody:
      'It will be erased. If it was published on the website, it will be taken down by hand in the coming days.',
    accountDeleted: 'Your feedback has been deleted.',
  },
  /** The "send the album to your guests" card on the home page of a finished event. */
  albumCard: {
    title: 'Send the album to your guests',
    body: 'The evening is over and the photos are ready. One link is all your guests need to find and download them, with no account and no app.',
    lifetimeHint: 'The link stays open for 30 days. Anyone who receives it can see the album.',
    create: 'Create the link',
    creating: 'Creating the link…',
    created:
      'Here is the link, and a message ready to send. Copy it now: the link will not be shown again.',
    messageLabel: 'Your message',
    message: (eventName: string, url: string, until: string) =>
      `Thank you for making “${eventName}” such a lovely evening!\nAll the photos are here: ${url}\nThe link stays open until ${until}.`,
    tabsLabel: 'Message format',
    tabText: 'Text',
    tabHtml: 'HTML for a website',
    htmlLabel: 'HTML to paste',
    copyHtml: 'Copy the HTML',
    htmlCopied: 'HTML copied.',
    siteHint:
      'For a wedding website or an online invitation: paste the HTML into a page of your site. Copy it now: the link will not be shown again.',
    copyMessage: 'Copy the message',
    copied: 'Message copied.',
    copyFailed: 'Your browser would not copy. The message is selected: copy it by hand.',
    share: 'Share',
    later: 'Later',
    never: 'No thanks',
    leaveWarning:
      'The link has not been copied and will not be shown again. Leave this page anyway?',
    options: 'Choose a duration or a password',
    mailTick: (count: number) =>
      t.count(count, {
        one: 'Also send the link by e-mail to the guest who asked for it',
        other: `Also send the link by e-mail to the ${t.number(count)} guests who asked for it`,
      }),
    mailHint:
      'Only guests who gave their address for this event get the message. You never see these addresses.',
    mailSending: (count: number) =>
      t.count(count, {
        one: 'Sending the link to 1 guest…',
        other: `Sending the link to ${t.number(count)} guests…`,
      }),
    mailDone: (count: number) =>
      t.count(count, { one: 'Sent to 1 guest', other: `Sent to ${t.number(count)} guests` }),
    mailPartial: (sent: number, unsent: number) =>
      `${t.count(sent, { one: '1 sent', other: `${t.number(sent)} sent` })}, ${t.count(unsent, { one: '1 could not be sent', other: `${t.number(unsent)} could not be sent` })} (daily sending limit or the mail server refused them). A new link, with the box ticked, is sent to all the guests.`,
    mailDegraded:
      'The link is made. The mails to the guests could not be set up: send them the link yourself.',
  },
  siteFeedback: {
    title: 'Hosts’ feedback',
    intro:
      'Feedback left by organisers after their party. Only those whose publication was accepted may go on the website.',
    onlyPublishable: 'Publication accepted only',
    empty: 'No feedback yet.',
    emptyFiltered: 'No feedback with publication accepted.',
    status: {
      new: 'To review',
      published: 'Published',
      set_aside: 'Set aside',
      withdrawn: 'Withdrawn',
    },
    withdrawnNote: (id: string) => `Withdrawn by its author: remove entry ${id} from the website.`,
    publishYes: 'Publication accepted',
    publishNo: 'Not for publication',
    rating: (rating: number) => `${rating} out of 5`,
    anonymous: 'Anonymous',
    erasedClient: 'Client erased',
    copy: 'Copy for the website',
    copied: 'Entry copied.',
    copyFailed: 'Copying did not work: select the text by hand.',
    markPublished: 'Mark as published',
    setAside: 'Set aside',
    reopen: 'Back to review',
    clear: 'Clear the trace',
    changed: 'Feedback updated.',
    cleared: 'Trace cleared.',
    nav: 'Feedback',
    disabled: 'This instance does not ask hosts for feedback.',
    disabledHint: 'It is turned on in the server configuration, as the documentation explains.',
  },
}
