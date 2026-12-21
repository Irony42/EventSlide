import { describe, expect, it } from 'vitest'
import { TABLE_MIN_MODULE_MM } from '../../../lib/print/tableDesigns'
import { MIN_MODULE_MM } from '../print/printKit'

describe('what the table designs copy from the printing page', () => {
  it('reads a QR module as small as the cards workshop does', () => {
    // `lib/` may not import a feature, so the number is written twice: this ties the two.
    expect(TABLE_MIN_MODULE_MM).toBe(MIN_MODULE_MM)
  })
})
