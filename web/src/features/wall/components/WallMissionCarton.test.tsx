import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { de } from '../../../lib/i18n/de'
import { fr } from '../../../lib/i18n/fr'
import { LocaleOverride } from '../../../lib/i18n/LocaleProvider'
import { aWallMission } from '../../../testing/renderWithProviders'
import { WallMissionCarton } from './WallMissionCarton'
import CSS from './WallMissionCarton.module.css?raw'

const JOIN = { code: 'ABC123', url: 'https://photos.example.com/join/ABC123' }

const carton = (mission = aWallMission({ prompt: 'un selfie avec les mariés' })) => ({
  mission,
  position: 2,
  total: 5,
})

describe('WallMissionCarton', () => {
  it('says which mission of how many, the prompt, and that it is the room’s turn', () => {
    render(<WallMissionCarton carton={carton()} join={JOIN} />)

    const card = screen.getByTestId('wall-mission-carton')
    expect(card).toHaveTextContent(fr.wall.missionTurn(2, 5))
    expect(card).toHaveTextContent('un selfie avec les mariés')
    expect(card).toHaveTextContent(fr.wall.missionYours)
    expect(card).toHaveTextContent(fr.wall.missionCartonSend('ABC123', 'photos.example.com'))
  })

  it('leaves the code line out when the wall has no code to give', () => {
    render(<WallMissionCarton carton={carton()} join={null} />)

    expect(screen.getByTestId('wall-mission-carton')).not.toHaveTextContent('ABC123')
  })

  it('keeps the code, without an address, when the link names none (spec 54, 1.8)', () => {
    render(<WallMissionCarton carton={carton()} join={{ code: 'ABC123', url: 'nope' }} />)

    expect(screen.getByTestId('wall-mission-carton')).toHaveTextContent(
      fr.wall.missionCartonSend('ABC123', null),
    )
  })

  it('counts the guests on a per-guest prompt they answered', () => {
    render(
      <WallMissionCarton
        carton={carton(aWallMission({ scope: 'guest', achieved: true, completedByGuests: 12 }))}
        join={null}
      />,
    )

    const card = screen.getByTestId('wall-mission-carton')
    expect(card).toHaveTextContent(fr.wall.missionGuests(12))
    expect(card).toHaveAttribute('data-mission-answered', 'true')
  })

  it('renders a prompt as text, never as markup', () => {
    render(
      <WallMissionCarton carton={carton(aWallMission({ prompt: '<b>gras</b>' }))} join={null} />,
    )

    const card = screen.getByTestId('wall-mission-carton')
    expect(card).toHaveTextContent('<b>gras</b>')
    expect(card.querySelector('b')).toBeNull()
  })

  it('translates its frame and leaves the host’s prompt as typed', () => {
    render(
      <LocaleOverride locale="de">
        <WallMissionCarton carton={carton()} join={JOIN} />
      </LocaleOverride>,
    )

    const card = screen.getByTestId('wall-mission-carton')
    expect(card).toHaveTextContent(de.wall.missionTurn(2, 5))
    expect(card).toHaveTextContent(de.wall.missionCartonSend('ABC123', 'photos.example.com'))
    expect(card).toHaveTextContent('un selfie avec les mariés')
  })
})

// jsdom lays nothing out: the sheet is read, as the empty wall's address rule is.
it('breaks a long address inside the carton instead of running off a narrow screen', () => {
  const send = /\n\.send \{([^}]*)\}/.exec(CSS)?.[1] ?? ''
  expect(send).toMatch(/max-inline-size:\s*100%/)
  expect(send).toMatch(/overflow-wrap:\s*anywhere/)
})
