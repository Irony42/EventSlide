import { describe, expect, it } from 'vitest'
import { DEFAULT_RSVP_FORM } from '../../../domain/guestRsvps/rsvpForm'
import { DEFAULT_RSVP_SETTINGS } from '../../../domain/guestRsvps/rsvpSettings'
import { asEventId } from '../../../domain/shared/ids'
import { AT, aGuestInvite } from '../../testing/builders'
import { FakeGuestInviteRepository } from '../../testing/fakeGuestInviteRepository'
import { readBookProgramme } from './readBookProgramme'

const EVENT = asEventId('event-1')

const MOMENTS = [
  { id: 'aaaaaaaa', label: 'Le dîner', time: '23:30', place: 'Salle des fêtes' },
  { id: 'bbbbbbbb', label: 'Brunch', day: 1, time: '11:00' },
]

const held = async (
  invite = aGuestInvite({ startsAt: AT.toISOString(), timeZone: 'Europe/Paris' }),
): Promise<FakeGuestInviteRepository> => {
  const repository = new FakeGuestInviteRepository().seed(invite)
  await repository.saveRsvpSettings(EVENT, {
    ...DEFAULT_RSVP_SETTINGS,
    form: { ...DEFAULT_RSVP_FORM, moments: MOMENTS },
  })
  return repository
}

describe('readBookProgramme', () => {
  it('places the moments in time and keeps their words', async () => {
    const programme = await readBookProgramme(await held(), EVENT)
    expect(programme.slots).toEqual([
      { id: 'aaaaaaaa', atMs: Date.UTC(2026, 5, 20, 21, 30) },
      { id: 'bbbbbbbb', atMs: Date.UTC(2026, 5, 21, 9, 0) },
    ])
    expect(programme.labels.get('aaaaaaaa')).toEqual({
      label: 'Le dîner',
      place: 'Salle des fêtes',
    })
  })

  it('has nothing when the event has no invitation', async () => {
    const programme = await readBookProgramme(new FakeGuestInviteRepository(), EVENT)
    expect(programme.slots).toEqual([])
    expect(programme.labels.size).toBe(0)
  })

  it('has nothing for a cancelled invitation', async () => {
    const repository = await held()
    await repository.cancel(EVENT, AT)
    expect((await readBookProgramme(repository, EVENT)).slots).toEqual([])
  })

  it('has nothing when the invitation has no moment', async () => {
    const repository = new FakeGuestInviteRepository().seed(
      aGuestInvite({ startsAt: AT.toISOString(), timeZone: 'Europe/Paris' }),
    )
    expect((await readBookProgramme(repository, EVENT)).labels.size).toBe(0)
  })

  it('has no slot, but still the words, when the invitation has no start', async () => {
    const programme = await readBookProgramme(await held(aGuestInvite()), EVENT)
    expect(programme.slots).toEqual([])
    expect(programme.labels.size).toBe(2)
  })

  it('has nothing when the settings row vanished between the two reads', async () => {
    const repository = await held()
    repository.findRsvpSettings = async () => null
    expect((await readBookProgramme(repository, EVENT)).slots).toEqual([])
  })
})
