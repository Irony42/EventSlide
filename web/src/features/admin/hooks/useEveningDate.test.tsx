import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { EventDto } from '../../../lib/api/dto'
import { fr } from '../../../lib/i18n/fr'
import { anEventDto, fakeApi, renderWithProviders } from '../../../testing/renderWithProviders'
import { useEveningDate } from './useEveningDate'

const BEFORE = anEventDto({
  startsAt: '2027-12-11T18:00:00.000Z',
  startTimeKnown: true,
  timeZone: 'Europe/Paris',
})
const READ_AGAIN: EventDto = { ...BEFORE, startsAt: '2027-12-24T18:00:00.000Z' }

function Harness() {
  const [event, setEvent] = useState<EventDto>(BEFORE)
  const date = useEveningDate(event, setEvent)
  return (
    <>
      <input
        aria-label={fr.eveningDate.dayLabel}
        value={date.draft.day}
        onChange={(e) => date.change({ day: e.target.value })}
      />
      <button type="button" onClick={() => setEvent(READ_AGAIN)}>
        read again
      </button>
    </>
  )
}

describe('useEveningDate, when the event is read again', () => {
  const day = () => screen.getByLabelText(fr.eveningDate.dayLabel)
  const readAgain = () => userEvent.click(screen.getByRole('button', { name: 'read again' }))

  it('follows the new date while the host has typed nothing', async () => {
    renderWithProviders(<Harness />, { api: fakeApi() })

    await readAgain()

    expect(day()).toHaveValue('2027-12-24')
  })

  it('keeps what the host is typing', async () => {
    renderWithProviders(<Harness />, { api: fakeApi() })
    fireEvent.change(day(), { target: { value: '2027-12-18' } })

    await readAgain()

    expect(day()).toHaveValue('2027-12-18')
  })
})
