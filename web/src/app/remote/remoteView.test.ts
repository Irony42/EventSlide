import { describe, expect, it } from 'vitest'
import { anAnnouncement } from '../../testing/renderWithProviders'
import {
  announcementsViewOf,
  bannerLinesOf,
  gridPhotosOf,
  nextDeadlineMs,
  qrBlockOf,
} from './remoteView'

const NOW = Date.parse('2026-06-20T21:00:00.000Z')
const iso = (offsetSeconds: number): string => new Date(NOW + offsetSeconds * 1000).toISOString()
const NOTHING = { paused: false, featured: null, qrHiddenUntil: null, moment: null }

describe('the remote’s status banner', () => {
  it('says the wall is playing when nothing is set', () => {
    expect(bannerLinesOf(NOTHING, NOW)).toEqual([{ kind: 'running' }])
  })

  it('says nothing before the first answer', () => {
    expect(bannerLinesOf(null, NOW)).toEqual([])
  })

  it('names the instant the pause began, which the server gave', () => {
    expect(bannerLinesOf({ ...NOTHING, paused: true, pausedAt: iso(-300) }, NOW)).toEqual([
      { kind: 'paused', sinceMs: NOW - 300_000 },
    ])
  })

  it('keeps a pause however long ago it began: it has no deadline', () => {
    const lines = bannerLinesOf(
      { ...NOTHING, paused: true, pausedAt: iso(-86_400) },
      NOW + 3_600_000,
    )
    expect(lines).toEqual([{ kind: 'paused', sinceMs: NOW - 86_400_000 }])
  })

  it('lists a featuring until its deadline, and not at the deadline', () => {
    const remote = { ...NOTHING, featured: { photoId: 'a', until: iso(24) } }
    expect(bannerLinesOf(remote, NOW + 23_999)).toEqual([
      { kind: 'featured', photoId: 'a', untilMs: NOW + 24_000 },
    ])
    expect(bannerLinesOf(remote, NOW + 24_000)).toEqual([{ kind: 'running' }])
  })

  it('lists a hidden QR card until the second it comes back, and not at that second', () => {
    const remote = { ...NOTHING, qrHiddenUntil: iso(600) }
    expect(bannerLinesOf(remote, NOW + 599_999)).toEqual([
      { kind: 'qrHidden', untilMs: NOW + 600_000 },
    ])
    expect(bannerLinesOf(remote, NOW + 600_000)).toEqual([{ kind: 'running' }])
  })

  it('says every state that holds, the photograph first', () => {
    const lines = bannerLinesOf(
      {
        paused: true,
        pausedAt: iso(-10),
        featured: { photoId: 'a', until: iso(30) },
        qrHiddenUntil: iso(60),
        moment: null,
      },
      NOW,
    )
    expect(lines.map((line) => line.kind)).toEqual(['featured', 'paused', 'qrHidden'])
  })

  it('does not say the card is hidden while a challenge forces it back', () => {
    const remote = { ...NOTHING, qrHiddenUntil: iso(600) }
    expect(bannerLinesOf(remote, NOW, true)).toEqual([{ kind: 'running' }])
  })

  it('wakes at the nearest deadline, and at none for a pause alone', () => {
    expect(
      nextDeadlineMs(
        { ...NOTHING, featured: { photoId: 'a', until: iso(24) }, qrHiddenUntil: iso(60) },
        NOW,
      ),
    ).toBe(NOW + 24_000)
    expect(nextDeadlineMs({ ...NOTHING, paused: true }, NOW)).toBeNull()
  })
})

