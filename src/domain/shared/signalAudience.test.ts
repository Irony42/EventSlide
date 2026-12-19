import { describe, expect, it } from 'vitest'
import { GUEST_FEED_SIGNALS, MODERATION_ONLY_SIGNALS, canReceiveSignal } from './signalAudience'

describe('signal audience', () => {
  it('keeps the photo book signal off the public channel', () => {
    expect(canReceiveSignal('book.changed', 'public')).toBe(false)
    expect(canReceiveSignal('book.changed', 'moderation')).toBe(true)
  })
  it('keeps the draft signal off the public channel and the guest feed (a room must not learn the host is editing)', () => {
    expect(canReceiveSignal('book.draftChanged', 'public')).toBe(false)
    expect(canReceiveSignal('book.draftChanged', 'guest')).toBe(false)
    expect(canReceiveSignal('book.draftChanged', 'moderation')).toBe(true)
  })
  it('keeps the archive signal off the public channel (a room must not learn the host is exporting)', () => {
    expect(canReceiveSignal('export.changed', 'public')).toBe(false)
    expect(canReceiveSignal('export.changed', 'moderation')).toBe(true)
  })
  it('keeps the two voice signals off the public channel (the wall re-reads on every public one)', () => {
    for (const type of ['guestbook.voice', 'voice.queued']) {
      expect(canReceiveSignal(type, 'public')).toBe(false)
      expect(canReceiveSignal(type, 'moderation')).toBe(true)
    }
  })
  it('keeps the two messaging channel signals off the public channel (spec 27)', () => {
    for (const type of ['channel.mediaQueued', 'channel.bindingChanged']) {
      expect(canReceiveSignal(type, 'public')).toBe(false)
      expect(canReceiveSignal(type, 'moderation')).toBe(true)
    }
  })
  it('keeps the replies signal off the public channel (spec 30)', () => {
    expect(canReceiveSignal('rsvp.changed', 'public')).toBe(false)
    expect(canReceiveSignal('rsvp.changed', 'moderation')).toBe(true)
  })
  it('keeps the arrival of a guest off the public channel (L2): anyone with the code could make walls re-read', () => {
    expect(canReceiveSignal('guest.joined', 'public')).toBe(false)
    expect(canReceiveSignal('guest.joined', 'moderation')).toBe(true)
  })
  it('lets the rehearsal signal reach the wall and the console alike (spec 38): both read again on it', () => {
    expect(canReceiveSignal('preparation.testChanged', 'public')).toBe(true)
    expect(canReceiveSignal('preparation.testChanged', 'moderation')).toBe(true)
  })
  it('lists exactly the private signals', () => {
    expect([...MODERATION_ONLY_SIGNALS]).toEqual([
      'book.changed',
      'book.draftChanged',
      'export.changed',
      'guestbook.voice',
      'voice.queued',
      'channel.mediaQueued',
      'channel.bindingChanged',
      'rsvp.changed',
      'guest.joined',
    ])
  })
  it('lets every other signal through to both channels', () => {
    for (const type of [
      'photo.uploaded',
      'event.statusChanged',
      'mission.changed',
      'challenge.changed',
      'announcement.changed',
      // The remote control (spec 40): every projector obeys it and every open remote follows it.
      'wall.remoteChanged',
    ]) {
      expect(canReceiveSignal(type, 'public')).toBe(true)
      expect(canReceiveSignal(type, 'moderation')).toBe(true)
    }
  })
  describe('the guest feed (the phones of the room)', () => {
    it('a guest hears only the closed allow-list', () => {
      for (const type of [
        'photo.moderated',
        'photo.deleted',
        'photo.captionChanged',
        'guest.erased',
        'event.statusChanged',
        'event.settingsChanged',
      ]) {
        expect(canReceiveSignal(type, 'guest')).toBe(true)
      }
      for (const type of [
        'photo.uploaded',
        'reaction.added',
        'challenge.changed',
        'guest.joined',
        'reel.queued',
        'book.changed',
        'mission.changed',
        'something.nobodyListedYet',
      ]) {
        expect(canReceiveSignal(type, 'guest')).toBe(false)
      }
    })
    it('a new bus type is invisible to guests until listed, whereas the public default lets it through', () => {
      expect(canReceiveSignal('brand.newFact', 'guest')).toBe(false)
      expect(canReceiveSignal('brand.newFact', 'public')).toBe(true)
    })
    it('lists exactly the guest signals', () => {
      expect([...GUEST_FEED_SIGNALS]).toEqual([
        'photo.moderated',
        'photo.deleted',
        'photo.captionChanged',
        'guest.erased',
        'event.statusChanged',
        'event.settingsChanged',
      ])
    })
  })
})
