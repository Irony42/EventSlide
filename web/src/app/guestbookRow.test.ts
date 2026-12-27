import { describe, expect, it } from 'vitest'
import { fr } from '../lib/i18n/fr'
import { GUESTBOOK_STATUS_TONE, guestbookDateFormat, guestbookStatusLabel } from './guestbookRow'

describe('guestbookRow', () => {
  const onWall = { voice: false, onWall: true }

  it('words each status in the host copy', () => {
    expect(guestbookStatusLabel('pending', fr, onWall)).toBe(fr.guestbookHost.statusPending)
    expect(guestbookStatusLabel('published', fr, onWall)).toBe(fr.guestbookHost.statusPublished)
    expect(guestbookStatusLabel('rejected', fr, onWall)).toBe(fr.guestbookHost.statusRejected)
    expect(guestbookStatusLabel('hidden', fr, onWall)).toBe(fr.guestbookHost.statusHidden)
  })

  it('never says a voice message is on screen, wall or no wall', () => {
    for (const wall of [true, false]) {
      expect(guestbookStatusLabel('published', fr, { voice: true, onWall: wall })).toBe(
        fr.guestbookVoice.statusPublished,
      )
    }
  })

  it('speaks of no screen for a written message of an event that keeps messages off the wall', () => {
    const offWall = { voice: false, onWall: false }

    expect(guestbookStatusLabel('published', fr, offWall)).toBe(
      fr.guestbook.statusPublishedNotOnWall,
    )
    expect(guestbookStatusLabel('hidden', fr, offWall)).toBe(fr.guestbookHost.statusRemoved)
  })

  it('gives each status its tone', () => {
    expect(GUESTBOOK_STATUS_TONE).toEqual({
      pending: 'warning',
      published: 'success',
      rejected: 'danger',
      hidden: 'neutral',
    })
  })

  it('formats a date short, in the language it is given', () => {
    const iso = '2026-03-04T15:09:00.000Z'
    const expected = new Intl.DateTimeFormat('fr', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(iso))
    expect(guestbookDateFormat('fr')(iso)).toBe(expected)
    expect(guestbookDateFormat('en-US')(iso)).not.toBe(expected)
  })
})