describe('the join card block', () => {
  const base = { qrSettingVisible: true, remote: NOTHING, challenge: null, nowMs: NOW }
  const running = (endsInSeconds: number) => ({
    serverNowMs: NOW,
    recent: [],
    challenge: {
      id: 'c',
      missionId: null,
      prompt: 'Un selfie',
      startedAt: iso(-10),
      endsAt: iso(endsInSeconds),
      state: 'running' as const,
      answers: 0,
    },
  })

  it('offers to hide the card while it is shown', () => {
    expect(qrBlockOf(base)).toEqual({ kind: 'shown' })
  })

  it('offers to show it again while the remote hides it', () => {
    expect(qrBlockOf({ ...base, remote: { ...NOTHING, qrHiddenUntil: iso(60) } })).toEqual({
      kind: 'hidden',
    })
  })

  it('says a running challenge keeps the card visible, hidden by the remote or not', () => {
    const remote = { ...NOTHING, qrHiddenUntil: iso(60) }
    expect(qrBlockOf({ ...base, remote, challenge: running(30) })).toEqual({ kind: 'challenge' })
    expect(qrBlockOf({ ...base, remote, challenge: running(0) })).toEqual({ kind: 'hidden' })
  })

  it('says the durable setting already removed the card, whatever else holds', () => {
    expect(qrBlockOf({ ...base, qrSettingVisible: false, challenge: running(30) })).toEqual({
      kind: 'settingOff',
    })
  })
})

describe('the announcements block', () => {
  const countdown = anAnnouncement({
    id: 'cake',
    at: iso(20),
    countdownSeconds: 60,
    durationSeconds: 30,
  })
  const showingCard = anAnnouncement({
    id: 'card',
    at: iso(-5),
    countdownSeconds: 0,
    durationSeconds: 30,
  })
  const showingText = anAnnouncement({
    id: 'text',
    kind: 'discreet',
    at: iso(-5),
    countdownSeconds: 0,
    durationSeconds: 300,
  })
  const later = (id: string, kind: 'fullscreen' | 'discreet', seconds: number) =>
    anAnnouncement({ id, kind, at: iso(seconds), countdownSeconds: 0, durationSeconds: 30 })

  it('lists what is counting down or showing as cuttable, the countdown of a card included', () => {
    const view = announcementsViewOf([showingCard, countdown, later('n', 'fullscreen', 9_000)], NOW)
    expect(view.running.map((row) => [row.item.id, row.phase])).toEqual([
      ['card', 'showing'],
      ['cake', 'counting'],
    ])
  })

  it('does not list one that was cut', () => {
    const cut = { ...showingCard, endedAt: iso(-1) }
    expect(announcementsViewOf([cut], NOW).running).toEqual([])
  })

  it('offers the next three, soonest first', () => {
    const view = announcementsViewOf(
      [
        later('d', 'fullscreen', 4_000),
        later('a', 'fullscreen', 1_000),
        later('c', 'fullscreen', 3_000),
        later('b', 'fullscreen', 2_000),
      ],
      NOW,
    )
    expect(view.next.map((row) => row.item.id)).toEqual(['a', 'b', 'c'])
  })

  it('blocks a launch only for the kind that is on screen', () => {
    const view = announcementsViewOf(
      [showingCard, later('card2', 'fullscreen', 1_000), later('text2', 'discreet', 2_000)],
      NOW,
    )
    expect(view.next.map((row) => [row.item.id, row.blocked])).toEqual([
      ['card2', true],
      ['text2', false],
    ])
  })

  it('does not block a launch for a card that is only counting down', () => {
    const view = announcementsViewOf([countdown, later('card2', 'fullscreen', 1_000)], NOW)
    expect(view.next.map((row) => row.blocked)).toEqual([false])
  })

  it('blocks a discreet text while a discreet text is up, and not a card', () => {
    const view = announcementsViewOf(
      [showingText, later('t', 'discreet', 1_000), later('c', 'fullscreen', 2_000)],
      NOW,
    )
    expect(view.next.map((row) => [row.item.id, row.blocked])).toEqual([
      ['t', true],
      ['c', false],
    ])
  })
})

describe('the photographs the grid offers', () => {
  it('keeps the twelve newest published ones, and no rehearsal photograph', () => {
    const rows = [
      ...Array.from({ length: 14 }, (_, index) => ({ id: `p${index}`, status: 'published' })),
    ]
    const mixed = [
      { id: 'pending', status: 'pending' },
      { id: 'test', status: 'published', isTest: true as const },
      ...rows,
    ]
    const grid = gridPhotosOf(mixed)
    expect(grid).toHaveLength(12)
    expect(grid[0]?.id).toBe('p0')
    expect(grid.some((row) => row.id === 'test' || row.id === 'pending')).toBe(false)
  })
})
