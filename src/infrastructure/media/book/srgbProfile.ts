/**
 * An sRGB ICC profile (v2, matrix/TRC, 1024-entry curve) written by this file from the published sRGB
 * constants (IEC 61966-2-1 primaries adapted to D50, the sRGB transfer curve): the numbers are public
 * standards, the bytes are ours and fall under the licence of this repository. No third-party profile
 * ships with EventSlide, so there is no profile licence to carry. `pdfkitBoxes.ts` embeds it as the
 * `DestOutputProfile` of the printer PDFs.
 */

const CURVE_POINTS = 1024
const DESCRIPTION = 'sRGB IEC61966-2.1 (EventSlide)'
const COPYRIGHT = 'No copyright, generated from the public sRGB constants'

const s15Fixed16 = (value: number): number => Math.round(value * 65536)

/** The sRGB electro-optical transfer function: encoded value (0..1) to linear light (0..1). */
export const srgbToLinear = (v: number): number =>
  v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)

// Colorants of sRGB adapted to the D50 white point of the profile connection space (Bradford).
const RED: readonly number[] = [0.4360747, 0.2225045, 0.0139322]
const GREEN: readonly number[] = [0.3850649, 0.7168786, 0.0971045]
const BLUE: readonly number[] = [0.1430804, 0.0606169, 0.7141733]
const D50: readonly number[] = [0.9642, 1, 0.8249]

const pad4 = (bytes: Buffer): Buffer => {
  const rest = bytes.length % 4
  return rest === 0 ? bytes : Buffer.concat([bytes, Buffer.alloc(4 - rest)])
}

const xyzTag = (xyz: readonly number[]): Buffer => {
  const b = Buffer.alloc(20)
  b.write('XYZ ', 0, 'latin1')
  xyz.forEach((v, i) => b.writeInt32BE(s15Fixed16(v), 8 + 4 * i))
  return b
}

const textTag = (text: string): Buffer =>
  Buffer.concat([Buffer.from('text\0\0\0\0', 'latin1'), Buffer.from(`${text}\0`, 'latin1')])

const descTag = (text: string): Buffer => {
  const ascii = Buffer.from(`${text}\0`, 'latin1')
  const head = Buffer.alloc(12)
  head.write('desc', 0, 'latin1')
  head.writeUInt32BE(ascii.length, 8)
  // Unicode language code + count (none), then the Macintosh script block (none): 4 + 4 + 2 + 1 + 67.
  return Buffer.concat([head, ascii, Buffer.alloc(78)])
}

const curveTag = (): Buffer => {
  const b = Buffer.alloc(12 + 2 * CURVE_POINTS)
  b.write('curv', 0, 'latin1')
  b.writeUInt32BE(CURVE_POINTS, 8)
  for (let i = 0; i < CURVE_POINTS; i += 1) {
    b.writeUInt16BE(Math.round(srgbToLinear(i / (CURVE_POINTS - 1)) * 65535), 12 + 2 * i)
  }
  return b
}

/** The profile's bytes. Pure and deterministic. */
export const buildSrgbProfile = (): Buffer => {
  const curve = curveTag()
  const entries: ReadonlyArray<readonly [string, Buffer, string?]> = [
    ['cprt', textTag(COPYRIGHT)],
    ['desc', descTag(DESCRIPTION)],
    ['wtpt', xyzTag(D50)],
    ['rXYZ', xyzTag(RED)],
    ['gXYZ', xyzTag(GREEN)],
    ['bXYZ', xyzTag(BLUE)],
    ['rTRC', curve],
    ['gTRC', curve, 'rTRC'],
    ['bTRC', curve, 'rTRC'],
  ]
  const tableSize = 4 + 12 * entries.length
  let offset = 128 + tableSize
  const table = Buffer.alloc(tableSize)
  table.writeUInt32BE(entries.length, 0)
  const bodies: Buffer[] = []
  const placed = new Map<string, number>()
  entries.forEach(([sig, data, shares], i) => {
    const at = shares ? (placed.get(shares) as number) : offset
    if (!shares) {
      const padded = pad4(data)
      bodies.push(padded)
      placed.set(sig, offset)
      offset += padded.length
    }
    table.write(sig, 4 + 12 * i, 'latin1')
    table.writeUInt32BE(at, 8 + 12 * i)
    table.writeUInt32BE(data.length, 12 + 12 * i)
  })
  const header = Buffer.alloc(128)
  header.writeUInt32BE(offset, 0)
  header.writeUInt32BE(0x02100000, 8)
  header.write('mntr', 12, 'latin1')
  header.write('RGB ', 16, 'latin1')
  header.write('XYZ ', 20, 'latin1')
  header.writeUInt16BE(2026, 24)
  header.writeUInt16BE(12, 26)
  header.writeUInt16BE(20, 28)
  header.write('acsp', 36, 'latin1')
  D50.forEach((v, i) => header.writeInt32BE(s15Fixed16(v), 68 + 4 * i))
  return Buffer.concat([header, table, ...bodies])
}
