import PDFDocument from 'pdfkit'
import { describe, expect, it } from 'vitest'
import { multiplied } from './blend'

const render = async (draw: (doc: PDFKit.PDFDocument) => void): Promise<string> => {
  const doc = new PDFDocument({ size: [200, 200], margin: 0, compress: false })
  const chunks: Buffer[] = []
  doc.on('data', (chunk: Buffer) => chunks.push(chunk))
  const done = new Promise<void>((resolve) => doc.on('end', resolve))
  draw(doc)
  doc.end()
  await done
  return Buffer.concat(chunks).toString('latin1')
}

describe('multiplied (the transparency spike)', () => {
  it('writes a Multiply graphics state, registers it on the page and selects it around the drawing', async () => {
    const pdf = await render((doc) => {
      doc.rect(0, 0, 100, 100).fill('#2f4bb8')
      multiplied(doc, () => doc.circle(100, 100, 50).fill('#f2548b'))
    })
    expect(pdf).toContain('/BM /Multiply')
    expect(pdf).toMatch(/\/ExtGState <<[^>]*\/GsMultiply \d+ 0 R/)
    // selected after the blue square, deselected (q ... Q) around the disc
    const select = pdf.indexOf('/GsMultiply gs')
    expect(select).toBeGreaterThan(pdf.indexOf('0.184 0.294 0.722 rg'))
    expect(pdf.slice(select)).toMatch(/\/GsMultiply gs[\s\S]*Q/)
  })

  it('makes the state once per document, however many times it is used', async () => {
    const pdf = await render((doc) => {
      multiplied(doc, () => doc.rect(0, 0, 10, 10).fill('#f2548b'))
      multiplied(doc, () => doc.rect(20, 0, 10, 10).fill('#f2548b'))
      doc.addPage()
      multiplied(doc, () => doc.rect(0, 0, 10, 10).fill('#f2548b'))
    })
    expect(pdf.match(/\/BM \/Multiply/g)).toHaveLength(1)
    expect(pdf.match(/\/GsMultiply gs/g)).toHaveLength(3)
    // each page lists the state in its own resources
    expect(pdf.match(/\/GsMultiply \d+ 0 R/g)).toHaveLength(2)
  })

  it('leaves what is drawn after it normal', async () => {
    const pdf = await render((doc) => {
      multiplied(doc, () => doc.rect(0, 0, 10, 10).fill('#f2548b'))
      doc.rect(50, 50, 10, 10).fill('#000000')
    })
    const select = pdf.indexOf('/GsMultiply gs')
    const restore = pdf.indexOf('\nQ', select)
    expect(restore).toBeGreaterThan(select)
    expect(pdf.indexOf('50 50 10 10 re', select)).toBeGreaterThan(restore)
  })
})
