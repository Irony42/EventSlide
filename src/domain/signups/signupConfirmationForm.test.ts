import { describe, expect, it } from 'vitest'
import { confirmationForm } from './signupConfirmationForm'

describe('confirmationForm', () => {
  it('asks for a password in mode open when the disk guard is satisfied', () => {
    expect(confirmationForm({ mode: 'open', diskGuardPassed: true })).toBe('password')
  })

  it('shows the button alone in mode open when the disk guard holds the request back', () => {
    expect(confirmationForm({ mode: 'open', diskGuardPassed: false })).toBe('button')
  })

  it('shows the button alone in mode review, whatever the disk says', () => {
    expect(confirmationForm({ mode: 'review', diskGuardPassed: true })).toBe('button')
    expect(confirmationForm({ mode: 'review', diskGuardPassed: false })).toBe('button')
  })
})
