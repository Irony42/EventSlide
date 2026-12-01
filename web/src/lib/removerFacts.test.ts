import { describe, expect, it } from 'vitest'
import { removerFacts } from './removerFacts'

describe('removerFacts', () => {
  it.each(['draft', 'closed', 'archived'] as const)('draws nothing in a %s event', (status) => {
    expect(removerFacts({ status, moderation: 'auto', revealHeld: false }).shown).toBe(false)
  })

  it('is shown while the event is live', () => {
    expect(removerFacts({ status: 'live', moderation: 'manual', revealHeld: false }).shown).toBe(
      true,
    )
  })

  it('is open in automatic publication and folded in manual', () => {
    expect(removerFacts({ status: 'live', moderation: 'auto', revealHeld: false }).open).toBe(true)
    expect(removerFacts({ status: 'live', moderation: 'manual', revealHeld: false }).open).toBe(
      false,
    )
  })

  it('says "before the reveal" only while the reveal is held', () => {
    expect(removerFacts({ status: 'live', moderation: 'auto', revealHeld: true }).kind).toBe(
      'beforeReveal',
    )
    expect(removerFacts({ status: 'live', moderation: 'auto', revealHeld: false }).kind).toBe(
      'onScreen',
    )
  })
})
