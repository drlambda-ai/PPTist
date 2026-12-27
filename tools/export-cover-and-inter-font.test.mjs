/* eslint-env node */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '..')
const require = createRequire(import.meta.url)
const PptxGenJS = require('pptxgenjs')
const JSZip = require('jszip/dist/jszip.min.js')

const loadTsModule = async (relPath) => {
  const result = await build({
    entryPoints: [path.join(repoRoot, relPath)],
    bundle: true,
    write: false,
    format: 'esm',
    platform: 'node',
    tsconfig: path.join(repoRoot, 'tsconfig.app.json'),
  })
  const code = result.outputFiles[0].text
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)
}

const PNG_1X1_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'

const loadBundledInterFamily = () => {
  const dir = path.join(repoRoot, 'src/assets/fonts/embed')
  return {
    typeface: 'Inter',
    pitchFamily: 34,
    charset: 0,
    variants: {
      regular: new Uint8Array(readFileSync(path.join(dir, 'Inter-Regular.ttf'))),
      bold: new Uint8Array(readFileSync(path.join(dir, 'Inter-Bold.ttf'))),
      italic: new Uint8Array(readFileSync(path.join(dir, 'Inter-Italic.ttf'))),
      boldItalic: new Uint8Array(readFileSync(path.join(dir, 'Inter-BoldItalic.ttf'))),
    },
  }
}

test('computeImageClipExportGeometry fills 100% edge-to-edge without -4167 srcRect on 960/1000/1280 viewports', async () => {
  const { computeImageClipExportGeometry } = await loadTsModule('src/utils/exportImageClip.ts')
  const { computePptxExportMetrics } = await loadTsModule('src/utils/deckViewport.ts')

  for (const viewportSize of [960, 1000, 1280]) {
    const { ratioPx2Inch, slideWidthInches, slideHeightInches } = computePptxExportMetrics(viewportSize, 0.5625)
    const widthPx = viewportSize
    const heightPx = viewportSize * 0.5625

    const geom = computeImageClipExportGeometry(widthPx, heightPx, [[0, 0], [100, 100]], ratioPx2Inch)
    assert.equal(geom.sizing, undefined, `uncropped full-bleed cover on viewport ${viewportSize} must omit crop sizing`)
    assert.ok(Math.abs(geom.w - slideWidthInches) < 1e-6)
    assert.ok(Math.abs(geom.h - slideHeightInches) < 1e-6)

    const pptx = new PptxGenJS()
    pptx.defineLayout({ name: 'CUSTOM', width: slideWidthInches, height: slideHeightInches })
    pptx.layout = 'CUSTOM'
    const slide = pptx.addSlide()
    slide.addImage({
      data: PNG_1X1_DATA_URL,
      x: 0,
      y: 0,
      w: geom.w,
      h: geom.h,
      ...(geom.sizing ? { sizing: geom.sizing } : {}),
    })

    const buf = await pptx.write({ outputType: 'nodebuffer' })
    const zip = await JSZip.loadAsync(buf)
    const slide1Xml = await zip.file('ppt/slides/slide1.xml').async('string')

    assert.equal(slide1Xml.includes('-4167'), false, `viewport ${viewportSize}: slide1.xml must not contain -4167`)
    assert.equal(slide1Xml.includes('r="-'), false, `viewport ${viewportSize}: slide1.xml must not have negative right srcRect`)
    assert.equal(slide1Xml.includes('b="-'), false, `viewport ${viewportSize}: slide1.xml must not have negative bottom srcRect`)
    assert.ok(slide1Xml.includes('<a:ext cx="9144000" cy="5143500"/>'), `viewport ${viewportSize}: cover must span full 10x5.625 in`)
    assert.ok(slide1Xml.includes('<a:stretch><a:fillRect/></a:stretch>'), `viewport ${viewportSize}: cover must stretch edge-to-edge`)
  }
})

