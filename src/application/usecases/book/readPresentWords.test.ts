import { describe, expect, it } from 'vitest'
import { composeBook } from '../../../domain/book/bookPlan'
import { COUNTS, makePhoto, OPTIONS } from '../../../domain/book/testing/bookFixtures'
import { asEventId, asMissionId } from '../../../domain/shared/ids'
import { aMission } from '../../testing/builders'
import { FakeGuestRepository } from '../../testing/fakeGuestRepository'
import { FakeMissionRepository } from '../../testing/fakeMissionRepository'
import { FakePhotoRepository } from '../../testing/fakePhotoRepository'
import { readPresentWords } from './readPresentWords'

describe('readPresentWords, the missions', () => {
  const missions = new FakeMissionRepository(new FakePhotoRepository())
  missions.seed(
    aMission({ id: 'a', eventId: 'evt', prompt: 'un selfie' }),
    aMission({ id: 'b', eventId: 'evt', prompt: 'la danse' }),
  )
  const photos = Array.from({ length: 4 }, (_, i) =>
    makePhoto({ minute: i, missionId: asMissionId('a') }),
  )
  const plan = composeBook({ photos, messages: [], counts: COUNTS }, OPTIONS)
  const ask = (extraMissions?: readonly ReturnType<typeof asMissionId>[]) =>
    readPresentWords(
      { guests: new FakeGuestRepository(), missions },
      {
        eventId: asEventId('evt'),
        plan,
        options: { showAuthors: false },
        rows: photos,
        messageAuthors: new Map(),
        extraMissions,
      },
    )

  it('reads the prompt of each mission the pages answer, and no other', async () => {
    expect([...(await ask()).prompts]).toEqual([['a', 'un selfie']])
  })

  it('reads also the prompt of a mission the host took out, to show it beside « put back »', async () => {
    const { prompts } = await ask([asMissionId('b')])
    expect(prompts.get(asMissionId('b'))).toBe('la danse')
  })
})
