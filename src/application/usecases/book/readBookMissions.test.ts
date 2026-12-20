import { describe, expect, it } from 'vitest'
import { asEventId, asMissionId } from '../../../domain/shared/ids'
import { AT, aMission } from '../../testing/builders'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { readBookMissions } from './readBookMissions'

const EVENT = asEventId('evt-a')
const row = (id: string | null) => ({ missionId: id === null ? null : asMissionId(id) })

describe('readBookMissions', () => {
  const repo = () => {
    const missions = new FakeMissionRepository(new FakePhotoRepository())
    missions.seed(
      aMission({ id: 'm1', eventId: 'evt-a', prompt: 'un selfie', createdAt: AT }),
      aMission({ id: 'm2', eventId: 'evt-a', prompt: 'la danse' }),
      aMission({ id: 'other', eventId: 'evt-b', prompt: 'un selfie' }),
    )
    return missions
  }

  it('is empty without a repository, and without any answered mission, and asks nothing then', async () => {
    expect(await readBookMissions(undefined, EVENT, [row('m1')])).toEqual([])
    expect(await readBookMissions(repo(), EVENT, [row(null), row(null)])).toEqual([])
  })

  it('gives the id and creation instant of each mission the photographs answer, once', async () => {
    const read = await readBookMissions(repo(), EVENT, [row('m1'), row('m1'), row(null)])
    expect(read).toEqual([{ id: 'm1', createdAt: AT }])
  })

  it('knows no mission of another event, whatever id a photograph carries', async () => {
    expect(await readBookMissions(repo(), EVENT, [row('other')])).toEqual([])
  })
})
