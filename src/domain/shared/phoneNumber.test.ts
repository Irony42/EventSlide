import { describe, expect, it } from 'vitest'
import { looksLikePhoneNumber } from './phoneNumber'

describe('looksLikePhoneNumber', () => {
  it.each([
    'appelez le 01 23 45 67 89',
    '0123456789',
    '+33.6.12.34.56.78',
    '02-123-45-67',
    '０１ ２３ ４５ ６７ ８９',
    '٠١٢٣٤٥٦٧٨٩',
    // The spaces of French typography, and fullwidth dots: only the compatibility form reads them as separators.
    ['01', '23', '45', '67', '89'].join('\u{a0}'),
    '01．23．45．67．89',
    '2024 2025 2026',
  ])('reads a number to call in %s', (text) => {
    expect(looksLikePhoneNumber(text)).toBe(true)
  })

  it.each([
    '',
    'Mariage de Camille & Sacha 2026',
    '12/06/2026',
    '12.06.2026',
    '2025-2026',
    '12345678',
    '12 rue de la Paix, 75002 Paris',
  ])('reads none in %j', (text) => {
    expect(looksLikePhoneNumber(text)).toBe(false)
  })
})
