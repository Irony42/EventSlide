import PDFDocument from 'pdfkit'
import { describe, expect, it } from 'vitest'
import { setPageBoxes, setPageLayout, setSrgbOutputIntent } from './pdfkitBoxes'
import { buildSrgbProfile } from './srgbProfile'

const pdfOf = async (draw: (doc: PDFKit.PDFDocument) => void): Promise<string> => {
  const doc = new PDFDocument({ margin: 0, autoFirstPage: false, compress: false })
  const parts: Buffer[] = []
  doc.on('data', (chunk: Buffer) => parts.push(chunk))
  draw(doc)
  const done = new Promise<void>((resolve) => doc.on('end', resolve))
  doc.end()
  await done
  return Buffer.concat(parts).toString('latin1')
}

describe('pdfkitBoxes', () => {
  it('writes the TrimBox and the BleedBox in the page it was given, and only there', async () => {
    const pdf = await pdfOf((doc) => {
      doc.addPage({ size: [100, 100] })
      setPageBoxes(doc, [5, 5, 95, 95], [0, 0, 100, 100])
      doc.addPage({ size: [100, 100] })
    })

    expect(pdf.match(/\/TrimBox \[5 5 95 95\]/g)).toHaveLength(1)
    expect(pdf.match(/\/BleedBox \[0 0 100 100\]/g)).toHaveLength(1)
  })

  it('writes the page layout in the root of the document as a name', async () => {
    const pdf = await pdfOf((doc) => {
      setPageLayout(doc, 'TwoPageRight')
      doc.addPage({ size: [100, 100] })
    })

    expect(pdf).toContain('/PageLayout /TwoPageRight')
  })
})

describe('setSrgbOutputIntent', () => {
  const profile = buildSrgbProfile()

  /** The OutputIntent dictionary of the PDF and the bytes of the profile stream it points at. */
  const readIntent = (pdf: string): { dict: string; icc: Buffer } | null => {
    const root = pdf.match(/\/OutputIntents \[(\d+) 0 R\]/)
    if (!root) return null
    const object = (id: string): string =>
      pdf.slice(pdf.indexOf(`\n${id} 0 obj`), pdf.indexOf('endobj', pdf.indexOf(`\n${id} 0 obj`)))
    const dict = object(root[1] as string)
    const iccId = dict.match(/\/DestOutputProfile (\d+) 0 R/)?.[1] as string
    const stream = object(iccId)
    const start = stream.indexOf('stream\n') + 7
    const length = Number(stream.match(/\/Length (\d+)/)?.[1])
    return { dict, icc: Buffer.from(stream.slice(start, start + length), 'latin1') }
  }

  it('writes an OutputIntent with the GTS_PDFA1 subtype, texts for the identifiers and an embedded RGB profile', async () => {
    const pdf = await pdfOf((doc) => {
      setSrgbOutputIntent(doc, profile)
      doc.addPage({ size: [100, 100] })
    })

    const intent = readIntent(pdf)
    expect(intent).not.toBeNull()
    expect(intent?.dict).toContain('/Type /OutputIntent')
    expect(intent?.dict).toContain('/S /GTS_PDFA1')
    expect(intent?.dict).toContain('/OutputConditionIdentifier (sRGB IEC61966-2.1)')
    expect(intent?.dict).toContain('/RegistryName (http://www.color.org)')
    expect(intent?.icc.equals(profile)).toBe(true)
    expect(intent?.icc.toString('latin1', 36, 40)).toBe('acsp')
    expect(intent?.icc.toString('latin1', 16, 20)).toBe('RGB ')
    expect(pdf).toContain('/N 3')
  })

  it('touches only the document it is given', async () => {
    const [marked, plain] = [
      await pdfOf((doc) => {
        setSrgbOutputIntent(doc, profile)
        doc.addPage({ size: [100, 100] })
      }),
      await pdfOf((doc) => {
        doc.addPage({ size: [100, 100] })
      }),
    ]

    expect(marked).toContain('/OutputIntents')
    expect(plain).not.toContain('/OutputIntents')
  })
})