test('computeImageClipExportGeometry computes viewport-independent srcRect for partial and extreme crops', async () => {
  const { computeImageClipExportGeometry } = await loadTsModule('src/utils/exportImageClip.ts')
  const { computePptxExportMetrics } = await loadTsModule('src/utils/deckViewport.ts')

  for (const viewportSize of [960, 1000, 1280]) {
    const { ratioPx2Inch } = computePptxExportMetrics(viewportSize, 0.5625)
    const geom = computeImageClipExportGeometry(viewportSize / 2, (viewportSize * 0.5625) / 2, [[10, 5], [90, 95]], ratioPx2Inch)
    assert.ok(geom.sizing, `partial crop must emit sizing on viewport ${viewportSize}`)

    const pptx = new PptxGenJS()
    pptx.defineLayout({ name: 'CUSTOM', width: 10, height: 5.625 })
    pptx.layout = 'CUSTOM'
    pptx.addSlide().addImage({
      data: PNG_1X1_DATA_URL,
      x: 0,
      y: 0,
      w: geom.w,
      h: geom.h,
      sizing: geom.sizing,
    })

    const buf = await pptx.write({ outputType: 'nodebuffer' })
    const zip = await JSZip.loadAsync(buf)
    const slide1Xml = await zip.file('ppt/slides/slide1.xml').async('string')
    assert.ok(
      slide1Xml.includes('<a:srcRect l="10000" r="10000" t="5000" b="5000"/>'),
      `viewport ${viewportSize}: expected exact 10/10/5/5% srcRect, got: ${slide1Xml}`,
    )
    assert.ok(slide1Xml.includes('<a:ext cx="4572000" cy="2571750"/>'))
  }

  // Extreme zoom crop (5% span on 10in box -> fullW = 200in >= 100in pptxgenjs EMU threshold)
  const extreme = computeImageClipExportGeometry(960, 540, [[45, 45], [50, 50]], 96)
  assert.ok(extreme.w > 100_000, 'extreme fullW >= 100in should be encoded explicitly in EMU')
  const pptx = new PptxGenJS()
  pptx.defineLayout({ name: 'CUSTOM', width: 10, height: 5.625 })
  pptx.layout = 'CUSTOM'
  pptx.addSlide().addImage({ data: PNG_1X1_DATA_URL, x: 0, y: 0, w: extreme.w, h: extreme.h, sizing: extreme.sizing })
  const buf = await pptx.write({ outputType: 'nodebuffer' })
  const zip = await JSZip.loadAsync(buf)
  const xml = await zip.file('ppt/slides/slide1.xml').async('string')
  assert.ok(xml.includes('<a:srcRect l="45000" r="50000" t="45000" b="50000"/>'))

  // Degenerate zero-span crop falls back safely
  const degenerate = computeImageClipExportGeometry(960, 540, [[50, 50], [50, 50]], 96)
  assert.equal(degenerate.sizing, undefined)
  assert.equal(degenerate.w, 10)
  assert.equal(degenerate.h, 5.625)
})

test('normalizeExportFontFace and isBoldFontWeight normalize CSS values cleanly', async () => {
  const { normalizeExportFontFace, isBoldFontWeight } = await loadTsModule('src/utils/exportFont.ts')

  assert.equal(normalizeExportFontFace("'Inter', -apple-system, sans-serif"), 'Inter')
  assert.equal(normalizeExportFontFace('&quot;Inter&quot;, sans-serif'), 'Inter')
  assert.equal(normalizeExportFontFace('sans-serif, Inter'), 'Inter')
  assert.equal(normalizeExportFontFace('sans-serif'), '')
  assert.equal(normalizeExportFontFace('"Inter"'), 'Inter')
  assert.equal(normalizeExportFontFace('  Inter  '), 'Inter')
  assert.equal(normalizeExportFontFace(''), '')
  assert.equal(normalizeExportFontFace(undefined), '')

  assert.equal(isBoldFontWeight('bold'), true)
  assert.equal(isBoldFontWeight('bolder'), true)
  assert.equal(isBoldFontWeight('700'), true)
  assert.equal(isBoldFontWeight('600'), true)
  assert.equal(isBoldFontWeight(700), true)
  assert.equal(isBoldFontWeight('400'), false)
  assert.equal(isBoldFontWeight('normal'), false)
})

test('wrapTtfAsEot generates valid EOT v0x00020002 headers for all 4 bundled Inter weights', async () => {
  const { wrapTtfAsEot } = await loadTsModule('src/utils/embedPptxFonts.ts')
  const family = loadBundledInterFamily()

  const expected = [
    ['regular', 400, false],
    ['bold', 700, false],
    ['italic', 400, true],
    ['boldItalic', 700, true],
  ]

  for (const [key, weight, italic] of expected) {
    const ttf = family.variants[key]
    const { eot, meta } = wrapTtfAsEot(ttf, 'Inter')
    const view = new DataView(eot.buffer, eot.byteOffset, eot.byteLength)

    assert.equal(view.getUint32(0, true), eot.byteLength, `${key}: EOTSize must match total length`)
    assert.equal(view.getUint32(4, true), ttf.byteLength, `${key}: FontDataSize must match TTF length`)
    assert.equal(view.getUint32(8, true), 0x00020002, `${key}: EOT version must be 0x00020002`)
    assert.equal(view.getUint32(12, true), 0, `${key}: EOT Flags must be 0 (uncompressed)`)
    assert.equal(eot[26], 0x01, `${key}: Charset must be DEFAULT_CHARSET (0x01)`)
    assert.equal(eot[27], italic ? 1 : 0, `${key}: Italic byte mismatch`)
    assert.equal(view.getUint32(28, true), weight, `${key}: Weight mismatch`)
    assert.equal(view.getUint16(32, true), 0, `${key}: fsType must be 0 (installable)`)
    assert.equal(view.getUint16(34, true), 0x504C, `${key}: MagicNumber must be 0x504C`)
    assert.equal(meta.familyName, 'Inter')
    assert.equal(meta.panoseHex.length, 20)

    const embeddedTail = eot.subarray(eot.byteLength - ttf.byteLength)
    assert.equal(Buffer.compare(Buffer.from(embeddedTail), Buffer.from(ttf)), 0, `${key}: embedded TTF payload must match source`)
  }
})

