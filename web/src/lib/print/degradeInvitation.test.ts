import { describe, expect, it } from 'vitest'
import type { PrintCardInvitation } from '../../features/admin/print/PrintCard'
import {
  DEGRADE_ORDER,
  WORD_DEGRADED_MAX,
  degradeInvitation,
  degradeStep,
  withoutBlocks,
} from './degradeInvitation'
import { graphemeCount } from '../invite/cardTexts'

const LONG =
  'Apportez un plat à partager, une chaise pliante si vous en avez une, et surtout beaucoup de bonne humeur pour la soirée.'

const FULL: PrintCardInvitation = {
  eyebrow: 'Invitation',
  day: 'samedi 13 mars 2027',
  dayShort: '13 mars 2027',
  hours: '20 h',
  venue: 'chez Léa',
  address: null,
  message: LONG,
  more: null,
  link: 'Infos : app.example.test/i/ABC',
  year: '2027',
  moments: [{ when: '20 h', label: 'Premiers verres' }],
  dress: 'chemise à fleurs',
  circled: null,
  reply: null,
  replyOn: false,
  short: false,
}

describe('degradeInvitation', () => {
  it('gives up the « tenue » line first, then the programme, then shortens the word', () => {
    expect(DEGRADE_ORDER).toEqual(['dress', 'programme', 'word'])
    const first = degradeStep({ invitation: FULL, dropped: [] })
    expect(first?.dropped).toEqual(['dress'])
    expect(first?.invitation.dress).toBeNull()
    expect(first?.invitation.moments).toHaveLength(1)
    const second = degradeStep(first!)
    expect(second?.dropped).toEqual(['dress', 'programme'])
    expect(second?.invitation.moments).toEqual([])
    const third = degradeStep(second!)
    expect(third?.dropped).toEqual(['dress', 'programme', 'word'])
    expect(graphemeCount(third?.invitation.message ?? '')).toBeLessThanOrEqual(WORD_DEGRADED_MAX)
    expect(third?.invitation.message).toMatch(/…$/)
    expect(degradeStep(third!)).toBeNull()
  })

  it('stops at the first card that fits, and says nothing was given up for one that already does', () => {
    expect(degradeInvitation(FULL, () => true).dropped).toEqual([])
    const seen: PrintCardInvitation[] = []
    const result = degradeInvitation(FULL, (card) => {
      seen.push(card)
      return card.dress === null
    })
    expect(result.dropped).toEqual(['dress'])
    expect(seen).toHaveLength(2)
  })

  it('passes over a block the card does not carry, without reporting it', () => {
    const bare = { ...FULL, dress: null, moments: [] }
    expect(degradeStep({ invitation: bare, dropped: [] })?.dropped).toEqual(['word'])
    const short = { ...bare, message: 'Venez !' }
    expect(degradeStep({ invitation: short, dropped: [] })).toBeNull()
    expect(degradeStep({ invitation: { ...short, message: null }, dropped: [] })).toBeNull()
  })

  it('never gives up the programme of a design that is made of it (Carnet de bal)', () => {
    const result = degradeInvitation(FULL, () => false, { keepProgramme: true })
    expect(result.dropped).toEqual(['dress', 'word'])
    expect(result.invitation.moments).toHaveLength(1)
  })

  it('gives up every block when nothing fits, and returns that card', () => {
    const result = degradeInvitation(FULL, () => false)
    expect(result.dropped).toEqual(['dress', 'programme', 'word'])
  })

  it('applies the blocks one card gave up to another (a household’s own card)', () => {
    const other = { ...FULL, moments: [{ when: '21 h', label: 'Le dîner' }] }
    const result = withoutBlocks(other, ['dress', 'programme'])
    expect(result.dress).toBeNull()
    expect(result.moments).toEqual([])
    expect(result.message).toBe(LONG)
    expect(withoutBlocks(other, [])).toBe(other)
  })
})
