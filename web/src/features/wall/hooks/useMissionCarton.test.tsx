import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aWallMission } from '../../../testing/renderWithProviders'
import type { WallMissionDto } from '../../../lib/api/dto'
import {
  MISSION_CARTON_EVERY,
  MISSION_CARTON_MS,
  MISSION_CARTON_PHASE,
  useMissionCarton,
} from './useMissionCarton'

const THREE: readonly WallMissionDto[] = [
  aWallMission({ id: 'm1', prompt: 'un selfie avec les mariés' }),
  aWallMission({ id: 'm2', prompt: 'la première danse' }),
  aWallMission({ id: 'm3', prompt: 'le gâteau' }),
]

interface Props {
  generation: number
  missions: readonly WallMissionDto[]
  held?: boolean
}

/** The automatic change at which the nth carton of the evening is due (n from 0). */
const due = (n: number): number => n * MISSION_CARTON_EVERY + MISSION_CARTON_PHASE

describe('useMissionCarton', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  const mount = (missions: readonly WallMissionDto[]) =>
    renderHook(
      ({ generation, missions: list, held }: Props) => useMissionCarton(list, generation, held),
      { initialProps: { generation: 0, missions } as Props },
    )

  it('shows nothing before the third change of a cycle of six', () => {
    const view = mount(THREE)

    for (let generation = 1; generation < MISSION_CARTON_PHASE; generation += 1) {
      view.rerender({ generation, missions: THREE })
      expect(view.result.current.carton).toBeNull()
    }
  })

  it('shows the host’s first prompt at the third change, with its place in the list', () => {
    const view = mount(THREE)

    view.rerender({ generation: due(0), missions: THREE })

    expect(view.result.current.carton).toMatchObject({
      mission: { id: 'm1' },
      position: 1,
      total: 3,
    })
  })

  it('takes the carton down after its time', () => {
    const view = mount(THREE)
    view.rerender({ generation: due(0), missions: THREE })

    act(() => vi.advanceTimersByTime(MISSION_CARTON_MS - 1))
    expect(view.result.current.carton).not.toBeNull()
    act(() => vi.advanceTimersByTime(1))
    expect(view.result.current.carton).toBeNull()
  })

  it('gives each prompt its turn, in the host’s order, then starts again', () => {
    const view = mount(THREE)
    const shown: string[] = []

    for (let n = 0; n < 4; n += 1) {
      view.rerender({ generation: due(n), missions: THREE })
      shown.push(view.result.current.carton?.mission.id ?? 'none')
      act(() => vi.advanceTimersByTime(MISSION_CARTON_MS))
    }

    expect(shown).toEqual(['m1', 'm2', 'm3', 'm1'])
  })

  it('skips a once-for-the-evening prompt the room already answered', () => {
    const missions = [
      aWallMission({ id: 'done', scope: 'event', achieved: true, completedByGuests: 1 }),
      aWallMission({ id: 'open' }),
    ]
    const view = mount(missions)

    view.rerender({ generation: due(0), missions })

    expect(view.result.current.carton?.mission.id).toBe('open')
    expect(view.result.current.carton?.position).toBe(2)
  })

  it('goes on to the next prompt in the host’s list when an earlier one gets answered', () => {
    const view = mount(THREE)
    view.rerender({ generation: due(0), missions: THREE })
    act(() => vi.advanceTimersByTime(MISSION_CARTON_MS))
    view.rerender({ generation: due(1), missions: THREE })
    expect(view.result.current.carton?.mission.id).toBe('m2')
    act(() => vi.advanceTimersByTime(MISSION_CARTON_MS))

    // The first prompt is a once-for-the-evening one and the room just answered it.
    const answered = [aWallMission({ id: 'm1', scope: 'event', achieved: true }), ...THREE.slice(1)]
    view.rerender({ generation: due(2), missions: answered })

    expect(view.result.current.carton?.mission.id).toBe('m3')
  })

  it('keeps asking a per-guest prompt that guests already answered', () => {
    const missions = [
      aWallMission({ id: 'each', scope: 'guest', achieved: true, completedByGuests: 12 }),
    ]
    const view = mount(missions)

    view.rerender({ generation: due(0), missions })

    expect(view.result.current.carton?.mission.id).toBe('each')
  })

  it('shows nothing when every prompt is a done once-for-the-evening one', () => {
    const missions = [aWallMission({ id: 'done', scope: 'event', achieved: true })]
    const view = mount(missions)

    view.rerender({ generation: due(0), missions })

    expect(view.result.current.carton).toBeNull()
  })

  it('waits while something else holds the room, and comes at the next cycle', () => {
    const view = mount(THREE)

    view.rerender({ generation: due(0), missions: THREE, held: true })
    expect(view.result.current.carton).toBeNull()

    view.rerender({ generation: due(0) + 1, missions: THREE, held: false })
    expect(view.result.current.carton).toBeNull()

    view.rerender({ generation: due(1), missions: THREE, held: false })
    expect(view.result.current.carton?.mission.id).toBe('m1')
  })

  it('goes at once when dismissed', () => {
    const view = mount(THREE)
    view.rerender({ generation: due(0), missions: THREE })

    act(() => view.result.current.dismiss())

    expect(view.result.current.carton).toBeNull()
  })

  it('takes the carton away with a prompt the host deletes while it is up', () => {
    const view = mount(THREE)
    view.rerender({ generation: due(0), missions: THREE })

    view.rerender({ generation: due(0), missions: THREE.slice(1) })

    expect(view.result.current.carton).toBeNull()
  })

  it('shows nothing at all when the host set no prompts', () => {
    const view = mount([])

    view.rerender({ generation: due(0), missions: [] })

    expect(view.result.current.carton).toBeNull()
  })
})