test('embedFontsInPptxBlob embeds Inter parts, rels, content types, and p:embeddedFontLst only when Inter is used', async () => {
  const { embedFontsInPptxBlob } = await loadTsModule('src/utils/embedPptxFonts.ts')
  const family = loadBundledInterFamily()

  const pptx = new PptxGenJS()
  pptx.defineLayout({ name: 'CUSTOM', width: 10, height: 5.625 })
  pptx.layout = 'CUSTOM'
  const s1 = pptx.addSlide()
  s1.addText('Quarterly Architecture & Growth Strategy', {
    x: 0.7, y: 0.6, w: 8.6, h: 0.9,
    fontFace: 'Inter', fontSize: 28, bold: true, color: '111827',
  })

  const rawBuf = await pptx.write({ outputType: 'nodebuffer' })
  const rawBlob = new Blob([rawBuf])
  const embeddedBlob = await embedFontsInPptxBlob(rawBlob, ['Inter'], () => Promise.resolve([family]))

  const zip = await JSZip.loadAsync(await embeddedBlob.arrayBuffer())
  const ctXml = await zip.file('[Content_Types].xml').async('string')
  const relsXml = await zip.file('ppt/_rels/presentation.xml.rels').async('string')
  const presXml = await zip.file('ppt/presentation.xml').async('string')

  assert.ok(ctXml.includes('<Default Extension="fntdata" ContentType="application/x-fontdata"/>'))
  assert.ok(ctXml.indexOf('Extension="fntdata"') < ctXml.indexOf('<Override '), 'Default fntdata must precede Override entries')

  for (let i = 1; i <= 4; i++) {
    const fnt = zip.file(`ppt/fonts/font${i}.fntdata`)
    assert.ok(fnt, `ppt/fonts/font${i}.fntdata must exist`)
    const bytes = await fnt.async('uint8array')
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    assert.equal(view.getUint32(8, true), 0x00020002)
    assert.equal(view.getUint16(34, true), 0x504C)
    assert.ok(relsXml.includes(`Target="fonts/font${i}.fntdata"`))
  }

  assert.ok(presXml.includes('embedTrueTypeFonts="1"'))
  assert.ok(presXml.includes('<p:embeddedFontLst>'))
  assert.ok(presXml.includes('<p:font typeface="Inter"'))
  assert.ok(presXml.includes('<p:regular r:id="rId'))
  assert.ok(presXml.includes('<p:bold r:id="rId'))
  assert.ok(presXml.includes('<p:italic r:id="rId'))
  assert.ok(presXml.includes('<p:boldItalic r:id="rId'))
  assert.ok(
    presXml.indexOf('<p:notesSz') < presXml.indexOf('<p:embeddedFontLst>')
    && presXml.indexOf('</p:embeddedFontLst>') < presXml.indexOf('<p:defaultTextStyle>'),
    'p:embeddedFontLst must sit between p:notesSz and p:defaultTextStyle',
  )

  // Non-Inter deck must not embed Inter or call loader
  const arialPptx = new PptxGenJS()
  arialPptx.addSlide().addText('Plain Arial slide', { x: 0.5, y: 0.5, w: 8, h: 1, fontFace: 'Arial', fontSize: 20 })
  const arialBlob = new Blob([await arialPptx.write({ outputType: 'nodebuffer' })])
  let loaderCalled = false
  const untouched = await embedFontsInPptxBlob(arialBlob, ['Inter'], () => {
    loaderCalled = true
    return Promise.resolve([family])
  })
  assert.equal(loaderCalled, false)
  const untouchedZip = await JSZip.loadAsync(await untouched.arrayBuffer())
  assert.equal(untouchedZip.file('ppt/fonts/font1.fntdata'), null)
})

test('useExport.ts wires computeImageClipExportGeometry and embedFontsInPptxBlob', () => {
  const src = readFileSync(path.join(repoRoot, 'src/hooks/useExport.ts'), 'utf8')
  assert.ok(src.includes('computeImageClipExportGeometry('))
  assert.ok(src.includes('embedFontsInPptxBlob('))
  assert.ok(src.includes('normalizeExportFontFace('))
  assert.ok(src.includes('isBoldFontWeight('))
  assert.equal(src.includes('(endX - startX) / ratioPx2Inch.value'), false, 'buggy ratioPx2Inch clip percentage division must be removed')
})
