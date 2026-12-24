import { describe, expect, it } from 'vitest'
import { aGuestInviteHost, anEventDto } from '../../../../testing/renderWithProviders'
import { NO_RSVP_PAGE } from '../../../../lib/rsvp/rsvpDraft'
import type { GuestRsvpPageDto } from '../../../../lib/api/dto'
import { DRESS_MAX, inviteCardOf } from './inviteCard'

const event = anEventDto({ slug: 'lea', name: 'Léa' })
const invite = {
  ...aGuestInviteHost({
    enabled: true,
    title: 'Léa fête ses 40 ans',
    startsAt: '2027-03-13T19:00:00.000Z',
    endsAt: null,
    timeZone: 'Europe/Paris',
    message: 'Apportez un plat, on fournit les verres.',
    language: 'fr',
    practicalInfo: [{ kind: 'dress', title: null, text: 'chemise à fleurs', url: null }],
  }),
  url: 'https://photos.example.test/i/ABC',
  startsAt: '2027-03-13T19:00:00.000Z',
}

const rsvp = (patch: Partial<GuestRsvpPageDto> = {}, moments = NO_RSVP_PAGE.form.moments) => ({
  ...NO_RSVP_PAGE,
  state: 'open' as const,
  deadline: '2027-02-27',
  ...patch,
  form: { ...NO_RSVP_PAGE.form, moments },
})

const view = (
  preferences = {},
  page: GuestRsvpPageDto | undefined = rsvp(),
  invited?: readonly string[] | null,
) => inviteCardOf(event, invite, preferences, { showAddress: true, rsvp: page, invited })

describe('inviteCardOf, for the invitation designs of spec 46', () => {
  it('stamps a reply deadline only while replies are not off', () => {
    expect(view().invitation).toMatchObject({ replyOn: true, reply: '27 février' })
    expect(view({}, rsvp({ state: 'off' })).invitation).toMatchObject({
      replyOn: false,
      reply: null,
    })
    expect(inviteCardOf(event, invite, {}, { showAddress: true }).invitation).toMatchObject({
      replyOn: false,
      reply: null,
    })
  })

  it('keeps « Répondre » but no date when replies are on without a deadline', () => {
    expect(view({}, rsvp({ deadline: null })).invitation).toMatchObject({
      replyOn: true,
      reply: null,
    })
  })

  it('prints no hour when the host gave none (spec 54)', () => {
    const dayOnly = { ...invite, startTimeKnown: false }

    expect(view().invitation.hours).toBe('20 h')
    expect(inviteCardOf(event, dayOnly, {}, { showAddress: true }).invitation.hours).toBe('')
  })

  it('names the year of the party in its zone, not the host’s', () => {
    expect(view().invitation.year).toBe('2027')
  })

  it('carries Bocal’s eco mode and Cuvée’s collar, and no choice by default', () => {
    expect(view().invitation).toMatchObject({ eco: false, collar: 'line' })
    expect(view({ eco: true, collar: 'full' }).invitation).toMatchObject({
      eco: true,
      collar: 'full',
    })
  })

  it('has no programme unless the host asked for it, or the design is made of it', () => {
    const moments = [
      { id: 'aaaaaaaa', label: 'Verres', time: '19:00' },
      { id: 'bbbbbbbb', label: 'Dîner', time: '20:30' },
    ]
    expect(view({}, rsvp({}, moments)).invitation.moments).toEqual([])
    expect(view({ programme: true }, rsvp({}, moments)).invitation.moments).toHaveLength(2)
    expect(view({ design: 'carnet' }, rsvp({}, moments)).invitation.moments).toHaveLength(2)
    expect(view({ design: 'bocal' }, rsvp({}, moments)).invitation.moments).toEqual([])
  })

  it('keeps at most four moments, and a household’s own only', () => {
    const moments = ['a', 'b', 'c', 'd', 'e'].map((id, index) => ({
      id: id.repeat(8),
      label: `Moment ${id}`,
      time: `${10 + index}:00`,
    }))
    expect(view({ programme: true }, rsvp({}, moments)).invitation.moments).toHaveLength(4)
    const own = view({ programme: true }, rsvp({}, moments), ['bbbbbbbb', 'cccccccc']).invitation
    expect(own.moments.map((moment) => moment.label)).toEqual(['Moment b', 'Moment c'])
  })

  it('has no programme for a moment without an hour or a place', () => {
    const moments = [{ id: 'aaaaaaaa', label: 'Dîner' }]
    expect(view({ programme: true }, rsvp({}, moments)).invitation.moments).toEqual([])
  })

  it('prints the « tenue » line only when the host chose it, cut at 40 characters', () => {
    expect(view().invitation.dress).toBeNull()
    expect(view({ dress: true }).invitation.dress).toBe('chemise à fleurs')
    const long = {
      ...invite,
      practicalInfo: [
        { kind: 'dress' as const, title: null, text: 'costume de pirate '.repeat(6), url: null },
      ],
    }
    const dress = inviteCardOf(event, long, { dress: true }, { showAddress: true, rsvp: rsvp() })
      .invitation.dress
    expect(dress).not.toBeNull()
    expect([...(dress ?? '')].length).toBeLessThanOrEqual(DRESS_MAX)
  })

  it('circles the host’s word if the printed word holds it, else the default one, else nothing', () => {
    expect(view({ circled: 'plat' }).invitation.circled).toBe('plat')
    expect(view().invitation.circled).toBe('verres')
    expect(view({ circled: 'gâteau' }).invitation.circled).toBe('verres')
  })

  it('stamps « Venez nombreux » unless the host chose « Gratuit » himself', () => {
    expect(view().invitation.stamp).toBe('venez')
    expect(view({ stamp: 'gratuit' }).invitation.stamp).toBe('gratuit')
  })

  it('never prints the address the host kept private', () => {
    const hidden = inviteCardOf(event, invite, {}, { showAddress: false, rsvp: rsvp() })
    expect(hidden.invitation.address).toBeNull()
  })
})
